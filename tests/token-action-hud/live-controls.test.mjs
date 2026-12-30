import { jest } from '@jest/globals';
import { initializeActionHandler, ActionHandler } from '../../src/module/token-action-hud/action-handler.mjs';
import { initializeRollHandler, RollHandler } from '../../src/module/token-action-hud/roll-handler.mjs';
import { DEFAULT_TAH_SKILLS, TAHSkillSelector } from '../../src/module/token-action-hud/skill-selector.mjs';
import { CategoryLoggingConfig } from '../../src/module/ui/category-logging-config.mjs';
import { RollExecutor } from '../../src/module/helpers/roll-executor.mjs';
import { CombatRouter } from '../../src/module/helpers/combat/combat-router.mjs';
import { initializeSystemManager, SystemManager } from '../../src/module/token-action-hud/system-manager.mjs';
import { handleTAHSocketAction } from '../../src/module/init/socket.mjs';
import { shouldLoadTAH } from '../../src/module/token-action-hud/init.mjs';

const original = game;
const core = { api: {
  SystemManager: class {},
  ActionHandler: class {
    groupHandler = { addGroup: jest.fn() };
    addActions = jest.fn();
  },
  RollHandler: class {}
} };
const weapon = (id, category, extra = {}) => ({
  id, name: id, type: 'weapon', system: { class: category, equipped: true, ...extra }
});
let actor, hud, clicks, router, settings;
const click = value => clicks.handleActionClick({}, value);
const actions = id => hud.addActions.mock.calls.find(([, group]) => group.id === id)?.[0];

beforeEach(() => {
  jest.clearAllMocks();
  settings = { tahSkillList: ['awareness', 'pilot'] };
  router = { executeAttack: jest.fn(), executeDamage: jest.fn() };
  global.game = {
    ...original, user: { isGM: false }, socket: { emit: jest.fn() }, modules: new Map(),
    settings: {
      get: jest.fn((scope, key) => settings[key]),
      set: jest.fn(async (scope, key, value) => { settings[key] = value; })
    },
    deathwatch: { CombatRouter: router, config: { Skills: { awareness: 'Awareness', pilot: 'Pilot' } } }
  };
  const items = [
    weapon('rifle', 'Basic', { loadedAmmo: 'mag', clip: 12 }), weapon('blade', 'Melee'),
    weapon('frag', 'Thrown', { clip: 1 }), weapon('stored', 'Basic', { equipped: false }),
    { type: 'ammunition', id: 'mag', system: { capacity: { value: 0 } } },
    { type: 'psychic-power', id: 'mind', name: 'Probe', system: {} }
  ];
  items.get = id => items.find(entry => entry.id === id);
  actor = {
    id: 'marine', items, isOwner: true, testUserPermission: jest.fn(() => true),
    system: {
      characteristics: { ag: { value: 43, bonus: 4 } },
      skills: {
        awareness: { isBasic: true, trained: true, characteristic: 'ag' },
        pilot: { label: 'Pilot', isBasic: false, trained: true, characteristic: 'ag' },
        omitted: { isBasic: true }
      }
    }
  };
  initializeActionHandler(core);
  initializeRollHandler(core);
  hud = new ActionHandler();
  hud.actors = [actor];
  clicks = new RollHandler();
  clicks.actor = actor;
});

afterEach(() => {
  jest.restoreAllMocks();
  global.game = original;
});

it.each([[false, true, false], [true, undefined, false], [true, false, false], [true, true, true]])(
  'loads the optional HUD with setting %s and module active=%s', (enabled, active, expected) => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    settings.enableTokenActionHUD = enabled;
    if (active !== undefined) game.modules.set('token-action-hud-core', { active });
    expect(shouldLoadTAH()).toBe(expected);
  }
);

it('offers layout groups that the live core handlers can populate and execute', async () => {
  initializeSystemManager(core);
  const manager = new SystemManager();
  const { groups } = await manager.registerDefaults();
  expect(manager.getAvailableRollHandlers()).toEqual({ core: 'Deathwatch' });
  const handler = manager.getActionHandler();
  handler.actors = [actor];
  await handler.buildSystemActions(groups.map(group => group.id));
  const [entries] = handler.addActions.mock.calls.find(([, group]) => group.id === 'weapon-rifle');
  const rolls = manager.getRollHandler('core');
  rolls.actor = actor;
  await rolls.handleActionClick({}, entries[0].encodedValue);
  expect(router.executeAttack).toHaveBeenCalledWith(actor, actor.items.get('rifle'));
});

