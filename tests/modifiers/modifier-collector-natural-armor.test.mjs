import { ModifierCollector } from '../../src/module/helpers/character/modifier-collector.mjs';

describe('ModifierCollector - Natural Armor', () => {
  describe('calculateNaturalArmor', () => {
    it('returns 0 when no armor modifiers from traits exist', () => {
      const modifiers = [
        { modifier: 2, effectType: 'armor', sourceItemType: 'armor', enabled: true }
      ];

      expect(ModifierCollector.calculateNaturalArmor(modifiers)).toBe(0);
    });

    it('returns natural armor value from trait-sourced armor modifiers', () => {
      const modifiers = [
        { modifier: 2, effectType: 'armor', sourceItemType: 'trait', enabled: true }
      ];

      expect(ModifierCollector.calculateNaturalArmor(modifiers)).toBe(2);
    });

    it('sums multiple trait-sourced armor modifiers', () => {
      const modifiers = [
        { modifier: 2, effectType: 'armor', sourceItemType: 'trait', enabled: true },
        { modifier: 3, effectType: 'armor', sourceItemType: 'trait', enabled: true }
      ];

      expect(ModifierCollector.calculateNaturalArmor(modifiers)).toBe(5);
    });

    it('ignores disabled modifiers', () => {
      const modifiers = [
        { modifier: 2, effectType: 'armor', sourceItemType: 'trait', enabled: false }
      ];

      expect(ModifierCollector.calculateNaturalArmor(modifiers)).toBe(0);
    });

    it('ignores armor modifiers from non-trait sources', () => {
      const modifiers = [
        { modifier: 2, effectType: 'armor', sourceItemType: 'trait', enabled: true },
        { modifier: 3, effectType: 'armor', sourceItemType: 'armor', enabled: true },
        { modifier: 1, effectType: 'armor', enabled: true }
      ];

      expect(ModifierCollector.calculateNaturalArmor(modifiers)).toBe(2);
    });

    it('ignores non-armor modifiers from traits', () => {
      const modifiers = [
        { modifier: 5, effectType: 'characteristic', valueAffected: 'str', sourceItemType: 'trait', enabled: true }
      ];

      expect(ModifierCollector.calculateNaturalArmor(modifiers)).toBe(0);
    });

    it('handles an empty modifier array', () => {
      expect(ModifierCollector.calculateNaturalArmor([])).toBe(0);
    });

    it('uses trait modifiers collected from a Map of items', () => {
      const items = new Map([['trait1', {
        name: 'Natural Armour (2)',
        type: 'trait',
        system: { modifiers: [{ modifier: '2', effectType: 'armor' }] }
      }]]);
      const modifiers = ModifierCollector.collectItemModifiers(items);

      expect(ModifierCollector.calculateNaturalArmor(modifiers)).toBe(2);
    });
  });
});
