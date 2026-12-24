import { readFileSync } from 'node:fs';
import DeathwatchEnemy from '../../src/module/data/actor/enemy.mjs';
import DeathwatchWeapon from '../../src/module/data/item/weapon.mjs';
import { ModifierCollector } from '../../src/module/helpers/character/modifier-collector.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { ItemListPreparer } from '../../src/module/sheets/shared/data-preparers/item-list-preparer.mjs';

function readActor(slug) {
  const url = new URL(`../../src/packs-source/enemies/tyranid/${slug}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8'));
}

function prepareCharacteristics(actor) {
  const { characteristics } = actor.system;
  const modifiers = ModifierCollector.collectAllModifiers(actor, actor.items);
  ModifierCollector.applyCharacteristicModifiers(characteristics, modifiers);
  return characteristics;
}

function prepareEnemy(actor) {
  const system = Object.assign(new DeathwatchEnemy(), actor.system);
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
    const characteristics = prepareCharacteristics(actor);
    const weapon = actor.items.find(item => item.type === 'weapon' && item.name === name);
    const system = Object.assign(new DeathwatchWeapon(), weapon.system);
    weapon.system = system;
    weapon.actor = actor;
    system.parent = weapon;
    system._applyOwnModifiers();

    const formula = CombatDialogHelper.buildDamageFormula({
      baseDmg: system.effectiveDamage || system.dmg,
      degreesOfSuccess: 0,
      isMelee: true,
      strBonus: characteristics.str.mod,
      hitIndex: 0,
      weaponDamageBonus: CombatHelper.getWeaponDamageBonus(actor, true)
    }).replace(/\s+/g, '').replace(/\+-(?=\d)/g, '-');
    expect(formula).toMatch(/^1d10(?:[+-]\d+)+$/);
    const bonus = formula.slice('1d10'.length).match(/[+-]\d+/g).map(Number).reduce((sum, value) => sum + value, 0);
    expect(bonus).toBe(expectedBonus);
  });
});
