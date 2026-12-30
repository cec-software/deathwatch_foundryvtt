import { jest } from '@jest/globals';

// Keep persistence at the runner boundary. Exercise the actual form, selection and report transitions.
const read = jest.fn();
const preview = jest.fn();
const apply = jest.fn();
const previewWorld = jest.fn();
const applyWorld = jest.fn();
const relink = jest.fn();
jest.unstable_mockModule('../../src/module/migrations/content-runner.mjs', () => ({
  PACKAGE_SCOPE: 'package', LAST_REVIEWED_SETTING: 'lastReviewedSystemVersion',
  readContentReviewState: read, previewContentReview: preview, applyContentReview: apply,
  relinkContentTarget: relink, shouldReviewContent: (version, reviewed) => version !== reviewed
}));
jest.unstable_mockModule('../../src/module/migrations/world-item-updates.mjs', () => ({
  previewWorldItemUpdate: previewWorld, applyWorldItemUpdate: applyWorld
}));
const { ContentMigrationApp, offerPendingContentReview } = await import('../../src/module/ui/content-migration-app.mjs');
const initialGame = game;
const dialog = foundry.applications.api.DialogV2;
const originalInput = dialog.input;
const perform = (app, name, dataset = {}) => ContentMigrationApp.DEFAULT_OPTIONS.actions[name].call(app, {}, { dataset });
let app, review, report, state, fields;

beforeEach(() => {
  jest.resetAllMocks();
  global.game = { ...initialGame, system: { version: '2.0' }, user: { isGM: true } };
  dialog.input = jest.fn();
  state = { reports: {} };
  read.mockResolvedValue(state);
  review = {
    scope: 'package', version: '2.0', issues: [], unresolved: [{ itemName: 'Orphan' }],
    rows: [{ id: 'name', current: '', proposed: 'Bolter' }, { id: 'data', proposed: { value: 0 } }]
  };
  report = { scope: 'package', outcomes: [{ id: 'name', status: 'applied' }, { id: 'data', status: 'failed' }] };
  preview.mockResolvedValue(review);
  apply.mockResolvedValue(report);
  app = new ContentMigrationApp();
  jest.spyOn(app, 'render');
  fields = [{ value: '0', checked: false }, { value: '1', checked: true }];
  Object.defineProperty(app, 'element', { value: {
    querySelectorAll: selector => {
      if (selector.includes('.window-content')) return fields;
      return fields.filter(field => !field.disabled && (!selector.includes(':checked') || field.checked));
    },
    querySelector: () => null
  } });
});

afterEach(() => {
  jest.restoreAllMocks();
  global.game = initialGame;
  if (originalInput) dialog.input = originalInput;
  else delete dialog.input;
});

it('denies player access before reading private reports or scheduling updates', async () => {
  game.user.isGM = false;
  expect((await app._prepareContext()).error).toContain('GM');
  await offerPendingContentReview();
  expect(read).not.toHaveBeenCalled();
  expect(game.settings.set).not.toHaveBeenCalled();
});

it('distinguishes missing and empty values and leaves the original preview untouched across renders', async () => {
  const before = structuredClone(review);
  const view = await app._prepareContext();
  expect(view.rows[0]).toMatchObject({ currentValue: '(empty)', proposedValue: 'Bolter', index: 0 });
  expect(view.rows[1].currentValue).toBe('(missing)');
  expect(JSON.parse(view.rows[1].proposedValue)).toEqual({ value: 0 });
  expect(view.unresolved[0].canRelink).toBe(true);
  await app._prepareContext();
  expect(preview).toHaveBeenCalledTimes(1);
  expect(review).toEqual(before);
});

it('offers resume for the current version without overwriting saved progress', async () => {
  state.pending = { version: '2.0' };
  state.reports.package = report;
  expect(await app._prepareContext()).toEqual({ pending: true, hasReport: true });
  expect(preview).not.toHaveBeenCalled();
  await perform(app, 'resume');
  expect(apply).toHaveBeenCalledWith(game, { resume: true });
  expect((await app._prepareContext()).report.summary).toEqual({ Applied: 1, Failed: 1 });
});

