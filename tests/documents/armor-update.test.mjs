import { jest } from '@jest/globals';
import { DeathwatchItem } from '../../src/module/documents/item.mjs';

const originalUtils = foundry.utils;
const originalUpdate = Item.prototype._preUpdate;
let armor;

beforeEach(() => {
  Item.prototype._preUpdate = jest.fn();
  foundry.utils = {
    ...originalUtils,
    flattenObject: changes => changes.system
      ? Object.fromEntries(Object.entries(changes.system.armorState).map(([key, value]) => ['system.armorState.' + key, value]))
      : changes,
    setProperty: (object, path, value) => {
      const keys = path.split('.');
      const field = keys.pop();
      const parent = keys.reduce((target, key) => target[key], object);
      parent[field] = value;
    }
  };
  armor = new DeathwatchItem({ type: 'armor', system: { powerArmorMark: 1 } });
});

afterEach(() => {
  foundry.utils = originalUtils;
  if (originalUpdate === undefined) delete Item.prototype._preUpdate;
  else Item.prototype._preUpdate = originalUpdate;
});

test('flat updates convert the strength choice without changing unrelated fields or deletion keys', async () => {
  const changes = { 'system.armorState.strength': '18', 'system.armorState.historyChoices.-=old': null, name: 'Relic' };
  await armor._preUpdate(changes, {}, game.user);
  expect(changes).toEqual({ 'system.armorState.strength': 18, 'system.armorState.historyChoices.-=old': null, name: 'Relic' });
});

test('nested updates persist numeric mass and clear an unset strength choice', async () => {
  const changes = { system: { armorState: { mass: '225', strength: '' } } };
  await armor._preUpdate(changes, {}, game.user);
  expect(changes.system.armorState).toEqual({ mass: 225, strength: null });
});

test('invalid armour state rejects the whole patch before writing converted fields', async () => {
  const changes = { 'system.armorState.strength': '20', 'system.armorState.mass': '251' };
  await expect(armor._preUpdate(changes, {}, game.user)).rejects.toThrow('Invalid choice');
  expect(changes['system.armorState.strength']).toBe('20');
});

test('a cancelled parent update skips armour validation', async () => {
  Item.prototype._preUpdate.mockResolvedValueOnce(false);
  await expect(armor._preUpdate({ 'system.armorState.mass': '251' }, {}, game.user)).resolves.toBe(false);
});
