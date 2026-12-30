import { jest } from '@jest/globals';
import { DeathwatchActorSheetV2 as ActorSheet } from '../../src/module/sheets/actor-sheet-v2.mjs';
import { DeathwatchItemSheetV2 as ItemSheet } from '../../src/module/sheets/item-sheet-v2.mjs';
import { ContentMigrationApp } from '../../src/module/ui/content-migration-app.mjs';
import { CorruptionHelper } from '../../src/module/helpers/corruption/corruption-helper.mjs';
import { InsanityHelper } from '../../src/module/helpers/insanity/insanity-helper.mjs';
import { EnrichmentHelper } from '../../src/module/sheets/shared/utils/enrichment-helper.mjs';
import { DropHandlers } from '../../src/module/sheets/shared/handlers/drop-handlers.mjs';

const initial = game;
const dialog = foundry.applications.api.DialogV2;
const fromDrop = Item.implementation.fromDropData;
const editor = foundry.applications.ux.TextEditor.implementation.getDragEventData;
const originalCreate = Item.create;
const act = (sheet, key, target = {}) => sheet.constructor.DEFAULT_OPTIONS.actions[key].call(sheet, {}, target);
let sheet, itemSheet, actor, item;

beforeEach(() => {
  jest.clearAllMocks();
  dialog.wait.mockReset().mockResolvedValue(null);
  global.game = { ...initial, user: { isGM: true, isActiveGM: true },
    deathwatch: { CombatRouter: { executeUnarmedStrike: jest.fn() } },
    settings: { get: jest.fn(() => ({ local: 'Custom' })), set: jest.fn() }
  };
  actor = createMockActor();
  actor.name = 'Watch Captain';
  actor.items = [];
  actor.items.get = key => actor.items.find(entry => entry.id === key);
  actor.update = jest.fn();
  actor.system.modifiers = [];
  sheet = new ActorSheet();
  sheet.actor = actor;
  item = { uuid: 'Item.world', id: 'world', name: 'Rifle', system: {}, type: 'weapon', update: jest.fn() };
  itemSheet = new ItemSheet();
  itemSheet.item = item;
  Item.create = jest.fn();
});

afterEach(() => {
  jest.restoreAllMocks();
  dialog.wait.mockReset().mockResolvedValue(null);
  global.game = initial;
  if (originalCreate) Item.create = originalCreate;
  else delete Item.create;
  editor.mockReset();
  fromDrop.mockReset();
});

it('preserves tab selection on part renders and tolerates a part without tabs', async () => {
  expect(sheet.title).toBe(actor.name);
  const tab = { id: 'gear', active: true };
  expect(await sheet._preparePartContext('gear', { tabs: { gear: tab } })).toMatchObject({ tab });
  expect((await sheet._preparePartContext('header', {})).tab).toBeUndefined();
});

it('requires owner or GM access to launch an unarmed strike', async () => {
  game.user.isGM = false;
  actor.isOwner = false;
  const strike = game.deathwatch.CombatRouter.executeUnarmedStrike;
  await act(sheet, 'unarmedStrike');
  expect(strike).not.toHaveBeenCalled();
  actor.isOwner = true;
  await act(sheet, 'unarmedStrike');
  expect(strike).toHaveBeenCalledWith(actor);
});

it('opens only a chapter with a visible curse and ignores a missing chapter', async () => {
  const render = jest.fn();
  actor.items.push({ type: 'chapter', system: {}, sheet: { render } });
  await act(sheet, 'viewCurse');
  expect(render).not.toHaveBeenCalled();
  actor.items.push({ type: 'chapter', system: { hasCurse: () => true }, sheet: { render } });
  await act(sheet, 'viewCurse');
  expect(render).toHaveBeenCalledWith(true);
});

