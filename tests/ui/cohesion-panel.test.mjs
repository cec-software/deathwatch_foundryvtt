import { jest } from '@jest/globals';
import { CohesionPanel } from '../../src/module/ui/cohesion-panel.mjs';
import { CohesionHelper } from '../../src/module/helpers/cohesion.mjs';

const { DialogV2 } = foundry.applications.api;
const previous = { ...game };
const initialGM = game.user.isGM;
const marine = (id, mode, isOwner) => new Actor({
  id, name: 'Brother ' + id, type: 'character', isOwner, update: jest.fn(),
  system: { mode, rank: 1, characteristics: { fs: { value: 36 } }, skills: { command: { trained: true } } }
});

describe('Kill-team panel and Cohesion chat', () => {
  let panel, leader, ally, settings, ability;
  const act = (name, dataset = {}) => CohesionPanel.DEFAULT_OPTIONS.actions[name].call(panel, {}, { dataset });
  const submit = values => DialogV2.prompt.mockImplementationOnce(({ ok }) => {
    const elements = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));
    return ok.callback({}, { form: { elements } });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    panel = new CohesionPanel();
    leader = marine('one', 'squad', true);
    ally = marine('two', undefined, false);
    game.ready = true;
    game.user.isGM = true;
    game.actors = [leader, ally, { type: 'enemy', name: 'Enemy' }];
    game.actors.get = id => game.actors.find(actor => actor.id === id);
    game.socket = { emit: jest.fn() };
    settings = {
      squadLeader: leader.id, cohesion: { value: 4, max: 6 }, cohesionModifier: 0,
      activeSquadAbilities: [{ initiatorId: 'two', abilityName: 'Cover', sustained: true }]
    };
    game.settings.get.mockImplementation((scope, key) => settings[key]);
    game.settings.set.mockImplementation(async (scope, key, value) => { settings[key] = value; });
    ability = { id: 'a', name: 'Signal', system: { sustained: true, cohesionCost: 2, effect: 'Move together' } };
  });

  afterEach(() => {
    jest.restoreAllMocks();
    game.settings.get.mockReset();
    game.settings.set.mockReset();
    game.user.isGM = initialGM;
    DialogV2.prompt.mockReset().mockResolvedValue(null);
    Roll.mockReset();
    for (const key of ['ready', 'actors', 'socket']) {
      if (key in previous) game[key] = previous[key];
      else delete game[key];
    }
  });

  it.each([true, false])('filters actors and derives controls for isGM=%s', async gm => {
    game.user.isGM = gm;
    settings.activeSquadAbilities.push({ initiatorId: 'one' });
    const view = await panel._prepareContext({});
    expect(view.leaderName).toBe(leader.name);
    expect(view.characters.map(a => [a.id, a.mode, a.canToggle])).toEqual([
      ['one', 'squad', true], ['two', 'solo', gm]
    ]);
    expect(view.activeAbilities.map(a => a.canDeactivate)).toEqual([gm, true]);
    expect(settings.activeSquadAbilities[0]).not.toHaveProperty('canDeactivate');
  });

  it('renders a fresh world and warns before recalculating without a leader', async () => {
    delete settings.squadLeader;
    delete settings.activeSquadAbilities;
    expect(await panel._prepareContext({})).toMatchObject({ leaderName: 'None', activeAbilities: [] });
    await act('recalculate');
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('leader'));
    expect(DialogV2.prompt).not.toHaveBeenCalled();
  });

  it('renders and closes the same panel on successive toolbar clicks', () => {
    const singleton = CohesionPanel.getInstance();
    const render = jest.spyOn(singleton, 'render');
    const close = jest.spyOn(singleton, 'close');
    CohesionPanel.toggle();
    expect(render).toHaveBeenCalledWith(true);
    Object.defineProperty(singleton, 'rendered', { value: true, configurable: true });
    try {
      CohesionPanel.toggle();
      expect(close).toHaveBeenCalledTimes(1);
    } finally {
      delete singleton.rendered;
    }
  });

  it.each(['edit', 'recalculate', 'setLeader', 'challenge'])('cancelling %s preserves world state', async action => {
    ally.isOwner = true;
    DialogV2.prompt.mockResolvedValueOnce(null);
    await act(action);
    expect(DialogV2.prompt).toHaveBeenCalledTimes(1);
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(Roll).not.toHaveBeenCalled();
  });

  it.each([['9', '5', 5], ['invalid', '5', 0], ['2', '8', 2]])(
    'parses current %s and configured maximum %s together', async (cohesionValue, cohesionMax, value) => {
      submit({ cohesionValue, cohesionMax });
      await act('edit');
      expect(settings.cohesion).toEqual({ value, max: Number(cohesionMax) });
    }
  );

  // Deathwatch Core Rulebook p. 212, Table 7-8 and the Fellowship 3 / trained Command example.
  it('sets the new leader and fills the starting pool using their Command skill', async () => {
    ally.name = '<Ally>';
    submit({ leaderId: ally.id });
    await act('setLeader');
    const { content } = DialogV2.prompt.mock.calls[0][0];
    expect(content).toContain('&lt;Ally&gt;');
    expect(content).not.toContain('Enemy');
    expect(settings.squadLeader).toBe(ally.id);
    expect(settings.cohesion).toEqual({ value: 4, max: 4 });
  });

  it.each([['-1', 3], ['bad', 4]])('recalculates with GM input %s and clamps the displayed pool', async (gmModifier, max) => {
    submit({ gmModifier });
    await act('recalculate');
    expect(settings.cohesionModifier).toBe(max - 4);
    expect(settings.cohesion).toEqual({ value: max, max });
  });

  it('warns instead of opening an empty selector', async () => {
    game.actors = [];
    await act('setLeader');
    await act('challenge');
    expect(ui.notifications.warn).toHaveBeenCalledTimes(2);
    expect(DialogV2.prompt).not.toHaveBeenCalled();
  });

  // Core p. 212, Cohesion Challenges (1d10, equality succeeds).
  it.each([[4, 'PASSED', false], [5, 'FAILED', true]])('announces a roll of %i against four', async (total, status, choose) => {
    if (choose) {
      ally.isOwner = true;
      submit({ actorId: ally.id });
    }
    const roll = { total, toMessage: jest.fn() };
    Roll.mockImplementationOnce(() => ({ evaluate: async () => roll }));
    await act('challenge');
    expect(Roll).toHaveBeenCalledWith('1d10');
    expect(roll.toMessage).toHaveBeenCalledWith(expect.objectContaining({
      flavor: expect.stringContaining(status)
    }));
    expect(roll.toMessage.mock.calls[0][0].flavor).toContain(choose ? ally.name : leader.name);
    expect(game.settings.set).not.toHaveBeenCalled();
  });

  it('posts recovery and loss only when the displayed pool changes', async () => {
    await act('recover');
    expect(settings.cohesion.value).toBe(5);
    await act('lose');
    expect(settings.cohesion.value).toBe(4);
    settings.cohesion.value = 0;
    await act('lose');
    expect(ChatMessage.create).toHaveBeenCalledTimes(2);
    expect(game.settings.set).toHaveBeenCalledTimes(2);
    expect(ui.notifications.info).toHaveBeenCalled();
  });

  // Core pp. 213-214, Squad Mode; Living Errata v1.1 p. 4.
  it('blocks entry at zero and announces entry once a point is available', async () => {
    settings.cohesion.value = 0;
    await act('toggleMode', { actorId: ally.id });
    expect(ally.update).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalled();
    settings.cohesion.value = 1;
    await act('toggleMode', { actorId: ally.id });
    expect(ally.update).toHaveBeenCalledWith({ 'system.mode': 'squad' });
    expect(ChatMessage.create).toHaveBeenCalledTimes(1);
  });

  it('ignores unavailable and deleted actors', async () => {
    game.ready = false;
    await act('toggleMode', { actorId: leader.id });
    game.ready = true;
    await act('toggleMode', { actorId: 'missing' });
    expect(leader.update).not.toHaveBeenCalled();
    expect(ChatMessage.create).not.toHaveBeenCalled();
  });

  it('leaving squad mode removes only the departing initiator’s abilities', async () => {
    settings.activeSquadAbilities.push({ initiatorId: leader.id });
    await act('toggleMode', { actorId: leader.id });
    expect(leader.update).toHaveBeenCalledWith({ 'system.mode': 'solo' });
    expect(settings.activeSquadAbilities).toEqual([expect.objectContaining({ initiatorId: ally.id })]);
  });

  it('clears sustained effects when dropping squad characters, leaving other actors alone', async () => {
    settings.cohesion.value = 0;
    await CohesionPanel.dropAllToSoloMode();
    expect(leader.update).toHaveBeenCalledWith({ 'system.mode': 'solo' });
    expect(ally.update).not.toHaveBeenCalled();
    expect(settings.activeSquadAbilities).toEqual([]);
    expect(ChatMessage.create).toHaveBeenCalledTimes(1);
  });

  // Living Errata v1.1 PDF p. 5, Using Squad Mode Abilities.
  it.each([['solo', 4], ['squad', 1]])('rejects activation in %s at %i points', async (mode, value) => {
    leader.system.mode = mode;
    settings.cohesion.value = value;
    await CohesionPanel.activateSquadAbility(leader, ability);
    expect(ui.notifications.warn).toHaveBeenCalled();
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(ChatMessage.create).not.toHaveBeenCalled();
  });

  it.each([true, false])('charges the exact available cost and tracks sustained=%s', async sustained => {
    settings.cohesion.value = 2;
    ability.system.sustained = sustained;
    await CohesionPanel.activateSquadAbility(leader, ability);
    expect(settings.cohesion).toEqual({ value: 0, max: 6 });
    expect(settings.activeSquadAbilities.map(a => a.initiatorId)).toEqual(sustained ? ['two', 'one'] : ['two']);
    expect(ChatMessage.create).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining('Move together') }));
  });

  it('delegates both player requests without writing world settings', async () => {
    game.user.isGM = false;
    await CohesionPanel.activateSquadAbility(leader, ability);
    await act('deactivateAbility', { index: '0' });
    expect(game.socket.emit.mock.calls).toEqual([
      ['system.deathwatch', { type: 'activateSquadAbility', actorId: 'one', abilityId: 'a' }],
      ['system.deathwatch', { type: 'deactivateSquadAbility', index: 0 }]
    ]);
    expect(game.settings.set).not.toHaveBeenCalled();
  });

  it('ignores stale indices and announces the selected deactivation once', async () => {
    for (const index of ['-1', '1', '0']) await act('deactivateAbility', { index });
    expect(settings.activeSquadAbilities).toEqual([]);
    expect(game.settings.set).toHaveBeenCalledTimes(1);
    expect(ChatMessage.create).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining('Cover') }));
  });

  it('offers the leader a rally before applying damage, then suppresses duplicate prompts', async () => {
    await CohesionHelper.handleCohesionDamage('Enemy fire');
    expect(ChatMessage.create.mock.calls[0][0].content).toContain(leader.name);
    expect(settings.cohesion.value).toBe(4);
    await CohesionHelper.applyCohesionDamage(1);
    expect(settings.cohesionDamageThisRound).toBe(true);
    expect(settings.cohesion.value).toBe(3);
    await CohesionHelper.handleCohesionDamage('Repeat');
    settings.cohesion.value = 0;
    settings.cohesionDamageThisRound = false;
    await CohesionHelper.handleCohesionDamage('Empty');
    expect(ChatMessage.create).toHaveBeenCalledTimes(1);
  });

  it.each([['recover', 6], ['lose', 0]])('leaves the displayed pool unchanged at the %s UI limit', async (action, value) => {
    settings.cohesion.value = value;
    await act(action);
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(ChatMessage.create).not.toHaveBeenCalled();
    expect(ui.notifications.info).toHaveBeenCalled();
  });

  it('does not announce a mode change or rerender if the actor write is rejected', async () => {
    const render = jest.spyOn(panel, 'render');
    ally.update.mockRejectedValueOnce(new Error('Not the owner'));
    await expect(act('toggleMode', { actorId: ally.id })).rejects.toThrow('Not the owner');
    expect(render).not.toHaveBeenCalled();
    expect(ChatMessage.create).not.toHaveBeenCalled();
  });

  it('deducts no resources and adds no effect after a refused settings write', async () => {
    game.settings.set.mockRejectedValueOnce(new Error('No longer GM'));
    await expect(CohesionPanel.activateSquadAbility(leader, ability)).rejects.toThrow('No longer GM');
    expect(settings.cohesion.value).toBe(4);
    expect(settings.activeSquadAbilities).toHaveLength(1);
    expect(ChatMessage.create).not.toHaveBeenCalled();
  });

  it('escapes the existing initiator?s name when warning about a conflicting sustained ability', async () => {
    leader.name = '<Leader>';
    settings.activeSquadAbilities = [{ initiatorId: leader.id, sustained: true }];
    await CohesionPanel.activateSquadAbility(leader, ability);
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('&lt;Leader&gt;'));
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(ChatMessage.create).not.toHaveBeenCalled();
  });

  it('ignores a mode cleanup before ready and when all actors are already solo', async () => {
    game.ready = false;
    await CohesionPanel.dropAllToSoloMode();
    expect(leader.update).not.toHaveBeenCalled();
    leader.system.mode = 'solo';
    game.ready = true;
    await CohesionPanel.dropAllToSoloMode();
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(ChatMessage.create).not.toHaveBeenCalled();
  });

  it('centers the panel against the current viewport after first render', () => {
    const old = global.window;
    global.window = { innerWidth: 1000 };
    panel.setPosition = jest.fn();
    try {
      panel._onFirstRender({}, {});
      expect(panel.setPosition).toHaveBeenCalledWith({ left: 390, top: 10 });
    } finally {
      if (old) global.window = old;
      else delete global.window;
    }
  });
});
