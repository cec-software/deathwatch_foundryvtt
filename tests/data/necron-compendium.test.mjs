import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';
import DeathwatchWeapon from '../../src/module/data/item/weapon.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { RangedCombatHelper } from '../../src/module/helpers/combat/ranged-combat.mjs';
import { SkillHelper } from '../../src/module/helpers/character/skill-helper.mjs';
import { WeaponQualityHelper } from '../../src/module/helpers/combat/weapon-quality-helper.mjs';
import { DWConfig } from '../../src/module/helpers/config.mjs';

function readPackEntry(path) {
  const url = new URL(`../../src/packs-source/${path}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

function expectRosterEntry(actor, file, id, type) {
  const portrait = `icons/enemies/necron/${file}.webp`;
  const texture = `systems/deathwatch/${portrait}`;
  expect(actor).toMatchObject({
    _id: id,
    type,
    img: texture,
    prototypeToken: {
      actorLink: false,
      bar1: { attribute: 'wounds' },
      texture: { src: texture }
    }
  });
  const webp = readFileSync(new URL(`../../src/${portrait}`, import.meta.url));
  expect(webp.toString('ascii', 0, 4)).toBe('RIFF');
  expect(webp.toString('ascii', 8, 12)).toBe('WEBP');
  expect(new Set(actor.items.map(item => item._id)).size).toBe(actor.items.length);
}

const actors = [
  {
    file: 'necron-warrior', id: 'enmynecr00000001', type: 'enemy',
    health: 20, armor: 6, strength: 8, toughness: 8, move: 2, regeneration: 5,
    melee: 'gauss-flayer-melee', total: '1d10 + 8'
  },
  {
    file: 'necron-warrior-horde', id: 'hordnecr00000001', type: 'horde',
    health: 30, armor: 6, strength: 8, toughness: 8, move: 2, regeneration: 5,
    melee: 'gauss-flayer-melee', total: '1d10 + 8', hordeTrait: 'Fire Drill (Horde)'
  },
  {
    file: 'necron-immortal', id: 'enmynecr00000002', type: 'enemy',
    health: 30, armor: 8, strength: 10, toughness: 10, move: 4, regeneration: 6,
    melee: 'combat-attachment', total: '1d10 + 10'
  },
  {
    file: 'canoptek-scarab', id: 'enmynecr00000003', type: 'enemy',
    health: 8, armor: 4, strength: 2, toughness: 3, move: 1,
    melee: 'claws-and-particle-slicers', total: '1d10 + 2'
  },
  {
    file: 'canoptek-scarab-swarm', id: 'hordnecr00000002', type: 'horde',
    health: 30, armor: 4, strength: 2, toughness: 3, move: 1,
    melee: 'claws-and-particle-slicers', total: '1d10 + 2', hordeTrait: 'Overwhelming (Horde)'
  },
  {
    file: 'necron-overlord', id: 'enmynecr00000004', type: 'enemy',
    health: 80, armor: 10, strength: 12, toughness: 12, move: 4, regeneration: 7,
    melee: 'staff-of-light-melee', total: '1d10+3 + 12'
  }
];

const weapons = [
  ['gauss-flayer', '100', 'S/2/-', '1d10+8', 'Energy', '5', ['gauss']],
  ['gauss-flayer-melee', '', '', '1d10', 'Rending', '2', ['unwieldy']],
  ['gauss-blaster', '100', 'S/4/-', '2d10+5', 'Energy', '5', ['gauss']],
  ['tesla-carbine', '75', 'S/-/-', '2d10+3', 'Energy', '3', ['shocking', 'tesla']],
  ['combat-attachment', '', '', '1d10', 'Rending', '2', ['unwieldy']],
  ['claws-and-particle-slicers', '', '', '1d10', 'Rending', '2', ['razor-sharp', 'tearing']],
  ['staff-of-light-ranged', '25', 'S/4/-', '1d10+12', 'Energy', '7', ['volatile']],
  ['staff-of-light-melee', '', '', '1d10+3', 'Impact', '6', ['balanced', 'power-field']],
  ['warscythe', '', '', '2d10+8', 'Energy', '9', ['felling', 'power-field', 'unwieldy']],
  ['hyperphase-sword', '', '', '1d10+8', 'Energy', '6', ['balanced', 'power-field']],
  ['voidblade', '', '', '1d10+2', 'Rending', '4', ['felling', 'razor-sharp', 'tearing', 'unbalanced']],
  ['gauntlet-of-fire-ranged', '15', 'S/-/-', '1d10+9', 'Energy', '5', ['flame'], 'Pistol'],
  ['gauntlet-of-fire-melee', '', '', '1d10+7', 'Energy', '5', ['tearing']]
];

const additionalSharedItems = [
  ['weapons/necron/gauss-cannon', 'necron-destroyer', 'Gauss Cannon'],
  ['weapons/necron/heavy-gauss-cannon', 'necron-destroyer', 'Heavy Gauss Cannon'],
  ['weapons/necron/synaptic-disintegrator', 'necron-deathmark', 'Synaptic Disintegrator'],
  ['weapons/necron/twin-linked-particle-beamer', 'canoptek-spyder', 'Twin-Linked Particle Beamer'],
  ['weapons/necron/dispersion-shield', 'necron-lychguard', 'Dispersion Shield'],
  ['weapons/necron/whip-coils', 'canoptek-wraith', 'Whip Coils'],
  ['weapons/necron/eldritch-lance-melee', 'cryptek-harbinger-of-destruction', 'Eldritch Lance (Melee)'],
  ['weapons/necron/eldritch-lance-ranged', 'cryptek-harbinger-of-destruction', 'Eldritch Lance (Ranged)'],
  ['weapons/necron/voltaic-staff-melee', 'cryptek-harbinger-of-the-storm', 'Voltaic Staff (Melee)'],
  ['weapons/necron/voltaic-staff-ranged', 'cryptek-harbinger-of-the-storm', 'Voltaic Staff (Ranged)'],
  ['weapons/necron/aeonstave', 'cryptek-harbinger-of-eternity', 'Aeonstave'],
  ['weapons/necron/aeonstave-balanced', 'cryptek-rahkoz', 'Aeonstave'],
  ['weapons/necron/tremorstave-melee', 'cryptek-harbinger-of-transmogrification', 'Tremorstave (Melee)'],
  ['weapons/necron/harp-of-dissonance', 'cryptek-harbinger-of-transmogrification', 'Harp of Dissonance'],
  ['weapons/necron/transdimensional-thunderbolt', 'ctan-shard', 'Transdimensional Thunderbolt'],
  ['weapons/necron/staff-of-light-cryptek-ranged', 'cryptek', 'Staff of Light (Ranged)'],
  ['weapons/necron/staff-of-light-cryptek-melee', 'cryptek', 'Staff of Light (Melee)'],
  ['weapons/necron/staff-of-light-destroyer-lord-melee', 'necron-destroyer-lord', 'Staff of Light (Melee)'],
  ['weapons/necron/staff-of-light-lord-melee', 'necron-lord', 'Staff of Light (Melee)'],
  ['weapons/necron/warscythe-lord', 'necron-lord', 'Warscythe'],
  ['weapons/necron/warscythe-lychguard', 'necron-lychguard', 'Warscythe'],
  ['weapons/necron/gauntlet-of-fire-destroyer-lord-melee', 'necron-destroyer-lord', 'Gauntlet of Fire (Melee)'],
  ['traits/marked-for-death', 'necron-deathmark', 'Marked for Death'],
  ['traits/dimensional-oubliette', 'necron-deathmark', 'Dimensional Oubliette'],
  ['traits/stench-of-the-grave', 'necron-flayed-one', 'Stench of the Grave'],
  ['traits/immune-to-natural-law', 'ctan-shard', 'Immune to Natural Law'],
  ['traits/necrodermis', 'ctan-shard', 'Necrodermis'],
  ['traits/event-horizon', 'ctan-shard', 'Event Horizon'],
  ['talents/hatred-all', 'necron-destroyer', 'Hatred (All)'],
  ['gear/necron/abyssal-staff', 'cryptek-harbinger-of-despair', 'Abyssal Staff'],
  ['gear/necron/chronometron', 'cryptek-harbinger-of-eternity', 'Chronometron'],
  ['gear/necron/ether-crystal', 'cryptek-harbinger-of-the-storm', 'Ether Crystal'],
  ['gear/necron/fabricator-array', 'canoptek-spyder', 'Fabricator Array'],
  ['gear/necron/gaze-of-flame', 'cryptek-harbinger-of-destruction', 'Gaze of Flame'],
  ['gear/necron/gloom-prism', 'canoptek-spyder', 'Gloom Prism'],
  ['gear/necron/lightning-field', 'cryptek-harbinger-of-the-storm', 'Lightning Field'],
  ['gear/necron/nightmare-shroud', 'cryptek-harbinger-of-despair', 'Nightmare Shroud'],
  ['gear/necron/seismic-crucible', 'cryptek-ozkan', 'Seismic Crucible'],
  ['gear/necron/solar-pulse', 'cryptek-harbinger-of-destruction', 'Solar Pulse'],
  ['gear/necron/timesplinter-cloak', 'cryptek-harbinger-of-eternity', 'Timesplinter Cloak'],
  ['gear/necron/tremorstave-ranged', 'cryptek-harbinger-of-transmogrification', 'Tremorstave (Ranged)'],
  ['gear/necron/veil-of-darkness', 'cryptek-harbinger-of-despair', 'Veil of Darkness'],
];

const overlordLoadout = [
  ['weapons/necron/staff-of-light-ranged', true],
  ['weapons/necron/staff-of-light-melee', true],
  ['weapons/necron/warscythe', false],
  ['weapons/necron/hyperphase-sword', false],
  ['weapons/necron/voidblade', false],
  ['weapons/necron/gauntlet-of-fire-ranged', false],
  ['weapons/necron/gauntlet-of-fire-melee', false],
  ['gear/necron/phase-shifter', false],
  ['gear/necron/phylactery', false],
  ['gear/necron/resurrection-orb', false]
];

const expandedRoster = [
  ['necron-lord', '05', 65, 10, 12, 12, 4, 7, 'Staff of Light (Melee)'],
  ['cryptek', '06', 35, 8, 8, 10, 4, 7, 'Staff of Light (Melee)'],
  ['cryptek-harbinger-of-destruction', '07', 35, 8, 8, 10, 4, 7, 'Eldritch Lance (Ranged)'],
  ['cryptek-harbinger-of-despair', '08', 35, 8, 8, 10, 4, 7, 'Abyssal Staff'],
  ['cryptek-harbinger-of-eternity', '09', 35, 8, 8, 10, 3, 7, 'Aeonstave'],
  ['cryptek-harbinger-of-the-storm', '10', 35, 8, 10, 10, 4, 7, 'Voltaic Staff (Ranged)'],
  ['cryptek-harbinger-of-transmogrification', '11', 35, 8, 8, 12, 4, 7, 'Harp of Dissonance'],
  ['necron-deathmark', '12', 30, 8, 10, 10, 4, 6, 'Synaptic Disintegrator'],
  ['necron-lychguard', '13', 35, 10, 12, 12, 4, 7, 'Warscythe'],
  ['canoptek-spyder', '14', 75, 8, 15, 15, 5, 0, 'Fabricator Claws'],
  ['canoptek-wraith', '15', 40, 7, 12, 10, 8, 0, 'Claws'],
  ['necron-destroyer', '16', 50, 8, 10, 12, 6, 6, 'Gauss Cannon'],
  ['necron-destroyer-lord', '17', 70, 10, 12, 14, 6, 7, 'Staff of Light (Melee)'],
  ['necron-flayed-one', '18', 25, 7, 8, 8, 8, 5, 'Blades and Claws'],
  ['overlord-regent-ahhotekh', '19', 50, 10, 12, 12, 4, 7, 'Resurrection Orb'],
  ['lord-illmahnokh', '20', 50, 10, 12, 12, 4, 7, 'Phylactery'],
  ['destroyer-lord-thulekh', '21', 78, 10, 12, 14, 6, 9, 'Master-Crafted Warscythe'],
  ['cryptek-ozkan', '22', 42, 8, 10, 12, 3, 7, 'Tremorstave (Melee)'],
  ['cryptek-rahkoz', '23', 35, 8, 8, 10, 2, 7, 'Chronometron'],
  ['ctan-shard', '24', 175, 7, 18, 18, 4, 0, 'Transdimensional Thunderbolt']
];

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

describe('Necron compendium profiles', () => {
  const getSkillTarget = (system, key) => SkillHelper.calculateSkillTarget(system.skills[key], system.characteristics);
  let previousPacks;

  beforeEach(() => {
    previousPacks = game.packs;
    game.packs = new Map([
      ['deathwatch.weapon-qualities', { getDocument: async id => readPackEntry(`weapon-qualities/${id}`) }]
    ]);
  });

  afterEach(() => {
    game.packs = previousPacks;
  });

  test.each(actors)('$file prepares with the printed defenses and movement', profile => {
    const source = readPackEntry(`enemies/necron/${profile.file}`);
    expectRosterEntry(source, profile.file, profile.id, profile.type);

    const system = prepareActor(source);

    expect(system.wounds).toMatchObject({ base: profile.health, max: profile.health, value: 0 });
    expect(system.wounds.max - system.wounds.value).toBe(profile.health);
    expect(system.getArmorValue('Head')).toBe(profile.armor);
    expect(system.getArmorValue('Body')).toBe(profile.armor);
    expect(system.characteristics.str.mod).toBe(profile.strength);
    expect(system.characteristics.tg.mod).toBe(profile.toughness);
    expect(system.movement.half).toBe(profile.move);
    if (profile.file === 'necron-overlord') {
      expect(system.movement).toMatchObject({ half: 4, full: 8, charge: 12, run: 24 });
      expect(getSkillTarget(system, 'command')).toBe(60);
      expect(getSkillTarget(system, 'speak_language_necrontyr')).toBe(55);
      expect(source.items.map(item => item.name)).toContain('Exotic Weapon Training (All Necron Weapons)');
    }

    const regeneration = source.items.find(item => item._sourceId === 'trt000000000031');
    expect(regeneration?.flags.deathwatch.regenerationRating).toBe(profile.regeneration);
    if (profile.regeneration) {
      expect(regeneration.name).toBe(`Regeneration (${profile.regeneration})`);
      expect(getSkillTarget(system, 'logic')).toBe(system.characteristics.int.value + 20);
    } else {
      expect(source.items.find(item => item.name === 'Flyer (6)')).toBeDefined();
      expect(system.description).toContain('6/12/18/36');
    }

    expect(getSkillTarget(system, 'tech_use')).toBe(system.characteristics.int.value + 20);
    if (profile.file === 'necron-immortal') {
      expect(getSkillTarget(system, 'intimidate')).toBe(65);
      expect(getSkillTarget(system, 'speak_language_necrontyr')).toBe(35);
    }
    if (profile.hordeTrait) expect(source.items.map(item => item.name)).toContain(profile.hordeTrait);
    expect(source.items.some(item => item.name === 'Fear (2)')).toBe(profile.file === 'necron-warrior-horde');
    expect(source.items.some(item => item.name === 'Ravenous')).toBe(profile.file === 'canoptek-scarab-swarm');

    const melee = readPackEntry(`weapons/necron/${profile.melee}`);
    expect(source.items.find(item => item.type === 'weapon' && item.name === melee.name)?.system).toEqual({
      ...melee.system, equipped: true
    });
    expect(CombatDialogHelper.buildDamageFormula({
      baseDmg: melee.system.dmg, isMelee: true, strBonus: system.characteristics.str.mod, hitIndex: 0
    })).toBe(profile.total);
  });

  test.each(expandedRoster)('%s has a usable roster profile', (file, suffix, wounds, ap, sb, tb, halfMove, regen, signature) => {
    const actor = readPackEntry(`enemies/necron/${file}`);
    expectRosterEntry(actor, file, `enmynecr000000${suffix}`, 'enemy');
    expect(actor.system.description).toMatch(/The Outer Reach.*PDF/);
    expect(actor.items.find(item => item.name === signature)?.system.equipped).toBe(true);
    const recovery = actor.items.find(item => item._sourceId === 'trt000000000031');
    expect(recovery?.flags?.deathwatch?.regenerationRating ?? 0).toBe(regen);

    const system = prepareActor(actor);
    expect(system.wounds).toMatchObject({ base: wounds, max: wounds, value: 0 });
    expect(system.getArmorValue('Body')).toBe(ap);
    expect(system.characteristics.str.mod).toBe(sb);
    expect(system.characteristics.tg.mod).toBe(tb);
    expect(system.movement).toMatchObject({ half: halfMove, full: halfMove * 2, charge: halfMove * 3, run: halfMove * 6 });
  });

  test.each(['canoptek-scarab', 'canoptek-scarab-swarm'])('%s uses quarter-square artwork', file => {
    const actor = readPackEntry(`enemies/necron/${file}`);
    expect(actor.prototypeToken).toMatchObject({
      width: 0.5,
      height: 0.5,
      texture: { scaleX: 0.5, scaleY: 0.5 }
    });
  });

  test.each(['canoptek-spyder', 'ctan-shard'])('%s stacks the shared Unnatural Characteristic traits', file => {
    const actor = readPackEntry(`enemies/necron/${file}`);
    const system = prepareActor(actor);

    for (const [trait, characteristic] of [['unnatural-strength', 'str'], ['unnatural-toughness', 'tg']]) {
      const shared = readPackEntry(`traits/${trait}`);
      const copies = actor.items.filter(item => item._sourceId === shared._id);
      expect(copies).toHaveLength(2);
      expect(copies.map(item => item.system.modifiers)).toEqual([
        shared.system.modifiers,
        shared.system.modifiers
      ]);
      expect(system.characteristics[characteristic].unnaturalMultiplier).toBe(3);
    }
  });

  test.each(additionalSharedItems)('%s has a matching embedded actor copy', (path, actorFile, itemName) => {
    const shared = readPackEntry(path);
    const actor = readPackEntry(`enemies/necron/${actorFile}`);
    const embedded = actor.items.find(item => item.name === itemName && item.type === shared.type);
    expect(embedded?._sourceId).toBe(shared._id);
    expect(embedded._id).not.toBe(shared._id);
    expect(shared.system).toEqual(expect.objectContaining({
      book: expect.any(String), page: expect.any(String), description: expect.any(String)
    }));
    if (shared.type === 'weapon' || shared.type === 'gear') {
      const { equipped: sharedEquipped, ...sharedDefinition } = shared.system;
      const { equipped: actorEquipped, ...actorDefinition } = embedded.system;
      expect(sharedEquipped).toBe(false);
      expect(typeof actorEquipped).toBe('boolean');
      expect(actorDefinition).toEqual(sharedDefinition);
    } else {
      expect(embedded.system).toEqual(shared.system);
    }
  });

  test('shared weapon and gear links preserve the actor profiles and loadout', () => {
    const destroyer = readPackEntry('enemies/necron/necron-destroyer');
    const heavyGaussCannon = readPackEntry('weapons/necron/heavy-gauss-cannon');
    expect(destroyer.items.find(item => item._sourceId === heavyGaussCannon._id)?.system)
      .toMatchObject({ equipped: false, dmg: '4d10+10', penetration: '10' });

    const rahkoz = readPackEntry('enemies/necron/cryptek-rahkoz');
    const chronometron = readPackEntry('gear/necron/chronometron');
    expect(rahkoz.items.find(item => item._sourceId === chronometron._id)?.system.equipped).toBe(true);
    expect(rahkoz.items.find(item => item.name === 'Talented (Logic)')?.system.modifiers)
      .toEqual([expect.objectContaining({ modifier: 10, valueAffected: 'logic' })]);

    const regent = readPackEntry('enemies/necron/overlord-regent-ahhotekh');
    const meleeStaff = regent.items.find(item => item.name === 'Staff of Light (Melee)');
    expect(meleeStaff).not.toHaveProperty('_sourceId');
    expect(meleeStaff.system).toMatchObject({ dmgType: 'Energy', penetration: '4', equipped: true });
  });

  test('roster alternates and generated encounter preserve their source distinctions', () => {
    const lychguard = readPackEntry('enemies/necron/necron-lychguard');
    expect(lychguard.items.find(item => item.name === 'Warscythe').system.attachedQualities)
      .toContainEqual({ id: 'felling', value: '1' });
    expect(lychguard.items.find(item => item.name === 'Dispersion Shield').system.equipped).toBe(false);
    const destroyer = readPackEntry('enemies/necron/necron-destroyer');
    expect(destroyer.items.find(item => item.name === 'Heavy Gauss Cannon').system)
      .toMatchObject({ equipped: false, rof: 'S/2/-', penetration: '10' });
    const shard = readPackEntry('enemies/necron/ctan-shard');
    expect(shard.items.some(item => item.name === 'Necron')).toBe(false);
    expect(shard.system.description).toMatch(/generated example/i);
    const ozkan = prepareActor(readPackEntry('enemies/necron/cryptek-ozkan'));
    expect(getSkillTarget(ozkan, 'logic')).toBe(95);
    expect(getSkillTarget(ozkan, 'tech_use')).toBe(95);
  });

  test.each(weapons)('%s has the expected weapon profile', async (file, range, rof, dmg, dmgType, penetration, qualities, rangedClass = 'Basic') => {
    const weapon = readPackEntry(`weapons/necron/${file}`);
    expect(weapon.system).toMatchObject({ range, rof, dmg, dmgType, penetration });
    expect(weapon.system.attachedQualities.map(quality => quality.id)).toEqual(qualities);
    if (range) expect(weapon.system).toMatchObject({ class: rangedClass, clip: '-', reload: '-' });
    else expect(weapon.system.class).toBe('Melee');

    for (const quality of qualities) {
      expect(await WeaponQualityHelper.hasQuality(weapon, quality)).toBe(true);
    }
  });

  test('the Overlord carries all alternate loadouts and equips only the two Staff of Light modes', () => {
    const overlord = readPackEntry('enemies/necron/necron-overlord');
    const equipment = overlord.items.filter(item => ['weapon', 'gear'].includes(item.type));
    expect(equipment).toHaveLength(overlordLoadout.length);
    for (const [path, equipped] of overlordLoadout) {
      const profile = readPackEntry(path);
      expect(equipment.find(item => item.name === profile.name && item.type === profile.type)?.system).toEqual({
        ...profile.system, equipped
      });
    }
  });

  test('the Overlord variants carry the Felling ratings and manual rules', () => {
    const warscythe = readPackEntry('weapons/necron/warscythe');
    const voidblade = readPackEntry('weapons/necron/voidblade');
    const gauntlet = readPackEntry('weapons/necron/gauntlet-of-fire-melee');
    expect(warscythe.system.attachedQualities).toContainEqual({ id: 'felling', value: '2' });
    expect(voidblade.system.attachedQualities).toContainEqual({ id: 'felling', value: '1' });
    expect(gauntlet.system.description).toMatch(/Felling \(1\).*one step/i);
    expect(readPackEntry('gear/necron/phase-shifter').system.description).toMatch(/45.*never overload.*three or more degrees.*parry.*armour/i);
    expect(readPackEntry('gear/necron/phylactery').system.description).toMatch(/ready action.*1d10\+5.*unnatural toughness.*regeneration/i);
    expect(readPackEntry('gear/necron/resurrection-orb').system.description).toMatch(/50 m.*including the bearer.*reroll.*failed toughness/i);
  });

  test('the Immortal can read Necrontyr and switch from its blaster to the Tesla carbine', () => {
    const immortal = readPackEntry('enemies/necron/necron-immortal');
    expect(immortal.system.skills.speak_language_necrontyr).toEqual({ trained: true });
    expect(DWConfig.Skills.speak_language_necrontyr).toBe('Speak Language - Necrontyr');
    expect(immortal.items.find(item => item.name === 'Gauss Blaster').system.equipped).toBe(true);
    expect(immortal.items.find(item => item.name === 'Tesla Carbine').system.equipped).toBe(false);
    expect(immortal.items.map(item => item.name)).toContain('Eternal Veteran');
  });

  test.each([
    ['necron-warrior', 'gauss-flayer', 1],
    ['necron-immortal', 'gauss-blaster', 1],
    ['necron-immortal', 'tesla-carbine', 0],
    ['necron-overlord', 'staff-of-light-ranged', 1]
  ])('%s can attack with %s without an ammunition item', async (file, weaponFile, rof) => {
    const source = readPackEntry(`enemies/necron/${file}`);
    const profile = readPackEntry(`weapons/necron/${weaponFile}`);
    const weapon = source.items.find(item => item.type === 'weapon' && item.name === profile.name);
    expect(weapon.system).toEqual({ ...profile.system, equipped: weaponFile !== 'tesla-carbine' });
    weapon.system.equipped = true;
    const actor = {
      type: source.type,
      system: { characteristics: { bs: { value: source.system.characteristics.bs.base } } },
      items: new Map(source.items.map(item => [item._id, item]))
    };
    const originalRoll = globalThis.Roll;
    const chat = jest.spyOn(CombatHelper, 'createAttackChatMessage').mockResolvedValue();
    const tokens = jest.spyOn(CombatHelper, 'getAttackTokens').mockReturnValue({});
    globalThis.Roll = jest.fn(() => ({ evaluate: async () => ({ total: 20 }) }));
    try {
      await RangedCombatHelper.attackDialog(actor, weapon, { skipDialog: true, rof });
      expect(chat).toHaveBeenCalledTimes(1);
      expect(chat.mock.calls[0][5].attackResult.hits).toBeGreaterThan(0);
    } finally {
      globalThis.Roll = originalRoll;
      tokens.mockRestore();
      chat.mockRestore();
    }
  });
});
