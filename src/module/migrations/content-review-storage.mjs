const JOURNAL_ID = 'dwContentLog0001';
const WRITER_ID = 'dwContentLock001';
const LOG_FLAG = 'updateReviewLog';
const WRITER_FLAG = 'updaterLease';
const LEASE_DURATION_MS = 5 * 60 * 1000;
const LEASE_REFRESH_MS = 30 * 1000;

export function requireContentGM(game) {
  if (!game.user?.isGM) throw new Error('A GM must run the compendium updater.');
}

export function contentReviewStore(game) {
  // Use the synchronized clock when it supplies an epoch timestamp. A persistent
  // reservation must also expire across world restarts on uptime-based clocks.
  const now = () => {
    const clientTime = Date.now();
    const serverTime = game.time?.serverTime;
    return Math.abs(serverTime - clientTime) < LEASE_DURATION_MS ? serverTime : clientTime;
  };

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
    async withWriter(run) {
      requireContentGM(game);
      let id = WRITER_ID;
      let previous = game.journal.get(id);
      while (previous) {
        const lease = previous.getFlag('deathwatch', WRITER_FLAG);
        if (!lease) {
          throw new Error('An older updater reservation exists. Once its GM session is closed, delete the Deathwatch Compendium Update Reservation journal and reopen the review.');
        }
        if (lease.expiresAt > now()) {
          throw new Error('A compendium update is already running. An interrupted reservation expires after five minutes.');
        }
        // Every client uses the same successor. Creating it claims the slot without
        // deleting an expired reservation that another client may be recovering.
        id = lease.nextId;
        previous = game.journal.get(id);
      }

      const lease = { expiresAt: now() + LEASE_DURATION_MS, nextId: foundry.utils.randomID() };
      let reservation;
      try {
        reservation = await JournalEntry.implementation.create({
          _id: id, name: 'Deathwatch Compendium Update Reservation', ownership: { default: 0 },
          flags: { deathwatch: { [WRITER_FLAG]: lease } }
        }, { keepId: true, render: false });
      } catch (error) {
        throw new Error('Could not reserve the world updater. Check for another active or interrupted review.', { cause: error });
      }
      if (!reservation) throw new Error('Could not reserve the world updater.');

      const ownsReservation = () => game.journal.get(id) === reservation
        && !game.journal.has(lease.nextId) && lease.expiresAt > now();
      const assertWriter = () => {
        requireContentGM(game);
        if (!ownsReservation()) throw new Error('The compendium update reservation expired. Reopen the review to resume.');
      };
      let refreshing;
      const timer = setInterval(() => {
        if (refreshing || !ownsReservation()) return;
        const expiresAt = now() + LEASE_DURATION_MS;
        refreshing = reservation.update({ [`flags.deathwatch.${WRITER_FLAG}.expiresAt`]: expiresAt }, { render: false })
          .then(updated => {
            if (updated) lease.expiresAt = expiresAt;
          })
          .catch(() => { /* Stop writes when the last successful renewal expires. */ })
          .finally(() => { refreshing = undefined; });
      }, LEASE_REFRESH_MS);

      try {
        return await run(assertWriter);
      } finally {
        clearInterval(timer);
        await refreshing;
        // Near expiry, leave the slot for recovery to avoid deleting it during takeover.
        if (ownsReservation() && lease.expiresAt - now() > LEASE_REFRESH_MS) {
          await reservation.delete({ render: false });
        }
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
