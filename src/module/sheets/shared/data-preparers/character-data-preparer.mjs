import { getRankImage } from '../../../helpers/character/rank-helper.mjs';
import { WoundHelper } from '../../../helpers/character/wound-helper.mjs';
import { XPCalculator } from '../../../helpers/character/xp-calculator.mjs';
import { SkillHelper } from '../../../helpers/character/skill-helper.mjs';
import { InsanityHelper } from '../../../helpers/insanity/insanity-helper.mjs';
import { WeaponQualityHelper } from '../../../helpers/combat/weapon-quality-helper.mjs';

/**
 * Prepares character-specific data for character sheets.
 * Handles characteristics, skills, chapter/specialty integration,
 * XP calculations, and character progression.
 */
export class CharacterDataPreparer {
  /**
   * Prepare all character data for sheet display.
   * @param {Object} context - Sheet context
   * @param {Actor} actor - Actor document
   */
  static async prepare(context, actor) {
    this.prepareCharacteristics(context);
    this.prepareChapterAndSpecialty(context, actor);
    this.prepareSkills(context, actor);
    this.prepareConfig(context);
    this.prepareRankAndWounds(context);
    this.prepareRenown(context);
    this.preparePsyRating(context);
    this.prepareMentalState(context, actor);
    await this.prepareWeapons(context);
  }

  /**
   * Prepare weapons with hasFlame flag for template rendering.
   * @param {Object} context - Sheet context
   */
  static async prepareWeapons(context) {
    if (!context.items) return;

    // Add hasFlame flag to each weapon
    for (const item of context.items) {
      if (item.type === 'weapon') {
        item.hasFlame = await WeaponQualityHelper.hasQuality(item, 'flame');
      }
    }
  }

  /**
   * Prepare characteristic labels.
   * @param {Object} context - Sheet context
   */
  static prepareCharacteristics(context) {
    for (let [k, v] of Object.entries(context.system.characteristics)) {
      v.label = game.i18n.localize(game.deathwatch.config.CharacteristicWords[k]) ?? k;
    }
  }

  /**
   * Prepare chapter and specialty items.
   * @param {Object} context - Sheet context
   * @param {Actor} actor - Actor document
   */
  static prepareChapterAndSpecialty(context, actor) {
    // Get chapter item if set
    if (context.system.chapterId) {
      context.chapterItem = actor.items.get(context.system.chapterId);
    }

    // Get specialty item if set
    if (context.system.specialtyId) {
      context.specialtyItem = actor.items.get(context.system.specialtyId);
    }
  }

  /**
   * Prepare skills with costs, totals, sorting, and rank availability.
   * @param {Object} context - Sheet context
   * @param {Actor} actor - Actor document
   */
  static prepareSkills(context, actor) {
    if (!context.system.skills) return;

    this._prepareTalentCosts(context);

    // Sort skills alphabetically
    const sortedSkills = this._sortSkills(context.system.skills);

    // Process each skill
    for (const [k, v] of sortedSkills) {
      v.label = game.i18n.localize(game.deathwatch.config.Skills[k]) ?? k;

      // Calculate skill total from live data (includes modifierTotal)
      v.total = this._calculateSkillTotal(v, k, context, actor);

      const tiers = [
        ['trained', 'costTrain', null, ''],
        ['mastered', 'costMaster', 'trained', 'Requires the Trained tier.'],
        ['expert', 'costExpert', 'mastered', 'Requires the +10 tier.']
      ];
      for (const [level, costKey, prerequisite, prerequisiteReason] of tiers) {
        const { cost, rankRequired } = XPCalculator.resolveSkillAdvance(actor, k, level);
        v[costKey] = cost;
        v[`${level}Available`] = cost >= 0;
        v[`${level}RankRequired`] = rankRequired;
        let lockReason = '';
        if (cost < 0) {
          lockReason = rankRequired > 0
            ? `Requires Rank ${rankRequired}.`
            : 'No applicable advancement table offers this tier.';
        } else if (prerequisite && !v[prerequisite]) {
          lockReason = prerequisiteReason;
        }
        v[`${level}LockReason`] = lockReason;
      }
    }
  }

  static _prepareTalentCosts(context) {
    const specialtyTalentCosts = {};
    const currentRank = context.system.rank || 1;

    for (let rank = 1; rank <= currentRank; rank++) {
      const talents = context.specialtyItem?.system.rankCosts?.[rank]?.talents ?? {};
      for (const [talentId, cost] of Object.entries(talents)) {
        (specialtyTalentCosts[talentId] ??= []).push(cost);
      }
    }

    context.specialtyTalentCosts = specialtyTalentCosts;
    context.chapterTalentCosts = context.chapterItem?.system.talentCosts || {};
    context.specialtyBaseTalentCosts = context.specialtyItem?.system.talentCosts || {};
  }

