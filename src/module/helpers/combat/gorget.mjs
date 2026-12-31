import { resolvePowerArmor } from '../character/armor-profile.mjs';
import { FoundryAdapter } from '../foundry-adapter.mjs';

async function rollD10() {
  return (await FoundryAdapter.evaluateRoll('1d10')).total;
}

export async function resolveGorget(target, hit, roll = rollD10) {
  if (hit.location !== 'Head' || hit.gorgetRoll != null || target?.type === 'horde') return hit;
  const suit = target?.items?.find?.(item => item.type === 'armor' && item.system.equipped);
  if (!suit || !resolvePowerArmor(suit, target.items)?.gorget) return hit;
  const gorgetRoll = await roll();
  if (!Number.isInteger(gorgetRoll) || gorgetRoll < 1 || gorgetRoll > 10) throw new Error('Invalid gorget roll');
  const resolved = { ...hit, originalLocation: 'Head', gorgetRoll };
  if (gorgetRoll >= 8) {
    resolved.location = 'Body';
    resolved.coverArmorPoints = hit.coverByLocation?.Body ?? 0;
    resolved.reviewBodyCover = !hit.coverByLocation;
  }
  return resolved;
}
