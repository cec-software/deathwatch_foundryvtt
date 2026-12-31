import { validateArmorState, armorControls } from '../../src/module/helpers/character/armor-state.mjs';

const suit = { type: 'armor', system: { powerArmorMark: 6, attachedHistories: ['one'] },
  parent: { items: new Map([['one', { system: { historyKey: 'undefeated' } }]]) } };

test('Undefeated persists zero and rejects out-of-range and fractional bonuses', () => {
  const path = 'historyChoices.one.remainingBonus';
  for (const value of [0, 7, 10]) expect(validateArmorState(suit, { [path]: value })[path]).toBe(value);
  for (const value of [-1, 11, 2.5]) expect(() => validateArmorState(suit, { [path]: value })).toThrow();
});

test('Corvus excludes adapted helmets and unknown history IDs', () => {
  expect(armorControls(suit).find(field => field.key === 'helmetFit').options).not.toContain('adapted');
  expect(() => validateArmorState(suit, { helmetFit: 'adapted' })).toThrow();
  expect(() => validateArmorState(suit, { 'historyChoices.other.remainingBonus': 7 })).toThrow();
});
