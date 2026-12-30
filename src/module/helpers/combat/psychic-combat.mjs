import { CHARACTERISTICS, FOCUS_POWER_AUTO_FAILURE, FOCUS_POWER_BONUS_PER_PSY_RATING, POWER_LEVELS, POWER_LEVEL_LABELS, ROLL_CONSTANTS } from "../constants/index.mjs";
import { CombatDialogHelper } from "./combat-dialog.mjs";
import { ModifierCollector } from "../character/modifier-collector.mjs";
import { CanvasHelper, FoundryAdapter } from "../foundry-adapter.mjs";
import { CohesionHelper } from "../cohesion.mjs";
import { DamageCard } from "../ui/damage-card.mjs";
import { RighteousFuryHelper } from "./righteous-fury-helper.mjs";
import { Sanitizer } from "../sanitizer.mjs";
import { CombatHelper } from "./combat.mjs";
import { WeaponQualityHelper } from "./weapon-quality-helper.mjs";

const CORE_HIVE_TYRANT = 'enmytyranid00011';
const CORE_TYRANT_POWERS = [
  { key: 'catalyst', id: 'psy00000000060', embeddedId: 'eityranid1100024', range: 75 },
  { key: 'psychic-scream', id: 'psy00000000065', embeddedId: 'eityranid1100025', range: 20 },
  { key: 'the-horror', id: 'psy00000000066', embeddedId: 'eityranid1100026', range: 75 }
];
const CORE_CAST_FLAG = 'coreHiveTyrantCast';

function hasCompendiumSource(document, pack, path) {
  const sources = [document.uuid, document._stats?.compendiumSource,
    document.flags?.deathwatch?.contentSource, document.flags?.core?.sourceId];
  const prefix = `Compendium.deathwatch.${pack}.`;
  const legacyPath = path.replace(/^(Actor|Item)\./, '');
  return sources.some(source => source === prefix + path || source === prefix + legacyPath);
}

function hasTrait(actor, name) {
  return Array.from(actor.items?.values() ?? []).some(item => item.type === 'trait'
    && (item.system?.key === name || item.name?.split('(')[0].trim().toLowerCase() === name));
}

function sameCastTurn(last, turn) {
  if (!last || !turn) return last === turn;
  return last.combatId === turn.combatId && last.round === turn.round && last.turn === turn.turn;
}

/**
 * Psychic combat helper for Focus Power Tests, Psy Rating, and Phenomena/Perils.
 *
 * Implements the psychic power system from Deathwatch Core p. 188:
 * 1. Select power level (Fettered/Unfettered/Push)
 * 2. Roll Focus Power Test (WP + modifiers, capped at 90)
 * 3. Check for Psychic Phenomena (Push always, Unfettered on doubles)
 * 4. Compute effective Psy Rating for damage/effects
 * 5. Roll Phenomena table → may cascade to Perils of the Warp
 * 6. Apply power effects (damage, opposed test, etc.)
 *
 * Tyranid psykers bypass Phenomena/Perils and take 1d10 Energy damage instead
 * (Hive Mind backlash).
 *
 * @example
 * // Open Focus Power dialog
 * await PsychicCombatHelper.focusPowerDialog(librarian, smitePower);
 */
export class PsychicCombatHelper {
  static #resolvingOpposition = new Set();
  static #pendingCoreCasts = new Set();

  /**
   * Calculate effective Psy Rating based on power level.
   *
   * Power levels (Deathwatch Core p. 188):
   * - Fettered: ePR = basePR ÷ 2 (rounded up), no Phenomena
   * - Unfettered: ePR = basePR, Phenomena on doubles
   * - Push: ePR = basePR + 3, always Phenomena, Fatigue on doubles
   *
   * @param {number} basePR - Actor's base Psy Rating
   * @param {string} powerLevel - POWER_LEVELS constant ("fettered", "unfettered", "push")
   * @returns {number} Effective Psy Rating for this manifestation
   * @example
   * const ePR = PsychicCombatHelper.calculateEffectivePsyRating(4, 'push');
   * // Returns: 7 (4 + 3)
   */
  static calculateEffectivePsyRating(basePR, powerLevel) {
    if (powerLevel === POWER_LEVELS.FETTERED) return Math.ceil(basePR / 2);
    if (powerLevel === POWER_LEVELS.PUSH) return basePR + 3;
    return basePR;
  }

  /**
   * Check if a d100 roll has doubles (both digits the same).
   * @param {number} roll - The d100 roll result (1-100)
   * @returns {boolean}
   */
  static isDoubles(roll) {
    const normalized = roll === 100 ? 0 : roll;
    const tens = Math.floor(normalized / 10);
    const units = normalized % 10;
    return tens === units;
  }

  /**
   * Determine psychic side effects based on roll and power level.
   * Push always causes Phenomena. Push + doubles also causes Fatigue.
   * @param {number} roll - The d100 roll result
   * @param {string} powerLevel - POWER_LEVELS value
   * @returns {{ phenomena: boolean, fatigue: boolean }}
   */
  static checkPsychicEffects(roll, powerLevel) {
    if (powerLevel === POWER_LEVELS.FETTERED) {
      return { phenomena: false, fatigue: false };
    }
    if (powerLevel === POWER_LEVELS.PUSH) {
      return { phenomena: true, fatigue: this.isDoubles(roll) };
    }
    // Unfettered
    return { phenomena: this.isDoubles(roll), fatigue: false };
  }

