/**
 * Helper functions for skill calculations.
 */
export class SkillHelper {
  /**
   * Calculate the skill total before collected skill modifiers.
   * @param {Object} skill - The skill object
   * @param {Object} characteristics - The actor's characteristics
   * @returns {number} The calculated skill total
   */
  static calculateSkillTotal(skill, characteristics) {
    const characteristic = characteristics[skill.characteristic];
    const baseCharValue = characteristic ? characteristic.value : 0;
    const effectiveChar = skill.trained ? baseCharValue : Math.floor(baseCharValue / 2);
    const skillBonus = skill.expert ? 20 : (skill.mastered ? 10 : 0);

    return effectiveChar + skillBonus + (skill.modifier || 0);
  }

  /**
   * Calculate the skill target before situational roll modifiers.
   * @param {Object} skill - The actor's prepared skill
   * @param {Object} characteristics - The actor's characteristics
   * @returns {number} The skill target including collected skill modifiers
   */
  static calculateSkillTarget(skill, characteristics) {
    return this.calculateSkillTotal(skill, characteristics) + (skill.modifierTotal || 0);
  }
}
