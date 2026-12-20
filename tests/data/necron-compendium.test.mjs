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
    expect(source).toMatchObject({
      _id: profile.id,
      type: profile.type,
      prototypeToken: { actorLink: false, bar1: { attribute: 'wounds' } }
    });
    expect(new Set(source.items.map(item => item._id)).size).toBe(source.items.length);

    const Model = source.type === 'horde' ? DeathwatchHorde : DeathwatchEnemy;
    const system = Object.assign(new Model(), source.system);
    const actor = { type: source.type, system };
    actor.items = source.items.map(item => {
      if (item.type !== 'weapon') return item;
      const embedded = { ...item, actor, system: Object.assign(new DeathwatchWeapon(), item.system) };
      embedded.system.parent = embedded;
      return embedded;
    });
    system.parent = actor;
    system.prepareDerivedData();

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
