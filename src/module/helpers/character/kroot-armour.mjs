import { recordedContentIdentity } from '../../migrations/content-sources.mjs';
import { ARMOR_FIELDS_BY_HIT_LOCATION } from '../constants/combat-constants.mjs';

const KROOT_PHYSIOLOGY = 'kroot-physiology';
const FIELDCRAFT = 'fieldcraft';
const UNNATURAL_PERCEPTION = 'unnatural-perception';
const MAX_KROOT_ARMOR_POINTS = 3; // Mark of the Xenos, p. 15

// Keep recognizing compendium copies imported before the traits had keys.
const legacyTraitKeys = new Map([
  ['trt000000000069', KROOT_PHYSIOLOGY],
  ['trt000000000068', FIELDCRAFT],
  ['trt000000000048', UNNATURAL_PERCEPTION]
]);
const legacyEmbeddedKeys = new Map([
  ['eitau07000000010', KROOT_PHYSIOLOGY],
  ['eitau08000000014', KROOT_PHYSIOLOGY],
  ['hitau03000000010', KROOT_PHYSIOLOGY],
  ['eitau07000000009', FIELDCRAFT],
  ['eitau08000000012', FIELDCRAFT],
  ['hitau03000000009', FIELDCRAFT],
  ['eitau07000000012', UNNATURAL_PERCEPTION],
  ['eitau08000000017', UNNATURAL_PERCEPTION],
  ['hitau03000000013', UNNATURAL_PERCEPTION],
  ['eityranid1300024', UNNATURAL_PERCEPTION]
]);

function traitKey(item) {
  if (item.type !== 'trait') return undefined;
  if (item.system?.key) return item.system.key;

  const source = recordedContentIdentity(item);
  if (source?.startsWith('Compendium.deathwatch.traits.Item.')) {
    return legacyTraitKeys.get(source.split('.').at(-1));
  }
  if (source?.startsWith('Compendium.deathwatch.enemies.Actor.')) {
    return legacyEmbeddedKeys.get(source.split('.').at(-1));
  }
  const id = item.id ?? item._id;
  return legacyTraitKeys.get(item._sourceId) ?? legacyEmbeddedKeys.get(id) ?? legacyTraitKeys.get(id);
}

export function applyKrootArmourRestriction(items, modifiers, gearArmor) {
  const hasHeavyArmor = gearArmor !== undefined
    ? gearArmor > MAX_KROOT_ARMOR_POINTS
    : items.some(item => item.type === 'armor' && item.system.equipped
      && Object.values(ARMOR_FIELDS_BY_HIT_LOCATION).some(field => item.system[field] > MAX_KROOT_ARMOR_POINTS));
  if (!hasHeavyArmor) return modifiers;

  let hasKrootPhysiology = false;
  const suppressedSources = new Set();
  for (const item of items) {
    const key = traitKey(item);
    if (key === KROOT_PHYSIOLOGY) hasKrootPhysiology = true;
    if (key === FIELDCRAFT || key === UNNATURAL_PERCEPTION) {
      const id = item.id ?? item._id;
      if (id) suppressedSources.add(id);
    }
  }

  return hasKrootPhysiology
    ? modifiers.filter(modifier => modifier.sourceItemType !== 'trait' || !suppressedSources.has(modifier.sourceItemId))
    : modifiers;
}
