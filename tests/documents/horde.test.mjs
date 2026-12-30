import { jest } from '@jest/globals';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { HordeBreakingHelper } from '../../src/module/helpers/combat/horde-breaking.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';

describe('DeathwatchHorde', () => {

  describe('defineSchema', () => {
    it('includes gearArmor field defaulting to 0', () => {
      const schema = DeathwatchHorde.defineSchema();
      expect(schema.gearArmor).toBeDefined();
      expect(schema.gearArmor.options.initial).toBe(0);
    });

    it('inherits wounds from base (used as magnitude)', () => {
      const schema = DeathwatchHorde.defineSchema();
      expect(schema.wounds).toBeDefined();
      expect(schema.wounds.fields.value).toBeDefined();
      expect(schema.wounds.fields.base).toBeDefined();
      expect(schema.wounds.fields.max).toBeDefined();
    });

    it('inherits all enemy fields', () => {
      const schema = DeathwatchHorde.defineSchema();
      expect(schema.characteristics).toBeDefined();
      expect(schema.skills).toBeDefined();
      expect(schema.modifiers).toBeDefined();
      expect(schema.conditions).toBeDefined();
      expect(schema.description).toBeDefined();
      expect(schema.psyRating).toBeDefined();
      expect(schema.fatigue).toBeDefined();
    });

    it('does not include character-only fields', () => {
      const schema = DeathwatchHorde.defineSchema();
      expect(schema.chapterId).toBeUndefined();
      expect(schema.specialtyId).toBeUndefined();
      expect(schema.rank).toBeUndefined();
      expect(schema.xp).toBeUndefined();
    });
  });

  describe('prepareDerivedData', () => {
    it('applies modifiers and computes movement like enemy', () => {
      const horde = new DeathwatchHorde();
      horde.characteristics = {
        ws: { base: 30, value: 30 },
        bs: { base: 25, value: 25 },
        str: { base: 30, value: 30 },
        tg: { base: 30, value: 30 },
        ag: { base: 30, value: 30 },
        int: { base: 20, value: 20 },
        per: { base: 25, value: 25 },
        wil: { base: 20, value: 20 },
        fs: { base: 10, value: 10 }
      };
      horde.modifiers = [];
      horde.skills = {};
      horde.wounds = { value: 0, base: 30, max: 30 };
      horde.fatigue = { value: 0, max: 0 };
      horde.psyRating = { value: 0, base: 0 };
      horde.gearArmor = 3;
      horde.parent = { items: [], effects: undefined, system: horde };

      horde.prepareDerivedData();

      expect(horde.characteristics.ws.mod).toBe(3);
      expect(horde.movement.half).toBe(3);
      expect(horde.movement.full).toBe(6);
    });
  });
});

describe('CombatHelper.getArmorValue with horde', () => {
  it('delegates to actor.system.getArmorValue', () => {
    const hordeActor = {
      system: {
        getArmorValue: jest.fn(() => 4)
      }
    };

    expect(CombatHelper.getArmorValue(hordeActor, 'Head')).toBe(4);
    expect(CombatHelper.getArmorValue(hordeActor, 'Body')).toBe(4);
  });
});

describe('DeathwatchHorde combat methods', () => {
  let horde;

  beforeEach(() => {
    horde = new DeathwatchHorde();
    horde.gearArmor = 4;
    horde.characteristics = {
      ws: { base: 30, value: 30 },
      bs: { base: 25, value: 25 },
      str: { base: 30, value: 30 },
      tg: { base: 30, value: 30, baseMod: 3, unnaturalMultiplier: 1 },
      ag: { base: 30, value: 30 },
      int: { base: 20, value: 20 },
      per: { base: 25, value: 25 },
      wil: { base: 20, value: 20 },
      fs: { base: 10, value: 10 }
    };
  });

  it('getArmorValue returns flat armor for any location', () => {
    expect(horde.getArmorValue('Head')).toBe(4);
    expect(horde.getArmorValue('Body')).toBe(4);
    expect(horde.getArmorValue('Left Arm')).toBe(4);
  });

  it('getArmorValue returns 0 when armor is 0', () => {
    horde.gearArmor = 0;
    expect(horde.getArmorValue('Body')).toBe(0);
  });

  it('getDefenses returns flat armor and TB', () => {
    const defenses = horde.getDefenses('Body');
    expect(defenses.armorValue).toBe(4);
    expect(defenses.toughnessBonus).toBe(3);
    expect(defenses.unnaturalToughnessMultiplier).toBe(1);
  });

  it('calculateHitsReceived counts the initial impact within the Blast rating', () => {
    expect(horde.calculateHitsReceived({ blastValue: 3 })).toBe(3);
  });

  it('calculateHitsReceived uses horde melee rules', () => {
    expect(horde.calculateHitsReceived({ isMelee: true, degreesOfSuccess: 4 })).toBe(2);
  });

  it('calculateHitsReceived passes through for normal ranged', () => {
    expect(horde.calculateHitsReceived({ baseHits: 2 })).toBe(2);
  });

  it('canRighteousFury returns false', () => {
    expect(horde.canRighteousFury()).toBe(false);
  });
});

