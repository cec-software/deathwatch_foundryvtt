import { jest } from '@jest/globals';
import { ItemDisplayHandlers } from '../../src/module/sheets/shared/handlers/item-display-handlers.mjs';
import { ItemManagementHandlers } from '../../src/module/sheets/shared/handlers/item-management-handlers.mjs';
import { ChatMessageBuilder } from '../../src/module/helpers/ui/chat-message-builder.mjs';
import { CombatRouter } from '../../src/module/helpers/combat/combat-router.mjs';
import { CohesionPanel } from '../../src/module/ui/cohesion-panel.mjs';

describe('Actor inventory controls', () => {
  let actor, item, sheet, click;
  const originalDollar = global.$;

  beforeEach(() => {
    jest.clearAllMocks();
    item = { id: 'selected', name: 'Beacon', system: {}, update: jest.fn(), delete: jest.fn(), sheet: { render: jest.fn() } };
    actor = createMockActor();
    actor.items = new Map([[item.id, item]]);
    actor.update = jest.fn();
    sheet = { render: jest.fn(), _onItemCreate: jest.fn() };
    const handlers = new Map();
    const html = { find: selector => ({ click: callback => handlers.set(selector, callback) }) };
    ItemManagementHandlers.attach(html, actor, sheet);
    ItemDisplayHandlers.attach(html, actor);

    // Foundry stores some identifiers on the surrounding row, others on the button.
    global.$ = target => target;
    click = async (selector, data = {}, row = { itemId: item.id }) => {
      const parent = { data: key => row[key], slideUp: (_, done) => done() };
      const event = {
        preventDefault: jest.fn(), stopPropagation: jest.fn(),
        currentTarget: { data: key => data[key], closest: () => parent, parents: () => parent }
      };
      await handlers.get('.' + selector)(event);
      return event;
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalDollar === undefined) delete global.$;
    else global.$ = originalDollar;
  });

  it.each([true, false])('reverses equipped=%s on the selected item', async equipped => {
    item.system.equipped = equipped;
    const event = await click('item-equip');
    expect(event.preventDefault).toHaveBeenCalled();
    expect(item.update).toHaveBeenCalledWith({ 'system.equipped': !equipped });
  });

  it('passes creation data to the sheet and refreshes after deletion', async () => {
    const event = await click('item-create', { type: 'gear' });
    expect(sheet._onItemCreate).toHaveBeenCalledWith(event);
    await click('item-delete');
    expect(item.delete).toHaveBeenCalledTimes(1);
    expect(sheet.render).toHaveBeenCalledWith(false);
  });

  it('reports a rejected delete without animating a successful removal', async () => {
    item.delete.mockRejectedValueOnce(new Error('Permission denied'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await click('item-delete');
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining('Permission denied'));
    expect(sheet.render).not.toHaveBeenCalled();
  });

  it.each(['chapter', 'specialty'])('clears the %s link with or without its embedded item', async type => {
    const key = type + 'Id';
    actor.system[key] = item.id;
    await click(type + '-remove');
    expect(item.delete).toHaveBeenCalledTimes(1);
    actor.system[key] = 'missing';
    await click(type + '-remove');
    expect(item.delete).toHaveBeenCalledTimes(1);
    expect(actor.update).toHaveBeenCalledTimes(2);
    expect(actor.update).toHaveBeenLastCalledWith({ ['system.' + key]: '' });
  });

  it('removes just the chosen armour history and preserves the source array', async () => {
    item.system.attachedHistories = ['first', 'second'];
    await click('history-remove', { armorId: item.id, historyId: 'first' });
    expect(item.update).toHaveBeenCalledWith({ 'system.attachedHistories': ['second'] });
    expect(item.system.attachedHistories).toEqual(['first', 'second']);
  });

  it('opens the embedded document from either the row or the ammo control', async () => {
    await click('item-edit');
    const event = await click('ammo-edit-btn', { itemId: item.id });
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(item.sheet.render).toHaveBeenCalledTimes(2);
    expect(item.sheet.render).toHaveBeenCalledWith(true);
  });

  it('preserves existing modifiers when adding a new enabled modifier', async () => {
    const existing = { _id: 'old', enabled: false };
    actor.system.modifiers = [existing];
    jest.spyOn(foundry.utils, 'randomID').mockReturnValue('new');
    await click('modifier-create');
    expect(actor.update).toHaveBeenCalledWith({ 'system.modifiers': [
      existing, expect.objectContaining({ _id: 'new', enabled: true, modifier: '0' })
    ] });
    expect(actor.system.modifiers).toHaveLength(1);
  });

  it.each(['delete', 'toggle'])('targets only the chosen modifier for %s', async action => {
    const other = { _id: 'keep', enabled: true };
    actor.system.modifiers = [other, { _id: 'target', enabled: true }];
    await click('modifier-' + action, {}, { modifierId: 'target' });
    const remaining = action === 'delete' ? [other] : [other, { _id: 'target', enabled: false }];
    expect(actor.update).toHaveBeenCalledWith({ 'system.modifiers': remaining });
  });

  it.each(['delete', 'toggle', 'edit'])('rejects %s without a modifier id', async action => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await click('modifier-' + action);
    expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining('Modifier ID not found'));
    expect(actor.update).not.toHaveBeenCalled();
  });

  it.each(['history', 'critical', 'demeanour', 'talent', 'trait', 'implant', 'psychic-power', 'special-ability'])(
    'publishes the selected %s with its owner', async type => {
      const card = jest.spyOn(ChatMessageBuilder, 'createItemCard').mockResolvedValue();
      await click(type + '-show', { itemId: item.id });
      expect(card).toHaveBeenCalledWith(item, actor);
    }
  );

  it('includes the effect in a mode ability announcement instead of sending a second card', async () => {
    item.system = { effect: 'Hold the line', modeRequirement: 'squad' };
    const card = jest.spyOn(ChatMessageBuilder, 'createItemCard').mockResolvedValue();
    await click('special-ability-show');
    expect(ChatMessage.create).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining('Hold the line') }));
    expect(card).not.toHaveBeenCalled();
  });

  it('routes psychic and squad actions to the correct actor and item', async () => {
    const power = jest.spyOn(CombatRouter, 'executeDamage').mockResolvedValue();
    const squad = jest.spyOn(CohesionPanel, 'activateSquadAbility').mockResolvedValue();
    await click('psychic-power-use');
    expect(power).toHaveBeenCalledWith(actor, item);
    const event = await click('squad-ability-activate', { itemId: item.id });
    expect(event.stopPropagation).toHaveBeenCalled();
    expect(squad).toHaveBeenCalledWith(actor, item);
  });
});