it('recovers completed fields from a prior version and marks unprocessed rows stale', async () => {
  state.pending = { ...review, version: '1.0', outcomes: { name: report.outcomes[0] } };
  expect(await app._prepareContext()).toMatchObject({ hasInterrupted: true, hasRows: true });
  await perform(app, 'interrupted');
  const { outcomes } = (await app._prepareContext()).report;
  expect(outcomes).toMatchObject([
    { id: 'name', status: 'Applied', canReview: false },
    { id: 'data', status: 'Stale', canReview: true }
  ]);
  expect(state.pending.outcomes).not.toHaveProperty('data');
  expect(apply).not.toHaveBeenCalled();
});

it('summarizes repeated failures and distinguishes fields eligible for another review', async () => {
  const statuses = ['applied', 'failed', 'failed', 'unsafe', 'excluded', 'already-current'];
  state.reports.package = { ...report, outcomes: statuses.map(status => ({ status })) };
  await perform(app, 'report');
  const view = await app._prepareContext();
  expect(view.report.summary).toEqual({ Applied: 1, Failed: 2, Unavailable: 1, Excluded: 1, 'Already current': 1 });
  expect(view.report.outcomes.map(x => x.canReview)).toEqual([false, true, true, true, true, false]);
  expect(state.reports.package.outcomes[0].status).toBe('applied');
  await perform(app, 'review');
  expect((await app._prepareContext()).hasRows).toBe(true);
});

it('retries the chosen field against a new preview and keeps the previous report if the field disappeared', async () => {
  app.report = report;
  await perform(app, 'retry', { changeId: 'gone' });
  expect(ui.notifications.info).toHaveBeenCalled();
  expect(app.report).toBe(report);
  await perform(app, 'retry', { changeId: 'data' });
  expect(app.review.rows).toEqual([review.rows[1]]);
  expect(app.report).toBeNull();
  expect(apply).not.toHaveBeenCalled();
});

it('counts enabled selections and prevents duplicate submissions while persistence is pending', async () => {
  const count = {}, button = {};
  const listener = jest.fn();
  app.element.querySelector = selector => ({
    '[data-selection-count]': count, '[data-action="apply"]': button,
    '[data-review-rows]': { addEventListener: listener }
  })[selector];
  await app._prepareContext();
  app._onRender({}, {});
  expect(count.textContent).toBe('1 selected');
  fields[1].checked = false;
  listener.mock.calls[0][1]();
  expect(button.disabled).toBe(true);
  await perform(app, 'apply');
  expect(apply).not.toHaveBeenCalled();
  fields[0].disabled = true;
  perform(app, 'checkAll');
  expect(button.disabled).toBe(false);
  expect(fields[0].checked).toBe(false);
  const first = perform(app, 'apply');
  const duplicate = perform(app, 'finish');
  expect(app.applying).toBe(true);
  expect(fields.every(field => field.disabled)).toBe(true);
  await Promise.all([first, duplicate]);
  expect(apply).toHaveBeenCalledTimes(1);
  expect(apply).toHaveBeenCalledWith(game, { review, selectedIds: ['data'] });
  expect(app.applying).toBe(false);
  expect(app.review).toBeNull();
});

it('finishes a sidebar review with an explicit empty selection and no package writes', async () => {
  const scope = 'Item.local';
  app = new ContentMigrationApp({ scope });
  Object.defineProperty(app, 'element', { value: { querySelectorAll: () => [] } });
  previewWorld.mockResolvedValue({ ...review, scope });
  applyWorld.mockResolvedValue({ ...report, scope });
  const view = await app._prepareContext();
  expect(view.sidebar).toBe(true);
  expect(view.unresolved[0].canRelink).toBe(false);
  await perform(app, 'finish');
  expect(applyWorld).toHaveBeenCalledWith(game, { review: { ...review, scope }, selectedIds: [] });
  expect(apply).not.toHaveBeenCalled();
});

