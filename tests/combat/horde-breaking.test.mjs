import { jest } from '@jest/globals';
import { HordeBreakingHelper } from '../../src/module/helpers/combat/horde-breaking.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import { SocketHandler } from '../../src/module/init/socket.mjs';

describe('HordeBreakingHelper', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    FoundryAdapter.updateDocument = jest.fn();
    FoundryAdapter.createChatMessage = jest.fn();
    FoundryAdapter.getChatSpeaker = jest.fn(() => ({ alias: 'Test' }));
  });

  describe('checkBreaking', () => {
    function createHorde(magnitude, magnitudeThisTurn, hasDisciplined = false) {
      const maxMagnitude = 30;
      const currentMagnitude = magnitude;
      const magnitudeLost = magnitudeThisTurn;

      const actor = {
        type: 'horde',
        system: {
          hordeBreaking: { combatId: 'battle', pendingLoss: magnitudeLost },
          wounds: {
            max: maxMagnitude,
            value: maxMagnitude - currentMagnitude
          }
        },
        items: hasDisciplined ? [{ type: 'trait', name: 'Disciplined' }] : []
      };

      return actor;
    }

    it('returns shouldCheck false for non-horde actors', async () => {
      const actor = { type: 'character' };
      const result = await HordeBreakingHelper.checkBreaking(actor);
      expect(result.shouldCheck).toBe(false);
    });

    it('returns shouldCheck false when lost less than 25% this turn and above 25% magnitude', async () => {
      const actor = createHorde(20, 5); // 66% magnitude, lost 16.7% this turn
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(false);
      expect(result.percentLost).toBeCloseTo(16.67, 1);
      expect(result.currentPercent).toBeCloseTo(66.67, 1);
    });

    it('auto-breaks when magnitude below 25% without Disciplined trait', async () => {
      const actor = createHorde(6, 0); // 20% magnitude, no damage this turn
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(true);
      expect(result.autoBreaks).toBe(true);
      expect(result.needsTest).toBe(false);
      expect(result.currentPercent).toBe(20);
      expect(result.hasDisciplined).toBe(false);
    });

    it.each([0, 8])('tests Disciplined at -10 below 25%% remaining with %i Magnitude lost', async (loss) => {
      const actor = createHorde(6, loss);
      actor.items = [{ type: 'trait', name: 'Veteran Troops', system: { key: 'trt000000000012' } }];
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(true);
      expect(result.autoBreaks).toBe(false);
      expect(result.needsTest).toBe(true);
      expect(result.penalty).toBe(-10);
      expect(result.hasDisciplined).toBe(true);
    });

    it.each([6, 18])('exempts a renamed Fearless Horde with %i remaining Magnitude', async (magnitude) => {
      const actor = createHorde(magnitude, 8);
      actor.items = [{ type: 'talent', name: 'Resolve', system: { compendiumId: 'tal00000000002' } }];

      expect(await HordeBreakingHelper.checkBreaking(actor)).toMatchObject({ shouldCheck: false });
    });

    it.each([0, 6])('skips the breaking check at %i Magnitude for destroyed or broken Hordes', async (magnitude) => {
      const actor = createHorde(magnitude, 8);
      actor.statuses = new Set(magnitude ? ['broken'] : []);

      expect(await HordeBreakingHelper.checkBreaking(actor)).toMatchObject({ shouldCheck: false });
    });

    it('ignores a pending test from another combat', async () => {
      expect(await HordeBreakingHelper.checkBreaking(createHorde(18, 8), 'new-battle'))
        .toMatchObject({ shouldCheck: false });
    });

    it('requires WP test when lost 25%+ this turn at 60% magnitude', async () => {
      const actor = createHorde(18, 8); // 60% magnitude, lost 26.7% this turn
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(true);
      expect(result.autoBreaks).toBe(false);
      expect(result.needsTest).toBe(true);
      expect(result.penalty).toBe(0); // No penalty above 50%
      expect(result.percentLost).toBeCloseTo(26.67, 1);
      expect(result.currentPercent).toBe(60);
    });

    it('applies -10 penalty when below 50% magnitude', async () => {
      const actor = createHorde(12, 8); // 40% magnitude, lost 26.7% this turn
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(true);
      expect(result.needsTest).toBe(true);
      expect(result.penalty).toBe(-10);
      expect(result.currentPercent).toBe(40);
    });

    it('does not apply penalty below 50% with Disciplined trait', async () => {
      const actor = createHorde(12, 8, true); // 40% magnitude, lost 26.7%, has Disciplined
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(true);
      expect(result.needsTest).toBe(true);
      expect(result.penalty).toBe(0);
      expect(result.hasDisciplined).toBe(true);
    });

    it('does not auto-break at exactly 25% magnitude without Disciplined', async () => {
      const actor = createHorde(7.5, 0); // Exactly 25% magnitude
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(false); // 25% is NOT below 25%
    });

    it('applies no penalty at exactly 50% remaining', async () => {
      expect(await HordeBreakingHelper.checkBreaking(createHorde(15, 8)))
        .toMatchObject({ needsTest: true, penalty: 0 });
    });

    it('auto-breaks just below 25% magnitude', async () => {
      const actor = createHorde(7, 0); // 23.3% magnitude
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(true);
      expect(result.autoBreaks).toBe(true);
    });

    it('checks breaking at exactly 25% damage in one turn', async () => {
      const actor = createHorde(22, 7.5); // 73.3% magnitude, lost exactly 25%
      const result = await HordeBreakingHelper.checkBreaking(actor);

      expect(result.shouldCheck).toBe(true);
      expect(result.needsTest).toBe(true);
      expect(result.percentLost).toBe(25);
    });
  });

  describe('applyBroken', () => {
    it('applies broken condition only (not dead)', async () => {
      const setCondition = jest.fn();
      const actor = {
        name: 'Ork Mob',
        id: 'ork1',
        type: 'horde',
        system: {
          wounds: { max: 30, value: 25 }
        },
        setCondition
      };

      await HordeBreakingHelper.applyBroken(actor, false);

      expect(setCondition).toHaveBeenCalledWith('broken', true);
      expect(setCondition).toHaveBeenCalledTimes(1);
    });

    it('posts chat message for failed WP test', async () => {
      const actor = {
        name: 'Ork Mob',
        id: 'ork1',
        type: 'horde',
        system: {
          wounds: { max: 30, value: 12 }
        },
        setCondition: jest.fn()
      };

      await HordeBreakingHelper.applyBroken(actor, false);

      expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.stringContaining('HORDE BREAKS')
        })
      );
      expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.stringContaining('Failed Willpower test')
        })
      );
    });

    it('posts chat message for auto-break with magnitude percentage', async () => {
      const actor = {
        name: 'Ork Mob',
        id: 'ork1',
        type: 'horde',
        system: {
          wounds: { max: 30, value: 24 }
        },
        setCondition: jest.fn()
      };

      await HordeBreakingHelper.applyBroken(actor, true);

      expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.stringContaining('Magnitude below 25%')
        })
      );
      expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.stringContaining('20% remaining')
        })
      );
    });

    it('handles actor without setCondition method gracefully', async () => {
      const actor = {
        name: 'Ork Mob',
        id: 'ork1',
        type: 'horde',
        system: {
          wounds: { max: 30, value: 25 }
        }
        // No setCondition method
      };

      await expect(HordeBreakingHelper.applyBroken(actor, false)).resolves.not.toThrow();
      expect(FoundryAdapter.createChatMessage).toHaveBeenCalled();
    });

    it.each([
      [[], 'Flee up to 18'],
      [[{ type: 'trait', name: 'Covering Fire', system: { key: 'trt000000000014' } }], 'continue making ranged attacks']
    ])('keeps the retreat playable and posts instructions', async (items, instruction) => {
      const actor = {
        id: 'horde', name: 'Test Horde', items,
        system: { wounds: { max: 30, value: 24 }, movement: { half: 3, full: 6, charge: 9, run: 18 } },
        setCondition: jest.fn()
      };
      const update = jest.fn();
      const previousCombat = game.combat;
      game.combat = { combatants: [{ actorId: actor.id, update }] };
      try {
        await HordeBreakingHelper.applyBroken(actor, true);
        expect(update).not.toHaveBeenCalled();
        expect(FoundryAdapter.createChatMessage).toHaveBeenCalledWith(
          expect.objectContaining({ content: expect.stringContaining(instruction) })
        );
      } finally {
        game.combat = previousCombat;
      }
    });
  });

});

