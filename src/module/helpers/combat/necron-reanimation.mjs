import { recordedContentIdentity } from '../../migrations/content-sources.mjs';
import { FoundryAdapter } from '../foundry-adapter.mjs';
import { Sanitizer } from '../sanitizer.mjs';
import { CHARACTERISTICS } from '../constants/characteristic-constants.mjs';
import { ROLL_CONSTANTS } from '../constants/index.mjs';
import { HordeBreakingHelper } from './horde-breaking.mjs';

export const NECRON_REANIMATION_SETTING = 'necronReanimationAutomation';

const NECRON_TRAIT_ID = 'trtnecro00000001';
const REGENERATION_TRAIT_ID = 'trt000000000031';
const REANIMATION_PENALTY = 20;
const PHASE_OUT_DEGREES = 3;
const MAGNITUDE_PER_EXTRA_RECOVERY = 10;

// The enemies pack records the actor's embedded item as the runtime source.
const embeddedNecron = new Set([
  'hinecr0200000003', 'hinecr0100000003', 'einecr0100000003', 'einecr0200000003', 'einecr0300000003',
  'einecr0400000003', 'einecr0500000001', 'einecr0600000001', 'einecr0700000001', 'einecr0800000001',
  'einecr0900000001', 'einecr1000000001', 'einecr1100000001', 'einecr1200000001', 'einecr1300000001',
  'einecr1400000001', 'einecr1500000001', 'einecr1600000001', 'einecr1700000001', 'einecr1800000001',
  'einecr1900000001', 'einecr2000000001', 'einecr2100000001', 'einecr2200000001', 'einecr2300000001'
]);
const embeddedRegeneration = new Set([
  'hinecr0100000013', 'einecr0100000011', 'einecr0200000015', 'einecr0400000008', 'einecr0500000008',
  'einecr0600000008', 'einecr0700000008', 'einecr0800000008', 'einecr0900000008', 'einecr1000000008',
  'einecr1100000008', 'einecr1200000008', 'einecr1300000008', 'einecr1600000009', 'einecr1700000009',
  'einecr1800000010', 'einecr1900000008', 'einecr2000000008', 'einecr2100000009', 'einecr2200000008',
  'einecr2300000008'
]);

function matchesTrait(item, key, sharedId, embeddedIds) {
  if (item.type !== 'trait') return false;
  if (item.system?.key) return item.system.key === key;
  if (item._sourceId) return item._sourceId === sharedId;
  const source = recordedContentIdentity(item);
  if (source) return source === `Compendium.deathwatch.traits.Item.${sharedId}`
    || (source.startsWith('Compendium.deathwatch.enemies.Actor.') && embeddedIds.has(source.split('.').at(-1)));
  return item._id === sharedId || embeddedIds.has(item._id);
}

function reanimationState(combatant) {
  return combatant.flags?.deathwatch?.reanimation ?? {};
}

function defeatedStatus() {
  return globalThis.CONFIG?.specialStatusEffects?.DEFEATED ?? 'dead';
}

function recoveryState(combatant) {
  const { actor } = combatant;
  const { max, value: damageTaken } = actor.system.wounds ?? {};
  const markerEffectIds = Array.from(actor.effects?.values() ?? [])
    .filter(effect => effect.active && (effect.statuses.has(defeatedStatus()) || effect.statuses.has('unconscious')))
    .map(effect => effect.id);
  return {
    max, damageTaken, markerEffectIds,
    dead: actor.statuses?.has(defeatedStatus()) ?? false,
    unconscious: actor.statuses?.has('unconscious') ?? false,
    defeated: Boolean(combatant.defeated)
  };
}

function isDown(actor, state) {
  return state.dead || state.unconscious || state.defeated
    || (actor.type === 'horde' && state.damageTaken >= state.max);
}

function changeOrder(left, right) {
  return (left.round - right.round) || ((left.turn ?? -1) - (right.turn ?? -1));
}

export class NecronReanimation {
  static #queues = new WeakMap();
  static #lastTurns = new WeakMap();

  static getRating(actor) {
    if (!['enemy', 'horde'].includes(actor?.type)) return 0;
    const items = Array.from(actor.items?.values() ?? []);
    if (!items.some(item => matchesTrait(item, 'necron', NECRON_TRAIT_ID, embeddedNecron))) return 0;
    for (const item of items) {
      if (!matchesTrait(item, 'regeneration', REGENERATION_TRAIT_ID, embeddedRegeneration)) continue;
      const rating = item.flags?.deathwatch?.regenerationRating;
      if (Number.isInteger(rating) && rating > 0) return rating;
    }
    return 0;
  }

  static resolveAttempt({ target, roll }) {
    if (roll <= target) return 'restore';
    return Math.floor((roll - target) / ROLL_CONSTANTS.DEGREES_DIVISOR) >= PHASE_OUT_DEGREES ? 'phase-out' : 'retry';
  }

  static getRecoveryUpdate({ max, damageTaken, rating, kind }) {
    const remaining = Math.max(0, max - damageTaken);
    const recovered = kind === 'regenerate-horde' ? rating + Math.floor(remaining / MAGNITUDE_PER_EXTRA_RECOVERY) : rating;
    return { 'system.wounds.value': Math.max(0, kind === 'reanimate' ? max - recovered : damageTaken - recovered) };
  }