  /**
   * Filter collected modifiers for psychic-test and no-perils effect types.
   *
   * NOTE: This operates on output from ModifierCollector.collectAllModifiers(),
   * NOT WeaponModifierCollector (psychic powers use actor modifiers, not weapon mods).
   *
   * Extracts psychic-specific modifiers from the full modifier list:
   * - psychic-test: Bonus to Focus Power Test target number
   * - no-perils: Suppresses Perils of the Warp (e.g., Psychic Hood)
   *
   * @param {Object[]} allModifiers - From ModifierCollector.collectAllModifiers()
   * @returns {{testBonus: number, noPerils: boolean, noPerilsSource: string, parts: Object[]}} Psychic modifiers
   * @property {number} return.testBonus - Total Focus Power Test bonus
   * @property {boolean} return.noPerils - Whether Perils of the Warp is suppressed
   * @property {string} return.noPerilsSource - Source of no-perils effect (e.g., "Psychic Hood")
   * @property {Object[]} return.parts - Breakdown of individual modifiers
   * @example
   * const allMods = ModifierCollector.collectAllModifiers(actor, itemsArray);
   * const psychicMods = PsychicCombatHelper.collectPsychicModifiers(allMods);
   * // Returns: { testBonus: 10, noPerils: true, noPerilsSource: "Psychic Hood", parts: [...] }
   */
  static collectPsychicModifiers(allModifiers) {
    let testBonus = 0;
    let noPerils = false;
    const parts = [];
    let noPerilsSource = "";

    for (const mod of allModifiers) {
      if (mod.enabled === false) continue;
      if (mod.effectType === "psychic-test") {
        const value = parseInt(mod.modifier) || 0;
        testBonus += value;
        parts.push({ name: mod.name || mod.source, value });
      }
      if (mod.effectType === "no-perils") {
        noPerils = true;
        noPerilsSource = mod.source || mod.name;
      }
    }

    return { testBonus, noPerils, noPerilsSource, parts };
  }

  /**
   * Build target number and modifier breakdown for chat display.
   * Target = WP + wpBonus + psychicTestBonus + misc.
   * @param {number} wp - Willpower value
   * @param {number} wpBonus - Chosen WP bonus (up to 5 × ePR)
   * @param {number} miscModifier - Misc modifier from dialog
   * @param {{ testBonus: number, parts: Array }} psychicModifiers - From collectPsychicModifiers
   * @param {object} [options]
   * @param {boolean} [options.capTarget=true] - Apply the regular power dialog's target cap
   * @returns {{ targetNumber: number, modifierParts: string[] }}
   */
  static buildFocusPowerModifiers(wp, wpBonus, miscModifier = 0, psychicModifiers = { testBonus: 0, parts: [] }, { capTarget = true } = {}) {
    const raw = wp + wpBonus + psychicModifiers.testBonus + miscModifier;
    const targetNumber = capTarget ? Math.min(raw, FOCUS_POWER_AUTO_FAILURE - 1) : raw;

    const modifierParts = [];
    modifierParts.push(`${wp} Base Willpower`);
    if (wpBonus !== 0) modifierParts.push(`+${wpBonus} Psy Rating Bonus`);
    for (const part of psychicModifiers.parts) {
      if (part.value !== 0) modifierParts.push(`${part.value >= 0 ? "+" : ""}${part.value} ${part.name}`);
    }
    if (miscModifier !== 0) modifierParts.push(`${miscModifier >= 0 ? "+" : ""}${miscModifier} Misc`);
    if (targetNumber < raw) modifierParts.push(`(capped at ${targetNumber})`);

    return { targetNumber, modifierParts };
  }

  /**
   * Build the Focus Power chat label (header line).
   * @param {string} powerName
   * @param {number} targetNumber
   * @param {number} effectivePR
   * @param {string} powerLevel
   * @param {boolean} success
   * @param {number} dos - Degrees of success (0 if failed)
   * @param {number} roll - The d100 result
   * @param {boolean} [backlash] - The Hive Mind cancels the power regardless of the test result.
   * @returns {string} HTML label
   */
  static buildFocusPowerLabel(powerName, targetNumber, effectivePR, powerLevel, success, dos, roll, backlash = false) {
    const levelLabel = POWER_LEVEL_LABELS[powerLevel] || powerLevel;
    let resultText;
    if (backlash) {
      resultText = '<strong style="color: red;">FAILED (Hive Mind backlash)</strong>';
    } else if (roll >= FOCUS_POWER_AUTO_FAILURE) {
      resultText = '<strong style="color: red;">FAILED (Automatic failure: 91+)</strong>';
    } else if (success) {
      resultText = `<strong style="color: green;">SUCCESS</strong> (${dos} Degree${dos !== 1 ? "s" : ""} of Success)`;
    } else {
      const dof = Math.floor((roll - targetNumber) / ROLL_CONSTANTS.DEGREES_DIVISOR);
      resultText = `<strong style="color: red;">FAILED</strong> (${dof} Degree${dof !== 1 ? "s" : ""} of Failure)`;
    }
    return `[Focus Power] ${powerName} — Target: ${targetNumber}<br>Effective Psy Rating: ${effectivePR} (${levelLabel})<br>${resultText}`;
  }

  /**
   * Build the full chat flavor with collapsible modifier breakdown.
   * Matches the <details> pattern from buildAttackFlavor in combat-dialog.mjs.
   * @param {string} label - From buildFocusPowerLabel
   * @param {string[]} modifierParts - From buildFocusPowerModifiers
   * @param {string} phenomenaLine - Phenomena/fatigue status lines (HTML)
   * @returns {string} HTML flavor
   */
  static buildFocusPowerFlavor(label, modifierParts, phenomenaLine = "") {
    let flavor = label;
    if (phenomenaLine) flavor += `<br>${phenomenaLine}`;
    if (modifierParts.length > 0) {
      flavor += `<details style="margin-top:4px;"><summary style="cursor:pointer;font-size:0.9em;">Modifiers</summary><div style="font-size:0.85em;margin-top:4px;">${modifierParts.join("<br>")}</div></details>`;
    }
    return flavor;
  }

