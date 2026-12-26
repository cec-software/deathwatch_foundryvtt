import { existsSync, readdirSync, readFileSync } from 'node:fs';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';
import DeathwatchWeapon from '../../src/module/data/item/weapon.mjs';
import { ModifierCollector } from '../../src/module/helpers/character/modifier-collector.mjs';
import { SkillHelper } from '../../src/module/helpers/character/skill-helper.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { HordeBreakingHelper } from '../../src/module/helpers/combat/horde-breaking.mjs';
import { ItemListPreparer } from '../../src/module/sheets/shared/data-preparers/item-list-preparer.mjs';
import { CHARACTERISTICS } from '../../src/module/helpers/constants/characteristic-constants.mjs';
import { HIT_LOCATIONS } from '../../src/module/helpers/constants/combat-constants.mjs';

const { WS, BS, STR, TG, AG, INT, PER, WIL, FS } = CHARACTERISTICS;
const PROFILE_CHARACTERISTICS = [WS, BS, STR, TG, AG, INT, PER, WIL, FS];

const PUBLISHED_PROFILES = [
  { slug: 'dagon-overlord', tier: 'Master', pages: '33–34', characteristics: [81, 35, 65, 63, 45, 45, 49, 70, 0],
    wounds: 180, armour: 10, movement: [7, 14, 21, 42],
    weapon: ['Scything Talons', '1d10', 22, 'Rending', 3] },
  { slug: 'harpy', tier: 'Master', pages: '174–176', characteristics: [32, 55, 50, 50, 42, 15, 42, 30, 0],
    wounds: 95, armour: 6, movement: [4, 8, 12, 24],
    weapon: ['Twin-Linked Stranglethorn Cannons', '2d10', 10, 'Impact', 3] },
  { slug: 'hive-guard', tier: 'Elite', pages: '179–180', characteristics: [40, 52, 62, 64, 25, 25, 45, 45, 0],
    wounds: 46, armour: 6, movement: [6, 12, 18, 36],
    weapon: ['Impaler Cannon', '2d10', 5, 'Rending', 8] },
  { slug: 'biovore', tier: 'Elite', pages: '184–186', characteristics: [35, 40, 40, 45, 15, 10, 40, 35, 0],
    wounds: 40, armour: 6, movement: [3, 6, 9, 18],
    weapon: ['Spore Mine Launcher', '2d10', 6, 'Explosive', 8] },
  { slug: 'pyrovore', tier: 'Elite', pages: '186–187', characteristics: [40, 30, 45, 45, 15, 10, 35, 35, 0],
    wounds: 45, armour: 6, movement: [3, 6, 9, 18],
    weapon: ['Flamespurt', '2d10', 5, 'Energy', 8] },
  { slug: 'mawloc', tier: 'Master', pages: '187–189', characteristics: [38, 0, 60, 60, 40, 15, 25, 45, 0],
    wounds: 160, armour: 10, movement: [4, 8, 16, 32],
    weapon: ['Claws and Teeth', '1d10', 23, 'Rending', 5] },
  { slug: 'tervigon', tier: 'Master', pages: '190–191', characteristics: [38, 38, 60, 65, 15, 40, 35, 65, 0],
    wounds: 180, armour: 10, movement: [4, 8, 12, 24],
    weapon: ['Stinger Salvo', '2d10', 3, 'Rending', 6] },
  { slug: 'mycetic-spore', tier: 'Elite', pages: '192–193', characteristics: [22, 24, 60, 60, 10, 10, 40, 30, 0],
    wounds: 52, armour: 6, movement: ['N/A', 'N/A', 'N/A', 'N/A'],
    weapon: ['Ripper Tentacles', '1d10', 6, 'Rending', 0] },
  { slug: 'malanthrope', tier: 'Master', pages: '194–195', characteristics: [62, 36, 62, 64, 35, 38, 42, 54, 0],
    wounds: 124, armour: 10, movement: [4, 8, 12, 24],
    weapon: ['Toxic Tendrils', '1d10', 16, 'Rending', 3] }
];

