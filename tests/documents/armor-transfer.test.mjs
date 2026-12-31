import { jest } from '@jest/globals';
import { copyOwnedSuit } from '../../src/module/helpers/character/armor-transfer.mjs';

function transfer(ids = ['old']) {
  const history = { type: 'armor-history', toObject: () => ({ _id: 'old', type: 'armor-history', system: {} }) };
  const suit = {
    actor: { items: new Map([['old', history]]) },
    toObject: () => ({
      _id: 'source', type: 'armor', system: {
        attachedHistories: ids, equipped: true,
        armorState: { marine: 'on', church: 'on', inquisition: 'on', helmet: 'removed',
          historyChoices: { old: { marine: 'on', loyalist: 'on', spirit: 'on', target: 'Orks' } } }
      }
    })
  };
  const destination = { isOwner: true, items: [] };
  return { suit, destination };
}

const originalCreate = Item.create;
beforeEach(() => {
  Item.create = jest.fn();
});
afterEach(() => {
  if (originalCreate === undefined) delete Item.create;
  else Item.create = originalCreate;
});

test('a non-owner cannot start a transfer', async () => {
  const { suit, destination } = transfer();
  destination.isOwner = false;
  await expect(copyOwnedSuit(suit, destination)).resolves.toBeNull();
  expect(Item.create).not.toHaveBeenCalled();
});

test('validate all references before creating the first history', async () => {
  const { suit, destination } = transfer(['old', 'missing']);
  await expect(copyOwnedSuit(suit, destination)).rejects.toThrow('missing');
  expect(Item.create).not.toHaveBeenCalled();
});

test('copy each history once, preserve target and helmet, reset wearer choices', async () => {
  const { suit, destination } = transfer(['old', 'old']);
  const created = { id: 'new-suit' };
  Item.create.mockResolvedValueOnce({ id: 'new' }).mockResolvedValueOnce(created);
  await expect(copyOwnedSuit(suit, destination)).resolves.toBe(created);
  expect(Item.create).toHaveBeenCalledTimes(2);
  const [[history, historyOptions], [armor, suitOptions]] = Item.create.mock.calls;
  expect(historyOptions.parent).toBe(destination);
  expect(suitOptions.parent).toBe(destination);
  expect(history._id).toBeUndefined();
  expect(armor._id).toBeUndefined();
  expect(armor.system).toEqual({
    equipped: false, attachedHistories: ['new', 'new'],
    armorState: { marine: 'off', church: 'off', inquisition: 'off', helmet: 'removed',
      historyChoices: { new: { marine: 'off', loyalist: 'off', spirit: 'off', target: 'Orks' } } }
  });
});

test('cancelling history creation stops before creating the suit', async () => {
  const { suit, destination } = transfer();
  Item.create.mockResolvedValueOnce(null);
  await expect(copyOwnedSuit(suit, destination)).rejects.toThrow('History copy cancelled');
  expect(Item.create).toHaveBeenCalledTimes(1);
});

test.each([true, false])('cancelled transfer cleans up only orphaned copies, referenced=%s', async referenced => {
  const { suit, destination } = transfer();
  const history = { id: 'new', delete: jest.fn() };
  if (referenced) destination.items.push({ system: { attachedHistories: ['new'] } });
  Item.create.mockResolvedValueOnce(history).mockResolvedValueOnce(null);
  await expect(copyOwnedSuit(suit, destination)).rejects.toThrow('Suit copy cancelled');
  expect(history.delete).toHaveBeenCalledTimes(referenced ? 0 : 1);
});

test('a failed second history rolls back the first and propagates the original failure', async () => {
  const { suit, destination } = transfer(['old', 'other']);
  suit.actor.items.set('other', suit.actor.items.get('old'));
  const first = { id: 'new', delete: jest.fn() };
  const failure = new Error('Document creation failed');
  Item.create.mockResolvedValueOnce(first).mockRejectedValueOnce(failure);
  await expect(copyOwnedSuit(suit, destination)).rejects.toBe(failure);
  expect(first.delete).toHaveBeenCalledTimes(1);
});
