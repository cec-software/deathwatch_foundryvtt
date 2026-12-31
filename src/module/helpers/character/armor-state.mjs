import { historyIdentity } from './armor-attachments.mjs';
import { armorMark } from './armor-attachments.mjs';

export const locations = ['head', 'body', 'left_arm', 'right_arm', 'left_leg', 'right_leg'];
const arms = locations.slice(2, 4);
const legs = locations.slice(4);
const components = {
  'mk5-elements': [...arms, 'head'],
  'mk6-elements': [...legs, 'head'],
  'mk7-elements': ['body', 'head'],
  'mk8-elements': ['body', 'gorget']
};

export function armorControls(suit, actor = suit.actor ?? suit.parent) {
  const fields = [];
  const mark = armorMark(suit);
  const state = suit.system.armorState ?? {};
  function add(key, label, options, initial) {
    const value = key.split('.').reduce((obj, part) => obj?.[part], state) ?? initial;
    fields.push({ key, label, options, value, text: !options });
  }
  if (mark) {
    const fits = mark === 6 ? ['standard', 'missing'] : ['standard', 'adapted', 'missing'];
    add('helmetFit', 'Helmet fit', fits, 'standard');
    if (state.helmetFit !== 'missing') {
      add('helmet', 'Helmet', ['worn', 'removed'], 'worn');
      if (mark > 1 && state.helmet !== 'removed') {
        add('senses', 'Auto-senses', ['on', 'off'], 'on');
        add('vox', 'Full Vox', ['on', 'off'], 'on');
        add('seal', 'Seal', ['on', 'off'], 'on');
      }
    }
    if (mark === 1) {
      add('strength', 'Strength bonus', [null, ...Array.from({ length: 11 }, (_, i) => i + 15)], null);
      add('mass', 'Mass (kg)', [null, ...Array.from({ length: 51 }, (_, i) => i + 200)], null);
      add('plates', 'Leg plating', ['unset', 'present', 'absent'], 'unset');
    }
    if (mark <= 5) add('marine', 'Space Marine interaction', ['off', 'on'], 'off');
    if (mark === 1) add('church', 'Ecclesiarchy interaction', ['off', 'on'], 'off');
    if (mark === 5) add('inquisition', 'Inquisition interaction', ['off', 'on'], 'off');
  }
  for (const id of new Set(suit.system.attachedHistories ?? [])) {
    const history = actor?.items?.get(id);
    if (!history) continue;
    const { historyKey: key, historyTable, resultMin } = historyIdentity(history);
    const choice = (field, label, options, initial = options?.[0]) =>
      add('historyChoices.' + id + '.' + field, history.name + ' — ' + label, options, initial);
    if (components[key]) choice('component', 'Component', ['unset', ...components[key]]);
    if (key === 'destroyed-and-rebuilt') {
      for (const location of locations) choice(location, location, [null, -1, 0, 1]);
    }
    if (key === 'cannibalised') {
      for (const slot of [1, 2]) {
        choice('location' + slot, 'Location ' + slot, ['unset', ...locations]);
        choice('donor' + slot, 'Donor Mark ' + slot, [null, 4, 5, 6, 7, 8]);
      }
    }
    if (key === 'pristine-condition') choice('condition', 'Condition', ['pristine', 'damaged', 'restored']);
    if (key === 'undefeated') choice('remainingBonus', 'Remaining bonus', [10,9,8,7,6,5,4,3,2,1,0]);
    if (key === 'last-survivor') choice('fate', 'Temporary Fate', ['expired', 'available', 'spent']);
    if (key === 'unknown-provenance') choice('mission', 'Mission result', ['unset', 'bs', 'ws', 'str', 'pinning', 'ag']);
    if (key === 'a-heros-spirit') choice('spirit', 'Solo Mode', ['off', 'on']);
    if (key === 'forget' || key === 'trophies-of-battle') choice('target', 'Group or species', null, '');
    if (['mk5-elements', 'helm-of-mordicus'].includes(key)) choice('marine', 'Space Marine interaction', ['off', 'on']);
    if (key === 'gauntlets-of-xirion') choice('loyalist', 'Imperial loyalist interaction', ['off', 'on']);
  }
  return fields;
}

export function validateArmorState(suit, changes) {
  const fields = new Map(armorControls(suit).map(field => [field.key, field]));
  const result = {};
  for (const [path, input] of Object.entries(changes)) {
    const field = fields.get(path);
    if (!field) throw new Error('Unavailable armour option: ' + path);
    if (field.text) {
      if (typeof input !== 'string' || input.length > 120) throw new Error('Invalid target group');
      result[path] = input.trim();
    } else {
      const value = field.options.find(option => String(option ?? '') === String(input ?? ''));
      if (value === undefined) throw new Error('Invalid choice for ' + field.label);
      result[path] = value;
    }
  }
  for (const id of suit.system.attachedHistories ?? []) {
    const prefix = 'historyChoices.' + id + '.';
    const current = suit.system.armorState?.historyChoices?.[id];
    const first = result[prefix + 'location1'] ?? current?.location1;
    const second = result[prefix + 'location2'] ?? current?.location2;
    if (first && first !== 'unset' && first === second) throw new Error('Choose two distinct locations.');
  }
  return result;
}
