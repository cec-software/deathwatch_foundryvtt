import { readFileSync } from 'node:fs';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';

const packRoot = new URL('../../src/packs-source/', import.meta.url);
const fieldcraftSkills = ['concealment', 'shadowing', 'silent_move'];

function readPackEntry(path) {
  return JSON.parse(readFileSync(new URL(path, packRoot), 'utf8'));
}

function createKroot(entry, ActorType = DeathwatchEnemy) {
  const data = readPackEntry(`enemies/tau/${entry}.json`);
  const model = Object.assign(new ActorType(), data.system);
  model.parent = {
    type: data.type,
    items: data.items.filter(item => item.type === 'trait' || item.type === 'armor'),
    system: model
  };
  return model;
}

function expectTraits(model, fieldcraftBonus, perceptionMultiplier) {
  expect(fieldcraftSkills.map(key => model.skills[key].modifierTotal)).toEqual(fieldcraftBonus);
  expect(model.characteristics.per.value).toBe(44);
  expect(model.characteristics.per.mod).toBe(4 * perceptionMultiplier);
  expect(model.characteristics.per.unnaturalMultiplier).toBe(perceptionMultiplier);
}

describe('Kroot worn armour restriction', () => {
  it('suppresses the traits at 4 AP and restores them when heavier armour is unequipped', () => {
    const model = createKroot('kroot-carnivore');
    const light = model.parent.items.find(item => item.type === 'armor');
    light.system.body = 3;
    const heavy = { _id: 'heavy', type: 'armor', system: { body: 2, head: 4, equipped: false } };
    model.parent.items.push(heavy);

    model.prepareDerivedData();
    expectTraits(model, [10, 10, 10], 2);

    light.system.equipped = false;
    heavy.system.equipped = true;
    model.prepareDerivedData();
    expectTraits(model, [0, 0, 0], 1);

    heavy.system.equipped = false;
    model.prepareDerivedData();
    expectTraits(model, [10, 10, 10], 2);
  });

  it('recalculates worn AP after armour bonuses and excludes natural AP from the threshold', () => {
    const model = createKroot('kroot-carnivore');
    const armour = model.parent.items.find(item => item.type === 'armor');
    armour.system.body = 3;
    const plating = readPackEntry('traits/armour-plating.json');
    model.parent.items.push(plating);

    model.prepareDerivedData();
    expect(model.getArmorValue('Body')).toBe(5);
    expectTraits(model, [10, 10, 10], 2);

    const bonus = { effectType: 'armor', modifier: 1 };
    armour.system.modifiers = [bonus];
    model.prepareDerivedData();
    expect(model.getArmorValue('Body')).toBe(6);
    expectTraits(model, [0, 0, 0], 1);

    bonus.enabled = false;
    model.prepareDerivedData();
    expectTraits(model, [10, 10, 10], 2);
  });

  it('recognizes older imported traits by source and preserves a separate skill bonus', () => {
    const model = createKroot('kroot-carnivore');
    for (const item of model.parent.items.filter(item => item.type === 'trait' && item._sourceId)) {
      item._stats = { compendiumSource: `Compendium.deathwatch.traits.Item.${item._sourceId}` };
      delete item._sourceId;
      delete item.system.key;
      item._id = `copy-${item._id}`;
      item.name = 'Renamed trait';
    }
    const armour = model.parent.items.find(item => item.type === 'armor');
    armour.system.body = 4;
    model.modifiers = [{ effectType: 'skill', valueAffected: 'concealment', modifier: 5 }];

    model.prepareDerivedData();

    expectTraits(model, [5, 0, 0], 1);
    expect(model.skills.concealment.expert).toBe(true);
    expect(model.characteristics.str.unnaturalMultiplier).toBe(2);
  });

  it('uses the Horde gear AP and recognizes old embedded traits without a source link', () => {
    const model = createKroot('kroot-carnivore-horde', DeathwatchHorde);
    for (const item of model.parent.items) {
      delete item._sourceId;
      delete item.system.key;
    }
    model.gearArmor = 3;
    model.prepareDerivedData();
    expectTraits(model, [10, 10, 10], 2);

    model.gearArmor = 4;
    model.prepareDerivedData();
    expectTraits(model, [0, 0, 0], 1);
  });

  it('retains the traits for an actor without Kroot Physiology', () => {
    const model = createKroot('kroot-carnivore');
    model.parent.items = model.parent.items.filter(item => item._sourceId !== 'trt000000000069');
    model.parent.items.find(item => item.type === 'armor').system.body = 4;

    model.prepareDerivedData();

    expectTraits(model, [10, 10, 10], 2);
  });
});
