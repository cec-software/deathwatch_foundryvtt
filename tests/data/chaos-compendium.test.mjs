import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';
import DeathwatchWeapon from '../../src/module/data/item/weapon.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { readFileSync, readdirSync } from 'node:fs';

const pilots = [
  'khorne-berzerker',
  'plague-marine',
  'noise-marine',
  'atum-sum',
  'chaos-space-marine-sorcerer'
];

const specialists = ['obliterator', 'kyrus-the-chantleader', 'possessed-chaos-marine'];
const greaterDaemons = ['bloodthirster', 'keeper-of-secrets'];

const commanders = ['headsman-of-cellebos', 'blight-master-ussax', 'warsmith-koros'];
const samech = ['irradial-cogitator', 'samech-redemption-servitor', 'spire-slayer'];

const nativeRoster = [...pilots, ...specialists, ...greaterDaemons, ...commanders, ...samech];
const readActor = stem => JSON.parse(readFileSync(new URL(
  `../../src/packs-source/enemies/chaos/${stem}.json`, import.meta.url
), 'utf8'));

test.each([
  ['obliterator', 49, '2d10', 22],
  ['obliterator', 50, '1d10', 22],
  ['obliterator', 51, '6d10', 12],
  ['obliterator', 52, '4d10', 8],
  ['obliterator', 53, '2d10', 13],
  ['obliterator', 54, '1d10', 11],
  ['obliterator', 55, '2d10', 10],
  ['obliterator', 56, '2d10', 4],
  ['kyrus-the-chantleader', 48, '1d10', 16],
  ['bloodthirster', 57, '3d10', 21],
  ['bloodthirster', 58, '1d10', 21],
  ['keeper-of-secrets', 59, '2d10', 18],
  ['keeper-of-secrets', 60, '1d10', 20],
  ['headsman-of-cellebos', 61, '2d10', 15],
  ['samech-redemption-servitor', 62, '1d10', 12],
  ['spire-slayer', 65, '1d10', 14],
  ['possessed-chaos-marine', 66, '1d10', 12],
  ['possessed-chaos-marine', 67, '1d10', 14],
  ['possessed-chaos-marine', 68, '1d10', 14],
  ['possessed-chaos-marine', 69, '1d5', 14]
])('%s weapon %i resolves to %s plus %i', (stem, number, dice, total) => {
  const actor = readActor(stem);
  const system = prepareActor(actor);
  const weapon = actor.items.find(item => item._sourceId === 'chaoswpn000000' + number);
  const isMelee = weapon.system.class === 'Melee';
  const formula = CombatDialogHelper.buildDamageFormula({
    baseDmg: weapon.system.dmg,
    degreesOfSuccess: 0,
    hitIndex: 0,
    isMelee,
    strBonus: system.characteristics.str.mod,
    isPowerFist: weapon.system.attachedQualities.some(q => q.id === 'power-fist'),
    weaponDamageBonus: CombatHelper.getWeaponDamageBonus(system.parent, isMelee)
  });
  expect(formula.startsWith(dice)).toBe(true);
  const terms = formula.slice(dice.length).replaceAll(' ', '').match(/[+-][0-9]+/g);
  expect(terms.map(Number).reduce((sum, n) => sum + n, 0)).toBe(total);
});

test.each(nativeRoster)('%s is a linked Chaos enemy', stem => {
  const actor = readActor(stem);
  expect(actor.type).toBe('enemy');
  expect(actor.system.classification).toBe('chaos');
  expect(actor.img).toBe(`systems/deathwatch/icons/enemies/chaos/${stem}.webp`);
  expect(actor.prototypeToken.texture.src).toBe(actor.img);
  expect(actor.prototypeToken.actorLink).toBe(false);
  expect(new Set(actor.items.map(item => item._id)).size).toBe(actor.items.length);
  for (const item of actor.items) expect(item._sourceId).toMatch(/^[a-zA-Z0-9]+$/);
  const artwork = readFileSync(new URL(`../../src/icons/enemies/chaos/${stem}.webp`, import.meta.url));
  expect(artwork.toString('ascii', 8, 12)).toBe('WEBP');
});

test('native profiles have unique IDs and linked weapon mechanics', () => {
  const directory = new URL('../../src/packs-source/weapons/', import.meta.url);
  const sources = new Map();
  for (const path of readdirSync(directory, { recursive: true })) {
    if (!path.endsWith('.json')) continue;
    const item = JSON.parse(readFileSync(new URL(path.replaceAll('\\', '/'), directory), 'utf8'));
    if (item.type === 'weapon') sources.set(item._id, item);
  }
  const actors = nativeRoster.map(readActor);
  expect(new Set(actors.map(actor => actor._id)).size).toBe(16);
  const items = actors.flatMap(actor => actor.items);
  expect(new Set(items.map(item => item._id)).size).toBe(items.length);
  for (const item of items.filter(item => item.type === 'weapon')) {
    const source = sources.get(item._sourceId);
    expect(source?.img).toBe(item.img);
    for (const field of ['class', 'dmg', 'dmgType', 'penetration', 'rof', 'attachedQualities']) {
      expect(item.system[field]).toEqual(source.system[field]);
    }
  }
});

