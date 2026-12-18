import { jest } from '@jest/globals';
import { ContentMigrationApp, offerPendingContentReview } from '../../src/module/ui/content-migration-app.mjs';

let priorGame;
let priorUI;
beforeEach(() => {
  priorGame = globalThis.game;
  priorUI = globalThis.ui;
  let reviewed = '';
  globalThis.game = {
    user: { isGM: true }, system: { version: '1.0.0' },
    settings: { get: jest.fn(() => reviewed), set: jest.fn(async (_namespace, _key, version) => { reviewed = version; }) },
    actors: new Map(), items: new Map(), scenes: new Map(), packs: new Map(), journal: new Map()
  };
  globalThis.ui = { notifications: { info: jest.fn(), error: jest.fn() } };
});

afterEach(() => {
  globalThis.game = priorGame;
  globalThis.ui = priorUI;
});

test('records a successful empty review once and stays quiet on relaunch', async () => {
  await offerPendingContentReview();
  await offerPendingContentReview();
  expect(game.settings.set).toHaveBeenCalledTimes(1);
  expect(ui.notifications.info).toHaveBeenCalledTimes(1);
  expect(ui.notifications.error).not.toHaveBeenCalled();
});

test('leaves the review pending when a recorded pack source cannot be read', async () => {
  game.items.set('world-copy', { id: 'world-copy', type: 'weapon',
    _stats: { compendiumSource: 'Compendium.deathwatch.weapons.Item.weapon' } });
  game.packs.set('deathwatch.weapons', {
    documentName: 'Item', index: new Map([['weapon', {}]]), getDocument: async () => undefined
  });
  await offerPendingContentReview();
  expect(game.settings.set).not.toHaveBeenCalled();
  expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining('remains pending'));
});

test('does not mark the version reviewed when a recorded legacy source is missing', async () => {
  game.items.set('world-copy', { id: 'world-copy', name: 'Old Bolter', type: 'weapon',
    _stats: { compendiumSource: 'Compendium.deathwatch.weapons.Item.old' } });
  game.packs.set('deathwatch.weapons', { documentName: 'Item', getDocument: async () => undefined });
  const render = jest.spyOn(ContentMigrationApp.prototype, 'render');
  try {
    await offerPendingContentReview();
    expect(render).toHaveBeenCalledWith({ force: true });
    expect(game.settings.set).not.toHaveBeenCalled();
    expect(ui.notifications.info).not.toHaveBeenCalled();
  } finally {
    render.mockRestore();
  }
});

test('disables review controls during submission without disabling the frame close button', async () => {
  const close = { disabled: false };
  const finish = { disabled: false };
  const checkbox = { disabled: false };
  const review = new ContentMigrationApp();
  review.element = { querySelectorAll: selector => ({
    'button, input': [close, finish, checkbox],
    '.window-content button, .window-content input': [finish, checkbox]
  }[selector]) };
  game.user.isGM = false;

  const submission = ContentMigrationApp.DEFAULT_OPTIONS.actions.finish.call(review);
  expect(finish.disabled).toBe(true);
  expect(checkbox.disabled).toBe(true);
  expect(close.disabled).toBe(false);
  await submission;
  expect(close.disabled).toBe(false);
});
