import { jest } from '@jest/globals';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { ChatMessageBuilder } from '../../src/module/helpers/ui/chat-message-builder.mjs';
import { ChatButtonHandlers } from '../../src/module/chat/button-handlers.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import { PsychicCombatHelper } from '../../src/module/helpers/combat/psychic-combat.mjs';
import { SocketHandler } from '../../src/module/init/socket.mjs';
import DeathwatchActorBase from '../../src/module/data/actor/base-actor.mjs';

describe('Force Weapon Channeling', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('channeling from a damage card', () => {
    const gm = { id: 'gm', isGM: true };
    const player = { id: 'player', isGM: false };
    let attacker, target, message, button, dialogue, rolls, phenomena, originalGame, originalHooks, onCreateMessage;

    beforeEach(() => {
      originalGame = { ...game };
      attacker = {
        id: 'psyker', name: 'Librarian', isOwner: true, items: [],
        testUserPermission: user => user.id === player.id,
        system: { characteristics: { wil: { value: 50 } }, psyRating: { value: 3 } }
      };
      target = {
        id: 'enemy', name: 'Enemy Token', isOwner: false,
        system: {
          characteristics: { wil: { value: 40 } }, wounds: { value: 9, max: 10 },
          receiveDamage: jest.fn().mockResolvedValue(undefined)
        }
      };
      const flags = {
        forceChannel: { attackerId: 'psyker', targetId: 'enemy', location: 'Left Leg', tokenInfo: { sceneId: 'scene', tokenId: 'token' } }
      };
      message = {
        id: 'hit', isOwner: true,
        getFlag: (_scope, key) => flags[key],
        update: jest.fn(async () => { flags.forceChannelUsed = true; })
      };
      button = {
        dataset: { attackerId: 'psyker', targetId: 'enemy', sceneId: 'scene', tokenId: 'token', psyRating: '3' },
        addEventListener: (_event, callback) => { button.click = () => callback({ currentTarget: button }); }
      };
      game.user = gm;
      game.users = Object.assign(new Map([[gm.id, gm], [player.id, player]]), { activeGM: gm });
      game.actors = new Map([[attacker.id, attacker], [target.id, { id: target.id, name: 'Base actor' }]]);
      game.scenes = new Map([['scene', { tokens: new Map([['token', { actor: target }]]) }]]);
      game.messages = new Map([[message.id, message]]);
      game.socket = { emit: jest.fn(), on: (_namespace, callback) => { game.socket.receive = callback; } };
      originalHooks = globalThis.Hooks;
      globalThis.Hooks = { on: (event, callback) => {
        if (event === 'createChatMessage') onCreateMessage = callback;
      } };
      dialogue = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockResolvedValue({ powerLevel: 'fettered' });
      rolls = jest.spyOn(FoundryAdapter, 'evaluateRoll');
      jest.spyOn(FoundryAdapter, 'sendRollToChat').mockResolvedValue(undefined);
      phenomena = jest.spyOn(PsychicCombatHelper, 'handlePhenomenaAndFatigue').mockResolvedValue(undefined);
    });

    afterEach(() => {
      Object.assign(game, originalGame);
      globalThis.Hooks = originalHooks;
      jest.restoreAllMocks();
    });

    function bindCard() {
      ChatButtonHandlers._registerForceChannelButton({ querySelectorAll: () => [button] }, message);
    }

    function requestMessage(data) {
      return { whisper: data.whisper, getFlag: (scope, key) => data.flags[scope][key] };
    }

    it('rolls one die for one net degree and applies the damage once to the original hit location', async () => {
      rolls.mockResolvedValueOnce({ total: 40 }).mockResolvedValueOnce({ total: 80 }).mockResolvedValueOnce({ total: 7 });
      bindCard();
      await Promise.all([button.click(), button.click()]);
      bindCard();
      await button.click();

      expect(rolls.mock.calls).toEqual([['1d100'], ['1d100'], ['1d10']]);
      expect(target.system.receiveDamage).toHaveBeenCalledTimes(1);
      expect(target.system.receiveDamage).toHaveBeenCalledWith(expect.objectContaining({
        damage: 7, damageType: 'Energy', location: 'Left Leg', ignoresArmourAndToughness: true
      }));
    });

    it('deals no damage on tied degrees from two successful tests', async () => {
      rolls.mockResolvedValueOnce({ total: 30 }).mockResolvedValueOnce({ total: 20 });
      bindCard();
      await button.click();

      expect(rolls).toHaveBeenCalledTimes(2);
      expect(target.system.receiveDamage).not.toHaveBeenCalled();
    });

    it.each([
      ['fettered', '1d10'],
      ['unfettered', '1d10'],
      ['push', '3d10']
    ])('uses the optional effective Psy Rating bonus at %s', async (powerLevel, formula) => {
      dialogue.mockResolvedValue({ powerLevel, usePsyRatingBonus: true });
      rolls.mockResolvedValueOnce({ total: 50 }).mockResolvedValueOnce({ total: 80 }).mockResolvedValueOnce({ total: 7 });
      bindCard();
      await button.click();

      expect(rolls.mock.calls).toEqual([['1d100'], ['1d100'], [formula]]);
    });

    it('adds the caster’s Unnatural Willpower to effective Psy Rating and successful opposed degrees', async () => {
      attacker.system.characteristics.wil.unnaturalMultiplier = 2;
      dialogue.mockResolvedValue({ powerLevel: 'unfettered', usePsyRatingBonus: true });
      rolls.mockResolvedValueOnce({ total: 54 }).mockResolvedValueOnce({ total: 80 }).mockResolvedValueOnce({ total: 7 });
      bindCard();
      await button.click();

      expect(rolls.mock.calls).toEqual([['1d100'], ['1d100'], ['4d10']]);
    });

    it.each([[85, true], [91, false]])('counts degrees against the full target and handles a natural %i', async (roll, damages) => {
      attacker.system.characteristics.wil.value = 85;
      dialogue.mockResolvedValue({ powerLevel: 'push', usePsyRatingBonus: true });
      rolls.mockResolvedValueOnce({ total: roll }).mockResolvedValueOnce({ total: 80 }).mockResolvedValueOnce({ total: 7 });
      bindCard();
      await button.click();

      expect(rolls.mock.calls).toEqual(damages ? [['1d100'], ['1d100'], ['3d10']] : [['1d100'], ['1d100']]);
    });

    it('adds a successful defender’s Unnatural Willpower before determining net degrees', async () => {
      target.system.characteristics.wil.unnaturalMultiplier = 2;
      rolls.mockResolvedValueOnce({ total: 20 }).mockResolvedValueOnce({ total: 30 });
      bindCard();
      await button.click();

      expect(rolls).toHaveBeenCalledTimes(2);
      expect(target.system.receiveDamage).not.toHaveBeenCalled();
    });

    it('does not grant opposed degrees from Unnatural Willpower to a failed defender', async () => {
      target.system.characteristics.wil.unnaturalMultiplier = 2;
      rolls.mockResolvedValueOnce({ total: 40 }).mockResolvedValueOnce({ total: 41 }).mockResolvedValueOnce({ total: 7 });
      bindCard();
      await button.click();

      expect(rolls).toHaveBeenLastCalledWith('1d10');
    });

    it('applies the derived Fatigue penalty to both Willpower tests', async () => {
      attacker.system.fatigue = { penalty: -10 };
      target.system.fatigue = { penalty: -10 };
      rolls.mockResolvedValueOnce({ total: 30 }).mockResolvedValueOnce({ total: 35 }).mockResolvedValueOnce({ total: 7 });
      bindCard();
      await button.click();

      expect(FoundryAdapter.sendRollToChat).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
        flavor: expect.stringContaining('Librarian: 30 vs 40 (1 DoS)<br>Enemy Token: 35 vs 30 (failed)')
      }));
      expect(rolls).toHaveBeenLastCalledWith('1d10');
    });

    it('routes a player Push to the active GM and checks Phenomena even when resisted', async () => {
      game.user = player;
      message.isOwner = false;
      dialogue.mockResolvedValue({ powerLevel: 'push' });
      rolls.mockResolvedValueOnce({ total: 44 }).mockResolvedValueOnce({ total: 10 });
      const post = jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
      bindCard();
      await button.click();

      expect(rolls).not.toHaveBeenCalled();
      expect(game.socket.emit).not.toHaveBeenCalled();
      const request = requestMessage(post.mock.calls[0][0]);
      game.user = { id: 'other-gm', isGM: true };
      SocketHandler._registerForceChannelHook();
      await onCreateMessage(request, {}, player.id);
      expect(rolls).not.toHaveBeenCalled();

      game.user = gm;
      message.isOwner = true;
      await onCreateMessage(request, {}, player.id);
      expect(phenomena).toHaveBeenCalledWith({ phenomena: true, fatigue: true }, false, '', attacker);
      expect(target.system.receiveDamage).not.toHaveBeenCalled();
    });

    it('ignores a channel request from a player who does not own the attacker', async () => {
      const otherPlayer = { id: 'other-player', isGM: false };
      game.users.set(otherPlayer.id, otherPlayer);
      SocketHandler._registerForceChannelHook();
      const request = requestMessage({ whisper: [gm.id], flags: { deathwatch: {
        forceChannelRequest: { messageId: message.id, powerLevel: 'fettered' }
      } } });

      await onCreateMessage(request, {}, otherPlayer.id);

      expect(message.update).not.toHaveBeenCalled();
      expect(rolls).not.toHaveBeenCalled();
    });

    it('uses Energy at the hit location when a player channels against an armoured GM-owned token', async () => {
      const actorData = new DeathwatchActorBase();
      actorData.parent = target;
      actorData.characteristics = { wil: { value: 40 }, tg: { baseMod: 4, unnaturalMultiplier: 2 } };
      actorData.naturalArmorValue = 8;
      actorData.wounds = { value: 9, max: 10 };
      target.items = [];
      target.system = actorData;
      target.update = jest.fn(async data => {
        actorData.wounds.value = data['system.wounds.value'];
      });
      const post = jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue(undefined);
      rolls.mockResolvedValueOnce({ total: 30 }).mockResolvedValueOnce({ total: 29 }).mockResolvedValueOnce({ total: 7 });
      game.user = player;
      message.isOwner = false;
      bindCard();
      await button.click();

      expect(actorData.wounds.value).toBe(9);
      const request = requestMessage(post.mock.calls[0][0]);
      game.user = gm;
      message.isOwner = true;
      SocketHandler._registerForceChannelHook();
      await onCreateMessage(request, {}, player.id);

      expect(actorData.wounds.value).toBe(16);
      expect(post.mock.calls[1][0].content).toMatch(
        /data-scene-id="scene" data-token-id="token" data-location="Left Leg" data-damage-type="Energy" data-critical-damage="6"/
      );
    });
  });

  describe('CombatDialogHelper.buildDamageMessage', () => {
    const baseArgs = ['Target', 5, 'Body', 10, 8, 2, 6, 4, false, 0, 'target123', 'Energy'];

    it('should include force channel button when forceWeaponData provided and wounds taken', () => {
      const forceData = { attackerId: 'attacker123', psyRating: 3 };
      const message = CombatDialogHelper.buildDamageMessage(...baseArgs, false, false, '', null, forceData);

      expect(message).toContain('force-channel-btn');
      expect(message).toContain('data-attacker-id="attacker123"');
      expect(message).toContain('data-target-id="target123"');
      expect(message).toContain('data-psy-rating="3"');
      expect(message).toContain('Force: Channel Psychic Energy');
    });

    it('should not include force button when no wounds taken', () => {
      const forceData = { attackerId: 'attacker123', psyRating: 3 };
      const message = CombatDialogHelper.buildDamageMessage(
        'Target', 0, 'Body', 10, 8, 2, 6, 4, false, 0, 'target123', 'Energy',
        false, false, '', null, forceData
      );

      expect(message).not.toContain('force-channel-btn');
    });

    it('should not include force button when forceWeaponData is null', () => {
      const message = CombatDialogHelper.buildDamageMessage(...baseArgs, false, false, '', null, null);

      expect(message).not.toContain('force-channel-btn');
    });

    it('includes the Force and Shocking buttons alongside the Toxic prompt', () => {
      const forceData = { attackerId: 'attacker123', psyRating: 5 };
      const message = CombatDialogHelper.buildDamageMessage(
        'Target', 5, 'Body', 10, 8, 2, 6, 4, false, 0, 'target123', 'Energy',
        true, true, '', null, forceData
      );

      expect(message).toContain('shocking-test-btn');
      expect(message).toContain('Roll a Toughness test at −25');
      expect(message).toContain('force-channel-btn');
    });
  });

  describe('ChatMessageBuilder.createDamageApplyButton', () => {
    it('should include force data attributes when forceWeaponData provided', () => {
      const forceData = { attackerId: 'attacker123', psyRating: 4 };
      const button = ChatMessageBuilder.createDamageApplyButton({
        damage: 10, penetration: 2, location: 'Body', targetId: 'target123',
        damageType: 'Energy', forceWeaponData: forceData
      });

      expect(button).toContain('data-is-force="true"');
      expect(button).toContain('data-force-attacker-id="attacker123"');
      expect(button).toContain('data-force-psy-rating="4"');
    });

    it('should not include force data attributes when forceWeaponData is null', () => {
      const button = ChatMessageBuilder.createDamageApplyButton({
        damage: 10, penetration: 2, location: 'Body', targetId: 'target123',
        damageType: 'Energy'
      });

      expect(button).not.toContain('data-is-force');
      expect(button).not.toContain('data-force-attacker-id');
      expect(button).not.toContain('data-force-psy-rating');
    });
  });
});
