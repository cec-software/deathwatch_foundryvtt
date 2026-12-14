import { jest } from '@jest/globals';
import { applyWorldItemUpdate, previewWorldItemUpdate } from '../../src/module/migrations/world-item-updates.mjs';

test('shows only Actor copies of the saved sidebar Item and leaves the package checkpoint alone', async () => {
  const source = { id: 'source', uuid: 'Item.source', name: 'Field Kit', type: 'gear', system: { description: 'New' } };
  const copied = { ...source, id: 'copy', uuid: 'Actor.marine.Item.copy', system: { description: 'Old' },
    flags: { deathwatch: { contentSource: source.uuid } }, update: jest.fn().mockResolvedValue(true) };
  const local = { ...source, id: 'local', uuid: 'Actor.marine.Item.local', system: { description: 'Old' }, update: jest.fn() };
  const game = {
    system: { version: '1.0.1' }, user: { isGM: true }, items: new Map([[source.id, source]]),
    actors: new Map([['marine', { id: 'marine', items: new Map([[copied.id, copied], [local.id, local]]) }]]),
    scenes: new Map(), packs: new Map(), settings: { set: jest.fn() }
  };
  const store = { read: async () => ({}), save: jest.fn() };
  const review = await previewWorldItemUpdate(game, source.uuid);
  expect(review.rows.map(row => row.locator.itemId)).toEqual(['copy']);
  await applyWorldItemUpdate(game, { review, selectedIds: [review.rows[0].id] }, store);
  expect(copied.update).toHaveBeenCalledWith({ 'system.description': 'New' });
  expect(local.update).not.toHaveBeenCalled();
  expect(game.settings.set).not.toHaveBeenCalled();
});
