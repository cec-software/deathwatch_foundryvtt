import { jest } from '@jest/globals';
import Talent from '../../src/module/data/item/talent.mjs';
import Weapon from '../../src/module/data/item/weapon.mjs';
import Character from '../../src/module/data/actor/character.mjs';
import { ModifierCollector } from '../../src/module/helpers/character/modifier-collector.mjs';
import { EFFECT_TYPES } from '../../src/module/helpers/constants/index.mjs';

// Document compatibility contracts. These fixtures exercise field migration and reference
// resolution; they do not assign tabletop effects or test the numerical value of a talent.
function migrateTwice(model, data) {
  const migrated = model.migrateData(structuredClone(data));
  const saved = structuredClone(migrated);
  expect(model.migrateData(migrated)).toEqual(saved);
  expect(migrated).toEqual(saved);
  return saved;
}

describe('Persisted item data', () => {
  it.each([[undefined, 12, '12'], ['S', 8, 'S'], ['', 0, '']])(
    'imports clip %j with legacy capacity %i and preserves named qualities', (clip, max, expected) => {
      const extra = { id: 'custom', name: 'Rated', value: 0 };
      const system = { clip, capacity: { max, value: 2 }, attachedQualities: ['old', extra], equipped: false };
      expect(migrateTwice(Weapon, system)).toEqual({
        ...system, clip: expected, attachedQualities: [{ id: 'old' }, extra]
      });
    }
  );

  it('keeps custom damage scopes, source fields and unrelated modifiers while repairing legacy references', () => {
    const damage = id => ({ _id: id, effectType: EFFECT_TYPES.WEAPON_DAMAGE, enabled: false });
    const custom = { ...damage('mightyshot000001'), valueAffected: 'custom' };
    const data = { description: 'Edited by GM', modifiers: [
      { _id: 'scourgehere00001' }, damage('crushingblow0001'), custom, damage('mightyshot000001'),
      { _id: 'scourgehere00002' }, damage('world')
    ] };
    expect(migrateTwice(Talent, data)).toEqual({ ...data, modifiers: [
      { ...damage('crushingblow0001'), valueAffected: 'melee' }, custom,
      { ...damage('mightyshot000001'), valueAffected: 'ranged' }, damage('world')
    ] });
  });

  it('fills only absent classification fields on the two legacy Hunter records', () => {
    const modifiers = [{ _id: 'hunteralien00001' }, { _id: 'hunteralien00002', targetClassification: 'custom' }, { _id: 'other' }];
    expect(migrateTwice(Talent, { compendiumId: 'tal00000000133', modifiers }).modifiers).toEqual([
      { ...modifiers[0], targetClassification: 'xenos' }, modifiers[1], modifiers[2]
    ]);
    expect(migrateTwice(Talent, { compendiumId: 'homebrew', modifiers }).modifiers).toEqual(modifiers);
  });

  it('creates one legacy Flesh Render entry when absent and keeps a customized equivalent intact', () => {
    const compendiumId = 'tal00000000088';
    const first = migrateTwice(Talent, { compendiumId });
    expect(first.modifiers).toEqual([expect.objectContaining({ _id: 'fleshrender00001' })]);
    const modifiers = [{ _id: 'local', effectType: EFFECT_TYPES.MELEE_TEARING_DICE, enabled: false, name: 'Edited' }];
    expect(migrateTwice(Talent, { compendiumId, modifiers }).modifiers).toEqual(modifiers);
  });
});

