import { DEFAULT_TOXIC_DAMAGE_FORMULA, TOXIC_PENALTY_PER_RANK } from '../constants/combat-constants.mjs';

export class WeaponQualityHelper {
  static async getQualityKey(qualityId) {
    const pack = game.packs?.get('deathwatch.weapon-qualities');
    if (!pack) return null;
    const quality = await pack.getDocument(qualityId);
    return quality?.system?.key || null;
  }

  static async getQualityValue(qualityId, field) {
    const pack = game.packs?.get('deathwatch.weapon-qualities');
    if (!pack) return null;
    const quality = await pack.getDocument(qualityId);
    return quality?.system?.[field] || null;
  }

  static async hasQuality(weapon, qualityKey) {
    const qualityIds = weapon.system.attachedQualities || [];
    for (const q of qualityIds) {
      const id = typeof q === 'string' ? q : q.id;
      const key = await this.getQualityKey(id);
      if (key === qualityKey) return true;
    }
    return false;
  }

  static async getAttachedQualityKeys(weapon) {
    const keys = await Promise.all((weapon.system.attachedQualities ?? []).map(quality =>
      this.getQualityKey(typeof quality === 'string' ? quality : quality.id)
    ));
    return [...new Set(keys.filter(Boolean))];
  }

  static async captureDamageQualities(weapon) {
    const pack = game.packs?.get('deathwatch.weapon-qualities');
    const effectiveBlast = weapon.system.effectiveBlast;
    const entries = await Promise.all((weapon.system.attachedQualities ?? []).map(async quality => {
      const attachment = typeof quality === 'string' ? { id: quality } : { ...quality };
      const document = await pack?.getDocument(attachment.id);
      return { attachment, key: document?.system?.key, value: document?.system?.value };
    }));
    const find = key => entries.find(entry => entry.attachment.id === key || entry.key === key);
    const rating = key => {
      const entry = find(key);
      return parseInt(entry?.attachment.value ?? entry?.value) || 0;
    };
    const toxic = find('toxic');
    const qualities = [...new Set(entries.map(entry => entry.key).filter(Boolean))];
    return {
      qualities,
      toxicTest: toxic ? this.#buildToxicTest(toxic.attachment, toxic.value) : null,
      provenRating: rating('proven'),
      felling: rating('felling'),
      devastatingRating: rating('devastating'),
      blast: effectiveBlast || rating('blast')
    };
  }

  /**
   * Check multiple weapon qualities in a single pass through attachedQualities.
   * Reduces async overhead from 10-15 sequential hasQuality() calls to a single batch operation.
   *
   * @param {Object} weapon - The weapon item
   * @param {string[]} qualityKeys - Array of quality keys to check
   * @returns {Promise<Object>} Object mapping quality keys to boolean presence
   *
   * @example
   * const qualities = await WeaponQualityHelper.checkMultipleQualities(weapon, [
   *   'accurate', 'storm', 'twin-linked', 'scatter'
   * ]);
   * if (qualities.storm) { ... }
   * if (qualities['twin-linked']) { ... }
   */
  static async checkMultipleQualities(weapon, qualityKeys) {
    const result = {};

    // Initialize all keys to false
    for (const key of qualityKeys) {
      result[key] = false;
    }

    // Single pass through attachedQualities
    const qualityIds = weapon.system.attachedQualities || [];
    for (const q of qualityIds) {
      const id = typeof q === 'string' ? q : q.id;
      const key = await this.getQualityKey(id);

      // Mark as true if key is in the requested list
      if (qualityKeys.includes(key)) {
        result[key] = true;
      }
    }

    return result;
  }