  static shouldRetainCombatant(combatant) {
    if (!combatant?.parent?.started || !this.getRating(combatant.actor)) return false;
    const receipt = reanimationState(combatant).reanimate;
    return !(receipt?.complete && receipt.outcome === 'phase-out') && isDown(combatant.actor, recoveryState(combatant));
  }

  static async onTurnChange(combat, prior, current) {
    const userId = FoundryAdapter.getUser().id;
    if (!this.#hasAuthority(combat, userId) || !current?.round) return;
    const incoming = { ...current };
    const outgoing = prior?.round && prior.combatantId ? { ...prior } : null;
    if (outgoing) {
      if (changeOrder(incoming, outgoing) <= 0
          || (incoming.round === outgoing.round && incoming.combatantId === outgoing.combatantId)) return;
    } else if (!incoming.combatantId) return;

    const recovery = (this.#queues.get(combat) ?? Promise.resolve()).then(async () => {
      if (!this.#hasAuthority(combat, userId)) return false;
      const last = this.#lastTurns.get(combat);
      if (last && (incoming.round < last.round ||
          (incoming.round === last.round && last.combatants.has(incoming.combatantId)))) return false;
      if (FoundryAdapter.getSetting('deathwatch', NECRON_REANIMATION_SETTING) !== false) {
        await this.#recoverTurn(combat, userId, outgoing, incoming);
      }
      if (!this.#hasAuthority(combat, userId)) return false;
      // Phase-outs can shift all subsequent turn indices within the round.
      const combatants = last?.round === incoming.round ? last.combatants : new Set();
      combatants.add(incoming.combatantId);
      this.#lastTurns.set(combat, { round: incoming.round, combatants });
      return true;
    });
    this.#queues.set(combat, recovery.catch(() => {}));
    if (await recovery) await HordeBreakingHelper.checkAtTurnStart(combat, incoming.combatantId, userId);
  }

  static #hasAuthority(combat, userId) {
    const user = FoundryAdapter.getUser();
    return Boolean(userId) && combat.started && user.isGM && user.id === userId && game.users?.activeGM?.id === userId
      && (!game.combats?.get || game.combats.get(combat.id) === combat);
  }

  static #findCombatant(combat, userId, id, actorUuid) {
    if (!this.#hasAuthority(combat, userId)) return null;
    const combatant = combat.combatants.get(id);
    return combatant?.actor?.uuid === actorUuid ? combatant : null;
  }

  static async #recoverTurn(combat, userId, outgoing, incoming) {
    for (const combatant of Array.from(combat.combatants.values())) {
      const { reanimate, regenerate } = reanimationState(combatant);
      if (reanimate && (!reanimate.complete || reanimate.outcome === 'phase-out')) {
        await this.#finishAttempt(combat, userId, combatant.id, 'reanimate', reanimate);
      }
      if (regenerate && !regenerate.complete) {
        await this.#finishAttempt(combat, userId, combatant.id, 'regenerate', regenerate);
      }
    }
    if (outgoing) {
      for (const combatant of Array.from(combat.combatants.values())) {
        if (this.shouldRetainCombatant(combatant)) await this.#attempt(combat, userId, combatant, 'reanimate', outgoing);
      }
    }
    const combatant = combat.combatants.get(incoming.combatantId);
    if (!combatant || !this.getRating(combatant.actor)) return;
    const state = recoveryState(combatant);
    if (state.damageTaken > 0 && !isDown(combatant.actor, state)) {
      await this.#attempt(combat, userId, combatant, 'regenerate', incoming);
    }
  }

  static async #attempt(combat, userId, combatant, kind, stamp) {
    const { id, actor } = combatant;
    if (!this.#findCombatant(combat, userId, id, actor.uuid)) return;
    const previous = reanimationState(combatant)[kind];
    if (previous && (stamp.round < previous.round ||
        (stamp.round === previous.round && stamp.combatantId === previous.turnCombatantId))) return;
    const state = recoveryState(combatant);
    if (!(state.max > 0) || !Number.isFinite(state.damageTaken)) return;
    const toughness = actor.system.characteristics?.[CHARACTERISTICS.TG]?.value;
    if (!Number.isFinite(toughness)) return;
    const reanimate = kind === 'reanimate';
    const target = toughness - (reanimate ? REANIMATION_PENALTY : 0);
    const { total: roll } = await FoundryAdapter.evaluateRoll('1d100');
    const outcome = reanimate ? this.resolveAttempt({ target, roll }) : roll <= target ? 'restore' : 'failed';
    const recoveryKind = reanimate ? 'reanimate' : actor.type === 'horde' ? 'regenerate-horde' : 'regenerate-enemy';
    const wounds = outcome === 'restore'
      ? this.getRecoveryUpdate({ ...state, rating: this.getRating(actor), kind: recoveryKind }) : null;
    const receipt = {
      round: stamp.round, turn: stamp.turn, turnCombatantId: stamp.combatantId,
      actorUuid: actor.uuid, state, target, roll, outcome,
      damageTaken: wounds?.['system.wounds.value'] ?? state.damageTaken, complete: false
    };
    const live = this.#findCombatant(combat, userId, id, actor.uuid);
    if (!live) return;
    await this.#saveReceipt(live, kind, receipt);
    await this.#finishAttempt(combat, userId, id, kind, receipt);
  }

