import { resolveGorget } from '../../helpers/combat/gorget.mjs';
import DeathwatchDataModel from '../base-document.mjs';
import { CombatDialogHelper } from '../../helpers/combat/combat-dialog.mjs';
import { FoundryAdapter } from '../../helpers/foundry-adapter.mjs';
import { ChatMessageBuilder } from '../../helpers/ui/chat-message-builder.mjs';
import { Validation } from '../../helpers/validation.mjs';
import { Sanitizer } from '../../helpers/sanitizer.mjs';
import { SkillLoader } from '../../helpers/character/skill-loader.mjs';
import { ModifierCollector } from '../../helpers/character/modifier-collector.mjs';
import { CyberneticHelper } from '../../helpers/cybernetic-helper.mjs';
import { applyKrootArmourRestriction } from '../../helpers/character/kroot-armour.mjs';
import { ARMOR_FIELDS_BY_HIT_LOCATION } from '../../helpers/constants/combat-constants.mjs';
import { isTouchedByTheFates } from '../item/touched-by-the-fates.mjs';
import { isLegacyBlindedModifier } from '../item/blind.mjs';
import { DamageCard } from '../../helpers/ui/damage-card.mjs';
import { recordedContentIdentity } from '../../migrations/content-sources.mjs';

const { fields } = foundry.data;
const TRUE_GRIT_ID = 'tal00000000261';

/**
 * Base DataModel for all Deathwatch actor types.
 * Provides shared wounds and fatigue schemas, and default combat methods.
 * @extends {DeathwatchDataModel}
 */
export default class DeathwatchActorBase extends DeathwatchDataModel {
  static migrateData(source) {
    if (Array.isArray(source?.modifiers) && source.modifiers.some(isLegacyBlindedModifier)) {
      source.modifiers = source.modifiers.filter(modifier => !isLegacyBlindedModifier(modifier));
    }
    return super.migrateData(source);
  }

  /**
   * Prepare base characteristics shared by all actor types.
   * Handles skill loading, modifier collection/application, and movement calculation.
   * Returns itemsArray and allModifiers for actor-specific processing.
   *
   * @returns {{itemsArray: Item[], allModifiers: Object[]}} Items and collected modifiers
   * @protected
   */
  _prepareBaseCharacteristics() {
    const actor = this.parent;

    // Load skills from skills registry
    if (this.skills) {
      this.skills = SkillLoader.loadSkills(this.skills);
    }

    // Convert items collection to array
    const itemsArray = this._getItemsArray();

    // Collect all modifiers from items, talents, traits, etc.
    const collectedModifiers = ModifierCollector.collectAllModifiers(actor, itemsArray);

    // Kroot trait eligibility uses current worn AP after armor modifiers.
    ModifierCollector.applyArmorModifiers(itemsArray, collectedModifiers);
    const allModifiers = applyKrootArmourRestriction(itemsArray, collectedModifiers, this.gearArmor);

    // Apply characteristic modifiers
    ModifierCollector.applyCharacteristicModifiers(this.characteristics, allModifiers);

    // Apply skill modifiers
    if (this.skills) {
      ModifierCollector.applySkillModifiers(this.skills, allModifiers);
    }

    // Apply combat-related modifiers
    this.initiativeBonus = ModifierCollector.applyInitiativeModifiers(allModifiers);
    ModifierCollector.applyWoundModifiers(this.wounds, allModifiers);
    ModifierCollector.applyFatigueModifiers(this.fatigue, this.characteristics?.tg?.mod || 0);

    this.naturalArmorValue = ModifierCollector.calculateNaturalArmor(allModifiers);

    // Apply weapon own modifiers (after characteristics computed)
    for (const item of itemsArray) {
      if (item.type === 'weapon') {
        item.system._applyOwnModifiers();
      }
    }

    // Some enemy profiles use the Agility Bonus before bonus modifiers.
    const agility = this.characteristics?.ag;
    const agBonus = this.useBaseAgilityBonusForMovement ? agility?.baseMod : agility?.mod;
    if (!this.movement) this.movement = {};
    ModifierCollector.applyMovementModifiers(this.movement, agBonus ?? 0, allModifiers, this.movementAdjustments);

    return { itemsArray, allModifiers };
  }

