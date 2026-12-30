import { jest } from '@jest/globals';
import {
  installMagazine, handleAmmunitionLoadUpdate, installUpgrade, detachUpgrade,
  selectMagazine, removeMagazine, pruneDeletedMagazine
} from '../../src/module/sheets/shared/handlers/ammunition-handlers.mjs';

const original = game;
const originalCreate = Item.create;
const randomID = foundry.utils.randomID;
const requestId = 'request000000001';
const key = 'ammoLoadRequests.' + requestId;
const request = { weaponId: 'gun', ammoId: 'mag' };
const player = { id: 'player' };
const gm = { id: 'gm' };
let actor, gun, mag, selector;

const receive = (document, id, data, sender) => handleAmmunitionLoadUpdate(document, {
  flags: { deathwatch: { ammoLoadRequests: { [id]: data } } }
}, sender);

beforeEach(() => {
  jest.clearAllMocks();
  const users = new Map([[player.id, player], [gm.id, gm]]);
  users.activeGM = gm;
  global.game = { ...original, users, user: gm };
  foundry.utils.randomID = () => requestId;
  Item.create = jest.fn();
  gun = { type: 'weapon', id: 'gun', name: 'Rifle', system: { class: 'Basic', clip: '10', ammoFamily: 'local' },
    update: jest.fn(async patch => {
      for (const [field, value] of Object.entries(patch)) gun.system[field.slice(7)] = value;
      return gun;
    })
  };
  mag = { type: 'ammunition', id: 'mag', name: 'Box', system: { ammoFamilies: ['local'] } };
  selector = { type: 'weapon-upgrade', id: 'switch', name: 'Selector', system: { key: 'fire-selector' } };
  actor = {
    id: 'a', uuid: 'Actor.a', items: new Map([[gun.id, gun], [mag.id, mag], [selector.id, selector]]),
    testUserPermission: jest.fn(() => true), setFlag: jest.fn(), unsetFlag: jest.fn().mockResolvedValue(),
    getFlag: jest.fn(() => request)
  };
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  global.game = original;
  foundry.utils.randomID = randomID;
  if (originalCreate) Item.create = originalCreate;
  else delete Item.create;
});

it('ignores replies from the wrong GM and another actor before accepting the matching reply', async () => {
  game.user = player;
  actor.setFlag.mockImplementationOnce(async () => {
    const invalid = { result: { ok: false, message: 'spoofed' } };
    await receive(actor, requestId, invalid, 'other');
    await receive({ uuid: 'Actor.other' }, requestId, invalid, gm.id);
    await receive(actor, requestId, { result: { ok: true, message: 'Loaded' } }, gm.id);
  });
  expect(await installMagazine(actor, gun, mag.id)).toBe(true);
  expect(actor.setFlag).toHaveBeenCalledWith('deathwatch', key, request);
  expect(actor.unsetFlag).toHaveBeenCalledWith('deathwatch', key);
  expect(ui.notifications.info).toHaveBeenCalledWith('Loaded');
  expect(gun.update).not.toHaveBeenCalled();
});

it('expires unconfirmed requests, tolerates cleanup failure and ignores late replies', async () => {
  jest.useFakeTimers();
  game.user = player;
  actor.unsetFlag.mockRejectedValueOnce(new Error('deleted'));
  const result = installMagazine(actor, gun, mag.id);
  await jest.advanceTimersByTimeAsync(10000);
  expect(await result).toBe(false);
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('confirm'));
  expect(actor.unsetFlag).toHaveBeenCalledWith('deathwatch', key);
  await receive(actor, requestId, { result: { ok: true } }, gm.id);
  expect(ui.notifications.info).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});

it('cleans up a rejected player request immediately and never writes weapon data', async () => {
  jest.useFakeTimers();
  game.user = player;
  actor.setFlag.mockRejectedValueOnce(new Error('Permission denied'));
  expect(await installMagazine(actor, gun, mag.id)).toBe(false);
  expect(actor.unsetFlag).toHaveBeenCalledWith('deathwatch', key);
  expect(jest.getTimerCount()).toBe(0);
  expect(gun.update).not.toHaveBeenCalled();
});

