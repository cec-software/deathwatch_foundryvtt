import { jest } from '@jest/globals';
import { armorAttackBonus, armorDialog, armorRoll, armorTestModifiers } from '../../src/module/helpers/character/armor-context.mjs';

function wearer(mark = 7, armorState = {}) {
  const suit = { id: 'suit', type: 'armor', system: {
    equipped: true, powerArmorMark: mark, armorState, powerArmorProfile: { doses: 1 },
    attachedHistories: []
  } };
  return { id: 'leader', type: 'character', items: new Map([[suit.id, suit]]) };
}

function attach(actor, historyKey, choice = {}, extra = {}) {
  const suit = actor.items.get('suit');
  suit.system.attachedHistories.push(historyKey);
  suit.system.armorState.historyChoices ??= {};
  suit.system.armorState.historyChoices[historyKey] = choice;
  actor.items.set(historyKey, { id: historyKey, type: 'armor-history', system: { historyKey, ...extra } });
}

test.each([
  ['awareness', 'sight', 10], ['awareness', 'sound', 10],
  ['wp', 'fear', 5], ['wp', 'pinning', 5], ['t', 'toxic', 10], ['dodge', 'melee', -10]
])('%s dialog offers %s and adds its value once to the entered modifier', (kind, context, amount) => {
  const actor = wearer();
  attach(actor, 'the-emperors-finest');
  attach(actor, 'emperors-wrath', {}, {
    historyTable: 'core', resultMin: 2, modifiers: [{ _id: 'armhistmod0007', enabled: false }]
  });
  const html = armorDialog(actor, kind);
  expect(html).toContain('value="' + context + '"');
  const element = { querySelector: selector => selector === '[name="armorContext"]' && { value: context } };
  const input = { additionalModifier: '3' };
  expect(armorRoll(actor, kind, input, element).additionalModifier).toBe(3 + amount);
  expect(input.additionalModifier).toBe('3');
  expect(armorRoll(actor, kind, { armorContext: '', additionalModifier: 3 }, element).additionalModifier).toBe(3);
});

test('missing suit, removed helmet and depleted doses suppress unavailable choices', () => {
  expect(armorDialog({}, 'wp')).toBe('');
  const actor = wearer(7, { helmet: 'removed' });
  actor.items.get('suit').system.powerArmorProfile.doses = 0;
  expect(armorDialog(actor, 'awareness')).not.toContain('sight');
  expect(armorDialog(actor, 't')).not.toContain('toxic');
  expect(armorDialog(actor, 'dodge')).not.toContain('melee');
  expect(armorTestModifiers(null, { testKind: 'wp', context: 'fear' })).toEqual([]);
});

test.each([[1, -15], [2, -20], [3, -20], [4, -10]])('Mark %i fine work penalty is optional', (mark, penalty) => {
  const actor = wearer(mark);
  expect(armorRoll(actor, 'ag', { armorContext: 'fine' }).additionalModifier).toBe(penalty);
  expect(armorRoll(actor, 'ag', {})).toEqual({});
});

test('target histories match the attack type and normalize the target group', () => {
  const actor = wearer();
  attach(actor, 'forget', { target: 'Orks' });
  attach(actor, 'trophies-of-battle', { target: 'Eldar' });
  const orks = { system: { species: ' ORKS ' } };
  const eldar = { system: { classification: 'eldar' } };
  expect(armorAttackBonus(actor, orks, true)).toBe(10);
  expect(armorAttackBonus(actor, orks, false)).toBe(0);
  expect(armorAttackBonus(actor, eldar, false)).toBe(5);
  expect(armorAttackBonus(actor, eldar, true)).toBe(0);
  expect(armorAttackBonus(actor, {}, false)).toBe(0);
  actor.items.get('suit').system.equipped = false;
  expect(armorAttackBonus(actor, orks, true)).toBe(0);
});

test('only the squad leader receives the strongest prevention bonus, excluding helmet Fellowship', () => {
  const leader = wearer(7, { helmet: 'removed' });
  const member = wearer(2);
  member.id = 'member';
  const roster = ['leader', 'member', 'member', 'missing'];
  const actors = new Map([[leader.id, leader], [member.id, member]]);
  const settings = jest.spyOn(game.settings, 'get').mockImplementation((scope, key) =>
    ({ squadLeader: leader.id, armorRoster: roster })[key]);
  const previous = game.actors;
  game.actors = actors;
  try {
    expect(armorDialog(leader, 'command')).toContain('Prevent Cohesion Damage (+10)');
    expect(armorDialog(member, 'command')).not.toContain('prevention');
    const input = { armorContext: 'prevention', additionalModifier: '2' };
    expect(armorRoll(leader, 'fel', input).additionalModifier).toBe(12);
    expect(armorRoll(member, 'command', input).additionalModifier).toBe(2);
    leader.items.get('suit').system.equipped = false;
    expect(armorRoll(leader, 'command', input).additionalModifier).toBe(12);
    settings.mockImplementation((scope, key) => key === 'squadLeader' ? leader.id : null);
    expect(armorDialog(leader, 'command')).toBe('');
  } finally {
    settings.mockRestore();
    if (previous === undefined) delete game.actors;
    else game.actors = previous;
  }
});