  /**
   * Build the phenomena/fatigue status lines for chat.
   * @param {{ phenomena: boolean, fatigue: boolean }} effects
   * @param {string} powerLevel
   * @returns {string} HTML lines
   */
  static buildPhenomenaLine(effects, powerLevel) {
    const lines = [];
    if (effects.phenomena) {
      const reason = powerLevel === POWER_LEVELS.PUSH ? "Push!" : "Doubles rolled!";
      lines.push(`⚡ <strong>PSYCHIC PHENOMENA</strong> — ${reason}`);
    }
    if (effects.fatigue) {
      lines.push('💀 <strong>FATIGUE</strong> — Doubles on Push! (+1 Fatigue)');
    }
    return lines.join("<br>");
  }

  /**
   * Resolve Psy Rating placeholders, including scaled dice counts such as 2PRd10.
   * @param {string} formula - Formula containing "PR" (e.g., "PRd10", "2PRd10", "2*PR")
   * @param {number} effectivePR - The effective Psy Rating value
   * @returns {string} Formula with PR replaced
   */
  static substitutePR(formula, effectivePR) {
    if (!formula) return "";
    return formula
      .replace(/\b(\d+)PR(?=d\d)/g, (_, dicePerPR) => String(Number(dicePerPR) * effectivePR))
      .replace(/PR/g, String(effectivePR));
  }

  /**
   * Check if an actor is a Tyranid psyker (has the Tyranid trait).
   * Tyranid psykers skip Phenomena/Perils tables and instead take 1d10 Energy backlash damage.
   * @param {Object} actor - Actor document
   * @returns {boolean}
   */
  static isTyranidPsyker(actor) {
    if (!actor?.items) return false;
    const items = actor.items instanceof Map ? Array.from(actor.items.values()) : (actor.items.filter ? actor.items.filter(() => true) : []);
    return items.some(i => i.type === 'trait' && i.name?.toLowerCase() === 'tyranid');
  }

  /**
   * Resolve an opposed Willpower test between psyker and target.
   * @param {number} psykerDoS - Psyker's degrees of success from Focus Power Test
   * @param {number} targetWP - Target's Willpower value
   * @param {number} targetRoll - Target's d100 roll result
   * @param {number} targetMiscMod - Target's misc modifier (optional)
   * @param {number} targetSuccessBonus - Extra degrees on a successful defense (optional)
   * @returns {{ targetSuccess: boolean, targetDoS: number, psykerWins: boolean, netDoS: number }}
   */
  static resolveOpposedTest(psykerDoS, targetWP, targetRoll, targetMiscMod = 0, targetSuccessBonus = 0) {
    const targetNumber = targetWP + targetMiscMod;
    const targetSuccess = targetRoll <= targetNumber;
    const targetDoS = targetSuccess ? CombatDialogHelper.calculateDegreesOfSuccess(targetRoll, targetNumber) + targetSuccessBonus : 0;
    const psykerWins = psykerDoS > targetDoS;
    const netDoS = psykerDoS - targetDoS;
    return { targetSuccess, targetDoS, psykerWins, netDoS, targetNumber };
  }

  /**
   * Build the opposed test result chat message.
   * @param {string} targetName
   * @param {number} targetWP
   * @param {number} targetRoll
   * @param {{ targetSuccess: boolean, targetDoS: number, psykerWins: boolean, netDoS: number, targetNumber: number }} result
   * @param {string} powerName
   * @param {number} psykerDoS
   * @returns {string} HTML content
   */
  static buildOpposedResultMessage(targetName, targetWP, targetRoll, result, powerName, psykerDoS) {
    let msg = `<strong>⚔ Opposed Willpower Test — ${powerName}</strong>`;
    msg += `<br>Psyker: ${psykerDoS} Degree${psykerDoS !== 1 ? "s" : ""} of Success`;
    msg += `<br><strong>${targetName}</strong> WP ${result.targetNumber}: rolled ${targetRoll}`;
    if (result.targetSuccess) {
      msg += ` — <strong style="color: green;">SUCCESS</strong> (${result.targetDoS} DoS)`;
    } else {
      msg += ` — <strong style="color: red;">FAILED</strong> (0 DoS)`;
    }
    if (result.psykerWins) {
      msg += `<br><strong style="color: #9900cc;">POWER MANIFESTS</strong> (${result.netDoS} net DoS)`;
    } else {
      msg += `<br><strong style="color: green;">POWER RESISTED</strong> by ${targetName}`;
    }
    return msg;
  }

  /**
   * Extract status effect suggestions from attached weapon qualities.
   *
   * CRITICAL: This method identifies status effects but does NOT auto-apply them.
   * Status effects are manually enforced by the GM. The system provides information
   * for GM decision-making only.
   *
   * Supported status effects:
   * - Crippling(X): Target takes X Rending damage if taking more than a Half Action
   * - Snared(X): Target's movement is reduced by X meters
   *
   * @param {Array<{key: string, name: string, value: number}>} attachedQualities - Power's attached qualities
   * @returns {Array<{effect: string, value: number, description: string}>} Status effect suggestions for GM
   * @example
   * const qualities = [{ key: 'crippling', name: 'Crippling', value: 3 }];
   * const suggestions = PsychicCombatHelper.getStatusEffectSuggestions(qualities);
   * // Returns: [{ effect: 'crippled', value: 3, description: 'Crippling(3) - Target takes 3 Rending damage...' }]
   */
  static getStatusEffectSuggestions(attachedQualities) {
    if (!attachedQualities || !Array.isArray(attachedQualities)) {
      return [];
    }

    const suggestions = [];

    const crippling = attachedQualities.find(q => q.key === 'crippling');
    if (crippling) {
      suggestions.push({
        effect: 'crippled',
        value: crippling.value,
        description: `Crippling(${crippling.value}) - Target takes ${crippling.value} Rending damage if taking more than Half Action`
      });
    }

    const snare = attachedQualities.find(q => q.key === 'snared');
    if (snare) {
      suggestions.push({
        effect: 'snared',
        value: snare.value,
        description: `Snared(${snare.value}) - Movement reduced by ${snare.value}m`
      });
    }

    return suggestions;
  }

