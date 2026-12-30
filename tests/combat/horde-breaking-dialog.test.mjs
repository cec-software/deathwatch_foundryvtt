import { jest } from '@jest/globals';
import { HordeBreakingHelper as Breaking } from '../../src/module/helpers/combat/horde-breaking.mjs';

const initialGame = game;
const initialRoll = Roll;
const dialog = foundry.applications.api.DialogV2;
let actor, roll;

beforeEach(() => {
  jest.clearAllMocks();
  global.game = { ...initialGame, user: { id: 'gm' } };
  actor = {
    type: 'horde', name: '<Raiders>', statuses: new Set(), items: [], setCondition: jest.fn(),
    system: { wounds: { max: 40, value: 20 }, characteristics: { wil: { value: 45 } },
      hordeBreaking: { combatId: 'fight', pendingLoss: 10 }, movement: { half: 3, full: 6, run: 18 } }
  };
  roll = { toMessage: jest.fn() };
  global.Roll = jest.fn(() => ({ evaluate: async () => roll }));
});

afterEach(() => {
  dialog.wait.mockReset().mockResolvedValue(null);
  global.game = initialGame;
  global.Roll = initialRoll;
});

// Deathwatch Core Rulebook pp. 203 and 360, Characteristic Tests and Breaking a Horde.
// The actor lost 10 of 40 Magnitude this turn. A remaining 20 is exactly half, 19 is below.
it.each([
  [20, '', 45, true], [20, '10', 55, true], [20, '-10', 36, false],
  [21, '0', 35, true], [21, '0', 36, false]
])('resolves loss %i, modifier "%s", roll %i against the adjusted Willpower', async (loss, value, total, held) => {
  actor.system.wounds.value = loss;
  roll.total = total;
  dialog.wait.mockImplementationOnce(({ content, buttons }) => {
    expect(content).toContain('&lt;Raiders&gt;');
    expect(content).toContain('25%');
    return buttons.find(b => b.action === 'roll').callback({}, {}, {
      element: { querySelector: () => ({ value }) }
    });
  });
  const result = await Breaking.promptBreakingTest(actor, Breaking.checkBreaking(actor));
  expect(result).toBe(held);
  expect(Roll).toHaveBeenCalledWith('1d100');
  expect(roll.toMessage).toHaveBeenCalledWith(expect.objectContaining({
    whisper: ['gm'], flavor: expect.stringContaining(held ? 'HOLDS' : 'BREAKS')
  }));
  if (held) {
    expect(actor.setCondition).not.toHaveBeenCalled();
    expect(ChatMessage.create).not.toHaveBeenCalled();
  } else {
    expect(actor.setCondition).toHaveBeenCalledWith('broken', true);
    const card = ChatMessage.create.mock.calls[0][0].content;
    expect(card).toContain('18 m');
    expect(card).toContain('&lt;Raiders&gt;');
    expect(card).not.toContain('<Raiders>');
  }
});

it('distinguishes dismissal from a failed test without setting a condition', async () => {
  dialog.wait.mockResolvedValueOnce(null);
  expect(await Breaking.promptBreakingTest(actor, Breaking.checkBreaking(actor))).toBeNull();
  expect(actor.setCondition).not.toHaveBeenCalled();
  expect(Roll).not.toHaveBeenCalled();
});

it.each(['dead', 'broken'])('avoids duplicate messages when the Horde is already %s', async status => {
  actor.statuses.add(status);
  await Breaking.applyBroken(actor);
  expect(actor.setCondition).not.toHaveBeenCalled();
  expect(ChatMessage.create).not.toHaveBeenCalled();
});

it('announces the remaining percentage when an automatic break has no movement data (Core p. 360)', async () => {
  delete actor.system.movement;
  actor.system.wounds.value = 32;
  const result = Breaking.checkBreaking(actor);
  expect(result.autoBreaks).toBe(true);
  await Breaking.applyBroken(actor, result.autoBreaks);
  const card = ChatMessage.create.mock.calls[0][0].content;
  expect(card).toContain('20% remaining');
  expect(card).toContain('highest movement rate');
  expect(actor.setCondition).toHaveBeenCalledWith('broken', true);
});
