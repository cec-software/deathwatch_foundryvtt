import { FoundryAdapter } from "../foundry-adapter.mjs";
import { ENEMY_CLASSIFICATIONS } from "../constants/index.mjs";

const DEATHWATCH_TRAINING_ID = 'tal00000000047';

export class RighteousFuryHelper {
  static hasNaturalTen(roll, furyThreshold = 10) {
    return (roll.dice ?? []).some(die => die.results.some(({ result }) =>
      (die.faces === 10 && result >= furyThreshold && result <= 10) ||
      (die.faces === 5 && result === 5)));
  }

  static hasDeathwatchTraining(actor) {
    return Array.from(actor?.items?.values() ?? []).some(item =>
      item.type === 'talent' && (item.system?.compendiumId
        ? item.system.compendiumId === DEATHWATCH_TRAINING_ID
        : item.name === 'Deathwatch Training'));
  }

  static isDeathwatchAutoConfirm(actor, targetActor) {
    return targetActor?.system?.classification === ENEMY_CLASSIFICATIONS.XENOS && this.hasDeathwatchTraining(actor);
  }

  static async rollConfirmation(targetNumber) {
    const roll = await FoundryAdapter.evaluateRoll('1d100');
    return { confirmed: roll.total <= targetNumber, roll, targetNumber };
  }

  static async resolveHit(roll, { actor, targetNumber, targetActor, isVolatile, furyThreshold, confirm }) {
    if (!actor.system.canRighteousFury?.() || !(targetNumber > 0) || !this.hasNaturalTen(roll, furyThreshold)) {
      return null;
    }
    const reason = isVolatile ? 'Volatile'
      : !confirm && this.isDeathwatchAutoConfirm(actor, targetActor) ? 'Deathwatch Training' : null;
    const confirmation = reason ? { confirmed: true, reason }
      : await (confirm ? confirm() : this.rollConfirmation(targetNumber));

    const bonusRolls = [];
    let totalDamage = 0;
    if (confirmation.confirmed) {
      let bonus;
      do {
        bonus = await FoundryAdapter.evaluateRoll('1d10');
        bonusRolls.push(bonus);
        totalDamage += bonus.total;
      } while (this.hasNaturalTen(bonus));
    }
    return { confirmation, bonusRolls, totalDamage };
  }
}
