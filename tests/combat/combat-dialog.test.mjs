import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { RATE_OF_FIRE_MODIFIERS } from "../../src/module/helpers/constants/index.mjs";

describe('CombatDialogHelper', () => {
  describe('buildAttackModifiers', () => {
    it('calculates total modifiers', () => {
      const result = CombatDialogHelper.buildAttackModifiers({
        bs: 40,
        bsAdv: 5,
        aim: 10,
        autoFire: 10,
        calledShot: -20,
        rangeMod: 10,
        runningTarget: -20,
        miscModifier: 5
      });
      expect(result.modifiers).toBe(0);
      expect(result.targetNumber).toBe(40);
    });

    it('clamps modifiers to -60', () => {
      const result = CombatDialogHelper.buildAttackModifiers({ bs: 40, bsAdv: -100 });
      expect(result.clampedModifiers).toBe(-60);
    });

    it('clamps modifiers to +60', () => {
      const result = CombatDialogHelper.buildAttackModifiers({ bs: 40, bsAdv: 100 });
      expect(result.clampedModifiers).toBe(60);
    });
  });

  describe('buildAttackModifiers - movement penalties', () => {
    it('does not apply movement penalty when isMoving is false', () => {
      const result = CombatDialogHelper.buildAttackModifiers({
        bs: 40,
        autoFire: RATE_OF_FIRE_MODIFIERS.SEMI_AUTO,
        isMoving: false
      });
      expect(result.modifiers).toBe(10); // Only Semi-Auto bonus
      expect(result.targetNumber).toBe(50);
    });

    it('applies -10 penalty for Semi-Auto when moving', () => {
      const result = CombatDialogHelper.buildAttackModifiers({
        bs: 40,
        autoFire: RATE_OF_FIRE_MODIFIERS.SEMI_AUTO,
        isMoving: true
      });
      expect(result.modifiers).toBe(0); // +10 Semi-Auto, -10 movement
      expect(result.targetNumber).toBe(40);
    });

    it('applies -30 penalty for Full-Auto when moving', () => {
      const result = CombatDialogHelper.buildAttackModifiers({
        bs: 40,
        autoFire: RATE_OF_FIRE_MODIFIERS.FULL_AUTO,
        isMoving: true
      });
      expect(result.modifiers).toBe(-10); // +20 Full-Auto, -30 movement
      expect(result.targetNumber).toBe(30);
    });

    it('does not apply movement penalty for Single Shot when moving', () => {
      const result = CombatDialogHelper.buildAttackModifiers({
        bs: 40,
        autoFire: RATE_OF_FIRE_MODIFIERS.SINGLE,
        isMoving: true
      });
      expect(result.modifiers).toBe(0); // No movement penalty for Single
      expect(result.targetNumber).toBe(40);
    });

    it('stacks movement penalty with other modifiers', () => {
      const result = CombatDialogHelper.buildAttackModifiers({
        bs: 40,
        bsAdv: 5,
        aim: 10,
        autoFire: RATE_OF_FIRE_MODIFIERS.FULL_AUTO,
        calledShot: -20,
        isMoving: true
      });
      // +5 bsAdv, +10 aim, +20 Full-Auto, -20 called shot, -30 movement = -15
      expect(result.modifiers).toBe(-15);
      expect(result.targetNumber).toBe(25);
    });
  });

  describe('buildModifierParts', () => {
    it('includes all non-zero modifiers', () => {
      const parts = CombatDialogHelper.buildModifierParts(40, 5, 10, 10, -20, 10, -20, 5);
      expect(parts).toContain('40 Base BS');
      expect(parts).toContain('+5 BS Advances');
      expect(parts).toContain('+10 Aim');
      expect(parts).toContain('+10 Rate of Fire');
      expect(parts).toContain('-20 Called Shot');
      expect(parts).toContain('+10 Range');
      expect(parts).toContain('-20 Running Target');
      expect(parts).toContain('+5 Misc');
    });

    it('excludes zero modifiers', () => {
      const parts = CombatDialogHelper.buildModifierParts(40, 0, 0, 0, 0, 0, 0, 0);
      expect(parts).toHaveLength(1);
      expect(parts[0]).toBe('40 Base BS');
    });

    it('includes BS upgrade modifiers', () => {
      const upgradeModifiers = [
        { name: 'Red-Dot Laser Sight', modifier: '10', effectType: 'characteristic', valueAffected: 'bs', source: 'Red-Dot Laser Sight' }
      ];
      const parts = CombatDialogHelper.buildModifierParts(40, 0, 0, 0, 0, 0, 0, 0, 0, 0, upgradeModifiers);
      expect(parts).toContain('+10 Red-Dot Laser Sight');
    });

    it('excludes non-BS upgrade modifiers', () => {
      const upgradeModifiers = [
        { name: 'Brain Leech Worms', modifier: '2d10+6', effectType: 'weapon-damage', source: 'Brain Leech Worms' }
      ];
      const parts = CombatDialogHelper.buildModifierParts(40, 0, 0, 0, 0, 0, 0, 0, 0, 0, upgradeModifiers);
      expect(parts).not.toContain('Brain Leech Worms');
      expect(parts).toHaveLength(1);
    });
  });

  describe('buildModifierParts - movement display', () => {
    it('does not display movement penalty when zero', () => {
      const parts = CombatDialogHelper.buildModifierParts(
        40, 0, 0, 10, 0, 0, 0, 0, 0, 0, [], 0, '', 0
      );
      expect(parts.join(',')).not.toContain('Moving while firing');
    });

    it('displays -10 movement penalty in modifier parts', () => {
      const parts = CombatDialogHelper.buildModifierParts(
        40, 0, 0, 10, 0, 0, 0, 0, 0, 0, [], 0, '', -10
      );
      expect(parts).toContain('-10 Moving while firing');
    });

    it('displays -30 movement penalty in modifier parts', () => {
      const parts = CombatDialogHelper.buildModifierParts(
        40, 0, 0, 20, 0, 0, 0, 0, 0, 0, [], 0, '', -30
      );
      expect(parts).toContain('-30 Moving while firing');
    });

    it('displays Rate of Fire before movement penalty', () => {
      const parts = CombatDialogHelper.buildModifierParts(
        40, 0, 0, 20, 0, 0, 0, 0, 0, 0, [], 0, '', -30
      );
      const rofIndex = parts.findIndex(p => p.includes('Rate of Fire'));
      const movementIndex = parts.findIndex(p => p.includes('Moving while firing'));
      expect(rofIndex).toBeLessThan(movementIndex);
    });
  });

  describe('calculateHits', () => {
    it('calculates hits for single shot (1 hit only)', () => {
      expect(CombatDialogHelper.calculateHits(30, 50, 10, RATE_OF_FIRE_MODIFIERS.SINGLE)).toBe(1);
      expect(CombatDialogHelper.calculateHits(45, 50, 10, RATE_OF_FIRE_MODIFIERS.SINGLE)).toBe(1);
      expect(CombatDialogHelper.calculateHits(60, 50, 10, RATE_OF_FIRE_MODIFIERS.SINGLE)).toBe(0);
    });

    it('calculates hits for full-auto (1 + 1 per degree)', () => {
      expect(CombatDialogHelper.calculateHits(30, 50, 10, RATE_OF_FIRE_MODIFIERS.FULL_AUTO)).toBe(3);
      expect(CombatDialogHelper.calculateHits(45, 50, 10, RATE_OF_FIRE_MODIFIERS.FULL_AUTO)).toBe(1);
      expect(CombatDialogHelper.calculateHits(10, 50, 10, RATE_OF_FIRE_MODIFIERS.FULL_AUTO)).toBe(5);
    });

    it('calculates hits for semi-auto (1 + 1 per 2 degrees)', () => {
      expect(CombatDialogHelper.calculateHits(30, 50, 10, RATE_OF_FIRE_MODIFIERS.SEMI_AUTO)).toBe(2);
      expect(CombatDialogHelper.calculateHits(45, 50, 10, RATE_OF_FIRE_MODIFIERS.SEMI_AUTO)).toBe(1);
      expect(CombatDialogHelper.calculateHits(10, 50, 10, RATE_OF_FIRE_MODIFIERS.SEMI_AUTO)).toBe(3);
      expect(CombatDialogHelper.calculateHits(20, 50, 10, RATE_OF_FIRE_MODIFIERS.SEMI_AUTO)).toBe(2);
    });

    it('caps hits at maxHits', () => {
      expect(CombatDialogHelper.calculateHits(10, 50, 2, RATE_OF_FIRE_MODIFIERS.FULL_AUTO)).toBe(2);
      expect(CombatDialogHelper.calculateHits(10, 50, 2, RATE_OF_FIRE_MODIFIERS.SEMI_AUTO)).toBe(2);
    });
  });

  describe('determineJamThreshold', () => {
    it('returns 94 for semi-auto', () => {
      expect(CombatDialogHelper.determineJamThreshold(RATE_OF_FIRE_MODIFIERS.SEMI_AUTO)).toBe(94);
    });

    it('returns 94 for full-auto', () => {
      expect(CombatDialogHelper.determineJamThreshold(RATE_OF_FIRE_MODIFIERS.FULL_AUTO)).toBe(94);
    });

    it('returns 96 for single shot', () => {
      expect(CombatDialogHelper.determineJamThreshold(RATE_OF_FIRE_MODIFIERS.SINGLE)).toBe(96);
    });

    it('returns 91 for unreliable weapon on single shot', () => {
      expect(CombatDialogHelper.determineJamThreshold(RATE_OF_FIRE_MODIFIERS.SINGLE, true)).toBe(91);
    });

    it('returns 91 for unreliable weapon on semi-auto', () => {
      expect(CombatDialogHelper.determineJamThreshold(RATE_OF_FIRE_MODIFIERS.SEMI_AUTO, true)).toBe(91);
    });

    it('returns 91 for unreliable weapon on full-auto', () => {
      expect(CombatDialogHelper.determineJamThreshold(RATE_OF_FIRE_MODIFIERS.FULL_AUTO, true)).toBe(91);
    });
  });

  describe('parseRateOfFire', () => {
    it('parses S/2/4 with sufficient ammo', () => {
      const result = CombatDialogHelper.parseRateOfFire('S/2/4', 10);
      expect(result.hasSingle).toBe(true);
      expect(result.hasSemiAuto).toBe(true);
      expect(result.hasFullAuto).toBe(true);
      expect(result.semiAutoRounds).toBe(2);
      expect(result.fullAutoRounds).toBe(4);
    });

    it('parses S/-/- with no auto fire', () => {
      const result = CombatDialogHelper.parseRateOfFire('S/-/-', 10);
      expect(result.hasSingle).toBe(true);
      expect(result.hasSemiAuto).toBe(false);
      expect(result.hasFullAuto).toBe(false);
    });

    it('disables modes with insufficient ammo', () => {
      const result = CombatDialogHelper.parseRateOfFire('S/2/4', 1);
      expect(result.hasSingle).toBe(true);
      expect(result.hasSemiAuto).toBe(false);
      expect(result.hasFullAuto).toBe(false);
    });
  });

  describe('buildRofOptions', () => {
    it('builds options for all available modes', () => {
      const rofData = {
        hasSingle: true,
        hasSemiAuto: true,
        hasFullAuto: true,
        semiAutoRounds: 2,
        fullAutoRounds: 4
      };
      const options = CombatDialogHelper.buildRofOptions(rofData);
      expect(options).toContain('Single (1 round)');
      expect(options).toContain('Semi-Auto');
      expect(options).toContain('Full-Auto');
    });

    it('builds options for single only', () => {
      const rofData = {
        hasSingle: true,
        hasSemiAuto: false,
        hasFullAuto: false
      };
      const options = CombatDialogHelper.buildRofOptions(rofData);
      expect(options).toContain('Single');
      expect(options).not.toContain('Semi-Auto');
    });
  });

  describe('determineRoundsFired', () => {
    it('returns 1 for single shot', () => {
      expect(CombatDialogHelper.determineRoundsFired(RATE_OF_FIRE_MODIFIERS.SINGLE, ['S', '2', '4'])).toBe(1);
    });

    it('returns semi-auto rounds', () => {
      expect(CombatDialogHelper.determineRoundsFired(RATE_OF_FIRE_MODIFIERS.SEMI_AUTO, ['S', '3', '6'])).toBe(3);
    });

    it('returns full-auto rounds', () => {
      expect(CombatDialogHelper.determineRoundsFired(RATE_OF_FIRE_MODIFIERS.FULL_AUTO, ['S', '3', '6'])).toBe(6);
    });
  });

  describe('buildAttackLabel', () => {
    it('builds hit label', () => {
      const label = CombatDialogHelper.buildAttackLabel('Bolter', 50, 2, false);
      expect(label).toContain('Bolter');
      expect(label).toContain('Target: 50');
      expect(label).toContain('HIT!');
      expect(label).toContain('2 Hits');
    });

    it('builds miss label', () => {
      const label = CombatDialogHelper.buildAttackLabel('Bolter', 50, 0, false);
      expect(label).toContain('MISS!');
      expect(label).toContain('0 Hits');
    });

    it('includes jam warning', () => {
      const label = CombatDialogHelper.buildAttackLabel('Bolter', 50, 1, true);
      expect(label).toContain('WEAPON JAMMED!');
    });
  });

  describe('buildAttackFlavor', () => {
    it('returns label when no modifiers', () => {
      const flavor = CombatDialogHelper.buildAttackFlavor('Test Label', []);
      expect(flavor).toBe('Test Label');
    });

    it('includes modifiers in details', () => {
      const flavor = CombatDialogHelper.buildAttackFlavor('Test Label', ['+10 Aim', '+5 Misc']);
      expect(flavor).toContain('Test Label');
      expect(flavor).toContain('<details');
      expect(flavor).toContain('+10 Aim');
      expect(flavor).toContain('+5 Misc');
    });
  });

  describe('buildAttackFlavor with hitsParts', () => {
    it('returns label only when no parts provided', () => {
      const label = 'Test Attack';
      const result = CombatDialogHelper.buildAttackFlavor(label, [], []);
      expect(result).toBe('Test Attack');
    });

    it('adds Hits section when hitsParts provided', () => {
      const label = 'Test Attack';
      const hitsParts = ['Degrees of Success: 8', 'Base Hits: 3', '<strong>Total: 3</strong>'];
      const result = CombatDialogHelper.buildAttackFlavor(label, [], hitsParts);

      expect(result).toContain('<details');
      expect(result).toContain('<summary style="cursor:pointer;font-size:0.9em;">Hits</summary>');
      expect(result).toContain('Degrees of Success: 8');
      expect(result).toContain('Base Hits: 3');
      expect(result).toContain('<strong>Total: 3</strong>');
    });

    it('adds both Hits and Modifiers sections when both provided', () => {
      const label = 'Test Attack';
      const hitsParts = ['Base Hits: 3'];
      const modifierParts = ['BS: 45'];
      const result = CombatDialogHelper.buildAttackFlavor(label, modifierParts, hitsParts);

      expect(result).toContain('Hits</summary>');
      expect(result).toContain('Modifiers</summary>');
      // Hits should appear before Modifiers
      const hitsIndex = result.indexOf('Hits</summary>');
      const modsIndex = result.indexOf('Modifiers</summary>');
      expect(hitsIndex).toBeLessThan(modsIndex);
    });

    it('maintains backward compatibility with only modifierParts', () => {
      const label = 'Test Attack';
      const modifierParts = ['BS: 45', 'Aim: +10'];
      const result = CombatDialogHelper.buildAttackFlavor(label, modifierParts);

      expect(result).toContain('Modifiers</summary>');
      expect(result).not.toContain('Hits</summary>');
    });
  });
});