it('rejects a load with no active GM before starting a network request', async () => {
  game.users.activeGM = null;
  expect(await installMagazine(actor, gun, mag.id)).toBe(false);
  expect(actor.setFlag).not.toHaveBeenCalled();
  expect(gun.update).not.toHaveBeenCalled();
});

it.each([
  ['bad', request, 'player'], [requestId, null, 'player'], [requestId, request, 'deleted'],
  [requestId, { weaponId: 123, ammoId: 'mag' }, 'player'], [requestId, { ...request, ammoId: null }, 'player'],
  [requestId, { result: { ok: true } }, 'player']
])('discards malformed or unauthenticated requests %s %j from %s', async (id, data, sender) => {
  await receive(actor, id, data, sender);
  expect(gun.update).not.toHaveBeenCalled();
  expect(actor.setFlag).not.toHaveBeenCalled();
});

it('confirms the load once to the authenticated owner and rejects a replay of the completed flag', async () => {
  await receive(actor, requestId, request, player.id);
  expect(actor.testUserPermission).toHaveBeenCalledWith(player, 'OWNER');
  expect(gun.update).toHaveBeenCalledWith({ 'system.loadedAmmo': 'mag' });
  const [, resultKey, result] = actor.setFlag.mock.calls[0];
  expect(resultKey).toBe(key + '.result');
  expect(result.ok).toBe(true);
  await receive(actor, requestId, { ...request, result }, gm.id);
  expect(gun.update).toHaveBeenCalledTimes(1);
  expect(actor.setFlag).toHaveBeenCalledTimes(1);
});

it.each(['changed item', 'lost ownership', 'deleted request', 'changed GM', 'save rejected'])(
  'revalidates the queued load before reporting success: %s', async scenario => {
    if (scenario === 'changed item') actor.getFlag.mockReturnValue({ ...request, ammoId: 'different' });
    if (scenario === 'lost ownership') actor.testUserPermission.mockReturnValueOnce(true).mockReturnValue(false);
    if (scenario === 'deleted request') actor.getFlag.mockReturnValue(null);
    if (scenario === 'save rejected') gun.update.mockRejectedValueOnce(new Error('Document locked'));
    const received = receive(actor, requestId, request, player.id);
    if (scenario === 'changed GM') game.users.activeGM = { id: 'next' };
    await received;
    if (scenario !== 'save rejected') expect(gun.update).not.toHaveBeenCalled();
    if (scenario === 'deleted request') expect(actor.setFlag).not.toHaveBeenCalled();
    else expect(actor.setFlag).toHaveBeenCalledWith('deathwatch', key + '.result', expect.objectContaining({ ok: false }));
  }
);

it.each(['Melee', 'Thrown', 'empty clip', 'removed weapon', 'removed magazine', 'unconfigured', 'incompatible'])(
  'prevents loading for %s without changing inventory', async scenario => {
    gun.system.attachedUpgrades = [selector.id];
    if (scenario === 'Melee' || scenario === 'Thrown') gun.system.class = scenario;
    if (scenario === 'empty clip') gun.system.clip = '-';
    if (scenario === 'removed weapon') actor.items.delete('gun');
    if (scenario === 'removed magazine') actor.items.delete('mag');
    if (scenario === 'unconfigured') delete gun.system.ammoFamily;
    if (scenario === 'incompatible') mag.system.ammoFamilies = ['other'];
    expect(await installMagazine(actor, gun, mag.id)).toBe(false);
    expect(ui.notifications.warn).toHaveBeenCalled();
    expect(gun.update).not.toHaveBeenCalled();
  }
);

