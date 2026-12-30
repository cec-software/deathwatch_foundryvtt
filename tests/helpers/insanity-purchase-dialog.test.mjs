import { jest } from '@jest/globals';
import { InsanityHelper } from '../../src/module/helpers/insanity/insanity-helper.mjs';

// Deathwatch Core Rulebook pp. 278 (Table 9-8) and 282 (Removing Insanity Points).
// A GM-authorized reduction costs 100 XP each and must preserve the current degree of madness.
const originalDollar = global.$;
const wait = foundry.applications.api.DialogV2.wait;
let actor, points, fields;

beforeEach(() => {
  jest.clearAllMocks();
  wait.mockReset().mockResolvedValue(null);
  actor = { name: '<Marine>', system: { insanity: 34, xp: { available: 250 } }, update: jest.fn() };
  points = { on: jest.fn(), val: jest.fn() };
  fields = {
    '[name="points"]': points, '.cost-display': { val: jest.fn() },
    '.insanity-display': { val: jest.fn() }, '.xp-display': { val: jest.fn() }
  };
  global.$ = el => el;
});

afterEach(() => {
  jest.restoreAllMocks();
  wait.mockReset().mockResolvedValue(null);
  if (originalDollar === undefined) delete global.$;
  else global.$ = originalDollar;
});

it.each([[10, 99, 'XP'], [0, 100, 'track'], [31, 100, 'track'], [61, 300, 'track'], [91, 500, 'track']])(
  'rejects a purchase from %i IP with %i XP before opening the form', async (ip, xp, reason) => {
    actor.system.insanity = ip;
    actor.system.xp.available = xp;
    await InsanityHelper.purchaseInsanityReduction(actor);
    expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining(reason));
    expect(wait).not.toHaveBeenCalled();
    expect(actor.update).not.toHaveBeenCalled();
  }
);

it.each([[34, 250, '99', 2], [32, 500, '2', 1], [63, 500, '5', 2], [93, 500, '8', 2], [2, 100, '1', 1]])(
  'agrees on preview, persisted history and XP for %i IP with %i XP and input %s', async (ip, xp, input, quantity) => {
    const prior = { points: 3, source: 'Earlier' };
    actor.system.insanity = ip;
    actor.system.xp.available = xp;
    actor.system.insanityHistory = [prior];
    await InsanityHelper.purchaseInsanityReduction(actor);
    const config = wait.mock.calls[0][0];
    const dialog = { element: { find: selector => fields[selector] } };
    config.render({}, dialog);
    points.on.mock.calls[0][1]({ target: { value: input } });
    expect(fields['.cost-display'].val).toHaveBeenCalledWith(quantity * 100);
    expect(fields['.insanity-display'].val).toHaveBeenCalledWith(ip - quantity);
    expect(fields['.xp-display'].val).toHaveBeenCalledWith(xp - 100 * quantity);
    expect(actor.update).not.toHaveBeenCalled();
    points.val.mockReturnValue(input);
    await config.buttons.find(b => b.action === 'purchase').callback({}, {}, dialog);
    expect(actor.update).toHaveBeenCalledWith({
      'system.insanity': ip - quantity,
      'system.insanityHistory': [prior, expect.objectContaining({ points: -quantity, xpSpent: quantity * 100 })]
    });
    expect(actor.system.insanityHistory).toEqual([prior]);
    expect(ChatMessage.create).toHaveBeenCalledWith(expect.objectContaining({
      content: expect.stringContaining('&lt;Marine&gt;')
    }), undefined);
    expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining(quantity * 100 + ' XP'));
  }
);

it('does not report a successful purchase after a rejected embedded document update', async () => {
  await InsanityHelper.purchaseInsanityReduction(actor);
  actor.update.mockRejectedValueOnce(new Error('Read only'));
  const config = wait.mock.calls[0][0];
  points.val.mockReturnValue('1');
  await expect(config.buttons.find(b => b.action === 'purchase').callback({}, {}, {
    element: { find: selector => fields[selector] }
  })).rejects.toThrow('Read only');
  expect(ChatMessage.create).not.toHaveBeenCalled();
  expect(ui.notifications.info).not.toHaveBeenCalled();
});

it.each(['insanity', 'corruption'])('keeps the document intact when the GM defers %s removal', async reason => {
  actor.system.corruption = 100;
  actor.system.insanity = 100;
  await InsanityHelper.handleCharacterRemoval(actor, reason);
  const config = wait.mock.calls[0][0];
  expect(config.content).toContain('&lt;Marine&gt;');
  expect(config.content).toContain(reason === 'insanity' ? 'Insanity Points' : 'Corruption Points');
  await config.buttons.find(b => b.action === 'delay').callback({}, {}, { element: {} });
  expect(actor.update).not.toHaveBeenCalled();
  expect(ui.notifications.info).toHaveBeenCalledWith(expect.stringContaining('session'));
});
