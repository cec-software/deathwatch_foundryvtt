const PROTECTED_FIELDS = new Set([
  'equipped', 'quantity', 'loadedAmmo', 'fireSelectorAmmoIds', 'jammed', 'jammedAmmoId',
  'attachedHistories', 'armorState', 'attachedUpgrades', 'implantLocation', 'implantLocations', 'cyberneticSource',
  'selectedAbilities', 'chosenAbilities', 'conditions', 'injuries', 'duration', 'magnitude', 'compendiumId'
]);
const UPDATE_KEY = /^(?!constructor$|prototype$)[A-Za-z0-9][A-Za-z0-9_-]*$/;

function isRecord(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value);
}

export function sameContentValue(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => sameContentValue(value, b[index]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length
    && keys.every(key => Object.hasOwn(b, key) && sameContentValue(a[key], b[key]));
}

export function getContentValue(document, path, entryId) {
  let value = document;
  for (const key of path.split('.')) value = Object.hasOwn(value ?? {}, key) ? value[key] : undefined;
  return entryId ? (Array.isArray(value) ? value.find(entry => entry?._id === entryId) : undefined) : value;
}

export function overridesContentField(override, path) {
  let value = override;
  for (const key of path.split('.')) {
    if (Object.hasOwn(value ?? {}, `-=${key}`)) return true;
    if (!Object.hasOwn(value ?? {}, key)) return false;
    value = value[key];
    if (!isRecord(value)) return true;
  }
  return true;
}

function canMatchModifiers(value) {
  return Array.isArray(value) && value.every(entry => typeof entry?._id === 'string' && entry._id)
    && new Set(value.map(entry => entry._id)).size === value.length;
}

export function listDefinitionDifferences(copy, source) {
  const rows = [];
  function compare(path, current, proposed) {
    if (sameContentValue(current, proposed)) return;
    if (path === 'system.modifiers' && canMatchModifiers(current) && canMatchModifiers(proposed)) {
      const ids = new Set([...current, ...proposed].map(entry => entry._id));
      for (const entryId of ids) {
        const before = current.find(entry => entry._id === entryId);
        const after = proposed.find(entry => entry._id === entryId);
        if (!sameContentValue(before, after)) rows.push({ path, entryId, current: before, proposed: after });
      }
    } else if ((isRecord(current) || isRecord(proposed))
      && (current === undefined || isRecord(current)) && (proposed === undefined || isRecord(proposed))) {
      for (const key of new Set([...Object.keys(current ?? {}), ...Object.keys(proposed ?? {})])) {
        if (UPDATE_KEY.test(key)) compare(`${path}.${key}`, current?.[key], proposed?.[key]);
      }
    } else {
      rows.push({ path, current, proposed });
    }
  }

  for (const key of ['name', 'img']) compare(key, copy[key], source[key]);
  const copySystem = copy.system ?? {};
  const sourceSystem = source.system ?? {};
  for (const key of new Set([...Object.keys(copySystem), ...Object.keys(sourceSystem)])) {
    if (!UPDATE_KEY.test(key) || PROTECTED_FIELDS.has(key) || key.startsWith('effective')) continue;
    if (key === 'capacity') compare('system.capacity.max', copySystem.capacity?.max, sourceSystem.capacity?.max);
    else if (!(copy.type === 'critical-effect' && ['location', 'effects'].includes(key))) {
      compare(`system.${key}`, copySystem[key], sourceSystem[key]);
    }
  }
  return rows;
}

export function buildContentPatch(copy, rows) {
  const patch = {};
  for (const { path, proposed, entryId } of rows) {
    if (entryId) {
      const entries = patch[path] ??= [...(getContentValue(copy, path) ?? [])];
      const index = entries.findIndex(entry => entry._id === entryId);
      if (index >= 0) entries.splice(index, 1, ...(proposed === undefined ? [] : [proposed]));
      else if (proposed !== undefined) entries.push(proposed);
    } else if (proposed === undefined) {
      const keys = path.split('.');
      const key = keys.pop();
      patch[[...keys, `-=${key}`].join('.')] = null;
    } else {
      patch[path] = proposed;
    }
  }
  return patch;
}

export function protectedStateReason(item, copy, patch) {
  const system = copy.system ?? {};
  if (Object.hasOwn(patch, 'system.capacity.max') && patch['system.capacity.max'] < system.capacity?.value) {
    return 'The proposed capacity is lower than the remaining rounds.';
  }
  if (item.type === 'weapon' && (system.loadedAmmo || system.fireSelectorAmmoIds?.length || system.jammedAmmoId)) {
    const weaponClass = patch['system.class'] ?? system.class;
    const clip = patch['system.clip'] ?? system.clip;
    const changesLoad = ['system.class', 'system.clip', 'system.-=class', 'system.-=clip'].some(key => Object.hasOwn(patch, key));
    if (changesLoad && (!clip?.trim() || /^[-—]$/.test(clip.trim()) || /melee|thrown/i.test(weaponClass))) {
      return 'This weapon has ammunition installed or jammed.';
    }
  }
  if (item.type === 'weapon-upgrade' && ['system.key', 'system.-=key'].some(key => Object.hasOwn(patch, key))) {
    if ([...(item.actor?.items.values() ?? [])].some(weapon =>
      weapon.system.attachedUpgrades?.some(upgrade => upgrade.id === item.id))) {
      return 'The upgrade is attached to a weapon.';
    }
  }
  return null;
}
