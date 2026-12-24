import { FIRE_SELECTOR_KEY, getFireSelectorState } from '../../../helpers/combat/fire-selector.mjs';
import { describeAmmoMismatch, getAmmoCompatibility } from '../../../helpers/combat/ammo-compatibility.mjs';
import { getUpgradeReferenceId, getWeaponUpgradeMismatch } from '../../../helpers/combat/weapon-upgrade-compatibility.mjs';
import { Sanitizer } from '../../../helpers/sanitizer.mjs';
import { contentCopyData } from '../../../migrations/content-sources.mjs';

const pending = new WeakMap();
const loadRequests = new Map();
const requestFlag = 'ammoLoadRequests';

function reportLoad(result) {
  ui.notifications[result.ok ? 'info' : 'warn'](result.message);
  return result.ok;
}

function serialize(actor, operation) {
  const result = (pending.get(actor) ?? Promise.resolve()).then(operation);
  const barrier = result.catch(() => {});
  pending.set(actor, barrier);
  return result.finally(() => {
    if (pending.get(actor) === barrier) pending.delete(actor);
  });
}

function warn(message) {
  ui.notifications.warn(message);
  return false;
}

function updateSlots(weapon, magazineIds, activeAmmoId) {
  return weapon.update({
    'system.fireSelectorAmmoIds': magazineIds,
    'system.loadedAmmo': activeAmmoId
  });
}

export async function installMagazine(actor, weapon, ammoId) {
  const gm = game.users?.activeGM;
  if (!gm) return warn('An active GM is required to load ammunition.');
  const weaponId = weapon.id ?? weapon._id;
  if (gm.id === game.user.id) {
    try {
      return reportLoad(await installAsGM(actor, weaponId, ammoId));
    } catch {
      return warn('Could not save the ammunition load.');
    }
  }

  // A document update supplies Foundry's authenticated initiating user ID.
  const id = foundry.utils.randomID();
  const key = `${requestFlag}.${id}`;
  let timeout;
  const result = new Promise(resolve => {
    loadRequests.set(id, { actorUuid: actor.uuid, gmId: gm.id, resolve });
    timeout = setTimeout(() => resolve({
      ok: false, message: 'The GM did not confirm this ammunition load. Check the weapon before retrying.'
    }), 10000);
  });
  try {
    await actor.setFlag('deathwatch', key, { weaponId, ammoId });
    return reportLoad(await result);
  } catch {
    return warn('Could not request an ammunition load from the GM.');
  } finally {
    clearTimeout(timeout);
    loadRequests.delete(id);
    await actor.unsetFlag('deathwatch', key).catch(() => {});
  }
}

export async function handleAmmunitionLoadUpdate(actor, changes, userId) {
  const requests = changes.flags?.deathwatch?.[requestFlag];
  if (!requests) return;
  for (const [id, request] of Object.entries(requests)) {
    if (!/^[a-zA-Z0-9]{16}$/.test(id) || !request) continue;
    const pendingRequest = loadRequests.get(id);
    if (request.result && pendingRequest?.actorUuid === actor.uuid && pendingRequest?.gmId === userId) {
      pendingRequest.resolve(request.result);
      continue;
    }
    const gm = game.users?.activeGM;
    if (!gm || gm.id !== game.user.id || request.result) continue;
    const user = game.users.get(userId);
    const { weaponId, ammoId } = request;
    if (!user || !actor.testUserPermission(user, 'OWNER')
      || typeof weaponId !== 'string' || typeof ammoId !== 'string') continue;
    let result;
    try {
      result = await installAsGM(actor, weaponId, ammoId, user, id);
    } catch {
      result = { ok: false, message: 'Could not save the ammunition load.' };
    }
    if (actor.getFlag('deathwatch', `${requestFlag}.${id}`)) {
      await actor.setFlag('deathwatch', `${requestFlag}.${id}.result`, result);
    }
  }
}

function installAsGM(actor, weaponId, ammoId, requester, requestId) {
  return serialize(actor, async () => {
    const fail = message => ({ ok: false, message });
    if (!game.users?.activeGM || game.users.activeGM.id !== game.user.id) {
      return fail('The active GM changed. Request the ammunition load again.');
    }
    if (requester) {
      const current = actor.getFlag('deathwatch', `${requestFlag}.${requestId}`);
      if (!current || current.result || current.weaponId !== weaponId || current.ammoId !== ammoId
        || !actor.testUserPermission(requester, 'OWNER')) {
        return fail('The ammunition load request is no longer valid.');
      }
    }
    const weapon = actor.items.get(weaponId);
    if (weapon?.type !== 'weapon') return fail('The weapon is no longer in your inventory.');
    const ammo = actor.items.get(ammoId);
    const items = [...actor.items.values()];
    const state = getFireSelectorState(weapon, actor.items);
    if (weapon.system.class?.toLowerCase().includes('melee')) {
      return fail('Ammunition cannot be loaded into melee weapons.');
    }
    if (!state.enabled && weapon.system.loadedAmmo) {
      return fail(`${weapon.name} already has ammunition loaded.`);
    }
    if (ammo?.type !== 'ammunition') return fail('Ammunition must be in your inventory to load it.');
    const compatibility = getAmmoCompatibility(weapon, ammo);
    if (compatibility === 'unconfigured') {
      return fail('Set Ammo Family on the weapon and Fits on the ammunition before loading.');
    }
    if (compatibility === 'incompatible') return fail(describeAmmoMismatch(weapon, ammo));
    if (state.enabled && (weapon.system.class?.toLowerCase() === 'thrown'
      || ['', '-', '—'].includes(weapon.system.clip?.trim() ?? ''))) {
      return fail('Fire Selector requires a clip-fed weapon.');
    }
    if (state.magazineIds.includes(ammoId)) return fail('That magazine is already installed.');
    if (state.magazineIds.length >= 3) return fail('Fire Selector already has three magazines.');
    const reserved = items.some(other => {
      if (other.type !== 'weapon' || (other.id ?? other._id) === (weapon.id ?? weapon._id)) return false;
      const otherState = getFireSelectorState(other, actor.items);
      return (other.system.jammed && other.system.jammedAmmoId === ammoId)
        || otherState.magazineIds.includes(ammoId) || otherState.activeAmmoId === ammoId;
    });
    if (reserved) return fail('That magazine is already in use by another weapon.');
    if (state.enabled) {
      await updateSlots(weapon, [...state.magazineIds, ammoId], state.activeAmmoId ?? ammoId);
    } else {
      await weapon.update({ 'system.loadedAmmo': ammoId });
    }
    return { ok: true, message: `${ammo.name} loaded into ${weapon.name}.` };
  });
}

