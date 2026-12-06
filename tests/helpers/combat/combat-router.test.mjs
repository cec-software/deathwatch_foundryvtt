import { jest } from '@jest/globals';
import { CombatRouter } from '../../../src/module/helpers/combat/combat-router.mjs';

describe('CombatRouter', () => {
  let mockActor;
  let mockWeapon;
  let mockPsychicPower;
  let mockCombatHelper;
  let mockPsychicCombatHelper;
  let mockFlameAttack;
  let mockWeaponQualityHelper;

  it('uses the newest visible successful attack for the same actor, weapon, and token', async () => {
    const sourceToken = { sceneId: 'scene', tokenId: 'source' };
    mockActor.uuid = 'Actor.a';
    mockActor.token = { id: 'source', parent: { id: 'scene' } };
    mockWeapon.uuid = 'Actor.a.Item.w';
    const attackResult = { actorUuid: mockActor.uuid, weaponUuid: mockWeapon.uuid, sourceToken, hits: 1, roll: 24 };
    const message = (result, timestamp, isContentVisible = true) => ({
      timestamp, isContentVisible, getFlag: () => result
    });
    const messages = game.messages;
    game.messages = { contents: [
      message({ ...attackResult, roll: 10 }, 1),
      message(attackResult, 2),
      message({ ...attackResult, actorUuid: 'Actor.other' }, 3),
      message({ ...attackResult, weaponUuid: 'Actor.a.Item.other' }, 4),
      message({ ...attackResult, sourceToken: { ...sourceToken, tokenId: 'other' } }, 5),
      message({ ...attackResult, hits: 0 }, 6),
      message({ ...attackResult, roll: 17 }, 7, false)
    ] };
    try {
      await CombatRouter.executeDamage(mockActor, mockWeapon);
      expect(mockCombatHelper.weaponDamageRoll).toHaveBeenCalledWith(
        mockActor, mockWeapon, expect.objectContaining({ attackResult })
      );
    } finally {
      game.messages = messages;
    }
  });

  beforeEach(() => {
    // Mock actor
    mockActor = {
      id: 'actor-123',
      name: 'Test Marine',
      type: 'character'
    };

    // Mock weapon
    mockWeapon = {
      id: 'weapon-123',
      name: 'Test Weapon',
      type: 'weapon',
      system: {
        dmg: '1d10+5'
      }
    };

    // Mock psychic power
    mockPsychicPower = {
      id: 'power-123',
      name: 'Test Power',
      type: 'psychic-power',
      system: {
        damageFormula: '1d10+10'
      }
    };

    // Mock helpers
    mockCombatHelper = {
      weaponAttackDialog: jest.fn(),
      weaponDamageRoll: jest.fn()
    };

    mockPsychicCombatHelper = {
      focusPowerDialog: jest.fn()
    };

    mockFlameAttack = jest.fn();
    mockWeaponQualityHelper = {
      hasQuality: jest.fn().mockResolvedValue(false)
    };

    // Inject mocks
    CombatRouter._setMocks({
      CombatHelper: mockCombatHelper,
      PsychicCombatHelper: mockPsychicCombatHelper,
      flameAttack: mockFlameAttack,
      WeaponQualityHelper: mockWeaponQualityHelper
    });
  });

  describe('executeAttack', () => {
    it('should route weapon attack to CombatHelper.weaponAttackDialog', async () => {
      await CombatRouter.executeAttack(mockActor, mockWeapon);

      expect(mockCombatHelper.weaponAttackDialog).toHaveBeenCalledWith(mockActor, mockWeapon);
    });

    it('should route psychic power attack to PsychicCombatHelper.focusPowerDialog', async () => {
      await CombatRouter.executeAttack(mockActor, mockPsychicPower);

      expect(mockPsychicCombatHelper.focusPowerDialog).toHaveBeenCalledWith(mockActor, mockPsychicPower);
    });

    it('should throw error for unsupported item type', async () => {
      const mockTalent = {
        id: 'talent-123',
        name: 'Test Talent',
        type: 'talent',
        system: {}
      };

      await expect(CombatRouter.executeAttack(mockActor, mockTalent))
        .rejects.toThrow('Item type "talent" does not support attacks');
    });

    it('should route thrown weapon to GrenadeHelper.executeGrenadeThrow', async () => {
      const thrownWeapon = {
        id: 'grenade-123',
        name: 'Frag Grenade',
        type: 'weapon',
        system: {
          class: 'Thrown',
          dmg: '2d10+2'
        }
      };

      const mockGrenadeHelper = {
        executeGrenadeThrow: jest.fn().mockResolvedValue(undefined)
      };

      CombatRouter._setMocks({
        CombatHelper: mockCombatHelper,
        PsychicCombatHelper: mockPsychicCombatHelper,
        flameAttack: mockFlameAttack,
        WeaponQualityHelper: mockWeaponQualityHelper,
        GrenadeHelper: mockGrenadeHelper
      });

      await CombatRouter.executeAttack(mockActor, thrownWeapon);

      expect(mockGrenadeHelper.executeGrenadeThrow).toHaveBeenCalledWith(mockActor, thrownWeapon);
      expect(mockCombatHelper.weaponAttackDialog).not.toHaveBeenCalled();
    });

    it('should check flame quality before thrown class', async () => {
      const flameThrownWeapon = {
        id: 'weapon-456',
        name: 'Flame Grenade',
        type: 'weapon',
        system: {
          class: 'Thrown',
          dmg: '1d10+4'
        }
      };

      mockWeaponQualityHelper.hasQuality.mockResolvedValue(true);

      await CombatRouter.executeAttack(mockActor, flameThrownWeapon);

      expect(mockCombatHelper.weaponDamageRoll).toHaveBeenCalled();
    });

    it('should handle case-insensitive thrown class detection', async () => {
      const thrownWeapon = {
        id: 'grenade-789',
        name: 'Krak Grenade',
        type: 'weapon',
        system: {
          class: 'THROWN',
          dmg: '3d10+4'
        }
      };

      const mockGrenadeHelper = {
        executeGrenadeThrow: jest.fn().mockResolvedValue(undefined)
      };

      CombatRouter._setMocks({
        CombatHelper: mockCombatHelper,
        PsychicCombatHelper: mockPsychicCombatHelper,
        flameAttack: mockFlameAttack,
        WeaponQualityHelper: mockWeaponQualityHelper,
        GrenadeHelper: mockGrenadeHelper
      });

      await CombatRouter.executeAttack(mockActor, thrownWeapon);

      expect(mockGrenadeHelper.executeGrenadeThrow).toHaveBeenCalledWith(mockActor, thrownWeapon);
    });
  });

  describe('executeDamage', () => {
    it('should show notification for flame weapon and not call damage roll', async () => {
      mockWeaponQualityHelper.hasQuality.mockResolvedValueOnce(true);

      await CombatRouter.executeDamage(mockActor, mockWeapon);

      expect(mockCombatHelper.weaponDamageRoll).not.toHaveBeenCalled();
    });

    it('should route standard weapon damage to CombatHelper.weaponDamageRoll', async () => {
      await CombatRouter.executeDamage(mockActor, mockWeapon);

      expect(mockCombatHelper.weaponDamageRoll).toHaveBeenCalledWith(mockActor, mockWeapon, { attackResult: {} });
    });

    it('should route psychic power damage to PsychicCombatHelper.focusPowerDialog', async () => {
      await CombatRouter.executeDamage(mockActor, mockPsychicPower);

      expect(mockPsychicCombatHelper.focusPowerDialog).toHaveBeenCalledWith(mockActor, mockPsychicPower);
    });

    it('should throw error for unsupported item type', async () => {
      const mockTalent = {
        id: 'talent-123',
        name: 'Test Talent',
        type: 'talent',
        system: {}
      };

      await expect(CombatRouter.executeDamage(mockActor, mockTalent))
        .rejects.toThrow('Item type "talent" does not support damage rolls');
    });
  });
});
