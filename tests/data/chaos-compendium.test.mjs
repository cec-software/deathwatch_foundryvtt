import { createHash } from 'node:crypto';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import { WeaponQualityHelper } from '../../src/module/helpers/combat/weapon-quality-helper.mjs';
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

test('Chaos profiles have unique IDs and linked weapon mechanics', () => {
  const directory = new URL('../../src/packs-source/weapons/', import.meta.url);
  const sources = new Map();
  for (const path of readdirSync(directory, { recursive: true })) {
    if (!path.endsWith('.json')) continue;
    const item = JSON.parse(readFileSync(new URL(path.replaceAll('\\', '/'), directory), 'utf8'));
    if (item.type === 'weapon') sources.set(item._id, item);
  }
  // The human presets use their own portraits for two generic weapons.
  const localArt = {
    hprofwpn00000011: 'systems/deathwatch/icons/weapons/autopistol.webp',
    hprofwpn00000001: 'systems/deathwatch/icons/weapons/combat_knife.webp'
  };
  const actors = chaosRoster();
  expect(new Set(actors.map(actor => actor._id)).size).toBe(44);
  const items = actors.flatMap(actor => actor.items);
  expect(new Set(items.map(item => item._id)).size).toBe(items.length);
  for (const item of items.filter(item => item.type === 'weapon')) {
    expect(sources.has(item._sourceId)).toBe(true);
    const source = sources.get(item._sourceId);
    expect(item.img).toBe(localArt[item._sourceId] ?? source.img);
    for (const field of ['class', 'dmg', 'dmgType', 'penetration', 'range', 'rof', 'clip', 'reload', 'attachedQualities']) {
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

// Pin the approved artwork so clean checkouts do not need local planning assets.
const approvedPilotHashes = {
  'atum-sum': 'dfd1a66a7e79462880bced6714001f8aba8b191877ba069cba90fad048dad570',
  'chaos-space-marine-sorcerer': 'd7a95c0722b75cef220ee5984d5b986a4a6223af1857ced12f5e58a79e8150fa',
  'khorne-berzerker': '76212daae427a65c1b000eb87564bcc532a72e02fd4175744d1c3a5c2694f07f',
  'noise-marine': 'ab8817343166c55bee989da5be30c712fb96514fa632a6c2f274b19e87530941',
  'plague-marine': '2939c9d565b5aa0474344fd60db33deaadf0fbac2dd6918a827f022b758bf735'
};

test.each(pilots)('%s uses the approved Chaos pilot artwork', stem => {
  const shipped = new URL(`../../src/icons/enemies/chaos/${stem}.webp`, import.meta.url);
  expect(createHash('sha256').update(readFileSync(shipped)).digest('hex')).toBe(approvedPilotHashes[stem]);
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

test.each([
  ['great-unclean-one', 273, 18, 14, 4, [21, 21]],
  ['lord-of-change', 180, 18, 6, 8, [12, 14]],
  ['bloodletter', 25, 8, 4, 4, [12, 10]],
  ['daemonette', 20, 4, 3, 5, [6]],
  ['pink-horror', 18, 3, 3, 3, [5]],
  ['blue-horror', 9, 2, 3, 3, [3]],
  ['plaguebearer', 30, 8, 10, 3, [8, 13]]
])('%s prepares Mark of the Xenos melee profiles', (stem, wounds, str, tg, move, totals) => {
  const system = prepareActor(readActor(stem));
  expect(system.book).toBe('Mark of the Xenos');
  expect(system.wounds.max).toBe(wounds);
  expect(system.characteristics.str.mod).toBe(str);
  expect(system.characteristics.tg.mod).toBe(tg);
  expect(system.movement.half).toBe(move);
  const melee = system.parent.items.filter(i => i.type === 'weapon' && i.system.class === 'Melee');
  expect(melee.map(i => meleeTotal(system, i))).toEqual(totals);
});

function meleeTotal(system, item) {
  const formula = CombatDialogHelper.buildDamageFormula({
    baseDmg: item.system.effectiveDamage ?? item.system.dmg, degreesOfSuccess: 0, hitIndex: 0, isMelee: true,
    strBonus: system.characteristics.str.mod, isPowerFist: false,
    weaponDamageBonus: CombatHelper.getWeaponDamageBonus(system.parent, true)
  });
  const terms = formula.replace(/^\d+d10/, '').replaceAll(' ', '').match(/[+-]\d+/g);
  return terms.map(Number).reduce((sum, value) => sum + value, 0);
}

test.each([
  ['apostate-paragon', 12], ['bloodletter', 12], ['daemon-prince', 25], ['great-unclean-one', 21]
])('%s applies the shared Crushing Blow once', (stem, total) => {
  const system = prepareActor(readActor(stem));
  const talents = system.parent.items.filter(i => i._sourceId === 'tal00000000044');
  expect(talents.map(i => i.name)).toEqual(['Crushing Blow']);
  expect(CombatHelper.getWeaponDamageBonus(system.parent, true)).toBe(2);
  expect(meleeTotal(system, system.parent.items.find(i => i.type === 'weapon'))).toBe(total);
});

test('Daemon Prince uses the printed TB 8 and retains its natural TB 4 on bypass', () => {
  const system = prepareActor(readActor('daemon-prince'));
  const defenses = system.getDefenses('Body');
  expect(system.characteristics.tg.mod).toBe(8);
  const hit = { ...defenses, damage: 30, penetration: 20 };
  expect(CombatDialogHelper.calculateDamageResult(hit).effectiveTB).toBe(8);
  expect(CombatDialogHelper.calculateDamageResult({ ...hit, felling: 1 }).effectiveTB).toBe(4);
});

test('generic Heretic Horde retains its adaptation and size', () => {
  const actor = readActor('chaos-heretic-horde');
  expect(actor.system.wounds.base).toBe(30);
  expect(actor.system.characteristics.ws.base).toBe(28);
  expect(actor.items.filter(i => i.name === 'Size (Massive)')).toHaveLength(1);
  const system = prepareActor(actor);
  expect(system.armor).toBe(5);
  expect(system.movement.half).toBe(3);
  expect(system.wounds.max).toBe(30);
  expect(actor.items.filter(i => i.name.startsWith('Blood Soaked Tide'))).toHaveLength(1);
});

test('the Paragon equipment is on the continuation page', () => {
  const actor = readActor('apostate-paragon');
  const weapons = actor.items.filter(i => i.type === 'weapon');
  expect(weapons.map(i => i.system.page)).toEqual(['362', '362']);
  expect(weapons[1].system).toMatchObject({ clip: '24', rof: 'S/3/-', reload: 'Full' });
  expect(actor.items.filter(i => i.type === 'trait').map(i => i._sourceId)).toEqual([
    'trt000000000051', 'trt000000000052', 'trt000000000066'
  ]);
});

test('the retained Black Crusade weapons keep edition-specific quality ranks', async () => {
  const weapon = stem => JSON.parse(readFileSync(new URL(
    '../../src/packs-source/weapons/chaos/' + stem + '.json', import.meta.url
  )));
  const claws = weapon('plaguebearer-claws-and-teeth');
  expect(claws.system.attachedQualities).toContainEqual({ id: 'primitive', value: '6' });
  for (const [stem, value] of [['plague-sword', '2'], ['giant-plaguesword', '4']]) {
    const blade = weapon(stem);
    expect(blade.system.attachedQualities).toContainEqual({ id: 'toxic', value });
    expect(await WeaponQualityHelper.getToxicTest(blade)).toEqual({
      damageFormula: '1d10', fixedPenalty: Number(value) * 10
    });
  }
  const plagueBlade = weapon('plague-blade');
  expect(plagueBlade.system.attachedQualities).toContainEqual({ id: 'toxic' });
});

test.each([
  ['juggernaut', 26, 'concussive', '2'],
  ['screamer', 35, 'felling', '3'],
  ['great-unclean-one', 80, 'felling', '2'],
  ['plaguebearer', 89, 'felling', '1']
])('%s carries the weapon rank through preparation', (stem, id, key, value) => {
  const system = prepareActor(readActor(stem));
  const weapon = system.parent.items.find(i => i._sourceId === 'chaoswpn000000' + id);
  expect(weapon.system.attachedQualities).toContainEqual({ id: key, value });
  if (key === 'felling') expect(WeaponQualityHelper.getFellingValue(weapon.system.attachedQualities)).toBe(Number(value));
});

test.each(['mutant-devotee', 'mutant-devotee-horde'])('%s can switch between mutations independently', stem => {
  const original = readActor(stem);
  const copy = structuredClone(original);
  const attacks = actor => actor.items.filter(i => i.type === 'weapon' && i.system.class === 'Melee');
  for (const item of attacks(copy)) item.system.equipped = !item.system.equipped;
  expect(attacks(original).map(i => i.system.equipped)).toEqual([true, false]);
  expect(attacks(copy).map(i => i.system.equipped)).toEqual([false, true]);
  const [appendage, barb] = attacks(copy);
  expect(appendage.system.attachedQualities).toEqual([{ id: 'primitive', value: '9' }]);
  expect(barb.system).toMatchObject({
    dmg: '1d10', penetration: '3', range: '', clip: '', reload: '', rof: '',
    attachedQualities: [{ id: 'primitive', value: '8' }, { id: 'toxic' }]
  });
  const system = prepareActor(copy);
  expect(meleeTotal(system, barb)).toBe(4);
  if (copy.type === 'horde') {
    expect(system.gearArmor).toBe(0);
    expect(system.armor).toBe(2);
  }
});

test('individual Heretic has an exposed head and the whip applies Strength once', () => {
  expect(prepareActor(readActor('chaos-heretic')).getArmorValue('Head')).toBe(0);
  const system = prepareActor(readActor('fallen-demagogue'));
  const whip = system.parent.items.find(i => i._sourceId === 'chaoswpn00000024');
  expect(whip.system.dmgType).toBe('Rending');
  expect(meleeTotal(system, whip)).toBe(5);
});

test.each(['pink-horror', 'blue-horror'])('%s keeps both attack choices on independent copies', stem => {
  const original = readActor(stem);
  const copy = structuredClone(original);
  const weapons = actor => actor.items.filter(item => item.type === 'weapon');
  expect(weapons(copy).map(i => i.system.class)).toEqual(['Basic', 'Melee']);
  weapons(copy)[0].system.equipped = false;
  expect(weapons(original)[0].system.equipped).toBe(true);
  expect(weapons(copy)[1].system.equipped).toBe(true);
  expect(weapons(copy).map(i => i._id)).toEqual(weapons(original).map(i => i._id));
});

function chaosRoster() {
  const files = readdirSync(new URL('../../src/packs-source/enemies/chaos/', import.meta.url));
  return files.filter(f => f.endsWith('.json')).map(file => readActor(file.slice(0, -5)));
}

test('the Chaos roster uses independent prototype textures and distinct embedded identities', () => {
  const roster = chaosRoster();
  expect(roster.filter(a => a.type === 'enemy')).toHaveLength(39);
  expect(roster.filter(a => a.type === 'horde')).toHaveLength(5);
  for (const actor of roster) {
    expect(actor.prototypeToken.texture.src).toBe(actor.img);
    expect(actor.prototypeToken.actorLink).toBe(false);
  }
});