it('disables manual insanity prompts for players and forwards the request from the GM', async () => {
  const prompt = jest.spyOn(InsanityHelper, 'promptInsanityTest').mockResolvedValue();
  game.user.isGM = false;
  await act(sheet, 'manualInsanityTest');
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('GM'));
  expect(prompt).not.toHaveBeenCalled();
  game.user.isGM = true;
  await act(sheet, 'manualInsanityTest');
  expect(prompt).toHaveBeenCalledWith(actor, 0);
});

it.each([['adjustCorruption', CorruptionHelper, 'addCorruption'], ['adjustInsanity', InsanityHelper, 'addInsanity']])(
  'previews a signed %s adjustment and passes the reason only on valid submission', async (action, helper, method) => {
    const save = jest.spyOn(helper, method).mockResolvedValue();
    actor.system.corruption = 7;
    actor.system.insanity = 7;
    await act(sheet, action);
    const { buttons, render } = dialog.wait.mock.calls[0][0];
    const points = { value: 'bad', addEventListener: jest.fn() };
    const reason = { value: 'Recovery' };
    const preview = {};
    const element = { querySelector: key => key.includes('points') ? points : key.includes('reason') ? reason : preview };
    render({}, { element });
    const change = points.addEventListener.mock.calls[0][1];
    const apply = () => buttons.find(b => b.action === 'apply').callback({}, {}, { element });
    await apply();
    expect(save).not.toHaveBeenCalled();
    points.value = '-10';
    change({ target: points });
    expect(preview.value).toBe(0);
    points.value = '-3';
    change({ target: points });
    expect(preview.value).toBe(4);
    await apply();
    expect(save).toHaveBeenCalledWith(actor, -3, 'Recovery');
    reason.value = '';
    points.value = '2';
    await apply();
    expect(save).toHaveBeenCalledWith(actor, 2, 'Manual adjustment');
  }
);

it('shows historical costs, reductions and test status without counting missing costs', async () => {
  actor.system.insanity = 4;
  actor.system.insanityHistory = [
    { points: 6, source: 'Encounter', testRolled: true, testResult: 'Success', timestamp: 1 },
    { points: -2, source: 'Treatment', xpSpent: 200, timestamp: 2 }
  ];
  await act(sheet, 'viewInsanityHistory');
  const { content } = dialog.wait.mock.calls[0][0];
  for (const text of ['+6 IP', '-2 IP', '4 IP', 'test-success', 'N/A', '200 XP', 'points-negative']) {
    expect(content).toContain(text);
  }
  expect(actor.update).not.toHaveBeenCalled();
});

it('shows an empty corruption ledger, then formats entries and persists a deletion', async () => {
  await act(sheet, 'viewCorruptionHistory');
  expect(dialog.wait.mock.calls[0][0].content).toContain('No corruption history');
  actor.system.corruption = 2;
  actor.system.corruptionHistory = [{ points: 2, source: 'Relic', timestamp: 1 }];
  await act(sheet, 'viewCorruptionHistory');
  const config = dialog.wait.mock.calls[1][0];
  expect(config.content).toContain('+2 CP');
  const button = { dataset: { index: 0 }, addEventListener: jest.fn() };
  config.render({}, { element: { querySelectorAll: () => [button] }, close: jest.fn() });
  await button.addEventListener.mock.calls[0][1]();
  expect(actor.update).toHaveBeenCalledWith({ 'system.corruptionHistory': [] });
  expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining('Deleted corruption'));
});

it('shows XP purchases as a read-only ledger', async () => {
  actor.system.xp = { spent: 100 };
  actor.items.push({ type: 'talent', name: 'Purchase', system: { cost: 100 } });
  await act(sheet, 'viewXPHistory');
  const { content } = dialog.wait.mock.calls[0][0];
  expect(content).toContain('Purchase');
  expect(content).toContain('100 XP');
  expect(content).not.toContain('delete-history-btn');
});

