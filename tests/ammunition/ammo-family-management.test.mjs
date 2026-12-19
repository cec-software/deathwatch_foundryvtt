import { jest } from '@jest/globals';
import * as families from '../../src/module/helpers/combat/ammo-compatibility.mjs';
import { AmmoFamilyConfig } from '../../src/module/ui/ammo-family-config.mjs';

const key = 'custom-grav';
let registry;

beforeEach(() => {
  registry = { [key]: 'Grav Cell' };
  game.user.isActiveGM = true;
  game.items = new Map();
  game.actors = new Map();
  game.scenes = new Map();
  game.settings.get.mockImplementation(() => registry);
  game.settings.set.mockClear().mockImplementation(async (_scope, _setting, entries) => { registry = entries; });
});

test('renames a family without changing the key on assigned items', async () => {
  const weapon = { id: 'grav', type: 'weapon', system: { ammoFamily: key } };
  game.items.set(weapon.id, weapon);

  await families.renameAmmoFamily(key, '  Grav Charge  ');

  expect(families.getAmmoFamilies()[key]).toBe('Grav Charge');
  expect(weapon.system.ammoFamily).toBe(key);
});

test('rejects renaming a custom family to a built-in label', async () => {
  await expect(families.renameAmmoFamily(key, 'bolt')).rejects.toThrow('already exists');
  expect(game.settings.set).not.toHaveBeenCalled();
});

test('finds a custom family assigned to an unlinked token and blocks its deletion', async () => {
  const ammo = { id: 'ammo', type: 'ammunition', name: 'Grav Cells', system: { ammoFamilies: ['bolt', key] } };
  const token = { id: 'token', name: 'Scout', baseActor: {}, actor: { items: new Map([[ammo.id, ammo]]) } };
  game.scenes.set('scene', { id: 'scene', name: 'Port', tokens: new Map([[token.id, token]]) });

  expect(families.getAmmoFamilyUsage().get(key)).toEqual([{ name: 'Grav Cells', location: 'Port / Scout' }]);
  await expect(families.deleteAmmoFamily(key)).rejects.toThrow('still in use');
  expect(game.settings.set).not.toHaveBeenCalled();
});

test('deletes an unused custom family while preserving built-in families', async () => {
  await families.deleteAmmoFamily(key);

  expect(families.getAmmoFamilies()).not.toHaveProperty(key);
  expect(families.getAmmoFamilies().bolt).toBe('Bolt');
});

test('guards built-in families and settings writes by another client', async () => {
  await expect(families.deleteAmmoFamily('bolt')).rejects.toThrow('custom');
  game.user.isActiveGM = false;
  await expect(families.renameAmmoFamily(key, 'Grav Charge')).rejects.toThrow('active GM');
  expect(game.settings.set).not.toHaveBeenCalled();
});

test('adds a family through the settings form and lists it with the built-in families', async () => {
  const app = new AmmoFamilyConfig();
  await AmmoFamilyConfig.DEFAULT_OPTIONS.form.handler.call(app, null, null, { object: { familyName: 'Web Fluid' } });

  const context = await app._prepareContext();
  expect(context.custom.map(entry => entry.label)).toEqual(['Grav Cell', 'Web Fluid']);
  expect(context.builtIn).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'bolt' })]));
});

test('leaves the registry intact when the GM cancels deleting a family', async () => {
  const app = new AmmoFamilyConfig();
  const dialog = foundry.applications.api.DialogV2.confirm;
  dialog.mockResolvedValueOnce(false);
  await AmmoFamilyConfig.DEFAULT_OPTIONS.actions.deleteFamily.call(app, null, { dataset: { familyKey: key } });

  expect(dialog).toHaveBeenCalled();
  expect(families.getAmmoFamilies()[key]).toBe('Grav Cell');
  expect(game.settings.set).not.toHaveBeenCalled();
});
