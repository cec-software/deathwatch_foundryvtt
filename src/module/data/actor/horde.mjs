import DeathwatchEnemy from './enemy.mjs';
import { CombatDialogHelper } from '../../helpers/combat/combat-dialog.mjs';
import { HordeCombatHelper } from '../../helpers/combat/horde-combat.mjs';
import { HordeBreakingHelper } from '../../helpers/combat/horde-breaking.mjs';
import { FoundryAdapter } from '../../helpers/foundry-adapter.mjs';
import { Sanitizer } from '../../helpers/sanitizer.mjs';
import { DamageCard } from '../../helpers/ui/damage-card.mjs';

const { fields } = foundry.data;
const pendingMagnitudeUpdates = new WeakMap();

/**
 * Horde DataModel for groups of weaker enemies (Ork Boyz, Tyranid Gaunts, etc.).
 *
 * Hordes use Magnitude instead of individual wounds:
 * - **Magnitude**: Number of enemies in the horde (1-100+)
 * - **Health**: Magnitude × 10 (e.g., magnitude 30 = 300 wounds)
 * - **Damage**: Each 10 damage = −1 magnitude
 * - **Single armor value**: No hit locations, one armor for whole horde
 *
 * **Horde combat rules** (Deathwatch Core p. 357):
 * - Melee DoS-based hits: 1 DoS = 1 hit, 3 DoS = 1d5 hits, 5 DoS = 1d10 hits
 * - Blast: Each impact scores hits equal to its rating×
 * - Explosive: One additional hit per successful ranged attack
 * - Power Field: +1d5 magnitude damage
 *
 * @extends {DeathwatchEnemy}
 * @example
 * // Ork Boyz horde with magnitude 30
 * const orkHorde = game.actors.getName("Ork Mob");
 * const magnitude = orkHorde.system.wounds.max / 10; // 30
 * const armor = orkHorde.system.armor; // 4 (applies to all hits)
 */
export default class DeathwatchHorde extends DeathwatchEnemy {

  static defineSchema() {
    const schema = super.defineSchema();
    schema.gearArmor = new fields.NumberField({ initial: 0, min: 0, integer: true });
    schema.hordeBreaking = new fields.ObjectField({ initial: {} });
    return schema;
  }

  /** @override */
  getArmorValue(_location) {
    return (this.gearArmor || 0) + (this.naturalArmorValue || 0);
  }

  /** @override */
  getDefenses(_location) {
    return {
      armorValue: (this.gearArmor || 0) + (this.naturalArmorValue || 0),
      naturalArmorValue: this.naturalArmorValue || 0,
      toughnessBonus: this.characteristics?.tg?.baseMod || 0,
      unnaturalToughnessMultiplier: this.characteristics?.tg?.unnaturalMultiplier || 1
    };
  }

  /**
   * Calculate hits received using horde rules (blast, flame, melee DoS).
   * @override
   */
  calculateHitsReceived(options) {
    return HordeCombatHelper.calculateHordeHits(options);
  }

  /** @override */
  prepareDerivedData() {
    super.prepareDerivedData();
    this.armor = (this.gearArmor || 0) + (this.naturalArmorValue || 0);
  }

  /**
   * Apply damage as magnitude reduction. Each hit that penetrates reduces magnitude by 1.
   * @override
   */
  async receiveDamage(options) {
    const { tokenInfo } = options;
    const token = tokenInfo ? game.scenes.get(tokenInfo.sceneId)?.tokens.get(tokenInfo.tokenId) : undefined;
    return this.receiveBatchDamage([options], token);
  }

