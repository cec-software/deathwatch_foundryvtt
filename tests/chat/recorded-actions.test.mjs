import { jest } from '@jest/globals';
import { ChatButtonHandlers as Buttons } from '../../src/module/chat/button-handlers.mjs';
import { DamageCardActions } from '../../src/module/chat/damage-card-actions.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { PsychicCombatHelper } from '../../src/module/helpers/combat/psychic-combat.mjs';
import { ForceChannel } from '../../src/module/helpers/combat/force-channel.mjs';

const previous = game;
const oldUuid = global.fromUuid;
const wait = foundry.applications.api.DialogV2.wait;
let actor, target, flags, message, button, html, damage;

beforeEach(() => {
  jest.clearAllMocks();
  actor = { id: 'a', isOwner: true, items: [{ type: 'weapon', uuid: 'Item.rifle' }], system: { psyRating: { value: 2 } } };
  target = { id: 'b', type: 'enemy', isOwner: false };
  global.game = {
    ...previous, user: { id: 'player', isGM: false, targets: { first: jest.fn() } },
    actors: new Map([['a', actor], ['b', target]]), scenes: new Map(), users: { activeGM: { id: 'gm' } }
  };
  global.fromUuid = jest.fn().mockResolvedValue(actor);
  flags = { attackResult: { actorUuid: 'Actor.a', weaponUuid: 'Item.rifle', hits: 1, fireMode: 'single' } };
  message = { id: 'card', isOwner: true, getFlag: (_, key) => flags[key] };
  button = { addEventListener: jest.fn() };
  html = { querySelector: () => button, querySelectorAll: () => [button] };
  damage = jest.spyOn(CombatHelper, 'weaponDamageRoll').mockResolvedValue();
});

afterEach(() => {
  jest.restoreAllMocks();
  wait.mockReset().mockResolvedValue(null);
  global.game = previous;
  if (oldUuid === undefined) delete global.fromUuid;
  else global.fromUuid = oldUuid;
});

it.each(['no hits', 'no UUID', 'missing actor', 'no ownership', 'removed weapon'])(
  'refuses to roll damage from a recorded attack with %s', async scenario => {
    if (scenario === 'no hits') flags.attackResult.hits = 0;
    if (scenario === 'no UUID') delete flags.attackResult.actorUuid;
    if (scenario === 'missing actor') fromUuid.mockResolvedValueOnce(null);
    if (scenario === 'no ownership') actor.isOwner = false;
    if (scenario === 'removed weapon') actor.items = [];
    await Buttons._rollAttackDamage(message);
    expect(damage).not.toHaveBeenCalled();
    expect(game.user.targets.first).not.toHaveBeenCalled();
    if (scenario.startsWith('no ') && scenario !== 'no ownership') expect(fromUuid).not.toHaveBeenCalled();
    else expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
  }
);

it.each(['deleted', 'none', 'legacy'])('respects %s target provenance on an old damage button', async scenario => {
  const selected = { actor: target };
  game.user.targets.first.mockReturnValue(selected);
  if (scenario === 'deleted') flags.attackResult.targetToken = { sceneId: 'gone', tokenId: 't' };
  if (scenario === 'none') flags.attackResult.targetToken = null;
  message.whisper = ['gm'];
  message.blind = true;
  await Buttons._rollAttackDamage(message);
  expect(damage).toHaveBeenCalledWith(actor, actor.items[0], expect.objectContaining({
    targetToken: scenario === 'legacy' ? selected : null, visibility: { whisper: ['gm'], blind: true }
  }));
  expect(game.user.targets.first).toHaveBeenCalledTimes(scenario === 'legacy' ? 1 : 0);
  expect(ui.notifications.warn).toHaveBeenCalledTimes(scenario === 'deleted' ? 1 : 0);
});

it('disables resolved opposition and restricts pending controls to the card owner', () => {
  flags.psychicOpposition = { targetName: 'Target' };
  message.isOwner = false;
  Buttons._registerRecordedPsychicOpposition(message, html);
  expect(button.disabled).toBe(true);
  button.addEventListener.mockClear();
  flags.psychicOppositionResolved = true;
  Buttons._registerRecordedPsychicOpposition(message, html);
  expect(button.disabled).toBe(true);
  expect(button.textContent).toMatch(/resolved/);
  expect(button.addEventListener).not.toHaveBeenCalled();
});

it.each([['', null], ['37', 37]])('submits validated opposition inputs with manual value "%s"', async (value, manual) => {
  const complete = jest.spyOn(PsychicCombatHelper, 'completeOpposition').mockResolvedValue();
  flags.psychicOpposition = { targetName: '<Enemy>', targetWP: 44 };
  Buttons._registerRecordedPsychicOpposition(message, html);
  await button.addEventListener.mock.calls[0][1]();
  const config = wait.mock.calls[0][0];
  expect(config.content).toContain('&lt;Enemy&gt;');
  const input = { value, checkValidity: jest.fn().mockReturnValueOnce(false).mockReturnValue(true) };
  const element = { querySelector: key => key.endsWith('roll') ? input : { value: key.endsWith('wp') ? '40' : '-5' } };
  const resolve = () => config.buttons[0].callback({}, {}, { element });
  await expect(resolve()).rejects.toThrow(/between 1 and 100/);
  expect(complete).not.toHaveBeenCalled();
  await resolve();
  expect(complete).toHaveBeenCalledWith(message, expect.objectContaining({ wp: 40, modifier: -5, manual }));
});

