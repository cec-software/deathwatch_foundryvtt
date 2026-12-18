import { contentReviewStore, requireContentGM } from './content-review-storage.mjs';
import { hasRecordedPackageSource, recordedContentIdentity, resolveContentRelink, resolveContentSource } from './content-sources.mjs';
import { persistedContent, planContentReview } from './content-planner.mjs';
import { buildContentPatch, getContentValue, overridesContentField, protectedStateReason, sameContentValue } from './item-field-policy.mjs';
import { listContentTargets, readContentTarget, writeContentPatch } from './world-content-documents.mjs';

export const PACKAGE_SCOPE = 'package';
export const LAST_REVIEWED_SETTING = 'lastReviewedSystemVersion';

const writers = new WeakSet();

export function shouldReviewContent(installedVersion, lastReviewed) {
  if (!lastReviewed) return true;
  const compareVersion = foundry.utils?.isNewerVersion;
  return compareVersion ? compareVersion(installedVersion, lastReviewed)
    : installedVersion.localeCompare(lastReviewed, undefined, { numeric: true }) > 0;
}

function matchesScope(identity, scope) {
  return scope === PACKAGE_SCOPE ? identity?.startsWith('Compendium.') : identity === scope;
}

export async function previewContentReview(game, scope = PACKAGE_SCOPE) {
  requireContentGM(game);
  const version = game.system.version;
  const { targets, issues } = listContentTargets(game);
  const sources = new Map();
  const unresolved = [];
  for (const target of targets) {
    if (scope !== PACKAGE_SCOPE && !(target.locator.actorId || target.locator.tokenId)) continue;
    const { item, locator, context } = target;
    const identity = recordedContentIdentity(item);
    if (!matchesScope(identity, scope)) {
      if (scope === PACKAGE_SCOPE && !identity && hasRecordedPackageSource(item)) {
        issues.push(`${context ?? 'Items sidebar'} / ${item.name}: the recorded Deathwatch sources conflict or are invalid.`);
      }
      continue;
    }
    const source = await resolveContentSource(target.item, game);
    if (source) sources.set(item, source);
    else unresolved.push({ itemName: item.name, context: context ?? 'Items sidebar', locator, identity });
  }
  return { scope, version, issues, unresolved, rows: planContentReview(targets, sources) };
}

export async function relinkContentTarget(game, { locator, identity }, uuid) {
  requireContentGM(game);
  const item = readContentTarget(game, locator);
  if (!item) throw new Error('The target Item is no longer available.');
  const relink = await resolveContentRelink(item, game, identity, uuid);
  if (readContentTarget(game, locator) !== item || recordedContentIdentity(item) !== identity) {
    throw new Error('The target or its recorded source changed. Open a fresh preview.');
  }
  await writeContentPatch(game, locator, { 'flags.deathwatch.contentSourceRelink': relink });
}

export async function readContentReviewState(game) {
  requireContentGM(game);
  return contentReviewStore(game).read();
}

function currentTarget(game, locator, item) {
  const { actorId, sceneId, tokenId, itemId } = locator;
  if (sceneId) {
    const token = game.scenes.get(sceneId)?.tokens.get(tokenId);
    if (!token?.baseActor) return null;
    if (!token.baseActor.items.has(itemId)) return { item, locator };
    const override = token.delta?.toObject().items?.find(entry => entry._id === itemId);
    return override ? { item, locator, override } : null;
  }
  const inheritors = [];
  if (actorId) {
    for (const scene of game.scenes.values()) {
      for (const token of scene.tokens.values()) {
        if (token.actorLink || token.baseActor?.id !== actorId) continue;
        const inheritedItem = token.actor?.items.get(itemId);
        if (inheritedItem) inheritors.push({ item: inheritedItem, context: `${scene.name} / ${token.name}`,
          override: token.delta?.toObject().items?.find(entry => entry._id === itemId) });
      }
    }
  }
  return { item, locator, inheritors };
}

function resultFor(row, status, reason) {
  return { ...row, status, reason };
}

