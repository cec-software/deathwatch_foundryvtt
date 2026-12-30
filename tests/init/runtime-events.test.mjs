import { jest } from '@jest/globals';
import { ReadyHook } from '../../src/module/init/ready-hook.mjs';
import { InitHooks } from '../../src/module/init/hooks.mjs';
import { SettingsRegistrar } from '../../src/module/init/settings.mjs';
import { ForceChannel } from '../../src/module/helpers/combat/force-channel.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { RollExecutor } from '../../src/module/helpers/roll-executor.mjs';
import { SocketHandler, handleFlameDodgePrompt } from '../../src/module/init/socket.mjs';
import { CohesionPanel } from '../../src/module/ui/cohesion-panel.mjs';
import { InitiativeHelper } from '../../src/module/helpers/initiative.mjs';
import { Logger } from '../../src/module/helpers/logger.mjs';

const originalGame = game;
const globals = { Hooks: global.Hooks, Combat: global.Combat, fromUuid: global.fromUuid };
let events, dispatch, actor;

beforeEach(() => {
  jest.clearAllMocks();
  events = {};
  global.Hooks = { on: (key, fn) => (events[key] ??= []).push(fn) };
  global.Combat = class {};
  global.fromUuid = jest.fn();
  actor = { id: 'a', type: 'enemy', update: jest.fn(), items: new Map(), system: {
    receiveDamage: jest.fn(), receiveBatchDamage: jest.fn()
  } };
  global.game = {
    ...originalGame, user: { id: 'gm', isGM: true }, users: { activeGM: { id: 'gm' } },
    actors: new Map([[actor.id, actor]]), folders: [], scenes: new Map(),
    socket: { on: jest.fn((channel, listener) => { dispatch = listener; }) },
    settings: { get: jest.fn(), set: jest.fn(), register: jest.fn(), registerMenu: jest.fn() }
  };
});

afterEach(() => {
  jest.restoreAllMocks();
  global.game = originalGame;
  for (const [name, value] of Object.entries(globals)) {
    if (value === undefined) delete global[name];
    else global[name] = value;
  }
});