it('applies a nested modifier toggle to the selected row and preserves its sibling on removal', async () => {
  const keep = { _id: 'other', enabled: true };
  actor.system.modifiers = [keep, { _id: 'm', enabled: true }];
  const target = { dataset: {}, closest: () => ({ dataset: { modifierId: 'm' } }) };
  await act(sheet, 'toggleModifier', target);
  expect(actor.update).toHaveBeenCalledWith({ 'system.modifiers': [keep, { _id: 'm', enabled: false }] });
  await act(sheet, 'deleteModifier', target);
  expect(actor.update).toHaveBeenLastCalledWith({ 'system.modifiers': [keep] });
});

it.each([
  ['psychic-power', { width: 780, height: 624 }], ['specialty', { width: 910, height: 624 }],
  ['gear', { width: 620 }], ['weapon', null]
])('uses the initial layout for %s', (type, expected) => {
  item.type = type;
  itemSheet.setPosition = jest.fn();
  itemSheet._onFirstRender({}, {});
  expect(itemSheet.title).toBe(item.name);
  expect(itemSheet._itemTemplate).toContain('item-' + type + '-sheet.html');
  if (expected) expect(itemSheet.setPosition).toHaveBeenCalledWith(expected);
  else expect(itemSheet.setPosition).not.toHaveBeenCalled();
});

it('only offers updates from GM-owned world sources and rechecks after permission changes', () => {
  game.items = new Map([[item.id, item]]);
  const render = jest.spyOn(ContentMigrationApp.prototype, 'render');
  expect(itemSheet._getHeaderControls()).toContainEqual(expect.objectContaining({ action: 'updateActorCopies' }));
  act(itemSheet, 'updateActorCopies');
  expect(render.mock.contexts[0].scope).toBe(item.uuid);
  game.user.isGM = false;
  expect(itemSheet._getHeaderControls()).toEqual([]);
  act(itemSheet, 'updateActorCopies');
  expect(render).toHaveBeenCalledTimes(1);
});

it.each(['weapon', 'ammunition'])('binds an existing family after the %s form is submitted', async type => {
  item.type = type;
  item.system.ammoFamilies = ['other', 'local'];
  Object.defineProperty(itemSheet, 'isEditable', { value: true });
  dialog.prompt.mockImplementationOnce(({ ok }) => ok.callback({}, { form: { elements: { familyName: { value: ' Custom ' } } } }));
  await act(itemSheet, 'createAmmoFamily');
  expect(item.update).toHaveBeenCalledWith(type === 'weapon'
    ? { 'system.ammoFamily': 'local' } : { 'system.ammoFamilies': ['other', 'local'] });
  expect(game.settings.set).not.toHaveBeenCalled();
});

it('ignores an inactive GM, cancelled prompt and locked sheet when creating ammo families', async () => {
  Object.defineProperty(itemSheet, 'isEditable', { value: true, configurable: true });
  game.user.isActiveGM = false;
  await act(itemSheet, 'createAmmoFamily');
  game.user.isActiveGM = true;
  dialog.prompt.mockResolvedValueOnce(null);
  await act(itemSheet, 'createAmmoFamily');
  Object.defineProperty(itemSheet, 'isEditable', { value: false });
  await act(itemSheet, 'createAmmoFamily');
  expect(dialog.prompt).toHaveBeenCalledTimes(1);
  expect(item.update).not.toHaveBeenCalled();
});

