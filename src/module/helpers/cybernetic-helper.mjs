import { CHARACTERISTICS, CHARACTERISTIC_CONSTANTS } from './constants/characteristic-constants.mjs';
import { recordedContentIdentity } from '../migrations/content-sources.mjs';

const CYBERNETIC_PACK = 'Compendium.deathwatch.cybernetics';
// TODO(compat-cleanup): Remove these legacy IDs and the fallback below once all supported
// upgrades give existing Bionic Hearts bodyToughnessBonus, including copies without provenance.
const BIONIC_HEART_SOURCE_IDS = new Set(['cyb000000007', 'cyb000000008']);
const LEGACY_HEART_MODIFIER_IDS = new Set(['mod000000006', 'mod000000007']);
// TODO(compat-cleanup): Remove this table, isObsoleteModifier, and its collector call once all
// supported upgrades remove these bundled modifiers from existing copies and retire the heart fallback.
const OBSOLETE_MODIFIER_TARGETS = new Map([
  ['mod000000001', 'skill:grapple'],
  ['mod000000002', 'characteristic:ws'],
  ['mod000000003', 'characteristic:bs'],
  ['mod000000004', 'skill:awareness'],
  ['mod000000005', 'skill:awareness'],
  ['mod000000006', 'armor:body'],
  ['mod000000007', 'armor:body'],
  ['mod000000008', 'skill:athletics']
]);

/**
 * Helper for cybernetic augmentation mechanics.
 * Handles characteristic replacement from cybernetics like servo-arms.
 */
export class CyberneticHelper {
  static isObsoleteModifier(item, modifier) {
    return item.type === 'cybernetic'
      && OBSOLETE_MODIFIER_TARGETS.get(modifier._id) === `${modifier.effectType}:${modifier.valueAffected}`;
  }

  static getBodyToughnessBonus(actor) {
    let bonus = 0;
    for (const item of actor?.items?.values?.() ?? []) {
      if (item.type !== 'cybernetic' || !item.system.equipped) continue;
      if (item.system.bodyToughnessBonus > 0) {
        bonus = Math.max(bonus, item.system.bodyToughnessBonus);
        continue;
      }

      // TODO(compat-cleanup): Retire this fallback with the legacy Bionic Heart IDs above.
      const source = recordedContentIdentity(item);
      const prefix = `${CYBERNETIC_PACK}.Item.`;
      const sourceId = source ? source.slice(prefix.length) : item._sourceId ?? item.id ?? item._id;
      const matchesHeartSource = (!source || source.startsWith(prefix)) && BIONIC_HEART_SOURCE_IDS.has(sourceId);
      const legacyHeart = matchesHeartSource
        || item.system.modifiers?.some(modifier => LEGACY_HEART_MODIFIER_IDS.has(modifier._id)
          && this.isObsoleteModifier(item, modifier));
      if (legacyHeart) bonus = Math.max(bonus, 1);
    }
    return bonus;
  }

  /**
   * Get equipped cybernetics that replace a specific characteristic.
   * @param {Actor} actor - Actor to check
   * @param {string} characteristic - Characteristic key (e.g., "str", "ag")
   * @returns {Array<{item: Item, value: number, bonus: number, label: string}>} Array of cybernetic replacements
   */
  static getCharacteristicReplacements(actor, characteristic) {
    if (!actor || !characteristic) return [];

    const replacements = [];
    for (const item of actor.items ?? []) {
      if (item.type !== 'cybernetic') continue;
      if (!item.system.equipped) continue;
      if (item.system.replacesCharacteristic !== characteristic) continue;
      if (!item.system.replacementValue) continue;

      const value = item.system.replacementValue;
      const multiplier = item.system.unnaturalMultiplier || 1;
      const bonus = Math.floor(value / CHARACTERISTIC_CONSTANTS.BONUS_DIVISOR) * multiplier;
      const label = item.system.replacementLabel || item.name;

      replacements.push({ item, value, bonus, label });
    }

    return replacements;
  }

  /**
   * Resolve the weapon's equipped Strength source by embedded ID or compendium provenance.
   * @param {Actor} actor - Actor wielding the weapon
   * @param {Item} weapon - Weapon item
   * @returns {number|null} Strength bonus, or null if the source is absent, invalid, or ambiguous
   */
  static getWeaponStrengthBonus(actor, weapon) {
    const reference = weapon.system.cyberneticSource;
    if (!reference) return null;

    const replacements = this.getCharacteristicReplacements(actor, CHARACTERISTICS.STR);
    const embedded = Array.from(actor?.items ?? []).find(item => (item.id ?? item._id) === reference);
    if (embedded) {
      return replacements.find(({ item }) => item === embedded)?.bonus ?? null;
    }

    const prefix = `${CYBERNETIC_PACK}.`;
    const sourceId = reference.startsWith(prefix)
      ? reference.slice(prefix.length).replace(/^Item\./, '') : reference;
    const identity = `${prefix}Item.${sourceId}`;
    const matches = replacements.filter(({ item }) => {
      const source = recordedContentIdentity(item);
      return source ? source === identity : item._sourceId === sourceId;
    });
    return matches.length === 1 ? matches[0].bonus : null;
  }

  /**
   * Get a cybernetic item by ID from an actor.
   * @param {Actor} actor - Actor to search
   * @param {string} cyberneticId - Cybernetic item ID
   * @returns {Item|null} Cybernetic item or null
   */
  static getCybernetic(actor, cyberneticId) {
    if (!actor || !cyberneticId) return null;
    const item = actor.items.get(cyberneticId);
    return (item && item.type === 'cybernetic') ? item : null;
  }
}
