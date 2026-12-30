import { jest } from '@jest/globals';
import { SkillHandlers } from '../../src/module/sheets/shared/handlers/skill-handlers.mjs';
import { SheetHandlers } from '../../src/module/sheets/shared/handlers/sheet-handlers.mjs';
import { WeaponHandlers } from '../../src/module/sheets/shared/handlers/weapon-handlers.mjs';
import { ScrollPositionManager } from '../../src/module/sheets/shared/utils/scroll-position-manager.mjs';
import { HistoryDialogBuilder } from '../../src/module/sheets/shared/utils/history-dialog-builder.mjs';
import { ModifierHelper } from '../../src/module/helpers/character/modifiers.mjs';
import { CombatRouter } from '../../src/module/helpers/combat/combat-router.mjs';

const original = { game, Roll, dollar: global.$ };
const dialog = foundry.applications.api.DialogV2;
let actor, html, listeners, props;

beforeEach(() => {
  jest.clearAllMocks();
  dialog.wait.mockReset().mockResolvedValue(null);
  global.game = { ...original.game, deathwatch: { CombatHelper: { clearJam: jest.fn() } } };
  global.$ = element => element;
  actor = createMockActor();
  actor.system.skills = {};
  actor.system.characteristics = { ag: { value: 41 } };
  actor.update = jest.fn();
  actor.getRollData = jest.fn(() => ({}));
  listeners = new Map();
  props = new Map();
  html = { find: selector => ({
    click: handler => listeners.set(selector, handler),
    change: handler => listeners.set(selector, handler),
    focus: handler => listeners.set(selector, handler),
    prop: (key, value) => props.set(selector, [key, value]),
    each: callback => html.sections?.forEach((section, i) => callback(i, section))
  }) };
});

afterEach(() => {
  jest.restoreAllMocks();
  dialog.wait.mockReset().mockResolvedValue(null);
  global.game = original.game;
  global.Roll = original.Roll;
  if (original.dollar === undefined) delete global.$;
  else global.$ = original.dollar;
});

