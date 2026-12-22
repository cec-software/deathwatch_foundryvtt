import { readFileSync } from 'node:fs';
import { planContentReview } from '../../src/module/migrations/content-planner.mjs';
import { buildContentPatch } from '../../src/module/migrations/item-field-policy.mjs';

function packFile(path) {
  return JSON.parse(readFileSync(`src/packs-source/${path}.json`, 'utf8'));
}

function reviewFixture(path, field, oldValue) {
  const source = packFile(path);
  const pack = path.split('/')[0];
  const item = structuredClone(source);
  item._id = 'local-copy';
  const container = field === 'name' ? item : item.system;
  container[field] = oldValue;
  const identity = `Compendium.deathwatch.${pack}.Item.${source._id}`;
  const rows = planContentReview([{ item, locator: { actorId: 'fixture', itemId: item._id } }],
    new Map([[item, { source, identity }]]));
  expect(rows).toHaveLength(1);
  const [row] = rows;
  expect(row).toMatchObject({ sourceIdentity: identity, current: oldValue, selected: false, eligible: true });
  expect(buildContentPatch(item, [row])).toEqual({ [row.path]: row.proposed });
  return row;
}

test.each([
  ['Ammunition', 'ammunition/missile-frag', 'description', 'Old missile description'],
  ['Armor', 'armor/armors/artificer-armour', 'body', 1],
  ['Armor histories', 'armor/histories/emperors-wrath', 'description', 'Old history description'],
  ['Battle traumas', 'battle-traumas/battle-rage', 'description', 'Old injury description'],
  ['Cybernetics', 'cybernetics/bionic-arm', 'description', 'Old implant description'],
  ['Demeanours', 'demeanours/void-wanderer', 'name', 'Old demeanour name'],
  ['Talents', 'talents/combat-master', 'page', 'Previous page'],
  ['Traits', 'traits/disciplined', 'page', 'Previous page'],
  ['Weapons outside the tally', 'weapons/imperial/bolt/bolter-godwyn', 'dmg', '1d10+98']
])('%s use the current authored source by ID', (_group, path, field, oldValue) => {
  reviewFixture(path, field, oldValue);
});

test.each([
  ['Chapter/Blood Angels/blood-lance', '1d10*PR', 'PRd10'],
  ['Chapter/Dark Angels/hellfire', '1d10*PR', 'PRd10'],
  ['Chapter/Imperial Fists/wave-of-penance', '1d10*PR', 'PRd10'],
  ['Chapter/Space Wolves/living-lightning', '1d10*PR', 'PRd10'],
  ['Chapter/Space Wolves/thunderclap', '1d5*PR', 'PRd5'],
  ['Chapter/Storm Wardens/crown-of-lightning', '1d10*PR', 'PRd10'],
  ['Chapter/Ultramarines/fury-of-the-ancients', '1d5*PR', 'PRd5'],
  ['Chapter/Ultramarines/word-of-the-emperor', '1d10*PR', 'PRd10'],
  ['Codex/smite', '1d10*PR', 'PRd10'],
  ['Codex/vortex-of-doom', '1d10*PR', 'PRd10'],
  ['Tyranid/warp-blast', '1d10*PR', 'PRd10'],
  ['Tyranid/warp-lance', '2d10*PR', '2PRd10']
])('offers the corrected damage formula for %s', (path, previous, corrected) => {
  expect(reviewFixture(`psychic-powers/${path}`, 'damageFormula', previous).proposed).toBe(corrected);
});

test.each([
  ['apothecary/guardian-of-purity', 'page', '72'],
  ['assault-marine/wings-of-angels', 'description', 'Previous description'],
  ['solo-mode/novamarines/tales-of-the-void', 'book', 'Previous title'],
  ['squad-mode/codex/bolter-assault', 'page', '229'],
  ['squad-mode/dark-angels/immovable-defence', 'page', '224'],
  ['squad-mode/novamarines/tactical-reassessment', 'book', 'Previous title'],
  ['squad-mode/novamarines/weak-spot', 'book', 'Previous title'],
  ['squad-mode/space-wolves/pack-tactics', 'page', '224'],
  ['squad-mode/ultramarines/rally-cry', 'page', '224'],
  ['tactical-marine/tactical-expertise', 'description', 'Previous description']
])('offers the corrected special ability field for %s', (path, field, previous) => {
  reviewFixture(`specialties/special-abilities/${path}`, field, previous);
});

test('keeps the Tyranid and Black Crusade Psychic Scream definitions distinct', () => {
  const tyranid = reviewFixture('psychic-powers/Tyranid/psychic-scream', 'description', 'Old scream description');
  const telepathy = packFile('psychic-powers/Telepathy/psychic-scream');
  expect(tyranid.sourceIdentity).toContain('psy00000000065');
  expect(tyranid.sourceIdentity).not.toContain(telepathy._id);
  expect(tyranid.proposed).not.toEqual(telepathy.system.description);
});

test.each([
  ['astartes-servo-arm-exceptional', 'mod000000001'],
  ['astartes-servo-harness-exceptional', 'mod000000002'],
  ['astartes-servo-harness-exceptional', 'mod000000003'],
  ['auger-array', 'mod000000004'],
  ['auger-array-exceptional', 'mod000000005'],
  ['bionic-heart', 'mod000000006'],
  ['bionic-heart-exceptional', 'mod000000007'],
  ['bionic-locomotion-exceptional', 'mod000000008']
])('offers removal of the obsolete modifier from %s (%s)', (path, id) => {
  const source = packFile(`cybernetics/${path}`);
  const item = structuredClone(source);
  item.system.modifiers = [{ _id: id, enabled: true }, { _id: 'custom', enabled: true }];
  const identity = `Compendium.deathwatch.cybernetics.Item.${source._id}`;
  const rows = planContentReview([{ item, locator: { actorId: 'fixture', itemId: item._id } }],
    new Map([[item, { source, identity }]]));
  const removal = rows.find(row => row.entryId === id);
  expect(removal).toMatchObject({ path: 'system.modifiers', eligible: true, selected: false });
  expect(buildContentPatch(item, [removal])).toEqual({ 'system.modifiers': [{ _id: 'custom', enabled: true }] });
});