it('ignores empty token selections and parent group clicks', async () => {
  hud.actors = [];
  await hud.buildSystemActions(['ranged-weapons']);
  await click(undefined);
  expect(hud.addActions).not.toHaveBeenCalled();
  expect(router.executeAttack).not.toHaveBeenCalled();
  expect(ui.notifications.warn).not.toHaveBeenCalled();
});

it('uses the live Core API to group equipped items and route their child actions back to the owner', async () => {
  await hud.buildSystemActions(['ranged-weapons', 'melee-weapons', 'grenades', 'psychic-powers']);
  const groups = hud.groupHandler.addGroup.mock.calls.map(([group, parent]) => [group.id, parent.id]);
  expect(groups).toEqual([
    ['weapon-rifle', 'ranged-weapons'], ['weapon-blade', 'melee-weapons'], ['weapon-frag', 'grenades']
  ]);
  expect(actions('weapon-rifle')[0].info1.text).toBe('0/12');
  for (const id of ['rifle', 'blade', 'frag']) {
    const [attack, damage] = actions('weapon-' + id);
    await click(attack.encodedValue);
    expect(router.executeAttack).toHaveBeenLastCalledWith(actor, actor.items.get(id));
    await click(damage.encodedValue);
    expect(router.executeDamage).toHaveBeenLastCalledWith(actor, actor.items.get(id));
  }
  await click(actions('psychic-powers')[0].encodedValue);
  expect(router.executeDamage).toHaveBeenLastCalledWith(actor, actor.items.get('mind'));
  expect(game.socket.emit).not.toHaveBeenCalled();
});

it('uses the selected skill list and carries displayed labels into roll dialogs', async () => {
  const skill = jest.spyOn(RollExecutor, 'showSkillDialog').mockResolvedValue();
  const characteristic = jest.spyOn(RollExecutor, 'showCharacteristicDialog').mockResolvedValue();
  await hud.buildSystemActions(['basic-skills', 'advanced-skills', 'char-ag']);
  for (const [group, label] of [['basic-skills', 'Awareness'], ['advanced-skills', 'Pilot']]) {
    const entries = actions(group);
    expect(entries.map(a => a.name)).toEqual([label]);
    await click(entries[0].encodedValue);
    expect(skill).toHaveBeenLastCalledWith(actor, actor.system.skills[label.toLowerCase()], label, Number(entries[0].info1.text));
  }
  const [agility] = actions('char-ag');
  await click(agility.encodedValue);
  expect(characteristic).toHaveBeenCalledWith(actor, 'ag', 'Agility', actor.system.characteristics.ag);
});

describe('GM weapon subactions', () => {
  let attack, damage;

  // Keep request generation and execution outside the expected-failure assertion.
  beforeEach(async () => {
    actor.testUserPermission.mockReturnValue(false);
    await click('weapon|rifle|damage');
    expect(game.socket.emit).toHaveBeenCalledTimes(1);
    const [, request] = game.socket.emit.mock.calls[0];
    expect(request.encodedValue).toBe('weapon|rifle|damage');
    game.user.isGM = true;
    game.actors = new Map([[actor.id, actor]]);
    attack = jest.spyOn(CombatRouter, 'executeAttack').mockResolvedValue();
    damage = jest.spyOn(CombatRouter, 'executeDamage').mockResolvedValue();
    await handleTAHSocketAction(request);
  });

  // Remove .failing when the GM socket receiver honors the damage subaction.
  it.failing('preserves a delegated Damage click when the GM receives it', () => {
    expect({ attacks: attack.mock.calls.length, damage: damage.mock.calls.length })
      .toEqual({ attacks: 0, damage: 1 });
  });
});

