import { ItemHandlers } from '../../src/module/helpers/ui/item-handlers.mjs';
import { ItemListPreparer } from '../../src/module/sheets/shared/data-preparers/item-list-preparer.mjs';

function entry(id, type, name, system = {}) {
  return { id, _id: id, type, name, system };
}

it('uses owned quality data and saved attachment values without leaking overrides to other weapons', () => {
  const shared = entry('q', 'weapon-quality', 'Rated', { value: 4, key: 'rating' });
  const upgrade = entry('u', 'weapon-upgrade', 'Scope');
  const first = entry('w1', 'weapon', 'One', {
    attachedQualities: ['gone', { id: 'q', value: 0 }], attachedUpgrades: ['removed', { id: 'u' }]
  });
  const second = entry('w2', 'weapon', 'Two', { attachedQualities: ['q'], attachedUpgrades: ['u'] });
  const context = { items: [shared, first, second, upgrade] };
  expect(ItemHandlers.weapon(first, context).attachedQualities).toEqual([
    { _id: 'q', name: 'Rated', system: { key: 'rating', value: 0 } }
  ]);
  expect(ItemHandlers.weapon(second, context).attachedQualities[0].system.value).toBe(4);
  expect(first.attachedUpgrades).toEqual([upgrade]);
  expect(second.attachedUpgrades).toEqual([upgrade]);
  expect(shared.system.value).toBe(4);
});

it('counts equipped weapons separately from loose and reserved magazines in the template', () => {
  const items = [
    entry('w', 'weapon', 'Bolter', {
      equipped: true, loadedAmmo: 'b', fireSelectorAmmoIds: ['a', 'b', 'missing', 'a'], attachedUpgrades: ['selector']
    }),
    entry('selector', 'weapon-upgrade', 'Selector', { key: 'fire-selector' }),
    ...['a', 'b', 'spare'].map(id => entry(id, 'ammunition', id, { capacity: { value: 0, max: 8 } }))
  ];
  const context = {};
  ItemListPreparer.prepare(context, { items: items.map(item => ({ ...item, toObject: () => ({ ...item, system: {} }) })) });
  expect(context.weapons[0].selectorMagazines.map(m => [m.id, m.active])).toEqual([['a', false], ['b', true]]);
  expect(context.weapons[0].loadedAmmoItem.name).toBe('b');
  expect(context.ammunition.map(a => a.id)).toEqual(['spare']);
  expect(context.summaries).toMatchObject({ weapons: '1 weapon, 1 equipped', ammunition: '1 type, 1 loaded' });
  expect(items[0]).not.toHaveProperty('selectorMagazines');
});

it('keeps duplicate rows addressable and sorts names numerically across sheet tabs', () => {
  const inventory = [];
  for (const type of ['implant', 'cybernetic', 'special-ability', 'talent', 'trait']) {
    for (const n of [10, 2]) inventory.push(entry(type + n, type, 'Entry ' + n));
  }
  inventory.push(entry('trait-third', 'trait', 'Entry 2'), entry('personal', 'demeanour', 'Bold'),
    entry('critical', 'critical-effect', 'Injury'), entry('ability', 'psychic-power', 'Probe'));
  const context = ItemHandlers.processItems(inventory);
  for (const key of ['implants', 'cybernetics', 'specialAbilities', 'talents', 'traits']) {
    expect(context[key].map(item => item.name)).toEqual(['Entry 2', 'Entry 10']);
  }
  expect(context.traits[0].ids).toEqual(['trait2', 'trait-third']);
  expect(context.demeanours[0].name).toBe('Bold');
  expect(context.criticalEffects[0].name).toBe('Injury');
  expect(context.psychicPowers[0].name).toBe('Probe');
});

it('combines stackable rows without consuming similarly named non-stackable gear', () => {
  const gear = [
    entry('a', 'gear', 'Kit', { stackable: true, quantity: 2, wt: '1.5' }),
    entry('b', 'gear', 'Kit', { stackable: true, wt: '1.5' }),
    entry('c', 'gear', 'Kit', { wt: '2' })
  ];
  const view = ItemHandlers.processItems(gear);
  expect(view.gear).toHaveLength(2);
  expect(view.gear).toContainEqual(expect.objectContaining({ ids: ['a', 'b'], quantity: 3 }));
  expect(view.summaries.gear).toBe('4 items, 6.5 kg');
  expect(gear[0].system.quantity).toBe(2);
});

it('resolves armor history documents and skips dangling references without consuming another history', () => {
  const attached = entry('old', 'armor-history', 'Battle');
  const unused = entry('extra', 'armor-history', 'Unattached');
  const armor = entry('a', 'armor', 'Plate', { attachedHistories: ['deleted', 'old'] });
  const view = ItemHandlers.processItems([armor, unused, attached]);
  expect(view.armor[0].attachedHistories).toEqual([attached]);
  expect(armor.system.attachedHistories).toEqual(['deleted', 'old']);
});

it('shows inventory references for abilities and augmetics in natural order', () => {
  const items = ['ability', 'cybernetic', 'implant'].flatMap(type =>
    [12, 1].map(n => entry(type + n, type === 'ability' ? 'special-ability' : type, type + n)));
  const view = ItemHandlers.processItems(items);
  expect(view.implants.map(i => i.id)).toEqual(['implant1', 'implant12']);
  expect(view.cybernetics.map(i => i.id)).toEqual(['cybernetic1', 'cybernetic12']);
  expect(view.specialAbilities.map(i => i.id)).toEqual(['ability1', 'ability12']);
});
