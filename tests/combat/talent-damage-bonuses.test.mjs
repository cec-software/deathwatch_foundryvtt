import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';
import { ChatMessageBuilder } from '../../src/module/helpers/ui/chat-message-builder.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import DeathwatchTalent from '../../src/module/data/item/talent.mjs';
import DeathwatchCharacter from '../../src/module/data/actor/character.mjs';

const readTalent = name => JSON.parse(readFileSync(
  new URL(`../../src/packs-source/talents/${name}.json`, import.meta.url), 'utf8'
));
const crushingBlow = readTalent('crushing-blow');
const mightyShot = readTalent('mighty-shot');
const trueGrit = readTalent('true-grit');
const legacyTrueGrit = {
  type: 'talent',
  name: 'Renamed talent',
  flags: { core: { sourceId: `Compendium.deathwatch.talents.${trueGrit._id}` } },
  system: {}
};

const damageCases = [
  ['neither talent', [], 0, 0],
  ['Crushing Blow only', [crushingBlow], 2, 0],
  ['Mighty Shot only', [mightyShot], 0, 2],
  ['both talents', [crushingBlow, mightyShot], 2, 2]
];

describe('Talent Damage Bonuses', () => {

  describe('CombatHelper.hasTalent', () => {
    it('returns true when actor has the talent', () => {
      const actor = { items: [{ type: 'talent', name: 'Crushing Blow', system: {} }] };
      expect(CombatHelper.hasTalent(actor, 'Crushing Blow')).toBe(true);
    });

    it('returns false when actor lacks the talent', () => {
      const actor = { items: [{ type: 'talent', name: 'Swift Attack', system: {} }] };
      expect(CombatHelper.hasTalent(actor, 'Crushing Blow')).toBe(false);
    });

    it('returns false for null actor', () => {
      expect(CombatHelper.hasTalent(null, 'Crushing Blow')).toBe(false);
    });

    it('returns false for actor with no items', () => {
      expect(CombatHelper.hasTalent({ items: null }, 'Crushing Blow')).toBe(false);
    });

    it('ignores non-talent items with same name', () => {
      const actor = { items: [{ type: 'gear', name: 'Crushing Blow', system: {} }] };
      expect(CombatHelper.hasTalent(actor, 'Crushing Blow')).toBe(false);
    });

    it('works with Map items', () => {
      const items = new Map();
      items.set('t1', { type: 'talent', name: 'Mighty Shot', system: {} });
      const actor = { items };
      expect(CombatHelper.hasTalent(actor, 'Mighty Shot')).toBe(true);
    });

    it('returns false for empty items array', () => {
      const actor = { items: [] };
      expect(CombatHelper.hasTalent(actor, 'Crushing Blow')).toBe(false);
    });
  });

  describe('CombatHelper.weaponDamageRoll', () => {
    afterEach(() => jest.restoreAllMocks());

    it.each(damageCases)('rolls melee and ranged damage with %s', async (_label, items, melee, ranged) => {
      const actor = { system: { characteristics: { str: { mod: 4 } } }, items };
      const damageOptions = { targetToken: null, attackResult: { roll: 50, targetNumber: 50 } };
      jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(({ buttons }) =>
        buttons[0].callback(null, null, { element: { querySelector: () => ({ value: '' }) } })
      );
      jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue({});
      const roll = jest.spyOn(globalThis, 'Roll').mockClear().mockImplementation(formula => ({
        evaluate: async () => ({ formula, total: 5, dice: [] })
      }));

      await CombatHelper.weaponDamageRoll(actor, { name: 'Sword', system: { dmg: '1d10', class: 'Melee' } }, damageOptions);
      await CombatHelper.weaponDamageRoll(actor, { name: 'Bolter', system: { dmg: '1d10', class: 'Basic' } }, damageOptions);
      await CombatHelper.weaponDamageRoll(actor, { name: 'Flamer', system: { dmg: '1d10', class: 'Basic' } }, { isFlamerAttack: true });

      const meleeFormula = melee ? `1d10 + 4 + ${melee}` : '1d10 + 4';
      const rangedFormula = ranged ? `1d10 + ${ranged}` : '1d10';
      expect(roll.mock.calls).toEqual([[meleeFormula], [rangedFormula], [rangedFormula]]);
    });
  });

  describe('CombatHelper.getWeaponDamageBonus', () => {
    it('keeps Scourge of Heretics situational and removes only its old bundled modifiers', () => {
      const talent = readTalent('scourge-of-heretics');
      const customModifier = { _id: 'custom', effectType: 'weapon-damage', modifier: 1 };
      const legacyCopy = {
        type: 'talent',
        system: {
          modifiers: [
            { _id: 'scourgehere00001', effectType: 'characteristic', valueAffected: 'ws', modifier: 10 },
            { _id: 'scourgehere00002', effectType: 'weapon-damage', modifier: 2 },
            customModifier
          ]
        }
      };

      DeathwatchTalent.migrateData(legacyCopy.system);
      DeathwatchTalent.migrateData(legacyCopy.system);

      expect(legacyCopy.system.modifiers).toEqual([customModifier]);
      expect(talent.system.modifiers).toEqual([]);
      expect(talent.system.description).toContain('<strong>Situational Bonuses</strong>');
      const actor = { system: { modifiers: [] }, items: [legacyCopy] };
      expect(CombatHelper.getWeaponDamageBonus(actor, true)).toBe(1);
      expect(CombatHelper.getWeaponDamageBonus(actor, false)).toBe(1);
    });

    it('scopes existing talent modifiers on load and preserves custom modifiers', () => {
      const items = structuredClone([crushingBlow, mightyShot]);
      for (const item of items) {
        const [modifier] = item.system.modifiers;
        delete modifier.valueAffected;
        modifier.name = 'Renamed bonus';
        delete item.system.compendiumId;
        DeathwatchTalent.migrateData(item.system);
        DeathwatchTalent.migrateData(item.system);
      }
      const customBonus = { effectType: 'weapon-damage', modifier: 1 };
      items[0].system.modifiers.push(customBonus);
      DeathwatchTalent.migrateData(items[0].system);
      expect(customBonus.valueAffected).toBeUndefined();
      const actor = { system: { modifiers: [] }, items };
      expect(CombatHelper.getWeaponDamageBonus(actor, true)).toBe(3);
      expect(CombatHelper.getWeaponDamageBonus(actor, false)).toBe(3);
    });

    it('keeps unrestricted damage modifiers eligible for both attack types', () => {
      const actor = {
        system: { modifiers: [{ effectType: 'weapon-damage', modifier: 1 }] },
        items: []
      };
      expect(CombatHelper.getWeaponDamageBonus(actor, true)).toBe(1);
      expect(CombatHelper.getWeaponDamageBonus(actor, false)).toBe(1);
    });

    it('adds Hunter of Aliens damage only to melee attacks against xenos', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [crushingBlow, {
          type: 'talent',
          name: 'Hunter of Aliens',
          system: {
            modifiers: [{
              name: 'Hunter of Aliens - Damage',
              modifier: 2,
              effectType: 'weapon-damage',
              targetClassification: 'xenos',
              enabled: true
            }]
          }
        }]
      };
      const xenos = { system: { classification: 'xenos' } };
      expect(CombatHelper.getWeaponDamageBonus(actor, true, xenos)).toBe(4);
      expect(CombatHelper.getWeaponDamageBonus(actor, false, xenos)).toBe(0);
      expect(CombatHelper.getWeaponDamageBonus(actor, true, { system: { classification: 'human' } })).toBe(2);
      expect(CombatHelper.getWeaponDamageBonus(actor, true, { system: { classification: 'chaos' } })).toBe(2);
      expect(CombatHelper.getWeaponDamageBonus(actor, true)).toBe(2);
    });
  });

  describe('buildDamageFormula - weaponDamageBonus', () => {
    it('adds weapon damage bonus to melee formula', () => {
      const formula = CombatDialogHelper.buildDamageFormula({
        baseDmg: '1d10+5', degreesOfSuccess: 0, isMelee: true, strBonus: 4, hitIndex: 0, weaponDamageBonus: 2
      });
      expect(formula).toBe('1d10+5 + 4 + 2');
    });

    it('adds weapon damage bonus to ranged formula', () => {
      const formula = CombatDialogHelper.buildDamageFormula({
        baseDmg: '2d10+5', degreesOfSuccess: 0, isMelee: false, strBonus: 0, hitIndex: 0, weaponDamageBonus: 2
      });
      expect(formula).toBe('2d10+5 + 2');
    });

    it('does not add when bonus is 0', () => {
      const formula = CombatDialogHelper.buildDamageFormula({
        baseDmg: '1d10+5', degreesOfSuccess: 0, isMelee: true, strBonus: 4, hitIndex: 0, weaponDamageBonus: 0
      });
      expect(formula).toBe('1d10+5 + 4');
    });

    it('stacks with Power Fist STR doubling', () => {
      const formula = CombatDialogHelper.buildDamageFormula({
        baseDmg: '2d10', degreesOfSuccess: 0, isMelee: true, strBonus: 10, hitIndex: 0, isPowerFist: true, weaponDamageBonus: 2
      });
      expect(formula).toBe('2d10 + 20 + 2');
    });

    it('stacks with Lightning Claw bonus', () => {
      const formula = CombatDialogHelper.buildDamageFormula({
        baseDmg: '1d10', degreesOfSuccess: 3, isMelee: true, strBonus: 4, hitIndex: 1,
        isLightningClaw: true, hasLightningClawPair: false, weaponDamageBonus: 2
      });
      expect(formula).toBe('1d10 + 4 + 3 + 2');
    });

    it('stacks with Accurate bonus damage', () => {
      const formula = CombatDialogHelper.buildDamageFormula({
        baseDmg: '1d10', degreesOfSuccess: 4, isMelee: false, strBonus: 0, hitIndex: 0,
        isAccurate: true, isAiming: true, isSingleShot: true, weaponDamageBonus: 2
      });
      expect(formula).toBe('1d10min4 + 2d10 + 2');
    });
  });

  describe('CombatHelper.getCriticalDamageBonus', () => {
    it('returns 2 for ranged with critical-damage modifier (modifier-based)', () => {
      // Use a different talent name to prove it's using modifiers, not name lookup
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [{
          type: 'talent',
          name: 'Some Other Talent',
          system: {
            modifiers: [{
              name: 'Ranged Critical Bonus',
              modifier: 2,
              effectType: 'critical-damage',
              valueAffected: 'ranged',
              enabled: true
            }]
          }
        }]
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, false)).toBe(2);
    });

    it('returns 2 for ranged with Crack Shot', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [{
          type: 'talent',
          name: 'Crack Shot',
          system: {
            modifiers: [{
              name: 'Crack Shot',
              modifier: 2,
              effectType: 'critical-damage',
              valueAffected: 'ranged',
              enabled: true
            }]
          }
        }]
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, false)).toBe(2);
    });

    it('returns 0 for ranged without Crack Shot', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: []
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, false)).toBe(0);
    });

    it('returns 0 for melee with Crack Shot (ranged only)', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [{
          type: 'talent',
          name: 'Crack Shot',
          system: {
            modifiers: [{
              name: 'Crack Shot',
              modifier: 2,
              effectType: 'critical-damage',
              valueAffected: 'ranged',
              enabled: true
            }]
          }
        }]
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, true)).toBe(0);
    });

    it('returns 4 for melee with Crippling Strike', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [{
          type: 'talent',
          name: 'Crippling Strike',
          system: {
            modifiers: [{
              name: 'Crippling Strike',
              modifier: 4,
              effectType: 'critical-damage',
              valueAffected: 'melee',
              enabled: true
            }]
          }
        }]
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, true)).toBe(4);
    });

    it('returns 0 for ranged with Crippling Strike (melee only)', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [{
          type: 'talent',
          name: 'Crippling Strike',
          system: {
            modifiers: [{
              name: 'Crippling Strike',
              modifier: 4,
              effectType: 'critical-damage',
              valueAffected: 'melee',
              enabled: true
            }]
          }
        }]
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, false)).toBe(0);
    });

    it('returns 2 for melee with Street Fighting and unarmed weapon', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [{
          type: 'talent',
          name: 'Street Fighting',
          system: {
            modifiers: [{
              name: 'Street Fighting',
              modifier: 2,
              effectType: 'critical-damage',
              valueAffected: 'melee',
              enabled: true
            }]
          }
        }]
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, true, 'Unarmed')).toBe(2);
    });

    it('returns 2 for melee with Street Fighting and knife weapon', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [{
          type: 'talent',
          name: 'Street Fighting',
          system: {
            modifiers: [{
              name: 'Street Fighting',
              modifier: 2,
              effectType: 'critical-damage',
              valueAffected: 'melee',
              enabled: true
            }]
          }
        }]
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, true, 'Combat Knife')).toBe(2);
    });

    it('returns 0 for melee with Street Fighting and non-knife weapon', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [{
          type: 'talent',
          name: 'Street Fighting',
          system: {
            modifiers: [{
              name: 'Street Fighting',
              modifier: 2,
              effectType: 'critical-damage',
              valueAffected: 'melee',
              enabled: true,
              weaponRestriction: 'unarmed-or-knife'
            }]
          }
        }]
      };
      // Street Fighting restricted to unarmed/knife only
      expect(CombatHelper.getCriticalDamageBonus(actor, true, 'Power Sword')).toBe(0);
    });

    it('Crippling Strike and Street Fighting stack for knife', () => {
      const actor = {
        system: { modifiers: [] },
        effects: [],
        items: [
          {
            type: 'talent',
            name: 'Crippling Strike',
            system: {
              modifiers: [{
                name: 'Crippling Strike',
                modifier: 4,
                effectType: 'critical-damage',
                valueAffected: 'melee',
                enabled: true
              }]
            }
          },
          {
            type: 'talent',
            name: 'Street Fighting',
            system: {
              modifiers: [{
                name: 'Street Fighting',
                modifier: 2,
                effectType: 'critical-damage',
                valueAffected: 'melee',
                enabled: true
              }]
            }
          }
        ]
      };
      expect(CombatHelper.getCriticalDamageBonus(actor, true, 'Combat Knife')).toBe(6);
    });

    it('returns 0 for null actor', () => {
      expect(CombatHelper.getCriticalDamageBonus(null, true)).toBe(0);
    });
  });

  describe('createDamageApplyButton - criticalDamageBonus', () => {
    it('includes data attribute when bonus > 0', () => {
      const html = ChatMessageBuilder.createDamageApplyButton({
        damage: 15, penetration: 4, location: 'Body', targetId: 'abc',
        criticalDamageBonus: 2
      });
      expect(html).toContain('data-critical-damage-bonus="2"');
    });

    it('omits data attribute when bonus is 0', () => {
      const html = ChatMessageBuilder.createDamageApplyButton({
        damage: 15, penetration: 4, location: 'Body', targetId: 'abc',
        criticalDamageBonus: 0
      });
      expect(html).not.toContain('data-critical-damage-bonus');
    });

    it('omits data attribute when bonus not provided', () => {
      const html = ChatMessageBuilder.createDamageApplyButton({
        damage: 15, penetration: 4, location: 'Body', targetId: 'abc'
      });
      expect(html).not.toContain('data-critical-damage-bonus');
    });
  });
});