  /**
   * Look up a roll table by name from world tables or compendium.
   * @param {string} tableName
   * @returns {Promise<RollTable|null>}
   */
  /* istanbul ignore next */
  static async _getTable(tableName) {
    let table = game.tables?.getName(tableName);
    if (table) return table;

    const pack = game.packs?.get("deathwatch.tables");
    if (pack) {
      const index = await pack.getIndex();
      const entry = index.find(e => e.name === tableName);
      if (entry) return pack.getDocument(entry._id);
    }
    return null;
  }

  /**
   * Draw from the Psychic Phenomena table.
   * @returns {Promise<Object|null>} The draw result
   */
  /* istanbul ignore next */
  static async rollPhenomena() {
    const table = await this._getTable("Psychic Phenomena");
    if (!table) {
      FoundryAdapter.showNotification("warn", "Psychic Phenomena table not found.");
      return null;
    }
    return await table.draw();
  }

  /**
   * Draw from the Perils of the Warp table.
   * @returns {Promise<Object|null>} The draw result
   */
  /* istanbul ignore next */
  static async rollPerils() {
    const table = await this._getTable("Perils of the Warp");
    if (!table) {
      FoundryAdapter.showNotification("warn", "Perils of the Warp table not found.");
      return null;
    }
    return await table.draw();
  }

  /**
   * Handle Phenomena triggering, including Perils cascade.
   * @param {{ phenomena: boolean, fatigue: boolean }} effects
   * @param {boolean} noPerils - Whether Perils are suppressed
   * @param {string} noPerilsSource - Source name for suppression message
   * @param {Object} actor - Actor document (for fatigue update)
   */
  /* istanbul ignore next */
  static async handlePhenomenaAndFatigue(effects, noPerils, noPerilsSource, actor) {
    if (effects.phenomena) {
      if (this.isTyranidPsyker(actor)) {
        // Tyranid backlash: 1d10 Energy damage, ignores armor and TB
        const backlashRoll = await FoundryAdapter.evaluateRoll('1d10');
        const backlashDamage = backlashRoll.total;
        const currentWounds = actor.system.wounds?.value || 0;
        await FoundryAdapter.updateDocument(actor, {
          'system.wounds.value': currentWounds + backlashDamage
        });
        const speaker = FoundryAdapter.getChatSpeaker(actor);
        const safeActorName = Sanitizer.escape(actor.name);
        await FoundryAdapter.sendRollToChat(backlashRoll, {
          speaker,
          flavor: `<strong>\uD83D\uDC1B Hive Mind Backlash \u2014 ${safeActorName}</strong><br><strong style="color: red;">1d10 Energy Damage (ignores armor & TB): ${backlashDamage}</strong><br><em>Tyranid psyker loses control \u2014 no Phenomena or Perils table roll.</em>`
        });
      } else {
        const draw = await this.rollPhenomena();

        // Check for Perils cascade (Phenomena result 75+)
        if (draw?.results?.[0]) {
          const result = draw.results[0];
          const range = result.range;
          if (range && range[0] >= 75) {
            if (noPerils) {
              const speaker = FoundryAdapter.getChatSpeaker(actor);
              await FoundryAdapter.createChatMessage({
                content: `\uD83D\uDEE1 <strong>Perils of the Warp suppressed</strong> by ${noPerilsSource}`,
                speaker
              });
            } else {
              await this.rollPerils();
            }
          }
        }
      }
    }

    if (effects.fatigue) {
      const currentFatigue = actor.system.fatigue?.value || 0;
      await FoundryAdapter.updateDocument(actor, {
        "system.fatigue.value": currentFatigue + 1
      });
    }
  }