it('keeps review data and restores the window after a rejected write', async () => {
  await app._prepareContext();
  apply.mockRejectedValueOnce(new Error('World locked'));
  await perform(app, 'apply');
  expect(ui.notifications.error).toHaveBeenCalledWith('World locked');
  expect(app.applying).toBe(false);
  expect(app.review).toBe(review);
  expect(app.render).toHaveBeenCalledTimes(1);
  expect(game.settings.set).not.toHaveBeenCalled();
});

it('offers the saved report when a preview fails and exposes storage failures separately', async () => {
  state.reports.package = report;
  preview.mockRejectedValueOnce(new Error('Pack unavailable'));
  expect(await app._prepareContext()).toMatchObject({ error: 'Pack unavailable', hasReport: true });
  read.mockRejectedValueOnce(new Error('Offline'));
  expect(await app._prepareContext()).toEqual({ error: 'Offline' });
});

it('invalidates the preview only after a successful relink', async () => {
  await app._prepareContext();
  await perform(app, 'relink', { sourceIndex: '99' });
  expect(dialog.input).not.toHaveBeenCalled();
  dialog.input.mockResolvedValueOnce(null).mockResolvedValue({ uuid: 'Item.replacement' });
  await perform(app, 'relink', { sourceIndex: '0' });
  expect(relink).not.toHaveBeenCalled();
  relink.mockRejectedValueOnce(new Error('Changed target'));
  await perform(app, 'relink', { sourceIndex: '0' });
  expect(ui.notifications.error).toHaveBeenCalledWith('Changed target');
  expect(app.review).toBe(review);
  await perform(app, 'relink', { sourceIndex: '0' });
  expect(relink).toHaveBeenCalledWith(game, review.unresolved[0], 'Item.replacement');
  expect(app.review).toBeNull();
});

it('records an empty successful review once and leaves an already reviewed version alone', async () => {
  preview.mockResolvedValue({ ...review, rows: [], issues: [], unresolved: [] });
  await offerPendingContentReview();
  expect(game.settings.set).toHaveBeenCalledWith('deathwatch', 'lastReviewedSystemVersion', '2.0');
  game.settings.get.mockReturnValueOnce('2.0');
  await offerPendingContentReview();
  expect(read).toHaveBeenCalledTimes(1);
});

it.each(['pending', 'changes', 'error'])('keeps the version pending for %s', async scenario => {
  const render = jest.spyOn(ContentMigrationApp.prototype, 'render');
  if (scenario === 'pending') state.pending = { version: '2.0' };
  if (scenario === 'error') read.mockRejectedValueOnce(new Error('Interrupted'));
  await offerPendingContentReview();
  expect(game.settings.set).not.toHaveBeenCalled();
  if (scenario === 'error') expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining('Interrupted'));
  else expect(render).toHaveBeenCalledWith({ force: true });
});
it('rebuilds the preview for just the failed world field and keeps its world scope', async () => {
  app.report = { ...report, scope: 'Item.world' };
  previewWorld.mockRejectedValueOnce(new Error('World item unavailable')).mockResolvedValueOnce({ ...review, scope: 'Item.world' });
  await perform(app, 'retry', { changeId: 'data' });
  expect(ui.notifications.error).toHaveBeenCalledWith('World item unavailable');
  expect(app.report.scope).toBe('Item.world');
  await perform(app, 'retry', { changeId: 'data' });
  expect(previewWorld).toHaveBeenCalledWith(game, 'Item.world');
  expect(app.review.rows).toEqual([review.rows[1]]);
  expect(app.report).toBeNull();
  expect(app.scope).toBe('Item.world');
  expect(apply).not.toHaveBeenCalled();
});

it('deferring closes the window without saving an approval or marking the system version reviewed', async () => {
  jest.spyOn(app, 'close');
  await app._prepareContext();
  perform(app, 'defer');
  expect(app.close).toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
  expect(game.settings.set).not.toHaveBeenCalled();
});