async function applyItemRows(game, scope, rows, assertWriter) {
  const { locator } = rows[0];
  const item = readContentTarget(game, locator);
  if (!item) return rows.map(row => resultFor(row, 'stale', 'The target Item is unavailable.'));

  const link = await resolveContentSource(item, game);
  if (!link || !matchesScope(link.identity, scope) || recordedContentIdentity(item) !== link.identity) {
    return rows.map(row => resultFor(row, 'stale', 'The recorded source changed or is unavailable.'));
  }
  const target = readContentTarget(game, locator) === item && currentTarget(game, locator, item);
  if (!target) return rows.map(row => resultFor(row, 'stale', 'The target Item or its token override changed.'));

  const copy = persistedContent(item);
  const source = persistedContent(link.source);
  const differences = new Map(planContentReview([target], new Map([[item, link]])).map(row => [row.id, row]));
  const outcomes = [];
  const writes = [];
  for (const row of rows) {
    const { path, entryId } = row;
    const proposed = getContentValue(source, path, entryId);
    const current = getContentValue(copy, path, entryId);
    if (row.sourceIdentity !== link.identity || !sameContentValue(proposed, row.proposed)) {
      outcomes.push(resultFor(row, 'stale', 'The source value changed.'));
    } else if (sameContentValue(current, proposed)) {
      outcomes.push(resultFor(row, 'already-current'));
    } else if (!sameContentValue(current, row.current) || !differences.has(row.id)) {
      outcomes.push(resultFor(row, 'stale', 'The Item value or token override changed.'));
    } else if (!differences.get(row.id).eligible) {
      outcomes.push(resultFor(row, 'unsafe', differences.get(row.id).reason));
    } else {
      writes.push(differences.get(row.id));
    }
  }
  if (!writes.length) return outcomes;

  const patch = buildContentPatch(copy, writes);
  let reason = protectedStateReason(item, copy, patch);
  for (const inheritor of target.inheritors ?? []) {
    const inherited = writes.filter(row => !inheritor.override || !overridesContentField(inheritor.override, row.path));
    if (!inherited.length || reason) continue;
    const tokenCopy = persistedContent(inheritor.item);
    const tokenReason = protectedStateReason(inheritor.item, tokenCopy, buildContentPatch(tokenCopy, inherited));
    if (tokenReason) reason = `${inheritor.context}: ${tokenReason}`;
  }
  if (reason) return [...outcomes, ...writes.map(row => resultFor(row, 'unsafe', reason))];
  assertWriter();
  await writeContentPatch(game, locator, patch);
  return [...outcomes, ...writes.map(row => resultFor(row, 'applied'))];
}

async function runApproval(game, action, store, assertWriter = () => {}) {
  const save = async state => {
    assertWriter();
    await store.save(state);
  };
  const state = await store.read();
  let pending = state.pending;
  const version = game.system.version;
  if (pending && pending.version !== version) {
    state.interrupted = { ...pending, outcomes: pending.rows.map(row =>
      pending.outcomes[row.id] ?? resultFor(row, 'stale', 'The installed system version changed.')) };
    delete state.pending;
    pending = null;
    await save(state);
  }

  if (action.resume) {
    if (!pending) throw new Error('There is no approved update to resume for this system version.');
  } else {
    if (pending) throw new Error('Resume the interrupted compendium update before starting a new update.');
    const { review, selectedIds } = action;
    if (review.version !== version) throw new Error('The installed system version changed. Open a fresh review.');
    const selection = new Set(selectedIds);
    const rows = review.rows;
    const outcomes = {};
    for (const row of rows) {
      if (!selection.has(row.id)) outcomes[row.id] = resultFor(row, row.eligible ? 'excluded' : 'unsafe', row.reason);
      else if (!row.eligible) outcomes[row.id] = resultFor(row, 'unsafe', row.reason);
    }
    const issues = [...review.issues, ...(review.unresolved ?? []).map(({ context, itemName, identity }) =>
      `${context} / ${itemName}: source unavailable (${identity}).`)];
    pending = { version, scope: review.scope, rows, issues, outcomes };
    state.pending = pending;
    await save(state);
  }

  const batches = new Map();
  for (const row of pending.rows) {
    if (pending.outcomes[row.id]) continue;
    const key = JSON.stringify(row.locator);
    const batch = batches.get(key) ?? [];
    batch.push(row);
    batches.set(key, batch);
  }
  for (const batch of batches.values()) {
    requireContentGM(game);
    assertWriter();
    let outcomes;
    try {
      outcomes = await applyItemRows(game, pending.scope, batch, assertWriter);
    } catch (error) {
      assertWriter();
      outcomes = [];
      for (const row of batch) {
        if (batch.length === 1) {
          outcomes.push(resultFor(row, 'failed', error.message));
          continue;
        }
        try {
          outcomes.push(...await applyItemRows(game, pending.scope, [row], assertWriter));
        } catch (writeError) {
          outcomes.push(resultFor(row, 'failed', writeError.message));
        }
      }
    }
    for (const outcome of outcomes) pending.outcomes[outcome.id] = outcome;
    await save(state);
  }

  const report = { scope: pending.scope, version, issues: pending.issues,
    outcomes: pending.rows.map(row => pending.outcomes[row.id]) };
  state.reports ??= {};
  state.reports[pending.scope] = report;
  await save(state);
  assertWriter();
  if (report.scope === PACKAGE_SCOPE) await game.settings.set('deathwatch', LAST_REVIEWED_SETTING, version);
  delete state.pending;
  await save(state);
  return report;
}

export async function applyContentReview(game, action, store = contentReviewStore(game)) {
  requireContentGM(game);
  if (writers.has(game)) throw new Error('A compendium update is already running.');
  writers.add(game);
  try {
    const run = () => store.withWriter
      ? store.withWriter(assertWriter => runApproval(game, action, store, assertWriter))
      : runApproval(game, action, store);
    const locks = globalThis.navigator?.locks;
    if (!locks) return await run();
    return await locks.request(`deathwatch-content-review:${game.world?.id}`, { ifAvailable: true }, lock => {
      if (!lock) throw new Error('A compendium update is already running.');
      return run();
    });
  } finally {
    writers.delete(game);
  }
}