it('routes non-owner clicks through the world socket and blocks the owner-only unarmed action', async () => {
  const strike = jest.spyOn(CombatRouter, 'executeUnarmedStrike').mockResolvedValue();
  actor.testUserPermission.mockReturnValue(false);
  await click('weapon|rifle|attack');
  await click('unarmed-strike');
  expect(game.socket.emit).toHaveBeenCalledTimes(1);
  expect(game.socket.emit).toHaveBeenCalledWith('system.deathwatch', {
    type: 'tah-action', actorId: actor.id, encodedValue: 'weapon|rifle|attack'
  });
  expect(router.executeAttack).not.toHaveBeenCalled();
  expect(strike).not.toHaveBeenCalled();
  game.user.isGM = true;
  await click('unarmed-strike');
  expect(strike).toHaveBeenCalledWith(actor);
});

it.each(['weapon|missing|attack', 'weapon|rifle|bad', 'skill|gone', 'characteristic|gone', 'psychic-power|gone', 'unknown|id'])(
  'warns and avoids a combat operation for %s', async encoded => {
    await click(encoded);
    expect(ui.notifications.warn).toHaveBeenCalledTimes(1);
    expect(router.executeAttack).not.toHaveBeenCalled();
    expect(router.executeDamage).not.toHaveBeenCalled();
  }
);

it('sorts available skills by label and skips missing metadata without losing saved selections', async () => {
  const selector = new TAHSkillSelector();
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({ json: async () => ({
    pilot: { isBasic: false }, awareness: { isBasic: true }, climb: { isBasic: true }, lore: { isBasic: false }
  }) });
  Object.assign(game.deathwatch.config.Skills, { climb: 'Athletics', lore: 'Lore', unknown: 'Missing' });
  const view = await selector._prepareContext({});
  expect(fetch).toHaveBeenCalledWith(expect.stringContaining('skills.json'), { cache: 'no-store' });
  expect(view.basicSkills.map(x => [x.label, x.checked])).toEqual([['Athletics', false], ['Awareness', true]]);
  expect(view.advancedSkills.map(x => [x.label, x.checked])).toEqual([['Lore', false], ['Pilot', true]]);
  expect(view.hasSelection).toBe(true);
});

it('keeps selections unique, permits an empty list and restores defaults on demand', async () => {
  const selector = new TAHSkillSelector();
  const action = TAHSkillSelector.DEFAULT_OPTIONS.actions;
  const toggle = checked => action.toggleSkill.call(selector, {}, { dataset: { skill: 'pilot' }, checked });
  await toggle(true);
  expect(settings.tahSkillList).toEqual(['awareness', 'pilot']);
  await toggle(false);
  expect(settings.tahSkillList).toEqual(['awareness']);
  await action.reset.call(selector);
  expect(settings.tahSkillList).toEqual([]);
  await action.selectDefaults.call(selector);
  expect(settings.tahSkillList).toEqual(DEFAULT_TAH_SKILLS);
  jest.spyOn(selector, 'close');
  await action.save.call(selector);
  expect(selector.close).toHaveBeenCalledTimes(1);
});

it('toggles logging groups without erasing individual selections from other groups', async () => {
  const config = new CategoryLoggingConfig();
  const actions = CategoryLoggingConfig.DEFAULT_OPTIONS.actions;
  const context = await config._prepareContext({});
  expect(context.hasEnabledCategories).toBe(false);
  const combat = context.groups.find(group => group.name === 'combat');
  const other = context.groups.find(group => group.name !== 'combat').categories[0];
  const category = checked => actions.toggleCategory.call(config, {}, { dataset: { key: other.key }, checked });
  const group = checked => actions.toggleGroup.call(config, {}, { dataset: { group: 'combat' }, checked });
  await category(true);
  await group(true);
  expect(settings.enabledLogCategories).toEqual(expect.arrayContaining([other.key, ...combat.categories.map(c => c.key)]));
  const enabled = await config._prepareContext({});
  expect(enabled.groups.find(g => g.name === 'combat').allChecked).toBe(true);
  await group(false);
  expect(settings.enabledLogCategories).toEqual([other.key]);
  await category(false);
  expect(settings.enabledLogCategories).toEqual([]);
  await group(true);
  await actions.reset.call(config);
  expect(settings.enabledLogCategories).toEqual([]);
  jest.spyOn(config, 'close');
  await actions.save.call(config);
  expect(config.close).toHaveBeenCalledTimes(1);
});