describe('Drop listeners', () => {
  let targets;
  beforeEach(() => {
    targets = {};
    const html = { find: key => ({
      first() { return this; },
      each(fn) {
        targets[key] = {};
        fn(0, { addEventListener: (name, callback) => { targets[key][name] = callback; } });
      }
    }) };
    DropHandlers.attach(html, actor);
  });

  it.each(['.chapter-drop-zone', '.specialty-drop-zone', '.inventory .items-list li.item'])(
    'allows dragover on %s and rejects unrelated payloads before resolving UUIDs', async selector => {
      const event = { preventDefault: jest.fn(), stopPropagation: jest.fn() };
      targets[selector].dragover(event);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      editor.mockReturnValueOnce({ type: 'Actor' });
      await targets[selector].drop(event);
      expect(fromDrop).not.toHaveBeenCalled();
      expect(Item.create).not.toHaveBeenCalled();
    }
  );

  it('stacks matching gear and stops Foundry creating a second copy', async () => {
    const event = { preventDefault: jest.fn(), stopPropagation: jest.fn() };
    actor.items.push({ type: 'gear', name: 'Kit', system: { stackable: true, quantity: 4 }, update: jest.fn() });
    editor.mockReturnValue({ type: 'Item' });
    fromDrop.mockResolvedValueOnce({ name: 'Kit', type: 'gear', system: { stackable: true, quantity: 2 } });
    expect(await targets['.window-content'].drop(event)).toBe(false);
    expect(actor.items[0].update).toHaveBeenCalledWith({ 'system.quantity': 6 });
    expect(event.stopPropagation).toHaveBeenCalled();
  });

  it.each([null, { type: 'armor' }, { type: 'gear', system: { stackable: false } }])(
    'leaves unsupported or unresolved drops for the default handler: %j', async drop => {
      const event = { preventDefault: jest.fn(), stopPropagation: jest.fn() };
      editor.mockReturnValue({ type: 'Item' });
      fromDrop.mockResolvedValueOnce(drop);
      await targets['.window-content'].drop(event);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(event.stopPropagation).not.toHaveBeenCalled();
    }
  );
});

describe('Actor template bindings', () => {
  const previous = global.CONFIG;
  const textEditor = foundry.applications.ux.TextEditor;
  const enrichHTML = textEditor.enrichHTML;

  beforeEach(() => {
    global.CONFIG = { ...previous, statusEffects: [{ id: 'blind' }, { id: 'prone' }] };
    game.i18n = { localize: key => key };
    game.deathwatch.config = { CharacteristicNames: { ag: 'Agility' }, Skills: {} };
    actor.system = { description: 'Public', characteristics: {}, modifiers: [{ name: 'Mod 10' }, {}, { name: 'Mod 2' }] };
    actor._source = { system: { description: 'Raw' } };
    actor.effects = [{ disabled: true, name: 'Past' }, { isTemporary: true, name: 'Temporary' }];
    actor.hasCondition = id => id === 'blind';
    actor.getRollData = () => ({ name: actor.name });
    textEditor.enrichHTML = jest.fn(async content => 'Enriched ' + content);
  });

  afterEach(() => {
    if (previous === undefined) delete global.CONFIG;
    else global.CONFIG = previous;
    if (enrichHTML) textEditor.enrichHTML = enrichHTML;
    else delete textEditor.enrichHTML;
  });

  it.each([
    ['enemy', false, false], ['horde', false, true], ['npc', true, false]
  ])('prepares %s with owner=%s and GM=%s', async (type, owner, gm) => {
    actor.type = type;
    actor.isOwner = owner;
    game.user.isGM = gm;
    actor.system.psyRating = { value: 2 };
    const context = await sheet._prepareContext({});
    expect(context.actor).toBe(actor);
    expect(context.source).toBe(actor._source.system);
    expect(context.rollData.name).toBe(actor.name);
    expect(context.modifiers.map(m => m.name)).toEqual([undefined, 'Mod 2', 'Mod 10']);
    expect(context.statusEffects).toEqual([{ id: 'blind', active: true }, { id: 'prone', active: false }]);
    expect(context.effects.inactive.effects[0].name).toBe('Past');
    expect(context.effects.temporary.effects[0].name).toBe('Temporary');
    expect(Boolean(context.unarmedStrike)).toBe(owner || gm);
    expect(context.enriched.description).toEqual('Enriched Public');
    expect(textEditor.enrichHTML).toHaveBeenCalledWith('Public', expect.objectContaining({ secrets: owner, relativeTo: actor }));
    if (type !== 'npc') expect(context.showPsyRating).toBe(true);
  });

  it('keeps live sheet data separate from stored prose and falls back when modifiers and status APIs are absent', async () => {
    actor.type = 'enemy';
    delete actor.hasCondition;
    delete actor.system.modifiers;
    Object.defineProperty(sheet, 'isEditable', { value: true });
    const context = await sheet._prepareContext({});
    expect(context.cssClass).toBe('editable');
    expect(context.modifiers).toEqual([]);
    expect(context.statusEffects.every(status => !status.active)).toBe(true);
    expect(context.showPsyRating).toBe(false);
    expect(textEditor.enrichHTML).not.toHaveBeenCalled();
  });
});