describe('Shared sheet controls', () => {
  it('restores the skills pane and its scrolling parent after the DOM is replaced', () => {
    const elements = { '.sheet-body': { scrollTop: 0 }, '.skills-section': { scrollTop: 30, parentElement: { scrollTop: 90 } },
      '.items-list': { scrollTop: 10 }, '.tab-content': {} };
    const root = { querySelector: key => elements[key] };
    const saved = ScrollPositionManager.save(root);
    expect(saved).toEqual({ '.sheet-body': 0, '.skills-section': 30, '.skills-section-parent': 90, '.items-list': 10 });
    delete elements['.items-list'];
    elements['.skills-section'] = { parentElement: {} };
    elements['.sheet-body'].scrollTop = 12;
    ScrollPositionManager.restore(root, saved);
    expect(elements['.skills-section']).toEqual({ scrollTop: 30, parentElement: { scrollTop: 90 } });
    expect(elements['.sheet-body'].scrollTop).toBe(0);
    expect(ScrollPositionManager.save(null)).toEqual({});
  });

  it('applies stored collapse state and persists the next click without losing other sections', async () => {
    const collapsed = new Set();
    const section = {
      dataset: { section: 'gear' }, data: key => section.dataset[key],
      classList: { add: key => collapsed.add(key) },
      toggleClass: key => collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key),
      hasClass: key => collapsed.has(key)
    };
    actor.getFlag = () => ({ gear: true, ammo: true });
    actor.setFlag = jest.fn();
    html.sections = [section];
    SheetHandlers.attach(html, actor);
    expect(collapsed.has('collapsed')).toBe(true);
    await listeners.get('.section-toggle')({ currentTarget: { closest: () => section } });
    expect(actor.setFlag).toHaveBeenCalledWith('deathwatch', 'collapsedGearSections', { gear: false, ammo: true });
  });

  it('selects the focused field and propagates changes to the correct condition', async () => {
    actor.getFlag = jest.fn();
    actor.setCondition = jest.fn();
    SheetHandlers.attach(html, actor);
    const input = { select: jest.fn() };
    listeners.get('input[type="text"], input[type="number"]').call(input);
    expect(input.select).toHaveBeenCalledTimes(1);
    for (const checked of [true, false]) {
      await listeners.get('.effect-toggle')({ currentTarget: { data: () => 'prone', checked } });
      expect(actor.setCondition).toHaveBeenLastCalledWith('prone', checked);
    }
  });

  it.each([['trained', ['mastered', 'expert']], ['mastered', ['expert']]])(
    'clears only dependent boxes of the same skill when %s is removed', (level, cleared) => {
      SkillHandlers.attach(html, actor);
      const handler = [...listeners].find(([selector]) => selector.includes('.' + level))[1];
      handler({ target: { name: 'unrelated', checked: false } });
      handler({ target: { name: 'system.skills.climb.' + level, checked: true } });
      expect(props.size).toBe(0);
      handler({ target: { name: 'system.skills.climb.' + level, checked: false } });
      for (const field of cleared) expect(props.get('input[name="system.skills.climb.' + field + '"]')).toEqual(['checked', false]);
      expect(props.size).toBe(cleared.length);
    }
  );

  // Deathwatch Core Rulebook pp. 92 and 203, Basic Skills and Table 7-1.
  it.each([undefined, { isBasic: false, trained: false }])('warns before opening a test for an absent or unavailable advanced skill %j', async skill => {
    actor.system.skills.lore = skill;
    await SkillHandlers.handleRoll({ skill: 'lore', label: 'Lore' }, actor);
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringMatching(/lore/i));
    expect(dialog.wait).not.toHaveBeenCalled();
  });

  // Core pp. 92 and 203. Halve and round down before applying the entered modifier.
  it.each([[false, 25], [true, 46]])('posts the adjusted target and roll visibility for trained=%s', async (trained, target) => {
    actor.system.skills.move = { isBasic: true, trained, characteristic: 'ag' };
    const roll = { evaluate: jest.fn(), total: 15, toMessage: jest.fn() };
    global.Roll = jest.fn(() => roll);
    game.settings.get.mockReturnValueOnce('gmroll');
    await SkillHandlers.handleRoll({ skill: 'move', label: 'Move' }, actor);
    const config = dialog.wait.mock.calls[0][0];
    expect(config.window.title).toBe('Roll Move');
    const input = { value: '+5abc', addEventListener: jest.fn() };
    const element = { querySelector: selector => selector === '#modifier' ? input : { value: 'challenging' } };
    config.render({}, { element });
    input.addEventListener.mock.calls[0][1].call(input);
    expect(input.value).toBe('+5');
    await config.buttons.find(button => button.action === 'roll').callback({}, {}, { element });
    expect(Roll).toHaveBeenCalledWith('1d100', {});
    expect(roll.toMessage).toHaveBeenCalledWith(expect.objectContaining({
      rollMode: 'gmroll', flavor: expect.stringContaining('Target: ' + target)
    }));
  });

  it('routes weapon controls and rejects deleted inventory rows', async () => {
    const weapon = { id: 'rifle' };
    actor.items = new Map([[weapon.id, weapon]]);
    const attack = jest.spyOn(CombatRouter, 'executeAttack').mockResolvedValue();
    const damage = jest.spyOn(CombatRouter, 'executeDamage').mockResolvedValue();
    const sheet = { _onWeaponAttack: jest.fn() };
    WeaponHandlers.attach(html, actor, sheet);
    const click = key => listeners.get(key)({ currentTarget: { data: () => weapon.id } });
    await click('.item-image.rollable');
    expect(sheet._onWeaponAttack.mock.contexts[0]).toBe(sheet);
    await click('.weapon-attack-btn');
    await click('.weapon-damage-btn');
    await click('.weapon-unjam-btn');
    for (const route of [attack, damage, game.deathwatch.CombatHelper.clearJam]) {
      expect(route).toHaveBeenCalledWith(actor, weapon);
    }
    actor.items.clear();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await click('.weapon-attack-btn');
    expect(ui.notifications.error).toHaveBeenCalled();
    expect(attack).toHaveBeenCalledTimes(1);
  });
});