  /**
   * Open the Focus Power dialog and resolve the psychic power manifestation.
   *
   * This is the main entry point for psychic powers. Opens a dialog with:
   * - Power level selection (Fettered/Unfettered/Push)
   * - WP bonus slider (0 to 5×ePR)
   * - Miscellaneous modifier input
   * - Opposed test target selection (for powers like Compel, Dominate)
   *
   * After the Focus Power Test resolves:
   * 1. Checks for Psychic Phenomena/Fatigue
   * 2. Rolls Phenomena table (may cascade to Perils)
   * 3. Rolls damage if power has a damage formula
   * 4. Posts opposed test button if applicable
   *
   * Tyranid psykers skip Phenomena/Perils and take 1d10 Energy damage instead.
   *
   * @param {Actor} actor - Psyker actor
   * @param {Item} power - Psychic power item
   * @returns {Promise<void>} Resolves when power manifestation is complete
   * @example
   * // Standard power usage
   * await PsychicCombatHelper.focusPowerDialog(librarian, smitePower);
   *
   * @example
   * // Opposed test power (Compel, Dominate, Mind Probe)
   * await PsychicCombatHelper.focusPowerDialog(librarian, compelPower);
   * // Dialog includes target selection for opposed WP test
   */
  /* istanbul ignore next */
  static async focusPowerDialog(actor, power) {
    if (power.type === 'psychic-power' && hasCompendiumSource(actor, 'enemies', `Actor.${CORE_HIVE_TYRANT}`)) {
      const profile = CORE_TYRANT_POWERS.find(({ id, embeddedId }) => {
        const itemId = power.id ?? power._id;
        return itemId === embeddedId || power._sourceId === id
          || hasCompendiumSource(power, 'psychic-powers', `Item.${id}`)
          || hasCompendiumSource(power, 'enemies', `Actor.${CORE_HIVE_TYRANT}.Item.${embeddedId}`);
      });
      if (profile) return this.#castCoreTyrantPower(actor, power, profile);
    }

    const wp = actor.system.characteristics.wil?.value || 0;
    const basePR = actor.system.psyRating?.value || 0;

    if (basePR <= 0) {
      FoundryAdapter.showNotification("warn", "This actor has no Psy Rating.");
      return;
    }

    // If items has .get() method (Map or test mock), keep it as-is; otherwise convert to array
    const itemsArray = typeof actor.items.get === 'function'
      ? (actor.items instanceof Map ? Array.from(actor.items.values()) : actor.items)
      : Array.from(actor.items);
    const allModifiers = ModifierCollector.collectAllModifiers(actor, itemsArray);
    const psychicMods = this.collectPsychicModifiers(allModifiers);

    const safePowerName = Sanitizer.escape(power.name);
    const content = `
      <div style="text-align: center; margin-bottom: 10px;">
        <img src="${power.img}" alt="${safePowerName}" style="max-width: 100px; max-height: 100px; border: none;" />
      </div>
      <div style="display: flex; gap: 20px; margin-bottom: 8px; font-size: 0.9em;">
        <span><strong>Action:</strong> ${power.system.action || "—"}</span>
        <span><strong>Range:</strong> ${power.system.range || "—"}</span>
      </div>
      <div style="display: flex; gap: 20px; margin-bottom: 8px; font-size: 0.9em;">
        <span><strong>Opposed:</strong> ${power.system.opposed || "No"}</span>
        <span><strong>Sustained:</strong> ${power.system.sustained || "No"}</span>
      </div>
      <div class="form-group">
        <label>Power Level:</label>
        <select id="powerLevel" name="powerLevel">
          <option value="${POWER_LEVELS.FETTERED}">Fettered (PR ÷ 2, no Phenomena)</option>
          <option value="${POWER_LEVELS.UNFETTERED}" selected>Unfettered (Full PR, doubles risk)</option>
          <option value="${POWER_LEVELS.PUSH}">Push (+3 PR, auto Phenomena, Fatigue on doubles)</option>
        </select>
      </div>
      <div class="form-group" style="display: flex; gap: 20px; align-items: center;">
        <span><strong>Effective PR:</strong> <span id="effectivePR">${basePR}</span></span>
        <span><strong>WP Bonus:</strong> <input type="number" id="wpBonus" value="${FOCUS_POWER_BONUS_PER_PSY_RATING * basePR}" min="0" max="${FOCUS_POWER_BONUS_PER_PSY_RATING * basePR}" style="width: 50px;" /></span>
        <span style="font-size: 0.85em; color: #666;">(max +<span id="wpBonusMax">${FOCUS_POWER_BONUS_PER_PSY_RATING * basePR}</span>)</span>
      </div>
      <div class="form-group">
        <label>Modifier:</label>
        <input type="text" id="miscModifier" name="miscModifier" value="0" />
      </div>
    `;

    await foundry.applications.api.DialogV2.wait({
      window: { title: `Focus Power: ${safePowerName}` },
      content,
      render: (event, dialog) => {
        const el = dialog.element;
        const miscInput = el.querySelector("#miscModifier");
        if (miscInput) miscInput.addEventListener("input", function () {
          this.value = this.value.replace(/[^0-9+\-]/g, "");
        });
        const levelSelect = el.querySelector("#powerLevel");
        if (levelSelect) levelSelect.addEventListener("change", () => {
          const level = levelSelect.value;
          const ePR = PsychicCombatHelper.calculateEffectivePsyRating(basePR, level);
          const maxBonus = FOCUS_POWER_BONUS_PER_PSY_RATING * ePR;
          el.querySelector("#effectivePR").textContent = ePR;
          const wpInput = el.querySelector("#wpBonus");
          wpInput.max = maxBonus;
          wpInput.value = maxBonus;
          el.querySelector("#wpBonusMax").textContent = maxBonus;
        });
      },
      buttons: [
        {
          label: "Focus Power", action: "focus",
          callback: async (event, button, dialog) => {
            const el = dialog.element;
            const powerLevel = el.querySelector("#powerLevel").value;
            const miscModifier = parseInt(el.querySelector("#miscModifier").value) || 0;
            const effectivePR = PsychicCombatHelper.calculateEffectivePsyRating(basePR, powerLevel);
            const maxWpBonus = FOCUS_POWER_BONUS_PER_PSY_RATING * effectivePR;
            const wpBonus = Math.min(Math.max(parseInt(el.querySelector("#wpBonus").value) || 0, 0), maxWpBonus);
            const { targetNumber, modifierParts } = PsychicCombatHelper.buildFocusPowerModifiers(wp, wpBonus, miscModifier, psychicMods);

            const targetToken = game.user.targets?.first();
            const visibility = DamageCard.visibility();
            const isOpposed = power.system.opposed?.toLowerCase() === "yes";

            const hitRoll = await FoundryAdapter.evaluateRoll("1d100");
            const roll = hitRoll.total;
            const autoFail = roll >= FOCUS_POWER_AUTO_FAILURE;
            const effects = this.checkPsychicEffects(roll, powerLevel);
            const backlash = effects.phenomena && this.isTyranidPsyker(actor);
            const success = !autoFail && roll <= targetNumber && !backlash;
            const dos = success ? CombatDialogHelper.calculateDegreesOfSuccess(roll, targetNumber) : 0;

            const label = this.buildFocusPowerLabel(power.name, targetNumber, effectivePR, powerLevel, success, dos, roll, backlash);
            const phenomenaLine = this.buildPhenomenaLine(effects, powerLevel);
            const flavor = this.buildFocusPowerFlavor(label, modifierParts, phenomenaLine);

            const speaker = FoundryAdapter.getChatSpeaker(actor);

            const focus = { targetNumber, powerLevel, effectivePR, modifierParts, dos };
            const psychicOpposition = isOpposed ? {
              actorUuid: actor.uuid, powerUuid: power.uuid, focus,
              targetToken: CombatHelper.getTokenReference(targetToken),
              targetId: targetToken?.actor?.id ?? null,
              targetName: targetToken?.actor?.name ?? 'Target',
              targetWP: targetToken?.actor?.system?.characteristics?.[CHARACTERISTICS.WIL]?.value ?? 0
            } : null;

            if (success) {
              await CombatHelper.createAttackChatMessage(actor, power, hitRoll, flavor, 'psychic', {
                attackerToken: CombatHelper.getSourceToken(actor), targetToken, powerLevel, visibility, psychicOpposition
              });
            } else {
              await FoundryAdapter.sendRollToChat(hitRoll, { speaker, flavor });
            }

            await PsychicCombatHelper.handlePhenomenaAndFatigue(effects, psychicMods.noPerils, psychicMods.noPerilsSource, actor);

            if (success && !isOpposed && power.system.damageFormula) {
              await PsychicCombatHelper._rollPsychicDamage(actor, power, effectivePR, targetNumber, dos, {
                targetToken: targetToken ?? null, visibility, focus
              });
            }
          }
        },
        { label: "Cancel", action: "cancel" }
      ]
    });
  }

