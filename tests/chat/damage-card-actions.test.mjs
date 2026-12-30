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

  afterEach(() => {
    jest.restoreAllMocks();
    global.game = originalGame;
  });

  function renderButton() {
    const button = { dataset: { hit: '0' } };
    DamageCardActions.render(message, { querySelectorAll: () => [button] });
    return button;
  }

  test('a permitted player sends only a hit reference privately and waits for the GM', async () => {
    game.user = author;
    const create = jest.spyOn(ChatMessage, 'create').mockResolvedValueOnce({});
    try {
      const button = renderButton();
      expect(button.textContent).toBe('Apply Damage');
      const pending = button.onclick();
      expect(button.disabled).toBe(true);
      await pending;
      expect(button.disabled).toBe(false);
      expect(create).toHaveBeenCalledWith(expect.objectContaining({
        whisper: [gm.id], flags: { deathwatch: { damageCardRequest: action } }
      }), { scroll: false, notify: false });
      expect(actor.system.receiveDamage).not.toHaveBeenCalled();
    } finally {
      create.mockRestore();
    }
  });

  test.each([
    ['applied', 'Applied'], ['checking', 'Check damage'], ['missing', 'Target unavailable'], ['offline', 'GM required']
  ])('disables player actions for %s', (status, label) => {
    game.user = author;
    if (status === 'offline') {
      game.users.activeGM = null;
      actor.testUserPermission = () => false;
    } else if (status === 'missing') game.scenes.clear();
    else state[0] = status;
    expect(renderButton()).toMatchObject({ textContent: label, disabled: true, onclick: null });
  });

  test('removes the action when ownership is revoked under the restricted setting', () => {
    game.user = author;
    actor.testUserPermission = () => false;
    game.settings.get.mockReturnValueOnce(true);
    expect(renderButton()).toMatchObject({ disabled: true, onclick: null });
    game.settings.get.mockReturnValueOnce(false);
    expect(renderButton().disabled).toBe(false);
  });

  test.each(['pending', 'applied', 'cancel', null])('reviews an uncertain hit with decision %s without reapplying it', async decision => {
    state[0] = 'checking';
    foundry.applications.api.DialogV2.wait.mockResolvedValueOnce(decision);
    const button = renderButton();
    expect(button.disabled).toBe(false);
    await button.onclick();
    expect(state[0]).toBe(['pending', 'applied'].includes(decision) ? decision : 'checking');
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
  });

  test('rechecks authority after a review dialog returns', async () => {
    state[0] = 'checking';
    foundry.applications.api.DialogV2.wait.mockImplementationOnce(async () => {
      game.users.activeGM = { id: 'replacement' };
      return 'pending';
    });
    await DamageCardActions.review(message, 0);
    expect(message.update).not.toHaveBeenCalled();
  });

  test('keeps private requests hidden and leaves invisible rolls untouched', () => {
    const html = { style: {}, querySelectorAll: jest.fn() };
    DamageCardActions.render({ getFlag: () => action }, html);
    expect(html.style.display).toBe('none');
    message.isContentVisible = false;
    DamageCardActions.render(message, html);
    expect(html.querySelectorAll).not.toHaveBeenCalled();
  });

  test('authenticates the request creator via Foundry and deletes only requests sent to this GM', async () => {
    const original = global.Hooks;
    const hooks = {};
    global.Hooks = { on: (name, callback) => { hooks[name] = callback; } };
    try {
      DamageCardActions.register();
      const apply = jest.spyOn(DamageCardActions, 'apply').mockResolvedValue();
      game.users.get = id => id === author.id ? author : gm;
      const payload = { ...action, userId: gm.id };
      const request = { getFlag: () => payload, whisper: ['other'], delete: jest.fn() };
      await hooks.createChatMessage(request, {}, author.id);
      expect(request.delete).not.toHaveBeenCalled();
      request.whisper = [gm.id];
      await hooks.createChatMessage(request, {}, author.id);
      expect(apply).toHaveBeenCalledTimes(1);
      expect(apply).toHaveBeenCalledWith(payload, author);
      expect(request.delete).toHaveBeenCalledTimes(1);
    } finally {
      if (original === undefined) delete global.Hooks;
      else global.Hooks = original;
    }
  });

  test.each([['invalid id', 0], ['damage', '0'], ['damage', -1], ['damage', 1], [undefined, 0]])(
    'ignores missing cards and invalid indices (%s, %j) before claiming', async (messageId, index) => {
      await DamageCardActions.apply({ messageId, index }, author);
      expect(actor.system.receiveDamage).not.toHaveBeenCalled();
      expect(message.update).not.toHaveBeenCalled();
    }
  );

  test('rejects an actor-only reference even when the base actor is available', async () => {
    target = null;
    game.actors = new Map([[actor.id, actor]]);
    const card = message.getFlag('deathwatch', 'damageCard');
    delete card.tokenInfo;
    await DamageCardActions.apply(action, gm);
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
    expect(message.update).not.toHaveBeenCalled();
  });

  test.each(['audience', 'blind', 'restricted', 'unrelated'])('declines a pending claim for %s access', async kind => {
    const outsider = { id: 'other', isGM: false };
    if (kind === 'audience') {
      message.whisper = ['gm'];
      message.author = gm;
    }
    if (kind === 'blind') message.blind = true;
    if (kind === 'restricted') {
      message.author = outsider;
      game.settings.get.mockReturnValueOnce(true);
    }
    await DamageCardActions.apply(action, kind === 'restricted' || kind === 'unrelated' ? outsider : author);
    expect(message.update).not.toHaveBeenCalled();
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
  });

  test('releases an unstarted claim if the token changes while Foundry is saving', async () => {
    message.update.mockImplementationOnce(async () => {
      state[0] = 'checking';
      target = { actor: { ...actor, system: { receiveDamage: jest.fn() } } };
    });
    await DamageCardActions.apply(action, gm);
    expect(state[0]).toBe('pending');
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
    expect(target.actor.system.receiveDamage).not.toHaveBeenCalled();
  });

  test('leaves a persisted claim for the replacement authority if the GM changes during the write', async () => {
    message.update.mockImplementationOnce(async () => {
      state[0] = 'checking';
      game.users.activeGM = { id: 'next' };
    });
    await DamageCardActions.apply(action, gm);
    expect(message.update).toHaveBeenCalledTimes(1);
    expect(state[0]).toBe('checking');
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
  });

  test('serializes separate hits and recovers after the earlier transaction rejects', async () => {
    const card = message.getFlag('deathwatch', 'damageCard');
    card.hits.push({ ...card.hits[0], damage: 17 });
    let rejectFirst;
    const started = new Promise(resolve => {
      actor.system.receiveDamage.mockImplementationOnce(() => new Promise((_, reject) => {
        rejectFirst = reject;
        resolve();
      }));
    });
    const first = DamageCardActions.apply(action, author);
    await started;
    const second = DamageCardActions.apply({ ...action, index: 1 }, author);
    expect(state).toEqual({ 0: 'checking' });
    rejectFirst(new Error('Target locked'));
    await expect(first).rejects.toThrow('Target locked');
    await second;
    expect(state).toEqual({ 0: 'pending', 1: 'applied' });
    expect(actor.system.receiveDamage.mock.calls.map(([options]) => options.damage)).toEqual([37, 17]);
  });

  test('refreshes disabled review controls if the GM resolves the hit in another window', async () => {
    state[0] = 'checking';
    foundry.applications.api.DialogV2.wait.mockImplementationOnce(async () => {
      state[0] = 'applied';
      return 'pending';
    });
    await DamageCardActions.review(message, 0);
    expect(message.update).not.toHaveBeenCalled();
    expect(renderButton()).toMatchObject({ disabled: true, textContent: 'Applied' });
  });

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

  test('does not mutate documents when the source can no longer be resolved for a non-owner', async () => {
    const original = global.fromUuid;
    const flag = message.getFlag('deathwatch', 'damageCard');
    flag.attackerUuid = 'Actor.source';
    game.settings.get.mockReturnValueOnce(false);
    global.fromUuid = jest.fn().mockResolvedValue(null);
    try {
      await DamageCardActions.apply(action, { id: 'visitor' });
      expect(fromUuid).toHaveBeenCalledWith('Actor.source');
      expect(message.update).not.toHaveBeenCalled();
      expect(actor.system.receiveDamage).not.toHaveBeenCalled();
    } finally {
      if (original === undefined) delete global.fromUuid;
      else global.fromUuid = original;
    }
  });

  describe('Requests replayed through hooks', () => {
    const original = global.Hooks;
    let receive;
    beforeEach(() => {
      global.Hooks = { on: (key, listener) => { if (key === 'createChatMessage') receive = listener; } };
      DamageCardActions.register();
    });
    afterEach(() => {
      if (original === undefined) delete global.Hooks;
      else global.Hooks = original;
    });

    test('removes a private request even when the authority cannot persist the claim', async () => {
      const request = { getFlag: () => action, delete: jest.fn(), whisper: [gm.id] };
      game.users.get = () => gm;
      jest.spyOn(console, 'error').mockImplementation(() => {});
      message.update.mockRejectedValueOnce(new Error('Write forbidden'));
      await receive(request, {}, gm.id);
      expect(request.delete).toHaveBeenCalledTimes(1);
      expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining('Write forbidden'));
      expect(actor.system.receiveDamage).not.toHaveBeenCalled();
      await DamageCardActions.apply(action, gm);
      expect(actor.system.receiveDamage).toHaveBeenCalledTimes(1);
    });
  });
});