describe('True Grit damage application', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['damage stays within Wounds', [trueGrit], 5, 4, 0, 9, 0, 0],
    ['damage exactly fills Wounds', [trueGrit], 6, 4, 2, 10, 0, 0],
    ['even critical damage', [trueGrit], 6, 8, 0, 12, 2, 2],
    ['odd critical damage', [trueGrit], 6, 9, 0, 13, 3, 2],
    ['one point of critical damage', [trueGrit], 10, 1, 0, 11, 1, 0],
    ['existing critical damage', [trueGrit], 14, 3, 0, 16, 6, 1],
    ['attacker critical damage bonus', [trueGrit], 8, 3, 2, 12, 2, 1],
    ['renamed legacy talent', [legacyTrueGrit], 6, 9, 0, 13, 3, 2],
    ['no True Grit talent', [], 6, 9, 0, 15, 5, 0],
    ['gear with the same name', [{ ...trueGrit, type: 'gear' }], 6, 9, 0, 15, 5, 0]
  ])('resolves %s', async (_label, items, previousWounds, damageAfterSoak, bonus, wounds, critical, reduction) => {
    const target = new DeathwatchCharacter();
    target.wounds = { value: previousWounds, max: 10 };
    target.parent = { id: 'target', name: 'Target', items: new Map(items.map((item, index) => [index, item])) };
    jest.spyOn(target, 'getDefenses').mockReturnValue({
      armorValue: 5, naturalArmorValue: 0, toughnessBonus: 4, unnaturalToughnessMultiplier: 1
    });
    const update = jest.spyOn(FoundryAdapter, 'updateDocument').mockResolvedValue(undefined);
    const chat = jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
    jest.spyOn(FoundryAdapter, 'showNotification').mockImplementation(() => {});

    await target.receiveDamage({
      damage: damageAfterSoak + 7, penetration: 2, location: 'Body', criticalDamageBonus: bonus
    });

    expect(update).toHaveBeenCalledWith(target.parent, { 'system.wounds.value': wounds });
    const [{ content }] = chat.mock.calls[0];
    if (critical) {
      expect(content).toContain(`data-critical-damage="${critical}"`);
    } else {
      expect(content).not.toContain('Apply Critical Effect');
    }
    if (reduction) {
      expect(content).toContain(`takes <strong style="color: red;">${wounds - previousWounds} wounds`);
      expect(content).toContain(`${reduction} True Grit reduction`);
    }
  });
});