  /**
   * Sort skills alphabetically by localized label.
   * @param {Object} skills - Skills object
   * @returns {Array} Sorted [key, skill] pairs
   * @private
   */
  static _sortSkills(skills) {
    return Object.entries(skills)
      .sort(([keyA, a], [keyB, b]) => {
        const labelA = game.i18n.localize(game.deathwatch.config.Skills[keyA] || keyA);
        const labelB = game.i18n.localize(game.deathwatch.config.Skills[keyB] || keyB);
        return labelA.localeCompare(labelB);
      });
  }

  /**
   * Calculate total skill value including modifiers.
   * @param {Object} skill - Skill data
   * @param {string} skillKey - Skill key
   * @param {Object} context - Sheet context
   * @param {Actor} actor - Actor document
   * @returns {number} Total skill value
   * @private
   */
  static _calculateSkillTotal(skill, skillKey, context, actor) {
    const liveSkill = actor.system.skills[skillKey];
    const baseSkillTotal = SkillHelper.calculateSkillTotal(skill, context.system.characteristics);
    const skillModTotal = liveSkill?.modifierTotal || 0;
    return baseSkillTotal + skillModTotal;
  }

  /**
   * Add config to context for template access.
   * @param {Object} context - Sheet context
   */
  static prepareConfig(context) {
    context.config = game.deathwatch.config;
  }

  /**
   * Prepare rank image and wound color class.
   * @param {Object} context - Sheet context
   */
  static prepareRankAndWounds(context) {
    // Add rank image
    context.rankImage = getRankImage(context.system.rank);

    // Calculate wound color class
    const wounds = context.system.wounds;
    context.woundColorClass = WoundHelper.getWoundColorClass(wounds?.value, wounds?.max);
  }

  /**
   * Calculate and prepare renown rank.
   * @param {Object} context - Sheet context
   */
  static prepareRenown(context) {
    context.renownRank = this._getRenownRank(context.system.renown || 0);
  }

  /**
   * Get renown rank based on renown value.
   * @param {number} renown - The renown value
   * @returns {string} The renown rank
   * @private
   */
  static _getRenownRank(renown) {
    if (renown >= 80) return 'Hero';
    if (renown >= 60) return 'Famed';
    if (renown >= 40) return 'Distinguished';
    if (renown >= 20) return 'Respected';
    return 'Initiated';
  }

  /**
   * Determine if Psy Rating box should be shown.
   * @param {Object} context - Sheet context
   */
  static preparePsyRating(context) {
    // Show Psy Rating box if specialty has hasPsyRating
    context.showPsyRating = context.specialtyItem?.system?.hasPsyRating || false;
  }

  /**
   * Prepare mental state data (corruption, insanity, battle traumas).
   * @param {Object} context - Sheet context
   * @param {Actor} actor - Actor document
   */
  static prepareMentalState(context, actor) {
    const system = context.system;

    // Corruption percentage
    context.corruptionPercent = Math.min(100, (system.corruption || 0));

    // Insanity percentage
    context.insanityPercent = Math.min(100, (system.insanity || 0));

    // Trauma modifier from track level
    context.traumaModifier = InsanityHelper.getTraumaModifier(system.insanity || 0);

    // Battle traumas list - convert items to array if needed
    const itemsArray = actor.items instanceof Map
      ? Array.from(actor.items.values())
      : Array.isArray(actor.items)
        ? actor.items
        : Array.from(actor.items);
    context.battleTraumas = itemsArray.filter(i => i.type === 'battle-trauma');

    // Format insanity history
    context.insanityHistory = this._formatInsanityHistory(system.insanityHistory || []);

    // Format corruption history
    context.corruptionHistory = this._formatCorruptionHistory(system.corruptionHistory || []);
  }

  /**
   * Format insanity history entries with cumulative totals.
   * @param {Array} history - Raw history entries
   * @returns {Array} Formatted entries
   * @private
   */
  static _formatInsanityHistory(history) {
    let runningTotal = 0;
    return history.map(entry => {
      runningTotal += entry.points;
      return {
        date: new Date(entry.timestamp).toLocaleDateString(),
        source: entry.source,
        points: entry.points,
        total: runningTotal,
        testRolled: entry.testRolled,
        testResult: entry.testResult || '—'
      };
    }).reverse(); // Most recent first
  }

  /**
   * Format corruption history entries with cumulative totals.
   * @param {Array} history - Raw history entries
   * @returns {Array} Formatted entries
   * @private
   */
  static _formatCorruptionHistory(history) {
    let runningTotal = 0;
    return history.map(entry => {
      runningTotal += entry.points;
      return {
        date: new Date(entry.timestamp).toLocaleDateString(),
        source: entry.source,
        points: entry.points,
        total: runningTotal
      };
    }).reverse(); // Most recent first
  }
}
