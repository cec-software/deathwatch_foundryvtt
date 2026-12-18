import { applyContentReview, LAST_REVIEWED_SETTING, PACKAGE_SCOPE, previewContentReview, readContentReviewState,
  relinkContentTarget, shouldReviewContent } from '../migrations/content-runner.mjs';
import { applyWorldItemUpdate, previewWorldItemUpdate } from '../migrations/world-item-updates.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const STATUS_LABELS = {
  'already-current': 'Already current', applied: 'Applied', excluded: 'Excluded', failed: 'Failed',
  stale: 'Stale', unsafe: 'Unavailable'
};

function displayValue(value) {
  if (value === undefined) return '(missing)';
  if (value === '') return '(empty)';
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

export class ContentMigrationApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ['deathwatch', 'content-migration'],
    window: { title: 'Compendium Item Updates', resizable: true },
    position: { width: 820, height: 620 },
    actions: {
      checkAll: ContentMigrationApp.#checkAll,
      apply: ContentMigrationApp.#apply,
      finish: ContentMigrationApp.#finish,
      resume: ContentMigrationApp.#resume,
      report: ContentMigrationApp.#report,
      interrupted: ContentMigrationApp.#interrupted,
      retry: ContentMigrationApp.#retry,
      relink: ContentMigrationApp.#relink,
      review: ContentMigrationApp.#review,
      defer: ContentMigrationApp.#defer
    }
  };

  static PARTS = { review: { template: 'systems/deathwatch/templates/ui/content-migration.hbs' } };

  constructor({ scope = PACKAGE_SCOPE, review, ...options } = {}) {
    super(options);
    this.scope = scope;
    this.review = review;
    this.report = null;
    this.applying = false;
  }

  async _prepareContext() {
    if (!game.user?.isGM) return { error: 'A GM must run the compendium updater.' };
    try {
      const state = await readContentReviewState(game);
      const pending = state.pending?.version === game.system.version ? state.pending : null;
      const interrupted = state.interrupted ?? (state.pending && !pending ? state.pending : null);
      const latest = state.reports?.[this.scope];
      if (this.report) {
        const summary = {};
        const outcomes = this.report.outcomes.map(row => {
          const status = STATUS_LABELS[row.status];
          summary[status] = (summary[status] ?? 0) + 1;
          return { ...row, status, canReview: ['failed', 'stale', 'unsafe', 'excluded'].includes(row.status) };
        });
        return { report: { ...this.report, outcomes, summary } };
      }
      if (pending) return { pending: true, hasReport: Boolean(latest) };
      try {
        this.review ??= this.scope === PACKAGE_SCOPE ? await previewContentReview(game)
          : await previewWorldItemUpdate(game, this.scope);
      } catch (error) {
        return { error: error.message, hasReport: Boolean(latest), hasInterrupted: Boolean(interrupted) };
      }
      const rows = this.review.rows.map((row, index) => ({ ...row, index,
        currentValue: displayValue(row.current), proposedValue: displayValue(row.proposed) }));
      const unresolved = this.review.unresolved.map((row, index) => ({
        ...row, index, canRelink: this.scope === PACKAGE_SCOPE
      }));
      return { rows, hasRows: Boolean(rows.length), issues: this.review.issues, unresolved, hasReport: Boolean(latest),
        hasInterrupted: Boolean(interrupted), version: this.review.version, sidebar: this.scope !== PACKAGE_SCOPE };
    } catch (error) {
      return { error: error.message };
    }
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.element.querySelector('[data-review-rows]')?.addEventListener('change', () => this.#updateCount());
    this.#updateCount();
  }

  #updateCount() {
    const count = this.element.querySelector('[data-selection-count]');
    const apply = this.element.querySelector('[data-action="apply"]');
    if (!count || !apply) return;
    const selected = this.element.querySelectorAll('[data-review-row]:checked:not(:disabled)').length;
    count.textContent = `${selected} selected`;
    apply.disabled = selected === 0;
  }

  async #run(action) {
    if (this.applying) return;
    this.applying = true;
    for (const control of this.element.querySelectorAll('.window-content button, .window-content input')) {
      control.disabled = true;
    }
    try {
      const apply = action.resume || this.scope === PACKAGE_SCOPE ? applyContentReview : applyWorldItemUpdate;
      this.report = await apply(game, action);
      this.scope = this.report.scope;
      this.review = null;
    } catch (error) {
      ui.notifications.error(error.message);
    } finally {
      this.applying = false;
      this.render();
    }
  }

  static #checkAll() {
    for (const field of this.element.querySelectorAll('[data-review-row]:not(:disabled)')) field.checked = true;
    this.#updateCount();
  }

  static async #apply() {
    const selection = [...this.element.querySelectorAll('[data-review-row]:checked:not(:disabled)')];
    const selectedIds = selection.map(input => this.review.rows[Number(input.value)].id);
    if (selectedIds.length) await this.#run({ review: this.review, selectedIds });
  }

  static async #finish() {
    await this.#run({ review: this.review, selectedIds: [] });
  }

  static async #resume() {
    await this.#run({ resume: true });
  }

  static async #report() {
    const state = await readContentReviewState(game);
    this.report = state.reports?.[this.scope];
    this.render();
  }

  static async #interrupted() {
    const state = await readContentReviewState(game);
    const saved = state.interrupted ?? state.pending;
    if (!saved) return;
    const outcomes = Array.isArray(saved.outcomes) ? saved.outcomes
      : saved.rows.map(row => saved.outcomes[row.id] ?? { ...row, status: 'stale', reason: 'The system version changed.' });
    this.report = { ...saved, outcomes };
    this.render();
  }

  static async #retry(event, target) {
    try {
      const scope = this.report.scope;
      const review = scope === PACKAGE_SCOPE ? await previewContentReview(game) : await previewWorldItemUpdate(game, scope);
      this.review = { ...review, rows: review.rows.filter(row => row.id === target.dataset.changeId) };
      if (!this.review.rows.length) {
        ui.notifications.info('This field has no current update to review.');
        this.review = null;
        return;
      }
      this.scope = scope;
      this.report = null;
      this.render();
    } catch (error) {
      ui.notifications.error(error.message);
    }
  }

  static #review() {
    this.review = null;
    this.report = null;
    this.render();
  }

  static async #relink(_event, target) {
    const row = this.review.unresolved[Number(target.dataset.sourceIndex)];
    if (!row) return;
    const uuid = await foundry.applications.api.DialogV2.input({
      window: { title: 'Relink Compendium Source' },
      content: '<label>Replacement item UUID <input type="text" name="uuid" required></label>',
      ok: { label: 'Relink' },
      rejectClose: false
    });
    if (!uuid?.uuid) return;
    try {
      await relinkContentTarget(game, row, uuid.uuid);
      this.review = null;
      this.render();
    } catch (error) {
      ui.notifications.error(error.message);
    }
  }

  static #defer() {
    this.close();
  }
}

export async function offerPendingContentReview() {
  if (!game.user?.isGM) return;
  const reviewed = game.settings.get('deathwatch', LAST_REVIEWED_SETTING);
  if (!shouldReviewContent(game.system.version, reviewed)) return;
  try {
    const state = await readContentReviewState(game);
    if (!state.pending) {
      const review = await previewContentReview(game);
      if (!review.rows.length && !review.issues.length && !review.unresolved.length) {
        await game.settings.set('deathwatch', LAST_REVIEWED_SETTING, review.version);
        ui.notifications.info('Compendium update complete. No existing items needed changes.');
        return;
      }
      new ContentMigrationApp({ review }).render({ force: true });
      return;
    }
    new ContentMigrationApp().render({ force: true });
  } catch (error) {
    ui.notifications.error(`Compendium review remains pending. ${error.message}`);
  }
}
