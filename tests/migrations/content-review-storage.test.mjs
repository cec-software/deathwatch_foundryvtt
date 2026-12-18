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

test('blocks a second GM and resumes an expired reservation without Web Locks', async () => {
  const gm = { id: 'gm', isGM: true };
  const writerId = 'dwContentLock001';
  const successorId = 'expiredSuccessor';
  const timestamp = Date.now();
  const time = { serverTime: timestamp };
  const existing = { getFlag: () => ({ expiresAt: timestamp + 1000, nextId: successorId }) };
  const journal = new Map([[writerId, existing]]);
  const first = { user: gm, journal, time };
  const second = { user: gm, journal, time };
  const before = globalThis.JournalEntry;
  const create = jest.fn(async data => {
    if (journal.has(data._id)) throw new Error('Duplicate ID');
    const doc = {
      id: data._id,
      getFlag: (_scope, key) => data.flags.deathwatch[key],
      delete: async () => journal.delete(data._id)
    };
    journal.set(data._id, doc);
    return doc;
  });
  globalThis.JournalEntry = { implementation: { create } };
  let finish;
  const hold = new Promise(resolve => { finish = resolve; });
  try {
    await expect(contentReviewStore(first).withWriter(async () => undefined, false)).rejects.toThrow(/already running/i);
    expect(create).not.toHaveBeenCalled();
    time.serverTime = timestamp + 1001;
    const firstRun = contentReviewStore(first).withWriter(() => hold, false);
    await expect(contentReviewStore(second).withWriter(async () => undefined, false)).rejects.toThrow(/already running/i);
    expect(create.mock.calls[0][0]._id).toBe(successorId);
    expect(journal.get(writerId)).toBe(existing);
    finish();
    await firstRun;
    await expect(contentReviewStore(second).withWriter(async () => 'complete', false)).resolves.toBe('complete');
  } finally {
    finish();
    globalThis.JournalEntry = before;
  }
});

test('renews a live reservation and fences a suspended writer before takeover', async () => {
  const journal = new Map();
  const game = { user: { isGM: true }, journal };
  const before = globalThis.JournalEntry;
  const create = jest.fn(async data => {
    if (journal.has(data._id)) throw new Error('Duplicate ID');
    const lease = data.flags.deathwatch.updaterLease;
    const doc = {
      getFlag: () => lease,
      update: jest.fn(async changes => {
        lease.expiresAt = changes['flags.deathwatch.updaterLease.expiresAt'];
        return doc;
      }),
      delete: async () => journal.delete(data._id)
    };
    journal.set(data._id, doc);
    return doc;
  });
  globalThis.JournalEntry = { implementation: { create } };
  jest.useFakeTimers();
  let finish;
  let assertWriter;
  const hold = new Promise(resolve => { finish = resolve; });
  const store = contentReviewStore(game);
  const firstRun = store.withWriter(assert => {
    assertWriter = assert;
    return hold;
  });
  try {
    await jest.advanceTimersByTimeAsync(6 * 60 * 1000);
    expect(assertWriter).not.toThrow();
    await expect(store.withWriter(async () => undefined)).rejects.toThrow(/already running/i);

    jest.setSystemTime(Date.now() + 6 * 60 * 1000);
    expect(assertWriter).toThrow(/reservation expired/i);
    await expect(store.withWriter(async assert => assert())).resolves.toBeUndefined();
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][0]._id).toBe(create.mock.calls[0][0].flags.deathwatch.updaterLease.nextId);
  } finally {
    finish();
    await firstRun;
    jest.useRealTimers();
    globalThis.JournalEntry = before;
  }
});
