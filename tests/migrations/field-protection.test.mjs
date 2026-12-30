import {
  listDefinitionDifferences, buildContentPatch, protectedStateReason, overridesContentField
} from '../../src/module/migrations/item-field-policy.mjs';

describe('Compendium approval boundaries', () => {
  it('builds a field-level patch for nested changes without deleting player state or sibling fields', () => {
    const copy = { type: 'ammunition', system: {
      capacity: { value: 3, max: 8 }, equipped: true, quantity: 5,
      tuning: { remove: 1, keep: true }, effectiveDamage: 'derived', nested: { x: 0 }
    } };
    const source = { type: 'ammunition', system: {
      capacity: { value: 10, max: 10 }, equipped: false, quantity: 1,
      tuning: { add: 0, keep: true }, effectiveDamage: 'edited', nested: { x: 0, 'bad.key': 1 }
    } };
    const before = structuredClone(copy);
    const rows = listDefinitionDifferences(copy, source);
    expect(buildContentPatch(copy, rows)).toEqual({
      'system.capacity.max': 10, 'system.tuning.-=remove': null, 'system.tuning.add': 0
    });
    expect(copy).toEqual(before);
  });

  it('merges modifier additions, removals and edits by identity while preserving a local unselected change', () => {
    const local = { _id: 'local', enabled: false, metadata: { lines: ['keep', 'this'] } };
    const removed = { _id: 'old' };
    const changed = { _id: 'edit', enabled: false };
    const added = { _id: 'new', name: 'Updated' };
    const copy = { system: { modifiers: [local, removed, changed] } };
    const source = { system: { modifiers: [added, { ...changed, enabled: true }, { ...local, enabled: true }] } };
    const selected = listDefinitionDifferences(copy, source).filter(row => row.entryId !== 'local');
    const patch = buildContentPatch(copy, selected);
    expect(patch).toEqual({ 'system.modifiers': [local, { ...changed, enabled: true }, added] });
    expect(copy.system.modifiers).toEqual([local, removed, changed]);
    expect(listDefinitionDifferences({ system: { modifiers: patch['system.modifiers'] } }, source))
      .toEqual([expect.objectContaining({ entryId: 'local' })]);
  });

  it.each([{}, { _id: 'x' }, null].map(entry => ({ modifiers: [entry, entry] })))(
    'never offers individual modifier operations with ambiguous identifiers %j', ({ modifiers }) => {
      const rows = listDefinitionDifferences({ system: { modifiers } }, { system: { modifiers: [] } });
      expect(rows).toEqual([{ path: 'system.modifiers', current: modifiers, proposed: [] }]);
    }
  );

  it('retains critical effect location and results on locally rolled documents', () => {
    const copy = { type: 'critical-effect', system: { location: 'Leg', effects: ['local'], description: 'Old' } };
    const source = { type: copy.type, system: { location: 'Body', effects: [], description: 'Edited' } };
    expect(buildContentPatch(copy, listDefinitionDifferences(copy, source))).toEqual({ 'system.description': 'Edited' });
  });

  it.each([
    [undefined, false], [{}, false], [{ system: { capacity: { value: 6 } } }, false],
    [{ system: { capacity: { max: 0 } } }, true], [{ system: { capacity: null } }, true],
    [{ system: { '-=capacity': null } }, true], [{ system: { capacity: { '-=max': null } } }, true]
  ])('detects overrides including explicit deletions: %j', (delta, expected) => {
    expect(overridesContentField(delta, 'system.capacity.max')).toBe(expected);
  });

  it.each([
    [{ loadedAmmo: 'mag' }, { 'system.class': 'Melee' }],
    [{ jammedAmmoId: 'box' }, { 'system.clip': '-' }],
    [{ fireSelectorAmmoIds: ['box'] }, { 'system.class': 'Thrown' }],
    [{ loadedAmmo: 'box' }, { 'system.clip': '  ' }]
  ])('blocks unusable conversions for stored load %j and patch %j', (load, patch) => {
    const state = { system: { class: 'Basic', clip: '10', ...load } };
    const weapon = { type: 'weapon' };
    expect(protectedStateReason(weapon, state, patch)).toContain('ammunition');
    expect(protectedStateReason(weapon, state, { 'system.clip': '12' })).toBeNull();
    expect(protectedStateReason(weapon, state, { name: 'Retitled' })).toBeNull();
    expect(protectedStateReason(weapon, { system: {} }, patch)).toBeNull();
  });

  it('guards the key of an installed upgrade without locking its description or loose copies', () => {
    const owner = { items: new Map([['other', { system: {} }], ['rifle', { system: { attachedUpgrades: [{ id: 'owned' }] } }]]) };
    const upgrade = { type: 'weapon-upgrade', actor: owner, id: 'owned' };
    const patch = { 'system.-=key': null };
    expect(protectedStateReason(upgrade, {}, patch)).toContain('attached');
    expect(protectedStateReason(upgrade, {}, { 'system.description': 'new' })).toBeNull();
    expect(protectedStateReason({ ...upgrade, id: 'other' }, {}, patch)).toBeNull();
    expect(protectedStateReason({ ...upgrade, actor: null }, {}, patch)).toBeNull();
  });
});