it('ignores missing rows and escapes special ability metadata in a read-only details window', async () => {
  const enrich = jest.spyOn(EnrichmentHelper, 'enrichForContext').mockImplementation(async context => {
    context.enriched = { description: '<p>Description</p>' };
  });
  actor.getRollData = () => ({});
  actor.items.push(item);
  item.system.effect = '<Effect>';
  await act(sheet, 'showTalent', { dataset: { itemId: 'missing' } });
  expect(dialog.wait).not.toHaveBeenCalled();
  expect(enrich).not.toHaveBeenCalled();
  await act(sheet, 'showTalent', { dataset: { itemId: item.id } });
  const config = dialog.wait.mock.calls[0][0];
  expect(config.window.title).toBe(item.name);
  expect(config.content).toContain('&lt;Effect&gt;');
  expect(config.content).toContain('Description');
});

describe('Weapon and ability fields', () => {
  it.each([
    ['talent', '', 'talent'], ['trait', '', 'trait'], ['gear', 'chapter-badge', 'chapter'],
    ['armor', '', 'equipment'], ['weapon', '', 'circumstance']
  ])('creates a distinct %s document modifier without mutating earlier rows', async (type, key, expected) => {
    item.type = type;
    const existing = { _id: 'old', name: 'Custom' };
    item.system = { key, modifiers: [existing] };
    jest.spyOn(foundry.utils, 'randomID').mockReturnValue('added');
    await act(itemSheet, 'createModifier');
    expect(item.update).toHaveBeenCalledWith({ 'system.modifiers': [
      existing, expect.objectContaining({ _id: 'added', type: expected, enabled: true })
    ] });
    expect(item.system.modifiers).toEqual([existing]);
  });

  it.each([['weaponAttack', 'executeAttack'], ['weaponDamage', 'executeDamage']])(
    'prevents %s from world documents and routes an embedded weapon through its parent', async (action, method) => {
      const route = jest.fn();
      game.deathwatch.CombatRouter[method] = route;
      await act(itemSheet, action);
      expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('owned'));
      expect(route).not.toHaveBeenCalled();
      item.actor = actor;
      await act(itemSheet, action);
      expect(route).toHaveBeenCalledWith(actor, item);
    }
  );

  it.each(['legacy', { id: 'legacy', name: 'Old', value: '3' }])(
    'updates a quality edited during render without stripping metadata: %j', async entry => {
      item.system.attachedQualities = ['other', entry];
      const input = { dataset: { qualityId: 'legacy' }, value: '0', addEventListener: jest.fn() };
      Object.defineProperty(itemSheet, 'element', { value: {
        querySelector: () => null, querySelectorAll: key => key === '.quality-value' ? [input] : []
      } });
      itemSheet._onRender({}, {});
      expect(input.addEventListener.mock.calls[0][0]).toBe('change');
      await input.addEventListener.mock.calls[0][1]({ currentTarget: input });
      expect(item.update).toHaveBeenCalledWith({
        'system.attachedQualities': ['other', { ...(typeof entry === 'string' ? { id: entry } : entry), value: '0' }]
      });
    }
  );
});

