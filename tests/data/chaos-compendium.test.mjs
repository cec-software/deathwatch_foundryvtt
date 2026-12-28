import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';
import DeathwatchWeapon from '../../src/module/data/item/weapon.mjs';
import { readFileSync } from 'node:fs';

const pilots = [
  'khorne-berzerker',
  'plague-marine',
  'noise-marine',
  'atum-sum',
  'chaos-space-marine-sorcerer'
];

test.each(pilots)('%s is a linked Chaos enemy', stem => {
  const path = new URL(`../../src/packs-source/enemies/chaos/${stem}.json`, import.meta.url);
  const actor = JSON.parse(readFileSync(path, 'utf8'));
  expect(actor.type).toBe('enemy');
  expect(actor.system.classification).toBe('chaos');
  expect(actor.img).toBe(`systems/deathwatch/icons/enemies/chaos/${stem}.webp`);
  expect(actor.prototypeToken.texture.src).toBe(actor.img);
  expect(actor.prototypeToken.actorLink).toBe(false);
  expect(new Set(actor.items.map(item => item._id)).size).toBe(actor.items.length);
  for (const item of actor.items) expect(item._sourceId).toMatch(/^[a-zA-Z0-9]+$/);
});

test.each(pilots)('%s uses the approved Chaos pilot artwork', stem => {
  const approved = new URL(
    `../../docs/superpowers/plans/enemies/chaos-token-pilot/${stem}.webp`,
    import.meta.url
  );
  const shipped = new URL(`../../src/icons/enemies/chaos/${stem}.webp`, import.meta.url);
  expect(readFileSync(shipped).equals(readFileSync(approved))).toBe(true);
});

function prepareActor(source) {
  const Model = source.type === 'horde' ? DeathwatchHorde : DeathwatchEnemy;
  const system = Object.assign(new Model(), structuredClone(source.system));
  const actor = { type: source.type, system };
  actor.items = source.items.map(item => {
    if (item.type !== 'weapon') return item;
    const embedded = { ...item, actor, system: Object.assign(new DeathwatchWeapon(), item.system) };
    embedded.system.parent = embedded;
    return embedded;
  });
  system.parent = actor;
  system.prepareDerivedData();
  return system;
}


test.each([
  ['khorne-berzerker',30,12,8,5],
  ['plague-marine',36,12,15,5],
  ['noise-marine',28,12,8,6],
  ['chaos-space-marine-sorcerer',30,12,8,5],
  ['atum-sum',36,8,8,5]
])('%s prepares printed combat values', (stem, wounds, strength, toughness, move) => {
  const actor = JSON.parse(readFileSync(new URL('../../src/packs-source/enemies/chaos/' + stem + '.json', import.meta.url)));
  const system = prepareActor(actor);
  expect(system.wounds.max).toBe(wounds);
  expect(system.characteristics.str.mod).toBe(strength);
  expect(system.characteristics.tg.mod).toBe(toughness);
  expect(system.movement.half).toBe(move);
  expect(system.getArmorValue('Body')).toBe(10);
  expect(system.getArmorValue('Head')).toBe(8);
});

test.each([
  ['khorne-berzerker', 'Berzerker Axe', 'Astartes Chainsword'],
  ['khorne-berzerker', 'Astartes Bolt Pistol', 'Astartes Plasma Pistol (Berzerker)'],
  ['noise-marine', 'Astartes Chainsword', 'Astartes Chain Axe'],
  ['noise-marine', 'Blastmaster (Hail of Noise)', 'Sonic Blaster', 'Doom Siren']
])('%s equips only %s from its alternatives', (stem, primary, ...alternatives) => {
  const actor = JSON.parse(readFileSync(new URL('../../src/packs-source/enemies/chaos/' + stem + '.json', import.meta.url)));
  const choices = [primary, ...alternatives];
  const weapons = actor.items.filter(item => choices.includes(item.name));
  expect(weapons).toHaveLength(choices.length);
  expect(weapons.filter(item => item.system.equipped).map(item => item.name)).toEqual([primary]);
});

test.each([
  ['atum-sum', 'chaoswpn00000046', 6, 10, 6],
  ['chaos-space-marine-sorcerer', 'melee0000000013', 5, 19, 7]
])('%s applies Force and Strength once', (stem, sourceId, rating, damage, pen) => {
  const actor = JSON.parse(readFileSync(new URL('../../src/packs-source/enemies/chaos/' + stem + '.json', import.meta.url)));
  const system = prepareActor(actor);
  const weapon = system.parent.items.find(item => item._sourceId === sourceId).system;
  expect(system.psyRating.value).toBe(rating);
  const bonus = weapon.effectiveDamage.replace('1d10', '').replaceAll(' ', '').match(/[+-][0-9]+/g);
  expect(bonus.map(Number).reduce((sum, value) => sum + value, system.characteristics.str.mod)).toBe(damage);
  expect(weapon.effectivePenetration).toBe(pen);
});

test.each([
  ['imperial/melee/force-sword-astartes', 'eichaos220000021'],
  ['chaos/heretic-combat-blade', 'eichaos220000023']
])('Sorcerer reuses %s with its original embedded ID', (path, id) => {
  const read = file => JSON.parse(readFileSync(new URL(`../../src/packs-source/${file}.json`, import.meta.url)));
  const actor = read('enemies/chaos/chaos-space-marine-sorcerer');
  const weapon = read('weapons/' + path);
  const item = actor.items.find(entry => entry._id === id);
  expect(item._sourceId).toBe(weapon._id);
  expect(item.system).toEqual({ ...weapon.system, equipped: true, wieldingHands: 'one' });
});
