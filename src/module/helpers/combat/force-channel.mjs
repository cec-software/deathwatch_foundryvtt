import { CHARACTERISTICS, FOCUS_POWER_AUTO_FAILURE, FOCUS_POWER_BONUS_PER_PSY_RATING, HIT_LOCATIONS, POWER_LEVELS, POWER_LEVEL_LABELS } from "../constants/index.mjs";
import { FoundryAdapter } from "../foundry-adapter.mjs";
import { ModifierCollector } from "../character/modifier-collector.mjs";
import { Sanitizer } from "../sanitizer.mjs";
import { CombatDialogHelper } from "./combat-dialog.mjs";
import { CombatHelper } from "./combat.mjs";
import { PsychicCombatHelper } from "./psychic-combat.mjs";

export class ForceChannel {
  static #resolving = new Set();

  static async #getHit(message) {
    let hit = message?.getFlag('deathwatch', 'forceChannel');
    if (!hit && message?.content?.includes('force-channel-btn')) {
      // Damage cards created before the flag stored the target in the button
      // and the location in the first line of the card.
      const card = new DOMParser().parseFromString(message.content, 'text/html');
      const button = card.querySelector('.force-channel-btn');
      if (!button) return null;
      const { attackerId, targetId, sceneId, tokenId } = button.dataset;
      const location = message.content.match(/<\/strong> to ([^<]+)<br\s*\/?\s*>/i)?.[1];
      hit = { attackerId, targetId, location, tokenInfo: sceneId && tokenId ? { sceneId, tokenId } : null };
    }
    if (!hit || !HIT_LOCATIONS.includes(hit.location)) return null;

