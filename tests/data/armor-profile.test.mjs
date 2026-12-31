import { resolvePowerArmor, wornAP } from '../../src/module/helpers/character/armor-profile.mjs';

function profile(mark, keys, choices = {}, state = {}) {
  const suit = { type: 'armor', system: {
    powerArmorMark: mark, attachedHistories: keys, armorState: { historyChoices: choices, ...state },
    head: 8, body: 10, left_arm: 8, right_arm: 8, left_leg: 8, right_leg: 8
  } };
  return resolvePowerArmor(suit, keys.map(id => ({ id, type: 'armor-history', system: { historyKey: id } })));
}

test('R3c Xirion and Pristine on both arms, RoB 153 and 155', () => {
  const keys = ['gauntlets-of-xirion', 'pristine-condition'];
  for (const condition of ['pristine', 'damaged', 'restored']) {
    const result = profile(4, keys, { 'pristine-condition': { condition } });
    for (const side of ['left_arm', 'right_arm']) expect(wornAP(result, side)).toBe(condition === 'pristine' ? 8 : 7);
  }
});

test('RoB 151–152 missing helmet retains Errant gorget and loses seal', () => {
  const result = profile(8, [], {}, { helmetFit: 'missing' });
  expect(result.gorget).toBe(true);
  expect(result.systems.sealed).toBe(false);
  expect(wornAP(result, 'head')).toBe(0);
});

test('RoB 155 front greaves, rear Iron and unspecified facing', () => {
  const result = profile(3, ['the-iron-greaves']);
  expect(wornAP(result, 'left_leg', 'front')).toBe(9);
  expect(wornAP(result, 'body', 'rear')).toBe(6);
  expect(wornAP(result, 'body')).toBe(10);
});
