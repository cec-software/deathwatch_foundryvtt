import { resolvePowerArmor } from '../../src/module/helpers/character/armor-profile.mjs';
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


function relic(historyKey, powerArmorMark = 4) {
  const history = { id: 'one', type: 'armor-history', system: { historyKey } };
  return {
    type: 'armor', parent: { items: new Map([['one', history]]) },
    system: { powerArmorMark, attachedHistories: ['one'], head: 6, body: 8, right_arm: 6, left_leg: 6 }
  };
}

test('donor marks survive form conversion and replace only the chosen locations', () => {
  const armor = relic('cannibalised');
  const validated = validateArmorState(armor, {
    'historyChoices.one.location1': 'body', 'historyChoices.one.donor1': '8',
    'historyChoices.one.location2': 'left_leg', 'historyChoices.one.donor2': '6'
  });
  const choice = Object.fromEntries(Object.entries(validated).map(([path, value]) => [path.split('.').at(-1), value]));
  armor.system.armorState = { historyChoices: { one: choice } };
  expect(resolvePowerArmor(armor, armor.parent.items).locations).toMatchObject({
    body: 11, left_leg: 8, head: 6, right_arm: 6
  });
  expect(() => validateArmorState(armor, { 'historyChoices.one.location2': 'body' })).toThrow('distinct');
});

test('target groups trim whitespace and enforce the text limit', () => {
  const armor = relic('trophies-of-battle');
  const key = 'historyChoices.one.target';
  const target = 'x'.repeat(120);
  expect(validateArmorState(armor, { [key]: target })[key]).toBe(target);
  expect(validateArmorState(armor, { [key]: ' Orks ' })[key]).toBe('Orks');
  for (const value of [target + 'x', null, 7]) {
    expect(() => validateArmorState(armor, { [key]: value })).toThrow('Invalid target group');
  }
});

test('Mark I accepts boundary values and applies missing leg plates', () => {
  const armor = relic('destroyed-and-rebuilt', 1);
  for (const [strength, mass] of [[15, 200], [25, 250]]) {
    armor.system.armorState = validateArmorState(armor, {
      strength: String(strength), mass: String(mass), plates: 'absent', church: 'on'
    });
    expect(armor.system.armorState).toMatchObject({ strength, mass });
    const profile = resolvePowerArmor(armor, armor.parent.items);
    expect(profile.locations).toMatchObject({ left_leg: 0, right_leg: 0 });
    expect(profile.modifiers).toContainEqual(expect.objectContaining({
      effectType: 'characteristic-post-multiplier', valueAffected: 'str', modifier: String(strength)
    }));
  }
  expect(() => validateArmorState(armor, { strength: 26 })).toThrow('Invalid choice');
});

test('missing histories are reported without discarding valid AP adjustments', () => {
  const armor = relic('destroyed-and-rebuilt');
  armor.system.attachedHistories.push('lost');
  armor.system.armorState = { historyChoices: { one: { head: -1, body: 1, right_arm: 3 } } };
  const profile = resolvePowerArmor(armor, armor.parent.items);
  expect(profile.unresolved).toContain('lost');
  expect(profile.locations).toMatchObject({ head: 5, body: 9, right_arm: 6 });
});