describe('validateWeaponForAttack', () => {
  it.each(['empty', 'missing', 'uninstalled'])('rejects a selector with an %s active magazine', reason => {
    const weapon = { name: 'Bolter', system: {
      clip: '28', loadedAmmo: 'kraken', attachedUpgrades: [{ id: 'selector' }],
      fireSelectorAmmoIds: reason === 'uninstalled' ? ['other'] : ['kraken']
    } };
    const items = new Map([['selector', { type: 'weapon-upgrade', system: { key: 'fire-selector' } }]]);
    if (reason !== 'missing') {
      items.set('kraken', { type: 'ammunition', system: { capacity: { value: reason === 'empty' ? 0 : 8 } } });
    }
    expect(CombatDialogHelper.validateWeaponForAttack(weapon, { items })).toEqual({
      valid: false, message: 'Bolter is out of ammunition!'
    });
  });

  it('returns invalid if weapon is jammed', () => {
    const weapon = { name: 'Bolter', system: { jammed: true } };
    const actor = { items: { get: () => null } };
    
    const result = CombatDialogHelper.validateWeaponForAttack(weapon, actor);
    
    expect(result.valid).toBe(false);
    expect(result.message).toBe('Bolter is jammed! Clear the jam before firing.');
  });

  it('returns invalid if weapon has no ammo loaded', () => {
    const weapon = { 
      name: 'Bolter', 
      system: { 
        jammed: false,
        clip: '30',
        loadedAmmo: null 
      } 
    };
    const actor = { items: { get: () => null } };
    
    const result = CombatDialogHelper.validateWeaponForAttack(weapon, actor);
    
    expect(result.valid).toBe(false);
    expect(result.message).toBe('Bolter has no ammunition loaded!');
  });

  it('returns invalid if loaded ammo is empty', () => {
    const weapon = { 
      name: 'Bolter', 
      system: { 
        jammed: false,
        clip: '30',
        loadedAmmo: 'ammo1' 
      } 
    };
    const loadedAmmo = { system: { capacity: { value: 0 } } };
    const actor = { items: { get: () => loadedAmmo } };
    
    const result = CombatDialogHelper.validateWeaponForAttack(weapon, actor);
    
    expect(result.valid).toBe(false);
    expect(result.message).toBe('Bolter is out of ammunition!');
  });

  it('returns valid for weapon with ammo', () => {
    const weapon = { 
      name: 'Bolter', 
      system: { 
        jammed: false, 
        clip: '28',
        loadedAmmo: 'ammo1' 
      } 
    };
    const loadedAmmo = { system: { capacity: { value: 20 } } };
    const actor = { items: { get: () => loadedAmmo } };
    
    const result = CombatDialogHelper.validateWeaponForAttack(weapon, actor);
    
    expect(result.valid).toBe(true);
    expect(result.message).toBeUndefined();
  });

  it('returns valid for melee weapon without clip', () => {
    const weapon = { 
      name: 'Power Sword', 
      system: { jammed: false, clip: '' } 
    };
    const actor = { items: { get: () => null } };
    
    const result = CombatDialogHelper.validateWeaponForAttack(weapon, actor);
    
    expect(result.valid).toBe(true);
  });

  it('returns valid for horde even if weapon is jammed', () => {
    const weapon = { name: 'Bolter', system: { jammed: true } };
    const actor = { type: 'horde', items: { get: () => null } };
    
    const result = CombatDialogHelper.validateWeaponForAttack(weapon, actor);
    
    expect(result.valid).toBe(true);
  });

  it('returns valid for horde even with no ammo loaded', () => {
    const weapon = { 
      name: 'Bolter', 
      system: { jammed: false, clip: '30', loadedAmmo: null } 
    };
    const actor = { type: 'horde', items: { get: () => null } };
    
    const result = CombatDialogHelper.validateWeaponForAttack(weapon, actor);
    
    expect(result.valid).toBe(true);
  });

  it('returns valid for horde even with empty ammo', () => {
    const weapon = { 
      name: 'Bolter', 
      system: { jammed: false, clip: '30', loadedAmmo: 'ammo1' } 
    };
    const loadedAmmo = { system: { capacity: { value: 0 } } };
    const actor = { type: 'horde', items: { get: () => loadedAmmo } };
    
    const result = CombatDialogHelper.validateWeaponForAttack(weapon, actor);
    
    expect(result.valid).toBe(true);
  });
});