  /**
   * Convert actor items collection to array.
   * Handles Map, Array, and generic iterable cases.
   *
   * @returns {Item[]} Array of item documents
   * @protected
   */
  _getItemsArray() {
    const actor = this.parent;
    return actor.items instanceof Map
      ? Array.from(actor.items.values())
      : Array.isArray(actor.items)
        ? actor.items
        : Array.from(actor.items);
  }

  /**
   * Apply psyker-specific modifiers (Psy Rating and Force Weapons).
   * Used by Character and Enemy actors that can be psykers.
   *
   * @param {Item[]} itemsArray - Actor's items
   * @param {Object[]} allModifiers - Collected modifiers
   * @protected
   */
  _applyPsykerModifiers(itemsArray, allModifiers) {
    if (!this.psyRating) return;

    ModifierCollector.applyPsyRatingModifiers(this.psyRating, allModifiers);

    // Apply force weapon modifiers after psy rating is computed
    for (const item of itemsArray) {
      if (item.type === 'weapon') {
        item.system.applyForceWeaponModifiers();
      }
    }
  }

  /**
   * Shared characteristic schema factory.
   * Used by Character, NPC, and Enemy actor types.
   *
   * @param {boolean} [includeDamage=false] - Whether to include damage field (for NPC/Enemy)
   * @returns {foundry.data.fields.SchemaField} Characteristic schema
   */
  static _characteristicFields(includeDamage = false) {
    const schema = {
      value: new fields.NumberField({ initial: 0, min: 0, integer: true }),
      base: new fields.NumberField({ initial: 0, min: 0, integer: true }),
      bonus: new fields.NumberField({ initial: 0, min: 0, integer: true })
    };

    // NPC and Enemy actors track characteristic damage
    if (includeDamage) {
      schema.damage = new fields.NumberField({ initial: 0, min: 0, integer: true });
    }

    // Advances tracking (all actor types)
    schema.advances = new fields.SchemaField({
      simple: new fields.BooleanField({ initial: false }),
      intermediate: new fields.BooleanField({ initial: false }),
      trained: new fields.BooleanField({ initial: false }),
      expert: new fields.BooleanField({ initial: false })
    });

    return new fields.SchemaField(schema);
  }

  static defineSchema() {
    const schema = super.defineSchema();

    schema.wounds = new fields.SchemaField({
      value: new fields.NumberField({ initial: 0, min: 0, integer: true }),
      base: new fields.NumberField({ initial: 0, min: 0, integer: true }),
      max: new fields.NumberField({ initial: 0, min: 0, integer: true })
    });

    schema.fatigue = new fields.SchemaField({
      value: new fields.NumberField({ initial: 0, min: 0, integer: true }),
      max: new fields.NumberField({ initial: 0, min: 0, integer: true })
    });

    // Enemy classification (human, xenos, chaos) — used by Deathwatch Training
    schema.classification = new fields.StringField({ initial: "human", blank: false });

    return schema;
  }

  /**
   * Whether this actor type can trigger Righteous Fury.
   * Characters override this check. NPCs and enemies need the trait.
   * @returns {boolean}
   */
  canRighteousFury() {
    const actor = this.parent;
    return ['npc', 'enemy'].includes(actor?.type) && Array.from(actor.items?.values() ?? []).some(isTouchedByTheFates);
  }

  /**
   * Get armor value for a hit location.
   * Combines equipped armor item value with natural armor from traits.
   * @param {string} location - Hit location name
   * @returns {number}
   */
  getArmorValue(location, facing) {
    const actor = this.parent;
    const equippedArmor = actor.items.find(i => i.type === 'armor' && i.system.equipped);
    const naturalArmor = this.naturalArmorValue || 0;

    if (!equippedArmor) return naturalArmor;

    const armorField = ARMOR_FIELDS_BY_HIT_LOCATION[location];
    const profile = resolvePowerArmor(equippedArmor, actor.items);
    if (profile && armorField) {
      const system = equippedArmor.system;
      const bonus = system[armorField] - (system[armorField + '_base'] ?? system[armorField]);
      if (armorField === 'head' && !profile.systems.helmet) return naturalArmor;
      return naturalArmor + Math.max(0, wornAP(profile, armorField, facing) + bonus);
    }
    const itemArmor = armorField ? (equippedArmor.system[armorField] || 0) : 0;
    return itemArmor + naturalArmor;
  }

