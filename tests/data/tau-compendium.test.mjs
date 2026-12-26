import { readFileSync } from 'node:fs';
import DeathwatchWeapon from '../../src/module/data/item/weapon.mjs';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';

function prepare(file) {
  const source = JSON.parse(readFileSync(new URL(`../../src/packs-source/enemies/tau/${file}.json`, import.meta.url)));
  const Model = source.type === 'horde' ? DeathwatchHorde : DeathwatchEnemy;
  const system = Object.assign(new Model(), source.system);
  system.parent = { type: source.type, system, items: source.items };
  for (const item of source.items) {
    if (item.type !== 'weapon') continue;
    item.actor = system.parent;
    item.system = Object.assign(new DeathwatchWeapon(), item.system);
    item.system.parent = item;
  }
  system.prepareDerivedData();
  return system;
}

describe('Tau and auxiliary profiles', () => {
  test.each([
    ['commander-flamewing', 10, 10, 12, 72],
    ['great-knarloc', 18, 10, 6, 36],
    ['knarloc', 10, 4, 8, 48],
    ['krootox', 18, 10, 3, 18],
    ['kroot-hound', 4, 3, 8, 48],
    ['kroot-hound-horde', 4, 3, 8, 48],
    ['vespid-stingwing', 3, 8, 4, 28],
    ['vespid-stingwing-horde', 3, 8, 4, 28]
  ])('%s prepares the published bonuses and movement', (file, strength, toughness, half, run) => {
    const system = prepare(file);
    expect(system.characteristics.str.mod).toBe(strength);
    expect(system.characteristics.tg.mod).toBe(toughness);
    expect(system.movement).toMatchObject({ half, full: half * 2, charge: half * 3, run });
  });

  test.each(['vespid-stingwing', 'vespid-stingwing-horde'])('%s counts chitin once', file => {
    expect(prepare(file).getArmorValue('Body')).toBe(3);
  });

  test('Pathfinder armour protects only the head and body', () => {
    const actor = prepare('tau-pathfinder');
    expect(actor.getArmorValue('Head')).toBe(7);
    expect(actor.getArmorValue('Body')).toBe(7);
    expect(actor.getArmorValue('Left Arm')).toBe(0);
  });
});

