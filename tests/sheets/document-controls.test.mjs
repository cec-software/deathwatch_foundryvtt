import { jest } from '@jest/globals';
import { DeathwatchActorSheetV2 as ActorSheet } from '../../src/module/sheets/actor-sheet-v2.mjs';
import { DeathwatchItemSheetV2 as ItemSheet } from '../../src/module/sheets/item-sheet-v2.mjs';
import { DropHandlers } from '../../src/module/sheets/shared/handlers/drop-handlers.mjs';

const originalGame = game;
const originalCreate = Item.create;
const textEditor = foundry.applications.ux.TextEditor;
const initialEnrich = textEditor.enrichHTML;
const editor = foundry.applications.ux.TextEditor.implementation;
let actor, item, event, sheet, itemSheet, router;
const row = dataset => ({ dataset: {}, closest: () => ({ dataset }) });
const run = (name, target = {}) => ActorSheet[name].call(sheet, event, target);
const itemAction = (name, target = {}) => ItemSheet[name].call(itemSheet, event, target);

beforeEach(() => {
  jest.clearAllMocks();
  textEditor.enrichHTML = async text => text;
  router = { executeDamage: jest.fn(), executeAttack: jest.fn() };
  global.game = { ...originalGame, user: { ...originalGame.user }, packs: new Map(), deathwatch: {
    CombatRouter: router, CombatHelper: { clearJam: jest.fn() }
  } };
  item = { id: 'owned', name: 'Carapace', type: 'armor', system: {}, _source: { system: {} },
    update: jest.fn(), delete: jest.fn(), sheet: { render: jest.fn() } };
  actor = createMockActor();
  actor.items = new Map([[item.id, item]]);
  actor.items.filter = fn => [...actor.items.values()].filter(fn);
  actor.update = jest.fn();
  sheet = { actor, render: jest.fn() };
  itemSheet = new ItemSheet();
  itemSheet.item = item;
  jest.spyOn(itemSheet, 'render');
  Item.create = jest.fn().mockResolvedValue({ id: 'copy', name: 'Copy' });
  event = { preventDefault: jest.fn(), stopPropagation: jest.fn(), currentTarget: { dataset: { itemId: item.id } } };
  editor.getDragEventData.mockReturnValue({ type: 'Item', uuid: 'Item.external' });
});

afterEach(() => {
  jest.restoreAllMocks();
  if (initialEnrich) textEditor.enrichHTML = initialEnrich;
  else delete textEditor.enrichHTML;
  editor.getDragEventData.mockReset();
  Item.implementation.fromDropData.mockReset();
  global.game = originalGame;
  if (originalCreate) Item.create = originalCreate;
  else delete Item.create;
});