  static async #findAttachedQuality(item, qualityKey) {
    for (const quality of item.system.attachedQualities ?? []) {
      const id = typeof quality === 'string' ? quality : quality.id;
      if (id === qualityKey || await this.getQualityKey(id) === qualityKey) {
        return typeof quality === 'string' ? { id } : quality;
      }
    }
    return null;
  }

  static async _getNumericQualityValue(weapon, qualityKey) {
    const quality = await this.#findAttachedQuality(weapon, qualityKey);
    if (!quality) return 0;
    return parseInt(quality.value ?? await this.getQualityValue(quality.id, 'value')) || 0;
  }

  /** Resolves the Toxic prompt for a weapon or psychic power. */
  static async getToxicTest(item) {
    const quality = await this.#findAttachedQuality(item, 'toxic');
    if (!quality) return null;

    const value = quality.value ?? (String(quality.formula ?? '').trim() ? undefined : await this.getQualityValue(quality.id, 'value'));
    return this.#buildToxicTest(quality, value);
  }

  static #buildToxicTest(quality, defaultValue) {
    const formula = String(quality.formula ?? '').trim();
    if (formula) return { damageFormula: formula };

    const value = String(quality.value ?? defaultValue ?? '').trim();
    // Read older items that stored a rank in rating or a damage formula in value.
    const rating = String(quality.rating ?? value).trim();
    if (/^\d+$/.test(rating)) {
      return { damageFormula: DEFAULT_TOXIC_DAMAGE_FORMULA, fixedPenalty: Number(rating) * TOXIC_PENALTY_PER_RANK };
    }
    return { damageFormula: value || DEFAULT_TOXIC_DAMAGE_FORMULA };
  }

  static async getProvenRating(weapon) {
    return this._getNumericQualityValue(weapon, 'proven');
  }

  static async isLightningClaw(weapon) {
    return await this.hasQuality(weapon, 'lightning-claw');
  }

  static async hasLightningClawPair(actor) {
    const equippedClaws = [];
    for (const item of actor.items) {
      if (item.type === 'weapon' && item.system.equipped && await this.isLightningClaw(item)) {
        equippedClaws.push(item);
      }
    }
    return equippedClaws.length >= 2;
  }

  static async isMelta(weapon) {
    return await this.hasQuality(weapon, 'melta');
  }

  static async isStalkerPattern(weapon) {
    return await this.hasQuality(weapon, 'stalker-pattern');
  }

  /**
   * Get the Blast value for a weapon.
   * Blast(X) affects hit calculation and area of effect.
   * @param {Object} weapon - The weapon item
   * @returns {Promise<number>} Blast value (e.g., 5 for Blast(5))
   */
  static async getBlastValue(weapon, effectiveBlast = weapon.system.effectiveBlast) {
    if (effectiveBlast) return effectiveBlast;
    return this._getNumericQualityValue(weapon, 'blast');
  }

  /**
   * Get the Devastating value for a weapon.
   * Devastating(X) reduces Horde Magnitude by X per hit, even if damage is absorbed.
   * @param {Object} weapon - The weapon item
   * @returns {Promise<number>} Devastating value (e.g., 2 for Devastating(2))
   */
  static async getDevastatingValue(weapon) {
    return this._getNumericQualityValue(weapon, 'devastating');
  }

  /**
   * Extract the Crippling value from attached qualities array.
   * Used for psychic powers that apply weapon qualities.
   * @param {Array<Object>} attachedQualities - Array of quality objects with key and value
   * @returns {number|null} Crippling value or null if not found
   */
  static getCripplingValue(attachedQualities) {
    const quality = attachedQualities?.find(q => q.key === 'crippling');
    return quality?.value || null;
  }

  /**
   * Extract the Snare value from attached qualities array.
   * Used for psychic powers that apply weapon qualities.
   * @param {Array<Object>} attachedQualities - Array of quality objects with key and value
   * @returns {number|null} Snare value or null if not found
   */
  static getSnareValue(attachedQualities) {
    const quality = attachedQualities?.find(q => q.key === 'snared');
    return quality?.value || null;
  }

  /**
   * Extract the Felling value from attached qualities array.
   * @param {Array<Object>} attachedQualities - Psychic power keys or weapon attachment IDs and their ranks.
   * @returns {number|null} Felling value or null if not found
   */
  static getFellingValue(attachedQualities) {
    const quality = attachedQualities?.find(q => q?.key === 'felling' || q?.id === 'felling');
    const rating = Number(quality?.value);
    return Number.isInteger(rating) && rating > 0 ? rating : null;
  }
}