    const attacker = hit.attackerUuid
      ? await fromUuid(hit.attackerUuid)
      : FoundryAdapter.getActor(hit.attackerId);
    const target = hit.tokenInfo
      ? game.scenes.get(hit.tokenInfo.sceneId)?.tokens.get(hit.tokenInfo.tokenId)?.actor
      : FoundryAdapter.getActor(hit.targetId);
    if (!attacker || !target || target.type === 'horde') return null;
    return { attacker, target, location: hit.location, tokenInfo: hit.tokenInfo };
  }

  static async prompt(message) {
    if (message.getFlag('deathwatch', 'forceChannelUsed')) return;
    const hit = await this.#getHit(message);
    if (!hit) {
      FoundryAdapter.showNotification('warn', 'The original Force hit is unavailable.');
      return;
    }
    if (!game.user.isGM && !hit.attacker.isOwner) {
      FoundryAdapter.showNotification('warn', 'You need permission to channel for this attacker.');
      return;
    }
    if (!(hit.attacker.system.psyRating?.value > 0)) {
      FoundryAdapter.showNotification('warn', 'This attacker has no Psy Rating.');
      return;
    }
    if (!game.users?.activeGM && !(message.isOwner && (game.user.isGM || hit.target.isOwner))) {
      FoundryAdapter.showNotification('warn', 'An active GM is needed to resolve this Force hit.');
      return;
    }

    const choices = await foundry.applications.api.DialogV2.wait({
      window: { title: 'Force Weapon Channeling' },
      content: `<div class="form-group">
        <label for="force-power-level">Power Level</label>
        <select id="force-power-level" name="powerLevel">
          <option value="${POWER_LEVELS.FETTERED}">Fettered (half PR, no Phenomena)</option>
          <option value="${POWER_LEVELS.UNFETTERED}" selected>Unfettered (full PR, Phenomena on doubles)</option>
          <option value="${POWER_LEVELS.PUSH}">Push (+3 PR, Phenomena, Fatigue on doubles)</option>
        </select>
      </div>
      <div class="form-group">
        <label for="force-psy-rating-bonus">Add ${FOCUS_POWER_BONUS_PER_PSY_RATING} × effective Psy Rating to Focus Power</label>
        <input id="force-psy-rating-bonus" name="usePsyRatingBonus" type="checkbox" checked>
      </div>
      <div class="form-group">
        <label for="force-focus-modifier">Focus Power Modifier</label>
        <input id="force-focus-modifier" name="focusModifier" type="number" value="0" min="-60" max="60" step="1">
      </div>
      <div class="form-group">
        <label for="force-defender-modifier">Defender Willpower Modifier</label>
        <input id="force-defender-modifier" name="defenderModifier" type="number" value="0" min="-60" max="60" step="1">
      </div>`,
      rejectClose: false,
      buttons: [
        {
          label: 'Channel', action: 'channel', default: true,
          callback: (_event, _button, dialog) => ({
            powerLevel: dialog.element.querySelector('#force-power-level').value,
            usePsyRatingBonus: dialog.element.querySelector('#force-psy-rating-bonus').checked,
            focusModifier: Number(dialog.element.querySelector('#force-focus-modifier').value),
            defenderModifier: Number(dialog.element.querySelector('#force-defender-modifier').value)
          })
        },
        { label: 'Cancel', action: 'cancel', callback: () => null }
      ]
    });
    if (!choices?.powerLevel) return;

    const request = { ...choices, messageId: message.id };
    const activeGM = game.users?.activeGM;
    if (activeGM && activeGM.id !== game.user.id) {
      await FoundryAdapter.createChatMessage({
        content: 'Force channeling requested.',
        whisper: [activeGM.id],
        flags: { deathwatch: { forceChannelRequest: request } }
      });
    } else {
      await this.resolve(request, game.user);
    }
  }

  static async resolve({ messageId, powerLevel, usePsyRatingBonus = false, focusModifier = 0, defenderModifier = 0 }, requester) {
    if (!requester || typeof messageId !== 'string'
      || !Object.hasOwn(POWER_LEVEL_LABELS, powerLevel) || typeof usePsyRatingBonus !== 'boolean') return;
    const validModifier = value => Number.isInteger(value) && Math.abs(value) <= 60;
    if (!validModifier(focusModifier) || !validModifier(defenderModifier)) return;

    const message = game.messages.get(messageId);
    if (!message?.isOwner || message.getFlag('deathwatch', 'forceChannelUsed') || this.#resolving.has(messageId)) return;

    this.#resolving.add(messageId);
    try {
      const hit = await this.#getHit(message);
      if (!hit || !(requester.isGM || hit.attacker.testUserPermission(requester, 'OWNER'))) return;
      if (!(game.user.isGM || hit.target.isOwner) || !(hit.attacker.system.psyRating?.value > 0)) return;

      // Reserve the single attempt before any rolls or side effects.
      await FoundryAdapter.updateDocument(message, { 'flags.deathwatch.forceChannelUsed': true });
      await this.#roll(hit, { powerLevel, usePsyRatingBonus, focusModifier, defenderModifier });
    } finally {
      this.#resolving.delete(messageId);
    }
  }

  static async #roll({ attacker, target, location, tokenInfo }, { powerLevel, usePsyRatingBonus, focusModifier, defenderModifier }) {
    const willpower = attacker.system.characteristics?.[CHARACTERISTICS.WIL];
    const defenderWillpower = target.system.characteristics?.[CHARACTERISTICS.WIL];
    const focusSuccessBonus = willpower?.unnaturalMultiplier > 1 ? willpower.unnaturalMultiplier : 0;
    const defenderSuccessBonus = defenderWillpower?.unnaturalMultiplier > 1 ? defenderWillpower.unnaturalMultiplier : 0;
    const effectivePR = PsychicCombatHelper.calculateEffectivePsyRating(attacker.system.psyRating.value, powerLevel) + focusSuccessBonus;
    const wpBonus = usePsyRatingBonus ? FOCUS_POWER_BONUS_PER_PSY_RATING * effectivePR : 0;
    const focusAdjustment = focusModifier + (attacker.system.fatigue?.penalty ?? 0);
    const defenderAdjustment = defenderModifier + (target.system.fatigue?.penalty ?? 0);
    const modifiers = ModifierCollector.collectAllModifiers(attacker, Array.from(attacker.items.values()));
    const psychicMods = PsychicCombatHelper.collectPsychicModifiers(modifiers);
    const { targetNumber, modifierParts } = PsychicCombatHelper.buildFocusPowerModifiers(
      willpower?.value ?? 0, wpBonus, focusAdjustment, psychicMods, { capTarget: false }
    );
    const focusRoll = await FoundryAdapter.evaluateRoll('1d100');
    const defenderRoll = await FoundryAdapter.evaluateRoll('1d100');
    const focusSuccess = focusRoll.total < FOCUS_POWER_AUTO_FAILURE && focusRoll.total <= targetNumber;
    const focusDoS = focusSuccess ? CombatDialogHelper.calculateDegreesOfSuccess(focusRoll.total, targetNumber) + focusSuccessBonus : 0;
    const opposed = PsychicCombatHelper.resolveOpposedTest(
      focusDoS, defenderWillpower?.value ?? 0, defenderRoll.total, defenderAdjustment, defenderSuccessBonus
    );
    const channels = focusSuccess && (!opposed.targetSuccess || opposed.psykerWins);
    const effects = PsychicCombatHelper.checkPsychicEffects(focusRoll.total, powerLevel);
    const speaker = FoundryAdapter.getChatSpeaker(attacker);

    let flavor = `<strong>Force: Channel Psychic Energy (${POWER_LEVEL_LABELS[powerLevel]})</strong>`;
    flavor += `<br>${Sanitizer.escape(attacker.name)}: ${focusRoll.total} vs ${targetNumber} (${focusSuccess ? `${focusDoS} DoS` : 'failed'})`;
    flavor += `<br>${Sanitizer.escape(target.name)}: ${defenderRoll.total} vs ${opposed.targetNumber} (${opposed.targetSuccess ? `${opposed.targetDoS} DoS` : 'failed'})`;
    flavor += channels
      ? `<br>Channeling succeeds with ${opposed.netDoS} net DoS.`
      : '<br>The Force attack deals no additional damage.';
    const phenomena = PsychicCombatHelper.buildPhenomenaLine(effects, powerLevel);
    flavor = PsychicCombatHelper.buildFocusPowerFlavor(flavor, modifierParts.map(part => Sanitizer.escape(part)), phenomena);

    await FoundryAdapter.sendRollToChat(focusRoll, { speaker, flavor });
    await PsychicCombatHelper.handlePhenomenaAndFatigue(effects, psychicMods.noPerils, psychicMods.noPerilsSource, attacker);
    if (!channels || opposed.netDoS <= 0) return;

    const damageRoll = await FoundryAdapter.evaluateRoll(`${opposed.netDoS}d10`);
    await FoundryAdapter.sendRollToChat(damageRoll, {
      speaker, flavor: 'Force channeling damage ignores Armour and Toughness Bonus.'
    });
    await CombatHelper.applyDamageWithPermissionCheck(target, {
      damage: damageRoll.total, penetration: 0, damageType: 'Energy',
      ignoresArmourAndToughness: true, location, tokenInfo
    });
  }
}
