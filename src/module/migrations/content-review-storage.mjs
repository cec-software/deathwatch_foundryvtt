const JOURNAL_ID = 'dwContentLog0001';
const WRITER_ID = 'dwContentLock001';
const LOG_FLAG = 'updateReviewLog';
const WRITER_FLAG = 'updaterBrowser';

export function requireContentGM(game) {
  if (!game.user?.isGM) throw new Error('A GM must run the compendium updater.');
}

function browserWriterId() {
  try {
    const storage = globalThis.localStorage;
    const existing = storage?.getItem('deathwatch.updaterBrowser');
    if (existing) return existing;
    const id = foundry.utils.randomID();
    storage?.setItem('deathwatch.updaterBrowser', id);
    return storage ? id : null;
  } catch {
    return null;
  }
}

export function contentReviewStore(game) {
  function privateJournal() {
    requireContentGM(game);
    const entry = game.journal.get(JOURNAL_ID);
    if (entry && (entry.ownership.default !== 0 || [...game.users.values()].some(user =>
      !user.isGM && entry.testUserPermission(user, 'LIMITED')))) {
      throw new Error('The compendium review journal must be private to the GM.');
    }
    return entry;
  }

  return {
    async withWriter(run, holdsBrowserLock) {
      requireContentGM(game);
      const browser = holdsBrowserLock ? browserWriterId() : null;
      const previous = game.journal.get(WRITER_ID);
      if (previous) {
        if (!browser || previous.getFlag('deathwatch', WRITER_FLAG) !== browser) {
          throw new Error('A compendium update is already running or was interrupted in another session.');
        }
        // The same browser's exclusive lock proves its earlier Apply is no longer running.
        await previous.delete({ broadcast: false, render: false });
      }

      let reservation;
      try {
        reservation = await JournalEntry.implementation.create({
          _id: WRITER_ID, name: 'Deathwatch Compendium Update Reservation', ownership: { default: 0 },
          flags: { deathwatch: { [WRITER_FLAG]: browser } }
        }, { keepId: true, broadcast: false, render: false });
      } catch (error) {
        throw new Error('Could not reserve the world updater. Check for another active or interrupted review.', { cause: error });
      }
      if (!reservation) throw new Error('Could not reserve the world updater.');
      try {
        return await run();
      } finally {
        await reservation.delete({ broadcast: false, render: false });
      }
    },
    async read() {
      const saved = privateJournal()?.getFlag('deathwatch', LOG_FLAG);
      return saved ? JSON.parse(saved) : {};
    },
    async save(state) {
      let entry = privateJournal();
      if (!entry) {
        entry = await JournalEntry.implementation.create({
          _id: JOURNAL_ID, name: 'Deathwatch Compendium Review Log', ownership: { default: 0 }
        }, { keepId: true, broadcast: false, render: false });
      }
      const saved = await entry?.update({ [`flags.deathwatch.${LOG_FLAG}`]: JSON.stringify(state) }, {
        broadcast: false, render: false
      });
      if (!saved) throw new Error('Could not save the compendium review log.');
    }
  };
}
