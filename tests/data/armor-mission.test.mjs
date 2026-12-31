import { ModifierCollector } from '../../src/module/helpers/character/modifier-collector.mjs';
import { historyIdentity } from '../../src/module/helpers/character/armor-attachments.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { resolvePowerArmor, wornAP } from '../../src/module/helpers/character/armor-profile.mjs';
import { armorControls } from '../../src/module/helpers/character/armor-state.mjs';

const folder = 'src/packs-source/armor/histories/';
const histories = readdirSync(folder).filter(file => file.endsWith('.json')).map(file => {
  const history = JSON.parse(readFileSync(folder + file, 'utf8'));
  return { ...history, id: history._id };
});

test.each([1,2,3,4,5,6,7,8,9,10])('Core pp. 162–163 row %i retains identity on legacy copies', row => {
  const history = histories.find(item => item.system.historyTable === 'core' && item.system.resultMin === row);
  expect(historyIdentity({ id: history.id, system: {}, name: 'Renamed local item' }))
    .toMatchObject({ historyTable: 'core', resultMin: row, historyKey: history.system.historyKey });
});

test('Core pp. 162–163 conditional histories stay with the equipped suit', () => {
  expect(prepare('core', 2).contexts.meleeDodge).toBe(true);
  expect(prepare('core', 3).modifiers.some(entry => entry.valueAffected === 'bs' && entry.modifier === '-5')).toBe(true);
  expect(prepare('core', 3, {}, { helmet: 'removed' }).modifiers.some(entry => entry.valueAffected === 'bs')).toBe(false);
  expect(prepare('core', 7).contexts.meleeFear).toBe(true);
  expect(prepare('core', 8).team.total).toBe(1);
  expect(prepare('core', 9).contexts.movingFire).toBe(true);
  expect(prepare('core', 10, { target: 'Orks' }).contexts.hatred).toBe('Orks');
});

function prepare(table, row, choice = {}, state = {}) {
  const history = histories.find(({ system }) => system.historyTable === table && system.resultMin === row);
  const owner = { items: new Map([[history.id, history]]) };
  const suit = { type: 'armor', parent: owner, system: {
    powerArmorMark: 4, head: 7, body: 9, left_arm: 7, right_arm: 7, left_leg: 7, right_leg: 7,
    attachedHistories: [history.id], armorState: { ...state, historyChoices: { [history.id]: choice } }
  } };
  const profile = resolvePowerArmor(suit, owner.items);
  suit.system.equipped = true;
  const modifiers = ModifierCollector.collectItemModifiers([suit, history]);
  return { ...profile, modifiers, fields: armorControls(suit).map(field => field.key.split('.').at(-1)) };
}

test.each([
  ['scars', 1, 'contexts.enemyFear', true], ['scars', 3, 'fields', 'target'],
  ['scars', 4, 'team.base', 1], ['scars', 5, 'contexts.pinning', 10],
  ['scars', 7, 'modifiers', 'intimidate'], ['scars', 9, 'pristine', true],
  ['legends', 1, 'contexts.fear', 10], ['legends', 2, 'modifiers', 'ws'],
  ['legends', 3, 'contexts.fear', 5], ['legends', 5, 'team.base', -1],
  ['legends', 6, 'fields', 'fate'], ['legends', 8, 'fields', 'spirit'],
  ['legends', 10, 'fields', 'mission'],
  ['artificer', 1, 'fields', 'left_leg'], ['artificer', 2, 'fields', 'donor2'],
  ['artificer', 3, 'fields', 'component'], ['artificer', 4, 'fields', 'component'],
  ['artificer', 5, 'fields', 'component'], ['artificer', 6, 'fields', 'component'],
  ['artificer', 7, 'locations.left_arm', 7], ['artificer', 8, 'modifiers', 'str'],
  ['artificer', 9, 'greaves', true], ['artificer', 10, 'locations.head', 7]
])('RoB 153–155 %s row %i binds pack data to %s', (table, row, path, value) => {
  const profile = prepare(table, row);
  if (path === 'fields') expect(profile.fields).toContain(value);
  else if (path === 'modifiers') expect(profile.modifiers.some(mod => mod.valueAffected === value && mod.name !== undefined)).toBe(true);
  else expect(profile).toHaveProperty(path, value);
});

test('RoB 154 retreats can exhaust the bonus, leaving the base penalty', () => {
  const profile = prepare('legends', 5, { remainingBonus: 0 });
  expect(profile.team.base).toBe(-1);
  expect(profile.contexts.pinning).toBe(0);
  expect(profile.contexts.fear).toBe(0);
});