  /**
   * Apply multiple hits as a single magnitude update with one summary message.
   * @param {Array<Object>} hits - Array of damage options per hit
   */
  async receiveBatchDamage(hits, token = this.parent.token, combatId, chat) {
    const actor = this.parent;
    const combatTurn = HordeBreakingHelper.getCombatTurn(actor, game, token, combatId);
    const activeGM = game.users?.activeGM;

    // Use one client for encounter damage so overlapping batches share the same update queue.
    const routeToGM = combatTurn && activeGM && activeGM.id !== game.user.id;
    const canUpdate = game.user.isGM || actor.testUserPermission(game.user, "OWNER");

    if (!canUpdate || routeToGM) {
      game.socket.emit('system.deathwatch', {
        type: 'applyHordeBatchDamage',
        actorId: actor.id,
        tokenUuid: token?.uuid,
        combatId: combatTurn?.combatId,
        hits: hits,
        ...(chat && { chat }),
        userId: game.user.id,
        userName: game.user.name
      });
      return;
    }

    // Direct execution - user has permission
    const baseArmorValue = (this.gearArmor || 0) + (this.naturalArmorValue || 0);
    const toughnessBonus = this.characteristics?.tg?.baseMod || 0;
    const unnaturalMultiplier = this.characteristics?.tg?.unnaturalMultiplier || 1;

    let totalMagnitudeLost = 0;
    const hitResults = [];

    for (const hit of hits) {
      const { damage, penetration, isPrimitive = false,
        isRazorSharp = false, degreesOfSuccess = 0, isMeltaRange = false,
        magnitudeBonusDamage = 0, devastatingRating = 0, location = 'Body', ignoresNaturalArmour = false } = hit;

      const naturalArmor = ignoresNaturalArmour ? this.naturalArmorValue || 0 : 0;
      const armorValue = hit.ignoreArmor === true ? 0 : Math.max(0, baseArmorValue - naturalArmor);

      const effectiveTB = CombatDialogHelper.effectiveToughnessBonus(toughnessBonus, unnaturalMultiplier, hit.felling);
      const baseLost = HordeCombatHelper.calculateMagnitudeReduction(
        damage, armorValue, penetration, effectiveTB,
        { isPrimitive, isRazorSharp, degreesOfSuccess, isMeltaRange }
      );
      const penetrated = baseLost > 0;
      const baseLoss = devastatingRating + (penetrated ? baseLost + magnitudeBonusDamage : 0);
      const lost = hit.stormOfIron ? baseLoss * 2 : baseLoss;
      totalMagnitudeLost += lost;
      hitResults.push({ damage, penetration, location, lost, penetrated, devastatingRating, effectiveTB });
    }

    const bonuses = hitResults.map(hit => hit.effectiveTB);
    const effectiveTB = new Set(bonuses).size === 1 ? bonuses[0] : bonuses.join(', ');
    let outcome = null;
    if (totalMagnitudeLost > 0) {
      for (const hit of hits) hit.beforeDamageEffects?.();
      outcome = await this._applyMagnitudeLoss(totalMagnitudeLost, combatTurn);
    }
    if (chat) {
      const summary = outcome
        ? `Loses ${outcome.actualLoss} Magnitude (${Math.max(0, outcome.maxMagnitude - outcome.newMagnitude)}/${outcome.maxMagnitude})${outcome.destroyed ? ' · Horde destroyed' : ''}`
        : 'Armour and Toughness absorb all damage';
      const breakdowns = hits.map(({ breakdown, ...options }) => ({ ...breakdown, options }));
      return DamageCard.post({
        speaker: FoundryAdapter.getChatSpeaker(actor),
        content: DamageCard.render(chat.title, breakdowns, {
          intro: `${chat.intro}<p>${summary} · Armour ${baseArmorValue} · TB ${effectiveTB}</p>`,
          outcomes: hitResults.map((hit, index) => {
            const mitigation = hit.penetrated ? 'Penetrated' : 'Absorbed';
            const result = hit.devastatingRating > 0
              ? `${mitigation} · Devastating +${hit.devastatingRating} Magnitude damage`
              : mitigation;
            return hits[index].stormOfIron && hit.lost > 0 ? result + ' \u00b7 Storm of Iron \u00d72' : result;
          })
        }),
        rolls: [...chat.rolls, ...breakdowns.flatMap(hit => hit.rolls)],
        ...(chat.psychicDamageTest && { flags: { deathwatch: { psychicDamageTest: chat.psychicDamageTest } } })
      }, chat.visibility);
    }

    const visibility = hits[0]?.chatVisibility;
    const ignoresArmor = hits.every(hit => hit.ignoreArmor === true);
    const armor = ignoresArmor ? 'Armour ignored' : `Armor: ${baseArmorValue}`;
    const postDamage = content => {
      const data = { content, speaker: FoundryAdapter.getChatSpeaker(actor) };
      return visibility ? DamageCard.post(data, visibility) : FoundryAdapter.createChatMessage(data);
    };
    if (outcome) {
      const { newMagnitude, maxMagnitude, destroyed } = outcome;
      const magnitudeBonusDamage = hits[0]?.magnitudeBonusDamage || 0;
      const devastatingDamage = hitResults.reduce((total, hit) => total + hit.devastatingRating, 0);

      let message = `<strong>${actor.name}</strong> takes <strong>${hits.length}</strong> hit${hits.length > 1 ? 's' : ''}, loses <strong style="color: red;">${totalMagnitudeLost} Magnitude</strong> (${newMagnitude}/${maxMagnitude})`;
      message += `<br><em>${armor} | TB: ${effectiveTB}</em>`;
      if (magnitudeBonusDamage > 0) {
        message += `<br><em>+${magnitudeBonusDamage} bonus Magnitude per penetrating hit</em>`;
      }
      if (devastatingDamage > 0) message += `<br><em>Devastating: +${devastatingDamage} Magnitude damage</em>`;

      if (hits.some(hit => hit.stormOfIron)) message += '<br><em>Storm of Iron \u00d72 on qualifying hits</em>';
      if (hits.length > 1) {
        const penetrating = hitResults.filter(r => r.penetrated).length;
        const absorbed = hitResults.length - penetrating;
        message += `<details style="margin-top:4px;"><summary style="cursor:pointer; font-size:0.85em;">${penetrating} penetrating, ${absorbed} absorbed — click for details</summary>`;
        message += `<table style="width:100%; font-size:0.85em; margin-top:4px; border-collapse:collapse;">`;
        message += `<tr style="border-bottom:1px solid #999;"><th>#</th><th>Dmg</th><th>Pen</th><th>Result</th></tr>`;
        for (let i = 0; i < hitResults.length; i++) {
          const r = hitResults[i];
          const result = r.lost > 0
            ? `<span style="color:red;">-${r.lost} Mag</span>${r.penetrated ? '' : ' (absorbed · Devastating)'}`
            : `<span style="color:gray;">Absorbed</span>`;
          message += `<tr><td>${i + 1}</td><td>${r.damage}</td><td>${r.penetration}</td><td>${result}</td></tr>`;
        }
        message += `</table></details>`;
      }

      if (destroyed) {
        message += `<br><strong style="color: darkred; font-size: 1.1em;">☠ HORDE DESTROYED ☠</strong>`;
      }

      await postDamage(message);

    } else {
      const safeActorName = Sanitizer.escape(actor.name);
      const absorbedBy = ignoresArmor ? 'toughness absorbs' : 'armor and toughness absorb';
      await postDamage(`<strong>${safeActorName}</strong> takes <strong>${hits.length}</strong> hit${hits.length > 1 ? 's' : ''} — ${absorbedBy} all damage<br><em>${armor} | TB: ${effectiveTB}</em>`);
    }
  }