  /**
   * Get defensive stats for damage calculation.
   * @param {string} location - Hit location name
   * @returns {{armorValue: number, naturalArmorValue: number, toughnessBonus: number, unnaturalToughnessMultiplier: number, locationToughnessBonus: number}}
   */
  getDefenses(location, facing) {
    return {
      armorValue: this.getArmorValue(location, facing),
      naturalArmorValue: this.naturalArmorValue || 0,
      toughnessBonus: this.characteristics?.tg?.baseMod || 0,
      unnaturalToughnessMultiplier: this.characteristics?.tg?.unnaturalMultiplier || 1,
      locationToughnessBonus: location === 'Body' ? CyberneticHelper.getBodyToughnessBonus(this.parent) : 0
    };
  }

  /**
   * Calculate effective hits received from an attack.
   * Default: pass through baseHits unchanged.
   * @param {Object} options - Attack options
   * @param {number} options.baseHits - Hits from normal calculation
   * @returns {number}
   */
  calculateHitsReceived(options) {
    return options.baseHits || 1;
  }

  /**
   * Apply damage to this actor. Default: wound-based with critical damage.
   * @param {Object} options - Damage options
   */
  async receiveDamage(options) {
    options = await resolveGorget(this.parent, options);
    const actor = this.parent;
    const { damage, penetration, location, damageType = 'Impact', felling = 0, isPrimitive = false,
      isRazorSharp = false, degreesOfSuccess = 0, isScatter = false, isLongOrExtremeRange = false,
      isShocking = false, isToxic = false, toxicDamageFormula, toxicTest, hasDrainLife = false, attackerActor = null,
      isMeltaRange = false, charDamageEffect = null, forceWeaponData = null, tokenInfo = null,
      ignoresNaturalArmour = false, ignoresArmourAndToughness = false, criticalDamageBonus = 0 } = options;

    const ignoreArmor = options.ignoreArmor === true;
    const coverArmorPoints = ignoreArmor || ignoresArmourAndToughness
      ? 0 : Validation.requireNonNegativeInt(options.coverArmorPoints ?? 0, "Cover AP");
    const defenses = this.getDefenses(location, options.facing);
    let effectiveArmorValue = defenses.armorValue;
    if (ignoreArmor || ignoresArmourAndToughness) effectiveArmorValue = 0;
    else if (ignoresNaturalArmour) effectiveArmorValue = Math.max(0, effectiveArmorValue - defenses.naturalArmorValue);
    const damageResult = CombatDialogHelper.calculateDamageResult({
      damage, penetration, felling, isPrimitive, isRazorSharp, degreesOfSuccess,
      isScatter, isLongOrExtremeRange, armorValue: effectiveArmorValue, coverArmorPoints,
      toughnessBonus: ignoresArmourAndToughness ? 0 : defenses.toughnessBonus,
      locationToughnessBonus: ignoresArmourAndToughness ? 0 : defenses.locationToughnessBonus,
      unnaturalToughnessMultiplier: defenses.unnaturalToughnessMultiplier, isMeltaRange
    });
    // Unarmed damage that reaches Toughness can cause Fatigue even without Wounds.
    const damageAfterArmor = damage - damageResult.effectiveArmor;
    const gainsFatigue = options.isUnarmed === true && damageAfterArmor > 0
      && damageAfterArmor >= damageResult.effectiveTB;
    const fatigueUpdate = gainsFatigue ? { 'system.fatigue.value': (this.fatigue?.value ?? 0) + 1 } : {};
    const fatigueMessage = gainsFatigue ? '<br>Gains 1 Fatigue.' : '';

    if (damageResult.woundsTaken > 0) {
      const currentWounds = this.wounds.value || 0;
      const maxWounds = this.wounds.max || 0;
      const { newWounds: baseNewWounds, isCritical, criticalDamage: baseCriticalDamage } = CombatDialogHelper.calculateCriticalDamage(
        currentWounds, damageResult.woundsTaken, maxWounds
      );
      const attackBonus = isCritical ? criticalDamageBonus : 0;
      const hasTrueGrit = isCritical && actor.items && this._getItemsArray().some(item =>
        item.type === 'talent' && (
          item.system?.compendiumId === TRUE_GRIT_ID
          || item._sourceId === TRUE_GRIT_ID
          || recordedContentIdentity(item) === `Compendium.deathwatch.talents.Item.${TRUE_GRIT_ID}`
        )
      );
      const incomingCriticalDamage = baseCriticalDamage + attackBonus - Math.max(0, currentWounds - maxWounds);
      const reduction = hasTrueGrit ? incomingCriticalDamage - Math.ceil(incomingCriticalDamage / 2) : 0;
      const criticalDamage = baseCriticalDamage + attackBonus - reduction;
      const newWounds = baseNewWounds + attackBonus - reduction;
      const woundsTaken = reduction > 0 ? newWounds - currentWounds : damageResult.woundsTaken;

      options.beforeDamageEffects?.();
      await FoundryAdapter.updateDocument(actor, { "system.wounds.value": newWounds, ...fatigueUpdate });

      const drainLifeMessage = (hasDrainLife && attackerActor)
        ? `<button class="drain-life-test-btn" data-attacker-id="${attackerActor.id}" data-target-id="${actor.id}">Drain Life: Opposed Willpower Test</button>`
        : '';
      const message = CombatDialogHelper.buildDamageMessage(
        actor.name, woundsTaken, location, damage, ignoreArmor ? 0 : defenses.armorValue, penetration,
        damageResult.effectiveArmor, damageResult.effectiveTB, isCritical, criticalDamage, actor.id,
        damageType, isShocking, isToxic, drainLifeMessage, charDamageEffect, forceWeaponData, tokenInfo, attackBonus, coverArmorPoints, reduction,
        toxicTest ?? (isToxic ? { damageFormula: toxicDamageFormula } : null)
      );

      const safeActorName = Sanitizer.escape(actor.name);
      FoundryAdapter.showNotification(
        isCritical ? 'warn' : 'info',
        isCritical ? `${safeActorName} is taking CRITICAL DAMAGE!` : `${safeActorName} takes ${damageResult.woundsTaken} wounds!`
      );
      const messageData = {
        content: message + fatigueMessage,
        speaker: FoundryAdapter.getChatSpeaker(actor),
        ...(forceWeaponData && {
          flags: {
            deathwatch: {
              forceChannel: { ...forceWeaponData, targetId: actor.id, location, tokenInfo }
            }
          }
        })
      };
      if (options.chatVisibility) await DamageCard.post(messageData, options.chatVisibility);
      else await FoundryAdapter.createChatMessage(messageData);
    } else {
      const safeActorName = Sanitizer.escape(actor.name);
      if (gainsFatigue) {
        options.beforeDamageEffects?.();
        await FoundryAdapter.updateDocument(actor, fatigueUpdate);
        FoundryAdapter.showNotification('info', `${safeActorName} gains 1 Fatigue.`);
      } else {
        FoundryAdapter.showNotification('info', `${safeActorName}'s armor absorbs all damage!`);
      }
      const message = CombatDialogHelper.buildArmorAbsorbMessage(
        actor.name, location, damage, ignoreArmor ? 0 : defenses.armorValue, penetration, damageResult.effectiveTB, coverArmorPoints
      );
      const messageData = {
        content: message + fatigueMessage,
        speaker: FoundryAdapter.getChatSpeaker(actor)
      };
      if (options.chatVisibility) await DamageCard.post(messageData, options.chatVisibility);
      else await FoundryAdapter.createChatMessage(messageData);
    }
  }
}
import { resolvePowerArmor, wornAP } from '../../helpers/character/armor-profile.mjs';