export function selectMagazine(actor, weapon, ammoId) {
  return serialize(actor, async () => {
    const { enabled, magazineIds } = getFireSelectorState(weapon, actor.items);
    if (!enabled || !magazineIds.includes(ammoId)) return false;
    const ammo = actor.items.get(ammoId);
    if (getAmmoCompatibility(weapon, ammo) === 'incompatible') {
      return warn(describeAmmoMismatch(weapon, ammo));
    }
    if (weapon.system.fireSelectorAmmoIds?.length) {
      await weapon.update({ 'system.loadedAmmo': ammoId });
    } else {
      await updateSlots(weapon, magazineIds, ammoId);
    }
    return true;
  });
}

export function removeMagazine(actor, weapon, ammoId) {
  return serialize(actor, async () => {
    if (ammoId && weapon.system.jammed && weapon.system.jammedAmmoId === ammoId) {
      return warn('Clear the jam before removing that magazine.');
    }
    const state = getFireSelectorState(weapon, actor.items);
    if (state.enabled) {
      if (!state.magazineIds.includes(ammoId)) return false;
      await updateSlots(weapon, state.magazineIds.filter(id => id !== ammoId),
        state.activeAmmoId === ammoId ? null : state.activeAmmoId);
    } else {
      await weapon.update({ 'system.loadedAmmo': null });
    }
    return true;
  });
}

export async function installUpgrade(actor, weapon, upgrade) {
  let imported;
  let attached = false;
  try {
    return await serialize(actor, async () => {
      if (weapon?.type !== 'weapon') return warn('Weapon upgrades can only be attached to weapons.');

      const current = weapon.system.attachedUpgrades ?? [];
      const isOwned = upgrade.parent === actor || (upgrade.parent?.id && upgrade.parent.id === actor.id);
      if (isOwned && current.some(ref => getUpgradeReferenceId(ref) === upgrade.id)) {
        return warn(Sanitizer.html`${upgrade.name} is already attached to ${weapon.name}.`);
      }

      const mismatch = getWeaponUpgradeMismatch(weapon, upgrade, actor.items);
      if (mismatch) return warn(Sanitizer.html`Cannot attach ${upgrade.name} to ${weapon.name}. ${mismatch}`);

      if (!isOwned) imported = await Item.create(contentCopyData(upgrade), { parent: actor });
      const installed = isOwned ? upgrade : imported;
      if (!installed) return false;

      attached = Boolean(await weapon.update({ 'system.attachedUpgrades': [...current, { id: installed.id }] }));
      if (!attached) return warn('The weapon update was cancelled.');

      ui.notifications.info(Sanitizer.html`${installed.name} attached to ${weapon.name}.`);
      return true;
    });
  } finally {
    // Deleting a Fire Selector can invoke detachUpgrade, which uses the same queue.
    if (imported && !attached) {
      const inUse = Array.from(actor.items.values()).some(item => item.type === 'weapon'
        && item.system.attachedUpgrades?.some(ref => getUpgradeReferenceId(ref) === imported.id));
      if (!inUse) await imported.delete();
    }
  }
}

export function detachUpgrade(actor, weapon, upgradeId, deletedUpgrade) {
  return serialize(actor, async () => {
    const current = weapon.system.attachedUpgrades ?? [];
    const remaining = current.filter(ref => getUpgradeReferenceId(ref) !== upgradeId);
    if (remaining.length === current.length) return false;
    const update = { 'system.attachedUpgrades': remaining };
    const upgrade = deletedUpgrade ?? actor.items.get(upgradeId);
    if (upgrade?.system.key === FIRE_SELECTOR_KEY) {
      const next = getFireSelectorState({ system: { attachedUpgrades: remaining } }, actor.items);
      if (!next.enabled) {
        if (!deletedUpgrade && weapon.system.jammed) {
          return warn('Clear the jam before detaching the Fire Selector.');
        }
        update['system.fireSelectorAmmoIds'] = [];
        const ammoId = weapon.system.loadedAmmo;
        update['system.loadedAmmo'] = actor.items.get(ammoId)?.type === 'ammunition' ? ammoId : null;
      }
    }
    await weapon.update(update);
    return true;
  });
}

export function pruneDeletedMagazine(actor, weapon, ammoId) {
  return serialize(actor, async () => {
    const stored = weapon.system.fireSelectorAmmoIds ?? [];
    const update = {};
    if (stored.includes(ammoId)) update['system.fireSelectorAmmoIds'] = stored.filter(id => id !== ammoId);
    if (weapon.system.loadedAmmo === ammoId) update['system.loadedAmmo'] = null;
    if (Object.keys(update).length) await weapon.update(update);
  });
}
