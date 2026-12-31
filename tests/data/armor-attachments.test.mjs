import { historyPolicy, attachHistory, detachHistory } from '../../src/module/helpers/character/armor-attachments.mjs';

function fixture(mark) {
  const actor = { items: new Map() };
  const suit = {
    parent: actor, type: 'armor', name: 'Relic',
    system: { powerArmorMark: mark, attachedHistories: [] },
    async update(changes) { this.system.attachedHistories = changes['system.attachedHistories']; }
  };
  const histories = ['a', 'b', 'c', 'd'].map(id => ({
    id, parent: actor, type: 'armor-history', system: { historyTable: 'scars', historyKey: id }
  }));
  for (const item of histories) actor.items.set(item.id, item);
  return { actor, suit, histories };
}

test.each([[4,3],[5,2],[6,2],[7,1],[8,1]])('Mark %i allows repeated tables within capacity', async (mark, limit) => {
  const { suit, histories } = fixture(mark);
  expect(historyPolicy(suit, [], histories[0]).limit).toBe(limit);
  await Promise.all(histories.map(item => attachHistory(suit, item)));
  expect(suit.system.attachedHistories).toEqual(['a','b','c'].slice(0, limit));
  await detachHistory(suit, 'a');
  expect(suit.parent.items.has('a')).toBe(true);
});

test('reject a duplicate key and an unowned destination', async () => {
  const { suit, histories } = fixture(4);
  await attachHistory(suit, histories[0]);
  histories[1].system.historyKey = 'a';
  await attachHistory(suit, histories[1]);
  suit.parent = null;
  await attachHistory(suit, histories[2]);
  expect(suit.system.attachedHistories).toEqual(['a']);
});
