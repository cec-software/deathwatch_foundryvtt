import { resolvePowerArmor } from './armor-profile.mjs';

export function equippedProfile(actor) {
  const items = actor?.items;
  if (!items) return null;
  const owned = typeof items.find === 'function' ? items : Array.from(items.values?.() ?? []);
  const suit = owned.find(item => item.type === 'armor' && item.system.equipped);
  return suit ? resolvePowerArmor(suit, actor.items) : null;
}

export function armorCohesion(members, leader) {
  const sources = [];
  const seen = new Set();
  let base = 0;
  let total = 0;
  let prevention = 0;
  for (const member of members) {
    if (member?.type !== 'character' || seen.has(member.id)) continue;
    seen.add(member.id);
    const profile = equippedProfile(member);
    if (!profile) continue;
    const team = profile.team;
    base += team.base;
    total += team.total;
    prevention = Math.max(prevention, team.prevention);
    sources.push({ name: member.name, ...team });
  }
  if (leader && seen.has(leader.id)) prevention += equippedProfile(leader)?.team.helmet ?? 0;
  return { base, total, prevention, sources };
}