describe('Inventory-derived display values', () => {
  it.each([
    [1, 100, 100, 1], [2, { rankRequired: 3 }, -1, 3], [3, { rankRequired: 3 }, 0, 3],
    [2, { cost: 250 }, 250, 2], [3, undefined, 0, 2]
  ])('merges sparse rank data and legacy chapter format at rank %i with override %j', (rank, chapter, cost, required) => {
    const talent = new Talent();
    talent.cost = 100;
    talent.rankRequired = 1;
    const id = 'tal-owned';
    const items = new Map([
      ['s', { system: { rankCosts: {
        1: { talents: { [id]: { cost: 0 } } },
        2: { talents: { [id]: { rankRequired: 2 } } },
        5: { talents: { [id]: { cost: 999 } } }
      } } }],
      ['c', { system: { talentCosts: { [id]: chapter } } }]
    ]);
    talent.parent = { _id: id, actor: { items, system: { rank, specialtyId: 's', chapterId: 'c' } } };
    talent.prepareDerivedData();
    expect(talent.effectiveCost).toBe(cost);
    expect(talent.effectiveRankRequired).toBe(required);
    expect(talent.cost).toBe(100);
    expect(talent.rankRequired).toBe(1);
  });

  it('keeps a supplied content ID across embedding and tolerates deleted specialty and chapter records', () => {
    const talent = new Talent();
    talent.compendiumId = 'source';
    talent.parent = { _id: 'owned', actor: { items: new Map(), system: { specialtyId: 'gone', chapterId: 'gone' } } };
    talent.prepareDerivedData();
    expect(talent.compendiumId).toBe('source');
    expect(talent.effectiveCost).toBe(0);
    expect(talent.effectiveRankRequired).toBe(1);
  });

  it('clears the previously displayed curse if the chapter is replaced or its methods are absent', () => {
    const character = new Character();
    const getActiveCurseLevel = jest.fn(() => ({ title: 'Chapter effect' }));
    const chapter = { type: 'chapter', system: { hasCurse: () => true, getActiveCurseLevel } };
    expect(character._getActiveCurse([{ type: 'gear' }, chapter])).toEqual({ title: 'Chapter effect' });
    expect(getActiveCurseLevel).toHaveBeenCalledWith(0);
    expect(character._getActiveCurse([{ type: 'chapter', system: { curse: { enabled: true } } }])).toBeNull();
    chapter.system.hasCurse = () => false;
    expect(character._getActiveCurse([chapter])).toBeNull();
    expect(getActiveCurseLevel).toHaveBeenCalledTimes(1);
  });

  it.each(['map', 'array'])('retains source attribution and ignores disabled or missing documents with %s inventory', kind => {
    const active = { name: 'Active', modifier: 0 };
    const records = [
      { id: 'upgrade', name: 'Sight', type: 'weapon-upgrade', system: { modifiers: [active, { enabled: false }] } },
      { _id: 'history', name: 'Victory', type: 'armor-history', system: { modifiers: [active] } },
      { id: 'legacy', name: 'Legacy', system: {} }
    ];
    const items = kind === 'map' ? new Map(records.map(record => [record.id ?? record._id, record])) : records;
    const weapon = { name: 'Rifle', system: { attachedUpgrades: ['gone', { id: 'upgrade' }, 'legacy'] } };
    const armor = { name: 'Suit', system: { attachedHistories: ['history', 'legacy', 'missing'] } };
    expect(ModifierCollector.collectWeaponUpgradeModifiers(weapon, items)).toEqual([{ ...active, source: 'Sight (Rifle)' }]);
    expect(ModifierCollector.collectArmorHistoryModifiers(armor, items)).toEqual([
      { ...active, source: 'Victory (Suit)', sourceItemType: 'armor-history' }
    ]);
    expect(active).not.toHaveProperty('source');
  });

  it('imports only additive characteristic value changes from active Foundry effects', () => {
    const change = { key: 'system.characteristics.ag.value', value: '-4', mode: 2 };
    const effects = [
      { disabled: true, changes: [change] },
      { name: 'Slowed', changes: [change, { ...change, mode: 5 }, { ...change, key: 'system.characteristics.ag.bonus' }] }
    ];
    expect(ModifierCollector.collectActiveEffectModifiers({ effects })).toEqual([
      expect.objectContaining({ name: 'Slowed', valueAffected: 'ag', modifier: '-4', enabled: true, source: 'Status Effect' })
    ]);
    expect(ModifierCollector.collectActiveEffectModifiers({})).toEqual([]);
  });
});