describe('Badge dropdown', () => {
  const saved = { document: global.document, requestAnimationFrame: global.requestAnimationFrame, getComputedStyle: global.getComputedStyle };
  const node = () => ({
    dataset: {}, style: {}, children: [], remove: jest.fn(),
    appendChild(child) { this.children.push(child); },
    contains(child) { return this.children.includes(child); },
    addEventListener: jest.fn()
  });
  let badge, old;
  beforeEach(() => {
    global.document = { createElement: node, addEventListener: jest.fn(), removeEventListener: jest.fn() };
    global.getComputedStyle = () => ({ position: 'static' });
    global.requestAnimationFrame = fn => fn();
    old = node();
    badge = node();
    badge.offsetHeight = 20;
    Object.defineProperty(itemSheet, 'element', { value: { querySelectorAll: () => [old] } });
  });
  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete global[key];
      else global[key] = value;
    }
  });
  const open = async field => {
    badge.dataset.field = field;
    await act(itemSheet, 'toggleBadgeDropdown', badge);
    return badge.children[0];
  };
  it.each([['modeRequirement', 'squad'], ['abilityCategory', 'chapter'], ['abilityType', 'attack-pattern']])(
    'saves %s from the selected option and detaches the outside handler', async (field, value) => {
      const menu = await open(field);
      expect(old.remove).toHaveBeenCalled();
      const selected = menu.children.find(child => child.dataset.value === value);
      const outside = document.addEventListener.mock.calls[0][1];
      outside({ target: badge });
      outside({ target: selected });
      expect(menu.remove).not.toHaveBeenCalled();
      await selected.addEventListener.mock.calls[0][1]();
      expect(item.update).toHaveBeenCalledWith({ ['system.' + field]: value });
      expect(menu.remove).toHaveBeenCalled();
      outside({ target: {} });
      expect(document.removeEventListener).toHaveBeenCalledWith('click', outside);
    }
  );

  it('rejects an unknown badge without showing writable options', async () => {
    expect(await open('arbitrary')).toBeUndefined();
    expect(document.addEventListener).not.toHaveBeenCalled();
    expect(item.update).not.toHaveBeenCalled();
  });

  it('reports rejected saves and retains choices for retry', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    item.update.mockRejectedValueOnce(new Error('Lost permission'));
    badge.style.position = 'relative';
    const menu = await open('abilityCategory');
    await menu.children[0].addEventListener.mock.calls[0][1]();
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining('abilityCategory'));
    expect(menu.remove).not.toHaveBeenCalled();
  });
});

