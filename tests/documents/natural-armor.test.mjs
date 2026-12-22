import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import DeathwatchActorBase from '../../src/module/data/actor/base-actor.mjs';
import DeathwatchNPC from '../../src/module/data/actor/npc.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';

describe('DeathwatchActorBase - Natural Armor', () => {
  let actorBase;

  function createActorBase(options = {}) {
    const base = new DeathwatchActorBase();
    base.naturalArmorValue = options.naturalArmorValue || 0;
    base.characteristics = options.characteristics || { tg: { baseMod: 3, unnaturalMultiplier: 1 } };
    base.parent = {
      items: {
        find: jest.fn((fn) => {
          const items = options.items || [];
          return items.find(fn);
        })
      }
    };
    return base;
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => jest.restoreAllMocks());

  describe('getArmorValue', () => {
    it('returns natural armor when no equipped armor item exists', () => {
      actorBase = createActorBase({ naturalArmorValue: 2 });

      expect(actorBase.getArmorValue('Body')).toBe(2);
    });

    it('returns 0 when no armor item and no natural armor', () => {
      actorBase = createActorBase({ naturalArmorValue: 0 });

      expect(actorBase.getArmorValue('Body')).toBe(0);
    });

    it('combines equipped armor with natural armor', () => {
      const armorItem = {
        type: 'armor',
        system: { equipped: true, body: 8, head: 6 }
      };
      actorBase = createActorBase({
        naturalArmorValue: 2,
        items: [armorItem]
      });

      expect(actorBase.getArmorValue('Body')).toBe(10);
      expect(actorBase.getArmorValue('Head')).toBe(8);
    });

    it('returns only equipped armor when no natural armor', () => {
      const armorItem = {
        type: 'armor',
        system: { equipped: true, body: 8 }
      };
      actorBase = createActorBase({
        naturalArmorValue: 0,
        items: [armorItem]
      });

      expect(actorBase.getArmorValue('Body')).toBe(8);
    });
  });

  describe('getDefenses', () => {
    it('includes naturalArmorValue in defenses', () => {
      actorBase = createActorBase({ naturalArmorValue: 3 });

      const defenses = actorBase.getDefenses('Body');

      expect(defenses.naturalArmorValue).toBe(3);
      expect(defenses.armorValue).toBe(3);
    });

    it('returns 0 naturalArmorValue when none set', () => {
      actorBase = createActorBase({});

      const defenses = actorBase.getDefenses('Body');

      expect(defenses.naturalArmorValue).toBe(0);
    });

    it('returns combined armor and natural armor in armorValue', () => {
      const armorItem = {
        type: 'armor',
        system: { equipped: true, body: 8 }
      };
      actorBase = createActorBase({
        naturalArmorValue: 2,
        items: [armorItem]
      });

      const defenses = actorBase.getDefenses('Body');

      expect(defenses.armorValue).toBe(10);
      expect(defenses.naturalArmorValue).toBe(2);
    });
  });

  describe('receiveDamage with ignoresNaturalArmour', () => {
    it('reduces effective armor when ignoresNaturalArmour is true', async () => {
      const armorItem = {
        type: 'armor',
        system: { equipped: true, body: 8 }
      };
      actorBase = createActorBase({
        naturalArmorValue: 3,
        items: [armorItem],
        characteristics: { tg: { baseMod: 3, unnaturalMultiplier: 1 } }
      });
      actorBase.wounds = { value: 0, max: 20 };
      actorBase.parent.id = 'actor1';
      actorBase.parent.name = 'Test Actor';

      // Mock FoundryAdapter methods used by receiveDamage
      jest.spyOn(FoundryAdapter, 'updateDocument').mockResolvedValue(undefined);
      jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
      jest.spyOn(FoundryAdapter, 'showNotification').mockImplementation(() => {});

      // With ignoresNaturalArmour: damage 20, pen 0, armor 11 (8+3), natural 3
      // Effective armor = 11 - 3 = 8, TB = 3, wounds = 20 - 8 - 3 = 9
      await actorBase.receiveDamage({
        damage: 20, penetration: 0, location: 'Body',
        ignoresNaturalArmour: true
      });

      expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(
        actorBase.parent,
        { "system.wounds.value": 9 }
      );
    });
  });
});