  static async #castCoreTyrantPower(actor, power, { key, range }) {
    const isAuthority = () => game.user.isGM && (!game.users?.activeGM || game.users.activeGM.id === game.user.id);
    const currentTurn = () => {
      const combat = game.combat;
      return combat?.started ? { combatId: combat.id, round: combat.round, turn: combat.turn } : null;
    };
    const turn = currentTurn();
    if (!isAuthority()) return FoundryAdapter.showNotification('warn', 'The active GM must resolve this power.');
    if (turn && game.combat.combatant?.actor !== actor) {
      return FoundryAdapter.showNotification('warn', 'The Hive Tyrant can manifest a power on its own turn.');
    }
    if (this.#pendingCoreCasts.has(actor.uuid)) return;
    if (turn && sameCastTurn(actor.getFlag('deathwatch', CORE_CAST_FLAG), turn)) {
      return FoundryAdapter.showNotification('warn', 'This Hive Tyrant has already manifested a power this turn.');
    }
    const source = (turn && game.combat.combatant.token?.object) || CombatHelper.getSourceToken(actor);
    if (!source?.center || !CombatHelper.getTokenReference(source)) {
      return FoundryAdapter.showNotification('warn', 'Place the Hive Tyrant on the current scene to measure the power’s range.');
    }

    const catalyst = key === 'catalyst';
    const scream = key === 'psychic-scream';
    const targetsInRange = () => {
      const targets = new Map();
      const actors = new Set();
      for (const token of canvas.tokens?.placeables ?? []) {
        const target = token.actor;
        const identity = target?.uuid ?? target;
        if (!target || target === actor || actors.has(identity) || target.statuses?.has('dead')
          || token.combatant?.isDefeated || CanvasHelper.measureDistance(source, token) > range) continue;
        const tyranid = hasTrait(target, 'tyranid');
        const eligible = catalyst ? target.type === 'horde' && tyranid
          : scream ? !hasTrait(target, 'machine') && !hasTrait(target, 'daemonic')
            : !tyranid && !hasCompendiumSource(target, 'enemies', 'Actor.enmychaos0000002');
        if (!eligible) continue;
        targets.set(token.id, token);
        actors.add(identity);
      }
      return targets;
    };
    const targets = targetsInRange();
    if (catalyst && !targets.size) {
      return FoundryAdapter.showNotification('warn', 'There is no Tyranid Horde within 75 m.');
    }
    const name = token => Sanitizer.escape(token.name ?? token.actor.name);
    const options = [...targets].map(([id, token]) => {
      const value = Sanitizer.escape(id);
      if (catalyst) return `<option value="${value}">${name(token)}</option>`;
      const test = token.actor.type === 'character' ? 'Kill-team Willpower −30' : 'Fear-based Willpower −30';
      return `<li><label><input type="checkbox" value="${value}"${scream ? ' checked' : ''}> ${name(token)}${scream ? '' : ` · ${test}`}</label></li>`;
    }).join('');
    const targetPrompt = catalyst
      ? `<label>Tyranid Horde <select>${options}</select></label><p>Roll 10 + 1d10 temporary Magnitude until the start of the Tyrant’s next turn.</p>`
      : `<p>${scream ? 'Confirm the living, sentient targets.' : 'Test each eligible target below. Mark failed tests only. Skip Space Marines outside the Kill-team.'}</p>${options ? `<ul>${options}</ul>` : '<p>No eligible targets.</p>'}`;

    this.#pendingCoreCasts.add(actor.uuid);
    try {
      const selected = await foundry.applications.api.DialogV2.wait({
        window: { title: power.name },
        content: `<p>Half Action · Automatic manifestation · ${range} m</p>${targetPrompt}`,
        rejectClose: false,
        buttons: [
          { action: 'cast', label: 'Manifest', callback: (_event, _button, dialog) => catalyst
            ? [dialog.element.querySelector('select').value]
            : Array.from(dialog.element.querySelectorAll('input:checked'), input => input.value) },
          { action: 'cancel', label: 'Cancel' }
        ]
      });
      if (!Array.isArray(selected)) return;
      const remaining = targetsInRange();
      const confirmed = [...new Set(selected)].map(id => targets.get(id))
        .filter(token => token && remaining.get(token.id) === token);
      if (catalyst && confirmed.length !== 1) {
        return FoundryAdapter.showNotification('warn', 'The selected Horde is no longer within range.');
      }
      const rolls = [];
      if (catalyst) rolls.push(await FoundryAdapter.evaluateRoll('1d10+10'));
      if (scream) {
        for (const _target of confirmed) rolls.push(await FoundryAdapter.evaluateRoll('1d10+8'));
      }
      if (!isAuthority() || !sameCastTurn(turn, currentTurn()) || (turn && game.combat.combatant?.actor !== actor)) {
        return FoundryAdapter.showNotification('warn', 'The combat turn or active GM changed. Manifest the power again if eligible.');
      }

      // Claim the turn before publishing damage or spending Cohesion.
      if (turn) await actor.setFlag('deathwatch', CORE_CAST_FLAG, turn);
      const visibility = DamageCard.visibility();
      if (scream && confirmed.length) {
        const intro = '<p>Shocking · Roll Toughness −30 for this hit. On failure, the GM applies Stunned for 1d5 rounds.</p>';
        for (const [index, token] of confirmed.entries()) {
          const hit = DamageCard.hit({ damageType: 'Impact', penetration: 0, location: 'Head', ignoreArmor: true }, rolls[index]);
          await DamageCard.publish(actor, power.name, token, CombatHelper.getTokenReference(token), [hit], visibility, {
            intro, deferHorde: true
          });
        }
        return;
      }

      let result = 'No eligible targets were confirmed.';
      let panic = '';
      if (catalyst) {
        result = `${name(confirmed[0])} gains ${rolls[0].total} Magnitude. Increase its maximum Magnitude by that amount, then remove the bonus at the start of the Tyrant’s next turn. Keep any losses recorded in the meantime.`;
      } else if (!scream && targets.size) {
        const losses = confirmed.filter(token => token.actor.type === 'character').length;
        if (losses) await CohesionHelper.applyCohesionDamage(losses);
        panic = confirmed.filter(token => token.actor.type !== 'character')
          .map(token => `<li>${name(token)} flees in panic. Move this token as the GM.</li>`).join('');
        result = `Kill-team Cohesion loss · ${losses}.`;
      }
      await DamageCard.post({
        content: `<p><strong>${Sanitizer.escape(power.name)}</strong> · ${result}</p>${panic ? `<ul>${panic}</ul>` : ''}`,
        speaker: FoundryAdapter.getChatSpeaker(actor), rolls
      }, visibility);
    } finally {
      this.#pendingCoreCasts.delete(actor.uuid);
    }
  }