describe('Horde breaking combat hook', () => {
  let previousHooks;
  let previousUsers;
  let previousUser;
  let combatTurnChange;
  let prompt;
  let update;

  beforeEach(() => {
    jest.clearAllMocks();
    previousHooks = globalThis.Hooks;
    previousUsers = game.users;
    previousUser = game.user;
    globalThis.Hooks = { on: (name, callback) => {
      expect(name).toBe('combatTurnChange');
      combatTurnChange = callback;
    } };
    game.user = { ...game.user, id: 'gm' };
    game.users = { activeGM: game.user };
    prompt = jest.spyOn(HordeBreakingHelper, 'promptBreakingTest').mockResolvedValue(true);
    update = jest.spyOn(FoundryAdapter, 'updateDocument').mockResolvedValue();
    SocketHandler._registerRecoveryTurnHook();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    globalThis.Hooks = previousHooks;
    game.users = previousUsers;
    game.user = previousUser;
  });

  it('resolves a pending test on round rollover and consumes it once', async () => {
    const state = { combatId: 'battle', pendingLoss: 8, pendingTurn: '1:attacker' };
    const actor = { type: 'horde', items: [], system: { wounds: { max: 30, value: 8 }, hordeBreaking: state } };
    const combat = { id: 'battle', started: true, current: { combatantId: 'horde' }, combatants: new Map([['horde', { actor }]]) };
    update.mockImplementation(() => { state.pendingLoss = 0; state.pendingTurn = ''; });

    const prior = { round: 1, turn: 3, combatantId: 'other' };
    const current = { round: 2, turn: 0, combatantId: 'horde' };
    await combatTurnChange(combat, prior, current);
    await combatTurnChange(combat, prior, current);

    expect(prompt).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(actor, {
      'system.hordeBreaking.pendingLoss': 0,
      'system.hordeBreaking.pendingTurn': ''
    });
  });

  it('leaves the test pending on dismissal and skips prompts on a second GM client', async () => {
    const actor = {
      type: 'horde', items: [],
      system: { wounds: { max: 30, value: 8 }, hordeBreaking: { combatId: 'battle', pendingLoss: 8 } }
    };
    const combat = { id: 'battle', started: true, current: { combatantId: 'horde' }, combatants: new Map([['horde', { actor }]]) };
    prompt.mockResolvedValue(null);
    await combatTurnChange(combat, { round: 1, turn: 0, combatantId: 'other' }, { round: 1, turn: 1, combatantId: 'horde' });
    game.users.activeGM = { id: 'other-gm' };
    await combatTurnChange(combat, { round: 1, turn: 1, combatantId: 'horde' }, { round: 2, turn: 0, combatantId: 'horde' });

    expect(prompt).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });
});