describe('World registration', () => {
  it.each([[true, null], [true, { sort: 'name' }], [true, { skipDefeated: false }], [false, null]])(
    'preserves configured combat tracker preferences on repeated ready calls (GM %s, config %j)', async (gm, config) => {
      game.user.isGM = gm;
      game.settings.get.mockReturnValue(config);
      game.settings.set.mockImplementation(async (_, key, next) => game.settings.get.mockReturnValue(next));
      await ReadyHook._configureCombatTracker();
      await ReadyHook._configureCombatTracker();
      if (gm && config?.skipDefeated === undefined) {
        expect(game.settings.set).toHaveBeenCalledTimes(1);
        expect(game.settings.set).toHaveBeenCalledWith('core', 'combatTrackerConfig', { ...config, skipDefeated: true });
      } else expect(game.settings.set).not.toHaveBeenCalled();
    }
  );

  it('leaves non-item hotbar drops to Foundry', async () => {
    await ReadyHook._registerHotbarHook();
    expect(events.hotbarDrop[0]({}, { type: 'Actor' }, 2)).toBeUndefined();
    expect(events.hotbarDrop).toHaveLength(1);
  });

  it('registers distinct world and client options and reloads logging on either client change', () => {
    const init = jest.spyOn(Logger, 'init').mockImplementation(() => {});
    SettingsRegistrar.register();
    const entries = game.settings.register.mock.calls.map(([scope, key, options]) => [scope + '.' + key, options]);
    const options = Object.fromEntries(entries);
    expect(Object.keys(options)).toHaveLength(entries.length);
    expect(options['deathwatch.cohesion']).toMatchObject({ scope: 'world', default: { value: 0, max: 0 }, config: false });
    expect(options['deathwatch.restrictApplyDamageButton']).toMatchObject({ scope: 'world', default: true });
    expect(options['deathwatch.logLevel']).toMatchObject({ scope: 'client', default: 'INFO' });
    expect(options['deathwatch.enabledLogCategories']).toMatchObject({ scope: 'client', default: [] });
    options['deathwatch.logLevel'].onChange('WARN');
    options['deathwatch.enabledLogCategories'].onChange(['combat']);
    expect(init).toHaveBeenCalledTimes(2);
    expect(game.settings.registerMenu).toHaveBeenCalledWith('deathwatch', 'ammoFamilies', expect.objectContaining({ restricted: true }));
  });

  it.each(['enemy', 'horde'])('creates the Enemies folder once and reuses it for a local %s', async type => {
    InitHooks._registerActorHooks();
    const [create] = events.createActor;
    actor.type = type;
    await create(actor, {}, 'gm');
    expect(Folder.create).toHaveBeenCalledWith({ name: 'Enemies', type: 'Actor', parent: null });
    expect(actor.update).toHaveBeenCalledWith({ folder: 'folder-enemies' });
    game.folders.push({ name: 'Enemies', type: 'Actor', id: 'existing' });
    await create({ ...actor, id: 'other' }, {}, 'gm');
    expect(actor.update).toHaveBeenLastCalledWith({ folder: 'existing' });
    expect(Folder.create).toHaveBeenCalledTimes(1);
  });

  it.each([['enemy', null, 'other'], ['character', null, 'gm'], ['horde', 'custom', 'gm']])(
    'respects creator and folder ownership for %s in %s by %s', async (type, folder, user) => {
      InitHooks._registerActorHooks();
      await events.createActor[0]({ ...actor, type, folder }, {}, user);
      expect(actor.update).not.toHaveBeenCalled();
      expect(Folder.create).not.toHaveBeenCalled();
    }
  );

  it('syncs renamed unlinked tokens without overwriting linked token names', () => {
    InitHooks._registerActorHooks();
    const tokens = [true, false].map(actorLink => ({ document: { actorLink, update: jest.fn() } }));
    actor.getActiveTokens = jest.fn(() => tokens);
    const rename = events.updateActor[1];
    rename(actor, { system: {} });
    expect(actor.getActiveTokens).not.toHaveBeenCalled();
    rename(actor, { name: 'Sentinel' });
    expect(tokens[0].document.update).not.toHaveBeenCalled();
    expect(tokens[1].document.update).toHaveBeenCalledWith({ name: 'Sentinel' });
  });

  it('limits the fire prompt to GM turns and resets the round flag only at round changes', async () => {
    InitHooks._registerCombatHooks();
    const [update] = events.updateCombat;
    actor.name = '<Sentinel>';
    actor.hasCondition = jest.fn(() => true);
    const combat = { combatants: new Map([['id', { actor }]]), current: { combatantId: 'id' } };
    const dialog = foundry.applications.api.DialogV2.wait;
    game.user.isGM = false;
    await update(combat, { round: 1 });
    game.user.isGM = true;
    await update(combat, { started: true });
    expect(dialog).not.toHaveBeenCalled();
    await update(combat, { turn: 0 });
    expect(dialog.mock.calls[0][0].content).toContain('&lt;Sentinel&gt;');
    expect(game.settings.set).not.toHaveBeenCalled();
    combat.combatants.clear();
    await update(combat, { round: 2 });
    expect(game.settings.set).toHaveBeenCalledWith('deathwatch', 'cohesionDamageThisRound', false);
    expect(dialog).toHaveBeenCalledTimes(1);
  });

  it('exposes one panel toggle alongside existing token tools and tolerates missing controls', () => {
    InitHooks._registerSceneControlHooks();
    const toggle = jest.spyOn(CohesionPanel, 'toggle').mockImplementation(() => {});
    const tools = { select: { name: 'select' } };
    const [add] = events.getSceneControlButtons;
    add({});
    add({ tokens: { tools } });
    add({ tokens: { tools } });
    expect(Object.keys(tools)).toEqual(['select', 'cohesionPanel']);
    tools.cohesionPanel.onChange();
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it('skips missing, foreign and cancelled initiative rolls and publishes the owned result', async () => {
    InitHooks._registerInitiativeOverride();
    const dialog = jest.spyOn(InitiativeHelper, 'rollInitiativeDialog')
      .mockResolvedValueOnce(null).mockResolvedValueOnce('1d10+2');
    const combat = new Combat();
    actor.getRollData = () => ({ bonus: 2 });
    const owned = { actor, name: '<Scout>', isOwner: true };
    combat.combatants = new Map([['foreign', { isOwner: false }], ['mine', owned]]);
    combat.updateEmbeddedDocuments = jest.fn();
    const roll = { total: 8, evaluate: jest.fn(), toMessage: jest.fn() };
    Roll.mockImplementationOnce(() => roll);
    await combat.rollInitiative(['missing', 'foreign', 'mine']);
    expect(combat.updateEmbeddedDocuments).not.toHaveBeenCalled();
    expect(await combat.rollInitiative('mine')).toBe(combat);
    expect(dialog).toHaveBeenCalledTimes(2);
    expect(Roll).toHaveBeenCalledWith('1d10+2', { bonus: 2 });
    expect(combat.updateEmbeddedDocuments).toHaveBeenCalledWith('Combatant', [{ _id: 'mine', initiative: 8 }]);
    expect(roll.toMessage).toHaveBeenCalledWith(expect.objectContaining({ flavor: expect.stringContaining('&lt;Scout&gt;') }));
  });
});

describe('System socket', () => {
  beforeEach(() => {
    game.deathwatch = {};
    SocketHandler.initialize();
  });

  it('binds one listener and ignores unsupported messages and deleted abilities', async () => {
    expect(game.deathwatch.socket).toBe('system.deathwatch');
    expect(game.socket.on).toHaveBeenCalledTimes(1);
    const activate = jest.spyOn(CohesionPanel, 'activateSquadAbility').mockResolvedValue();
    await dispatch({ type: 'unknown' });
    await dispatch({ type: 'activateSquadAbility', actorId: 'a', abilityId: 'missing' });
    expect(activate).not.toHaveBeenCalled();
    const ability = { id: 'b' };
    actor.items.set('b', ability);
    await dispatch({ type: 'activateSquadAbility', actorId: 'a', abilityId: 'b' });
    expect(activate).toHaveBeenCalledWith(actor, ability);
    expect(game.settings.set).not.toHaveBeenCalled();
  });

  it('removes only an in-range ability and announces it once', async () => {
    game.settings.get.mockReturnValue([{ abilityName: 'Cover' }]);
    for (const index of [-1, 1, 0]) await dispatch({ type: 'deactivateSquadAbility', index });
    expect(game.settings.set).toHaveBeenCalledTimes(1);
    expect(game.settings.set).toHaveBeenCalledWith('deathwatch', 'activeSquadAbilities', []);
    expect(ChatMessage.create).toHaveBeenCalledWith({ content: expect.stringContaining('Cover') });
  });

  it.each([[false, 'gm'], [true, 'other']])('ignores damage on GM=%s with active user %s', async (gm, active) => {
    game.user.isGM = gm;
    game.users.activeGM.id = active;
    actor.type = 'horde';
    await dispatch({ type: 'applyActorDamage', actorId: 'a', damageOptions: { damage: 1 } });
    await dispatch({ type: 'applyHordeBatchDamage', actorId: 'a', hits: [] });
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
    expect(actor.system.receiveBatchDamage).not.toHaveBeenCalled();
  });

  it('strips untrusted bypass flags and never redirects a deleted synthetic target to its base actor', async () => {
    const data = { type: 'applyActorDamage', actorId: 'a', damageOptions: { damage: 7, ignoresArmourAndToughness: true } };
    await dispatch(data);
    expect(actor.system.receiveDamage).toHaveBeenCalledWith({ damage: 7, ignoresArmourAndToughness: false });
    const tokenInfo = { sceneId: 'scene', tokenId: 'token' };
    const synthetic = { system: { receiveDamage: jest.fn() } };
    await dispatch({ ...data, damageOptions: { tokenInfo } });
    game.scenes.set('scene', { tokens: new Map([['token', { actor: synthetic }]]) });
    await dispatch({ ...data, damageOptions: { tokenInfo } });
    expect(actor.system.receiveDamage).toHaveBeenCalledTimes(1);
    expect(synthetic.system.receiveDamage).toHaveBeenCalledWith({ tokenInfo, ignoresArmourAndToughness: false });
  });

  it('routes the intact batch and chat metadata only to a resolved Horde', async () => {
    const data = { type: 'applyHordeBatchDamage', actorId: 'a', hits: [{ damage: 12, stormOfIron: true }], combatId: 'fight', chat: { title: 'Burst' } };
    await dispatch(data);
    expect(actor.system.receiveBatchDamage).not.toHaveBeenCalled();
    actor.type = 'horde';
    const token = { actor };
    fromUuid.mockResolvedValueOnce(null).mockResolvedValueOnce(token);
    await dispatch({ ...data, tokenUuid: 'missing' });
    await dispatch({ ...data, tokenUuid: 'Token.t' });
    expect(actor.system.receiveBatchDamage).toHaveBeenCalledTimes(1);
    expect(actor.system.receiveBatchDamage).toHaveBeenCalledWith(data.hits, token, 'fight', data.chat);
  });

  it('updates an open panel for relevant changes and delegates depletion only as GM', () => {
    const panel = { rendered: false, render: jest.fn() };
    jest.spyOn(CohesionPanel, 'getInstance').mockReturnValue(panel);
    const drop = jest.spyOn(CohesionPanel, 'dropAllToSoloMode').mockResolvedValue();
    const [setting] = events.updateSetting;
    const [update] = events.updateActor;
    setting({ key: 'deathwatch.squadLeader' });
    panel.rendered = true;
    setting({ key: 'deathwatch.logLevel' });
    update(actor, { system: { mode: 'solo' } });
    expect(panel.render).not.toHaveBeenCalled();
    game.settings.get.mockReturnValue({ value: 0 });
    game.user.isGM = false;
    setting({ key: 'deathwatch.cohesion' });
    expect(drop).not.toHaveBeenCalled();
    game.user.isGM = true;
    setting({ key: 'deathwatch.cohesion' });
    update({ type: 'character' }, { system: { mode: 'solo' } });
    expect(drop).toHaveBeenCalledTimes(1);
    expect(panel.render).toHaveBeenCalledTimes(3);
  });
});

describe('Delegated Token Action HUD events', () => {
  let send, skillDialog, characteristicDialog, clearJam;
  beforeEach(() => {
    game.deathwatch = {};
    SocketHandler.initialize();
    actor.items.filter = fn => Array.from(actor.items.values()).filter(fn);
    actor.system.characteristics = { ag: { total: 0 } };
    skillDialog = jest.spyOn(RollExecutor, 'showSkillDialog').mockResolvedValue();
    characteristicDialog = jest.spyOn(RollExecutor, 'showCharacteristicDialog').mockResolvedValue();
    clearJam = jest.spyOn(CombatHelper, 'clearJam').mockResolvedValue();
    send = encodedValue => dispatch({ type: 'tah-action', encodedValue, actorId: actor.id });
  });

  it.each(['characteristic|agility', 'characteristic|ag'])('routes %s to the same AG dialog even for zero', async key => {
    await send(key);
    expect(characteristicDialog).toHaveBeenCalledWith(actor, 'ag', 'Agility', { total: 0, value: 0 });
  });

  it.each(['malformed', 'characteristic|__proto__', 'characteristic|wil', 'skill|removed',
    'combat-action|unjam', 'combat-action|unjam|missing', 'weapon|deleted|attack'])(
    'silently ignores stale or unknown requests %s', async key => {
      await send(key);
      expect(skillDialog).not.toHaveBeenCalled();
      expect(characteristicDialog).not.toHaveBeenCalled();
      expect(clearJam).not.toHaveBeenCalled();
    }
  );

  it('routes a recorded legacy skill row with its custom target and label', async () => {
    const skill = { key: 'local', label: 'Chapter lore', total: 37 };
    actor.system.skills = [{ key: 'other' }, skill];
    await send('skill|local');
    expect(skillDialog).toHaveBeenCalledWith(actor, skill, 'Chapter lore', 37);
  });

  it('chooses the specified jammed weapon and falls back to the first only if no id was sent', async () => {
    const add = (id, jammed) => actor.items.set(id, { id, type: 'weapon', system: { jammed } });
    add('a', true);
    add('b', true);
    add('c', false);
    await send('combat-action|unjam|c');
    expect(clearJam).not.toHaveBeenCalled();
    await send('combat-action|unjam|b');
    await send('combat-action|unjam');
    expect(clearJam.mock.calls).toEqual([[actor, actor.items.get('b')], [actor, actor.items.get('a')]]);
  });
});

describe('Scene-scoped dodge requests', () => {
  const wait = foundry.applications.api.DialogV2.wait;
  const data = { sceneId: 's', sourceTokenId: 'src', targetTokenId: 'dst', targetName: '<Threat>' };
  beforeEach(() => {
    game.scenes.set('s', { tokens: new Map([['src', {}], ['dst', { actor }]]) });
  });
  it.each(['scene', 'source', 'target', 'actor'])('ignores a deleted %s', async missing => {
    const tokens = game.scenes.get('s').tokens;
    if (missing === 'scene') game.scenes.clear();
    if (missing === 'source') tokens.delete('src');
    if (missing === 'target') tokens.delete('dst');
    if (missing === 'actor') tokens.get('dst').actor = null;
    await handleFlameDodgePrompt(data);
    expect(wait).not.toHaveBeenCalled();
  });
  it.each([[true, 'Flame'], [false, 'Web']])('labels a canIgnite=%s dialog with the current token and escapes its name', async (canIgnite, kind) => {
    actor.system.characteristics = { ag: { value: 39 } };
    await handleFlameDodgePrompt({ ...data, canIgnite });
    const form = wait.mock.calls[0][0];
    expect(form.window.title).toContain(kind);
    expect(form.content).toContain('&lt;Threat&gt;');
    expect(form.content).toContain('AG: 39');
    expect(form.buttons.map(b => b.action)).toEqual(['roll', 'cancel']);
    expect(actor.system.receiveDamage).not.toHaveBeenCalled();
  });
});

describe('Private Force requests', () => {
  let receive, resolve;
  beforeEach(() => {
    SocketHandler.initialize();
    [receive] = events.createChatMessage;
    game.users.get = id => id === 'player' ? { id: 'player' } : undefined;
    resolve = jest.spyOn(ForceChannel, 'resolve').mockResolvedValue();
  });

  it('uses the hook sender even when the payload claims to be the GM', async () => {
    const data = { messageId: 'origin', requester: { id: 'gm' } };
    const message = { whisper: ['gm'], getFlag: (_, key) => key === 'forceChannelRequest' ? data : undefined };
    await receive(message, {}, 'player');
    expect(resolve).toHaveBeenCalledWith(data, { id: 'player' });
  });

  it.each(['player', 'secondary GM', 'public', 'wrong whisper', 'missing flag'])(
    'does not resolve a request as %s or outside the intended whisper', async reason => {
      const request = { getFlag: () => ({ messageId: 'x' }), whisper: ['gm'] };
      if (reason === 'player') game.user.isGM = false;
      if (reason === 'secondary GM') game.users.activeGM = { id: 'other' };
      if (reason === 'public') delete request.whisper;
      if (reason === 'wrong whisper') request.whisper = ['player'];
      if (reason === 'missing flag') request.getFlag = () => undefined;
      await receive(request, {}, 'player');
      expect(resolve).not.toHaveBeenCalled();
    }
  );
});
