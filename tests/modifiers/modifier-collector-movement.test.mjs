import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchNPC from '../../src/module/data/actor/npc.mjs';
import { ModifierCollector } from '../../src/module/helpers/character/modifier-collector.mjs';

function loadTrait(key) {
  return JSON.parse(readFileSync(new URL(`../../src/packs-source/traits/${key}.json`, import.meta.url), 'utf8'));
}

describe('ModifierCollector - applyMovementModifiers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('calculates movement from agility bonus with no modifiers', () => {
    const movement = {};
    ModifierCollector.applyMovementModifiers(movement, 4, []);

    expect(movement.half).toBe(4);
    expect(movement.full).toBe(8);
    expect(movement.charge).toBe(12);
    expect(movement.run).toBe(24);
    expect(movement.bonus).toBe(0);
    expect(movement.modifiers).toHaveLength(0);
  });

  it('applies movement modifier to all movement rates', () => {
    const movement = {};
    const modifiers = [
      { name: 'Giant Among Men', modifier: '1', effectType: 'movement', enabled: true, source: 'Power Armor' }
    ];

    ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

    expect(movement.half).toBe(5);
    expect(movement.full).toBe(10);
    expect(movement.charge).toBe(15);
    expect(movement.run).toBe(30);
    expect(movement.bonus).toBe(1);
  });

  it('stacks multiple movement modifiers', () => {
    const movement = {};
    const modifiers = [
      { name: 'Giant Among Men', modifier: '1', effectType: 'movement', enabled: true, source: 'Power Armor' },
      { name: 'Speed Boost', modifier: '2', effectType: 'movement', enabled: true, source: 'Talent' }
    ];

    ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

    expect(movement.half).toBe(7);
    expect(movement.full).toBe(14);
    expect(movement.charge).toBe(21);
    expect(movement.run).toBe(42);
    expect(movement.bonus).toBe(3);
  });

  it('ignores disabled movement modifiers', () => {
    const movement = {};
    const modifiers = [
      { name: 'Giant Among Men', modifier: '1', effectType: 'movement', enabled: false, source: 'Power Armor' }
    ];

    ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

    expect(movement.half).toBe(4);
    expect(movement.bonus).toBe(0);
  });

  it('ignores non-movement modifiers', () => {
    const movement = {};
    const modifiers = [
      { name: 'STR Bonus', modifier: '20', effectType: 'characteristic', valueAffected: 'str', enabled: true, source: 'Power Armor' }
    ];

    ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

    expect(movement.half).toBe(4);
    expect(movement.bonus).toBe(0);
  });

  it('tracks modifiers for tooltip display', () => {
    const movement = {};
    const modifiers = [
      { name: 'Giant Among Men', modifier: '1', effectType: 'movement', enabled: true, source: 'Power Armor' }
    ];

    ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

    expect(movement.modifiers).toHaveLength(1);
    expect(movement.modifiers[0]).toMatchObject({
      name: 'Giant Among Men',
      value: 1,
      source: 'Power Armor'
    });
  });

  it('handles zero agility bonus', () => {
    const movement = {};
    const modifiers = [
      { name: 'Giant Among Men', modifier: '1', effectType: 'movement', enabled: true, source: 'Power Armor' }
    ];

    ModifierCollector.applyMovementModifiers(movement, 0, modifiers);

    expect(movement.half).toBe(1);
    expect(movement.full).toBe(2);
    expect(movement.charge).toBe(3);
    expect(movement.run).toBe(6);
  });

  it('does nothing when movement is null', () => {
    ModifierCollector.applyMovementModifiers(null, 4, []);
    // No error thrown
  });

  it('handles negative movement modifiers', () => {
    const movement = {};
    const modifiers = [
      { name: 'Encumbered', modifier: '-1', effectType: 'movement', enabled: true, source: 'Condition' }
    ];

    ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

    expect(movement.half).toBe(3);
    expect(movement.full).toBe(6);
    expect(movement.charge).toBe(9);
    expect(movement.run).toBe(18);
    expect(movement.bonus).toBe(-1);
  });

  it('calculates an older enemy’s movement from its modified Agility Bonus', () => {
    const enemy = new DeathwatchEnemy();
    enemy.characteristics = { ag: { base: 40 } };
    enemy.wounds = { value: 0, base: 10, max: 10 };
    enemy.fatigue = { value: 0 };
    enemy.parent = { system: enemy, items: [loadTrait('unnatural-agility')] };

    enemy.prepareDerivedData();

    expect(enemy.movement).toMatchObject({ half: 8, full: 16, charge: 24, run: 48 });
  });

  it('adds individual action adjustments after flat modifiers and multipliers', () => {
    const movement = {};
    const modifiers = [
      { effectType: 'movement', modifier: 1 },
      { effectType: 'movement-multiplier', modifier: 2 }
    ];

    ModifierCollector.applyMovementModifiers(movement, 4, modifiers, { half: 1, full: -2, charge: 4, run: 8 });

    expect(movement).toMatchObject({ half: 11, full: 18, charge: 34, run: 68 });
  });

  it('clamps negative movement rates to zero after adjustments', () => {
    const movement = {};
    const modifiers = [{ effectType: 'movement', modifier: -5 }];

    ModifierCollector.applyMovementModifiers(movement, 4, modifiers, { charge: 1, run: 2 });

    expect(movement).toMatchObject({ half: 0, full: 0, charge: 0, run: 0 });
  });

  describe('movement-multiplier', () => {
    it('doubles AG bonus with multiplier of 2 (Unnatural Speed)', () => {
      const movement = {};
      const modifiers = [
        { name: 'Unnatural Speed', modifier: '2', effectType: 'movement-multiplier', enabled: true, source: 'Trait' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 5, modifiers);

      expect(movement.half).toBe(10);
      expect(movement.full).toBe(20);
      expect(movement.charge).toBe(30);
      expect(movement.run).toBe(60);
    });

    it('applies Unnatural Speed after other adjustments to the movement bonus', () => {
      const movement = {};
      const modifiers = [
        { name: 'Unnatural Speed', modifier: '2', effectType: 'movement-multiplier', enabled: true, source: 'Trait' },
        { name: 'Giant Among Men', modifier: '1', effectType: 'movement', enabled: true, source: 'Power Armor' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

      expect(movement).toMatchObject({ half: 10, full: 20, charge: 30, run: 60 });
      expect(movement.modifiers).toEqual([
        { name: 'Giant Among Men', value: 1, source: 'Power Armor' },
        { name: 'Unnatural Speed', value: 5, source: 'Trait', display: 'x2' }
      ]);
    });

    it('ignores disabled movement-multiplier modifiers', () => {
      const movement = {};
      const modifiers = [
        { name: 'Unnatural Speed', modifier: '2', effectType: 'movement-multiplier', enabled: false, source: 'Trait' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 5, modifiers);

      expect(movement.half).toBe(5);
    });

    it('tracks multiplier in modifiers array for tooltip', () => {
      const movement = {};
      const modifiers = [
        { name: 'Unnatural Speed', modifier: '2', effectType: 'movement-multiplier', enabled: true, source: 'Trait' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 5, modifiers);

      expect(movement.modifiers).toHaveLength(1);
      expect(movement.modifiers[0]).toMatchObject({
        name: 'Unnatural Speed',
        value: 5,
        source: 'Trait',
        display: 'x2'
      });
    });

    it('defaults to multiplier of 1 for invalid modifier value', () => {
      const movement = {};
      const modifiers = [
        { name: 'Bad Multiplier', modifier: 'abc', effectType: 'movement-multiplier', enabled: true, source: 'Test' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 5, modifiers);

      expect(movement.half).toBe(5);
    });
  });

  describe('movement derived from Size and speed traits', () => {
    it.each([
      ['Hulking with Unnatural Speed', ['unnatural-speed', 'size-hulking'], [10, 20, 30, 60]],
      ['Scrawny with Unnatural Speed', ['size-scrawny', 'unnatural-speed'], [6, 12, 18, 36]],
      ['Hulking with Quadruped', ['quadruped', 'size-hulking'], [10, 20, 30, 60]],
      ['Hulking with both speed traits', ['unnatural-speed', 'size-hulking', 'quadruped'], [20, 40, 60, 120]]
    ])('%s', (_description, traitKeys, expectedRates) => {
      const npc = new DeathwatchNPC();
      npc.characteristics = { ag: { value: 40, base: 40 } };
      npc.wounds = { value: 0, base: 10, max: 10 };
      npc.fatigue = { value: 0 };
      npc.parent = { system: npc, items: traitKeys.map(loadTrait) };

      npc.prepareDerivedData();

      const { half, full, charge, run } = npc.movement;
      expect([half, full, charge, run]).toEqual(expectedRates);
      expect(npc.characteristics.ag.mod).toBe(4);
    });
  });

  describe('movement-restriction', () => {
    it('sets restricted movement type to N/A', () => {
      const movement = {};
      const modifiers = [
        { name: 'Terminator Armor', modifier: 'run', effectType: 'movement-restriction', enabled: true, source: 'Terminator Armor' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 4, modifiers, { run: 8 });

      expect(movement.half).toBe(4);
      expect(movement.full).toBe(8);
      expect(movement.charge).toBe(12);
      expect(movement.run).toBe('N/A');
    });

    it('can restrict multiple movement types', () => {
      const movement = {};
      const modifiers = [
        { name: 'Terminator Armor', modifier: 'run', effectType: 'movement-restriction', enabled: true, source: 'Terminator Armor' },
        { name: 'Terminator Armor', modifier: 'charge', effectType: 'movement-restriction', enabled: true, source: 'Terminator Armor' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

      expect(movement.half).toBe(4);
      expect(movement.full).toBe(8);
      expect(movement.charge).toBe('N/A');
      expect(movement.run).toBe('N/A');
    });

    it('ignores disabled movement-restriction modifiers', () => {
      const movement = {};
      const modifiers = [
        { name: 'Terminator Armor', modifier: 'run', effectType: 'movement-restriction', enabled: false, source: 'Terminator Armor' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

      expect(movement.run).toBe(24);
    });

    it('ignores restriction for invalid movement type', () => {
      const movement = {};
      const modifiers = [
        { name: 'Bad Modifier', modifier: 'fly', effectType: 'movement-restriction', enabled: true, source: 'Test' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

      expect(movement.half).toBe(4);
      expect(movement.full).toBe(8);
      expect(movement.charge).toBe(12);
      expect(movement.run).toBe(24);
    });

    it('works alongside movement bonus modifiers', () => {
      const movement = {};
      const modifiers = [
        { name: 'Giant Among Men', modifier: '1', effectType: 'movement', enabled: true, source: 'Terminator Armor' },
        { name: 'Terminator Armor', modifier: 'run', effectType: 'movement-restriction', enabled: true, source: 'Terminator Armor' }
      ];

      ModifierCollector.applyMovementModifiers(movement, 4, modifiers);

      expect(movement.half).toBe(5);
      expect(movement.full).toBe(10);
      expect(movement.charge).toBe(15);
      expect(movement.run).toBe('N/A');
      expect(movement.bonus).toBe(1);
    });
  });
});