  static async #saveReceipt(combatant, kind, receipt) {
    await FoundryAdapter.updateDocument(combatant, { [`flags.deathwatch.reanimation.${kind}`]: receipt });
  }

  static async #finishAttempt(combat, userId, id, kind, receipt) {
    const find = () => {
      const current = this.#findCombatant(combat, userId, id, receipt.actorUuid);
      const saved = current && reanimationState(current)[kind];
      return saved && !changeOrder(saved, receipt) && saved.turnCombatantId === receipt.turnCombatantId
        && saved.roll === receipt.roll && saved.outcome === receipt.outcome ? current : null;
    };
    let combatant = find();
    if (!combatant || (receipt.complete && receipt.outcome !== 'phase-out')) return;
    const { actor } = combatant;
    const stateMatches = current => {
      const state = recoveryState(current);
      if (state.max !== receipt.state.max) return false;
      const baseline = state.damageTaken === receipt.state.damageTaken;
      const applyingRestore = receipt.applying && state.damageTaken === receipt.damageTaken;
      if (!baseline && !applyingRestore) return false;
      if (state.markerEffectIds.some(id => !receipt.state.markerEffectIds.includes(id))) return false;
      return ['dead', 'unconscious', 'defeated'].every(key =>
        state[key] === receipt.state[key] || (kind === 'reanimate' && applyingRestore && !state[key]));
    };
    const canContinue = async () => {
      combatant = find();
      if (!combatant) return false;
      if (stateMatches(combatant)) return true;
      await this.#saveReceipt(combatant, kind, { ...receipt, outcome: 'superseded', complete: true });
      if (this.#findCombatant(combat, userId, id, receipt.actorUuid)) {
        await this.#report(actor, 'Recovery state changed. The GM can adjudicate the attempt.', userId);
      }
      return false;
    };

    if (!await canContinue()) return;
    if (receipt.outcome === 'restore') {
      if (!receipt.applying) {
        receipt = { ...receipt, applying: true };
        await this.#saveReceipt(combatant, kind, receipt);
        if (!await canContinue()) return;
      }
      if (combatant.actor.system.wounds.value !== receipt.damageTaken) {
        await FoundryAdapter.updateDocument(combatant.actor, { 'system.wounds.value': receipt.damageTaken });
      }
      if (kind === 'reanimate') {
        for (const status of [defeatedStatus(), 'unconscious']) {
          if (!await canContinue()) return;
          const combinedEffects = Array.from(combatant.actor.effects?.values() ?? [])
            .filter(effect => effect.active && effect.statuses.size > 1 && effect.statuses.has(status));
          for (const { id: effectId } of combinedEffects) {
            if (!await canContinue()) return;
            const effect = combatant.actor.effects.get(effectId);
            if (effect?.active && effect.statuses.size > 1 && effect.statuses.has(status)) {
              await FoundryAdapter.updateDocument(effect, { statuses: [...effect.statuses].filter(id => id !== status) });
            }
          }
          if (!await canContinue()) return;
          if (combatant.actor.statuses?.has(status)) await combatant.actor.toggleStatusEffect(status, { active: false });
        }
        if (!await canContinue()) return;
        if (combatant.defeated) await FoundryAdapter.updateDocument(combatant, { defeated: false });
      }
    }

    if (!await canContinue()) return;
    if (!receipt.complete) await this.#saveReceipt(combatant, kind, { ...receipt, complete: true });
    if (receipt.outcome === 'phase-out') {
      if (!await canContinue()) return;
      await FoundryAdapter.deleteEmbeddedDocuments(combat, 'Combatant', [id]);
      if (this.#hasAuthority(combat, userId)) await this.#report(actor, `rolls ${receipt.roll} vs ${receipt.target} and phases out.`);
    } else if (find()) {
      if (receipt.outcome === 'retry') {
        await this.#report(actor, `rolls ${receipt.roll} vs ${receipt.target} and will retry at the end of the next turn.`, userId);
      } else if (receipt.outcome === 'restore') {
        const remaining = receipt.state.max - receipt.damageTaken;
        const resource = actor.type === 'horde' ? 'Magnitude' : 'Wounds';
        const action = kind === 'reanimate' ? 'reanimates' : 'regenerates';
        await this.#report(actor, `rolls ${receipt.roll} vs ${receipt.target} and ${action} with ${remaining} ${resource} remaining.`);
      }
    }
  }

  static async #report(actor, message, gmId) {
    await FoundryAdapter.createChatMessage({
      speaker: FoundryAdapter.getChatSpeaker(actor),
      content: `<p><strong>${Sanitizer.escape(actor.name)}</strong> ${message}</p>`,
      ...(gmId && { whisper: [gmId] })
    });
  }
}