test('the Obliterator recovers two wounds and changing one loadout leaves the other intact', () => {
  const first = readActor('obliterator');
  const second = structuredClone(first);
  expect(first.items.find(item => item.system.key === 'regeneration')?.flags?.deathwatch?.regenerationRating).toBe(2);
  const weapons = actor => actor.items.filter(item => item.type === 'weapon');
  const active = actor => weapons(actor).filter(item => item.system.equipped).map(item => item.name);
  for (const weapon of weapons(first)) weapon.system.equipped = weapon.system.class === 'Melee';
  expect(active(first)).toHaveLength(2);
  expect(active(second)).toEqual(['Obliterator Power Fist', 'Obliterator Lascannon']);
});

test('the Cogitator is a stationary controller with no weapon or wound pool', () => {
  const actor = readActor('irradial-cogitator');
  const system = prepareActor(actor);
  expect(system.characteristics.int.mod).toBe(16);
  expect(system.movement.half).toBe(0);
  expect(system.wounds.max).toBe(0);
  expect(actor.items.some(item => item.type === 'weapon')).toBe(false);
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
  ['atum-sum',36,8,8,5],
  ['obliterator',40,10,10,4,12,12],
  ['possessed-chaos-marine',40,12,8,5],
  ['kyrus-the-chantleader',41,12,10,5],
  ['bloodthirster',192,21,12,7,13,13],
  ['keeper-of-secrets',180,18,7,8,0,0],
  ['headsman-of-cellebos',40,10,10,6],
  ['blight-master-ussax',48,8,18,5],
  ['warsmith-koros',43,10,10,5,13,11],
  ['samech-redemption-servitor',25,8,8,5,10,10],
  ['spire-slayer',80,12,5,12,9,9]
])('%s prepares printed combat values', (stem, wounds, strength, toughness, move, body = 10, head = 8) => {
  const actor = JSON.parse(readFileSync(new URL('../../src/packs-source/enemies/chaos/' + stem + '.json', import.meta.url)));
  const system = prepareActor(actor);
  expect(system.wounds.max).toBe(wounds);
  expect(system.characteristics.str.mod).toBe(strength);
  expect(system.characteristics.tg.mod).toBe(toughness);
  expect(system.movement.half).toBe(move);
  expect(system.getArmorValue('Body')).toBe(body);
  expect(system.getArmorValue('Head')).toBe(head);
});

test.each([
  ['obliterator', 8, ['Obliterator Power Fist', 'Obliterator Lascannon']],
  ['kyrus-the-chantleader', 2, ['Hateblazer', 'Corruptis']]
])('%s starts with two distinct active weapons', (stem, count, equipped) => {
  const path = new URL(`../../src/packs-source/enemies/chaos/${stem}.json`, import.meta.url);
  const weapons = JSON.parse(readFileSync(path)).items.filter(item => item.type === 'weapon');
  expect(new Set(weapons.map(item => item._sourceId)).size).toBe(count);
  expect(weapons.filter(item => item.system.equipped).map(item => item.name)).toEqual(equipped);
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

test.each([
  ['brazen-myrmidon', 7, 5, [70]],
  ['cackling-abomination', 3, 5, [72]],
  ['axsenaea-the-thrice-possessed', 11, 11, [73, 74]],
  ['tech-assassin', 8, 8, [75, 75, 76, 77]],
  ['velocireaper', 5, 6, [78]]
])('%s prepares Black Crusade bonuses and loadout', (stem, strength, toughness, weapons) => {
  const actor = readActor(stem);
  const system = prepareActor(actor);
  expect(system.characteristics.str.mod).toBe(strength);
  expect(system.characteristics.tg.mod).toBe(toughness);
  expect(actor.items.filter(i => i.type === 'weapon' && i.system.equipped)
    .map(i => i._sourceId)).toEqual(weapons.map(n => 'chaoswpn000000' + n));
  expect(actor.prototypeToken.texture.src).toBe(actor.img);
});

test.each([
  ['brazen-myrmidon', 70, '1d10', 15],
  ['brazen-myrmidon', 71, '1d10', 9],
  ['cackling-abomination', 72, '1d10', 4],
  ['axsenaea-the-thrice-possessed', 73, '2d10', 8],
  ['axsenaea-the-thrice-possessed', 74, '1d10', 8],
  ['tech-assassin', 75, '1d10', 8],
  ['velocireaper', 78, '1d10', 5]
])('%s weapon %i resolves converted melee damage', (stem, number, dice, total) => {
  const actor = readActor(stem);
  const system = prepareActor(actor);
  const weapon = actor.items.find(item => item._sourceId === 'chaoswpn000000' + number);
  const isMelee = weapon.system.class === 'Melee';
  const formula = CombatDialogHelper.buildDamageFormula({
    baseDmg: weapon.system.dmg,
    degreesOfSuccess: 0,
    hitIndex: 0,
    isMelee,
    strBonus: system.characteristics.str.mod,
    isPowerFist: weapon.system.attachedQualities.some(q => q.id === 'power-fist'),
    weaponDamageBonus: CombatHelper.getWeaponDamageBonus(system.parent, isMelee)
  });
  expect(formula.startsWith(dice)).toBe(true);
  const terms = formula.slice(dice.length).replaceAll(' ', '').match(/[+-][0-9]+/g);
  expect(terms.map(Number).reduce((sum, n) => sum + n, 0)).toBe(total);
});
