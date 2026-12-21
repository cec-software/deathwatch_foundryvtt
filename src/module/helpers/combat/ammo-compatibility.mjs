import { Sanitizer } from '../sanitizer.mjs';
import { listContentTargets } from '../../migrations/world-content-documents.mjs';

export const CUSTOM_AMMO_FAMILIES_SETTING = 'customAmmoFamilies';

export const AMMO_FAMILIES = Object.freeze({
  'assault-cannon': 'Assault Cannon',
  'astartes-missile': 'Astartes Missile',
  bolt: 'Bolt',
  exotic: 'Exotic',
  flame: 'Flame',
  grenade: 'Grenade',
  'grenade-launcher': 'Grenade Launcher',
  las: 'Las',
  melta: 'Melta',
  needle: 'Needle',
  plasma: 'Plasma',
  shotgun: 'Shotgun Shell',
  'solid-projectile': 'Solid Projectile'
});

export function getAmmoFamilies() {
  return { ...getCustomAmmoFamilies(), ...AMMO_FAMILIES };
}

function getCustomAmmoFamilies() {
  return game.settings.get('deathwatch', CUSTOM_AMMO_FAMILIES_SETTING) ?? {};
}

function saveCustomAmmoFamilies(families) {
  return game.settings.set('deathwatch', CUSTOM_AMMO_FAMILIES_SETTING, families);
}

function getFamilyLabel(name) {
  const label = name.trim();
  if (!label) throw new Error('Enter a name for the ammunition family.');
  return label;
}

function findFamilyKey(label) {
  return Object.entries(getAmmoFamilies())
    .find(([, value]) => value.toLowerCase() === label.toLowerCase())?.[0];
}

let pendingFamilyChange = Promise.resolve();

function changeAmmoFamilies(action) {
  const result = pendingFamilyChange.then(() => {
    if (!game.user.isActiveGM) throw new Error('The active GM must manage ammunition families.');
    return action(getCustomAmmoFamilies());
  });
  pendingFamilyChange = result.catch(() => {});
  return result;
}

export function createAmmoFamily(name) {
  return changeAmmoFamilies(async custom => {
    const label = getFamilyLabel(name);
    const existingKey = findFamilyKey(label);
    if (existingKey) return existingKey;

    const key = `custom-${foundry.utils.randomID()}`;
    await saveCustomAmmoFamilies({ ...custom, [key]: label });
    return key;
  });
}

function requireCustomFamily(custom, key) {
  if (!Object.hasOwn(custom, key) || Object.hasOwn(AMMO_FAMILIES, key)) {
    throw new Error('Choose an existing custom ammunition family.');
  }
}

export function renameAmmoFamily(key, name) {
  return changeAmmoFamilies(async custom => {
    requireCustomFamily(custom, key);
    const label = getFamilyLabel(name);
    const existingKey = findFamilyKey(label);
    if (existingKey && existingKey !== key) throw new Error('An ammunition family with that name already exists.');
    if (custom[key] !== label) await saveCustomAmmoFamilies({ ...custom, [key]: label });
  });
}

export function getAmmoFamilyUsage() {
  const usage = new Map();
  for (const { item, context } of listContentTargets(game).targets) {
    if (item.type !== 'weapon' && item.type !== 'ammunition') continue;
    const families = item.type === 'weapon' ? [item.system.ammoFamily] : item.system.ammoFamilies ?? [];
    for (const key of new Set(families)) {
      if (!key) continue;
      if (!usage.has(key)) usage.set(key, []);
      usage.get(key).push({ name: item.name, location: context ?? 'Items sidebar' });
    }
  }
  return usage;
}

export function deleteAmmoFamily(key) {
  return changeAmmoFamilies(async custom => {
    requireCustomFamily(custom, key);
    if (getAmmoFamilyUsage().has(key)) {
      throw new Error('This ammunition family is still in use. Reassign its items before deleting it.');
    }
    const remaining = { ...custom };
    delete remaining[key];
    await saveCustomAmmoFamilies(remaining);
  });
}

export function usesUntrackedAmmo(weapon) {
  const { class: weaponClass, clip } = weapon.system;
  return (clip === '-' || clip === '—')
    && Boolean(weaponClass?.trim()) && !/melee|thrown|grenade/i.test(weaponClass);
}

export function getAmmoCompatibility(weapon, ammo) {
  if (usesUntrackedAmmo(weapon)) return 'incompatible';
  const family = weapon.system.ammoFamily;
  const fits = ammo?.system?.ammoFamilies;
  if (!family || !fits?.length) return 'unconfigured';
  return fits.includes(family) ? 'compatible' : 'incompatible';
}

export function describeAmmoMismatch(weapon, ammo) {
  if (usesUntrackedAmmo(weapon)) return `${Sanitizer.escape(weapon.name)} uses untracked ammunition.`;
  const labels = getAmmoFamilies();
  const label = key => Sanitizer.escape(labels[key] ?? key);
  const fits = ammo.system.ammoFamilies.map(label).join(', ');
  return `${Sanitizer.escape(ammo.name)} fits ${fits}. ${Sanitizer.escape(weapon.name)} accepts ${label(weapon.system.ammoFamily)} ammunition.`;
}