test('RoB 155 chest is independent of the gorget', () => {
  const profile = prepare('artificer', 3, { component: 'body' });
  expect(wornAP(profile, 'body')).toBe(11);
  expect(profile.gorget).toBe(false);
});

function collected(history, choice = {}, state = {}, mode = 'solo') {
  const suit = { type: 'armor', name: 'Test suit', parent: { system: { mode } }, system: {
    equipped: true, powerArmorMark: 7, attachedHistories: [history.id, history.id],
    armorState: { ...state, historyChoices: { [history.id]: choice } }
  } };
  return ModifierCollector.collectItemModifiers([suit, history])
    .filter(entry => entry.name === history.name)
    .map(entry => [entry.valueAffected, Number(entry.modifier)]);
}

test.each([
  ['a-heros-shame', {}, [['ws', 5], ['bs', 5], ['command', -10]]],
  ['battered-by-war', {}, [['intimidate', 10], ['charm', -5]]],
  ['the-emperors-finest', {}, [['command', 5]]],
  ['the-iron-greaves', {}, [['ag', -10]]],
  ['pauldrons-of-fury', {}, [['str', 10]]],
  ['gauntlets-of-xirion', {}, [['ws', 10]]],
  ['gauntlets-of-xirion', { loyalist: 'on' }, [['fel', 5], ['ws', 10]]],
  ['helm-of-mordicus', { marine: 'on' }, [['bs', 5], ['command', 10], ['fel', 5]]],
  ['mk5-elements', { marine: 'on', component: 'left_arm' }, [['fel', 5]]],
  ['mk6-elements', { component: 'right_leg' }, [['ag', 5]]],
  ['mk6-elements', { component: 'head' }, []],
  ['pristine-condition', { condition: 'damaged' }, [['', -3]]],
  ['pristine-condition', { condition: 'restored' }, []],
  ['a-heros-spirit', { spirit: 'on' }, [['ws', 15], ['bs', 15]]],
  ['unknown-provenance', { mission: 'str' }, [['str', 5]]],
  ['unknown-provenance', { mission: 'ag' }, [['ag', -10]]],
  ['unknown-provenance', { mission: 'ws' }, [['ws', 5]]],
  ['unknown-provenance', { mission: 'bs' }, [['bs', 5]]],
  ['unknown-provenance', { mission: 'pinning' }, []]
])('%s applies selected item effects once on current and legacy copies %j', (key, choice, expected) => {
  const history = histories.find(item => item.system.historyKey === key);
  expect(history.system.modifiers.length).toBeGreaterThan(0);
  expect(collected(history, choice)).toEqual(expected);
  expect(collected({ ...history, system: { historyKey: key, modifiers: [] } }, choice)).toEqual(expected);
});

test('helmet and Solo Mode requirements suppress conditional entries', () => {
  const removed = { helmet: 'removed' };
  const find = key => histories.find(item => item.system.historyKey === key);
  expect(collected(find('helm-of-mordicus'), { marine: 'on' }, removed)).toEqual([]);
  expect(collected(find('mk5-elements'), { marine: 'on', component: 'head' }, removed)).toEqual([]);
  expect(collected(find('a-heros-spirit'), { spirit: 'on' }, {}, 'squad')).toEqual([]);
});

test('edited, disabled and deleted history entries override legacy values', () => {
  const history = structuredClone(histories.find(item => item.system.historyKey === 'a-heros-shame'));
  history.system.modifiers[0].modifier = '7';
  history.system.modifiers[1].enabled = false;
  history.system.modifiers.pop();
  expect(collected(history)).toEqual([['ws', 7]]);
});

test('legacy copies keep edited and disabled entries when all three original effects are present', () => {
  const history = structuredClone(histories.find(item => item.system.historyKey === 'a-heros-shame'));
  delete history.system.historyModifierVersion;
  history.system.modifiers[0].modifier = '9';
  history.system.modifiers[1].enabled = false;
  expect(collected(history)).toEqual([['ws', 9], ['command', -10]]);
});

test('unknown conditions fail closed even when the entry is enabled', () => {
  const history = structuredClone(histories.find(item => item.system.historyKey === 'a-heros-spirit'));
  history.system.modifiers[0].armorCondition = 'unknown';
  expect(collected(history, { spirit: 'on' })).toEqual([['bs', 15]]);
});
