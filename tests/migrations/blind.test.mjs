import DeathwatchNPC from '../../src/module/data/actor/npc.mjs';
import DeathwatchTrait from '../../src/module/data/item/trait.mjs';

const legacyTraitModifiers = [
  { _id: 'blind-bs-penalty', effectType: 'characteristic', valueAffected: 'bs', modifier: -100 },
  { _id: 'blind-ws-penalty', effectType: 'characteristic', valueAffected: 'ws', modifier: -30 }
];
const legacyStatusModifier = { _statusId: 'blinded', effectType: 'characteristic', valueAffected: 'ws', modifier: -30 };
const otherModifier = { _id: 'training', effectType: 'characteristic', valueAffected: 'ws', modifier: 10 };

describe('Legacy Blind modifiers', () => {
  it('keys old copies of the trait and removes only its built-in penalties on repeated migration', () => {
    const source = { modifiers: [...legacyTraitModifiers, otherModifier] };

    DeathwatchTrait.migrateData(source);
    const result = DeathwatchTrait.migrateData(source);

    expect(result).toEqual({ key: 'blind', modifiers: [otherModifier] });
  });

  it('removes the persisted Blinded penalty without removing other actor modifiers', () => {
    const source = { modifiers: [legacyStatusModifier, otherModifier] };

    DeathwatchNPC.migrateData(source);
    const result = DeathwatchNPC.migrateData(source);

    expect(result.modifiers).toEqual([otherModifier]);
  });

  it('prepares unnormalized actor copies without applying obsolete penalties to base test values', () => {
    const npc = new DeathwatchNPC();
    npc.characteristics = { bs: { base: 50 }, ws: { base: 50 } };
    npc.wounds = { base: 10, value: 0, max: 10 };
    npc.fatigue = { value: 0 };
    npc.modifiers = [legacyStatusModifier, otherModifier];
    npc.parent = {
      statuses: new Set(['blinded']),
      items: [{ type: 'trait', name: 'Renamed trait', system: { modifiers: legacyTraitModifiers } }],
      system: npc
    };

    npc.prepareDerivedData();

    expect(npc.characteristics.bs.value).toBe(50);
    expect(npc.characteristics.ws.value).toBe(60);
  });
});