describe('Actor sheet actions', () => {
  it('creates an embedded document and refreshes only after a successful write', async () => {
    const target = { dataset: { type: 'talent' } };
    Item.create.mockRejectedValueOnce(new Error('read-only'));
    await expect(run('_onCreateItem', target)).rejects.toThrow('read-only');
    expect(sheet.render).not.toHaveBeenCalled();
    await run('_onCreateItem', target);
    expect(Item.create).toHaveBeenCalledWith({ name: 'New Talent', type: 'talent', system: {} }, { parent: actor });
    expect(sheet.render).toHaveBeenCalledTimes(1);
  });

  it('resolves nested item actions and tolerates a row removed by another user', async () => {
    const target = row({ itemId: item.id });
    await run('_onEditItem', target);
    expect(item.sheet.render).toHaveBeenCalledWith(true);
    await run('_onToggleEquip', target);
    expect(item.update).toHaveBeenCalledWith({ 'system.equipped': true });
    await run('_onDeleteItem', target);
    actor.items.clear();
    await run('_onDeleteItem', target);
    await run('_onToggleEquip', target);
    expect(item.delete).toHaveBeenCalledTimes(1);
    expect(item.update).toHaveBeenCalledTimes(1);
  });

  it('stops an ammunition edit bubbling into the weapon row', async () => {
    await run('_onEditAmmo', { dataset: { itemId: item.id } });
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(item.sheet.render).toHaveBeenCalledWith(true);
  });

  it.each([
    ['_onUsePsychicPower', 'executeDamage'], ['_onWeaponAttack', 'executeAttack'],
    ['_onWeaponDamage', 'executeDamage'], ['_onWeaponUnjam', 'clearJam']
  ])('routes %s to its document and ignores stale targets', async (action, method) => {
    const target = { dataset: { itemId: item.id } };
    const handler = router[method] ?? game.deathwatch.CombatHelper[method];
    await run(action, target);
    actor.items.clear();
    await run(action, target);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith(actor, item);
  });

  it.each(['Chapter', 'Specialty'])('clears linked and dangling %s references', async kind => {
    const field = kind.toLowerCase() + 'Id';
    for (const id of [item.id, 'deleted', '']) {
      actor.system[field] = id;
      await run('_onRemove' + kind);
    }
    expect(item.delete).toHaveBeenCalledTimes(1);
    expect(actor.update).toHaveBeenCalledTimes(3);
    expect(actor.update).toHaveBeenCalledWith({ ['system.' + field]: '' });
    expect(sheet.render).toHaveBeenCalledTimes(3);
  });

  it('stores expanded and collapsed states without losing sibling preferences', async () => {
    const section = { dataset: { section: 'armor' }, classList: {
      toggle: jest.fn(), contains: jest.fn().mockReturnValueOnce(true).mockReturnValueOnce(false)
    } };
    actor.getFlag = () => ({ weapons: true });
    actor.setFlag = jest.fn();
    for (const collapsed of [true, false]) {
      await run('_onToggleSection', { closest: () => section });
      expect(actor.setFlag).toHaveBeenLastCalledWith('deathwatch', 'collapsedGearSections', { weapons: true, armor: collapsed });
    }
    await run('_onToggleSection', { closest: () => null });
    expect(actor.setFlag).toHaveBeenCalledTimes(2);
  });
});