describe('Portrait picker', () => {
  const apps = foundry.applications.apps;
  const helpers = foundry.helpers;
  const getProperty = foundry.utils.getProperty;
  const dom = ['HTMLImageElement', 'HTMLVideoElement', 'document'];
  let originals, browse;
  beforeEach(() => {
    originals = new Map(dom.map(key => [key, Object.getOwnPropertyDescriptor(global, key)]));
    class MediaElement { dataset = { edit: 'img' }; replaceWith = jest.fn(); };
    global.HTMLImageElement = class extends MediaElement {};
    global.HTMLVideoElement = class extends MediaElement {};
    global.document = { createElement: tag => tag === 'video' ? new HTMLVideoElement() : new HTMLImageElement() };
    browse = jest.fn();
    foundry.applications.apps = { FilePicker: { implementation: jest.fn(() => ({ browse })) } };
    foundry.helpers = { media: { VideoHelper: { hasVideoExtension: path => path.endsWith('.webm') } } };
    foundry.utils.getProperty = (source, key) =>
      key.split('.').reduce((obj, part) => obj?.[part], source);
    actor._source = { img: 'previous.webp', token: { img: 'token.webp' } };
    sheet.position = { top: 100, left: 20 };
    sheet.options = { form: { submitOnChange: true } };
    sheet.form = { dispatchEvent: jest.fn() };
    sheet.token = { update: jest.fn() };
  });
  afterEach(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(global, name, descriptor);
      else delete global[name];
    }
    if (apps) foundry.applications.apps = apps;
    else delete foundry.applications.apps;
    if (helpers) foundry.helpers = helpers;
    else delete foundry.helpers;
    if (getProperty) foundry.utils.getProperty = getProperty;
    else delete foundry.utils.getProperty;
  });
  it.each([
    ['image', 'new.webp', false], ['video', 'clip.webm', false],
    ['video', 'new.webp', true], ['image', 'clip.webm', true]
  ])('changes %s to %s while retaining the editable field', async (kind, path, replace) => {
    const target = document.createElement(kind);
    await act(sheet, 'editImage', target);
    expect(browse).toHaveBeenCalled();
    const options = foundry.applications.apps.FilePicker.implementation.mock.calls[0][0];
    expect(options.current).toBe('previous.webp');
    expect(options.redirectToRoot).toEqual([]);
    options.callback(path);
    const selected = replace ? target.replaceWith.mock.calls[0][0] : target;
    expect(selected.src).toBe(path);
    expect(selected.dataset.edit).toBe('img');
    if (path.endsWith('.webm')) expect(selected).toBeInstanceOf(HTMLVideoElement);
    else expect(selected).not.toBeInstanceOf(HTMLVideoElement);
    if (replace && kind === 'image') expect(selected).toMatchObject({ muted: true, loop: true, playsInline: true });
    expect(sheet.form.dispatchEvent).toHaveBeenCalledWith(expect.objectContaining({ type: 'submit', cancelable: true }));
    expect(sheet.token.update).not.toHaveBeenCalled();
  });

  it('uses token-relative paths and respects deferred submission', async () => {
    actor.constructor = { getDefaultArtwork: () => ({ token: { img: 'default.webp' } }) };
    const image = new HTMLImageElement();
    image.dataset.edit = 'token.img';
    await act(sheet, 'editImage', image);
    const options = foundry.applications.apps.FilePicker.implementation.mock.calls[0][0];
    expect(options.redirectToRoot).toEqual(['default.webp']);
    sheet.options.form.submitOnChange = false;
    options.callback('preview.webp');
    expect(image.src).toBe('preview.webp');
    expect(sheet.token.update).not.toHaveBeenCalled();
    sheet.options.form.submitOnChange = true;
    options.callback('saved.webp');
    expect(sheet.token.update).toHaveBeenCalledWith({ img: 'saved.webp' });
    expect(sheet.form.dispatchEvent).not.toHaveBeenCalled();
  });
});

it('rejects a world copy update from an imported document, even for a GM', async () => {
  item._stats = { compendiumSource: 'Compendium.deathwatch.weapons.Item.bolter' };
  const render = jest.spyOn(ContentMigrationApp.prototype, 'render');
  await act(itemSheet, 'updateActorCopies');
  expect(itemSheet._getHeaderControls()).toEqual([]);
  expect(render).not.toHaveBeenCalled();
});

it('persists an equipment edit before the actor refresh and aborts on an item error', async () => {
  actor.items.push(item);
  item.update.mockRejectedValueOnce(new Error('Permission denied'));
  jest.spyOn(sheet, 'render');
  const target = { dataset: { itemId: item.id } };
  const toggle = () => ActorSheet.DEFAULT_OPTIONS.actions.toggleEquip.call(sheet, { preventDefault: jest.fn() }, target);
  await expect(toggle()).rejects.toThrow('Permission denied');
  expect(sheet.render).not.toHaveBeenCalled();
  item.system.equipped = true;
  await toggle();
  expect(item.update).toHaveBeenLastCalledWith({ 'system.equipped': false });
  expect(sheet.render).toHaveBeenCalledTimes(1);
});

it('opens the embedded magazine editor without triggering the weapon row and ignores a removed magazine', async () => {
  item.sheet = { render: jest.fn() };
  actor.items.push(item);
  const event = { stopPropagation: jest.fn() };
  const target = { dataset: { itemId: item.id } };
  const editAmmo = ActorSheet.DEFAULT_OPTIONS.actions.editAmmo.bind(sheet);
  editAmmo(event, target);
  actor.items.length = 0;
  editAmmo(event, target);
  expect(event.stopPropagation).toHaveBeenCalledTimes(2);
  expect(item.sheet.render).toHaveBeenCalledTimes(1);
  expect(item.sheet.render).toHaveBeenCalledWith(true);
});