describe('buildDamageFormula', () => {
  it.each([
    ['1d10+5', true, true, '3d10dl2+5'],
    ['2d10+5', true, true, '4d10dl2+5'],
    ['1d10+5', false, true, '2d10dl1+5'],
    ['1d10+5', true, false, '1d10+5']
  ])('applies Flesh Render to %s only with melee and Tearing', (baseDmg, isMelee, isTearing, expected) => {
    expect(CombatDialogHelper.buildDamageFormula({
      baseDmg, isMelee, isTearing, strBonus: 0, hitIndex: 0, tearingBonusDice: 1
    })).toBe(expected);
  });

  it('returns base damage for hit index > 0', () => {
    const result = CombatDialogHelper.buildDamageFormula({ baseDmg: '2d10+5', degreesOfSuccess: 3, isMelee: false, strBonus: 0, hitIndex: 1 });
    expect(result).toBe('2d10+5');
  });

  it('applies degrees of success to first hit', () => {
    const result = CombatDialogHelper.buildDamageFormula({ baseDmg: '2d10+5', degreesOfSuccess: 3, isMelee: false, strBonus: 0, hitIndex: 0 });
    expect(result).toBe('2d10min3+5');
  });

  it('applies degrees of success to single die', () => {
    const result = CombatDialogHelper.buildDamageFormula({ baseDmg: '1d10+5', degreesOfSuccess: 2, isMelee: false, strBonus: 0, hitIndex: 0 });
    expect(result).toBe('1d10min2+5');
  });

  it('adds strength bonus for melee', () => {
    const result = CombatDialogHelper.buildDamageFormula({ baseDmg: '2d10+5', degreesOfSuccess: 0, isMelee: true, strBonus: 8, hitIndex: 0 });
    expect(result).toBe('2d10+5 + 8');
  });

  it('applies both DoS and strength bonus', () => {
    const result = CombatDialogHelper.buildDamageFormula({ baseDmg: '2d10+5', degreesOfSuccess: 2, isMelee: true, strBonus: 6, hitIndex: 0 });
    expect(result).toBe('2d10min2+5 + 6');
  });

  it('handles negative strength bonus', () => {
    const result = CombatDialogHelper.buildDamageFormula({ baseDmg: '1d10', degreesOfSuccess: 0, isMelee: true, strBonus: -2, hitIndex: 0 });
    expect(result).toBe('1d10 + -2');
  });
});