  async _applyMagnitudeLoss(loss, combatTurn) {
    const actor = this.parent;
    const previous = pendingMagnitudeUpdates.get(actor);
    // Serialize updates so separate damage batches read the latest Magnitude and turn counter.
    const pending = Promise.resolve(previous).catch(() => {}).then(async () => {
      const horde = actor.system;
      const maxMagnitude = horde.wounds.max || 0;
      const previousLoss = horde.wounds.value || 0;
      const newMagnitude = previousLoss + loss;
      const actualLoss = Math.min(loss, Math.max(0, maxMagnitude - previousLoss));
      const destroyed = newMagnitude >= maxMagnitude;
      const update = { "system.wounds.value": newMagnitude };
      if (combatTurn) update["system.hordeBreaking"] = HordeBreakingHelper.trackMagnitudeLoss(horde, combatTurn, loss);
      await FoundryAdapter.updateDocument(actor, update);
      if (destroyed && actor.setCondition) await actor.setCondition('dead', true);
      return { newMagnitude, maxMagnitude, destroyed, actualLoss };
    });
    pendingMagnitudeUpdates.set(actor, pending);
    try {
      return await pending;
    } finally {
      if (pendingMagnitudeUpdates.get(actor) === pending) pendingMagnitudeUpdates.delete(actor);
    }
  }
}
