import { recordedContentIdentity } from '../../migrations/content-sources.mjs';

const UNARMED_WARRIOR_ID = 'tal00000000265';
const UNARMED_MASTER_ID = 'tal00000000264';
const TALENT_SOURCE_PREFIX = 'Compendium.deathwatch.talents.Item.';
const DAMAGE_BY_TIER = {
  untrained: '1d5 - 3',
  warrior: '1d10 - 3',
  master: '1d10'
};

function getTier(actor) {
  const talents = new Set();
  for (const item of actor.items ?? []) {
    if (item.type !== 'talent') continue;
    const id = item.system?.compendiumId;
    if (id) {
      talents.add(id);
    } else {
      const source = recordedContentIdentity(item);
      if (source?.startsWith(TALENT_SOURCE_PREFIX)) talents.add(source.slice(TALENT_SOURCE_PREFIX.length));
    }
  }
  if (talents.has(UNARMED_MASTER_ID)) return 'master';
  if (talents.has(UNARMED_WARRIOR_ID)) return 'warrior';
  return 'untrained';
}

// A transient weapon profile keeps the strike on the shared melee and damage paths.
export function createUnarmedStrike(actor, tier = getTier(actor)) {
  if (!Object.hasOwn(DAMAGE_BY_TIER, tier)) return null;
  return {
    name: 'Unarmed Strike',
    unarmedTier: tier,
    system: {
      class: 'Melee',
      dmg: DAMAGE_BY_TIER[tier],
      dmgType: 'Impact',
      penetration: 0,
      isPrimitive: tier !== 'master'
    }
  };
}

export function isArmedForMelee(actor) {
  return actor?.items?.some(item => item.type === 'weapon' && item.system?.equipped) ?? false;
}
