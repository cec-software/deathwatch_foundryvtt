import { jest } from '@jest/globals';
import { applyContentReview, previewContentReview, relinkContentTarget, shouldReviewContent } from '../../src/module/migrations/content-runner.mjs';

const uuid = 'Compendium.deathwatch.weapons.Item.bolter';
function world() {
  const item = { id: 'copy', name: 'Shoot Nice', type: 'weapon', system: { dmg: '1d10+12' }, _stats: { compendiumSource: uuid } };
  item.update = jest.fn(async patch => {
    if ('system.dmg' in patch) item.system.dmg = patch['system.dmg'];
    if ('name' in patch) item.name = patch.name;
    return item;
  });
  const source = { name: 'Godwyn Bolter', type: 'weapon', system: { dmg: '1d10+15' } };
  const game = {
    system: { version: '1.2.1' }, user: { isGM: true },
    packs: new Map([['deathwatch.weapons', { documentName: 'Item', getDocument: jest.fn(async () => source) }]]),
    items: new Map(), actors: new Map([['marine', { id: 'marine', items: new Map([[item.id, item]]) }]]),
    scenes: new Map(), settings: { get: jest.fn(() => ''), set: jest.fn(async () => true) }
  };
  let state = {};
  const store = { read: jest.fn(async () => structuredClone(state)), save: jest.fn(async value => { state = structuredClone(value); }) };
  return { game, item, source, store };
}

test('determines whether the current installed version has a pending review', () => {
  expect(shouldReviewContent('1.2.1', '')).toBe(true);
  expect(shouldReviewContent('1.2.1', '1.0.0')).toBe(true);
  expect(shouldReviewContent('1.2.1', '1.2.1')).toBe(false);
  expect(shouldReviewContent('1.2.1', '1.10.0')).toBe(false);
});

test('writes only approved rows and marks a completed package review after saving its outcomes', async () => {
  const { game, item, store } = world();
  const review = await previewContentReview(game);
  expect(item.update).not.toHaveBeenCalled();
  const result = await applyContentReview(game, { review, selectedIds: [review.rows[1].id] }, store);
  expect(item.update).toHaveBeenCalledWith({ 'system.dmg': '1d10+15' });
  expect(result.outcomes.map(row => row.status)).toEqual(['excluded', 'applied']);
  expect(game.settings.set).toHaveBeenCalledWith('deathwatch', 'lastReviewedSystemVersion', game.system.version);
});

test('skips a player edit visible at the final check', async () => {
  const { game, item, store } = world();
  const review = await previewContentReview(game);
  item.system.dmg = '1d10+18';
  const result = await applyContentReview(game, { review, selectedIds: [review.rows[1].id] }, store);
  expect(result.outcomes.map(row => row.status)).toEqual(['excluded', 'stale']);
  expect(item.update).not.toHaveBeenCalled();
});

test('surfaces an unresolved compendium source with enough information to relink the copy', async () => {
  const { game, item } = world();
  game.packs.get('deathwatch.weapons').getDocument.mockResolvedValue(null);

  const review = await previewContentReview(game);

  expect(review.rows).toEqual([]);
  expect(review.unresolved).toEqual([expect.objectContaining({
    identity: uuid, itemName: item.name, locator: { actorId: 'marine', itemId: item.id }
  })]);
});

test('relinks an old copy to a selected replacement and preserves its original provenance and field values', async () => {
  const { game, item, source } = world();
  const newUuid = 'Compendium.deathwatch.weapons.Item.newBolter';
  game.packs.get('deathwatch.weapons').getDocument.mockImplementation(async id => id === 'newBolter' ? source : undefined);
  item.update.mockImplementation(async patch => {
    item.flags = { deathwatch: { contentSourceRelink: patch['flags.deathwatch.contentSourceRelink'] } };
    return item;
  });
  const { unresolved: [copy] } = await previewContentReview(game);

  await expect(relinkContentTarget(game, copy, 'Compendium.deathwatch.gear.Item.newBolter')).rejects.toThrow(/original Deathwatch compendium/);
  await relinkContentTarget(game, copy, newUuid);

  expect(item.update).toHaveBeenCalledTimes(1);
  expect(item.update).toHaveBeenCalledWith({ 'flags.deathwatch.contentSourceRelink': { from: uuid, to: newUuid } });
  expect(item._stats.compendiumSource).toBe(uuid);
  expect(item.system.dmg).toBe('1d10+12');
  const review = await previewContentReview(game);
  expect(review.unresolved).toEqual([]);
  expect(review.rows.map(row => row.sourceIdentity)).toEqual([newUuid, newUuid]);
});

