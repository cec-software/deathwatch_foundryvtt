import { FIRE_SELECTOR_KEY, getFireSelectorState } from '../../../helpers/combat/fire-selector.mjs';

const pending = new WeakMap();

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

export function installMagazine(actor, weapon, ammoId) {
  return serialize(actor, async () => {
    const ammo = actor.items.get(ammoId);
    const items = [...actor.items.values()];
    const state = getFireSelectorState(weapon, actor.items);
    if (weapon.system.class?.toLowerCase().includes('melee')) {
      return warn('Ammunition cannot be loaded into melee weapons.');
    }
    if (!state.enabled && weapon.system.loadedAmmo) {
      return warn(`${weapon.name} already has ammunition loaded.`);
    }
    if (ammo?.type !== 'ammunition') return warn('Ammunition must be in your inventory to load it.');
    if (state.enabled && (weapon.system.class?.toLowerCase() === 'thrown'
      || ['', '-', '—'].includes(weapon.system.clip?.trim() ?? ''))) {
      return warn('Fire Selector requires a clip-fed weapon.');
    }
    if (state.magazineIds.includes(ammoId)) return warn('That magazine is already installed.');
    if (state.magazineIds.length >= 3) return warn('Fire Selector already has three magazines.');
    const reserved = items.some(other => {
      if (other.type !== 'weapon' || (other.id ?? other._id) === (weapon.id ?? weapon._id)) return false;
      const otherState = getFireSelectorState(other, actor.items);
      return otherState.magazineIds.includes(ammoId) || (state.enabled && otherState.activeAmmoId === ammoId);
    });
    if (reserved) return warn('That magazine is already in use by another weapon.');
    if (state.enabled) {
      await updateSlots(weapon, [...state.magazineIds, ammoId], state.activeAmmoId ?? ammoId);
    } else {
      await weapon.update({ 'system.loadedAmmo': ammoId });
    }
    ui.notifications.info(`${ammo.name} loaded into ${weapon.name}.`);
    return true;
  });
}

export function selectMagazine(actor, weapon, ammoId) {
  return serialize(actor, async () => {
    const { enabled, magazineIds } = getFireSelectorState(weapon, actor.items);
    if (!enabled || !magazineIds.includes(ammoId)) return false;
    await updateSlots(weapon, magazineIds, ammoId);
    return true;
  });
}

export function removeMagazine(actor, weapon, ammoId) {
  return serialize(actor, async () => {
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

export function detachUpgrade(actor, weapon, upgradeId, removedUpgrade = actor.items.get(upgradeId)) {
  return serialize(actor, async () => {
    const current = weapon.system.attachedUpgrades ?? [];
    const remaining = current.filter(ref => (ref.id ?? ref) !== upgradeId);
    if (remaining.length === current.length) return false;
    const update = { 'system.attachedUpgrades': remaining };
    if (removedUpgrade?.system.key === FIRE_SELECTOR_KEY) {
      const next = getFireSelectorState({ system: { attachedUpgrades: remaining } }, actor.items);
      if (!next.enabled) {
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
