import { jest } from '@jest/globals';
import { contentReviewStore } from '../../src/module/migrations/content-review-storage.mjs';

test('persists approval data in a non-broadcast private Journal and refuses player access', async () => {
  const player = { id: 'player', isGM: false };
  const gm = { id: 'gm', isGM: true };
  let payload;
  const entry = {
    ownership: { default: 0 }, testUserPermission: jest.fn(() => false),
    getFlag: jest.fn(() => payload),
    update: jest.fn(async update => { payload = update['flags.deathwatch.updateReviewLog']; return entry; })
  };
  const previewGame = { user: gm, users: new Map([['gm', gm], ['player', player]]), journal: new Map() };
  const before = globalThis.JournalEntry;
  const create = jest.fn(async data => {
    previewGame.journal.set(data._id, entry);
    return entry;
  });
  globalThis.JournalEntry = { implementation: { create } };
  try {
    const store = contentReviewStore(previewGame);
    await store.save({ pending: { rows: ['GM only'] } });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ ownership: { default: 0 } }),
      expect.objectContaining({ broadcast: false }));
    expect(entry.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ broadcast: false }));
    expect(await store.read()).toEqual({ pending: { rows: ['GM only'] } });
    previewGame.user = player;
    await expect(store.read()).rejects.toThrow(/GM/);
    expect(entry.getFlag).toHaveBeenCalledTimes(1);
  } finally {
    globalThis.JournalEntry = before;
  }
});

test('reserves one world writer even when two GM clients have separate browser locks', async () => {
  const gm = { id: 'gm', isGM: true };
  const journal = new Map();
  const first = { user: gm, journal };
  const second = { user: gm, journal };
  const before = globalThis.JournalEntry;
  const create = jest.fn(async data => {
    if (journal.has(data._id)) throw new Error('Duplicate ID');
    const doc = { delete: async () => journal.delete(data._id) };
    journal.set(data._id, doc);
    return doc;
  });
  globalThis.JournalEntry = { implementation: { create } };
  let finish;
  const hold = new Promise(resolve => { finish = resolve; });
  try {
    const firstRun = contentReviewStore(first).withWriter(() => hold, false);
    await expect(contentReviewStore(second).withWriter(async () => undefined, false)).rejects.toThrow(/already running/i);
    finish();
    await firstRun;
    await expect(contentReviewStore(second).withWriter(async () => 'complete', false)).resolves.toBe('complete');
  } finally {
    finish();
    globalThis.JournalEntry = before;
  }
});