describe('calculateDegreesOfSuccess', () => {
  it('returns 0 if attack missed', () => {
    expect(CombatDialogHelper.calculateDegreesOfSuccess(55, 50)).toBe(0);
  });

  it('returns 0 for exact hit', () => {
    expect(CombatDialogHelper.calculateDegreesOfSuccess(50, 50)).toBe(0);
  });

  it('returns 1 for 10-19 under target', () => {
    expect(CombatDialogHelper.calculateDegreesOfSuccess(40, 50)).toBe(1);
    expect(CombatDialogHelper.calculateDegreesOfSuccess(31, 50)).toBe(1);
  });

  it('returns 3 for 30-39 under target', () => {
    expect(CombatDialogHelper.calculateDegreesOfSuccess(20, 50)).toBe(3);
  });

  it('returns 5 for 50 under target', () => {
    expect(CombatDialogHelper.calculateDegreesOfSuccess(10, 60)).toBe(5);
  });
});

describe('calculateDamageResult', () => {
  it('calculates wounds taken with no armor', () => {
    const result = CombatDialogHelper.calculateDamageResult({ damage: 15, armorValue: 0, penetration: 0 });
    expect(result.effectiveArmor).toBe(0);
    expect(result.woundsTaken).toBe(15);
  });

  it('calculates wounds taken with armor', () => {
    const result = CombatDialogHelper.calculateDamageResult({ damage: 15, armorValue: 8, penetration: 0 });
    expect(result.effectiveArmor).toBe(8);
    expect(result.woundsTaken).toBe(7);
  });

  it('applies penetration to armor', () => {
    const result = CombatDialogHelper.calculateDamageResult({ damage: 15, armorValue: 8, penetration: 4 });
    expect(result.effectiveArmor).toBe(4);
    expect(result.woundsTaken).toBe(11);
  });

  it('prevents negative effective armor', () => {
    const result = CombatDialogHelper.calculateDamageResult({ damage: 15, armorValue: 5, penetration: 10 });
    expect(result.effectiveArmor).toBe(0);
    expect(result.woundsTaken).toBe(15);
  });

  it('prevents negative wounds taken', () => {
    const result = CombatDialogHelper.calculateDamageResult({ damage: 5, armorValue: 10, penetration: 0 });
    expect(result.effectiveArmor).toBe(10);
    expect(result.woundsTaken).toBe(0);
  });
});