it('releases the update queue after a failed write and serializes competing loads', async () => {
  gun.update.mockRejectedValueOnce(new Error('Locked'));
  const load = () => installMagazine(actor, gun, mag.id);
  expect(await Promise.all([load(), load(), load()])).toEqual([false, true, false]);
  expect(gun.update).toHaveBeenCalledTimes(2);
  expect(gun.system.loadedAmmo).toBe('mag');
});

it('normalizes legacy selector slots when selecting a magazine and refuses incompatible changes', async () => {
  gun.system.attachedUpgrades = [{ id: selector.id }];
  gun.system.loadedAmmo = mag.id;
  expect(await selectMagazine(actor, gun, 'missing')).toBe(false);
  mag.system.ammoFamilies = ['other'];
  expect(await selectMagazine(actor, gun, mag.id)).toBe(false);
  expect(gun.update).not.toHaveBeenCalled();
  mag.system.ammoFamilies = ['local'];
  expect(await selectMagazine(actor, gun, mag.id)).toBe(true);
  expect(gun.update).toHaveBeenCalledWith({ 'system.fireSelectorAmmoIds': ['mag'], 'system.loadedAmmo': 'mag' });
  expect(await removeMagazine(actor, gun, 'unknown')).toBe(false);
  expect(await removeMagazine(actor, gun, 'mag')).toBe(true);
  expect(gun.system).toMatchObject({ loadedAmmo: null, fireSelectorAmmoIds: [] });
});

it('prunes references to a deleted magazine without unloading a different magazine', async () => {
  gun.system.fireSelectorAmmoIds = ['gone', 'mag'];
  gun.system.loadedAmmo = 'mag';
  await pruneDeletedMagazine(actor, gun, 'gone');
  expect(gun.update).toHaveBeenCalledWith({ 'system.fireSelectorAmmoIds': ['mag'] });
  await pruneDeletedMagazine(actor, gun, 'gone');
  expect(gun.update).toHaveBeenCalledTimes(1);
  await pruneDeletedMagazine(actor, gun, 'mag');
  expect(gun.system).toMatchObject({ loadedAmmo: null, fireSelectorAmmoIds: [] });
});

it('cleans up an unattached import after cancellation but preserves a copy another weapon now uses', async () => {
  const upgrade = { name: 'Sight', type: 'weapon-upgrade', system: {}, toObject: () => ({ name: 'Sight' }) };
  const copy = { ...upgrade, id: 'copy', delete: jest.fn() };
  Item.create.mockResolvedValue(copy);
  gun.update.mockResolvedValue(null);
  expect(await installUpgrade(actor, gun, upgrade)).toBe(false);
  expect(copy.delete).toHaveBeenCalledTimes(1);
  const shared = { ...copy, id: 'shared', delete: jest.fn() };
  Item.create.mockResolvedValue(shared);
  actor.items.set('other', { type: 'weapon', system: { attachedUpgrades: [{ id: 'shared' }] } });
  gun.update.mockRejectedValueOnce(new Error('Save failed'));
  await expect(installUpgrade(actor, gun, upgrade)).rejects.toThrow('Save failed');
  expect(shared.delete).not.toHaveBeenCalled();
});

it('protects a jammed selector during manual removal but cleans stale references after deletion', async () => {
  Object.assign(gun.system, { attachedUpgrades: [selector.id], jammed: true, loadedAmmo: 'deleted' });
  expect(await detachUpgrade(actor, gun, 'absent')).toBe(false);
  expect(await detachUpgrade(actor, gun, selector.id)).toBe(false);
  expect(gun.update).not.toHaveBeenCalled();
  actor.items.delete(selector.id);
  expect(await detachUpgrade(actor, gun, selector.id, selector)).toBe(true);
  expect(gun.system).toMatchObject({ attachedUpgrades: [], loadedAmmo: null, fireSelectorAmmoIds: [] });
});

