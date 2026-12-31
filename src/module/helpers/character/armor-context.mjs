import { armorCohesion, equippedProfile } from './armor-team.mjs';

function preventionBonus(actor, testKind) {
  if (!['command', 'fel'].includes(testKind) || !actor?.id || !globalThis.game?.settings?.get) return 0;
  if (game.settings.get('deathwatch', 'squadLeader') !== actor.id) return 0;
  const roster = game.settings.get('deathwatch', 'armorRoster');
  if (!Array.isArray(roster)) return 0;
  const members = roster.map(id => game.actors.get(id));
  const team = armorCohesion(members, actor);
  // The standard helmet-off Fellowship modifier already affects this test.
  const helmet = roster.includes(actor.id) ? equippedProfile(actor)?.team.helmet ?? 0 : 0;
  return team.prevention - helmet;
}

export function armorTestModifiers(profile, { testKind, context, targetGroup, leader = false }) {
  if (!profile) return [];
  const { systems, contexts, mark } = profile;
  const entries = [];
  function add(label, value) {
    if (value) entries.push({ label, value });
  }
  if (testKind === 'awareness' && ['sight', 'sound'].includes(context)) add('Auto-senses', systems.senses);
  if (testKind === 'wp' && !leader && ['fear', 'pinning'].includes(context)) add('Armour: ' + context, contexts[context]);
  if (testKind === 't' && context === 'toxic' && systems.doses) add('Bio-monitor', 10);
  if (context === 'fine') add('Manual dexterity', mark === 1 ? -15 : mark <= 3 ? -20 : -10);
  if (context === 'melee' && testKind === 'dodge' && contexts.meleeDodge) add('Armour history', -10);
  const group = targetGroup?.trim?.().toLowerCase();
  if (group && context === 'melee' && testKind === 'ws' && contexts.hatred?.toLowerCase() === group) add('Hatred', 10);
  if (group && context === 'ranged' && testKind === 'bs' && contexts.species?.toLowerCase() === group) add('Trophies', 5);
  return entries;
}

export function armorAttackBonus(actor, target, melee) {
  const profile = equippedProfile(actor);
  if (!profile) return 0;
  const targetGroup = target?.system?.species || target?.system?.classification;
  if (typeof targetGroup !== 'string') return 0;
  const entries = armorTestModifiers(profile, {
    testKind: melee ? 'ws' : 'bs', context: melee ? 'melee' : 'ranged', targetGroup
  });
  return entries.reduce((sum, entry) => sum + entry.value, 0);
}

export function armorDialog(actor, testKind) {
  const profile = equippedProfile(actor);
  const prevention = preventionBonus(actor, testKind);
  if (!profile && !prevention) return '';
  const contexts = profile ? ['fine'] : [];
  if (prevention) contexts.push('prevention');
  if (testKind === 'awareness') contexts.push('sight', 'sound');
  if (testKind === 'wp') contexts.push('fear', 'pinning');
  if (testKind === 't') contexts.push('toxic');
  if (testKind === 'dodge') contexts.push('melee');
  const choices = contexts.map(context => {
    if (context === 'prevention') return `<option value="prevention">Prevent Cohesion Damage (+${prevention})</option>`;
    const [entry] = armorTestModifiers(profile, { testKind, context });
    if (!entry) return '';
    return `<option value="${context}">${entry.label} (${entry.value > 0 ? '+' : ''}${entry.value})</option>`;
  });
  return `<label>Armour test <select name="armorContext"><option value="">Normal</option>${choices.join('')}</select></label>`;
}

export function armorRoll(actor, testKind, modifiers, element) {
  const context = modifiers.armorContext ?? element?.querySelector?.('[name="armorContext"]')?.value;
  if (!context) return modifiers;
  const profile = equippedProfile(actor);
  if (context === 'prevention') {
    return { ...modifiers, additionalModifier: Number(modifiers.additionalModifier ?? 0) + preventionBonus(actor, testKind) };
  }
  const entries = armorTestModifiers(profile, { testKind, context, targetGroup: modifiers.targetGroup });
  const bonus = entries.reduce((sum, entry) => sum + entry.value, 0);
  return { ...modifiers, additionalModifier: Number(modifiers.additionalModifier ?? 0) + bonus };
}