describe('calculateCriticalDamage', () => {
  it('returns non-critical for wounds below max', () => {
    const result = CombatDialogHelper.calculateCriticalDamage(10, 5, 20);
    expect(result.newWounds).toBe(15);
    expect(result.isCritical).toBe(false);
    expect(result.criticalDamage).toBe(0);
  });

  it('returns non-critical for wounds at max', () => {
    const result = CombatDialogHelper.calculateCriticalDamage(15, 5, 20);
    expect(result.newWounds).toBe(20);
    expect(result.isCritical).toBe(false);
    expect(result.criticalDamage).toBe(0);
  });

  it('returns critical for wounds above max', () => {
    const result = CombatDialogHelper.calculateCriticalDamage(18, 5, 20);
    expect(result.newWounds).toBe(23);
    expect(result.isCritical).toBe(true);
    expect(result.criticalDamage).toBe(3);
  });

  it('calculates critical damage correctly', () => {
    const result = CombatDialogHelper.calculateCriticalDamage(20, 10, 20);
    expect(result.newWounds).toBe(30);
    expect(result.isCritical).toBe(true);
    expect(result.criticalDamage).toBe(10);
  });
});

describe('buildDamageMessage', () => {
  it('builds basic damage message', () => {
    const msg = CombatDialogHelper.buildDamageMessage(
      'Marine', 5, 'Body', 10, 5, 0, 5, 4, false, 0, 'actor1', 'Impact'
    );
    expect(msg).toContain('Marine');
    expect(msg).toContain('5 wounds');
    expect(msg).toContain('Body');
    expect(msg).toContain('Damage: 10');
    expect(msg).toContain('Armor: 5');
    expect(msg).toContain('TB: 4');
    expect(msg).not.toContain('CRITICAL');
  });

  it('includes critical damage section', () => {
    const msg = CombatDialogHelper.buildDamageMessage(
      'Marine', 8, 'Head', 15, 5, 2, 3, 4, true, 3, 'actor1', 'Energy'
    );
    expect(msg).toContain('CRITICAL DAMAGE: 3');
    expect(msg).toContain('roll-critical-btn');
    expect(msg).toContain('data-actor-id="actor1"');
    expect(msg).toContain('data-location="Head"');
    expect(msg).toContain('data-damage-type="Energy"');
    expect(msg).toContain('TB: 4');
  });
});

