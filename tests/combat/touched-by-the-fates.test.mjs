import { jest } from '@jest/globals';
import { DeathwatchItem } from '../../src/module/documents/item.mjs';
import DeathwatchActorBase from '../../src/module/data/actor/base-actor.mjs';

describe('Touched by the Fates', () => {
  test.each([
    ['npc', { name: 'Touched by the Fates' }, true],
    ['enemy', { name: 'Touched by the Fates (3)' }, true],
    ['enemy', { name: 'Renamed', system: { key: 'touched-by-the-fates' } }, true],
    ['npc', { name: 'Renamed legacy', _stats: { compendiumSource: 'Compendium.deathwatch.traits.Item.trt000000000041' } }, true],
    ['npc', { name: 'Touched by the Fates', _stats: { compendiumSource: 'Compendium.custom.traits.Item.another' } }, false],
    ['enemy', { name: 'Other trait' }, false],
    ['horde', { name: 'Touched by the Fates (1)' }, false]
  ])('%s with %j has Fury eligibility %s', (type, trait, expected) => {
    const model = new DeathwatchActorBase();
    model.parent = { type, items: [{ type: 'trait', ...trait }] };
    expect(model.canRighteousFury()).toBe(expected);
  });

  test('backfills the rule key for a renamed embedded compendium copy', () => {
    const parent = Object.getPrototypeOf(DeathwatchItem);
    const original = parent.migrateData;
    parent.migrateData = jest.fn(data => data);
    try {
      const data = DeathwatchItem.migrateData({
        type: 'trait', name: 'Favoured by Tzeentch', system: {},
        _stats: { compendiumSource: 'Compendium.deathwatch.enemies.Actor.enmychaos0000001.Item.eichaos010000028' }
      });
      expect(data.system.key).toBe('touched-by-the-fates');
    } finally {
      if (original) parent.migrateData = original;
      else delete parent.migrateData;
    }
  });
});