  static async confirmFury(targetNumber, defender) {
    const roll = await FoundryAdapter.evaluateRoll('1d100');
    const success = roll.total < FOCUS_POWER_AUTO_FAILURE && roll.total <= targetNumber;
    if (!defender) return { confirmed: success, roll, targetNumber };

    const defenderRoll = await FoundryAdapter.evaluateRoll('1d100');
    const dos = success ? CombatDialogHelper.calculateDegreesOfSuccess(roll.total, targetNumber) : 0;
    const result = this.resolveOpposedTest(dos, defender.wp, defenderRoll.total, defender.modifier, defender.successBonus);
    return {
      confirmed: success && (!result.targetSuccess || result.psykerWins),
      roll, targetNumber, defenderRoll, defenderTargetNumber: result.targetNumber
    };
  }

  static async completeOpposition(message, { wp, modifier, manual, visibility: defenderVisibility }) {
    const context = message.getFlag('deathwatch', 'psychicOpposition');
    if (!context || !message.isOwner || message.isContentVisible === false
      || message.getFlag('deathwatch', 'psychicOppositionResolved') || this.#resolvingOpposition.has(message.id)) return;
    const visibility = DamageCard.intersectVisibility(DamageCard.visibility(message), defenderVisibility);
    if (!visibility) {
      FoundryAdapter.showNotification('warn', 'Choose a roll mode that shares at least one viewer with the Focus Power Test.');
      return;
    }

    this.#resolvingOpposition.add(message.id);
    try {
      const actor = await fromUuid(context.actorUuid);
      const power = await fromUuid(context.powerUuid);
      const reference = context.targetToken;
      const targetToken = reference ? game.scenes.get(reference.sceneId)?.tokens.get(reference.tokenId) : null;
      if (!actor || !power || (context.targetId && targetToken?.actor?.id !== context.targetId)) {
        FoundryAdapter.showNotification('warn', 'The original psyker, power, or target is unavailable.');
        return;
      }
      const roll = manual === null ? await FoundryAdapter.evaluateRoll('1d100') : null;
      const targetRoll = roll?.total ?? manual;
      const focus = context.focus;
      const result = this.resolveOpposedTest(focus.dos, wp, targetRoll, modifier);
      const manifests = !result.targetSuccess || result.psykerWins;
      const defender = { wp, modifier, successBonus: 0, targetNumber: result.targetNumber, roll: targetRoll };
      const intro = `<p>${this.buildOpposedResultMessage(Sanitizer.escape(context.targetName), wp, targetRoll, { ...result, psykerWins: manifests }, Sanitizer.escape(power.name), focus.dos)}</p>`;
      const rolls = roll ? [roll] : [];

      await FoundryAdapter.updateDocument(message, { 'flags.deathwatch.psychicOppositionResolved': true });
      if (!message.getFlag('deathwatch', 'psychicOppositionResolved')) return;
      if (manifests && power.system.damageFormula) {
        await this._rollPsychicDamage(actor, power, focus.effectivePR, focus.targetNumber, focus.dos, {
          targetToken, defender, visibility, intro, rolls, focus
        });
      } else {
        await DamageCard.post({
          content: intro, rolls, speaker: FoundryAdapter.getChatSpeaker(targetToken?.actor ?? actor),
          flags: { deathwatch: { psychicDamageTest: { focus, defender } } }
        }, visibility);
      }
    } finally {
      this.#resolvingOpposition.delete(message.id);
    }
  }

  /**
   * Roll psychic power damage after a successful Focus Power Test.
   *
   * Supports weapon qualities attached to psychic powers:
   * - Tearing: Roll damage twice and take the higher result
   * - Tainted: Add actor's Corruption Bonus to damage
   *
   * @param {Object} actor - Actor document
   * @param {Object} power - Psychic power item
   * @param {number} effectivePR - Effective Psy Rating used
   * @param {number} targetNumber - Focus Power target number (for Righteous Fury)
   * @param {number} dos - Degrees of success
   */
  /* istanbul ignore next */
  static async _rollPsychicDamage(actor, power, effectivePR, targetNumber, dos, {
    targetToken = game.user.targets?.first(), visibility = DamageCard.visibility(),
    defender, intro, rolls, focus
  } = {}) {
    const damageFormula = this.substitutePR(power.system.damageFormula, effectivePR);

    // Calculate penetration - evaluate formula after PR substitution
    let penetration = 0;
    if (power.system.penetrationFormula) {
      const penFormula = this.substitutePR(power.system.penetrationFormula, effectivePR);
      try {
        // Use Function constructor to safely evaluate arithmetic expressions like "2*4"
        penetration = Function(`'use strict'; return (${penFormula})`)();
      } catch (e) {
        // Fallback to parseInt for simple numbers
        penetration = parseInt(penFormula) || 0;
      }
    }

    const damageType = power.system.damageType || "Energy";

    const targetActor = targetToken?.actor;
    const tokenInfo = CombatHelper.getTokenReference(targetToken);

    // Check for weapon qualities (can be string or object with id property)
    const hasFlame = power.system.attachedQualities?.some(q => (typeof q === 'string' ? q : q.id) === 'flame');
    const hasTearing = power.system.attachedQualities?.some(q => (typeof q === 'string' ? q : q.id) === 'tearing');
    const hasTainted = power.system.attachedQualities?.some(q => (typeof q === 'string' ? q : q.id) === 'tainted');
    const toxicTest = await WeaponQualityHelper.getToxicTest(power);
    const felling = WeaponQualityHelper.getFellingValue(power.system.attachedQualities);

    // Flame quality: create flamer-style chat message for Flame Attack macro consumption
    if (hasFlame) {
      const damageRoll = await FoundryAdapter.evaluateRoll(damageFormula);
      const damage = damageRoll.total;
      const range = parseInt(power.system.range?.match(/\d+/)?.[0]) || 30; // Extract first number from range string
      const timestamp = Date.now();
      const safePowerName = Sanitizer.escape(power.name);

      // Play flame animation if target is selected (optional)
      const attackerToken = actor.getActiveTokens?.()?.[0] || game.canvas?.tokens?.controlled?.[0];

      if (attackerToken && targetToken) {
        const { AnimationHelper } = await import('../ui/animation-helper.mjs');
        const librariesAvailable = AnimationHelper.areAnimationLibrariesAvailable();

        if (librariesAvailable) {
          void AnimationHelper.playFlameAnimation(attackerToken, targetToken, range);
        }
      }

      await CombatHelper.createFlamerDamageMessage(actor, power.name, damageRoll, {
        damage,
        penetration,
        damageType,
        range,
        title: 'Psychic Flame',
        toxicTest
      });

      return; // Exit early for flame powers
    }

    // Horde hit calculation
    let numHits = 1;
    if (targetActor?.type === "horde") {
      numHits = targetActor.system.calculateHitsReceived({
        isPsychic: true,
        effectivePR
      });
    }

    const hits = [];
    const damageBonus = hasTainted ? Math.floor((actor.system.corruption?.current || 0) / 10) : 0;
    for (let i = 0; i < numHits; i++) {
      let damageRoll = await FoundryAdapter.evaluateRoll(damageFormula);
      let discardedRoll;
      if (hasTearing) {
        const second = await FoundryAdapter.evaluateRoll(damageFormula);
        discardedRoll = second;
        if (second.total > damageRoll.total) {
          discardedRoll = damageRoll;
          damageRoll = second;
        }
      }

      const fury = await RighteousFuryHelper.resolveHit(damageRoll, {
        actor, targetNumber, confirm: () => this.confirmFury(targetNumber, defender)
      });
      hits.push(DamageCard.hit({
        penetration, damageType, location: 'Body', degreesOfSuccess: dos, tokenInfo,
        ...(felling && { felling }),
        ...(toxicTest && { toxicTest })
      }, damageRoll, fury, damageRoll.total + damageBonus, discardedRoll ? [discardedRoll] : []));
    }
    await DamageCard.publish(actor, power.name, targetToken, tokenInfo, hits, visibility, {
      intro, rolls, psychicDamageTest: focus && { focus, defender: defender ?? null }
    });
  }
}