test('skips a replaced target even when it reuses the same embedded ID', async () => {
  const { game, item, source, store } = world();
  const review = await previewContentReview(game);
  const replacement = { ...item, update: jest.fn() };
  game.packs.get('deathwatch.weapons').getDocument.mockImplementationOnce(async () => {
    game.actors.get('marine').items.set(item.id, replacement);
    return source;
  });
  const result = await applyContentReview(game, { review, selectedIds: [review.rows[1].id] }, store);
  expect(result.outcomes.map(row => row.status)).toEqual(['excluded', 'stale']);
  expect(replacement.update).not.toHaveBeenCalled();
});

test('resumes an interrupted approval without repeating the write that already persisted', async () => {
  const { game, item, store } = world();
  const review = await previewContentReview(game);
  store.save.mockImplementationOnce(store.save.getMockImplementation()).mockRejectedValueOnce(new Error('interrupted'));
  await expect(applyContentReview(game, { review, selectedIds: [review.rows[1].id] }, store)).rejects.toThrow('interrupted');
  expect(game.settings.set).not.toHaveBeenCalled();
  const result = await applyContentReview(game, { resume: true }, store);
  expect(result.outcomes.map(row => row.status)).toEqual(['excluded', 'already-current']);
  expect(item.update).toHaveBeenCalledTimes(1);
});

test('refuses overlapping apply and player access', async () => {
  const { game, store } = world();
  const review = await previewContentReview(game);
  const action = { review, selectedIds: [] };
  const pending = applyContentReview(game, action, store);
  await expect(applyContentReview(game, action, store)).rejects.toThrow(/already running/i);
  await pending;
  game.user.isGM = false;
  await expect(previewContentReview(game)).rejects.toThrow(/GM/);
  await expect(applyContentReview(game, action, store)).rejects.toThrow(/GM/);
});

test('continues other fields on the same Item after an individual write fails', async () => {
  const { game, item, store } = world();
  const update = item.update.getMockImplementation();
  item.update.mockImplementation(async patch => {
    if ('name' in patch) throw new Error('Name update failed');
    return update(patch);
  });
  const review = await previewContentReview(game);
  const report = await applyContentReview(game, { review, selectedIds: review.rows.map(row => row.id) }, store);
  expect(report.outcomes.map(row => row.status)).toEqual(['failed', 'applied']);
  expect(item.system.dmg).toBe('1d10+15');
});

test('rejects a submitted capacity change that became unsafe after preview', async () => {
  const { game, item, source, store } = world();
  item.type = source.type = 'ammunition';
  item.system = { capacity: { value: 4, max: 10 } };
  source.system = { capacity: { value: 5, max: 5 } };
  const review = await previewContentReview(game);
  const capacity = review.rows.find(row => row.path === 'system.capacity.max');
  expect(capacity.eligible).toBe(true);
  item.system.capacity.value = 6;
  const report = await applyContentReview(game, { review, selectedIds: [capacity.id] }, store);
  expect(report.outcomes.find(row => row.id === capacity.id).status).toBe('unsafe');
  expect(item.update).not.toHaveBeenCalled();
});

test('archives a pending selection if the installed system version changed', async () => {
  const { game, item, store } = world();
  const review = await previewContentReview(game);
  store.save.mockImplementationOnce(store.save.getMockImplementation()).mockRejectedValueOnce(new Error('interrupted'));
  await expect(applyContentReview(game, { review, selectedIds: [review.rows[1].id] }, store)).rejects.toThrow();
  game.system.version = '1.3.0';
  await expect(applyContentReview(game, { resume: true }, store)).rejects.toThrow(/no approved update/);
  expect((await store.read()).interrupted.version).toBe('1.2.1');
  expect(item.update).toHaveBeenCalledTimes(1);
  expect(game.settings.set).not.toHaveBeenCalled();
});
