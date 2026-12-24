import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import { RANGE_MODIFIERS, AIM_MODIFIERS, RATE_OF_FIRE_MODIFIERS, COMBAT_PENALTIES } from "../../src/module/helpers/constants/index.mjs";

describe('CombatHelper', () => {
  describe('servo-arm damage', () => {
    const packSource = path => JSON.parse(readFileSync(new URL(`../../src/packs-source/${path}.json`, import.meta.url), 'utf8'));
    const weaponSource = name => packSource(`weapons/imperial/melee/${name}`);
    const cyberneticCopy = name => {
      const source = packSource(`cybernetics/astartes-${name}`);
      return {
        ...source, id: `actor-${name}`,
        _stats: { compendiumSource: `Compendium.deathwatch.cybernetics.Item.${source._id}` },
        system: { ...source.system, equipped: true }
      };
    };
    const makeActor = items => ({ items, system: { characteristics: { str: { mod: 7 }, ws: { value: 60 } } } });
    const damageOptions = { targetToken: null, attackResult: { roll: 60, targetNumber: 60 } };
    const submitDamage = ({ buttons }) => buttons[0].callback(null, null, {
      element: { querySelector: () => ({ value: '' }) }
    });

    afterEach(() => {
      foundry.applications.api.DialogV2.wait.mockReset().mockResolvedValue(null);
      globalThis.Roll.mockReset();
      jest.restoreAllMocks();
    });

    it.each([
      ['servo-arm-astartes', 'servo-arm', 'servo-arm-exceptional', '2d10 + 14'],
      ['servo-arm-astartes-exceptional', 'servo-arm-exceptional', 'servo-arm', '2d10 + 16'],
      ['servo-harness-arm-astartes', 'servo-harness', 'servo-harness-exceptional', '2d10 + 14'],
      ['servo-harness-arm-astartes-exceptional', 'servo-harness-exceptional', 'servo-harness', '2d10 + 16']
    ])('rolls %s damage from its actor copy in either inventory order', async (weaponName, sourceName, otherName, formula) => {
      const weapon = weaponSource(weaponName);
      const source = cyberneticCopy(sourceName);
      const other = cyberneticCopy(otherName);
      const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(submitDamage);
      const chat = jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue({});
      const roll = jest.spyOn(globalThis, 'Roll').mockImplementation(formula => ({
        evaluate: async () => ({ formula, total: 20, dice: [] })
      }));

      await CombatHelper.weaponDamageRoll(makeActor([other, source]), weapon, damageOptions);
      await CombatHelper.weaponDamageRoll(makeActor([source, other]), weapon, damageOptions);

      expect(dialog).toHaveBeenCalledTimes(2);
      expect(roll.mock.calls).toEqual([[formula], [formula]]);
      expect(chat.mock.calls.map(([data]) => data.content)).toEqual([
        expect.stringContaining('Pen 10 · Impact'), expect.stringContaining('Pen 10 · Impact')
      ]);
    });

    it.each(['missing', 'unequipped'])('blocks attack and damage when the source is %s', async state => {
      const weapon = weaponSource('servo-arm-astartes');
      const source = cyberneticCopy('servo-arm');
      source.system.equipped = false;
      const items = [cyberneticCopy('servo-arm-exceptional')];
      if (state === 'unequipped') items.push(source);
      const actor = makeActor(items);
      const notify = jest.spyOn(FoundryAdapter, 'showNotification').mockImplementation(() => {});
      const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait');

      await CombatHelper.weaponAttackDialog(actor, weapon);
      await CombatHelper.weaponDamageRoll(actor, weapon, damageOptions);

      expect(dialog).not.toHaveBeenCalled();
      expect(notify.mock.calls).toEqual([
        ['warn', expect.stringContaining('cybernetic')], ['warn', expect.stringContaining('cybernetic')]
      ]);
    });

    it('rechecks the source when the damage dialog is submitted', async () => {
      const source = cyberneticCopy('servo-arm');
      const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockResolvedValue(null);
      const notify = jest.spyOn(FoundryAdapter, 'showNotification').mockImplementation(() => {});
      const roll = jest.spyOn(globalThis, 'Roll');

      await CombatHelper.weaponDamageRoll(makeActor([source]), weaponSource('servo-arm-astartes'), damageOptions);
      source.system.equipped = false;
      await submitDamage(dialog.mock.calls[0][0]);

      expect(roll).not.toHaveBeenCalled();
      expect(notify).toHaveBeenCalledWith('warn', expect.stringContaining('cybernetic'));
    });
  });

  it('stores a serializable attack result on the attack message', async () => {
    const createMessage = jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue({});
    try {
      await CombatHelper.createAttackChatMessage(
        { id: 'a', uuid: 'Actor.a' },
        { id: 'w', uuid: 'Actor.a.Item.w', system: {} },
        { total: 24, render: async () => '' },
        '', 'ranged',
        {
          attackResult: { targetNumber: 60, hits: 0, aim: 0, distance: 0, damageProfile: { penetration: 8 } },
          targetToken: { id: 't', document: { parent: { id: 's' } } }
        }
      );
      expect(createMessage.mock.calls[0][0].flags.deathwatch.attackResult).toEqual({
        actorUuid: 'Actor.a', weaponUuid: 'Actor.a.Item.w', attackType: 'ranged',
        roll: 24, targetNumber: 60, hits: 0, aim: 0, distance: 0,
        calledShotLocation: null, rangeLabel: null, damageProfile: { penetration: 8 },
        sourceToken: null, targetToken: { sceneId: 's', tokenId: 't' }
      });
    } finally {
      createMessage.mockRestore();
    }
  });

  it('keeps the selected called shot when another attack occurs with damage open', async () => {
    const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockResolvedValue(null);
    const stop = new Error('stop after reading hit location');
    const locations = jest.spyOn(CombatHelper, 'determineMultipleHitLocations').mockImplementation(() => {
      throw stop;
    });
    try {
      const attackResult = { roll: 24, targetNumber: 60, hits: 1, calledShotLocation: 'Head' };
      const actor = { system: { characteristics: {} } };
      const weapon = { name: 'Test weapon', system: { dmg: '1d10' } };
      await CombatHelper.weaponDamageRoll(actor, weapon, { attackResult });
      await CombatHelper.weaponDamageRoll(actor, weapon, {
        attackResult: { ...attackResult, roll: 31, calledShotLocation: 'Body' }
      });
      const { content, buttons } = dialog.mock.calls[0][0];
      const values = { '#attackRoll': '24', '#targetNumber': '60', '#numHits': '1' };
      expect(content).toContain('value="24"');
      await expect(buttons[0].callback(null, null, {
        element: { querySelector: selector => ({ value: values[selector] }) }
      })).rejects.toThrow(stop);
      expect(locations).toHaveBeenCalledWith('Head', 1);
    } finally {
      locations.mockRestore();
      dialog.mockRestore();
    }
  });

  describe('calculateRangeModifier', () => {
    it('returns point blank for distance <= 2m', () => {
      const result = CombatHelper.calculateRangeModifier(2, 100);
      expect(result.modifier).toBe(RANGE_MODIFIERS.POINT_BLANK);
      expect(result.label).toBe('Point Blank');
    });

    it('returns short for distance < half weapon range', () => {
      const result = CombatHelper.calculateRangeModifier(40, 100);
      expect(result.modifier).toBe(RANGE_MODIFIERS.SHORT);
      expect(result.label).toBe('Short');
    });

    it('returns normal for distance between half and 2x weapon range', () => {
      const result = CombatHelper.calculateRangeModifier(100, 100);
      expect(result.modifier).toBe(RANGE_MODIFIERS.NORMAL);
      expect(result.label).toBe('Normal');
    });

    it('returns long for distance between 2x and 3x weapon range', () => {
      const result = CombatHelper.calculateRangeModifier(250, 100);
      expect(result.modifier).toBe(RANGE_MODIFIERS.LONG);
      expect(result.label).toBe('Long');
    });

    it('returns extreme for distance >= 3x weapon range', () => {
      const result = CombatHelper.calculateRangeModifier(300, 100);
      expect(result.modifier).toBe(RANGE_MODIFIERS.EXTREME);
      expect(result.label).toBe('Extreme');
    });
  });

  describe('getTokenDistance', () => {
    let mockToken1, mockToken2, mockCanvas;

    beforeEach(() => {
      mockToken1 = {
        scene: { id: 'scene1' },
        center: { x: 0, y: 0 }
      };
      mockToken2 = {
        scene: { id: 'scene1' },
        center: { x: 100, y: 100 }
      };
      mockCanvas = {
        grid: {
          measurePath: jest.fn(() => ({ distance: 141.42 }))
        }
      };
      global.canvas = mockCanvas;
    });

    it('returns distance between two tokens', () => {
      const distance = CombatHelper.getTokenDistance(mockToken1, mockToken2);
      expect(distance).toBe(141.42);
      expect(mockCanvas.grid.measurePath).toHaveBeenCalled();
    });

    it('returns null if token1 is missing', () => {
      const distance = CombatHelper.getTokenDistance(null, mockToken2);
      expect(distance).toBeNull();
    });

    it('returns null if token2 is missing', () => {
      const distance = CombatHelper.getTokenDistance(mockToken1, null);
      expect(distance).toBeNull();
    });

    it('returns null if tokens are on different scenes', () => {
      mockToken2.scene.id = 'scene2';
      const distance = CombatHelper.getTokenDistance(mockToken1, mockToken2);
      expect(distance).toBeNull();
    });
  });

  describe('determineHitLocation', () => {
    it('returns Head for reversed roll 01-10', () => {
      expect(CombatHelper.determineHitLocation(1)).toBe('Head');
      expect(CombatHelper.determineHitLocation(20)).toBe('Head');
      expect(CombatHelper.determineHitLocation(50)).toBe('Head');
      expect(CombatHelper.determineHitLocation(10)).toBe('Head');
    });

    it('returns Right Arm for reversed roll 11-20', () => {
      expect(CombatHelper.determineHitLocation(11)).toBe('Right Arm');
      expect(CombatHelper.determineHitLocation(21)).toBe('Right Arm');
      expect(CombatHelper.determineHitLocation(91)).toBe('Right Arm');
      expect(CombatHelper.determineHitLocation(2)).toBe('Right Arm');
    });

    it('returns Left Arm for reversed roll 21-30', () => {
      expect(CombatHelper.determineHitLocation(12)).toBe('Left Arm');
      expect(CombatHelper.determineHitLocation(22)).toBe('Left Arm');
      expect(CombatHelper.determineHitLocation(92)).toBe('Left Arm');
      expect(CombatHelper.determineHitLocation(3)).toBe('Left Arm');
    });

    it('returns Body for reversed roll 31-70', () => {
      expect(CombatHelper.determineHitLocation(13)).toBe('Body');
      expect(CombatHelper.determineHitLocation(34)).toBe('Body');
      expect(CombatHelper.determineHitLocation(66)).toBe('Body');
      expect(CombatHelper.determineHitLocation(7)).toBe('Body');
    });

    it('returns Right Leg for reversed roll 71-85', () => {
      expect(CombatHelper.determineHitLocation(17)).toBe('Right Leg');
      expect(CombatHelper.determineHitLocation(58)).toBe('Right Leg');
      expect(CombatHelper.determineHitLocation(67)).toBe('Right Leg');
      expect(CombatHelper.determineHitLocation(8)).toBe('Right Leg');
    });

    it('returns Left Leg for reversed roll 86-00', () => {
      expect(CombatHelper.determineHitLocation(68)).toBe('Left Leg');
      expect(CombatHelper.determineHitLocation(89)).toBe('Left Leg');
      expect(CombatHelper.determineHitLocation(99)).toBe('Left Leg');
      expect(CombatHelper.determineHitLocation(100)).toBe('Left Leg');
    });
  });

  describe('determineMultipleHitLocations', () => {
    it('returns single location for 1 hit', () => {
      const result = CombatHelper.determineMultipleHitLocations('Head', 1);
      expect(result).toEqual(['Head']);
    });

    it('returns multiple locations for Head hits', () => {
      const result = CombatHelper.determineMultipleHitLocations('Head', 3);
      expect(result).toHaveLength(3);
      expect(result[0]).toBe('Head');
    });

    it('returns multiple locations for Body hits', () => {
      const result = CombatHelper.determineMultipleHitLocations('Body', 4);
      expect(result).toHaveLength(4);
      expect(result[0]).toBe('Body');
    });

    it('alternates arm locations', () => {
      const result = CombatHelper.determineMultipleHitLocations('Right Arm', 4);
      expect(result).toContain('Right Arm');
      expect(result).toContain('Left Arm');
    });

    it('alternates leg locations', () => {
      const result = CombatHelper.determineMultipleHitLocations('Right Leg', 4);
      expect(result).toContain('Right Leg');
      expect(result).toContain('Left Leg');
    });

    it('handles unknown location with Body pattern', () => {
      const result = CombatHelper.determineMultipleHitLocations('Unknown', 2);
      expect(result).toHaveLength(2);
    });
  });

  describe('getArmorValue', () => {
    it('delegates to actor system getArmorValue', () => {
      const mockActor = {
        system: {
          getArmorValue: jest.fn(() => 8)
        }
      };
      expect(CombatHelper.getArmorValue(mockActor, 'Head')).toBe(8);
      expect(mockActor.system.getArmorValue).toHaveBeenCalledWith('Head');
    });
  });

  describe('applyDamage', () => {
    it('delegates to targetActor.system.receiveDamage', async () => {
      const mockActor = {
        system: {
          receiveDamage: jest.fn()
        }
      };
      const options = { damage: 15, penetration: 2, location: 'Body', damageType: 'Impact' };
      await CombatHelper.applyDamage(mockActor, options);
      expect(mockActor.system.receiveDamage).toHaveBeenCalledWith(options);
    });
  });

  describe('hasNaturalTen', () => {
    it('returns true for natural 10 on d10', () => {
      const roll = {
        dice: [{
          faces: 10,
          results: [{ result: 10 }]
        }]
      };
      expect(CombatHelper.hasNaturalTen(roll)).toBe(true);
    });

    it('returns true for natural 5 on d5', () => {
      const roll = {
        dice: [{
          faces: 5,
          results: [{ result: 5 }]
        }]
      };
      expect(CombatHelper.hasNaturalTen(roll)).toBe(true);
    });

    it('returns false for non-max rolls', () => {
      const roll = {
        dice: [{
          faces: 10,
          results: [{ result: 7 }]
        }]
      };
      expect(CombatHelper.hasNaturalTen(roll)).toBe(false);
    });

    it('returns true if any die has max result', () => {
      const roll = {
        dice: [
          { faces: 10, results: [{ result: 3 }] },
          { faces: 10, results: [{ result: 10 }] }
        ]
      };
      expect(CombatHelper.hasNaturalTen(roll)).toBe(true);
    });
  });

  describe('clearJam', () => {
    let mockActor, mockWeapon, mockRoll;

    beforeEach(() => {
      mockWeapon = {
        name: 'Bolter',
        system: {
          jammed: true,
          loadedAmmo: 'ammo123'
        },
        update: jest.fn()
      };

      mockActor = {
        system: {
          characteristics: {
            bs: { value: 40, advances: 5 }
          }
        },
        items: {
          get: jest.fn(() => ({
            update: jest.fn()
          }))
        }
      };

      mockRoll = {
        total: 30,
        toMessage: jest.fn()
      };

      global.Roll = jest.fn().mockImplementation(() => ({
        evaluate: jest.fn().mockResolvedValue(mockRoll)
      }));
    });

    it('warns if weapon not jammed', async () => {
      mockWeapon.system.jammed = false;
      await CombatHelper.clearJam(mockActor, mockWeapon);

      expect(global.ui.notifications.info).toHaveBeenCalledWith('Bolter is not jammed.');
    });

    it('clears jam on successful roll', async () => {
      await CombatHelper.clearJam(mockActor, mockWeapon);

      expect(mockWeapon.update).toHaveBeenCalledWith({ 'system.jammed': false });
    });

    it('fails the Ballistic Skill check when a blinded actor tries to clear a jam', async () => {
      mockActor.statuses = new Set(['blinded']);
      mockRoll.total = 1;

      await CombatHelper.clearJam(mockActor, mockWeapon);

      expect(mockWeapon.update).not.toHaveBeenCalled();
      expect(mockRoll.toMessage.mock.calls[0][0].flavor).toContain('Automatic failure: Blind');
    });

    it.each([19, 249])('keeps the loaded supply with %i rounds on successful clear', async (remaining) => {
      const mockAmmo = { system: { capacity: { value: remaining } }, update: jest.fn() };
      mockActor.items.get.mockReturnValue(mockAmmo);

      await CombatHelper.clearJam(mockActor, mockWeapon);

      expect(mockAmmo.update).not.toHaveBeenCalled();
      expect(mockWeapon.update.mock.calls).toEqual([[{ 'system.jammed': false }]]);
    });

    it('does not clear jam on failed roll', async () => {
      mockRoll.total = 50;
      await CombatHelper.clearJam(mockActor, mockWeapon);

      expect(mockWeapon.update).not.toHaveBeenCalled();
      expect(mockActor.items.get).not.toHaveBeenCalled();
    });

    it('allows a failed unjam to be retried in the next tracked combat round', async () => {
      const previousCombat = game.combat;
      game.combat = { id: 'encounter', started: true, round: 2, combatants: [{ actor: mockActor }] };
      const flags = {};
      mockWeapon.getFlag = jest.fn((_scope, key) => flags[key]);
      mockWeapon.setFlag = jest.fn(async (_scope, key, value) => { flags[key] = value; });
      try {
        mockRoll.total = 50;
        await CombatHelper.clearJam(mockActor, mockWeapon);
        mockRoll.total = 30;
        await CombatHelper.clearJam(mockActor, mockWeapon);
        expect(global.Roll).toHaveBeenCalledTimes(1);
        expect(mockWeapon.update).not.toHaveBeenCalled();

        game.combat.round = 3;
        await CombatHelper.clearJam(mockActor, mockWeapon);
        expect(global.Roll).toHaveBeenCalledTimes(2);
        expect(mockWeapon.update).toHaveBeenCalledWith({
          'system.jammed': false, 'flags.deathwatch.-=failedClearJamRound': null
        });
      } finally {
        game.combat = previousCombat;
      }
    });

    it('preserves both magazines after switching the Fire Selector', async () => {
      const kraken = { update: jest.fn() };
      const standard = { update: jest.fn() };
      mockActor.items = new Map([['kraken', kraken], ['standard', standard]]);
      Object.assign(mockWeapon.system, {
        loadedAmmo: 'standard', jammedAmmoId: 'kraken', fireSelectorAmmoIds: ['kraken', 'standard']
      });

      await CombatHelper.clearJam(mockActor, mockWeapon);

      expect(kraken.update).not.toHaveBeenCalled();
      expect(standard.update).not.toHaveBeenCalled();
      expect(mockWeapon.update).toHaveBeenCalledWith({ 'system.jammed': false, 'system.jammedAmmoId': null });
    });

    it.each([
      [20, 250, '2 Degrees of Success', 'Recovered 1 round or charge'],
      [30, 245, '1 Degree of Success', 'Lost 5 rounds or charges'],
      [40, 245, '0 Degrees of Success', 'Lost 5 rounds or charges'],
      [40, 249, '0 Degrees of Success', 'Lost 1 round or charge', 1],
      [45, 249, '0 Degrees of Failure', 'Ammo unchanged'],
      [50, 248, '1 Degree of Failure', 'Lost 1 round or charge'],
      [60, 247, '2 Degrees of Failure', 'Lost 2 rounds or charges'],
      [70, 244, '3 Degrees of Failure', 'Lost 5 rounds or charges']
    ])('applies the Unjam result for a roll of %i against 40 (ammo remaining: %i)', async (total, remaining, degrees, detail, burstSize = 5) => {
      mockRoll.total = total;
      mockWeapon.id = 'weapon';
      mockWeapon.system.jammedAmmoId = 'original';
      mockWeapon.getFlag = jest.fn((_scope, key) => key === 'jammedBurstSize' ? burstSize : undefined);
      mockActor.items.get.mockReturnValue({
        id: 'original', type: 'ammunition', name: 'Backpack', system: { capacity: { value: 249, max: 250 } }
      });
      mockActor.updateEmbeddedDocuments = jest.fn();

      await CombatHelper.clearJam(mockActor, mockWeapon);

      expect(mockActor.items.get).toHaveBeenCalledWith('original');
      if (remaining === 249) {
        expect(mockActor.updateEmbeddedDocuments).not.toHaveBeenCalled();
      } else {
        expect(mockActor.updateEmbeddedDocuments).toHaveBeenCalledWith('Item', expect.arrayContaining([
          { _id: 'original', 'system.capacity.value': remaining }
        ]));
      }
      expect(mockRoll.toMessage).toHaveBeenCalledWith(expect.objectContaining({
        flavor: expect.stringContaining(degrees)
      }));
      expect(mockRoll.toMessage.mock.calls[0][0].flavor).toContain(detail);
      expect(mockRoll.toMessage.mock.calls[0][0].flavor).toContain('Full Action');
    });

    it('creates chat message with result', async () => {
      await CombatHelper.clearJam(mockActor, mockWeapon);

      expect(mockRoll.toMessage).toHaveBeenCalled();
    });
  });

  describe('rollRighteousFury', () => {
    let mockActor, mockWeapon, mockRoll;

    beforeEach(() => {
      mockActor = { name: 'Test Marine' };
      mockWeapon = { name: 'Bolter' };
      mockRoll = {
        total: 30,
        toMessage: jest.fn()
      };

      global.Roll = jest.fn().mockImplementation(() => ({
        evaluate: jest.fn().mockResolvedValue(mockRoll)
      }));
    });

    it('returns true if confirmation succeeds', async () => {
      const result = await CombatHelper.rollRighteousFury(mockActor, mockWeapon, 50, 'Body');
      expect(result).toBe(true);
    });

    it('returns false if confirmation fails', async () => {
      mockRoll.total = 60;
      const result = await CombatHelper.rollRighteousFury(mockActor, mockWeapon, 50, 'Body');
      expect(result).toBe(false);
    });

    it('creates chat message', async () => {
      await CombatHelper.rollRighteousFury(mockActor, mockWeapon, 50, 'Body');
      expect(mockRoll.toMessage).toHaveBeenCalled();
    });
  });

  describe('weaponAttackDialog', () => {
    beforeEach(() => {
      global.canvas = {
        tokens: { controlled: [] },
        grid: { measurePath: jest.fn(() => ({ distance: 0 })) }
      };
    });

    it('should route to melee dialog for melee weapons', () => {
      const mockActor = {
        system: {
          characteristics: {
            ws: { base: 40, value: 40, advances: {} },
            bs: { base: 40, value: 40, advances: {} }
          }
        },
        getActiveTokens: jest.fn(() => [])
      };
      const mockWeapon = {
        system: { class: 'Melee' }
      };
      
      expect(() => CombatHelper.weaponAttackDialog(mockActor, mockWeapon)).not.toThrow();
    });

    it('should route to ranged dialog for ranged weapons', () => {
      const mockActor = {
        system: {
          characteristics: {
            ws: { base: 40, value: 40, advances: {} },
            bs: { base: 40, value: 40, advances: {} }
          }
        },
        getActiveTokens: jest.fn(() => [])
      };
      const mockWeapon = {
        system: { class: 'Ranged' }
      };
      
      expect(() => CombatHelper.weaponAttackDialog(mockActor, mockWeapon)).not.toThrow();
    });

    it('should route to ranged dialog for weapons without class', () => {
      const mockActor = {
        system: {
          characteristics: {
            ws: { base: 40, value: 40, advances: {} },
            bs: { base: 40, value: 40, advances: {} }
          }
        },
        getActiveTokens: jest.fn(() => [])
      };
      const mockWeapon = {
        system: {}
      };
      
      expect(() => CombatHelper.weaponAttackDialog(mockActor, mockWeapon)).not.toThrow();
    });

    it('should handle case-insensitive melee check', () => {
      const mockActor = {
        system: {
          characteristics: {
            ws: { base: 40, value: 40, advances: {} },
            bs: { base: 40, value: 40, advances: {} }
          }
        },
        getActiveTokens: jest.fn(() => [])
      };
      const mockWeapon = {
        system: { class: 'MELEE' }
      };
      
      expect(() => CombatHelper.weaponAttackDialog(mockActor, mockWeapon)).not.toThrow();
    });
  });

  describe('getWeaponAttackType', () => {
    beforeEach(() => {
      const mockPack = {
        getDocument: jest.fn(async (id) => {
          const docs = {
            'flame': { system: { key: 'flame' } },
            'tearing': { system: { key: 'tearing' } }
          };
          return docs[id] || null;
        })
      };
      global.game.packs = new Map([['deathwatch.weapon-qualities', mockPack]]);
    });

    it('returns melee for melee weapons', async () => {
      const weapon = { system: { class: 'Melee', attachedQualities: [] } };
      expect(await CombatHelper.getWeaponAttackType(weapon)).toBe('melee');
    });

    it('returns melee case-insensitive', async () => {
      const weapon = { system: { class: 'MELEE', attachedQualities: [] } };
      expect(await CombatHelper.getWeaponAttackType(weapon)).toBe('melee');
    });

    it('returns flame for weapons with flame quality', async () => {
      const weapon = { system: { class: 'Basic', attachedQualities: [{ id: 'flame' }] } };
      expect(await CombatHelper.getWeaponAttackType(weapon)).toBe('flame');
    });

    it('returns ranged for normal ranged weapons', async () => {
      const weapon = { system: { class: 'Basic', attachedQualities: [{ id: 'tearing' }] } };
      expect(await CombatHelper.getWeaponAttackType(weapon)).toBe('ranged');
    });

    it('returns ranged for weapons without class', async () => {
      const weapon = { system: { attachedQualities: [] } };
      expect(await CombatHelper.getWeaponAttackType(weapon)).toBe('ranged');
    });

    it('returns ranged for weapons with no qualities', async () => {
      const weapon = { system: { class: 'Pistol' } };
      expect(await CombatHelper.getWeaponAttackType(weapon)).toBe('ranged');
    });

    it('melee takes priority over flame', async () => {
      const weapon = { system: { class: 'Melee', attachedQualities: [{ id: 'flame' }] } };
      expect(await CombatHelper.getWeaponAttackType(weapon)).toBe('melee');
    });
  });

  describe('Horde damage bonuses', () => {
    it('returns 0 when no ammo is loaded', () => {
      const weapon = { system: { loadedAmmo: null, attachedQualities: [] } };
      expect(CombatHelper._getMagnitudeModifierBonus(weapon, {})).toBe(0);
    });

    it('returns 0 when ammo has no magnitude-bonus-damage modifier and no devastating', async () => {
      const weapon = { system: { loadedAmmo: 'ammo1', attachedQualities: [] } };
      const actor = { items: { get: jest.fn(() => ({ system: { modifiers: [{ effectType: 'weapon-damage', modifier: '-2', enabled: true }] } })) } };
      expect(CombatHelper._getMagnitudeModifierBonus(weapon, actor)).toBe(0);
    });

    it('returns bonus from magnitude-bonus-damage modifier', async () => {
      const weapon = { system: { loadedAmmo: 'ammo1', attachedQualities: [] } };
      const actor = { items: { get: jest.fn(() => ({ system: { modifiers: [{ effectType: 'magnitude-bonus-damage', modifier: '1', enabled: true }] } })) } };
      expect(CombatHelper._getMagnitudeModifierBonus(weapon, actor)).toBe(1);
    });

    it('ignores disabled magnitude-bonus-damage modifier', async () => {
      const weapon = { system: { loadedAmmo: 'ammo1', attachedQualities: [] } };
      const actor = { items: { get: jest.fn(() => ({ system: { modifiers: [{ effectType: 'magnitude-bonus-damage', modifier: '1', enabled: false }] } })) } };
      expect(CombatHelper._getMagnitudeModifierBonus(weapon, actor)).toBe(0);
    });

    it('returns devastating value from weapon quality', async () => {
      const weapon = { system: { loadedAmmo: null, attachedQualities: [{ id: 'devastating', value: '2' }] } };
      const actor = {};
      expect(await CombatHelper.getDevastatingRating(weapon, actor)).toBe(2);
    });

    it('keeps the penetration-gated bonus separate from Devastating', async () => {
      const weapon = {
        system: {
          loadedAmmo: 'ammo1',
          attachedQualities: [{ id: 'devastating', value: '2' }]
        }
      };
      const actor = { items: { get: jest.fn(() => ({ system: { modifiers: [{ effectType: 'magnitude-bonus-damage', modifier: '1', enabled: true }] } })) } };
      expect(CombatHelper._getMagnitudeModifierBonus(weapon, actor)).toBe(1);
      expect(await CombatHelper.getDevastatingRating(weapon, actor)).toBe(2);
    });

    it('uses Devastating granted by ammo', async () => {
      const weapon = { system: { loadedAmmo: 'ammo1', attachedQualities: [] } };
      const ammo = { system: { modifiers: [{ effectType: 'weapon-devastating', modifier: '1', enabled: true }] } };
      const actor = { items: { get: jest.fn(() => ammo) } };
      expect(await CombatHelper.getDevastatingRating(weapon, actor)).toBe(1);
      expect(CombatHelper._getMagnitudeModifierBonus(weapon, actor)).toBe(0);
    });
  });

  describe('edge cases', () => {
    it('handles zero damage via receiveDamage', async () => {
      const mockActor = {
        system: { receiveDamage: jest.fn() }
      };
      await CombatHelper.applyDamage(mockActor, { damage: 5, penetration: 0, location: 'Body', damageType: 'Impact' });
      expect(mockActor.system.receiveDamage).toHaveBeenCalled();
    });
  });
});
