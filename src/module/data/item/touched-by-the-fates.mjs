import { recordedContentIdentity } from '../../migrations/content-sources.mjs';

export const TOUCHED_BY_THE_FATES = 'touched-by-the-fates';

const TRAIT_ID = 'trt000000000041';
const EMBEDDED_IDS = new Set(['eitau08000000010', 'eichaos010000028']);

export function hasTouchedByTheFatesSource(item) {
  const source = recordedContentIdentity(item);
  return item._sourceId === TRAIT_ID
    || source === `Compendium.deathwatch.traits.Item.${TRAIT_ID}`
    || (source?.startsWith('Compendium.deathwatch.enemies.Actor.') && EMBEDDED_IDS.has(source.split('.').at(-1)))
    || item._id === TRAIT_ID || EMBEDDED_IDS.has(item._id);
}

export function isTouchedByTheFates(item) {
  if (item.type !== 'trait') return false;
  if (item.system?.key) return item.system.key === TOUCHED_BY_THE_FATES;
  if (hasTouchedByTheFatesSource(item)) return true;
  const data = item.toObject?.() ?? item;
  const hasSource = data._sourceId || data._stats?.compendiumSource
    || data.flags?.deathwatch?.contentSource || data.flags?.core?.sourceId;
  return !hasSource && /^Touched by the Fates(?: \(\d+\))?$/.test(item.name);
}