describe('History dialog', () => {
  const show = options => HistoryDialogBuilder.show({
    actor, title: 'Records', history: [], emptyMessage: 'Nothing recorded', summaryHTML: 'Summary',
    columns: [{ key: 'name', label: 'Entry', width: '70%' }, { key: 'total', label: 'Running total' }],
    formatRow: (entry, index, total) => ({ ...entry, total, totalClass: 'number' }), ...options
  });

  it('presents an empty read-only table without delete controls', async () => {
    await show({});
    const config = dialog.wait.mock.calls[0][0];
    expect(config.content).toContain('colspan="2"');
    expect(config.content).toContain('Nothing recorded');
    expect(config.content).not.toContain('delete-history-btn');
    expect(config.render).toBeUndefined();
  });

  it('deletes the chosen row, preserves the original history and recomputes the remaining totals', async () => {
    const history = [{ name: 'First', points: 3 }, { name: 'Second', cost: 5 }, { name: 'Last' }];
    const onDelete = jest.fn();
    await show({ history, allowDelete: true, historyField: 'system.history', onDelete });
    const config = dialog.wait.mock.calls[0][0];
    expect(config.content).toContain('class="number">8</td>');
    const button = { dataset: { index: '1' }, addEventListener: jest.fn() };
    const close = jest.fn();
    config.render({}, { close, element: { querySelectorAll: () => [button] } });
    await button.addEventListener.mock.calls[0][1]();
    expect(actor.update).toHaveBeenCalledWith({ 'system.history': [history[0], history[2]] });
    expect(onDelete).toHaveBeenCalledWith(actor, history[1]);
    expect(history).toHaveLength(3);
    expect(close).toHaveBeenCalled();
    const refreshed = dialog.wait.mock.calls[1][0].content;
    expect(refreshed).toContain('Last');
    expect(refreshed).not.toContain('Second');
    expect(refreshed).not.toContain('class="number">8</td>');
  });
});

describe('Actor modifier form', () => {
  it('switches target controls, parses submitted fields and retains unrelated source metadata', async () => {
    const modifier = { _id: 'chosen', name: 'Old', effectType: 'characteristic', valueAffected: 'ag', source: 'Gear' };
    const other = { _id: 'other' };
    actor.system.modifiers = [modifier, other];
    let pending;
    dialog.wait.mockImplementationOnce(config => {
      expect(config.content).toContain('value="ag" selected');
      const select = { addEventListener: jest.fn() };
      const label = { insertAdjacentHTML: jest.fn() };
      const existing = { remove: jest.fn() };
      const group = { style: {}, querySelector: key => key === 'label' ? label : existing };
      const values = { name: 'Edited', modifier: '-5', type: 'equipment', effectType: 'skill', valueAffected: 'awareness' };
      const element = { querySelector: key => {
        if (key === '#effectType') return select;
        if (key === '#valueAffectedGroup') return group;
        return { value: values[key.split('"')[1]] };
      } };
      config.render({}, { element });
      const change = value => select.addEventListener.mock.calls[0][1]({ target: { value } });
      change('initiative');
      expect(group.style.display).toBe('none');
      change('skill');
      expect(group.style.display).toBe('');
      expect(label.insertAdjacentHTML).toHaveBeenLastCalledWith('afterend', expect.stringContaining('Select Skill'));
      change('characteristic');
      expect(label.insertAdjacentHTML).toHaveBeenLastCalledWith('afterend', expect.stringContaining('Select Characteristic'));
      change('other');
      expect(label.insertAdjacentHTML).toHaveBeenLastCalledWith('afterend', expect.stringContaining('type="text"'));
      expect(existing.remove).toHaveBeenCalledTimes(3);
      return config.buttons[0].callback({}, {}, { element });
    });
    // The sheet opens the dialog without awaiting it. Capture the actual asynchronous save.
    const open = ModifierHelper._showEditDialog.bind(ModifierHelper);
    jest.spyOn(ModifierHelper, '_showEditDialog').mockImplementation((...args) => {
      pending = open(...args);
      return pending;
    });
    await ModifierHelper.editModifierDialog(actor, 'chosen');
    await pending;
    expect(actor.update).toHaveBeenCalledWith({ 'system.modifiers': [
      { ...modifier, name: 'Edited', modifier: '-5', type: 'equipment', effectType: 'skill', valueAffected: 'awareness' }, other
    ] });
    expect(modifier.name).toBe('Old');
  });

  it.each(['skill', 'custom'])('cancelling %s edits keeps the original list', async effectType => {
    const save = jest.fn();
    await ModifierHelper._showEditDialog({ effectType, valueAffected: 'awareness' }, save);
    const { content } = dialog.wait.mock.calls[0][0];
    expect(content).toContain('value="awareness"');
    expect(save).not.toHaveBeenCalled();
  });
});