it('prevents double clicks during the Force prompt and re-enables after cancellation', async () => {
  let finish;
  const prompt = jest.spyOn(ForceChannel, 'prompt').mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  Buttons._registerForceChannelButton(html, message);
  const press = button.addEventListener.mock.calls[0][1];
  const first = press();
  expect(button.disabled).toBe(true);
  await press();
  expect(prompt).toHaveBeenCalledTimes(1);
  finish();
  await first;
  expect(button.disabled).toBe(false);
  flags.forceChannelUsed = true;
  Buttons._registerForceChannelButton(html, message);
  expect(button.disabled).toBe(true);
  expect(button.addEventListener).toHaveBeenCalledTimes(1);
});

describe('Force prompt transport and document access', () => {
  beforeEach(() => {
    flags.forceChannel = { attackerId: 'a', targetId: 'b', location: 'Left Leg' };
  });

  it.each(['used', 'missing hit', 'missing source', 'deleted token', 'no ownership', 'missing rating', 'no authority'])(
    'avoids opening a prompt or sending a request for %s', async scenario => {
      if (scenario === 'used') flags.forceChannelUsed = true;
      if (scenario === 'missing hit') delete flags.forceChannel;
      if (scenario === 'missing source') game.actors.delete('a');
      if (scenario === 'deleted token') flags.forceChannel.tokenInfo = { sceneId: 's', tokenId: 't' };
      if (scenario === 'no ownership') actor.isOwner = false;
      if (scenario === 'missing rating') actor.system = {};
      if (scenario === 'no authority') game.users.activeGM = null;
      await ForceChannel.prompt(message);
      expect(wait).not.toHaveBeenCalled();
      expect(ChatMessage.create).not.toHaveBeenCalled();
      if (scenario !== 'used') expect(ui.notifications.warn).toHaveBeenCalled();
    }
  );

  it('forwards the choices privately without sending a replacement hit or target', async () => {
    flags.forceChannel.attackerUuid = 'Actor.a';
    const values = ['unfettered', true, '-10', '5'];
    wait.mockImplementationOnce(({ buttons }) => buttons[0].callback({}, {}, {
      element: { querySelector: () => ({ get checked() { return this.value; }, value: values.shift() }) }
    }));
    await ForceChannel.prompt(message);
    expect(fromUuid).toHaveBeenCalledWith('Actor.a');
    expect(ChatMessage.create.mock.calls[0][0]).toMatchObject({
      whisper: ['gm'], flags: { deathwatch: { forceChannelRequest: {
        messageId: 'card', powerLevel: 'unfettered', usePsyRatingBonus: true, focusModifier: -10, defenderModifier: 5
      } } }
    });
  });

  it.each([{ messageId: 7 }, { powerLevel: '__proto__' }, { usePsyRatingBonus: 'false' },
    { focusModifier: 1.5 }, { defenderModifier: -61 }])('rejects invalid message data %j before lookup', async overrides => {
    game.messages = { get: jest.fn() };
    await ForceChannel.resolve({ messageId: message.id, powerLevel: 'fettered', ...overrides }, game.user);
    expect(game.messages.get).not.toHaveBeenCalled();
  });

  it('releases an in-flight reservation after the document write fails and blocks a concurrent duplicate', async () => {
    game.user.isGM = true;
    game.messages = new Map([[message.id, message]]);
    message.update = jest.fn().mockRejectedValue(new Error('Lock lost'));
    const request = { messageId: message.id, powerLevel: 'fettered' };
    const first = ForceChannel.resolve(request, game.user);
    await ForceChannel.resolve(request, game.user);
    await expect(first).rejects.toThrow('Lock lost');
    expect(message.update).toHaveBeenCalledTimes(1);
    await expect(ForceChannel.resolve(request, game.user)).rejects.toThrow('Lock lost');
    expect(message.update).toHaveBeenCalledTimes(2);
    expect(Roll).not.toHaveBeenCalled();
  });
});

