import { jest } from '@jest/globals';
import { DeathwatchItemSheetV2 } from '../../src/module/sheets/item-sheet-v2.mjs';
import { MODIFIER_TYPES } from '../../src/module/helpers/constants/modifier-constants.mjs';
import DeathwatchWeapon from '../../src/module/data/item/weapon.mjs';
import { WeaponQualityHelper } from '../../src/module/helpers/combat/weapon-quality-helper.mjs';
import { CUSTOM_AMMO_FAMILIES_SETTING } from '../../src/module/helpers/combat/ammo-compatibility.mjs';

describe('DeathwatchItemSheetV2', () => {
  let sheet;
  let mockItem;

  beforeEach(() => {
    jest.clearAllMocks();

    mockItem = {
      _id: 'item1',
      type: 'weapon',
      name: 'Test Weapon',
      img: 'icon.png',
      system: {
        description: 'Test description',
        modifiers: [],
        attachedQualities: [],
        attachedHistories: [],
        dmg: '1d10+5',
        penetration: 4
      },
      flags: {},
      parent: null,
      actor: null,
      update: jest.fn()
    };

    sheet = Object.create(DeathwatchItemSheetV2.prototype);
    sheet.item = mockItem;
    sheet.document = mockItem;
  });

  it('displays converted weapon ranks without replacing them with compendium defaults', () => {
    const ranks = { concussive: '2', felling: '3', primitive: '6', toxic: '4' };
    const index = new Map(Object.keys(ranks).map(key => [key, { name: key, system: { key, value: '' } }]));
    game.packs.set('deathwatch.weapon-qualities', { index });
    try {
      mockItem.system.attachedQualities = Object.entries(ranks).map(([id, value]) => ({ id, value }));
      const context = {};
      sheet._prepareWeaponData(context, null);
      expect(context.attachedQualities.map(q => q.system.value)).toEqual(Object.values(ranks));
    } finally {
      game.packs.delete('deathwatch.weapon-qualities');
    }
  });

  it('creates a shared family from the weapon sheet and reuses it on the ammo sheet', async () => {
    let customFamilies = {};
    const activeGM = game.user.isActiveGM;
    game.user.isActiveGM = true;
    Object.defineProperty(sheet, 'isEditable', { value: true });
    const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'prompt').mockResolvedValue('Grav Cell');
    const getSetting = game.settings.get.getMockImplementation();
    const setSetting = game.settings.set.getMockImplementation();
    game.settings.get.mockImplementation(() => customFamilies);
    game.settings.set.mockImplementation(async (_scope, _key, value) => { customFamilies = value; });
    try {
      const createFamily = DeathwatchItemSheetV2.DEFAULT_OPTIONS.actions.createAmmoFamily;
      await createFamily.call(sheet);
      const [key] = Object.keys(customFamilies);
      expect(game.settings.set).toHaveBeenCalledWith('deathwatch', CUSTOM_AMMO_FAMILIES_SETTING, { [key]: 'Grav Cell' });
      expect(mockItem.update).toHaveBeenCalledWith({ 'system.ammoFamily': key });

      mockItem.type = 'ammunition';
      mockItem.system.ammoFamilies = ['bolt'];
      await createFamily.call(sheet);
      expect(mockItem.update).toHaveBeenLastCalledWith({ 'system.ammoFamilies': ['bolt', key] });
      expect(game.settings.set).toHaveBeenCalledTimes(1);
    } finally {
      game.user.isActiveGM = activeGM;
      dialog.mockRestore();
      game.settings.get.mockImplementation(getSetting);
      game.settings.set.mockImplementation(setSetting);
    }
  });

  it('shows Untracked on a dash-clip weapon and keeps normal family options on ammo', async () => {
    Object.defineProperty(sheet, 'isEditable', { value: true });
    mockItem._source = { system: mockItem.system };
    Object.assign(mockItem.system, { class: 'Basic', clip: '-', ammoFamily: '' });
    const weaponContext = await sheet._prepareContext({});
    expect(weaponContext.untrackedAmmo).toBe(true);
    expect(weaponContext.ammoFamilyOptions).toBeUndefined();

    mockItem.type = 'ammunition';
    mockItem.system.ammoFamilies = ['bolt'];
    const ammoContext = await sheet._prepareContext({});
    expect(ammoContext.ammoFamilyOptions).toContainEqual({ value: 'bolt', label: 'Bolt' });
    expect(ammoContext.ammoFamilyOptions).not.toContainEqual(expect.objectContaining({ label: 'Untracked' }));
  });

  describe('_onModifierCreate', () => {
    it('creates new modifier with default values', async () => {
      mockItem.system.modifiers = [];
      await DeathwatchItemSheetV2._onModifierCreate.call(sheet, {}, {});
      expect(mockItem.update).toHaveBeenCalledWith({
        'system.modifiers': expect.arrayContaining([
          expect.objectContaining({
            name: 'New Modifier',
            modifier: '0',
            effectType: 'characteristic',
            enabled: true
          })
        ])
      });
    });

    it('appends to existing modifiers', async () => {
      mockItem.system.modifiers = [{ _id: 'existing', name: 'Existing' }];
      await DeathwatchItemSheetV2._onModifierCreate.call(sheet, {}, {});
      const call = mockItem.update.mock.calls[0][0];
      expect(call['system.modifiers']).toHaveLength(2);
      expect(call['system.modifiers'][0].name).toBe('Existing');
    });
  });

  describe('_onModifierDelete', () => {
    it('removes modifier by id', async () => {
      mockItem.system.modifiers = [
        { _id: 'mod-1', name: 'Modifier 1' },
        { _id: 'mod-2', name: 'Modifier 2' }
      ];
      const target = { dataset: { modifierId: 'mod-1' }, closest: jest.fn() };
      await DeathwatchItemSheetV2._onModifierDelete.call(sheet, {}, target);
      expect(mockItem.update).toHaveBeenCalledWith({
        'system.modifiers': [{ _id: 'mod-2', name: 'Modifier 2' }]
      });
    });
  });

  describe('_onToggleModifierEnabled', () => {
    it('toggles modifier enabled state', async () => {
      mockItem.system.modifiers = [
        { _id: 'mod-1', name: 'Modifier 1', enabled: true }
      ];
      const target = { dataset: { modifierId: 'mod-1' }, closest: jest.fn() };
      await DeathwatchItemSheetV2._onToggleModifierEnabled.call(sheet, {}, target);
      expect(mockItem.update).toHaveBeenCalledWith({
        'system.modifiers': [
          { _id: 'mod-1', name: 'Modifier 1', enabled: false }
        ]
      });
    });
  });

  describe('_onHistoryRemove', () => {
    it('removes history from attached histories', async () => {
      mockItem.system.attachedHistories = ['hist-1', 'hist-2'];
      const target = { dataset: { historyId: 'hist-1' } };
      await DeathwatchItemSheetV2._onHistoryRemove.call(sheet, {}, target);
      expect(mockItem.update).toHaveBeenCalledWith({
        'system.attachedHistories': ['hist-2']
      });
    });
  });

  describe('weapon quality drops', () => {
    it('stores attached qualities in alphabetical ID order when adding a quality', async () => {
      mockItem.system.attachedQualities = ['tearing', { id: 'toxic', formula: '1d10' }];
      foundry.applications.ux.TextEditor.implementation.getDragEventData.mockReturnValueOnce({ type: 'Item' });
      Item.implementation.fromDropData.mockResolvedValueOnce({
        id: 'blast', name: 'Blast', type: 'weapon-quality', system: { key: 'blast', value: '5' }
      });

      await sheet._onDrop({ preventDefault: jest.fn(), stopPropagation: jest.fn() });

      expect(mockItem.update).toHaveBeenCalledWith({
        'system.attachedQualities': [{ id: 'blast', name: 'Blast', value: '5' }, 'tearing', { id: 'toxic', formula: '1d10' }]
      });
    });

    it.each([
      ['a compendium quality onto a sidebar weapon', 'tearing', 'tearing', '', false],
      ['a sidebar quality onto an owned weapon', 'world-quality', 'proven', '4', true],
      ['a custom quality without a rule key', 'custom-quality', '', '', true]
    ])('saves and displays %s', async (_description, id, key, value, owned) => {
      const quality = { id, name: 'Dropped Quality', type: 'weapon-quality', system: { key, value } };
      const event = { preventDefault: jest.fn(), stopPropagation: jest.fn() };
      foundry.applications.ux.TextEditor.implementation.getDragEventData.mockReturnValueOnce({ type: 'Item' });
      Item.implementation.fromDropData.mockResolvedValueOnce(quality);
      const compendiumQuality = {
        id: key, name: 'Catalog Quality', system: { key, value: key === 'proven' ? '3' : '' }
      };
      const pack = {
        index: new Map(key ? [[key, compendiumQuality]] : []),
        getDocument: jest.fn(async id => pack.index.get(id))
      };
      game.packs.set('deathwatch.weapon-qualities', pack);
      mockItem.actor = owned ? { items: new Map() } : null;
      mockItem.update.mockImplementation(async changes => {
        mockItem.system.attachedQualities = changes['system.attachedQualities'];
        return mockItem;
      });
      const context = {};
      sheet.render = jest.fn(() => sheet._prepareWeaponData(context, mockItem.actor));

      try {
        await sheet._onDrop(event);
        expect(mockItem.system.attachedQualities).toEqual([
          { id: key || id, name: quality.name, ...(value && { value }) }
        ]);
        expect(sheet.render).toHaveBeenCalled();
        expect(context.attachedQualities).toEqual([
          { _id: key || id, name: quality.name, system: { key: key || undefined, value: key ? value : undefined } }
        ]);
        expect(ui.notifications.info).toHaveBeenCalledWith('Dropped Quality attached to Test Weapon.');
        if (key) expect(await WeaponQualityHelper.hasQuality(mockItem, key)).toBe(true);
        if (value) expect(await WeaponQualityHelper.getProvenRating(mockItem)).toBe(4);
      } finally {
        game.packs.delete('deathwatch.weapon-qualities');
      }
    });

    it('does not announce success when Foundry skips the update', async () => {
      foundry.applications.ux.TextEditor.implementation.getDragEventData.mockReturnValueOnce({ type: 'Item' });
      Item.implementation.fromDropData.mockResolvedValueOnce({
        id: 'tearing', name: 'Tearing', type: 'weapon-quality', system: { key: 'tearing', value: '' }
      });

      await sheet._onDrop({ preventDefault: jest.fn(), stopPropagation: jest.fn() });

      expect(ui.notifications.info).not.toHaveBeenCalled();
      expect(ui.notifications.warn).toHaveBeenCalledWith('Could not attach Tearing to Test Weapon.');
    });

    it('converts legacy string entries without losing existing ratings', () => {
      const source = { attachedQualities: ['tearing', { id: 'proven', value: '3' }] };

      expect(DeathwatchWeapon.migrateData(source).attachedQualities).toEqual([
        { id: 'tearing' }, { id: 'proven', value: '3' }
      ]);
    });
  });

  describe('_onQualityRemove', () => {
    it('removes quality (string format)', async () => {
      mockItem.system.attachedQualities = ['qual-1', 'qual-2'];
      const target = { dataset: { qualityId: 'qual-1' } };
      await DeathwatchItemSheetV2._onQualityRemove.call(sheet, {}, target);
      expect(mockItem.update).toHaveBeenCalledWith({
        'system.attachedQualities': ['qual-2']
      });
    });

    it('removes quality (object format)', async () => {
      mockItem.system.attachedQualities = [
        { id: 'qual-1', value: '4' },
        { id: 'qual-2', value: '2' }
      ];
      const target = { dataset: { qualityId: 'qual-1' } };
      await DeathwatchItemSheetV2._onQualityRemove.call(sheet, {}, target);
      expect(mockItem.update).toHaveBeenCalledWith({
        'system.attachedQualities': [{ id: 'qual-2', value: '2' }]
      });
    });
  });

  describe('_prepareSpecialtyData', () => {
    it('adds characteristic labels', () => {
      const context = { system: { rankCosts: {} } };
      sheet._prepareSpecialtyData(context);
      expect(context.characteristics.ws).toBe('Weapon Skill');
      expect(context.characteristics.fs).toBe('Fellowship');
    });

    it('initializes empty rankCosts if missing', () => {
      const context = { system: {} };
      sheet._prepareSpecialtyData(context);
      expect(context.system.rankCosts['1']).toEqual({ skills: {}, talents: {} });
      expect(context.system.rankCosts['8']).toEqual({ skills: {}, talents: {} });
    });
  });

  describe('_prepareArmorData', () => {
    it('populates attached histories from actor', () => {
      mockItem.system.attachedHistories = ['hist-1'];
      const mockActor = {
        items: {
          get: jest.fn(() => ({ id: 'hist-1', name: 'Test History', img: 'test.png' }))
        }
      };
      const context = { system: mockItem.system };
      sheet._prepareArmorData(context, mockActor);
      expect(context.system.attachedHistories).toHaveLength(1);
      expect(context.system.attachedHistories[0].name).toBe('Test History');
    });

    it('sets empty array without actor', () => {
      const context = { system: mockItem.system };
      sheet._prepareArmorData(context, null);
      expect(context.system.attachedHistories).toEqual([]);
    });
  });

  describe('getDefaultModifierType', () => {
    describe('Type: Talent', () => {
      it('should return MODIFIER_TYPES.TALENT for talent items', () => {
        mockItem.type = 'talent';
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.TALENT);
      });
    });

    describe('Type: Trait', () => {
      it('should return MODIFIER_TYPES.TRAIT for trait items', () => {
        mockItem.type = 'trait';
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.TRAIT);
      });
    });

    describe('Type: Armor', () => {
      it('should return MODIFIER_TYPES.EQUIPMENT for armor items', () => {
        mockItem.type = 'armor';
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.EQUIPMENT);
      });
    });

    describe('Type: Gear', () => {
      it('should return MODIFIER_TYPES.CHAPTER for chapter trapping gear (key contains "chapter-")', () => {
        mockItem.type = 'gear';
        mockItem.system.key = 'chapter-trapping-relic';
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.CHAPTER);
      });

      it('should return MODIFIER_TYPES.CHAPTER for gear with "chapter-" at start of key', () => {
        mockItem.type = 'gear';
        mockItem.system.key = 'chapter-blessed-icon';
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.CHAPTER);
      });

      it('should return MODIFIER_TYPES.EQUIPMENT for non-chapter gear', () => {
        mockItem.type = 'gear';
        mockItem.system.key = 'standard-gear';
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.EQUIPMENT);
      });

      it('should return MODIFIER_TYPES.EQUIPMENT for gear with undefined key', () => {
        mockItem.type = 'gear';
        mockItem.system.key = undefined;
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.EQUIPMENT);
      });
    });

    describe('Type: Unknown', () => {
      it('should return MODIFIER_TYPES.CIRCUMSTANCE for unknown item types', () => {
        mockItem.type = 'unknown-type';
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.CIRCUMSTANCE);
      });

      it('should return MODIFIER_TYPES.CIRCUMSTANCE for undefined item type', () => {
        mockItem.type = undefined;
        const result = sheet.getDefaultModifierType();
        expect(result).toBe(MODIFIER_TYPES.CIRCUMSTANCE);
      });
    });
  });
});