function readPackEntry(path) {
  const url = new URL(`../../src/packs-source/${path}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

function readActor(slug) {
  return readPackEntry(`enemies/tyranid/${slug}`);
}

function getWeapon(actor, name) {
  return actor.items.find(item => item.type === 'weapon' && item.name === name);
}

function prepareCharacteristics(actor) {
  const { characteristics } = actor.system;
  const modifiers = ModifierCollector.collectAllModifiers(actor, actor.items);
  ModifierCollector.applyCharacteristicModifiers(characteristics, modifiers);
  return characteristics;
}

function prepareEnemy(actor) {
  const Model = actor.type === 'horde' ? DeathwatchHorde : DeathwatchEnemy;
  const system = Object.assign(new Model(), actor.system);
  actor.system = system;
  system.parent = actor;
  for (const item of actor.items.filter(item => item.type === 'weapon')) {
    item.system = Object.assign(new DeathwatchWeapon(), item.system);
    item.actor = actor;
    item.system.parent = item;
  }
  system.prepareDerivedData();
  return system;
}

function standardDamage(actor, name, dice) {
  const weapon = getWeapon(actor, name).system;
  const isMelee = weapon.class === 'Melee';
  const formula = CombatDialogHelper.buildDamageFormula({
    baseDmg: weapon.effectiveDamage || weapon.dmg,
    degreesOfSuccess: 0,
    isMelee,
    strBonus: actor.system.characteristics.str.mod,
    hitIndex: 0,
    weaponDamageBonus: CombatHelper.getWeaponDamageBonus(actor, isMelee)
  }).replace(/\s+/g, '').replace(/\+-(?=\d)/g, '-');
  expect(formula).toMatch(new RegExp(`^${dice}(?:[+-]\\d+)*$`));
  const offsets = formula.slice(dice.length).match(/[+-]\d+/g) ?? [];
  return offsets.map(Number).reduce((sum, value) => sum + value, 0);
}

describe('Jericho Reach large organisms and living structures', () => {
  test.each([
    ['harridan', 'Harridan', '177–178'],
    ['tyrannofex', 'Tyrannofex', '181–183'],
    ['brood-nest', 'Brood Nest', '196–197'],
    ['hierophant', 'Hierophant', '198–201'],
    ['hierodule', 'Hierodule', '202'],
    ['what-lies-beneath', 'What Lies Beneath', '204–206']
  ])('%s has a sourced enemy profile and portrait', (slug, name, pages) => {
    const actor = readActor(slug);
    expect(actor.type).toBe('enemy');
    expect(actor.name).toContain(name);
    expect(actor.system.description).toContain('The Jericho Reach');
    expect(actor.system.description).toContain(pages);
    expect(actor.img).toBe(`systems/deathwatch/icons/enemies/tyranid/${slug}.webp`);
    expect(actor.prototypeToken.texture.src).toBe(actor.img);
    expect(existsSync(new URL(`../../src/icons/enemies/tyranid/${slug}.webp`, import.meta.url))).toBe(true);
  });

  test.each(['harridan', 'tyrannofex', 'hierophant', 'hierodule'])('%s occupies four squares per side and applies its size modifiers', slug => {
    const actor = readActor(slug);
    expect(actor.prototypeToken).toMatchObject({ width: 4, height: 4 });
    const size = actor.items.find(item => item.name.startsWith('Size ('));
    expect(size.system.modifiers).toEqual(expect.arrayContaining([
      expect.objectContaining({ effectType: 'movement', modifier: 4, enabled: true }),
      expect.objectContaining({ valueAffected: 'concealment', modifier: -40, enabled: true })
    ]));
  });

  test('Brood Nest embeds its spawning rules', () => {
    const nest = readActor('brood-nest');
    const spawn = nest.items.find(item => item.name === 'Spawn Ripper');
    expect(spawn.system.page).toBe('219');
    expect(spawn.system.description).toMatch(/one Ripper each turn.*attacks.*immediately/i);
    expect(prepareEnemy(nest).movement).toMatchObject({ half: 'N/A', full: 'N/A', charge: 'N/A', run: 'N/A' });
  });

  test.each([
    ['harridan', 175, 6, [1, 1, 2, 4], 'Scything Talons', 20],
    ['tyrannofex', 128, 10, [6, 12, 18, 24], 'Teeth and Claws', 27],
    ['hierophant', 220, 12, [8, 16, 24, 48], 'Lash Whips', 39],
    ['hierodule', 180, 12, [7, 14, 21, 42], 'Scything Talons', 26],
    ['what-lies-beneath', 160, 10, [4, 8, 16, 32], 'Scything Talons', 20]
  ])('%s prepares its Wounds, armour, movement and melee damage', (slug, wounds, armour, movement, name, offset) => {
    const actor = readActor(slug);
    const system = prepareEnemy(actor);
    expect(system.wounds.max).toBe(wounds);
    for (const location of HIT_LOCATIONS) expect(system.getArmorValue(location)).toBe(armour);
    const [half, full, charge, run] = movement;
    expect(system.movement).toMatchObject({ half, full, charge, run });
    expect(standardDamage(actor, name, '1d10')).toBe(offset);
  });

  test('Harridan flies at 20 and the Hierophant carries two paired guns', () => {
    expect(readActor('harridan').items.map(item => item.name)).toContain('Flyer (20)');
    const guns = readActor('hierophant').items.filter(item => item.name === 'Twin-Linked Biocannon');
    expect(guns).toHaveLength(2);
    for (const gun of guns) expect(gun.system.attachedQualities).toContainEqual({ id: 'twin-linked' });
  });

  test('What Lies Beneath has its own wound pool and psychic rating', () => {
    const system = prepareEnemy(readActor('what-lies-beneath'));
    expect(system.wounds.max).toBe(160);
    expect(system.psyRating.value).toBe(5);
  });

  test('Hierophant retains its printed Strength and Toughness', () => {
    const system = prepareEnemy(readActor('hierophant'));
    expect(system.characteristics[STR].value).toBe(90);
    expect(system.characteristics[TG].value).toBe(84);
  });
});

describe('Dagon Overlord and Jericho Reach profiles', () => {
  test.each(PUBLISHED_PROFILES)('$slug prepares its published profile', ({
    slug, tier, pages, characteristics, wounds, armour, movement, weapon
  }) => {
    const actor = readActor(slug);
    const system = prepareEnemy(actor);
    const book = slug === 'dagon-overlord' ? 'Mark of the Xenos' : 'The Jericho Reach';
    expect(actor.type).toBe('enemy');
    expect(actor.img).toBe(`systems/deathwatch/icons/enemies/tyranid/${slug}.webp`);
    expect(actor.prototypeToken.texture.src).toBe(actor.img);
    expect(existsSync(new URL(`../../src/icons/enemies/tyranid/${slug}.webp`, import.meta.url))).toBe(true);
    expect(system.description).toContain(book);
    expect(system.description).toContain(pages);
    expect(system.description).toMatch(new RegExp(tier, 'i'));
    expect(PROFILE_CHARACTERISTICS.map(key => system.characteristics[key].value)).toEqual(characteristics);
    expect(system.wounds).toMatchObject({ max: wounds, value: 0 });
    for (const location of HIT_LOCATIONS) {
      expect(system.getArmorValue(location)).toBe(armour);
    }
    const [half, full, charge, run] = movement;
    expect(system.movement).toMatchObject({ half, full, charge, run });

    const [name, dice, offset, dmgType, penetration] = weapon;
    const preparedWeapon = getWeapon(actor, name)?.system;
    expect(preparedWeapon?.dmgType).toBe(dmgType);
    expect(Number(preparedWeapon?.effectivePenetration ?? preparedWeapon?.penetration)).toBe(penetration);
    expect(standardDamage(actor, name, dice)).toBe(offset);
  });

  test('actors and embedded items have unique IDs and valid source links', () => {
    const actors = [
      ...PUBLISHED_PROFILES.map(({ slug }) => readActor(slug)),
      ...['harridan', 'tyrannofex', 'brood-nest', 'hierophant', 'hierodule', 'what-lies-beneath'].map(readActor)
    ];
    const actorIds = actors.map(actor => actor._id);
    expect(new Set(actorIds).size).toBe(actors.length);

    const sourceUrl = new URL('../../src/packs-source/', import.meta.url);
    const sources = new Map();
    for (const pack of ['traits', 'talents', 'psychic-powers', 'weapons', 'gear']) {
      for (const filename of readdirSync(new URL(`${pack}/`, sourceUrl), { recursive: true })) {
        if (!filename.endsWith('.json')) continue;
        const source = readPackEntry(`${pack}/${filename.replaceAll('\\', '/').slice(0, -5)}`);
        sources.set(source._id, source.type);
      }
    }

    for (const actor of actors) {
      expect(actor._id).toMatch(/^[a-z0-9]{16}$/i);
      expect(new Set(actor.items.map(item => item._id)).size).toBe(actor.items.length);
      for (const item of actor.items) {
        expect(item._id).toMatch(/^[a-z0-9]{16}$/i);
        if (item.type !== 'trait') expect(item._sourceId).toBeTruthy();
        if (item._sourceId) {
          expect({ sourceId: item._sourceId, type: sources.get(item._sourceId) })
            .toEqual({ sourceId: item._sourceId, type: item.type });
        }
      }
    }
  });

  test('Dagon Overlord has the standard Tyranid powers and its own Death Shock rule', () => {
    const actor = readActor('dagon-overlord');
    const powers = actor.items.filter(item => item.type === 'psychic-power');
    expect(powers.map(item => item.name).sort()).toEqual([
      'Catalyst', 'Dominion', 'Leech Essence', 'Onslaught', 'Paroxysm', 'Psychic Scream', 'The Horror'
    ]);
    expect(powers.every(item => item._sourceId)).toBe(true);
    // The standard Focus Power damage card would hit a single target in the Body.
    const scream = powers.find(item => item.name === 'Psychic Scream');
    expect(scream.system.damageFormula).toBeFalsy();
    expect(scream.system.description).toMatch(/20 metres.*Head.*1d10\+8.*Shocking/i);
    const deathShock = actor.items.find(item => item.type === 'trait' && item.name === 'Death Shock');
    expect(deathShock?.system.description).toMatch(/Willpower/i);
    expect(deathShock.system.description).toMatch(/stun/i);
  });

  test('Biovore has three launcher profiles with only the default equipped', () => {
    const actor = readActor('biovore');
    const profiles = actor.items.filter(item => item.type === 'weapon' && item.name.includes('Spore Mine Launcher'));
    expect(profiles).toHaveLength(3);
    expect(profiles.filter(item => item.system.equipped).map(item => item.name)).toEqual(['Spore Mine Launcher']);
    expect(profiles.map(item => Number(item.system.penetration)).sort((a, b) => a - b)).toEqual([8, 10, 12]);
  });

  test.each([
    ['harpy', ['Twin-Linked Heavy Venom Cannons', 'Cluster Spines']],
    ['tervigon', ['Scything Talons', 'Crushing Claws']]
  ])('%s keeps alternate weapons unequipped on import', (slug, options) => {
    const actor = readActor(slug);
    const unequipped = actor.items.filter(item => item.type === 'weapon' && !item.system.equipped);
    expect(unequipped.map(item => item.name).sort()).toEqual([...options].sort());
  });

  test('Warp Field is shared by the Malanthrope and Zoanthrope', () => {
    const field = readPackEntry('traits/warp-field');
    for (const slug of ['malanthrope', 'zoanthrope', 'hierophant']) {
      const trait = readActor(slug).items.find(item => item.name === 'Warp Field');
      expect(trait?._sourceId).toBe(field._id);
      expect(trait.system.description).toBe(field.system.description);
    }
  });

  test.each([
    ['mawloc', 'Subterranean Ambush', /burrow/i],
    ['tervigon', 'Spawn Termagants', /2d10/i],
    ['tervigon', 'Brood Progenitor', /2d10/i],
    ['mycetic-spore', 'Plummeting Spore', /100\s*AUs?/i],
    ['mycetic-spore', 'Brutal Impact', /4d10\s*\+\s*6/i],
    ['mycetic-spore', 'Limited Sentience', /non[^a-z]*Tyranid/i]
  ])('%s exposes %s as a rule on its sheet', (slug, name, rule) => {
    const actor = readActor(slug);
    const context = { items: actor.items };
    ItemListPreparer.prepare(context, actor);
    const item = context.traits.find(trait => trait.name === name);
    expect(item?.system.description).toMatch(rule);
  });
});

describe('Tyranid compendium profiles', () => {
  test.each([
    ['lictor', 6, 12, 18, 36],
    ['purestrain-genestealer', 8, 16, 24, 48],
    ['broodlord', 10, 20, 30, 60],
    ['trygon', 4, 8, 16, 32],
    ['trygon-prime', 4, 8, 16, 32],
    ['tyrant-guard', 6, 12, 18, 36],
    ['zoanthrope', 3, 6, 9, 24]
  ])('%s prepares ground movement %i/%i/%i/%i', (slug, half, full, charge, run) => {
    expect(prepareEnemy(readActor(slug)).movement).toMatchObject({ half, full, charge, run });
  });

  test('Trygon ground movement still responds to a flat penalty and a run restriction', () => {
    const actor = readActor('trygon');
    actor.system.modifiers.push({ name: 'Encumbered', modifier: -1, effectType: 'movement' });
    const system = prepareEnemy(actor);
    expect(system.movement).toMatchObject({ half: 3, full: 6, charge: 13, run: 26 });

    system.modifiers.push({ name: 'Restricted', modifier: 'run', effectType: 'movement-restriction' });
    system.prepareDerivedData();
    expect(system.movement).toMatchObject({ half: 3, full: 6, charge: 13, run: 'N/A' });
  });

  test.each([
    ['hive-tyrant', 53, 15],
    ['tyranid-warrior', 50, 10],
    ['tyranid-shrike', 50, 10],
    ['tyranid-warrior-prime', 50, 10],
    ['lictor', 40, 8],
    ['purestrain-genestealer', 40, 8],
    ['ravener', 40, 8],
    ['broodlord', 40, 12],
    ['trygon', 60, 12],
    ['trygon-prime', 60, 12],
    ['venomthrope', 55, 10],
    ['carnifex', 65, 12],
    ['carnifex-bile-beast', 65, 12],
    ['carnifex-thornback', 65, 12],
    ['carnifex-venomspitter', 65, 12]
  ])('%s prepares Toughness %i and Toughness Bonus %i', (slug, toughness, bonus) => {
    const { tg } = prepareCharacteristics(readActor(slug));
    expect([tg.value, tg.mod]).toEqual([toughness, bonus]);
  });

  test.each(['tyranid-warrior', 'tyranid-shrike'])('%s prepares Intelligence 20', slug => {
    expect(prepareCharacteristics(readActor(slug)).int.value).toBe(20);
  });

  test.each([
    ['venomthrope', 'Spore Cloud', /10 m.*Toxic Miasma.*−30.*shooting/i],
    ['venomthrope', 'Toxic Miasma', /Lash Whips.*−30.*Toughness Test.*2d10.*ignores Armour and Toughness Bonus/i],
    ['zoanthrope', 'Warp Field', /1d100.*65.*01–05.*Full Action.*start of its following turn/i]
  ])('%s lists %s as a rule item on the actor sheet', (slug, name, rules) => {
    const actor = readActor(slug);
    const context = { items: actor.items };
    ItemListPreparer.prepare(context, actor);

    const trait = context.traits.find(item => item.name === name);
    expect(trait).toMatchObject({
      _id: expect.stringMatching(/^[a-z0-9]{16}$/i),
      type: 'trait',
      system: { description: expect.stringMatching(rules) }
    });
    expect(actor.items.filter(item => item._id === trait._id)).toHaveLength(1);
  });

  test('Zoanthrope has Warp Blast and Warp Lance and omits the Broodlord’s Hypnotic Gaze', () => {
    const powers = readActor('zoanthrope').items.filter(item => item.type === 'psychic-power');
    expect(powers).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Warp Blast', _sourceId: 'psy00000000067' }),
      expect.objectContaining({ name: 'Warp Lance', _sourceId: 'psy00000000068' })
    ]));
    expect(powers).not.toContainEqual(expect.objectContaining({ _sourceId: 'psy00000000059' }));
  });

  test.each(['trygon', 'trygon-prime'])('%s has Tyranid and Unnatural Toughness ×2', slug => {
    const actor = readActor(slug);
    expect(actor.items).toContainEqual(expect.objectContaining({
      type: 'trait', name: 'Tyranid', _sourceId: 'trt000000000043'
    }));
    expect(prepareCharacteristics(actor).tg.unnaturalMultiplier).toBe(2);
  });

  test('Hive Tyrant has Touched by the Fates (2) and can trigger Righteous Fury', () => {
    const actor = readActor('hive-tyrant');
    const traits = actor.items.filter(item => item.type === 'trait');
    const fate = traits.find(item => item._sourceId === 'trt000000000041');
    expect(fate).toMatchObject({
      system: expect.objectContaining({ key: 'touched-by-the-fates' })
    });
    const context = { items: actor.items };
    ItemListPreparer.prepare(context, actor);
    const sheetTrait = context.traits.find(item => item._id === fate._id);
    expect(sheetTrait.name).toBe('Touched by the Fates (2)');
    const system = new DeathwatchEnemy();
    system.parent = actor;
    expect(system.canRighteousFury()).toBe(true);
  });

  test.each([
    ['hive-tyrant', 'eityranid1100003'],
    ['lictor', 'eityranid1300007']
  ])('%s gets +2 melee damage once from shared Crushing Blow', (slug, embeddedId) => {
    const actor = readActor(slug);
    const talents = actor.items.filter(item => item.type === 'talent' && item.name === 'Crushing Blow');
    expect(talents).toEqual([expect.objectContaining({
      _id: embeddedId,
      _sourceId: 'tal00000000044',
      system: expect.objectContaining({ compendiumId: 'tal00000000044' })
    })]);
    expect(CombatHelper.getWeaponDamageBonus(actor, true)).toBe(2);
    expect(CombatHelper.getWeaponDamageBonus(actor, false)).toBe(0);
  });

  test.each([
    ['hive-tyrant', 'Scything Talons', 22],
    ['lictor', 'Scything Talons', 14],
    ['lictor', 'Rending Claws', 12]
  ])('%s %s resolves to 1d10+%i on a standard hit', (slug, name, expectedBonus) => {
    const actor = readActor(slug);
    prepareEnemy(actor);
    expect(standardDamage(actor, name, '1d10')).toBe(expectedBonus);
  });

  test.each([
    ['hormagaunt', 'Scything Talons', '1d10', 5, 'Rending'],
    ['hormagaunt-horde', 'Scything Talons', '1d10', 5, 'Rending'],
    ...['termagant', 'termagant-horde', 'gargoyle', 'gargoyle-horde'].flatMap(slug => [
      [slug, 'Fleshborer', '1d10', 5, 'Rending'],
      [slug, 'Teeth and Claws', '1d10', 3, 'Rending']
    ]),
    ...['ripper-swarm', 'ripper-swarm-horde', 'spinespitter', 'spinespitter-horde'].map(slug =>
      [slug, 'Mandibles', '1d5', 3, 'Rending']
    ),
    ['carnifex-bile-beast', 'Rending Claws', '1d10', 18, 'Rending'],
    ['ravener', 'Scything Talons', '1d10', 14, 'Rending'],
    ['ravener', 'Rending Claws', '1d10', 12, 'Rending'],
    ['ravener', 'Spine Fists', '1d10', 12, 'Rending'],
    ['tyranid-shrike', 'Devourer', '1d10', 6, 'Rending'],
    ['ravener', 'Devourer', '1d10', 6, 'Rending'],
    ...['tyranid-warrior', 'tyranid-shrike', 'ravener'].map(slug =>
      [slug, 'Deathspitter', '1d10', 6, 'Energy']
    )
  ])('%s %s has published base damage %s+%i %s', (slug, name, dice, offset, type) => {
    const actor = readActor(slug);
    prepareEnemy(actor);
    expect(standardDamage(actor, name, dice)).toBe(offset);
    expect(getWeapon(actor, name).system.dmgType).toBe(type);
  });

  test('Ravener has the published weapon options, senses and Swim training', () => {
    const actor = readActor('ravener');
    const system = prepareEnemy(actor);
    expect(actor.items.filter(item => item.type === 'weapon' && item.system.equipped).map(item => item.name))
      .toEqual(['Scything Talons']);
    expect(getWeapon(actor, 'Rending Claws').system.attachedQualities).toContainEqual({ id: 'razor-sharp' });
    const fists = getWeapon(actor, 'Spine Fists').system;
    expect(fists).toMatchObject({ range: '20', rof: 'S/2/4', penetration: '2' });
    expect(fists.attachedQualities.map(quality => quality.id)).not.toContain('twin-linked');
    expect(SkillHelper.calculateSkillTarget(system.skills.swim, system.characteristics)).toBe(system.characteristics.str.value + 10);
    expect(actor.items.filter(item => item.name.startsWith('Heightened Senses')).map(item => item.name).sort()).toEqual([
      'Heightened Senses (Sight)', 'Heightened Senses (Smell)', 'Heightened Senses (Sound)'
    ]);
    expect(getWeapon(readActor('tyranid-shrike'), 'Devourer').system.rof.split('/').at(-1)).toBe('6');
  });

  test('Tyranid Warrior Prime carries two optional Boneswords with separate embedded IDs', () => {
    const boneswords = readActor('tyranid-warrior-prime').items.filter(item => item.name === 'Bonesword');
    const shared = readPackEntry('weapons/tyranid/melee/bonesword');
    expect(boneswords).toHaveLength(2);
    expect(new Set(boneswords.map(item => item._id)).size).toBe(2);
    for (const item of boneswords) {
      expect(item).toMatchObject({ _sourceId: shared._id, system: { equipped: false } });
    }
  });

  test.each(['termagant', 'termagant-horde'])('%s has two optional Fleshborer replacements', slug => {
    const actor = readActor(slug);
    expect(getWeapon(actor, 'Fleshborer').system.equipped).toBe(true);
    for (const name of ['Spike Rifle', 'Strangleweb']) {
      expect(getWeapon(actor, name)?.system.equipped).toBe(false);
    }
  });

  test.each(['ripper-swarm-horde', 'spinespitter-horde'])('%s has the published Horde traits and Tearing attacks', slug => {
    const actor = readActor(slug);
    expect(actor.items.map(item => item.name)).toEqual(expect.arrayContaining([
      'Rampage (Horde)', 'Relentless (Horde)', 'Overwhelming (Horde)', 'Swift Attack'
    ]));
    for (const path of ['traits/rampage-horde', 'traits/relentless-horde']) {
      const shared = readPackEntry(path);
      expect(actor.items.find(item => item.name === shared.name)?._sourceId).toBe(shared._id);
    }
    for (const item of actor.items.filter(item => item.type === 'weapon')) {
      expect(item.system.attachedQualities).toContainEqual({ id: 'tearing' });
    }
    const system = prepareEnemy(actor);
    expect(system.movement).toMatchObject({ charge: 'N/A', run: 'N/A' });
    system.wounds.value = 25;
    expect(HordeBreakingHelper.checkBreaking(actor).shouldCheck).toBe(false);
  });

  test.each(['termagant-horde', 'gargoyle-horde'])('%s lacks Overwhelming', slug => {
    expect(readActor(slug).items.map(item => item.name)).not.toContain('Overwhelming (Horde)');
  });

  test.each(['hormagaunt-horde', 'termagant-horde', 'gargoyle-horde', 'ripper-swarm-horde', 'spinespitter-horde'])(
    '%s defaults to Magnitude 30', slug => {
      expect(readActor(slug).system.wounds).toMatchObject({ base: 30, max: 30, value: 0 });
    }
  );

  test('Carnifex and Venomspitter use their specific blast profiles', () => {
    const plasma = getWeapon(readActor('carnifex'), 'Bio-Plasma').system;
    expect(plasma).toMatchObject({ dmg: '3d10+10', dmgType: 'Energy', range: '30', penetration: '9' });
    expect(plasma.attachedQualities).toEqual(expect.arrayContaining([
      { id: 'blast', value: '5' }, { id: 'living-ammunition' }
    ]));
    const cannons = readActor('carnifex-venomspitter').items.filter(item => item.name === 'Heavy Venom Cannon');
    expect(cannons).toHaveLength(2);
    expect(new Set(cannons.map(item => item._id)).size).toBe(2);
    for (const item of cannons) {
      expect(item.system.attachedQualities).toContainEqual({ id: 'blast', value: '6' });
    }
  });
});

describe('Tyranid adventure adversaries', () => {
  const profiles = [
    ['vectori-strain-genestealer', 'Ark of Lost Souls', 16, 4, 10],
    ['vectori-strain-broodlord', 'Ark of Lost Souls', 50, 6, 12],
    ['beast-of-thule', 'Ark of Lost Souls', 120, 8, 12],
    ['mahir-leaper', 'Rising Tempest', 9, 5, 10],
    ['auran-broodlord', 'The Emperor Protects', 80, 8, 16],
    ['auran-genestealer', 'The Emperor Protects', 20, 6, 12]
  ];

  test.each(profiles)('%s prepares its adventure profile', (slug, book, wounds, ap, half) => {
    const actor = readActor(slug);
    expect(actor.system.description).toContain(book);
    expect(actor.system.wounds.base).toBe(wounds);
    const system = prepareEnemy(actor);
    expect(system.getArmorValue('body')).toBe(ap);
    expect(system.movement).toMatchObject({ half, full: half * 2, charge: half * 3, run: half * 6 });
  });

  test('the Infected Auran Warrior uses the infected characteristics and Strength Bonus', () => {
    const warrior = readActor('infected-auran-warrior');
    const system = prepareEnemy(warrior);
    expect(PROFILE_CHARACTERISTICS.map(key => system.characteristics[key].value))
      .toEqual([48, 41, 58, 48, 42, 35, 40, 32, 35]);
    expect(standardDamage(warrior, 'Fang-Tipped Spear', '1d10')).toBe(6);
  });

  test('the seven encounter actors have distinct identities', () => {
    const actors = [...profiles.map(([slug]) => readActor(slug)), readActor('infected-auran-warrior')];
    expect(new Set(actors.map(actor => actor._id)).size).toBe(7);
    expect(actors.at(-1).system.classification).toBe('human');
    expect(actors.at(-1).system.description).toContain('The Emperor Protects');
    for (const actor of actors) {
      expect(new Set(actor.items.map(item => item._id)).size).toBe(actor.items.length);
    }
  });

  test('adventure abilities stay specific to their profiles', () => {
    const leaper = readActor('mahir-leaper');
    expect(leaper.system.skills.concealment.trained).toBe(true);
    expect(leaper.items.map(item => item.name)).toContain('Talented (Acrobatics)');
    const lord = readActor('auran-broodlord');
    expect(prepareEnemy(lord).psyRating.value).toBe(6);
    expect(lord.items.filter(item => item.type === 'psychic-power').map(item => item.name))
      .toEqual(['Aura of Despair', 'Hypnotic Gaze', 'Brood Telepathy']);
    for (const slug of ['vectori-strain-genestealer', 'vectori-strain-broodlord']) {
      const strain = readActor(slug);
      expect(strain.items.map(item => item.name)).toContain('Improved Natural Weapons (Rending Claws)');
      expect(strain.items.some(item => item.type === 'psychic-power')).toBe(false);
    }
    expect(readActor('vectori-strain-genestealer').system.description).toContain('Brood Telepathy');
    expect(readActor('vectori-strain-broodlord').system.description).toContain('Alpha Genestealer');
  });
});

test.each([
  ['vectori-strain-genestealer', 'Rending Claws', 12],
  ['vectori-strain-broodlord', 'Rending Claws', 16],
  ['mahir-leaper', 'Scything Talons', 5],
  ['beast-of-thule', 'Scything Talons', 16],
  ['beast-of-thule', 'Rending Claws', 14],
  ['auran-broodlord', 'Claws', 16],
  ['auran-genestealer', 'Claws', 14],
  ['auran-broodlord', "Genestealer's Kiss", 7],
  ['auran-genestealer', "Genestealer's Kiss", 5]
])('%s resolves printed damage for %s', (slug, weapon, bonus) => {
  const actor = readActor(slug);
  prepareEnemy(actor);
  expect(standardDamage(actor, weapon, '1d10')).toBe(bonus);
});
