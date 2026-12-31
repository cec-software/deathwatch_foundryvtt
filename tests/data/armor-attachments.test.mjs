import { jest } from '@jest/globals';
import { historyPolicy, attachHistory, detachHistory, toggleEquipment } from '../../src/module/helpers/character/armor-attachments.mjs';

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

test('equipping a second suit removes only the previously equipped power armour', async () => {
  const { actor, suit } = fixture(7);
  suit.id = 'new';
  const previous = { id: 'old', type: 'armor', system: { equipped: true, powerArmorMark: 4 } };
  const shield = { id: 'shield', type: 'armor', system: { equipped: true } };
  for (const item of [previous, suit, shield]) actor.items.set(item.id, item);
  actor.updateEmbeddedDocuments = jest.fn();
  await toggleEquipment(suit, actor);
  expect(actor.updateEmbeddedDocuments).toHaveBeenCalledWith('Item', [
      { _id: 'new', 'system.equipped': true },
      { _id: 'old', 'system.equipped': false }
  ]);
});

test('legacy artificer armour rejects non-core histories and recognizes renamed core copies by source', () => {
  const suit = { id: 'armor00000000002', type: 'armor', system: {}, name: 'Relic' };
  const source = { name: 'Original', system: { historyTable: 'core' }, flags: { core: { sourceId: 'Item.original' } } };
  expect(historyPolicy(suit, [], source)).toMatchObject({ allowed: true, limit: 2 });
  expect(historyPolicy(suit, [source], { ...source, name: 'Renamed' }).allowed).toBe(false);
  expect(historyPolicy(suit, [], { system: { historyTable: 'scars' } }).allowed).toBe(false);
});

test('detaching clears only the selected history choices and preserves other attachments', async () => {
  const { suit } = fixture(4);
  suit.system.attachedHistories = ['a', 'b'];
  suit.system.armorState = { historyChoices: { a: { spirit: 'on' } } };
  suit.update = jest.fn();
  await detachHistory(suit, 'a');
  expect(suit.update).toHaveBeenCalledWith({
      'system.attachedHistories': ['b'],
      'system.armorState.historyChoices.-=a': null
  });
});

test.each([true, false])('failed external attachment removes only unused copies, shared=%s', async shared => {
  const { suit, histories, actor } = fixture(4);
  const history = { id: 'copy', delete: jest.fn(), system: {} };
  actor.items.some = predicate => [...actor.items.values()].some(predicate);
  actor.items.set('second', { system: { attachedHistories: shared ? ['copy'] : [] } });
  const external = { ...histories[0], parent: null, toObject: () => ({ type: 'armor-history', system: {} }) };
  const original = Item.create;
  Item.create = jest.fn().mockResolvedValue(history);
  const failure = new Error('Attachment rejected');
  suit.update = jest.fn().mockRejectedValue(failure);
  try {
    await expect(attachHistory(suit, external)).rejects.toBe(failure);
    expect(history.delete).toHaveBeenCalledTimes(shared ? 0 : 1);
    expect(suit.system.attachedHistories).toEqual([]);
  } finally {
    if (original === undefined) delete Item.create;
    else Item.create = original;
  }
});