describe('Item template data and edits', () => {
  it.each([['chapter', 'solo', 'chapter.webp'], ['specialty', 'squad', 'role.webp'], ['generic', '', 'item.webp']])(
    'selects the %s ability background and mode', async (abilityCategory, modeRequirement, backgroundImage) => {
      item.type = 'special-ability';
      item.img = 'item.webp';
      item.system = { abilityCategory, modeRequirement, chapterImg: 'chapter.webp', specialtyImg: 'role.webp' };
      item.parent = { getRollData: () => ({ rank: 5 }) };
      expect(await itemSheet._prepareContext({})).toMatchObject({
        backgroundImage, glowColor: modeRequirement || 'none', rollData: { rank: 5 }, cssClass: 'locked'
      });
    }
  );

  it('keeps an imported ammo family selectable and limits creation to an editing active GM', async () => {
    item.type = 'ammunition';
    item.system.ammoFamilies = ['off-world', '', 'off-world'];
    game.user.isActiveGM = true;
    Object.defineProperty(itemSheet, 'isEditable', { value: true });
    const view = await itemSheet._prepareContext({});
    expect(view.ammoFamilyOptions.filter(entry => entry.value === 'off-world')).toEqual([{ value: 'off-world', label: 'off-world' }]);
    expect(view.canCreateAmmoFamily).toBe(true);
    game.user.isActiveGM = false;
    expect((await itemSheet._prepareContext({})).canCreateAmmoFamily).toBe(false);
  });

  it('initializes independent rank forms and resolves known talent names without discarding missing costs', async () => {
    item.type = 'specialty';
    game.packs.set('deathwatch.talents', { index: new Map([['id', { name: 'Known' }]]) });
    const first = await itemSheet._prepareContext({});
    expect(first.system.rankCosts['1'].talents).not.toBe(first.system.rankCosts['8'].talents);
    first.system.rankCosts['1'].talents = { id: 100, missing: 200 };
    const context = await itemSheet._prepareContext({});
    expect(context.talentNames).toEqual({ id: 'Known' });
    expect(context.system.rankCosts['1'].talents.missing).toBe(200);
  });

  it('resolves embedded armor histories and skips broken links', async () => {
    item.parent = actor;
    actor.getRollData = () => ({});
    actor.items.set('h', { id: 'h', name: 'Relic', img: 'relic.webp' });
    item.system.attachedHistories = ['missing', 'h'];
    const context = await itemSheet._prepareContext({});
    expect(context.system.attachedHistories).toEqual([{ _id: 'h', name: 'Relic', img: 'relic.webp' }]);
  });

  it('displays local, pack and inline qualities with their overrides and derived badges', async () => {
    item.type = 'weapon';
    item.parent = actor;
    actor.getRollData = () => ({});
    actor.items.set('local', { name: 'Local', system: { value: 4 } });
    game.packs.set('deathwatch.weapon-qualities', { index: new Map([['pack', { name: 'Packed' }]]) });
    item.system = { effectiveBlast: 3, effectiveFelling: 2, attachedQualities: [
      'local', 'pack', {}, 'missing', { id: 'toxic', name: 'Toxic', rating: 2, value: 1 },
      { id: 'custom', name: 'Custom', formula: '1d5', value: 4 }
    ] };
    const context = await itemSheet._prepareContext({});
    expect(context.attachedQualities.map(q => [q.name, q.system.value])).toEqual([
      ['Local', 4], ['Packed', undefined], ['Toxic', 2], ['Custom', '1d5'], ['Blast', 3], ['Felling', 2]
    ]);
    expect(context.attachedQualities.slice(-2).every(q => q.isEffective)).toBe(true);
  });

  it.each([
    ['talent', '', 'talent'], ['trait', '', 'trait'], ['armor', '', 'equipment'],
    ['gear', 'chapter-icon', 'chapter'], ['gear', '', 'equipment'], ['weapon', '', 'circumstance']
  ])('creates an enabled modifier for %s %s', async (type, key, expected) => {
    item.type = type;
    item.system.key = key;
    jest.spyOn(foundry.utils, 'randomID').mockReturnValue('fixed');
    await itemAction('_onModifierCreate');
    expect(item.update).toHaveBeenCalledWith({ 'system.modifiers': [
      expect.objectContaining({ _id: 'fixed', type: expected, enabled: true, modifier: '0' })
    ] });
    expect(itemSheet.render).toHaveBeenCalledTimes(1);
  });

  it('toggles and deletes an embedded modifier using its row while ignoring stale toggles', async () => {
    const keep = { _id: 'other', enabled: true };
    item.system.modifiers = [keep, { _id: 'chosen', enabled: true }];
    await itemAction('_onToggleModifierEnabled', row({ modifierId: 'absent' }));
    expect(item.update).not.toHaveBeenCalled();
    const target = row({ modifierId: 'chosen' });
    await itemAction('_onToggleModifierEnabled', target);
    expect(item.update).toHaveBeenCalledWith({ 'system.modifiers': [keep, { _id: 'chosen', enabled: false }] });
    await itemAction('_onModifierDelete', target);
    expect(item.update).toHaveBeenLastCalledWith({ 'system.modifiers': [keep] });
  });

  it('removes legacy and structured quality references without changing other ratings', async () => {
    const keep = { id: 'keep', value: 4 };
    item.system.attachedQualities = ['old', keep, { id: 'old' }];
    await itemAction('_onQualityRemove', { dataset: { qualityId: 'old' } });
    expect(item.update).toHaveBeenCalledWith({ 'system.attachedQualities': [keep] });
  });
});