it('routes player damage to the active GM and the unlinked Horde token actor', async () => {
  const socketOn = jest.spyOn(game.socket, 'on');
  const originalUsers = game.users;
  const originalFromUuid = globalThis.fromUuid;
  const tokenUuid = 'Scene.battle.Token.horde';
  const actor = { type: 'horde', system: { receiveBatchDamage: jest.fn() } };
  globalThis.fromUuid = jest.fn().mockResolvedValue({ actor });
  game.users = { activeGM: game.user };

  try {
    SocketHandler._registerSocketListener();
    const [, onMessage] = socketOn.mock.lastCall;
    const hits = [{ damage: 12, penetration: 2 }];
    await onMessage({ type: 'applyHordeBatchDamage', tokenUuid, combatId: 'battle', hits });
    game.users.activeGM = { id: 'other-gm' };
    await onMessage({ type: 'applyHordeBatchDamage', tokenUuid, hits });

    expect(globalThis.fromUuid).toHaveBeenCalledWith(tokenUuid);
    expect(actor.system.receiveBatchDamage).toHaveBeenCalledTimes(1);
    expect(actor.system.receiveBatchDamage).toHaveBeenCalledWith(hits, expect.objectContaining({ actor }), 'battle', undefined);
  } finally {
    socketOn.mockRestore();
    globalThis.fromUuid = originalFromUuid;
    game.users = originalUsers;
  }
});