describe('CombatHelper.applyDamage with horde', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    FoundryAdapter.updateDocument = jest.fn();
    FoundryAdapter.createChatMessage = jest.fn();
    FoundryAdapter.showNotification = jest.fn();
  });

  it('delegates to receiveDamage on horde DataModel', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 3;
    horde.wounds = { value: 5, max: 30 };
    horde.characteristics = { tg: { baseMod: 3, unnaturalMultiplier: 1 } };
    const hordeActor = {
      name: 'Heretic Horde',
      system: horde
    };
    horde.parent = hordeActor;

    await CombatHelper.applyDamage(hordeActor, {
      damage: 15, penetration: 2, location: 'Body', damageType: 'Impact'
    });

    expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(hordeActor, {
      "system.wounds.value": 6
    });
  });

  it('applies magnitudeBonusDamage for extra magnitude loss per hit', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 3;
    horde.wounds = { value: 5, max: 30 };
    horde.characteristics = { tg: { baseMod: 3, unnaturalMultiplier: 1 } };
    const hordeActor = {
      name: 'Heretic Horde',
      system: horde
    };
    horde.parent = hordeActor;

    await CombatHelper.applyDamage(hordeActor, {
      damage: 15, penetration: 2, location: 'Body', damageType: 'Impact',
      magnitudeBonusDamage: 1
    });

    expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(hordeActor, {
      "system.wounds.value": 7
    });
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('bonus Magnitude')
      })
    );
  });

  it('does not apply magnitudeBonusDamage when armor absorbs all damage', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 8;
    horde.wounds = { value: 5, max: 30 };
    horde.characteristics = { tg: { baseMod: 4, unnaturalMultiplier: 1 } };
    const hordeActor = {
      name: 'Armored Horde',
      system: horde
    };
    horde.parent = hordeActor;

    await CombatHelper.applyDamage(hordeActor, {
      damage: 10, penetration: 0, location: 'Body', damageType: 'Impact',
      magnitudeBonusDamage: 1
    });

    expect(FoundryAdapter.updateDocument).not.toHaveBeenCalled();
  });

  it('does not reduce magnitude when armor absorbs all damage', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 8;
    horde.wounds = { value: 5, max: 30 };
    horde.characteristics = { tg: { baseMod: 4, unnaturalMultiplier: 1 } };
    const hordeActor = {
      name: 'Armored Horde',
      system: horde
    };
    horde.parent = hordeActor;

    await CombatHelper.applyDamage(hordeActor, {
      damage: 10, penetration: 0, location: 'Body', damageType: 'Impact'
    });

    expect(FoundryAdapter.updateDocument).not.toHaveBeenCalled();
  });

  it('shows destroyed message when magnitude reaches max', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 0;
    horde.wounds = { value: 29, max: 30 };
    horde.characteristics = { tg: { baseMod: 2, unnaturalMultiplier: 1 } };
    const setCondition = jest.fn();
    const hordeActor = {
      name: 'Dying Horde',
      system: horde,
      setCondition
    };
    horde.parent = hordeActor;

    await CombatHelper.applyDamage(hordeActor, {
      damage: 10, penetration: 0, location: 'Body', damageType: 'Impact'
    });

    expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(hordeActor, {
      "system.wounds.value": 30
    });
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('HORDE DESTROYED')
      })
    );
    expect(setCondition).toHaveBeenCalledWith('dead', true);
  });

  it('applies Felling only to the rated hits in a mixed batch', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 3;
    horde.wounds = { value: 0, max: 30 };
    horde.characteristics = { tg: { baseMod: 5, unnaturalMultiplier: 3 } };
    horde.parent = { name: 'Test Horde', system: horde };

    const hit = { damage: 12, penetration: 2 };
    await horde.receiveBatchDamage([hit, { ...hit, felling: 1 }, { ...hit, felling: 2 }, hit]);

    expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(horde.parent, {
      'system.wounds.value': 2
    });
    expect(horde.characteristics.tg.unnaturalMultiplier).toBe(3);
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.stringContaining('TB: 15, 10, 5, 15') })
    );
  });

  it('batch applies multiple hits with single update', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 3;
    horde.wounds = { value: 0, max: 30 };
    horde.characteristics = { tg: { baseMod: 3, unnaturalMultiplier: 1 } };
    const hordeActor = { name: 'Test Horde', system: horde };
    horde.parent = hordeActor;

    await horde.receiveBatchDamage([
      { damage: 15, penetration: 2 },
      { damage: 12, penetration: 2 },
      { damage: 5, penetration: 0 }  // absorbed (5 <= 3 + 3)
    ]);

    // 2 penetrating hits, 1 absorbed = magnitude +2
    expect(FoundryAdapter.updateDocument).toHaveBeenCalledTimes(1);
    expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(hordeActor, {
      "system.wounds.value": 2
    });
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledTimes(1);
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('3</strong> hits')
      })
    );
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('2 Magnitude')
      })
    );
  });

  it('batch shows hit table for multiple hits', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 3;
    horde.wounds = { value: 0, max: 30 };
    horde.characteristics = { tg: { baseMod: 3, unnaturalMultiplier: 1 } };
    const hordeActor = { name: 'Test Horde', system: horde };
    horde.parent = hordeActor;

    await horde.receiveBatchDamage([
      { damage: 15, penetration: 2 },
      { damage: 5, penetration: 0 }  // absorbed
    ]);

    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('<details')
      })
    );
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('Absorbed')
      })
    );
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('1 penetrating, 1 absorbed')
      })
    );
  });

  it('batch all absorbed posts single message with no update', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 8;
    horde.wounds = { value: 0, max: 30 };
    horde.characteristics = { tg: { baseMod: 4, unnaturalMultiplier: 1 } };
    const hordeActor = { name: 'Armored Horde', system: horde };
    horde.parent = hordeActor;

    await horde.receiveBatchDamage([
      { damage: 5, penetration: 0 },
      { damage: 3, penetration: 0 }
    ]);

    expect(FoundryAdapter.updateDocument).not.toHaveBeenCalled();
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledTimes(1);
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.stringContaining('absorb all damage')
      })
    );
  });

  it('doubles only eligible Magnitude contributions after mitigation', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 3;
    horde.wounds = { value: 0, max: 30 };
    horde.characteristics = { tg: { baseMod: 3, unnaturalMultiplier: 1 } };
    const actor = { name: 'Test Horde', system: horde };
    horde.parent = actor;

    await horde.receiveBatchDamage([
      { damage: 7, penetration: 0, stormOfIron: true },
      { damage: 6, penetration: 0, stormOfIron: true },
      { damage: 8, penetration: 0, stormOfIron: true, magnitudeBonusDamage: 1 },
      { damage: 5, penetration: 0, stormOfIron: true, devastatingRating: 2 },
      { damage: 7, penetration: 0 }
    ]);

    expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(actor, {
      'system.wounds.value': 2 + 0 + 4 + 4 + 1
    });
    expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(expect.objectContaining({
      content: expect.stringContaining('Storm of Iron \u00d72 on qualifying hits')
    }));
  });

  it('batch includes magnitudeBonusDamage per penetrating hit', async () => {
    const horde = new DeathwatchHorde();
    horde.gearArmor = 3;
    horde.wounds = { value: 0, max: 30 };
    horde.characteristics = { tg: { baseMod: 3, unnaturalMultiplier: 1 } };
    const hordeActor = { name: 'Test Horde', system: horde };
    horde.parent = hordeActor;

    await horde.receiveBatchDamage([
      { damage: 15, penetration: 2, magnitudeBonusDamage: 1 },
      { damage: 15, penetration: 2, magnitudeBonusDamage: 1 },
      { damage: 5, penetration: 0, magnitudeBonusDamage: 1 }  // absorbed, no bonus
    ]);

    // 2 penetrating × (1 + 1 bonus) = 4 magnitude
    expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(hordeActor, {
      "system.wounds.value": 4
    });
  });

  it.each([
    ['same combatant turn', 'attacker-a', true, false],
    ['different combatant turns', 'attacker-b', false, false],
    ['same turn submitted concurrently', 'attacker-a', true, true]
  ])('checks Magnitude loss across two damage batches from %s', async (_label, secondCombatant, needsTest, concurrent) => {
    const horde = new DeathwatchHorde();
    horde.wounds = { value: 0, max: 20 };
    const actor = { type: 'horde', name: 'Mob', items: [], system: horde };
    horde.parent = actor;
    const previousCombat = game.combat;
    game.combat = {
      id: 'battle', started: true, round: 1,
      current: { combatantId: 'attacker-a' },
      combatants: [{ actor }]
    };
    FoundryAdapter.updateDocument.mockImplementation(async (_actor, changes) => {
      await Promise.resolve();
      horde.wounds.value = changes['system.wounds.value'];
      horde.hordeBreaking = changes['system.hordeBreaking'];
    });

    try {
      const hits = Array.from({ length: 3 }, () => ({ damage: 10, penetration: 0 }));
      if (concurrent) {
        await Promise.all([horde.receiveBatchDamage(hits), horde.receiveBatchDamage(hits)]);
      } else {
        await horde.receiveBatchDamage(hits);
        game.combat.current.combatantId = secondCombatant;
        await horde.receiveBatchDamage(hits);
      }
      game.combat.round = 2;
      game.combat.current.combatantId = 'horde';

      const result = await HordeBreakingHelper.checkBreaking(actor, game.combat.id);
      expect(horde.wounds.value).toBe(6);
      expect(result.shouldCheck).toBe(needsTest);
    } finally {
      game.combat = previousCombat;
    }
  });

  it('routes even player-owned token damage through the active GM during combat', async () => {
    const horde = new DeathwatchHorde();
    const tokenUuid = 'Scene.battle.Token.horde';
    const actor = { id: 'horde', token: { uuid: tokenUuid }, testUserPermission: () => true, system: horde };
    horde.parent = actor;
    const { combat, users, user } = game;
    game.user = { id: 'player', isGM: false };
    game.users = { activeGM: { id: 'gm' } };
    game.combat = { id: 'battle', started: true, current: { combatantId: 'attacker' }, combatants: [{ actor, token: actor.token }] };
    try {
      const hits = [{ damage: 10, penetration: 0 }];
      await horde.receiveBatchDamage(hits);

      expect(game.socket.emit).toHaveBeenCalledWith('system.deathwatch', expect.objectContaining({
        type: 'applyHordeBatchDamage', tokenUuid, hits
      }));
      expect(FoundryAdapter.updateDocument).not.toHaveBeenCalled();
    } finally {
      Object.assign(game, { combat, users, user });
    }
  });

  it('tracks a token in its encounter while the GM views a different one', async () => {
    const horde = new DeathwatchHorde();
    horde.wounds = { value: 0, max: 20 };
    const token = { uuid: 'Scene.battle.Token.horde' };
    const actor = { id: 'horde', type: 'horde', name: 'Horde', token, system: horde };
    horde.parent = actor;
    const { combat, combats } = game;
    game.combat = { id: 'other', started: true, current: { combatantId: 'other-attacker' }, combatants: [] };
    const encounter = {
      id: 'battle', active: true, started: true, round: 2,
      current: { combatantId: 'attacker' }, combatants: [{ token, actor }]
    };
    game.combats = new Map([[game.combat.id, game.combat], [encounter.id, encounter]]);
    try {
      await horde.receiveBatchDamage(Array.from({ length: 5 }, () => ({ damage: 10, penetration: 0 })));
      expect(FoundryAdapter.updateDocument).toHaveBeenCalledWith(actor, expect.objectContaining({
        'system.hordeBreaking': expect.objectContaining({ combatId: 'battle', turn: '2:attacker', pendingLoss: 5 })
      }));
    } finally {
      Object.assign(game, { combat, combats });
    }
  });

  it('still uses wound-based damage for non-horde actors', async () => {
    const normalActor = {
      name: 'Normal Enemy',
      id: 'enemy1',
      system: {
        receiveDamage: jest.fn()
      }
    };

    await CombatHelper.applyDamage(normalActor, {
      damage: 15, penetration: 2, location: 'Body', damageType: 'Impact'
    });

    expect(normalActor.system.receiveDamage).toHaveBeenCalled();
  });
});
