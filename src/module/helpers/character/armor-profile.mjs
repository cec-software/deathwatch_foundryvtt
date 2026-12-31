import { historyModifiers } from './armor-history-modifiers.mjs';
import { armorMark, historyIdentity } from './armor-attachments.mjs';
import { locations } from './armor-state.mjs';

const standardAP = {
  4: [7, 9, 7, 7], 5: [8, 9, 8, 8], 6: [8, 9, 8, 8],
  7: [8, 10, 8, 8], 8: [8, 11, 8, 8]
};
const social = [0, 30, 20, 20, 15, 10, 0, 0, 0];

function donorAP(mark, location) {
  const row = standardAP[mark];
  if (!row) return undefined;
  if (location === 'head') return row[0];
  if (location === 'body') return row[1];
  return location.endsWith('_arm') ? row[2] : row[3];
}

function appliesToSuit(mod, choice, helmet, solo) {
  switch (mod.armorCondition) {
    case 'loyalist': return choice.loyalist === 'on';
    case 'helmet': return helmet;
    case 'helmet-marine': return helmet && choice.marine === 'on';
    case 'marine-component':
      return choice.marine === 'on' && (['left_arm', 'right_arm'].includes(choice.component)
        || (choice.component === 'head' && helmet));
    case 'leg': return ['left_leg', 'right_leg'].includes(choice.component);
    case 'damaged': return choice.condition === 'damaged';
    case 'solo': return solo;
    case 'mission': return choice.mission === mod.valueAffected;
    default: return false;
  }
}