describe('Attachment removal controls', () => {
  let actor, gun, fire, box, click;
  const initial = global.$;

  beforeEach(() => {
    jest.clearAllMocks();
    actor = createMockActor();
    box = { id: 'mag', type: 'ammunition', system: {} };
    fire = { id: 'upgrade', type: 'weapon-upgrade', system: { key: 'fire-selector' } };
    gun = { id: 'w', type: 'weapon', system: {
      attachedUpgrades: [{ id: fire.id }], loadedAmmo: box.id, fireSelectorAmmoIds: [box.id]
    }, update: jest.fn() };
    actor.items = new Map([[gun.id, gun], [fire.id, fire], [box.id, box]]);
    const handlers = {};
    global.$ = button => button;
    ItemManagementHandlers.attach({ find: selector => ({ click: fn => { handlers[selector] = fn; } }) }, actor, { _onItemCreate: jest.fn() });
    const ids = { ammoId: box.id, weaponId: gun.id, upgradeId: fire.id };
    click = selector => handlers[selector]({ currentTarget: { data: key => ids[key] } });
  });

  afterEach(() => {
    if (initial === undefined) delete global.$;
    else global.$ = initial;
  });

  it('leaves a jammed magazine in place and reports success only after a later removal', async () => {
    Object.assign(gun.system, { jammed: true, jammedAmmoId: box.id });
    await click('.ammo-remove');
    expect(gun.update).not.toHaveBeenCalled();
    expect(ui.notifications.info).not.toHaveBeenCalled();
    gun.system.jammed = false;
    await click('.ammo-remove');
    expect(gun.update).toHaveBeenCalledWith({ 'system.loadedAmmo': null, 'system.fireSelectorAmmoIds': [] });
    expect(ui.notifications.info).toHaveBeenCalledWith('Ammunition removed.');
  });

  it('prevents removal of a jammed selector and keeps the valid magazine after detaching it', async () => {
    gun.system.jammed = true;
    await click('.upgrade-remove');
    expect(gun.update).not.toHaveBeenCalled();
    expect(ui.notifications.info).not.toHaveBeenCalled();
    gun.system.jammed = false;
    await click('.upgrade-remove');
    expect(gun.update).toHaveBeenCalledWith({
      'system.attachedUpgrades': [], 'system.loadedAmmo': box.id, 'system.fireSelectorAmmoIds': []
    });
    expect(ui.notifications.info).toHaveBeenCalledWith('Weapon upgrade removed.');
  });
});