describe('Foundry item drops', () => {
  beforeEach(() => editor.getDragEventData.mockReturnValue({ type: 'Item' }));

  it.each(['Chapter', 'Specialty'])('replaces the previous %s only after a matching drop is resolved', async kind => {
    const type = kind.toLowerCase();
    actor.system[type + 'Id'] = item.id;
    const drop = () => DropHandlers['_onDrop' + kind](event, actor);
    const external = { type, toObject: () => ({ type, name: 'Imported' }) };
    Item.implementation.fromDropData.mockResolvedValueOnce(null).mockResolvedValueOnce(item).mockResolvedValueOnce(external);
    await drop();
    await drop();
    expect(item.delete).not.toHaveBeenCalled();
    expect(Item.create).not.toHaveBeenCalled();
    await drop();
    expect(item.delete).toHaveBeenCalledTimes(1);
    expect(Item.create).toHaveBeenCalledWith(external.toObject(), { parent: actor });
    expect(actor.update).toHaveBeenCalledWith({ ['system.' + type + 'Id']: 'copy' });
  });

  it('imports a history onto the sole armor when the drop lands between rows', async () => {
    event.currentTarget.dataset = {};
    const history = { type: 'armor-history', toObject: () => ({ name: 'Victory' }) };
    Item.implementation.fromDropData.mockResolvedValueOnce(history);
    await DropHandlers._onDropItemOnItem(event, actor);
    expect(Item.create).toHaveBeenCalledWith(history.toObject(), { parent: actor });
    expect(item.update).toHaveBeenCalledWith({ 'system.attachedHistories': ['copy'] });
  });

  it.each([0, 2])('requires an unambiguous armor destination with %i candidates', async count => {
    actor.items.clear();
    for (let i = 0; i < count; i++) actor.items.set(String(i), { ...item, id: String(i) });
    Item.implementation.fromDropData.mockResolvedValueOnce({ type: 'armor-history', parent: actor });
    await DropHandlers._onDropItemOnItem(event, actor);
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining(count ? 'Multiple' : 'No armor'));
    expect(item.update).not.toHaveBeenCalled();
  });

  it('detects a renamed duplicate by source UUID', async () => {
    const flags = { core: { sourceId: 'Compendium.history.Item.one' } };
    actor.items.set('old', { name: 'Old', flags });
    item.system.attachedHistories = ['old'];
    Item.implementation.fromDropData.mockResolvedValueOnce({ type: 'armor-history', flags, parent: actor, name: 'New' });
    await DropHandlers._onDropItemOnItem(event, actor);
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('already attached'));
    expect(item.update).not.toHaveBeenCalled();
  });

  it('accepts a history once and removes it independently of the other links', async () => {
    item.parent = actor;
    item.system.powerArmorMark = 4;
    item.system.attachedHistories = ['keep'];
    const history = { type: 'armor-history', id: 'new', name: 'Relic', parent: actor };
    actor.items.set(history.id, history);
    Item.implementation.fromDropData.mockResolvedValue(history);
    await itemSheet._onDrop(event);
    expect(item.update).toHaveBeenCalledWith({ 'system.attachedHistories': ['keep', 'new'] });
    item.system.attachedHistories.push('new');
    await itemSheet._onDrop(event);
    expect(ui.notifications.warn).toHaveBeenCalled();
    expect(item.update).toHaveBeenCalledTimes(1);
    await itemAction('_onHistoryRemove', { dataset: { historyId: 'new' } });
    expect(item.update).toHaveBeenLastCalledWith({ 'system.attachedHistories': ['keep'] });
  });
});

describe('Embedded item presentation', () => {
  it('looks up rank purchases once per talent ID and handles incomplete rows', async () => {
    item.type = 'specialty';
    game.deathwatch.config = { Skills: { command: 'Command' } };
    item.system.rankCosts = {
      1: { talents: { known: 100, removed: 200 } }, 2: {}, 3: { talents: { known: 200 } }
    };
    const index = new Map([['known', { name: 'Known' }]]);
    jest.spyOn(index, 'get');
    game.packs.set('deathwatch.talents', { index });
    const data = await itemSheet._prepareContext({});
    expect(data.talentNames).toEqual({ known: 'Known' });
    expect(index.get).toHaveBeenCalledTimes(2);
    expect(data.skillNames).toBe(game.deathwatch.config.Skills);
    expect(item.system.rankCosts['1'].talents.removed).toBe(200);
  });

  it('preserves explicit zero values and prefers stored formula and rating over compendium defaults', async () => {
    item.type = 'weapon';
    const packed = { name: 'Toxic', system: { value: 7 } };
    game.packs.set('deathwatch.weapon-qualities', { index: new Map([['toxic', packed]]) });
    game.items = new Map([['world', { name: 'From world', system: { value: '4' } }]]);
    item.system.attachedQualities = [{ id: 'toxic', value: 3, rating: 0 }, 'world'];
    const { attachedQualities } = await itemSheet._prepareContext({});
    expect(attachedQualities).toMatchObject([
      { name: 'Toxic', system: { value: 0 } }, { name: 'From world', system: { value: '4' } }
    ]);
    expect(packed.system.value).toBe(7);
  });

  it('keeps the world copy free of links to actor-specific histories while preparing a standalone armor sheet', async () => {
    item.system.attachedHistories = ['orphan'];
    const view = await itemSheet._prepareContext({});
    expect(view.system.attachedHistories).toEqual([]);
    expect(item.update).not.toHaveBeenCalled();
  });

  it('applies a confirmed modifier edit to the correct entry without losing its identity or sibling', async () => {
    const old = { _id: 'old', name: 'Old', enabled: false, source: 'Gear' };
    const keep = { _id: 'untouched' };
    item.system.modifiers = [keep, old];
    const { ModifierHelper } = await import('../../src/module/helpers/character/modifiers.mjs');
    const dialog = jest.spyOn(ModifierHelper, '_showEditDialog').mockResolvedValue();
    await itemAction('_onModifierEdit', row({ modifierId: 'gone' }));
    expect(dialog).not.toHaveBeenCalled();
    await itemAction('_onModifierEdit', row({ modifierId: 'old' }));
    const [, save] = dialog.mock.calls[0];
    await save({ name: 'New' });
    expect(item.update).toHaveBeenCalledWith({ 'system.modifiers': [keep, { ...old, name: 'New' }] });
    expect(old.name).toBe('Old');
  });
});