export function resolvePowerArmor(suit, items) {
  const mark = armorMark(suit);
  if (!mark) return null;
  const system = suit.system;
  const state = system.armorState ?? {};
  const ap = Object.fromEntries(locations.map(loc => [loc, system[loc + '_base'] ?? system[loc] ?? 0]));
  const helmet = state.helmetFit !== 'missing' && state.helmet !== 'removed';
  const systems = {
    helmet, sealed: mark > 1 && helmet && state.seal !== 'off',
    senses: mark > 1 && helmet && state.senses !== 'off' ? [0,0,5,5,10,5,15,10,10][mark] : 0,
    vox: mark > 1 && helmet && state.vox !== 'off', audio: mark > 1,
    doses: system.powerArmorProfile?.doses ?? 0
  };
  const modifiers = [];
  const contexts = {};
  const team = { base: 0, total: 0, prevention: [0,15,10,5,0,0,0,0,0][mark], helmet: helmet ? 0 : 5 };
  const result = { mark, locations: ap, systems, modifiers, contexts, team,
    gorget: mark === 8, pristine: false, greaves: false };
  function add(name, effectType, valueAffected, amount) {
    if (amount) modifiers.push({ name, effectType, valueAffected, modifier: String(amount), enabled: true, type: 'equipment' });
  }
  const stat = (name, key, value) => add(name, 'characteristic', key, value);
  const skill = (name, key, value) => add(name, 'skill', key, value);
  const strength = value => add(suit.name, 'characteristic-post-multiplier', 'str', value);
  if (mark === 1) {
    if (state.strength >= 15 && state.strength <= 25) strength(Number(state.strength));
    if (state.plates === 'absent') ap.left_leg = ap.right_leg = 0;
  } else if (mark !== 7) strength(mark <= 3 ? 25 : 20);
  if (mark !== 7) add(suit.name, 'movement', '', 1);
  const penalty = -30 + ([0,-10,-10,-20][mark] ?? 0);
  skill(suit.name, 'concealment', penalty);
  skill(suit.name, 'silent_move', penalty);
  if (mark === 6) stat(suit.name, 'ag', 10);
  if (mark === 8) skill(suit.name, 'command', 5);
  if (state.marine === 'on' || (mark === 1 && state.church === 'on')) stat(suit.name, 'fel', social[mark]);
  if (mark === 5 && state.inquisition === 'on') stat(suit.name, 'fel', -10);
  if (!helmet) stat('Helmet removed', 'fel', 5);
  const owned = typeof items?.get === 'function' ? items : new Map(Array.from(items ?? [], item => [item.id ?? item._id, item]));
  for (const id of new Set(system.attachedHistories ?? [])) {
    const history = owned.get(id);
    if (history?.type !== 'armor-history') {
      (result.unresolved ??= []).push(id);
      continue;
    }
    const { name } = history;
    const { historyKey: key, historyTable, resultMin } = historyIdentity(history);
    if (!key) (result.unresolved ??= []).push(name);
    if (historyTable === 'core' && resultMin === 2) {
      contexts.meleeDodge = history.system.modifiers?.some(mod => mod._id === 'armhistmod0007' && mod.enabled === false);
    }
    if (historyTable === 'core' && resultMin === 3 && helmet) {
      const penalty = history.system.modifiers?.find(mod => mod._id === 'armhistmod0002');
      if (penalty?.enabled === false) stat(name, 'bs', Number(penalty.modifier));
    }
    const choice = state.historyChoices?.[id] ?? {};
    const part = choice.component;
    const solo = choice.spirit === 'on' && (!suit.parent?.system?.mode || suit.parent.system.mode === 'solo');
    for (const mod of historyModifiers(history)) {
      if (mod.enabled === false || !mod.armorCondition) continue;
      if (appliesToSuit(mod, choice, helmet, solo)) modifiers.push({ ...mod, name });
    }
    if (historyTable === 'core' && resultMin === 9) contexts.movingFire = true;
    if (historyTable === 'core' && resultMin === 7) contexts.meleeFear = true;
    if (historyTable === 'legends' && resultMin === 6) contexts.fate = choice.fate ?? 'expired';
    if (historyTable === 'legends' && resultMin === 1) contexts.warpTaint = true;
    switch (key) {
      case 'destroyed-and-rebuilt':
        for (const loc of locations) {
          if ([-1, 0, 1].includes(choice[loc])) ap[loc] += choice[loc];
        }
        break;
      case 'cannibalised': {
        const { location1, location2, donor1, donor2 } = choice;
        if (location1 !== location2 && locations.includes(location1) && locations.includes(location2)
          && standardAP[donor1] && standardAP[donor2]) {
          ap[location1] = donorAP(donor1, location1);
          ap[location2] = donorAP(donor2, location2);
        }
        break;
      }
      case 'mk8-elements':
        if (part === 'gorget') result.gorget = true;
        if (part === 'body') ap.body = 11;
        break;
      case 'mk7-elements':
        if (part === 'head') ap.head = 8;
        if (part === 'body') ap.body = 10;
        break;
      case 'mk6-elements':
        if (part === 'head') {
          ap.head = 8;
          if (systems.senses) systems.senses = 15;
        } else if (['left_leg', 'right_leg'].includes(part)) {
          ap[part] = 8;
        }
        break;
      case 'mk5-elements':
        if (!['head', 'left_arm', 'right_arm'].includes(part)) break;
        ap[part] = 8;
        if (part === 'head' && systems.senses) systems.senses = 5;
        break;
      case 'gauntlets-of-xirion':
      case 'pauldrons-of-fury':
        ap.left_arm = ap.right_arm = 7;
        break;
      case 'the-iron-greaves':
        result.greaves = true;
        contexts.pinning = (contexts.pinning ?? 0) + 10;
        break;
      case 'helm-of-mordicus':
        ap.head = 7;
        if (!helmet) break;
        if (systems.senses) systems.senses = 5;
        break;
      case 'pristine-condition':
        result.pristine = !choice.condition || choice.condition === 'pristine';
        break;
      case 'the-emperors-finest':
        contexts.pinning = (contexts.pinning ?? 0) + 5;
        contexts.fear = (contexts.fear ?? 0) + 5;
        break;
      case 'unknown-provenance':
        if (choice.mission === 'pinning') contexts.pinning = (contexts.pinning ?? 0) + 10;
        break;
      case 'blood-of-a-battle-brother': team.base++; break;
      case 'lead': team.total++; break;
      case 'blood-of-those-who-came-before': contexts.pinning = (contexts.pinning ?? 0) + 10; break;
      case 'warp-taint': contexts.fear = (contexts.fear ?? 0) + 10; break;
      case 'undefeated': {
        const bonus = Math.max(0, Math.min(10, choice.remainingBonus ?? 10));
        team.base--;
        contexts.fear = (contexts.fear ?? 0) + bonus;
        contexts.pinning = (contexts.pinning ?? 0) + bonus;
        break;
      }
      case 'a-heros-spirit':
        if (solo) contexts.immune = true;
        break;
      case 'trophies-of-battle': contexts.species = choice.target; break;
      case 'forget': contexts.hatred = choice.target; break;
      case 'blood-of-the-enemy': contexts.enemyFear = true; break;
    }
  }
  return result;
}

export function wornAP(profile, location, facing) {
  let value = profile.locations[location] ?? 0;
  if (location === 'head' && !profile.systems.helmet) return 0;
  if (profile.mark === 3 && facing === 'rear') value = 6;
  if (profile.greaves && facing === 'front' && location.endsWith('_leg')) value++;
  return Math.max(0, value + Number(profile.pristine));
}
