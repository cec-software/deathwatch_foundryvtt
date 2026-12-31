import { armorCohesion } from '../../src/module/helpers/character/armor-team.mjs';

function member(id, mark, historyKey) {
  return { id, type: 'character', system: { mode: 'solo' }, items: [
    { name: id, type: 'armor', system: { equipped: true, powerArmorMark: mark, attachedHistories: ['h'] } },
    { id: 'h', type: 'armor-history', system: { historyKey } }
  ] };
}

test('RoB 149–154 and Core 162: roster deduplicates and highest relic wins', () => {
  const leader = member('leader', 7, 'lead');
  const first = member('first', 1, 'blood-of-a-battle-brother');
  const second = member('second', 2, 'undefeated');
  expect(armorCohesion([leader, first, first, second], leader)).toMatchObject({
    base: 0, total: 1, prevention: 15
  });
  expect(armorCohesion([leader, second], leader)).toMatchObject({ base: -1, total: 1, prevention: 10 });
});
