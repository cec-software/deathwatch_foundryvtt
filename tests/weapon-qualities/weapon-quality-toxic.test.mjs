import { jest } from '@jest/globals';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';

describe('Toxic Weapon Quality', () => {
  it.each([
    [{ damageFormula: '2d10' }, '−15', '2d10 Impact'],
    [{ damageFormula: '1d10', fixedPenalty: 20 }, '−20', '1d10 Rending']
  ])('posts a manual Toughness prompt after applying damage with %j', async (toxicTest, modifier, extraDamage) => {
    const target = new DeathwatchEnemy();
    target.wounds = { value: 0, max: 20 };
    target.parent = { id: 'target', name: 'Target', update: jest.fn() };
    const defenses = jest.spyOn(target, 'getDefenses').mockReturnValue({
      armorValue: 5, naturalArmorValue: 0, toughnessBonus: 4, unnaturalToughnessMultiplier: 1
    });
    const chat = jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
    try {
      await target.receiveDamage({ damage: 10, penetration: 2, location: 'Body', damageType: 'Rending', toxicTest });
      const [{ content }] = chat.mock.calls[0];
      expect(content).toContain(`Roll a Toughness test at ${modifier}`);
      expect(content).toContain(`On failure, take ${extraDamage} damage`);
      expect(content).not.toContain('toxic-test-btn');
    } finally {
      chat.mockRestore();
      defenses.mockRestore();
    }
  });

  describe('buildDamageMessage', () => {
    it('prompts for a default Toxic test on an older card when wounds are taken', () => {
      const message = CombatDialogHelper.buildDamageMessage(
        'Target', 5, 'Body', 15, 8, 4, 4, 3, false, 0, 'actor123', 'Impact', false, true
      );
      expect(message).toContain('Roll a Toughness test at −25');
      expect(message).toContain('On failure, take 1d10 Impact damage');
    });

    it('calculates penalty as wounds * 5', () => {
      const message = CombatDialogHelper.buildDamageMessage(
        'Target', 3, 'Body', 15, 8, 4, 4, 3, false, 0, 'actor123', 'Impact', false, true
      );
      expect(message).toContain('Roll a Toughness test at −15');
    });

    it('omits the Toxic prompt when no wounds are taken', () => {
      const message = CombatDialogHelper.buildDamageMessage(
        'Target', 0, 'Body', 15, 8, 4, 4, 3, false, 0, 'actor123', 'Impact', false, true
      );
      expect(message).not.toContain('Toughness test at');
    });

    it('omits the Toxic prompt for an ordinary hit', () => {
      const message = CombatDialogHelper.buildDamageMessage(
        'Target', 5, 'Body', 15, 8, 4, 4, 3, false, 0, 'actor123', 'Impact', false, false
      );
      expect(message).not.toContain('Toughness test at');
    });

    it('includes the Shocking button and Toxic prompt when both qualities are present', () => {
      const message = CombatDialogHelper.buildDamageMessage(
        'Target', 6, 'Body', 15, 8, 4, 4, 3, false, 0, 'actor123', 'Impact', true, true
      );
      expect(message).toContain('shocking-test-btn');
      expect(message).toContain('Roll a Toughness test at −30');
    });
  });
});