describe('buildArmorAbsorbMessage', () => {
  it('builds armor absorb message', () => {
    const msg = CombatDialogHelper.buildArmorAbsorbMessage('Marine', 'Body', 8, 10, 0, 5);
    expect(msg).toContain('Marine');
    expect(msg).toContain('armor and toughness absorb all damage');
    expect(msg).toContain('Body');
    expect(msg).toContain('Damage: 8');
    expect(msg).toContain('Armor: 10');
    expect(msg).toContain('TB: 5');
  });
});

describe('getTargetSizeModifier', () => {
  it('returns 0 for null actor', () => {
    const result = CombatDialogHelper.getTargetSizeModifier(null);
    expect(result.modifier).toBe(0);
    expect(result.label).toBe("");
  });

  it('returns 0 for actor with no size trait', () => {
    const actor = { items: [{ type: 'trait', name: 'Dark Sight' }] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(0);
  });

  it('returns +20 for Enormous', () => {
    const actor = { items: [{ type: 'trait', name: 'Size (Enormous)' }] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(20);
    expect(result.label).toBe('Target Size (Enormous)');
  });

  it.each([
    ['Immense', 40],
    ['Gargantuan', 40],
    ['Monumental', 50],
    ['Titanic', 60]
  ])('applies the printed hit modifier for %s', (size, modifier) => {
    const actor = { items: [{ type: 'trait', name: `Size (${size})` }] };
    expect(CombatDialogHelper.getTargetSizeModifier(actor).modifier).toBe(modifier);
  });

  it('returns +30 for Massive', () => {
    const actor = { items: [{ type: 'trait', name: 'Size (Massive)' }] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(30);
    expect(result.label).toBe('Target Size (Massive)');
  });

  it('returns +10 for Hulking', () => {
    const actor = { items: [{ type: 'trait', name: 'Size (Hulking)' }] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(10);
    expect(result.label).toBe('Target Size (Hulking)');
  });

  it('returns -10 for Scrawny', () => {
    const actor = { items: [{ type: 'trait', name: 'Size (Scrawny)' }] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(-10);
    expect(result.label).toBe('Target Size (Scrawny)');
  });

  it('returns -30 for Miniscule', () => {
    const actor = { items: [{ type: 'trait', name: 'Size (Miniscule)' }] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(-30);
    expect(result.label).toBe('Target Size (Miniscule)');
  });

  it('returns 0 for Average', () => {
    const actor = { items: [{ type: 'trait', name: 'Size (Average)' }] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(0);
  });

  it('ignores non-trait items named Size', () => {
    const actor = { items: [{ type: 'talent', name: 'Size (Enormous)' }] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(0);
  });

  it('works with Map-based items collection', () => {
    const items = new Map();
    items.set('t1', { type: 'trait', name: 'Size (Massive)' });
    const actor = { items };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(30);
  });

  it('finds size trait among other traits', () => {
    const actor = { items: [
      { type: 'trait', name: 'Dark Sight' },
      { type: 'trait', name: 'Tyranid' },
      { type: 'trait', name: 'Size (Enormous)' },
      { type: 'trait', name: 'Natural Armour (8)' }
    ] };
    const result = CombatDialogHelper.getTargetSizeModifier(actor);
    expect(result.modifier).toBe(20);
  });
});

describe('calculateClearJamTarget', () => {
  it('calculates target number', () => {
    expect(CombatDialogHelper.calculateClearJamTarget(40, 10)).toBe(50);
  });

  it('handles zero advances', () => {
    expect(CombatDialogHelper.calculateClearJamTarget(35, 0)).toBe(35);
  });

  it('handles negative advances', () => {
    expect(CombatDialogHelper.calculateClearJamTarget(40, -5)).toBe(35);
  });
});

describe('buildClearJamFlavor', () => {
  it('builds success message', () => {
    const msg = CombatDialogHelper.buildClearJamFlavor('Bolter', 50, true);
    expect(msg).toContain('Clear Jam: Bolter');
    expect(msg).toContain('Target: 50');
    expect(msg).toContain('SUCCESS - Jam Cleared!');
    expect(msg).toContain('Full Action');
  });

  it('builds failure message', () => {
    const msg = CombatDialogHelper.buildClearJamFlavor('Bolter', 50, false);
    expect(msg).toContain('Clear Jam: Bolter');
    expect(msg).toContain('Target: 50');
    expect(msg).toContain('FAILED - Still Jammed');
    expect(msg).toContain('Retry next round.');
  });
});