describe('Trait armour through actor preparation and damage', () => {
  function createNpc(items) {
    const npc = new DeathwatchNPC();
    npc.characteristics = { tg: { value: 30, base: 30 } };
    npc.wounds = { value: 0, base: 30, max: 30 };
    npc.fatigue = { value: 0 };
    npc.parent = { id: 'npc', name: 'Target', items, system: npc };
    npc.prepareDerivedData();
    return npc;
  }

  function armorModifier(modifier) {
    return { effectType: 'armor', modifier, enabled: true };
  }

  function armorTrait(name, modifier) {
    return { name, type: 'trait', system: { modifiers: [armorModifier(modifier)] } };
  }

  beforeEach(() => {
    jest.spyOn(FoundryAdapter, 'updateDocument').mockImplementation(async (actor, changes) => {
      actor.system.wounds.value = changes['system.wounds.value'];
    });
    jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
    jest.spyOn(FoundryAdapter, 'showNotification').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['Armour Plating', 2, true, 'Body', false, 7],
    ['Armour Plating', 2, true, 'Body', true, 9],
    ['Machine (4)', 4, true, 'Head', false, 7],
    ['Machine (4)', 4, true, 'Head', true, 11],
    ['Natural Armour (3)', 3, true, 'Left Arm', false, 14],
    ['Natural Armour (3)', 3, true, 'Left Arm', true, 17],
    ['Armour Plating', 2, false, 'Body', false, 15],
    ['Armour Plating', 2, false, 'Body', true, 17],
    ['Machine (4)', 4, false, 'Head', false, 13],
    ['Machine (4)', 4, false, 'Head', true, 17],
    ['Natural Armour (3)', 3, false, 'Left Arm', false, 14],
    ['Natural Armour (3)', 3, false, 'Left Arm', true, 17]
  ])('%s, trait AP %i, armour equipped %s, %s hit, bypass %s: %i wounds',
    async (name, traitAP, equipped, location, ignoresNaturalArmour, expectedWounds) => {
      const suit = {
        name: 'Carapace',
        type: 'armor',
        system: { equipped, body: 8, head: 6, left_arm: 0 }
      };
      const npc = createNpc([suit, armorTrait(name, traitAP)]);

      // 20 damage against Toughness Bonus 3 and the armour at the struck location.
      await npc.receiveDamage({ damage: 20, penetration: 0, location, ignoresNaturalArmour });

      expect(npc.wounds.value).toBe(expectedWounds);
    }
  );

  it('keeps equipment and history AP when an attack bypasses a same-named trait', async () => {
    const trait = armorTrait('Armour Plating', 2);
    const suit = {
      name: trait.name,
      type: 'armor',
      system: {
        equipped: true, body: 8, modifiers: [armorModifier(1)], attachedHistories: ['history']
      }
    };
    const history = {
      id: 'history',
      name: 'Reinforced',
      type: 'armor-history',
      system: { modifiers: [armorModifier(2)] }
    };
    const npc = createNpc([trait, suit, history]);
    npc.prepareDerivedData();

    await npc.receiveDamage({
      damage: 20, penetration: 2, location: 'Body', ignoresNaturalArmour: true
    });

    // Worn AP is 11 (8 + 1 + 2), of which 9 remains after penetration.
    expect(npc.wounds.value).toBe(8);
    expect(npc.getArmorValue('Body')).toBe(13);
  });
});