describe('Damage request lifecycle', () => {
  const hooks = {};
  let originalHooks, originalDocument;
  beforeEach(() => {
    originalHooks = global.Hooks;
    originalDocument = global.document;
    global.Hooks = { on: (key, fn) => { hooks[key] = fn; } };
    DamageCardActions.register();
  });

  afterEach(() => {
    if (originalHooks) global.Hooks = originalHooks;
    else delete global.Hooks;
    if (originalDocument) global.document = originalDocument;
    else delete global.document;
  });

  it('refreshes only recorded damage cards when a GM connects', () => {
    const render = jest.spyOn(DamageCardActions, 'render').mockImplementation(() => {});
    const cards = ['gone', 'text', 'card'].map(messageId => ({ dataset: { messageId } }));
    global.document = { querySelectorAll: () => cards };
    flags.damageCard = { hits: [] };
    game.messages = new Map([['text', { getFlag: () => null }], ['card', message]]);
    hooks.userConnected({ isGM: false });
    expect(render).not.toHaveBeenCalled();
    hooks.userConnected({ isGM: true });
    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith(message, cards[2]);
  });

  it('rejects missing flags, a different active GM and requests addressed elsewhere', async () => {
    const request = { getFlag: () => flags.damageCardRequest, delete: jest.fn(), whisper: ['player'] };
    const deliver = () => hooks.createChatMessage(request, {}, 'p');
    await deliver();
    flags.damageCardRequest = { messageId: 'card', index: 0 };
    await deliver();
    game.users.activeGM = game.user;
    request.whisper = [];
    await deliver();
    expect(request.delete).not.toHaveBeenCalled();
    expect(damage).not.toHaveBeenCalled();
  });
});

describe('Chat roll dialogs', () => {
  const originalRoll = global.Roll;
  let roll;
  beforeEach(() => {
    actor.name = '<Scout>';
    actor.setCondition = jest.fn();
    roll = { toMessage: jest.fn() };
    global.Roll = jest.fn(() => ({ evaluate: async () => roll }));
    game.settings = { get: jest.fn(() => 'selfroll') };
    button.dataset = { actorId: actor.id, leaderId: actor.id };
  });
  afterEach(() => { global.Roll = originalRoll; });

  async function open(register) {
    register.call(Buttons, html);
    await button.addEventListener.mock.calls[0][1]({ currentTarget: button });
    return wait.mock.calls[0][0];
  }

  // Deathwatch Core Rulebook pp. 203, 260. Hard Agility, with the dialog's situational adjustment.
  it.each([['', 20, true], ['bad', 21, false], ['10', 30, true], ['-10', 11, false]])(
    'extinguish input "%s" and roll %i publishes the result and removes fire only on success', async (value, total, success) => {
      actor.system.characteristics = { ag: { value: 40 } };
      roll.total = total;
      const config = await open(Buttons._registerExtinguishButton);
      expect(config.content).toContain('&lt;Scout&gt;');
      expect(actor.setCondition).not.toHaveBeenCalled();
      await config.buttons[0].callback({}, {}, { element: { querySelector: () => ({ value }) } });
      expect(actor.setCondition).toHaveBeenCalledTimes(success ? 1 : 0);
      if (success) expect(actor.setCondition).toHaveBeenCalledWith('on-fire', false);
      expect(roll.toMessage).toHaveBeenCalledWith(expect.objectContaining({
        rollMode: 'selfroll', flavor: expect.stringContaining('&lt;Scout&gt;')
      }));
    }
  );

  // Core pp. 203, 212, Cohesion Damage. Command or Fellowship can avert the loss.
  it.each([[50, 35, 50, true], [35, 50, 50, true], [35, 50, 51, false]])(
    'rallies with Command %i or Fellowship %i at roll %i', async (command, fs, total, succeeds) => {
      const pool = { value: 2, max: 5 };
      game.settings.get.mockImplementation((_, key) => key === 'cohesion' ? pool : false);
      game.settings.set = jest.fn(async (_, key, value) => { if (key === 'cohesion') Object.assign(pool, value); });
      actor.system.skills = { command: { total: command } };
      actor.system.characteristics = { fs: { value: fs } };
      roll.total = total;
      Buttons._registerCohesionRallyButton(html);
      await button.addEventListener.mock.calls[0][1]({ currentTarget: button });
      expect(pool.value).toBe(succeeds ? 2 : 1);
      expect(roll.toMessage).toHaveBeenCalledWith(expect.objectContaining({
        flavor: expect.stringContaining(succeeds ? 'Rally Successful' : 'Rally Failed')
      }));
    }
  );

  it.each(['22', ''])('dispatches opposition input "%s" through the correct chat route', async manual => {
    const resolve = jest.spyOn(PsychicCombatHelper, 'resolveOpposedTest').mockReturnValue({});
    jest.spyOn(PsychicCombatHelper, 'buildOpposedResultMessage').mockReturnValue('Opposition');
    button.dataset = { powerName: 'Power', psykerDos: '4', targetWp: '45', targetId: actor.id };
    roll.total = 77;
    const config = await open(Buttons._registerPsychicOpposeButton);
    const values = { '#opposeTargetWP': '45', '#opposeMiscMod': '-5', '#opposeManualRoll': manual };
    await config.buttons[0].callback({}, {}, { element: { querySelector: key => ({ value: values[key] }) } });
    expect(resolve).toHaveBeenCalledWith(4, 45, manual ? 22 : 77, -5);
    expect(Roll).toHaveBeenCalledTimes(manual ? 0 : 1);
    if (manual) expect(ChatMessage.create).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining('Manual roll: 22') }));
    else expect(roll.toMessage).toHaveBeenCalledWith(expect.objectContaining({ flavor: 'Opposition', rollMode: 'selfroll' }));
  });
});