describe('Magazine drag routing', () => {
  it.each(['missing', 'armor', 'another owner', 'world item'])('refuses ammunition from %s', async scenario => {
    item.type = scenario === 'armor' ? 'armor' : 'weapon';
    if (scenario === 'missing') actor.items.clear();
    const ammo = { type: 'ammunition', id: 'box', parent: scenario === 'world item' ? null : { id: 'other' } };
    Item.implementation.fromDropData.mockResolvedValueOnce(ammo);
    await DropHandlers._onDropItemOnItem(event, actor);
    expect(item.update).not.toHaveBeenCalled();
    expect(Item.create).not.toHaveBeenCalled();
    if (item.type === 'weapon' && actor.items.size) {
      expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('inventory'));
    }
  });

  it('rejects an unresolved upgrade and leaves an existing attachment unchanged', async () => {
    item.type = 'weapon';
    item.system.attachedUpgrades = ['sight'];
    actor.items.set('sight', { id: 'sight', type: 'weapon-upgrade', parent: actor, system: {} });
    Item.implementation.fromDropData.mockResolvedValueOnce(null).mockResolvedValueOnce(actor.items.get('sight'));
    await DropHandlers._onDropItemOnItem(event, actor);
    await DropHandlers._onDropItemOnItem(event, actor);
    expect(item.update).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('already attached'));
    expect(Item.create).not.toHaveBeenCalled();
  });
});

it.each(['removeAmmo', 'removeUpgrade'])('never updates a weapon from %s on a locked sheet or missing row', async action => {
  item.type = 'weapon';
  sheet.isEditable = false;
  const target = { dataset: { weaponId: item.id, ammoId: 'm', upgradeId: 'u' } };
  await run('_on' + action[0].toUpperCase() + action.slice(1), target);
  sheet.isEditable = true;
  actor.items.clear();
  await run('_on' + action[0].toUpperCase() + action.slice(1), target);
  expect(item.update).not.toHaveBeenCalled();
  expect(sheet.render).not.toHaveBeenCalled();
  expect(ui.notifications.info).not.toHaveBeenCalled();
});

it('hydrates only resolvable embedded histories and always shows an empty array for detached armor', async () => {
  const history = { id: 'h', name: 'Victory', img: 'victory.webp' };
  actor.items.set('h', history);
  item.parent = actor;
  actor.getRollData = () => ({});
  item.system.attachedHistories = ['h', 'stale'];
  expect((await itemSheet._prepareContext({})).system.attachedHistories).toEqual([
    { _id: 'h', name: 'Victory', img: 'victory.webp' }
  ]);
  delete item.parent;
  expect((await itemSheet._prepareContext({})).system.attachedHistories).toEqual([]);
  expect(item.update).not.toHaveBeenCalled();
});