describe('Bionic Heart damage mitigation', () => {
  const legacyArmor = {
    _id: 'mod000000006', effectType: 'armor', valueAffected: 'body', modifier: 1, enabled: true
  };
  function equippedHeart(name) {
    const file = new URL(`../../src/packs-source/cybernetics/${name}.json`, import.meta.url);
    const item = JSON.parse(readFileSync(file, 'utf8'));
    return { ...item, id: 'equipped-heart', _id: 'equipped-heart', system: { ...item.system, equipped: true } };
  }

  const heart = equippedHeart('bionic-heart');
  const exceptionalHeart = equippedHeart('bionic-heart-exceptional');

  it.each([
    ['a Body hit with Unnatural Toughness', [heart], 'Body', {}, 13],
    ['a Body hit with an Exceptional heart and Felling', [exceptionalHeart], 'Body', { felling: 1 }, 16],
    ['a Head hit', [heart], 'Head', {}, 14],
    ['an unequipped heart', [{ ...heart, system: { ...heart.system, equipped: false } }], 'Body', {}, 14],
    ['multiple equipped hearts', [heart, exceptionalHeart], 'Body', {}, 13],
    ['a renamed copy with recorded provenance', [{
      id: 'old-copy', type: 'cybernetic', system: { equipped: true },
      _stats: { compendiumSource: 'Compendium.deathwatch.cybernetics.Item.cyb000000008' }
    }], 'Body', {}, 13],
    ['a legacy copy with its old Armour Points enabled', [{ type: 'cybernetic', system: {
      equipped: true, modifiers: [legacyArmor]
    } }], 'Body', { penetration: 0 }, 13],
    ['a hit that bypasses armour and Toughness', [heart], 'Body', { ignoresArmourAndToughness: true }, 20]
  ])('handles %s', async (_label, items, location, options, expectedWounds) => {
    const npc = new DeathwatchNPC();
    npc.characteristics = { tg: { value: 30, base: 30 } };
    npc.wounds = { value: 0, base: 30, max: 30 };
    npc.fatigue = { value: 0 };
    const unnatural = { type: 'trait', system: { modifiers: [{
      effectType: 'characteristic-bonus', valueAffected: 'tg', modifier: 'x2', enabled: true
    }] } };
    npc.parent = { id: 'npc', name: 'Target', items: [...items, unnatural], system: npc };
    npc.prepareDerivedData();
    const update = jest.spyOn(FoundryAdapter, 'updateDocument').mockResolvedValue(undefined);
    jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
    jest.spyOn(FoundryAdapter, 'showNotification').mockImplementation(() => {});
    try {
      await npc.receiveDamage({ damage: 20, penetration: 10, location, ...options });
      expect(npc.getArmorValue(location)).toBe(0);
      expect(update).toHaveBeenCalledWith(npc.parent, { 'system.wounds.value': expectedWounds });
    } finally {
      jest.restoreAllMocks();
    }
  });
});

describe('Unarmed Strike fatigue', () => {
  it.each([
    [6, true, null],
    [7, false, null],
    [7, true, { 'system.fatigue.value': 2 }],
    [8, true, { 'system.wounds.value': 1, 'system.fatigue.value': 2 }]
  ])('handles %i damage with unarmed flag %s', async (damage, isUnarmed, expectedUpdate) => {
    const npc = new DeathwatchNPC();
    npc.wounds = { value: 0, max: 10 };
    npc.fatigue = { value: 1 };
    npc.parent = { id: 'target', name: 'Target', items: [], system: npc };
    jest.spyOn(npc, 'getDefenses').mockReturnValue({
      armorValue: 2, naturalArmorValue: 0, toughnessBonus: 3,
      locationToughnessBonus: 0, unnaturalToughnessMultiplier: 1
    });
    const update = jest.spyOn(FoundryAdapter, 'updateDocument').mockResolvedValue(undefined);
    jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
    jest.spyOn(FoundryAdapter, 'showNotification').mockImplementation(() => {});
    const beforeDamageEffects = jest.fn();
    try {
      await npc.receiveDamage({
        damage, isUnarmed, isPrimitive: true, penetration: 0, location: 'Body', beforeDamageEffects
      });
      if (expectedUpdate) {
        expect(update).toHaveBeenCalledTimes(1);
        expect(update).toHaveBeenCalledWith(npc.parent, expectedUpdate);
        expect(beforeDamageEffects).toHaveBeenCalledTimes(1);
      } else {
        expect(update).not.toHaveBeenCalled();
        expect(beforeDamageEffects).not.toHaveBeenCalled();
      }
    } finally {
      jest.restoreAllMocks();
    }
  });
});
