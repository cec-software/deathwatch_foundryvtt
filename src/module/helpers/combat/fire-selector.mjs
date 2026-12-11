export const FIRE_SELECTOR_KEY = 'fire-selector';

export function getFireSelectorState(weapon, items) {
  const byId = typeof items?.get === 'function' ? items
    : new Map(Array.from(items ?? [], item => [item.id ?? item._id, item]));
  const enabled = (weapon.system.attachedUpgrades ?? []).some(ref => {
    const upgrade = byId.get(ref.id ?? ref);
    return upgrade?.type === 'weapon-upgrade' && upgrade.system.key === FIRE_SELECTOR_KEY;
  });
  const loaded = weapon.system.loadedAmmo;
  const validLoad = loaded && byId.get(loaded)?.type === 'ammunition' ? loaded : null;
  if (!enabled) return { enabled, magazineIds: [], activeAmmoId: validLoad };

  const stored = weapon.system.fireSelectorAmmoIds ?? [];
  const candidates = stored.length ? stored : validLoad ? [validLoad] : [];
  const magazineIds = [...new Set(candidates.filter(id => byId.get(id)?.type === 'ammunition'))].slice(0, 3);
  return { enabled, magazineIds, activeAmmoId: magazineIds.includes(validLoad) ? validLoad : null };
}

export function getActorFireSelectorState(weapon, actor) {
  return getFireSelectorState(weapon, actor.items);
}
