import { jest } from '@jest/globals';
import { PsychicCombatHelper } from '../../src/module/helpers/combat/psychic-combat.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';

describe('opposed psychic damage', () => {
  const power = {
    id: 'power', uuid: 'Actor.psyker.Item.power', name: 'Mind Lance',
    system: {
      damageFormula: '1d10+12', damageType: 'Energy', opposed: 'Yes',
      attachedQualities: [{ id: 'toxic', value: '4' }, { id: 'felling', value: '2' }]
    }
  };
  let originalGame;
  let originalFromUuid;

  beforeEach(() => {
    originalGame = global.game;
    originalFromUuid = global.fromUuid;
    ChatMessage.create.mockClear();
  });

  afterEach(() => {
    global.game = originalGame;
    global.fromUuid = originalFromUuid;
    jest.restoreAllMocks();
  });

  test.each([
    [5, 55, 22, 'Fury failed'],
    [75, 55, 27, 'Fury +5'],
    [null, 1, null, 'POWER RESISTED']
  ])('uses the recorded target and adjusted WP when defender Fury roll is %s', async (defenderFury, originalDefence, damage, label) => {
    const actor = {
      id: 'psyker', uuid: 'Actor.psyker', name: 'Librarian', type: 'character',
      system: { characteristics: { wil: { value: 40 } }, psyRating: { value: 2 }, canRighteousFury: () => true },
      items: [{ type: 'talent', system: { compendiumId: 'tal00000000047' } }]
    };
    const target = {
      id: 'original', parent: { id: 'scene' }, actor: {
        id: 'xenos', name: 'Xenos', type: 'enemy', system: { classification: 'xenos', characteristics: { wil: { value: 40 } } }
      }
    };
    global.game = {
      ...originalGame,
      user: { ...originalGame.user, id: 'gm', targets: { first: jest.fn(() => target) } },
      scenes: new Map([['scene', { tokens: new Map([[target.id, target]]) }]])
    };
    global.fromUuid = async uuid => uuid === actor.uuid ? actor : power;
    const effects = jest.spyOn(PsychicCombatHelper, 'handlePhenomenaAndFatigue').mockResolvedValue();
    const focusRoll = { total: 31, render: async () => '<div>31</div>' };
    const evaluate = jest.spyOn(FoundryAdapter, 'evaluateRoll').mockResolvedValueOnce(focusRoll);
    if (damage !== null) {
      evaluate.mockResolvedValueOnce({ formula: '1d10+12', total: 22, dice: [{ faces: 10, results: [{ result: 10 }] }] })
        .mockResolvedValueOnce({ total: 22 }).mockResolvedValueOnce({ total: defenderFury });
      if (damage === 27) evaluate.mockResolvedValueOnce({ total: 5, dice: [{ faces: 10, results: [{ result: 5 }] }] });
    }
    const values = { '#powerLevel': 'unfettered', '#wpBonus': '10', '#miscModifier': '5' };
    jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockImplementation(async ({ buttons }) =>
      buttons[0].callback(null, null, { element: { querySelector: selector => ({ value: values[selector] }) } }));

    await PsychicCombatHelper.focusPowerDialog(actor, power);
    expect(evaluate.mock.calls.map(([formula]) => formula)).toEqual(['1d100']);
    expect(ChatMessage.create).toHaveBeenCalledTimes(1);
    const attack = ChatMessage.create.mock.calls[0][0];
    expect(attack.content).toContain('Opposed Willpower Test');
    const flags = attack.flags.deathwatch;
    const message = {
      id: 'focus', isOwner: true, author: { id: 'gm', isGM: true }, whisper: ['gm', 'other'],
      getFlag: (_scope, flag) => flags[flag],
      update: async () => { flags.psychicOppositionResolved = true; }
    };
    game.user.targets.first.mockReturnValue({ actor: { id: 'wrong' } });
    target.actor.system.characteristics.wil.value = 100;
    actor.system.characteristics.wil.value = 5;

    await PsychicCombatHelper.completeOpposition(message, {
      wp: 45, modifier: 15, manual: originalDefence, visibility: { whisper: ['gm', 'third'], blind: false }
    });
    expect(effects).toHaveBeenCalledTimes(1);
    expect(ChatMessage.create).toHaveBeenCalledTimes(2);
    const [resolution] = ChatMessage.create.mock.calls[1];
    expect(resolution.whisper).toEqual(['gm']);
    expect(resolution.content).toContain(label);
    expect(resolution.flags.deathwatch.psychicDamageTest).toMatchObject({
      focus: { targetNumber: 55, powerLevel: 'unfettered', effectivePR: 2 },
      defender: { targetNumber: 60, wp: 45, modifier: 15 }
    });
    if (damage === null) {
      expect(resolution.content).not.toContain('Apply Damage');
      expect(evaluate).toHaveBeenCalledTimes(1);
    } else {
      expect(resolution.content).toContain(`Confirmation 22 vs 55 · Defender ${defenderFury} vs 60`);
      expect(resolution.flags.deathwatch.damageCard).toMatchObject({
        tokenInfo: { sceneId: 'scene', tokenId: 'original' },
        hits: [{ damage, felling: 2, toxicTest: { damageFormula: '1d10', fixedPenalty: 40 } }]
      });
    }
  });
});
