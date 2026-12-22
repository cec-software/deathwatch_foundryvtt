import { jest } from '@jest/globals';
import { DeathwatchActorSheetV2 } from '../../src/module/sheets/actor-sheet-v2.mjs';
import { DropHandlers } from '../../src/module/sheets/shared/handlers/drop-handlers.mjs';
import { getFireSelectorState } from '../../src/module/helpers/combat/fire-selector.mjs';
import { detachUpgrade, handleAmmunitionLoadUpdate, removeMagazine } from '../../src/module/sheets/shared/handlers/ammunition-handlers.mjs';

/**
 * Tests for item-on-item drop handlers in actor sheet.
 *
 * These tests verify the fix for the bug where event.currentTarget becomes null
 * after async operations (await), causing "Cannot read properties of null (reading 'dataset')".
 *
 * Root cause: JavaScript event objects reset currentTarget to null after event dispatch.
 * When code uses await (yielding control), currentTarget is lost.
 *
 * The Foundry drop handler resolves the item before delegating to the
 * actor sheet. The inventory row remains available via event.target.
 */
describe('DeathwatchActorSheetV2 - Drop Handlers', () => {
  let mockActor;
  let sheet;
  let mockEvent;
  let mockDroppedItem;
  let mockTargetElement;

  async function dispatchItemDrop(event) {
    const row = event.currentTarget;
    event.target = { closest: () => row };
    const item = await Item.implementation.fromDropData({ type: 'Item' });
    event.currentTarget = null;
    return DeathwatchActorSheetV2.prototype._onDropItem.call(sheet, event, item);
  }

  beforeEach(() => {
    jest.clearAllMocks();

    // Mock target element with dataset
    mockTargetElement = {
      dataset: {
        itemId: 'armor123'
      }
    };

    // Mock event object
    mockEvent = {
      preventDefault: jest.fn(),
      stopPropagation: jest.fn(),
      currentTarget: mockTargetElement,
      dataTransfer: {
        getData: jest.fn()
      }
    };

    // Mock actor with items collection
    mockActor = {
      _id: 'actor1',
      name: 'Test Marine',
      type: 'character',
      system: {},
      items: new Map([
        ['armor123', {
          _id: 'armor123',
          name: 'Power Armor',
          type: 'armor',
          system: {
            attachedHistories: []
          },
          update: jest.fn().mockResolvedValue(true)
        }],
        ['weapon123', {
          _id: 'weapon123',
          name: 'Bolter',
          type: 'weapon',
          system: {
            attachedUpgrades: []
          },
          update: jest.fn().mockResolvedValue(true)
        }]
      ]),
      getRollData: jest.fn(() => ({})),
      isOwner: true
    };

    // Make items.get() work with Map
    mockActor.items.get = jest.fn((id) => {
      return mockActor.items.has(id) ? Array.from(mockActor.items.values()).find(i => i._id === id) : undefined;
    });

    // Mock sheet instance
    sheet = {
      actor: mockActor,
      _onDropItemOnItem: DeathwatchActorSheetV2.prototype._onDropItemOnItem
    };

    // Mock global Foundry APIs
    global.Item = {
      implementation: {
        fromDropData: jest.fn(),
      },
      create: jest.fn()
    };

    global.foundry = {
      utils: { escapeHTML: text => text },
      applications: {
        ux: {
          TextEditor: {
            implementation: {
              getDragEventData: jest.fn()
            }
          }
        }
      }
    };

    global.ui = {
      notifications: {
        warn: jest.fn(),
        info: jest.fn()
      }
    };
  });

  describe('Fire Selector ammunition drops', () => {
    let weapon;
    let ordinary;
    let ammo;

    beforeEach(() => {
      game.users = { activeGM: game.user };
      mockActor.id = 'actor1';
      weapon = mockActor.items.get('weapon123');
      weapon.system = { class: 'Basic', clip: '28', ammoFamily: 'bolt', attachedUpgrades: [{ id: 'selector' }], loadedAmmo: 'standard' };
      mockActor.items.set('selector', { _id: 'selector', type: 'weapon-upgrade', system: { key: 'fire-selector' } });
      ordinary = { _id: 'ordinary', name: 'Bolt pistol', type: 'weapon', system: { clip: '12', ammoFamily: 'bolt' }, update: jest.fn() };
      mockActor.items.set(ordinary._id, ordinary);
      for (const gun of [weapon, ordinary]) {
        gun.update.mockImplementation(async changes => {
          for (const [key, value] of Object.entries(changes)) gun.system[key.slice(7)] = value;
        });
      }
      ammo = Object.fromEntries(['standard', 'kraken', 'hellfire', 'spare'].map(id => {
        const item = {
          id, _id: id, name: id, type: 'ammunition', parent: mockActor,
          system: { capacity: { value: 8 }, ammoFamilies: ['bolt'] }
        };
        mockActor.items.set(id, item);
        return [id, item];
      }));
      mockTargetElement.dataset.itemId = weapon._id;
      foundry.applications.ux.TextEditor.implementation.getDragEventData.mockReturnValue({ type: 'Item' });
    });

    async function drop(itemId, target = weapon) {
      const event = { ...mockEvent, currentTarget: { dataset: { itemId: target._id } } };
      Item.implementation.fromDropData.mockResolvedValueOnce(ammo[itemId]);
      await dispatchItemDrop(event);
    }

    it('seeds the legacy load and enforces capacity and reservations across drop paths', async () => {
      expect(getFireSelectorState(weapon, mockActor.items).magazineIds).toEqual(['standard']);
      expect(weapon.update).not.toHaveBeenCalled();

      await drop('kraken');
      Item.implementation.fromDropData.mockImplementationOnce(async () => {
        mockEvent.currentTarget = null;
        return ammo.hellfire;
      });
      await DropHandlers._onDropItemOnItem(mockEvent, mockActor);
      expect(weapon.system).toMatchObject({
        fireSelectorAmmoIds: ['standard', 'kraken', 'hellfire'],
        loadedAmmo: 'standard'
      });
      await drop('kraken', ordinary);
      await drop('standard');
      await drop('spare');
      expect(weapon.update).toHaveBeenCalledTimes(2);
      expect(ordinary.update).not.toHaveBeenCalled();
      await drop('spare', ordinary);
      expect(ordinary.system.loadedAmmo).toBe('spare');
    });

    it('serializes overlapping drops and rejects an ordinary weapon’s loaded magazine', async () => {
      ordinary.system.loadedAmmo = 'hellfire';
      await Promise.all([drop('kraken'), drop('spare')]);
      await drop('hellfire');
      expect(weapon.system.fireSelectorAmmoIds).toEqual(['standard', 'kraken', 'spare']);
      expect(weapon.update).toHaveBeenCalledTimes(2);
    });

    it('keeps a jammed magazine reserved while allowing a different selection', async () => {
      weapon.system.jammed = true;
      weapon.system.jammedAmmoId = 'standard';
      weapon.system.loadedAmmo = 'kraken';
      weapon.system.fireSelectorAmmoIds = ['standard', 'kraken'];

      expect(await removeMagazine(mockActor, weapon, 'standard')).toBe(false);
      expect(await detachUpgrade(mockActor, weapon, 'selector')).toBe(false);
      await drop('standard', ordinary);

      expect(weapon.system.loadedAmmo).toBe('kraken');
      expect(weapon.update).not.toHaveBeenCalled();
      expect(ordinary.update).not.toHaveBeenCalled();
    });

    it('lets only one remote request reserve the same magazine', async () => {
      const gm = { id: 'gm', isGM: true };
      const player = { id: 'player' };
      const oldUser = game.user;
      game.user = gm;
      game.users = Object.assign(new Map([[gm.id, gm], [player.id, player]]), { activeGM: gm });
      const requests = {
        Request000000001: { weaponId: 'weapon123', ammoId: 'kraken' },
        Request000000002: { weaponId: 'ordinary', ammoId: 'kraken' }
      };
      mockActor.getFlag = jest.fn((_scope, key) => requests[key.split('.')[1]]);
      mockActor.setFlag = jest.fn();
      mockActor.testUserPermission = jest.fn(user => user === player);
      const submit = id => handleAmmunitionLoadUpdate(mockActor, {
        flags: { deathwatch: { ammoLoadRequests: { [id]: requests[id] } } }
      }, player.id);

      try {
        await Promise.all(Object.keys(requests).map(submit));
        expect(weapon.system.fireSelectorAmmoIds).toEqual(['standard', 'kraken']);
        expect(ordinary.update).not.toHaveBeenCalled();
        expect(mockActor.setFlag.mock.calls.map(([, , result]) => result.ok)).toEqual([true, false]);
        expect(mockActor.testUserPermission).toHaveBeenCalledWith(player, 'OWNER');
      } finally {
        game.user = oldUser;
      }
    });
  });

  describe('_onDropItemOnItem - Armor History', () => {
    beforeEach(() => {
      // Mock dropped armor-history item from compendium (no parent)
      mockDroppedItem = {
        _id: 'history1',
        name: 'Battle Honors',
        type: 'armor-history',
        parent: null,
        uuid: 'Compendium.deathwatch.armor-histories.Item.history1',
        toObject: jest.fn(() => ({
          _id: 'history1',
          name: 'Battle Honors',
          type: 'armor-history',
          system: {}
        })),
        flags: {
          core: {
            sourceId: 'Compendium.deathwatch.armor-histories.history1'
          }
        }
      };

      // Setup mock responses
      global.foundry.applications.ux.TextEditor.implementation.getDragEventData.mockReturnValue({
        type: 'Item'
      });
      global.Item.implementation.fromDropData.mockResolvedValue(mockDroppedItem);
    });

    test('should not crash when currentTarget accessed after Item.create() await', async () => {
      // Mock Item.create to return imported item, and CLEAR currentTarget during the await
      const mockImportedItem = {
        id: 'history1-imported',
        name: 'Battle Honors',
        type: 'armor-history'
      };

      // Create a promise that clears currentTarget when awaited (simulates real browser behavior)
      global.Item.create.mockImplementation(async () => {
        mockEvent.currentTarget = null; // Simulate browser clearing currentTarget
        return mockImportedItem;
      });

      // Should NOT throw after fix (currentTarget extracted before await)
      await expect(
        dispatchItemDrop(mockEvent)
      ).resolves.not.toThrow();
    });

    test('should extract dataset.itemId before await operations', async () => {
      const mockImportedItem = {
        id: 'history1-imported',
        name: 'Battle Honors',
        type: 'armor-history'
      };

      // Mock Item.create to clear currentTarget (simulating browser behavior)
      global.Item.create.mockImplementation(async () => {
        mockEvent.currentTarget = null;
        return mockImportedItem;
      });

      // With fix, this should work even though currentTarget becomes null
      // Without fix, this would throw
      await dispatchItemDrop(mockEvent);

      // Verify armor was updated with the history
      const armorItem = Array.from(mockActor.items.values()).find(i => i._id === 'armor123');
      expect(armorItem.update).toHaveBeenCalledWith({
        "system.attachedHistories": ['history1-imported']
      });
    });

    test('should attach history to armor item successfully', async () => {
      // Item already in actor inventory (has parent) - needs .id property
      mockDroppedItem.parent = mockActor;
      mockDroppedItem.id = 'history1'; // Foundry uses .id not ._id

      await dispatchItemDrop(mockEvent);

      const armorItem = Array.from(mockActor.items.values()).find(i => i._id === 'armor123');
      expect(armorItem.update).toHaveBeenCalledWith({
        "system.attachedHistories": ['history1']
      });
      expect(global.ui.notifications.info).toHaveBeenCalledWith('Battle Honors attached to Power Armor.');
    });
  });

  test.each([true, false])('records a world Item source only for an Actor owner (%s)', async isOwner => {
    mockActor.isOwner = isOwner;
    const sidebar = {
      uuid: 'Item.sidebar',
      type: 'weapon',
      toObject: () => ({ name: 'Godwyn Bolter', type: 'weapon' })
    };
    Item.implementation.fromDropData.mockResolvedValue(sidebar);
    mockEvent.currentTarget = { dataset: {} };
    await dispatchItemDrop(mockEvent);
    if (isOwner) {
      expect(Item.create).toHaveBeenCalledWith({
        name: 'Godwyn Bolter', type: 'weapon', flags: { deathwatch: { contentSource: sidebar.uuid } }
      }, { parent: mockActor, keepId: true });
    } else {
      expect(Item.create).not.toHaveBeenCalled();
    }
  });

  test('marks a mixed-source gear stack as ineligible while preserving quantity stacking', async () => {
    const stack = { type: 'gear', name: 'Field Kit', system: { stackable: true, quantity: 2 }, update: jest.fn() };
    const sidebar = { uuid: 'Item.sidebar', type: 'gear', name: 'Field Kit', system: { stackable: true, quantity: 1 } };
    sidebar.toObject = () => ({ name: sidebar.name, type: sidebar.type, system: sidebar.system });
    mockActor.items.find = predicate => [stack].find(predicate);
    mockEvent.currentTarget = { dataset: {} };
    Item.implementation.fromDropData.mockResolvedValue(sidebar);
    await dispatchItemDrop(mockEvent);
    expect(stack.update).toHaveBeenCalledWith({
      'system.quantity': 3, 'flags.deathwatch.mixedContentSources': true
    });
  });

  describe('_onDropItemOnItem - Weapon Upgrade', () => {
    beforeEach(() => {
      // Mock dropped weapon-upgrade item from compendium (no parent)
      mockDroppedItem = {
        id: 'upgrade1',
        name: 'Motion Predictor',
        type: 'weapon-upgrade',
        parent: null,
        toObject: jest.fn(() => ({
          id: 'upgrade1',
          name: 'Motion Predictor',
          type: 'weapon-upgrade',
          system: {}
        }))
      };

      // Update target element to point to weapon
      mockTargetElement.dataset.itemId = 'weapon123';
      mockEvent.currentTarget = mockTargetElement;

      // Setup mock responses
      global.foundry.applications.ux.TextEditor.implementation.getDragEventData.mockReturnValue({
        type: 'Item'
      });
      global.Item.implementation.fromDropData.mockResolvedValue(mockDroppedItem);
    });

    test('should not crash when currentTarget accessed after Item.create() await', async () => {
      // Mock Item.create to return imported item, and CLEAR currentTarget during the await
      const mockImportedItem = {
        id: 'upgrade1-imported',
        name: 'Motion Predictor',
        type: 'weapon-upgrade'
      };

      // Simulate browser clearing currentTarget during async operation
      global.Item.create.mockImplementation(async () => {
        mockEvent.currentTarget = null;
        return mockImportedItem;
      });

      // Should NOT throw after fix (currentTarget extracted before await)
      await expect(
        dispatchItemDrop(mockEvent)
      ).resolves.not.toThrow();
    });

    test('should extract dataset.itemId before await operations', async () => {
      const mockImportedItem = {
        id: 'upgrade1-imported',
        name: 'Motion Predictor',
        type: 'weapon-upgrade'
      };

      // Mock Item.create to clear currentTarget (simulating browser behavior)
      global.Item.create.mockImplementation(async () => {
        mockEvent.currentTarget = null;
        return mockImportedItem;
      });

      // With fix, this should work even though currentTarget becomes null
      await dispatchItemDrop(mockEvent);

      // Verify weapon was updated with the upgrade
      const weaponItem = Array.from(mockActor.items.values()).find(i => i._id === 'weapon123');
      expect(weaponItem.update).toHaveBeenCalledWith({
        "system.attachedUpgrades": [{ id: 'upgrade1-imported' }]
      });
      expect(Item.create).toHaveBeenCalledTimes(1);
    });

    test('should attach upgrade to weapon item successfully', async () => {
      // Item already in actor inventory
      mockDroppedItem.parent = mockActor;

      await dispatchItemDrop(mockEvent);

      const weaponItem = Array.from(mockActor.items.values()).find(i => i._id === 'weapon123');
      expect(weaponItem.update).toHaveBeenCalledWith({
        "system.attachedUpgrades": [{ id: 'upgrade1' }]
      });
      expect(global.ui.notifications.info).toHaveBeenCalledWith('Motion Predictor attached to Bolter.');
    });

    const upgradeDropPaths = [
      ['Actor Sheet V2', event => dispatchItemDrop(event)],
      ['shared handler', event => DropHandlers._onDropItemOnItem(event, mockActor)]
    ];

    test.each(upgradeDropPaths)('%s rejects a Motion Predictor on a single-shot weapon before importing it', async (_, drop) => {
      const weapon = mockActor.items.get('weapon123');
      Object.assign(weapon.system, { class: 'Basic', ammoFamily: 'bolt', rof: 'S/-/-' });
      mockDroppedItem.system = { key: 'motion-predictor' };
      Item.create.mockResolvedValue({ id: 'imported', name: mockDroppedItem.name });

      await drop(mockEvent);

      expect(Item.create).not.toHaveBeenCalled();
      expect(weapon.update).not.toHaveBeenCalled();
      expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringMatching(/semi-auto or full-auto/i));
    });

    test.each(upgradeDropPaths)('%s rejects a second sight and preserves the existing attachment', async (_, drop) => {
      const weapon = mockActor.items.get('weapon123');
      Object.assign(weapon.system, { class: 'Basic', ammoFamily: 'bolt', rof: 'S/3/-', attachedUpgrades: ['sight'] });
      mockActor.items.set('sight', {
        _id: 'sight', type: 'weapon-upgrade', name: 'Red-Dot Laser Sight', system: { key: 'red-dot-laser-sight' }
      });
      mockDroppedItem.system = { key: 'motion-predictor' };
      Item.create.mockResolvedValue({ id: 'imported', name: mockDroppedItem.name });

      await drop(mockEvent);

      expect(Item.create).not.toHaveBeenCalled();
      expect(weapon.update).not.toHaveBeenCalled();
      expect(weapon.system.attachedUpgrades).toEqual(['sight']);
      expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('Red-Dot Laser Sight'));
    });

    test('cleans up a newly imported upgrade when the attachment update is cancelled', async () => {
      const weapon = mockActor.items.get('weapon123');
      weapon.update.mockResolvedValue(undefined);
      const imported = { id: 'imported', name: mockDroppedItem.name, delete: jest.fn() };
      Item.create.mockResolvedValue(imported);

      await dispatchItemDrop(mockEvent);

      expect(imported.delete).toHaveBeenCalledTimes(1);
      expect(ui.notifications.info).not.toHaveBeenCalled();
    });
  });
});
