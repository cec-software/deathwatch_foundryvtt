import { readFileSync } from 'node:fs';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';
import DeathwatchWeapon from '../../src/module/data/item/weapon.mjs';
import { ModifierCollector } from '../../src/module/helpers/character/modifier-collector.mjs';
import { SkillHelper } from '../../src/module/helpers/character/skill-helper.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { HordeBreakingHelper } from '../../src/module/helpers/combat/horde-breaking.mjs';
import { ItemListPreparer } from '../../src/module/sheets/shared/data-preparers/item-list-preparer.mjs';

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
