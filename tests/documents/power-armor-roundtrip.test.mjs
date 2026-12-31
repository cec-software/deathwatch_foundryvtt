import { suitCopyData } from '../../src/module/helpers/character/armor-transfer.mjs';

test('remap owned histories while preserving mission results and original suit', async () => {
  const source = { type: 'armor-history', id: 'old', toObject: () => ({ type: 'armor-history', _id: 'old' }) };
  const actor = { items: new Map([['old', source]]) };
  const data = { type: 'armor', system: { equipped: true, attachedHistories: ['old'],
    armorState: { historyChoices: { old: { remainingBonus: 7, spirit: 'on' } } } } };
  const suit = { parent: actor, toObject: () => structuredClone(data) };
  const copied = await suitCopyData(suit, { items: new Map() }, async () => ({ id: 'new' }));
  expect(copied.system.attachedHistories).toEqual(['new']);
  expect(copied.system.armorState.historyChoices).toEqual({ new: { remainingBonus: 7, spirit: 'off' } });
  expect(copied.system.equipped).toBe(false);
  expect(data.system.attachedHistories).toEqual(['old']);
});
