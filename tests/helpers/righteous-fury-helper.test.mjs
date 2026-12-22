import { jest } from '@jest/globals';
import { RighteousFuryHelper } from '../../src/module/helpers/combat/righteous-fury-helper.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';

describe('RighteousFuryHelper', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('hasNaturalTen', () => {
    it('detects natural 10 on d10', () => {
      const roll = {
        dice: [{
          faces: 10,
          results: [{ result: 10 }]
        }]
      };
      expect(RighteousFuryHelper.hasNaturalTen(roll)).toBe(true);
    });

    it('detects natural 5 on d5', () => {
      const roll = {
        dice: [{
          faces: 5,
          results: [{ result: 5 }]
        }]
      };
      expect(RighteousFuryHelper.hasNaturalTen(roll)).toBe(true);
    });

    it('returns false for non-10 result', () => {
      const roll = {
        dice: [{
          faces: 10,
          results: [{ result: 7 }]
        }]
      };
      expect(RighteousFuryHelper.hasNaturalTen(roll)).toBe(false);
    });

    it('detects 10 in multiple dice', () => {
      const roll = {
        dice: [{
          faces: 10,
          results: [{ result: 3 }, { result: 10 }, { result: 7 }]
        }]
      };
      expect(RighteousFuryHelper.hasNaturalTen(roll)).toBe(true);
    });

    it('detects 10 across multiple die groups', () => {
      const roll = {
        dice: [
          { faces: 10, results: [{ result: 3 }] },
          { faces: 10, results: [{ result: 10 }] }
        ]
      };
      expect(RighteousFuryHelper.hasNaturalTen(roll)).toBe(true);
    });
  });

  describe('resolveHit', () => {
    const actor = { system: { canRighteousFury: () => true }, items: [] };
    const damageRoll = face => ({ total: 22, dice: [{ faces: 10, results: [{ result: face }] }] });
    const bonusRoll = face => ({ ...damageRoll(face), total: face });

    afterEach(() => jest.restoreAllMocks());

    test.each([
      [10, 10, 35, [5], 27],
      [10, 10, 35, [10, 5], 37],
      [10, 10, 95, [], 22],
      [9, 9, 35, [9], 31]
    ])('resolves initial %i at threshold %i, confirmation %i and bonuses %j', async (face, furyThreshold, check, bonuses, expected) => {
      const results = [{ total: check }, ...bonuses.map(bonusRoll)];
      const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll').mockImplementation(async () => results.shift());
      const roll = damageRoll(face);
      const fury = await RighteousFuryHelper.resolveHit(roll, { actor, targetNumber: 50, furyThreshold });

      expect(roll.total + fury.totalDamage).toBe(expected);
      expect(fury.confirmation.confirmed).toBe(check <= 50);
      expect(fury.bonusRolls.map(die => die.total)).toEqual(bonuses);
      expect(evaluate.mock.calls.map(([formula]) => formula)).toEqual(['1d100', ...bonuses.map(() => '1d10')]);
      expect(ChatMessage.create).not.toHaveBeenCalled();
    });

    test.each([
      ['Volatile', true, [], 'human', 'Volatile'],
      ['renamed catalog talent', false, [{ type: 'talent', name: 'Renamed', system: { compendiumId: 'tal00000000047' } }], 'xenos', 'Deathwatch Training'],
      ['legacy talent', false, [{ type: 'talent', name: 'Deathwatch Training' }], 'xenos', 'Deathwatch Training'],
      ['non-xenos target', false, [{ type: 'talent', name: 'Deathwatch Training' }], 'human', undefined],
      ['unrelated catalog talent', false, [{ type: 'talent', name: 'Deathwatch Training', system: { compendiumId: 'other' } }], 'xenos', undefined]
    ])('%s uses the appropriate confirmation', async (_name, isVolatile, items, classification, reason) => {
      const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll').mockImplementation(async formula =>
        formula === '1d10' ? bonusRoll(5) : { total: 95 });
      const fury = await RighteousFuryHelper.resolveHit(damageRoll(10), {
        actor: { ...actor, items }, targetNumber: 50, isVolatile, targetActor: { system: { classification } }
      });
      expect(fury.confirmation.reason).toBe(reason);
      expect(fury.totalDamage).toBe(reason ? 5 : 0);
      expect(evaluate.mock.calls).toEqual([[reason ? '1d10' : '1d100']]);
    });

    test('an adjusted die total does not supply a natural 10', async () => {
      const roll = { total: 22, dice: [{ faces: 10, results: [{ result: 7, count: 10 }] }] };
      expect(await RighteousFuryHelper.resolveHit(roll, { actor, targetNumber: 50 })).toBeNull();
    });

    const warrior = { type: 'enemy', items: [], system: { canRighteousFury: () => false } };

    test.each([35, 95])('an ordinary Gauss attacker rolls confirmation against the attack target (%i)', async check => {
      const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll')
        .mockResolvedValueOnce({ total: check }).mockResolvedValueOnce(bonusRoll(9));
      const fury = await RighteousFuryHelper.resolveHit(damageRoll(9), {
        actor: warrior, targetNumber: 50, gaussEnabled: true
      });

      expect(fury.confirmation).toMatchObject({ confirmed: check <= 50, targetNumber: 50 });
      expect(fury.totalDamage).toBe(check <= 50 ? 9 : 0);
      expect(evaluate.mock.calls).toEqual(check <= 50 ? [['1d100'], ['1d10']] : [['1d100']]);
    });

    test.each([
      ['a natural 8', [{ result: 8 }], 10, true],
      ['a discarded 9', [{ result: 9, active: false, discarded: true }, { result: 8, active: true }], 10, true],
      ['a raw 8 adjusted to 9', [{ result: 8, count: 9, active: true }], 10, true],
      ['a d5 rolled at its maximum', [{ result: 5 }], 5, true],
      ['a natural 10 without Gauss', [{ result: 10 }], 10, false]
    ])('%s does not grant Fury to the ordinary Warrior', async (_name, results, faces, gaussEnabled) => {
      const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll');
      const roll = { total: 22, dice: [{ faces, results }] };
      expect(await RighteousFuryHelper.resolveHit(roll, { actor: warrior, targetNumber: 50, gaussEnabled })).toBeNull();
      expect(evaluate).not.toHaveBeenCalled();
    });

    test.each(['npc', 'enemy'])('an already eligible %s auto-confirms Gauss Fury', async type => {
      const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll').mockResolvedValue(bonusRoll(5));
      const fury = await RighteousFuryHelper.resolveHit(damageRoll(9), {
        actor: { ...actor, type }, targetNumber: 50, gaussEnabled: true
      });
      expect(fury.confirmation).toEqual({ confirmed: true, reason: 'Gauss' });
      expect(evaluate.mock.calls).toEqual([['1d10']]);
    });

    test('characters use normal confirmation and preserve an independent lower Fury threshold', async () => {
      const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll').mockResolvedValue({ total: 95 });
      const fury = await RighteousFuryHelper.resolveHit(damageRoll(8), {
        actor: { ...actor, type: 'character' }, targetNumber: 50, gaussEnabled: true, furyThreshold: 8
      });
      expect(fury.confirmation.confirmed).toBe(false);
      expect(evaluate.mock.calls).toEqual([['1d100']]);
    });
  });
});
