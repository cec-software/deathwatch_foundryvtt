import { jest } from '@jest/globals';
import { RighteousFuryHelper } from '../../src/module/helpers/combat/righteous-fury-helper.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import { ENEMY_CLASSIFICATIONS } from "../../src/module/helpers/constants/index.mjs";

describe('Deathwatch Training', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('ENEMY_CLASSIFICATIONS constant', () => {
    it('defines human, xenos, and chaos', () => {
      expect(ENEMY_CLASSIFICATIONS.HUMAN).toBe('human');
      expect(ENEMY_CLASSIFICATIONS.XENOS).toBe('xenos');
      expect(ENEMY_CLASSIFICATIONS.CHAOS).toBe('chaos');
    });
  });

  describe('hasDeathwatchTraining', () => {
    it('returns true when actor has Deathwatch Training talent', () => {
      const actor = {
        items: [
          { type: 'talent', name: 'Deathwatch Training' },
          { type: 'talent', name: 'Swift Attack' }
        ]
      };
      expect(RighteousFuryHelper.hasDeathwatchTraining(actor)).toBe(true);
    });

    it('returns false when actor lacks the talent', () => {
      const actor = {
        items: [
          { type: 'talent', name: 'Swift Attack' }
        ]
      };
      expect(RighteousFuryHelper.hasDeathwatchTraining(actor)).toBe(false);
    });

    it('returns false for null actor', () => {
      expect(RighteousFuryHelper.hasDeathwatchTraining(null)).toBe(false);
    });

    it('returns false when actor has no items', () => {
      expect(RighteousFuryHelper.hasDeathwatchTraining({ items: null })).toBe(false);
    });

    it('returns false for empty items array', () => {
      expect(RighteousFuryHelper.hasDeathwatchTraining({ items: [] })).toBe(false);
    });

    it('ignores non-talent items with the same name', () => {
      const actor = {
        items: [{ type: 'trait', name: 'Deathwatch Training' }]
      };
      expect(RighteousFuryHelper.hasDeathwatchTraining(actor)).toBe(false);
    });

    it('handles Map-based items collection', () => {
      const items = new Map();
      items.set('1', { type: 'talent', name: 'Deathwatch Training' });
      expect(RighteousFuryHelper.hasDeathwatchTraining({ items })).toBe(true);
    });
  });

  describe('isDeathwatchAutoConfirm', () => {
    const actorWithTalent = {
      items: [{ type: 'talent', name: 'Deathwatch Training' }]
    };
    const actorWithoutTalent = {
      items: [{ type: 'talent', name: 'Swift Attack' }]
    };

    it('returns true when attacker has talent and target is xenos', () => {
      const target = { system: { classification: 'xenos' } };
      expect(RighteousFuryHelper.isDeathwatchAutoConfirm(actorWithTalent, target)).toBe(true);
    });

    it('returns false when attacker has talent but target is human', () => {
      const target = { system: { classification: 'human' } };
      expect(RighteousFuryHelper.isDeathwatchAutoConfirm(actorWithTalent, target)).toBe(false);
    });

    it('returns false when attacker has talent but target is chaos', () => {
      const target = { system: { classification: 'chaos' } };
      expect(RighteousFuryHelper.isDeathwatchAutoConfirm(actorWithTalent, target)).toBe(false);
    });

    it('returns false when attacker lacks talent even if target is xenos', () => {
      const target = { system: { classification: 'xenos' } };
      expect(RighteousFuryHelper.isDeathwatchAutoConfirm(actorWithoutTalent, target)).toBe(false);
    });

    it('returns false when target is null', () => {
      expect(RighteousFuryHelper.isDeathwatchAutoConfirm(actorWithTalent, null)).toBe(false);
    });

    it('returns false when target has no classification', () => {
      const target = { system: {} };
      expect(RighteousFuryHelper.isDeathwatchAutoConfirm(actorWithTalent, target)).toBe(false);
    });
  });

  describe('weapon Fury confirmation', () => {
    const actor = {
      items: [{ type: 'talent', name: 'Deathwatch Training' }],
      system: { canRighteousFury: () => true }
    };
    const roll = face => ({ total: face, dice: [{ faces: 10, results: [{ result: face }] }] });
    const xenos = { system: { classification: 'xenos' } };

    afterEach(() => jest.restoreAllMocks());

    test('chains against xenos without a confirmation roll or confirmation message', async () => {
      const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll')
        .mockResolvedValueOnce(roll(10)).mockResolvedValueOnce(roll(5));
      const fury = await RighteousFuryHelper.resolveHit(roll(10), { actor, targetNumber: 50, targetActor: xenos });
      expect(fury).toMatchObject({ confirmation: { confirmed: true, reason: 'Deathwatch Training' }, totalDamage: 15 });
      expect(evaluate.mock.calls.map(([formula]) => formula)).toEqual(['1d10', '1d10']);
      expect(ChatMessage.create).not.toHaveBeenCalled();
    });

    test('requires normal confirmation without a target', async () => {
      jest.spyOn(FoundryAdapter, 'evaluateRoll').mockResolvedValue({ total: 70 });
      const fury = await RighteousFuryHelper.resolveHit(roll(10), { actor, targetNumber: 50 });
      expect(fury).toMatchObject({ confirmation: { confirmed: false, targetNumber: 50 }, totalDamage: 0 });
    });

    test('reports Volatile if both rules qualify', async () => {
      jest.spyOn(FoundryAdapter, 'evaluateRoll').mockResolvedValue(roll(5));
      const fury = await RighteousFuryHelper.resolveHit(roll(10), {
        actor, targetNumber: 50, targetActor: xenos, isVolatile: true
      });
      expect(fury.confirmation.reason).toBe('Volatile');
    });
  });
});
