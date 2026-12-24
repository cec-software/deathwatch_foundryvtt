import { jest } from '@jest/globals';
import { DamageCardActions } from '../../src/module/chat/damage-card-actions.mjs';
import DeathwatchActorBase from '../../src/module/data/actor/base-actor.mjs';
import DeathwatchHorde from '../../src/module/data/actor/horde.mjs';

describe('recorded damage application', () => {
  const author = { id: 'player', isGM: false };
  const gm = { id: 'gm', isGM: true };
  const action = { messageId: 'damage', index: 0 };
  let actor;
  let target;
  let message;
  let state;
  let originalGame;

  beforeEach(() => {
    originalGame = global.game;
    state = {};
    actor = {
      id: 'enemy', type: 'enemy',
      testUserPermission: user => user.id === author.id,
      system: { receiveDamage: jest.fn() }
    };
    target = { actor };
    const recorded = {
      targetId: actor.id,
      tokenInfo: { sceneId: 'scene', tokenId: 'token' },
      hits: [{ damage: 37, penetration: 5, location: 'Body', coverArmorPoints: 3 }]
    };
    message = {
      id: action.messageId, author, whisper: [],
      getFlag: (_scope, key) => ({ damageCard: recorded, damageCardState: state })[key],
      update: jest.fn(async changes => {
        for (const [path, value] of Object.entries(changes)) state[path.split('.').at(-1)] = value;
      })
    };
    global.game = {
      ...originalGame, user: gm, users: { activeGM: gm },
      messages: new Map([[message.id, message]]),
      scenes: new Map([['scene', { tokens: { get: id => id === 'token' ? target : undefined } }]])
    };
  });

  afterEach(() => { global.game = originalGame; });

  test('concurrent requests and a restored message apply the recorded hit once', async () => {
    await Promise.all([DamageCardActions.apply(action, author), DamageCardActions.apply(action, gm)]);
    const restored = { ...message, getFlag: (scope, key) => message.getFlag(scope, key) };
    game.messages.set(restored.id, restored);
    await DamageCardActions.apply(action, gm);

    expect(actor.system.receiveDamage).toHaveBeenCalledTimes(1);
    expect(actor.system.receiveDamage.mock.calls[0][0]).toMatchObject({ damage: 37, penetration: 5, location: 'Body', coverArmorPoints: 3 });
    expect(DamageCardActions.status(restored, 0)).toBe('applied');
  });

  test('an armour-bypassing head hit preserves Toughness and cannot change wounds twice', async () => {
    const system = Object.assign(Object.create(DeathwatchActorBase.prototype), {
      parent: actor,
      wounds: { value: 0, max: 25 },
      getDefenses: () => ({ armorValue: 12, naturalArmorValue: 4, toughnessBonus: 3, unnaturalToughnessMultiplier: 2 })
    });
    actor.system = system;
    actor.name = 'Target';
    actor.update = async changes => { system.wounds.value = changes['system.wounds.value']; };
    Object.assign(message.getFlag('deathwatch', 'damageCard').hits[0], {
      damage: 14, penetration: 0, location: 'Head', ignoreArmor: true
    });

    await DamageCardActions.apply(action, gm);
    expect(system.wounds.value).toBe(8);
    await DamageCardActions.apply(action, gm);
    expect(system.wounds.value).toBe(8);
    expect(DamageCardActions.status(message, 0)).toBe('applied');
  });

  test('a recorded hit against a Horde ignores armour and reduces Magnitude once', async () => {
    actor.type = 'horde';
    actor.name = 'Horde';
    actor.system = Object.assign(Object.create(DeathwatchHorde.prototype), {
      parent: actor, wounds: { value: 0, max: 25 },
      gearArmor: 15, naturalArmorValue: 4,
      characteristics: { tg: { baseMod: 6 } }
    });
    actor.update = async changes => { actor.system.wounds.value = changes['system.wounds.value']; };
    Object.assign(message.getFlag('deathwatch', 'damageCard').hits[0], {
      damage: 14, penetration: 0, location: 'Head', ignoreArmor: true
    });

    await DamageCardActions.apply(action, gm);
    await DamageCardActions.apply(action, gm);
    expect(actor.system.wounds.value).toBe(1);
    expect(DamageCardActions.status(message, 0)).toBe('applied');
  });

  test('an online GM is the sole authority even when the player owns both the card and the target', async () => {
    game.user = author;
    await DamageCardActions.apply(action, author);
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();

    game.users.activeGM = null;
    await DamageCardActions.apply(action, author);
    expect(actor.system.receiveDamage).toHaveBeenCalledTimes(1);
  });

  test('without a GM a player cannot apply to an actor they cannot update', async () => {
    game.user = author;
    game.users.activeGM = null;
    actor.testUserPermission = () => false;
    await DamageCardActions.apply(action, author);
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
  });

  test('a missing original token never falls back to a selected token or the base actor', async () => {
    target = null;
    game.actors = new Map([[actor.id, actor]]);
    game.user = { ...gm, targets: { first: () => ({ actor }) } };
    await DamageCardActions.apply(action, author);
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
  });

  test('recovers from preflight failures and retains a claim after damage effects may have begun', async () => {
    actor.system.receiveDamage.mockRejectedValueOnce(new Error('Preflight failed'));
    await expect(DamageCardActions.apply(action, author)).rejects.toThrow('Preflight failed');
    expect(DamageCardActions.status(message, 0)).toBe('pending');

    actor.system.receiveDamage.mockImplementationOnce(async ({ beforeDamageEffects }) => {
      beforeDamageEffects();
      throw new Error('Connection dropped');
    });
    await expect(DamageCardActions.apply(action, author)).rejects.toThrow('Connection dropped');
    expect(DamageCardActions.status(message, 0)).toBe('checking');
    await DamageCardActions.apply(action, author);
    expect(actor.system.receiveDamage).toHaveBeenCalledTimes(2);
  });

  test('rejects requests from a target owner outside the audience of a private roll', async () => {
    message.whisper = [gm.id];
    message.blind = true;
    await DamageCardActions.apply(action, author);
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
  });
});