it('handles an ignored actor update and drops an already removed request without recreating the flag', async () => {
  await handleAmmunitionLoadUpdate(actor, {}, player.id);
  actor.getFlag.mockReturnValue(undefined);
  await receive(actor, requestId, request, player.id);
  expect(actor.setFlag).not.toHaveBeenCalled();
  expect(gun.update).not.toHaveBeenCalled();
});

it('releases the temporary flag even if Foundry reports a rejected update after ownership changed', async () => {
  game.user = player;
  gun.id = undefined;
  gun._id = 'gun';
  actor.setFlag.mockImplementationOnce(async (scope, field, body) => {
    expect(body).toEqual(request);
    await receive(actor, requestId, { result: { ok: false, message: 'Lost ownership' } }, gm.id);
  });
  expect(await installMagazine(actor, gun, mag.id)).toBe(false);
  expect(actor.unsetFlag).toHaveBeenCalledWith('deathwatch', key);
  expect(ui.notifications.warn).toHaveBeenCalledWith('Lost ownership');
});

it.each(['full', 'already installed', 'other jam', 'weapon missing', 'jammed active'])(
  'rejects a conflicting selection: %s', async scenario => {
    Object.assign(gun.system, { attachedUpgrades: [selector.id] });
    const spare = id => ({ ...mag, id });
    for (const id of ['a', 'b', 'c']) actor.items.set(id, spare(id));
    if (scenario === 'full') gun.system.fireSelectorAmmoIds = ['a', 'b', 'c'];
    if (scenario === 'already installed') gun.system.fireSelectorAmmoIds = [mag.id];
    if (scenario === 'other jam') actor.items.set('second', { id: 'second', type: 'weapon', system: { jammed: true, jammedAmmoId: mag.id } });
    if (scenario === 'weapon missing') actor.items.delete(gun.id);
    if (scenario === 'jammed active') {
      gun.system.jammed = true;
      gun.system.jammedAmmoId = mag.id;
      expect(await removeMagazine(actor, gun, mag.id)).toBe(false);
    } else expect(await installMagazine(actor, gun, mag.id)).toBe(false);
    expect(gun.update).not.toHaveBeenCalled();
    expect(ui.notifications.warn).toHaveBeenCalled();
  }
);

it('selects a different magazine without rewriting installed slots and removes only the inactive magazine', async () => {
  const spare = { ...mag, id: 'reserve' };
  actor.items.set(spare.id, spare);
  Object.assign(gun.system, { attachedUpgrades: [selector.id], loadedAmmo: mag.id, fireSelectorAmmoIds: [mag.id, spare.id] });
  expect(await selectMagazine(actor, gun, spare.id)).toBe(true);
  expect(gun.update).toHaveBeenCalledWith({ 'system.loadedAmmo': 'reserve' });
  expect(await removeMagazine(actor, gun, mag.id)).toBe(true);
  expect(gun.system).toMatchObject({ loadedAmmo: spare.id, fireSelectorAmmoIds: [spare.id] });
});

it('discards a failed upgrade creation and ignores a non-weapon target', async () => {
  const upgrade = { type: 'weapon-upgrade', name: 'Scope', toObject: () => ({ name: 'Scope' }), system: {} };
  expect(await installUpgrade(actor, mag, upgrade)).toBe(false);
  expect(Item.create).not.toHaveBeenCalled();
  Item.create.mockResolvedValueOnce(null);
  expect(await installUpgrade(actor, gun, upgrade)).toBe(false);
  expect(gun.update).not.toHaveBeenCalled();
});

it('uses an owned upgrade directly and leaves an existing reference intact on a duplicate drop', async () => {
  selector.parent = actor;
  Object.assign(gun.system, { class: 'Basic', ammoFamily: 'bolt' });
  expect(await installUpgrade(actor, gun, selector)).toBe(true);
  expect(await installUpgrade(actor, gun, selector)).toBe(false);
  expect(gun.update).toHaveBeenCalledTimes(1);
  expect(gun.system.attachedUpgrades).toEqual([{ id: selector.id }]);
  expect(Item.create).not.toHaveBeenCalled();
});
