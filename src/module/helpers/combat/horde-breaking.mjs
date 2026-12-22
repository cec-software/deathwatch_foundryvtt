import { FoundryAdapter } from '../foundry-adapter.mjs';
import { Sanitizer } from '../sanitizer.mjs';
import { CHARACTERISTICS } from '../constants/characteristic-constants.mjs';

const BREAKING_THRESHOLD = 25;
const PENALTY_THRESHOLD = 50;
const BREAKING_PENALTY = -10;
const FEARLESS = 'tal00000000002';
const DISCIPLINED = 'trt000000000012';
const FIGHTING_WITHDRAWAL = 'trt000000000014';

function hasRuleItem(actor, type, id, legacyNames) {
  return actor.items?.some(item => {
    if (item.type !== type) return false;
    const key = item.system?.key || item.system?.compendiumId;
    if (key) return key === id;
    const sources = [item._stats?.compendiumSource, item.flags?.core?.sourceId];
    return sources.some(source => source?.endsWith(`.${id}`)) || legacyNames.includes(item.name);
  }) ?? false;
}

/**
 * Deathwatch Core p. 360 and Living Errata v1.1, p. 3.
 */
export class HordeBreakingHelper {
  static #checking = new WeakSet();

  static async checkAtTurnStart(combat, combatantId, userId) {
    const combatant = combat.combatants.get(combatantId);
    const actor = combatant?.actor;
    const canCheck = () => game.user.id === userId && game.users?.activeGM?.id === userId
      && combat.started && combat.combatants.get(combatantId)?.actor === actor;
    if (actor?.type !== 'horde' || combatant.isDefeated || combatant.defeated || !canCheck()
        || this.#checking.has(actor)) return;

    this.#checking.add(actor);
    try {
      const { combatId, pendingLoss, pendingTurn } = actor.system.hordeBreaking ?? {};
      const result = this.checkBreaking(actor, combat.id);
      if (result.autoBreaks) {
        await this.applyBroken(actor, true);
      } else if (result.needsTest && await this.promptBreakingTest(actor, result) === null) {
        return;
      }

      // Preserve a qualifying loss recorded while the GM was rolling.
      const latest = actor.system.hordeBreaking;
      if (canCheck() && combatId === combat.id && pendingLoss &&
          latest?.combatId === combatId && latest.pendingTurn === pendingTurn && latest.pendingLoss === pendingLoss) {
        await FoundryAdapter.updateDocument(actor, {
          'system.hordeBreaking.pendingLoss': 0,
          'system.hordeBreaking.pendingTurn': ''
        });
      }
    } finally {
      this.#checking.delete(actor);
    }
  }

  static getCombatTurn(actor, game, token, combatId) {
    const matches = combat => combat?.started && combat.current?.combatantId
      && combat.combatants.some(combatant => combatant.actor === actor
        && (!token || combatant.token?.uuid === token.uuid));
    const encounters = [...(game.combats?.values() ?? [])].filter(matches);
    const active = encounters.filter(combat => combat.isActive ?? combat.active);
    const requested = combatId ? game.combats?.get(combatId) : game.combat;
    const combat = matches(requested) ? requested
      : (active.length === 1 ? active[0] : encounters.length === 1 ? encounters[0] : null);
    if (!combat) return null;
    const { combatantId } = combat.current;
    return { combatId: combat.id, turn: `${combat.round}:${combatantId}` };
  }

  /**
   * Track damage in the active combatant's turn, keeping a qualifying loss
   * pending until the Horde's own turn.
   */
  static trackMagnitudeLoss(horde, { combatId, turn }, loss) {
    const previous = horde.hordeBreaking;
    const state = previous?.combatId === combatId ? previous : {};
    const turnLoss = (state.turn === turn ? state.turnLoss : 0) + loss;
    const qualifies = turnLoss * 100 >= horde.wounds.max * BREAKING_THRESHOLD;

    return {
      combatId,
      turn,
      turnLoss,
      pendingLoss: qualifies ? Math.max(turnLoss, state.pendingLoss || 0) : (state.pendingLoss || 0),
      pendingTurn: qualifies ? turn : (state.pendingTurn || '')
    };
  }

  /**
   * Check if horde should make a breaking test at start of its turn.
   * Called by combat turn start hook (GM only).
   *
   * @param {Actor} actor - Horde actor
   * @param {string} combatId - Combat whose pending Magnitude loss applies
   * @returns {Object} Breaking check result
   * @property {boolean} return.shouldCheck - Whether any check is needed
   * @property {boolean} return.autoBreaks - Whether horde auto-breaks
   * @property {boolean} return.needsTest - Whether WP test is needed
   * @property {number} return.penalty - WP test penalty
   * @property {number} return.percentLost - Percentage lost in a qualifying turn
   * @property {number} return.currentPercent - Current magnitude percentage
   */
  static checkBreaking(actor, combatId = actor.system?.hordeBreaking?.combatId) {
    if (actor.type !== 'horde' || actor.statuses?.has('dead') || actor.statuses?.has('broken')) {
      return { shouldCheck: false };
    }

    const { wounds, hordeBreaking } = actor.system;
    const currentMagnitude = wounds.max - (wounds.value || 0);
    if (currentMagnitude <= 0 || hasRuleItem(actor, 'talent', FEARLESS, ['Fearless'])) {
      return { shouldCheck: false };
    }

    const magnitudeLost = hordeBreaking?.combatId === combatId ? hordeBreaking?.pendingLoss || 0 : 0;
    const percentLost = (magnitudeLost * 100) / wounds.max;
    const currentPercent = (currentMagnitude * 100) / wounds.max;
    const belowBreakingThreshold = currentPercent < BREAKING_THRESHOLD;
    if (!belowBreakingThreshold && percentLost < BREAKING_THRESHOLD) {
      return { shouldCheck: false, percentLost, currentPercent };
    }

    const hasDisciplined = hasRuleItem(actor, 'trait', DISCIPLINED, ['Disciplined', 'Disciplined (Horde)']);
    const autoBreaks = belowBreakingThreshold && !hasDisciplined;
    const penalty = belowBreakingThreshold || (currentPercent < PENALTY_THRESHOLD && !hasDisciplined)
      ? BREAKING_PENALTY : 0;
    return {
      shouldCheck: true,
      autoBreaks,
      needsTest: !autoBreaks,
      penalty,
      percentLost,
      currentPercent,
      hasDisciplined
    };
  }

  /**
   * Prompt GM for horde breaking test.
   * Shows dialog with WP test, auto-rolls and applies result.
   *
   * @param {Actor} actor - Horde actor
   * @param {Object} checkResult - Result from checkBreaking()
   * @returns {Promise<boolean|null>} Whether the Horde holds, or null if dismissed
   */
  static async promptBreakingTest(actor, checkResult) {
    const { penalty, percentLost, currentPercent, hasDisciplined } = checkResult;
    const wp = actor.system.characteristics[CHARACTERISTICS.WIL]?.value || 0;
    const targetNumber = wp + penalty;
    const disciplinedTest = hasDisciplined && currentPercent < BREAKING_THRESHOLD;
    const reason = disciplinedTest
      ? 'Disciplined Horde below 25% Magnitude'
      : `Lost ${percentLost.toFixed(0)}% Magnitude in one turn`;
    const penaltyReason = disciplinedTest ? 'Disciplined below 25%' : 'below 50%';

    const safeActorName = Sanitizer.escape(actor.name);
    const content = `
      <div class="horde-breaking-test" style="color: #f0f0f0;">
        <p style="color: #f0f0f0;"><strong>${safeActorName}</strong> — ${reason}</p>
        <p style="color: #f0f0f0;"><strong>Current Status:</strong> ${currentPercent.toFixed(0)}% remaining</p>
        <hr style="border-color: #666;">
        <p style="color: #f0f0f0;"><strong>Base Willpower:</strong> ${wp} ${penalty !== 0 ? `(${penalty}, ${penaltyReason})` : ''}</p>
        <div style="margin: 10px 0;">
          <label for="situational-modifier" style="display: block; margin-bottom: 4px; color: #f0f0f0;">
            <strong>Situational Modifier:</strong>
          </label>
          <input type="number" id="situational-modifier" name="situational-modifier" value="0"
                 style="width: 80px; padding: 4px; background: #2a2a2a; color: #f0f0f0; border: 1px solid #555;" step="10" />
          <span style="margin-left: 8px; font-size: 0.9em; color: #bbb;">(+10 for advantage, -10 for difficulty)</span>
        </div>
        <p style="color: #f0f0f0;"><strong>Base Target Number:</strong> <span id="target-display">${targetNumber}</span></p>
        <p class="notification info" style="color: #88ccff; background: #1a3a4a; padding: 8px; border-radius: 4px;">Roll 1d100 ≤ Target Number or the horde breaks!</p>
      </div>
      <script>
        document.getElementById('situational-modifier').addEventListener('input', (e) => {
          const modifier = parseInt(e.target.value) || 0;
          const newTarget = ${targetNumber} + modifier;
          document.getElementById('target-display').textContent = newTarget;
        });
      </script>
    `;

    const result = await foundry.applications.api.DialogV2.wait({
      window: { title: `${actor.name} - Horde Breaking Test` },
      content,
      rejectClose: false,
      buttons: [
        {
          label: "Roll Test",
          action: "roll",
          callback: async (event, button, dialog) => {
            const modifierInput = dialog.element.querySelector('#situational-modifier');
            const situationalModifier = parseInt(modifierInput?.value) || 0;
            const finalTarget = targetNumber + situationalModifier;

            const roll = await new Roll('1d100').evaluate();
            const success = roll.total <= finalTarget;

            const flavorParts = [`<strong>Horde Breaking Test</strong>`];
            if (penalty !== 0) flavorParts.push(`WP ${wp} ${penalty} (${penaltyReason})`);
            if (situationalModifier !== 0) flavorParts.push(`${situationalModifier > 0 ? '+' : ''}${situationalModifier} situational`);
            flavorParts.push(`Target: ${finalTarget}`);
            flavorParts.push(success ? '✅ <strong style="color: green;">HOLDS!</strong>' : '❌ <strong style="color: red;">BREAKS!</strong>');

            await roll.toMessage({
              speaker: FoundryAdapter.getChatSpeaker(actor),
              flavor: flavorParts.join('<br>'),
              whisper: [game.user.id]
            });

            if (!success) {
              await this.applyBroken(actor, false);
            }

            return success;
          }
        },
        {
          label: "Cancel",
          action: "cancel"
        }
      ],
      default: "roll"
    });

    return typeof result === 'boolean' ? result : null;
  }

  /**
   * Apply Broken status to horde.
   * Sets the Broken condition and posts the retreat instructions.
   *
   * @param {Actor} actor - Horde actor
   * @param {boolean} autoBreak - Whether this is an automatic break (vs failed test)
   * @returns {Promise<void>}
   */
  static async applyBroken(actor, autoBreak = false) {
    if (actor.statuses?.has('broken') || actor.statuses?.has('dead')) return;

    if (actor.setCondition) {
      await actor.setCondition('broken', true);
    }

    const safeActorName = Sanitizer.escape(actor.name);
    const horde = actor.system;
    const maxMagnitude = horde.wounds.max || 0;
    const currentMagnitude = maxMagnitude - (horde.wounds.value || 0);
    const currentPercent = ((currentMagnitude / maxMagnitude) * 100).toFixed(0);

    const reason = autoBreak
      ? `<p style="color: #ff4444; font-weight: bold;">Magnitude below 25% (${currentPercent}% remaining) - automatically breaks!</p>`
      : `<p style="color: #ff4444; font-weight: bold;">Failed Willpower test!</p>`;
    const fightingWithdrawal = hasRuleItem(actor, 'trait', FIGHTING_WITHDRAWAL, [
      'Fighting Withdrawal', 'Fighting Withdrawal (Horde)'
    ]);
    const { half, full, charge, run } = horde.movement ?? {};
    const movement = [half, full, charge, run].filter(Number.isFinite);
    const fleeDistance = movement.length ? `up to ${Math.max(...movement)} m` : 'at its highest movement rate';
    const retreat = fightingWithdrawal
      ? 'Withdraw at an appropriate movement rate and continue making ranged attacks while retreating.'
      : `Flee ${fleeDistance} along a route chosen by the GM.`;

    await FoundryAdapter.createChatMessage({
      content: `
        <div class="horde-broken" style="border: 3px solid #cc0000; padding: 12px; background: rgba(139, 0, 0, 0.2);">
          <h3 style="color: #ff0000; margin-top: 0; font-weight: bold; text-shadow: 0 0 10px #ff0000;">💀 HORDE BREAKS!</h3>
          <p style="font-size: 1.1em;"><strong style="color: #ffffff;">${safeActorName}</strong> <span style="color: #ffffff;">has broken!</span></p>
          ${reason}
          <p style="font-size: 0.95em; color: #dddddd;"><em>${retreat}</em></p>
        </div>
      `,
      speaker: FoundryAdapter.getChatSpeaker(actor)
    });
  }
}
