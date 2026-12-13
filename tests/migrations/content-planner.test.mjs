import { jest } from '@jest/globals';
import { planContentReview } from '../../src/module/migrations/content-planner.mjs';
import { buildContentPatch } from '../../src/module/migrations/item-field-policy.mjs';

const locator = { actorId: 'marine', itemId: 'weapon' };
const identity = 'Compendium.deathwatch.weapons.Item.bolter';

function plan(copy, source) {
  const item = { type: 'weapon', ...copy, update: jest.fn() };
  const review = planContentReview([{ item, locator }], new Map([[item, { identity, source }]]));
  expect(item.update).not.toHaveBeenCalled();
  return review;
}

test('compares persisted values without including local state or equal fields', () => {
  const rows = plan({ name: 'Shoots Nice', system: { dmg: '1d10+12', equipped: true, jammed: true, req: 0 } }, {
    name: 'Godwyn Bolter', system: { dmg: '1d10+15', equipped: false, jammed: false, req: 0 }
  });
  expect(rows.map(row => row.path)).toEqual(['name', 'system.dmg']);
  expect(rows.every(row => row.eligible && !row.selected)).toBe(true);
  expect(buildContentPatch({ system: { dmg: '1d10+12' } }, [rows[1]])).toEqual({ 'system.dmg': '1d10+15' });
});

test('distinguishes missing from null, false from zero, and compares individual AP fields', () => {
  const rows = plan({ type: 'armor', system: { body: 0, head: 6, renown: null, equipped: true } }, {
    system: { body: false, head: 8 }
  });
  expect(rows.map(row => [row.path, row.current, row.proposed])).toEqual([
    ['system.body', 0, false], ['system.head', 6, 8], ['system.renown', null, undefined]
  ]);
  expect(buildContentPatch({}, [rows[2]])).toEqual({ 'system.-=renown': null });
});

test('updates one modifier by ID without replacing other modifiers', () => {
  const local = { _id: 'custom', modifier: 'x3' };
  const old = { _id: 'shared', modifier: 1 };
  const replacement = { _id: 'shared', modifier: 2 };
  const copy = { system: { modifiers: [local, old] } };
  const rows = plan(copy, { system: { modifiers: [replacement] } });
  const row = rows.find(candidate => candidate.entryId === old._id);
  expect(row.current).toEqual(old);
  expect(buildContentPatch(copy, [row])).toEqual({ 'system.modifiers': [local, replacement] });
});

test('makes a magazine capacity change unavailable when it would put rounds above the new maximum', () => {
  const rows = plan({ type: 'ammunition', system: { capacity: { value: 7, max: 10 } } }, {
    system: { capacity: { value: 5, max: 5 } }
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ path: 'system.capacity.max', eligible: false });
  expect(rows[0].reason).toMatch(/rounds/i);
});

test('shows inherited changes on the Actor and overridden values on the inactive token', () => {
  const source = { type: 'weapon', system: { dmg: '1d10+15', description: 'New' } };
  const base = { type: 'weapon', system: { dmg: '1d10+12', description: 'Old' } };
  const override = { system: { dmg: '1d10+18', penetration: 4 } };
  const token = { ...base, system: { ...base.system, ...override.system } };
  const tokenLocator = { sceneId: 'inactive', tokenId: 'solo', itemId: 'weapon' };
  const rows = planContentReview([
    { item: base, locator, inheritors: [{ item: token, context: 'Inactive / Solo', override }] },
    { item: token, locator: tokenLocator, override }
  ], new Map([[base, { identity, source }], [token, { identity, source }]]));
  expect(rows.map(row => [row.locator, row.path, row.impacts])).toEqual([
    [locator, 'system.dmg', []], [locator, 'system.description', ['Inactive / Solo']],
    [tokenLocator, 'system.dmg', []], [tokenLocator, 'system.penetration', []]
  ]);
});
