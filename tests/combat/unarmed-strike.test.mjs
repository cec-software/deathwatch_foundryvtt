import { jest } from '@jest/globals';
import { ChatButtonHandlers } from '../../src/module/chat/button-handlers.mjs';
import { DamageCardActions } from '../../src/module/chat/damage-card-actions.mjs';
import DeathwatchNPC from '../../src/module/data/actor/npc.mjs';
import { CombatRouter } from '../../src/module/helpers/combat/combat-router.mjs';
import { createUnarmedStrike } from '../../src/module/helpers/combat/unarmed-strike.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';

describe('Unarmed Strike', () => {
  it.each([
    [[], 'untrained', '1d5 - 3', true],
    [['tal00000000265'], 'warrior', '1d10 - 3', true],
    [['tal00000000264'], 'master', '1d10', false],
    [['tal00000000265', 'tal00000000264'], 'master', '1d10', false]
  ])('derives the correct profile from catalog talents %j', (talents, tier, dmg, isPrimitive) => {
    const actor = {
      items: talents.map(compendiumId => ({ name: 'Renamed Talent', type: 'talent', system: { compendiumId } }))
    };
    expect(createUnarmedStrike(actor)).toMatchObject({
      unarmedTier: tier,
      system: { dmg, dmgType: 'Impact', penetration: 0, isPrimitive }
    });
  });

  it('restores a strike from chat, resolves d5 Fury, and applies Fatigue once through the GM', async () => {
    const actor = {
      uuid: 'Actor.attacker', isOwner: true, type: 'character', items: [],
      system: { characteristics: { ws: { value: 50 }, str: { mod: 4 } }, canRighteousFury: () => true }
    };
    const model = new DeathwatchNPC();
    const defender = {
      id: 'defender', name: 'Defender', type: 'npc',
      items: [{ type: 'weapon', system: { equipped: true } }],
      system: model,
      testUserPermission: user => user.isGM
    };
    model.parent = defender;
    model.wounds = { value: 0, max: 10 };
    model.fatigue = { value: 0 };
    jest.spyOn(model, 'getDefenses').mockReturnValue({
      armorValue: 2, naturalArmorValue: 0, toughnessBonus: 5,
      locationToughnessBonus: 0, unnaturalToughnessMultiplier: 1
    });
    const token = { id: 'target', parent: { id: 'scene' }, actor: defender };
    const author = { id: 'player', isGM: false };
    const gm = { id: 'gm', isGM: true };
    const originalGame = game;
    const originalFromUuid = globalThis.fromUuid;
    globalThis.fromUuid = jest.fn(async uuid => uuid === actor.uuid ? actor : null);
    globalThis.game = {
      ...game,
      user: { ...author, targets: { first: () => token } },
      users: { activeGM: gm },
      messages: new Map(),
      scenes: new Map([['scene', { tokens: new Map([[token.id, token]]) }]])
    };
    const post = jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
    const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll')
      .mockResolvedValueOnce({ total: 30 }).mockResolvedValueOnce({ total: 3 });
    const formulas = [];
    jest.spyOn(globalThis, 'Roll').mockImplementation(formula => ({
      formula, render: async () => '',
      async evaluate() {
        formulas.push(formula);
        if (formula === '1d100') this.total = 27;
        else {
          this.total = 6;
          this.dice = [{ faces: 5, results: [{ result: 5 }] }];
        }
        return this;
      }
    }));
    const inputs = {
      '#targetArmed': { checked: true },
      '#numHits': { value: '1' },
      '#miscDamageModifier': { value: '' }
    };
    const dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(({ buttons }) =>
      buttons[0].callback(null, null, { element: { querySelector: selector => inputs[selector] ?? {} } })
    );

    try {
      await CombatRouter.executeUnarmedStrike(actor);
      expect(dialog.mock.calls[0][0].content).toContain('id="targetArmed" checked');
      const [attack] = post.mock.calls[0];
      expect(attack.content).toContain('dw-roll-attack-damage');
      expect(attack.flags.deathwatch.attackResult).toMatchObject({
        unarmedTier: 'untrained', targetNumber: 30, targetToken: { sceneId: 'scene', tokenId: 'target' }
      });
      expect(attack.flags.deathwatch.attackResult).not.toHaveProperty('weaponUuid');

      // The card must still roll the original profile after the actor acquires a talent.
      actor.items.push({ type: 'talent', system: { compendiumId: 'tal00000000264' } });
      await ChatButtonHandlers._rollAttackDamage({ getFlag: (_scope, key) => attack.flags.deathwatch[key] });

      expect(formulas).toEqual(['1d100', '1d5 - 3 + 4']);
      expect(evaluate.mock.calls).toEqual([['1d100'], ['1d10']]);
      const [damage] = post.mock.calls[1];
      expect(damage.flags.deathwatch.damageCard).toMatchObject({
        targetId: defender.id,
        hits: [{ damage: 9, damageType: 'Impact', isPrimitive: true, isUnarmed: true }]
      });

      const state = {};
      const message = {
        ...damage, id: 'strike', author,
        getFlag: (_scope, key) => key === 'damageCardState' ? state : damage.flags.deathwatch[key]
      };
      const update = jest.spyOn(FoundryAdapter, 'updateDocument').mockImplementation(async (document, changes) => {
        if (document === message) state[0] = changes['flags.deathwatch.damageCardState.0'];
        if (document === defender) model.fatigue.value = changes['system.fatigue.value'];
      });
      game.messages.set(message.id, message);
      await DamageCardActions.request(message, 0);
      const [request] = post.mock.calls[2];
      expect(request).toMatchObject({
        whisper: [gm.id],
        flags: { deathwatch: { damageCardRequest: { messageId: message.id, index: 0 } } }
      });
      expect(model.fatigue.value).toBe(0);

      game.user = gm;
      await DamageCardActions.apply(request.flags.deathwatch.damageCardRequest, author);
      await DamageCardActions.apply(request.flags.deathwatch.damageCardRequest, author);
      expect(model.fatigue.value).toBe(1);
      expect(update.mock.calls.filter(([document]) => document === defender)).toEqual([
        [defender, { 'system.fatigue.value': 1 }]
      ]);
    } finally {
      globalThis.game = originalGame;
      globalThis.fromUuid = originalFromUuid;
      jest.restoreAllMocks();
    }
  });
});
