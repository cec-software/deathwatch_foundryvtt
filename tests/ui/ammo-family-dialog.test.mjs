import { jest } from '@jest/globals';
import { AmmoFamilyConfig } from '../../src/module/ui/ammo-family-config.mjs';

const initial = game;
const dialog = foundry.applications.api.DialogV2;
const actions = AmmoFamilyConfig.DEFAULT_OPTIONS.actions;
const target = { dataset: { familyKey: 'local' } };
let app, saved;

beforeEach(() => {
  jest.clearAllMocks();
  saved = { local: 'Custom <A>', spare: 'Backup' };
  global.game = {
    ...initial, user: { isGM: true, isActiveGM: true },
    actors: new Map(), scenes: new Map(), items: new Map(),
    settings: {
      get: jest.fn(() => saved),
      set: jest.fn(async (_, key, families) => { saved = families; })
    }
  };
  app = new AmmoFamilyConfig();
  jest.spyOn(app, 'render');
});

afterEach(() => {
  global.game = initial;
  jest.restoreAllMocks();
});

it('hides the list from players and displays sorted references to a secondary GM', async () => {
  game.user.isGM = false;
  expect(await app._prepareContext()).toEqual({});
  expect(game.settings.get).not.toHaveBeenCalled();
  game.user = { isGM: true, isActiveGM: false };
  game.actors.set('a', { name: 'Marine', items: [{ name: 'Rifle', type: 'weapon', system: { ammoFamily: 'local' } }] });
  game.items.set('box', { type: 'ammunition', name: 'Box', system: { ammoFamilies: ['local', 'local'] } });
  const view = await app._prepareContext();
  expect(view.canEdit).toBe(false);
  expect(view.custom.map(f => f.key)).toEqual(['spare', 'local']);
  expect(view.custom[1].references).toEqual([
    { name: 'Box', location: 'Items sidebar' }, { name: 'Rifle', location: 'Marine' }
  ]);
  await actions.renameFamily.call(app, {}, target);
  await actions.deleteFamily.call(app, {}, target);
  expect(dialog.prompt).not.toHaveBeenCalled();
  expect(dialog.confirm).not.toHaveBeenCalled();
  expect(game.settings.set).not.toHaveBeenCalled();
});

it('submits a trimmed family once and preserves existing keys on case-insensitive resubmission', async () => {
  const create = name => AmmoFamilyConfig.DEFAULT_OPTIONS.form.handler.call(app, {}, {}, { object: { familyName: name } });
  await create('  Special  ');
  await create('special');
  expect(Object.values(saved).sort()).toEqual(['Backup', 'Custom <A>', 'Special']);
  expect(game.settings.set).toHaveBeenCalledTimes(1);
  expect(app.render).toHaveBeenCalledTimes(2);
});

it('escapes the old name and renames by stable key only after confirmation', async () => {
  dialog.prompt.mockResolvedValueOnce(null).mockImplementationOnce(({ ok }) =>
    ok.callback({}, { form: { elements: { familyName: { value: 'New label' } } } }));
  await actions.renameFamily.call(app, {}, target);
  expect(dialog.prompt.mock.calls[0][0].content).toContain('&lt;A&gt;');
  expect(game.settings.set).not.toHaveBeenCalled();
  await actions.renameFamily.call(app, {}, target);
  expect(saved).toEqual({ local: 'New label', spare: 'Backup' });
});

it('honors cancellation and ignores stale delete buttons after a confirmed removal', async () => {
  dialog.confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await actions.deleteFamily.call(app, {}, target);
  expect(game.settings.set).not.toHaveBeenCalled();
  await actions.deleteFamily.call(app, {}, target);
  await actions.deleteFamily.call(app, {}, target);
  expect(saved).toEqual({ spare: 'Backup' });
  expect(dialog.confirm).toHaveBeenCalledTimes(2);
  expect(game.settings.set).toHaveBeenCalledTimes(1);
});

it('refuses to delete a family still used by a weapon and keeps that weapon intact', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const rifle = { name: 'Rifle', type: 'weapon', system: { ammoFamily: 'local' } };
  game.items.set('rifle', rifle);
  dialog.confirm.mockResolvedValueOnce(true);
  await actions.deleteFamily.call(app, {}, target);
  expect(ui.notifications.error).toHaveBeenCalledWith(expect.stringContaining('still in use'));
  expect(game.settings.set).not.toHaveBeenCalled();
  expect(rifle.system.ammoFamily).toBe('local');
});
