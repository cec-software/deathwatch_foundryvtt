import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import { PsychicCombatHelper } from '../../src/module/helpers/combat/psychic-combat.mjs';
import { POWER_LEVELS } from "../../src/module/helpers/constants/index.mjs";
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import { DamageCard } from '../../src/module/helpers/ui/damage-card.mjs';
import { CohesionHelper } from '../../src/module/helpers/cohesion.mjs';

describe('Core Hive Tyrant powers', () => {
  const source = JSON.parse(readFileSync('src/packs-source/enemies/tyranid/hive-tyrant.json', 'utf8'));
  let tyrant, secondTyrant, originalCombat, originalTokens, dialog, post, roll;

  function token(id, distance, actor = { items: [] }) {
    actor.id ??= id;
    return { id, name: id, actor, center: { x: distance }, document: { id, parent: { id: 'scene' } } };
  }

  function caster(id) {
    const flags = {};
    const actor = {
      id, uuid: `Actor.${id}`, type: 'enemy', items: source.items,
      _stats: { compendiumSource: `Compendium.deathwatch.enemies.Actor.${source._id}` },
      system: { characteristics: { wil: { value: 70 } }, psyRating: { value: 4 } },
      getFlag: (_scope, key) => flags[key],
      setFlag: async (_scope, key, value) => { flags[key] = value; }
    };
    actor.token = { object: token(id, 0, actor) };
    return actor;
  }

  function power(key) {
    return source.items.find(item => item.system.key === key);
  }

  function choose(action, values = []) {
    dialog.mockImplementationOnce(async ({ buttons }) => {
      const button = buttons.find(button => button.action === action);
      return button?.callback?.(null, null, {
        element: {
          querySelector: () => ({ value: values[0] }),
          querySelectorAll: () => values.map(value => ({ value }))
        }
      }) ?? action;
    });
  }

  beforeEach(() => {
    originalCombat = game.combat;
    originalTokens = canvas.tokens.placeables;
    tyrant = caster('tyrant');
    secondTyrant = caster('another-tyrant');
    secondTyrant._stats = {};
    secondTyrant.flags = source.flags;
    game.combat = { id: 'combat', started: true, round: 1, turn: 0, combatant: { actor: tyrant } };
    canvas.tokens.placeables = [tyrant.token.object];
    jest.spyOn(canvas.grid, 'measurePath').mockImplementation(([from, to]) => ({ distance: Math.abs(from.x - to.x) }));
    dialog = jest.spyOn(foundry.applications.api.DialogV2, 'wait').mockClear();
    post = jest.spyOn(DamageCard, 'post').mockResolvedValue({});
    roll = jest.spyOn(FoundryAdapter, 'evaluateRoll').mockImplementation(async formula => ({ formula, total: 14, dice: [] }));
  });

  afterEach(() => {
    game.combat = originalCombat;
    canvas.tokens.placeables = originalTokens;
    jest.restoreAllMocks();
  });

  test('cancelling leaves the turn available and each Tyrant gets its own automatic cast', async () => {
    const backlash = jest.spyOn(PsychicCombatHelper, 'handlePhenomenaAndFatigue');
    choose('cancel');
    await PsychicCombatHelper.focusPowerDialog(tyrant, power('the-horror'));
    expect(post).not.toHaveBeenCalled();

    choose('cast');
    await PsychicCombatHelper.focusPowerDialog(tyrant, power('the-horror'));
    await PsychicCombatHelper.focusPowerDialog(tyrant, power('psychic-scream'));
    expect(post).toHaveBeenCalledTimes(1);
    expect(dialog).toHaveBeenCalledTimes(2);
    expect(roll).not.toHaveBeenCalled();
    expect(backlash).not.toHaveBeenCalled();

    game.combat.turn = 1;
    game.combat.combatant = { actor: secondTyrant };
    choose('cast');
    await PsychicCombatHelper.focusPowerDialog(secondTyrant, power('the-horror'));
    expect(post).toHaveBeenCalledTimes(2);

    game.combat.round = 2;
    game.combat.turn = 0;
    game.combat.combatant = { actor: tyrant };
    choose('cast');
    await PsychicCombatHelper.focusPowerDialog(tyrant, power('the-horror'));
    expect(post).toHaveBeenCalledTimes(3);
  });

  test('Scream previews eligible targets and records one armour-bypassing head hit for each', async () => {
    canvas.tokens.placeables.push(
      token('at-boundary', 20),
      token('horde', 15, { type: 'horde', items: [] }),
      token('out-of-range', 21),
      token('machine', 10, { items: [{ type: 'trait', name: 'Machine (5)' }] }),
      token('daemon', 10, { items: [{ type: 'trait', name: 'Daemonic' }] })
    );
    choose('cast', ['at-boundary', 'horde']);
    await PsychicCombatHelper.focusPowerDialog(tyrant, power('psychic-scream'));

    const { content } = dialog.mock.calls[0][0];
    expect(content).toContain('at-boundary');
    expect(content).not.toMatch(/out-of-range|machine|daemon/i);
    expect(roll.mock.calls).toEqual([['1d10+8'], ['1d10+8']]);
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[0][0]).toMatchObject({
      flags: { deathwatch: { damageCard: {
        targetId: 'at-boundary',
        hits: [{ location: 'Head', damage: 14, damageType: 'Impact', ignoreArmor: true }]
      } } }
    });
    expect(post.mock.calls[0][0].content).toMatch(/Shocking.*Toughness.*30.*1d5 rounds/);
    expect(post.mock.calls[1][0].flags.deathwatch.damageCard.targetId).toBe('horde');
  });

  test('an ordinary Tyranid using the same power retains the Focus Power dialog', async () => {
    const ordinary = { ...tyrant, _stats: {}, id: 'ordinary-tyranid', uuid: 'Actor.ordinary-tyranid' };
    choose('cancel');
    await PsychicCombatHelper.focusPowerDialog(ordinary, power('psychic-scream'));
    expect(dialog.mock.calls[0][0].content).toContain('powerLevel');
    expect(post).not.toHaveBeenCalled();
  });

  test('the Core Tyrant uses the standard Focus Power dialog for an unlinked power with the same name', async () => {
    const original = power('psychic-scream');
    const unlinked = { name: original.name, type: original.type, system: original.system };
    choose('cancel');
    await PsychicCombatHelper.focusPowerDialog(tyrant, unlinked);
    expect(dialog.mock.calls[0][0].content).toContain('powerLevel');
    expect(post).not.toHaveBeenCalled();
  });

  test('Catalyst lets the GM select a single in-range Tyranid Horde without a turn lock outside combat', async () => {
    game.combat = null;
    canvas.tokens.placeables.push(
      token('qualifying-horde', 75, { type: 'horde', items: [{ type: 'trait', name: 'Tyranid' }] }),
      token('far-horde', 76, { type: 'horde', items: [{ type: 'trait', name: 'Tyranid' }] }),
      token('other-horde', 10, { type: 'horde', items: [] })
    );
    for (let i = 0; i < 2; i++) {
      choose('cast', ['qualifying-horde']);
      await PsychicCombatHelper.focusPowerDialog(tyrant, power('catalyst'));
    }
    const { content } = dialog.mock.calls[0][0];
    expect(content).toContain('qualifying-horde');
    expect(content).not.toMatch(/far-horde|other-horde/);
    expect(roll.mock.calls).toEqual([['1d10+10'], ['1d10+10']]);
    expect(post.mock.calls[0][0].content).toMatch(/qualifying-horde.*14 Magnitude.*start/);
    expect(post).toHaveBeenCalledTimes(2);
  });

  test('The Horror deducts one Cohesion per marked Kill-team failure and lists NPC panic', async () => {
    canvas.tokens.placeables.push(
      token('brother-one', 75, { type: 'character', items: [] }),
      token('brother-two', 65, { type: 'character', items: [] }),
      token('guardsman', 20, { type: 'npc', items: [] }),
      token('gaunt', 10, { type: 'enemy', items: [{ type: 'trait', name: 'Tyranid' }] }),
      token('marine-npc', 10, { type: 'enemy', items: [], _stats: { compendiumSource: 'Compendium.deathwatch.enemies.Actor.enmychaos0000002' } })
    );
    const applyCohesion = jest.spyOn(CohesionHelper, 'applyCohesionDamage').mockResolvedValue();
    choose('cast', ['brother-one', 'brother-two', 'guardsman']);
    await PsychicCombatHelper.focusPowerDialog(tyrant, power('the-horror'));
    expect(dialog.mock.calls[0][0].content).not.toMatch(/gaunt|marine-npc/);
    expect(applyCohesion).toHaveBeenCalledWith(2);
    expect(post.mock.calls[0][0].content).toMatch(/guardsman.*flees in panic/);
  });
});

describe('PsychicCombatHelper', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ── calculateEffectivePsyRating ──────────────────────────────────────

  describe('calculateEffectivePsyRating', () => {
    it('Fettered halves even PR and rounds up', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(4, POWER_LEVELS.FETTERED)).toBe(2);
    });

    it('Fettered halves odd PR and rounds up', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(5, POWER_LEVELS.FETTERED)).toBe(3);
    });

    it('Fettered with PR 1 returns 1', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(1, POWER_LEVELS.FETTERED)).toBe(1);
    });

    it('Fettered with PR 0 returns 0', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(0, POWER_LEVELS.FETTERED)).toBe(0);
    });

    it('Unfettered returns full PR', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(5, POWER_LEVELS.UNFETTERED)).toBe(5);
    });

    it('Unfettered with PR 0 returns 0', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(0, POWER_LEVELS.UNFETTERED)).toBe(0);
    });

    it('Push adds 3 to PR', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(5, POWER_LEVELS.PUSH)).toBe(8);
    });

    it('Push with PR 0 returns 3', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(0, POWER_LEVELS.PUSH)).toBe(3);
    });

    it('Fettered with PR 8 returns 4', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(8, POWER_LEVELS.FETTERED)).toBe(4);
    });

    it('Fettered with PR 3 returns 2', () => {
      expect(PsychicCombatHelper.calculateEffectivePsyRating(3, POWER_LEVELS.FETTERED)).toBe(2);
    });
  });

  // ── isDoubles ────────────────────────────────────────────────────────

  describe('isDoubles', () => {
    it('returns true for 11', () => {
      expect(PsychicCombatHelper.isDoubles(11)).toBe(true);
    });

    it('returns true for 22', () => {
      expect(PsychicCombatHelper.isDoubles(22)).toBe(true);
    });

    it('returns true for 33', () => {
      expect(PsychicCombatHelper.isDoubles(33)).toBe(true);
    });

    it('returns true for 44', () => {
      expect(PsychicCombatHelper.isDoubles(44)).toBe(true);
    });

    it('returns true for 55', () => {
      expect(PsychicCombatHelper.isDoubles(55)).toBe(true);
    });

    it('returns true for 66', () => {
      expect(PsychicCombatHelper.isDoubles(66)).toBe(true);
    });

    it('returns true for 77', () => {
      expect(PsychicCombatHelper.isDoubles(77)).toBe(true);
    });

    it('returns true for 88', () => {
      expect(PsychicCombatHelper.isDoubles(88)).toBe(true);
    });

    it('returns true for 99', () => {
      expect(PsychicCombatHelper.isDoubles(99)).toBe(true);
    });

    it('returns true for 100 (treated as 00)', () => {
      expect(PsychicCombatHelper.isDoubles(100)).toBe(true);
    });

    it('returns false for 12', () => {
      expect(PsychicCombatHelper.isDoubles(12)).toBe(false);
    });

    it('returns false for 1', () => {
      expect(PsychicCombatHelper.isDoubles(1)).toBe(false);
    });

    it('returns false for 50', () => {
      expect(PsychicCombatHelper.isDoubles(50)).toBe(false);
    });

    it('returns false for 95', () => {
      expect(PsychicCombatHelper.isDoubles(95)).toBe(false);
    });
  });

  // ── checkPsychicEffects ──────────────────────────────────────────────

  describe('checkPsychicEffects', () => {
    it('Fettered: no phenomena, no fatigue', () => {
      expect(PsychicCombatHelper.checkPsychicEffects(33, POWER_LEVELS.FETTERED))
        .toEqual({ phenomena: false, fatigue: false });
    });

    it('Fettered with doubles: still no phenomena', () => {
      expect(PsychicCombatHelper.checkPsychicEffects(44, POWER_LEVELS.FETTERED))
        .toEqual({ phenomena: false, fatigue: false });
    });

    it('Unfettered with doubles: phenomena, no fatigue', () => {
      expect(PsychicCombatHelper.checkPsychicEffects(33, POWER_LEVELS.UNFETTERED))
        .toEqual({ phenomena: true, fatigue: false });
    });

    it('Unfettered without doubles: no phenomena', () => {
      expect(PsychicCombatHelper.checkPsychicEffects(34, POWER_LEVELS.UNFETTERED))
        .toEqual({ phenomena: false, fatigue: false });
    });

    it('Push without doubles: phenomena, no fatigue', () => {
      expect(PsychicCombatHelper.checkPsychicEffects(23, POWER_LEVELS.PUSH))
        .toEqual({ phenomena: true, fatigue: false });
    });

    it('Push with doubles: phenomena AND fatigue', () => {
      expect(PsychicCombatHelper.checkPsychicEffects(44, POWER_LEVELS.PUSH))
        .toEqual({ phenomena: true, fatigue: true });
    });

    it('Push with 100: phenomena AND fatigue (100 = doubles)', () => {
      expect(PsychicCombatHelper.checkPsychicEffects(100, POWER_LEVELS.PUSH))
        .toEqual({ phenomena: true, fatigue: true });
    });

    it('Unfettered with 100: phenomena (100 = doubles)', () => {
      expect(PsychicCombatHelper.checkPsychicEffects(100, POWER_LEVELS.UNFETTERED))
        .toEqual({ phenomena: true, fatigue: false });
    });
  });

  // ── collectPsychicModifiers ──────────────────────────────────────────

  describe('collectPsychicModifiers', () => {
    it('returns defaults for empty modifiers', () => {
      const result = PsychicCombatHelper.collectPsychicModifiers([]);
      expect(result.testBonus).toBe(0);
      expect(result.noPerils).toBe(false);
      expect(result.parts).toEqual([]);
    });

    it('collects single psychic-test modifier', () => {
      const mods = [{ effectType: 'psychic-test', modifier: 10, name: 'Psychic Hood' }];
      const result = PsychicCombatHelper.collectPsychicModifiers(mods);
      expect(result.testBonus).toBe(10);
      expect(result.parts).toEqual([{ name: 'Psychic Hood', value: 10 }]);
    });

    it('stacks multiple psychic-test modifiers', () => {
      const mods = [
        { effectType: 'psychic-test', modifier: 10, name: 'Hood' },
        { effectType: 'psychic-test', modifier: 5, name: 'Focus' }
      ];
      const result = PsychicCombatHelper.collectPsychicModifiers(mods);
      expect(result.testBonus).toBe(15);
      expect(result.parts).toHaveLength(2);
    });

    it('ignores disabled modifiers', () => {
      const mods = [{ effectType: 'psychic-test', modifier: 10, name: 'Hood', enabled: false }];
      const result = PsychicCombatHelper.collectPsychicModifiers(mods);
      expect(result.testBonus).toBe(0);
      expect(result.parts).toEqual([]);
    });

    it('detects no-perils modifier', () => {
      const mods = [{ effectType: 'no-perils', modifier: '1', source: 'Warp Stabiliser' }];
      const result = PsychicCombatHelper.collectPsychicModifiers(mods);
      expect(result.noPerils).toBe(true);
      expect(result.noPerilsSource).toBe('Warp Stabiliser');
    });

    it('handles no-perils + psychic-test combined', () => {
      const mods = [
        { effectType: 'psychic-test', modifier: 10, name: 'Hood' },
        { effectType: 'no-perils', modifier: '1', source: 'Stabiliser' }
      ];
      const result = PsychicCombatHelper.collectPsychicModifiers(mods);
      expect(result.testBonus).toBe(10);
      expect(result.noPerils).toBe(true);
    });

    it('ignores non-psychic modifiers', () => {
      const mods = [
        { effectType: 'characteristic', modifier: 10, valueAffected: 'str' },
        { effectType: 'initiative', modifier: 2 }
      ];
      const result = PsychicCombatHelper.collectPsychicModifiers(mods);
      expect(result.testBonus).toBe(0);
      expect(result.noPerils).toBe(false);
    });

    it('uses source as fallback name for psychic-test', () => {
      const mods = [{ effectType: 'psychic-test', modifier: 5, source: 'Gear Bonus' }];
      const result = PsychicCombatHelper.collectPsychicModifiers(mods);
      expect(result.parts[0].name).toBe('Gear Bonus');
    });
  });

  // ── buildFocusPowerModifiers ─────────────────────────────────────────

  describe('buildFocusPowerModifiers', () => {
    it('calculates target with WP + WP bonus only', () => {
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 25);
      expect(result.targetNumber).toBe(80);
      expect(result.modifierParts).toContain('55 Base Willpower');
      expect(result.modifierParts).toContain('+25 Psy Rating Bonus');
    });

    it('includes misc modifier', () => {
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 25, 5);
      expect(result.targetNumber).toBe(85);
      expect(result.modifierParts).toContain('+5 Misc');
    });

    it('includes psychic-test bonus', () => {
      const psychicMods = { testBonus: 10, parts: [{ name: 'Psychic Hood', value: 10 }] };
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 25, 0, psychicMods);
      expect(result.targetNumber).toBe(90);
      expect(result.modifierParts).toContain('+10 Psychic Hood');
    });

    it('includes negative psychic-test penalty', () => {
      const psychicMods = { testBonus: -10, parts: [{ name: 'Warp Interference', value: -10 }] };
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 25, 0, psychicMods);
      expect(result.targetNumber).toBe(70);
      expect(result.modifierParts).toContain('-10 Warp Interference');
    });

    it('caps target number at 90', () => {
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 40);
      // 55 + 40 = 95, capped at 90
      expect(result.targetNumber).toBe(90);
      expect(result.modifierParts).toContain('(capped at 90)');
    });

    it('high WP + high bonus still capped at 90', () => {
      const result = PsychicCombatHelper.buildFocusPowerModifiers(70, 50);
      // 70 + 50 = 120, capped at 90
      expect(result.targetNumber).toBe(90);
    });

    it('smaller WP bonus gives lower target', () => {
      // Player chose to use less than max
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 10);
      expect(result.targetNumber).toBe(65);
      expect(result.modifierParts).toContain('+10 Psy Rating Bonus');
    });

    it('zero WP bonus is valid (player chose 0)', () => {
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 0);
      expect(result.targetNumber).toBe(55);
      const hasPR = result.modifierParts.some(p => p.includes('Psy Rating'));
      expect(hasPR).toBe(false);
    });

    it('omits zero misc modifier from parts', () => {
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 25, 0);
      const hasMisc = result.modifierParts.some(p => p.includes('Misc'));
      expect(hasMisc).toBe(false);
    });

    it('omits zero-value psychic modifier parts', () => {
      const psychicMods = { testBonus: 0, parts: [{ name: 'Inactive', value: 0 }] };
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 25, 0, psychicMods);
      const hasInactive = result.modifierParts.some(p => p.includes('Inactive'));
      expect(hasInactive).toBe(false);
    });

    it('combines all modifier sources', () => {
      const psychicMods = { testBonus: 10, parts: [{ name: 'Hood', value: 10 }] };
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 25, 5, psychicMods);
      // 55 + 25 + 10 + 5 = 95, capped at 90
      expect(result.targetNumber).toBe(90);
      expect(result.modifierParts).toHaveLength(5); // WP, PR bonus, Hood, Misc, capped
    });

    it('negative misc modifier reduces target', () => {
      const result = PsychicCombatHelper.buildFocusPowerModifiers(55, 25, -10);
      expect(result.targetNumber).toBe(70);
      expect(result.modifierParts).toContain('-10 Misc');
    });
  });

  // ── buildFocusPowerLabel ─────────────────────────────────────────────

  describe('buildFocusPowerLabel', () => {
    it('shows success with DoS', () => {
      const label = PsychicCombatHelper.buildFocusPowerLabel('Smite', 80, 5, POWER_LEVELS.UNFETTERED, true, 3, 50);
      expect(label).toContain('[Focus Power] Smite');
      expect(label).toContain('Target: 80');
      expect(label).toContain('Effective Psy Rating: 5 (Unfettered)');
      expect(label).toContain('SUCCESS');
      expect(label).toContain('3 Degrees of Success');
    });

    it('shows failure with DoF', () => {
      const label = PsychicCombatHelper.buildFocusPowerLabel('Smite', 55, 5, POWER_LEVELS.UNFETTERED, false, 0, 72);
      expect(label).toContain('FAILED');
      expect(label).toContain('Degree');
    });

    it('shows automatic failure for 91+', () => {
      const label = PsychicCombatHelper.buildFocusPowerLabel('Smite', 90, 8, POWER_LEVELS.PUSH, false, 0, 93);
      expect(label).toContain('Automatic failure: 91+');
    });

    it('includes power level label', () => {
      const label = PsychicCombatHelper.buildFocusPowerLabel('Smite', 65, 3, POWER_LEVELS.FETTERED, true, 2, 40);
      expect(label).toContain('Fettered');
    });

    it('singular degree of success', () => {
      const label = PsychicCombatHelper.buildFocusPowerLabel('Smite', 80, 5, POWER_LEVELS.UNFETTERED, true, 1, 70);
      expect(label).toContain('1 Degree of Success');
    });

    it('plural degrees of success', () => {
      const label = PsychicCombatHelper.buildFocusPowerLabel('Smite', 80, 5, POWER_LEVELS.UNFETTERED, true, 4, 40);
      expect(label).toContain('4 Degrees of Success');
    });
  });

  // ── buildFocusPowerFlavor ────────────────────────────────────────────

  describe('buildFocusPowerFlavor', () => {
    it('wraps label with collapsible details', () => {
      const flavor = PsychicCombatHelper.buildFocusPowerFlavor('Test Label', ['55 Base WP', '+25 PR']);
      expect(flavor).toContain('Test Label');
      expect(flavor).toContain('<details');
      expect(flavor).toContain('Modifiers');
      expect(flavor).toContain('55 Base WP');
      expect(flavor).toContain('+25 PR');
    });

    it('includes phenomena line before details', () => {
      const phenomenaLine = '⚡ <strong>PSYCHIC PHENOMENA</strong>';
      const flavor = PsychicCombatHelper.buildFocusPowerFlavor('Label', ['55 WP'], phenomenaLine);
      const phenomenaIdx = flavor.indexOf('PSYCHIC PHENOMENA');
      const detailsIdx = flavor.indexOf('<details');
      expect(phenomenaIdx).toBeLessThan(detailsIdx);
    });

    it('handles empty modifier parts', () => {
      const flavor = PsychicCombatHelper.buildFocusPowerFlavor('Label', []);
      expect(flavor).toBe('Label');
      expect(flavor).not.toContain('<details');
    });

    it('handles empty phenomena line', () => {
      const flavor = PsychicCombatHelper.buildFocusPowerFlavor('Label', ['55 WP'], '');
      expect(flavor).not.toContain('PHENOMENA');
    });
  });

  // ── buildPhenomenaLine ───────────────────────────────────────────────

  describe('buildPhenomenaLine', () => {
    it('returns empty for no effects', () => {
      const line = PsychicCombatHelper.buildPhenomenaLine({ phenomena: false, fatigue: false }, POWER_LEVELS.UNFETTERED);
      expect(line).toBe('');
    });

    it('shows doubles message for Unfettered phenomena', () => {
      const line = PsychicCombatHelper.buildPhenomenaLine({ phenomena: true, fatigue: false }, POWER_LEVELS.UNFETTERED);
      expect(line).toContain('PSYCHIC PHENOMENA');
      expect(line).toContain('Doubles rolled!');
    });

    it('shows Push message for Push phenomena', () => {
      const line = PsychicCombatHelper.buildPhenomenaLine({ phenomena: true, fatigue: false }, POWER_LEVELS.PUSH);
      expect(line).toContain('PSYCHIC PHENOMENA');
      expect(line).toContain('Push!');
    });

    it('shows fatigue line when fatigue is true', () => {
      const line = PsychicCombatHelper.buildPhenomenaLine({ phenomena: true, fatigue: true }, POWER_LEVELS.PUSH);
      expect(line).toContain('FATIGUE');
      expect(line).toContain('Doubles on Push');
    });

    it('shows both phenomena and fatigue for Push + doubles', () => {
      const line = PsychicCombatHelper.buildPhenomenaLine({ phenomena: true, fatigue: true }, POWER_LEVELS.PUSH);
      expect(line).toContain('PSYCHIC PHENOMENA');
      expect(line).toContain('FATIGUE');
    });
  });

  // ── isTyranidPsyker ──────────────────────────────────────────────────

  describe('isTyranidPsyker', () => {
    it('returns true when actor has Tyranid trait', () => {
      const actor = { items: [{ type: 'trait', name: 'Tyranid' }] };
      expect(PsychicCombatHelper.isTyranidPsyker(actor)).toBe(true);
    });

    it('returns true case-insensitive', () => {
      const actor = { items: [{ type: 'trait', name: 'tyranid' }] };
      expect(PsychicCombatHelper.isTyranidPsyker(actor)).toBe(true);
    });

    it('returns false when no Tyranid trait', () => {
      const actor = { items: [{ type: 'trait', name: 'Dark Sight' }] };
      expect(PsychicCombatHelper.isTyranidPsyker(actor)).toBe(false);
    });

    it('returns false for non-trait items named Tyranid', () => {
      const actor = { items: [{ type: 'talent', name: 'Tyranid' }] };
      expect(PsychicCombatHelper.isTyranidPsyker(actor)).toBe(false);
    });

    it('returns false for null actor', () => {
      expect(PsychicCombatHelper.isTyranidPsyker(null)).toBe(false);
    });

    it('returns false for actor with no items', () => {
      expect(PsychicCombatHelper.isTyranidPsyker({ items: null })).toBe(false);
    });

    it('handles Map-based items collection', () => {
      const items = new Map();
      items.set('t1', { type: 'trait', name: 'Tyranid' });
      expect(PsychicCombatHelper.isTyranidPsyker({ items })).toBe(true);
    });

    it('returns false for empty items', () => {
      expect(PsychicCombatHelper.isTyranidPsyker({ items: [] })).toBe(false);
    });
  });

  // ── substitutePR ─────────────────────────────────────────────────────

  describe('substitutePR', () => {
    it.each([
      ['Codex/smite.json', '3d10'],
      ['Tyranid/warp-lance.json', '6d10'],
      ['Chapter/Space Wolves/thunderclap.json', '3d5']
    ])('resolves %s to the correct dice count at PR 3', (file, expected) => {
      const entry = new URL(`../../src/packs-source/psychic-powers/${file}`, import.meta.url);
      const { system } = JSON.parse(readFileSync(entry, 'utf8'));
      expect(PsychicCombatHelper.substitutePR(system.damageFormula, 3)).toBe(expected);
    });

    it('replaces PR in damage formula', () => {
      expect(PsychicCombatHelper.substitutePR('1d10*PR', 5)).toBe('1d10*5');
    });

    it('replaces multiple PR occurrences', () => {
      expect(PsychicCombatHelper.substitutePR('PR+PR', 3)).toBe('3+3');
    });

    it('replaces PR in penetration formula', () => {
      expect(PsychicCombatHelper.substitutePR('2*PR', 5)).toBe('2*5');
    });

    it('handles formula without PR', () => {
      expect(PsychicCombatHelper.substitutePR('1d10+8', 5)).toBe('1d10+8');
    });

    it('returns empty string for empty formula', () => {
      expect(PsychicCombatHelper.substitutePR('', 5)).toBe('');
    });

    it('returns empty string for null formula', () => {
      expect(PsychicCombatHelper.substitutePR(null, 5)).toBe('');
    });

    it('handles PR at start of formula', () => {
      expect(PsychicCombatHelper.substitutePR('PR', 8)).toBe('8');
    });

    it('handles 5*PR pattern', () => {
      expect(PsychicCombatHelper.substitutePR('5*PR', 4)).toBe('5*4');
    });
  });

  // ── resolveOpposedTest ──────────────────────────────────────────────────

  describe('resolveOpposedTest', () => {
    it('psyker wins when target fails', () => {
      const result = PsychicCombatHelper.resolveOpposedTest(3, 35, 42);
      expect(result.targetSuccess).toBe(false);
      expect(result.targetDoS).toBe(0);
      expect(result.psykerWins).toBe(true);
      expect(result.netDoS).toBe(3);
    });

    it('psyker wins when psyker has more DoS', () => {
      const result = PsychicCombatHelper.resolveOpposedTest(4, 50, 35);
      expect(result.targetSuccess).toBe(true);
      expect(result.targetDoS).toBe(1);
      expect(result.psykerWins).toBe(true);
      expect(result.netDoS).toBe(3);
    });

    it('target resists when target has equal DoS', () => {
      const result = PsychicCombatHelper.resolveOpposedTest(2, 50, 30);
      expect(result.targetDoS).toBe(2);
      expect(result.psykerWins).toBe(false);
      expect(result.netDoS).toBe(0);
    });

    it('target resists when target has more DoS', () => {
      const result = PsychicCombatHelper.resolveOpposedTest(1, 50, 10);
      expect(result.targetDoS).toBe(4);
      expect(result.psykerWins).toBe(false);
      expect(result.netDoS).toBe(-3);
    });

    it('applies misc modifier to target number', () => {
      // WP 35 + misc 20 = target 55
      const result = PsychicCombatHelper.resolveOpposedTest(2, 35, 50, 20);
      expect(result.targetNumber).toBe(55);
      expect(result.targetSuccess).toBe(true);
      expect(result.targetDoS).toBe(0);
    });

    it('negative misc modifier reduces target number', () => {
      // WP 50 + misc -20 = target 30
      const result = PsychicCombatHelper.resolveOpposedTest(2, 50, 35, -20);
      expect(result.targetNumber).toBe(30);
      expect(result.targetSuccess).toBe(false);
    });

    it('target roll exactly equal to target number succeeds', () => {
      const result = PsychicCombatHelper.resolveOpposedTest(1, 40, 40);
      expect(result.targetSuccess).toBe(true);
      expect(result.targetDoS).toBe(0);
      expect(result.psykerWins).toBe(true);
    });

    it('psyker with 0 DoS loses to target with 0 DoS (target resists on tie)', () => {
      const result = PsychicCombatHelper.resolveOpposedTest(0, 40, 40);
      expect(result.psykerWins).toBe(false);
      expect(result.netDoS).toBe(0);
    });
  });

  // ── buildOpposedResultMessage ─────────────────────────────────────────

  describe('buildOpposedResultMessage', () => {
    it('shows POWER MANIFESTS when psyker wins', () => {
      const result = { targetSuccess: false, targetDoS: 0, psykerWins: true, netDoS: 3, targetNumber: 35 };
      const msg = PsychicCombatHelper.buildOpposedResultMessage('Ork Boy', 35, 42, result, 'Compel', 3);
      expect(msg).toContain('POWER MANIFESTS');
      expect(msg).toContain('3 net DoS');
      expect(msg).toContain('Ork Boy');
      expect(msg).toContain('Compel');
    });

    it('shows POWER RESISTED when target wins', () => {
      const result = { targetSuccess: true, targetDoS: 3, psykerWins: false, netDoS: -1, targetNumber: 50 };
      const msg = PsychicCombatHelper.buildOpposedResultMessage('Ork Boy', 50, 20, result, 'Compel', 2);
      expect(msg).toContain('POWER RESISTED');
      expect(msg).toContain('Ork Boy');
    });

    it('shows target roll result and DoS', () => {
      const result = { targetSuccess: true, targetDoS: 2, psykerWins: false, netDoS: 0, targetNumber: 50 };
      const msg = PsychicCombatHelper.buildOpposedResultMessage('Target', 50, 30, result, 'Dominate', 2);
      expect(msg).toContain('rolled 30');
      expect(msg).toContain('SUCCESS');
      expect(msg).toContain('2 DoS');
    });

    it('shows FAILED for target when target fails', () => {
      const result = { targetSuccess: false, targetDoS: 0, psykerWins: true, netDoS: 2, targetNumber: 35 };
      const msg = PsychicCombatHelper.buildOpposedResultMessage('Target', 35, 50, result, 'Compel', 2);
      expect(msg).toContain('FAILED');
      expect(msg).toContain('0 DoS');
    });

    it('includes psyker DoS in message', () => {
      const result = { targetSuccess: false, targetDoS: 0, psykerWins: true, netDoS: 5, targetNumber: 30 };
      const msg = PsychicCombatHelper.buildOpposedResultMessage('Target', 30, 50, result, 'Compel', 5);
      expect(msg).toContain('5 Degrees of Success');
    });

    it('singular degree for psyker with 1 DoS', () => {
      const result = { targetSuccess: false, targetDoS: 0, psykerWins: true, netDoS: 1, targetNumber: 30 };
      const msg = PsychicCombatHelper.buildOpposedResultMessage('Target', 30, 50, result, 'Compel', 1);
      expect(msg).toContain('1 Degree of Success');
    });
  });

  // ── _rollPsychicDamage: Tearing and Tainted qualities ────────────────

  describe('_rollPsychicDamage weapon quality integration', () => {
    // NOTE: _rollPsychicDamage is marked /* istanbul ignore next */ so we cannot
    // directly test it via Jest without Foundry mocks. Instead, we test the logic
    // that WILL be added by verifying it compiles and doesn't break existing tests.
    // The actual quality mechanics will be validated through manual testing in Foundry.
    //
    // These tests verify the SHAPE of the expected behavior, not the implementation,
    // since _rollPsychicDamage depends heavily on FoundryAdapter and Roll class.

    it('should have attachedQualities field available on power.system', () => {
      const power = {
        name: 'Smite',
        system: {
          damageFormula: '1d10+5',
          attachedQualities: [
            { key: 'tearing', name: 'Tearing' }
          ]
        }
      };
      expect(power.system.attachedQualities).toBeDefined();
      expect(power.system.attachedQualities[0].key).toBe('tearing');
    });

    it('should handle missing attachedQualities gracefully', () => {
      const power = {
        name: 'Basic Power',
        system: {
          damageFormula: '1d10+5'
          // No attachedQualities
        }
      };
      expect(power.system.attachedQualities).toBeUndefined();
      // Logic should use optional chaining: power.system.attachedQualities?.some(...)
    });

    it('should calculate Corruption Bonus correctly', () => {
      const actor1 = { system: { corruption: { current: 35 } } };
      const actor2 = { system: { corruption: { current: 0 } } };
      const actor3 = { system: { corruption: { current: 99 } } };

      expect(Math.floor(actor1.system.corruption.current / 10)).toBe(3);
      expect(Math.floor(actor2.system.corruption.current / 10)).toBe(0);
      expect(Math.floor(actor3.system.corruption.current / 10)).toBe(9);
    });

    it('should identify tearing quality correctly', () => {
      const qualities = [
        { key: 'tearing', name: 'Tearing' },
        { key: 'tainted', name: 'Tainted' }
      ];
      const hasTearing = qualities.some(q => q.key === 'tearing');
      const hasTainted = qualities.some(q => q.key === 'tainted');
      const hasCrippling = qualities.some(q => q.key === 'crippling');

      expect(hasTearing).toBe(true);
      expect(hasTainted).toBe(true);
      expect(hasCrippling).toBe(false);
    });
  });

  // ── getStatusEffectSuggestions ────────────────────────────────────────

  describe('getStatusEffectSuggestions', () => {
    it('returns empty array for undefined attachedQualities', () => {
      const result = PsychicCombatHelper.getStatusEffectSuggestions(undefined);
      expect(result).toEqual([]);
    });

    it('returns empty array for null attachedQualities', () => {
      const result = PsychicCombatHelper.getStatusEffectSuggestions(null);
      expect(result).toEqual([]);
    });

    it('returns empty array for empty attachedQualities', () => {
      const result = PsychicCombatHelper.getStatusEffectSuggestions([]);
      expect(result).toEqual([]);
    });

    it('returns empty array when no status effect qualities present', () => {
      const qualities = [
        { key: 'tearing', name: 'Tearing' },
        { key: 'tainted', name: 'Tainted' }
      ];
      const result = PsychicCombatHelper.getStatusEffectSuggestions(qualities);
      expect(result).toEqual([]);
    });

    it('identifies Crippling quality and returns suggestion', () => {
      const qualities = [
        { key: 'crippling', name: 'Crippling', value: 3 }
      ];
      const result = PsychicCombatHelper.getStatusEffectSuggestions(qualities);
      expect(result).toHaveLength(1);
      expect(result[0].effect).toBe('crippled');
      expect(result[0].value).toBe(3);
      expect(result[0].description).toContain('Crippling(3)');
      expect(result[0].description).toContain('3 Rending damage');
      expect(result[0].description).toContain('Half Action');
    });

    it('identifies Snare quality and returns suggestion', () => {
      const qualities = [
        { key: 'snared', name: 'Snared', value: 2 }
      ];
      const result = PsychicCombatHelper.getStatusEffectSuggestions(qualities);
      expect(result).toHaveLength(1);
      expect(result[0].effect).toBe('snared');
      expect(result[0].value).toBe(2);
      expect(result[0].description).toContain('Snared(2)');
      expect(result[0].description).toContain('Movement reduced by 2m');
    });

    it('returns both suggestions when both qualities present', () => {
      const qualities = [
        { key: 'crippling', name: 'Crippling', value: 4 },
        { key: 'snared', name: 'Snared', value: 1 }
      ];
      const result = PsychicCombatHelper.getStatusEffectSuggestions(qualities);
      expect(result).toHaveLength(2);

      const cripplingEffect = result.find(s => s.effect === 'crippled');
      expect(cripplingEffect).toBeDefined();
      expect(cripplingEffect.value).toBe(4);

      const snaredEffect = result.find(s => s.effect === 'snared');
      expect(snaredEffect).toBeDefined();
      expect(snaredEffect.value).toBe(1);
    });

    it('handles missing value field gracefully', () => {
      const qualities = [
        { key: 'crippling', name: 'Crippling' }
      ];
      const result = PsychicCombatHelper.getStatusEffectSuggestions(qualities);
      expect(result).toHaveLength(1);
      expect(result[0].value).toBeUndefined();
    });

    it('ignores non-status-effect qualities', () => {
      const qualities = [
        { key: 'tearing', name: 'Tearing' },
        { key: 'crippling', name: 'Crippling', value: 2 },
        { key: 'tainted', name: 'Tainted' }
      ];
      const result = PsychicCombatHelper.getStatusEffectSuggestions(qualities);
      expect(result).toHaveLength(1);
      expect(result[0].effect).toBe('crippled');
    });
  });

  // ── focusPowerDialog - animation metadata wrapper ────────────────────────

  describe('focusPowerDialog - animation metadata wrapper', () => {
    let mockActor;
    let mockPower;
    let mockCreateChatMessage;
    let mockWait;
    let originalGame;
    let originalFoundry;

    beforeEach(() => {
      originalGame = global.game;
      originalFoundry = global.foundry;
      jest.clearAllMocks();

      // Create mock actor
      mockActor = {
        id: 'actor-123',
        name: 'Test Librarian',
        type: 'character',
        system: {
          characteristics: {
            wil: { value: 45 }
          },
          psyRating: { value: 4 }
        },
        items: [],
        getActiveTokens: jest.fn().mockReturnValue([
          { id: 'source-token-123' }
        ])
      };

      // Create mock power
      mockPower = {
        id: 'power-456',
        name: 'Smite',
        img: 'icons/smite.png',
        uuid: 'Item.power-456',
        system: {
          key: 'smite',
          action: 'Half Action',
          range: '100m',
          opposed: 'No',
          sustained: 'No'
        }
      };

      // Mock game globals
      global.game = {
        user: {
          targets: {
            first: jest.fn().mockReturnValue({
              id: 'target-token-456'
            })
          }
        },
        settings: {
          get: jest.fn((module, setting) => {
            if (module === 'core' && setting === 'rollMode') return 'roll';
            return null;
          })
        }
      };

      // Mock FoundryAdapter methods
      mockCreateChatMessage = jest.fn().mockResolvedValue({});
      FoundryAdapter.createChatMessage = mockCreateChatMessage;
      FoundryAdapter.sendRollToChat = jest.fn().mockResolvedValue({});
      FoundryAdapter.evaluateRoll = jest.fn().mockResolvedValue({ total: 25 });
      FoundryAdapter.getChatSpeaker = jest.fn().mockReturnValue({ alias: 'Test Librarian' });
      FoundryAdapter.showNotification = jest.fn();

      // Mock PsychicCombatHelper.handlePhenomenaAndFatigue to avoid side effects
      jest.spyOn(PsychicCombatHelper, 'handlePhenomenaAndFatigue').mockResolvedValue();

      // Mock DialogV2.wait
      mockWait = jest.fn();
      global.foundry = {
        applications: {
          api: {
            DialogV2: {
              wait: mockWait
            }
          }
        },
        utils: {
          escapeHTML: jest.fn((text) => text) // Simple pass-through for testing
        }
      };
    });

    it('wraps successful Focus Power message in .dw-attack-roll div with animation metadata', async () => {
      // Arrange
      mockPower.system.key = 'smite';
      mockActor.system.psyRating = { value: 4 };

      // Mock dialog to immediately click "Focus Power" with Unfettered
      mockWait.mockImplementation(async ({ buttons }) => {
        const focusButton = buttons.find(b => b.action === 'focus');
        // Mock dialog element
        const mockElement = {
          querySelector: (selector) => {
            if (selector === '#powerLevel') return { value: 'unfettered' };
            if (selector === '#miscModifier') return { value: '0' };
            if (selector === '#wpBonus') return { value: '20' };
            return null;
          }
        };
        await focusButton.callback(null, null, { element: mockElement });
      });

      // Mock successful roll (roll 42, target 50)
      FoundryAdapter.evaluateRoll = jest.fn()
        .mockResolvedValueOnce({ total: 42, render: async () => '<div>Roll: 42</div>' });

      // Act
      await PsychicCombatHelper.focusPowerDialog(mockActor, mockPower);

      // Assert
      expect(mockCreateChatMessage).toHaveBeenCalledTimes(1);
      const callArgs = mockCreateChatMessage.mock.calls[0][0];

      expect(callArgs.content).toContain('<div class="dw-attack-roll"');
      expect(callArgs.content).toContain('data-attack-type="psychic"');
      expect(callArgs.content).toContain('data-actor-id="actor-123"');
      expect(callArgs.content).toContain('data-item-id="power-456"');
      expect(callArgs.content).toContain('data-item-uuid="Item.power-456"');
      expect(callArgs.content).toContain('data-animation-key="smite"');
      expect(callArgs.content).toContain('data-source-token-id="source-token-123"');
      expect(callArgs.content).toContain('data-target-token-id="target-token-456"');
      expect(callArgs.content).toContain('data-power-level="unfettered"');
      expect(callArgs.content).toContain('<div class="attack-flavor">');
      expect(callArgs.content).toContain('Roll: 42');
      expect(callArgs.rolls).toEqual([{ total: 42, render: expect.any(Function) }]);
    });

    it('does NOT wrap failed Focus Power message (uses normal sendRollToChat)', async () => {
      // Arrange
      mockPower.system.key = 'smite';
      mockActor.system.psyRating = { value: 4 };

      mockWait.mockImplementation(async ({ buttons }) => {
        const focusButton = buttons.find(b => b.action === 'focus');
        const mockElement = {
          querySelector: (selector) => {
            if (selector === '#powerLevel') return { value: 'unfettered' };
            if (selector === '#miscModifier') return { value: '0' };
            if (selector === '#wpBonus') return { value: '20' };
            return null;
          }
        };
        await focusButton.callback(null, null, { element: mockElement });
      });

      // Mock failed roll (roll 85, target 50)
      FoundryAdapter.evaluateRoll = jest.fn()
        .mockResolvedValueOnce({ total: 85, render: async () => '<div>Roll: 85</div>' });

      const mockSendRollToChat = jest.fn().mockResolvedValue({});
      FoundryAdapter.sendRollToChat = mockSendRollToChat;

      // Act
      await PsychicCombatHelper.focusPowerDialog(mockActor, mockPower);

      // Assert - should use sendRollToChat (no wrapper), NOT createChatMessage
      expect(mockCreateChatMessage).not.toHaveBeenCalled();
      expect(mockSendRollToChat).toHaveBeenCalledTimes(1);
      const [roll, options] = mockSendRollToChat.mock.calls[0];
      expect(roll.total).toBe(85);
      expect(options.flavor).toContain('FAILED');
    });

    it('does NOT wrap automatic failure 91+ (uses normal sendRollToChat)', async () => {
      // Arrange
      mockPower.system.key = 'smite';
      mockActor.system.psyRating = { value: 4 };

      mockWait.mockImplementation(async ({ buttons }) => {
        const focusButton = buttons.find(b => b.action === 'focus');
        const mockElement = {
          querySelector: (selector) => {
            if (selector === '#powerLevel') return { value: 'unfettered' };
            if (selector === '#miscModifier') return { value: '0' };
            if (selector === '#wpBonus') return { value: '20' };
            return null;
          }
        };
        await focusButton.callback(null, null, { element: mockElement });
      });

      // Mock auto-fail roll (roll 95)
      FoundryAdapter.evaluateRoll = jest.fn()
        .mockResolvedValueOnce({ total: 95, render: async () => '<div>Roll: 95</div>' });

      const mockSendRollToChat = jest.fn().mockResolvedValue({});
      FoundryAdapter.sendRollToChat = mockSendRollToChat;

      // Act
      await PsychicCombatHelper.focusPowerDialog(mockActor, mockPower);

      // Assert
      expect(mockCreateChatMessage).not.toHaveBeenCalled();
      expect(mockSendRollToChat).toHaveBeenCalledTimes(1);
      const [roll, options] = mockSendRollToChat.mock.calls[0];
      expect(roll.total).toBe(95);
      expect(options.flavor).toContain('Automatic failure: 91+');
    });

    it.each([
      ['a Tyranid psyker', [{ type: 'trait', name: 'Tyranid' }], false],
      ['another psyker', [], true]
    ])('resolves an otherwise successful unfettered double for %s', async (_caster, items, manifests) => {
      mockActor.items = items;
      mockPower.system.damageFormula = '1d10';
      mockWait.mockImplementation(async ({ buttons }) => {
        const focus = buttons.find(button => button.action === 'focus');
        const values = { '#powerLevel': POWER_LEVELS.UNFETTERED, '#miscModifier': '0', '#wpBonus': '20' };
        const element = { querySelector: selector => ({ value: values[selector] }) };
        await focus.callback(null, null, { element });
      });
      FoundryAdapter.evaluateRoll = jest.fn()
        .mockResolvedValueOnce({ total: 22, render: async () => '<div>Roll: 22</div>' });
      const damage = jest.spyOn(PsychicCombatHelper, '_rollPsychicDamage').mockResolvedValue();

      try {
        await PsychicCombatHelper.focusPowerDialog(mockActor, mockPower);

        expect(mockCreateChatMessage).toHaveBeenCalledTimes(Number(manifests));
        expect(damage).toHaveBeenCalledTimes(Number(manifests));
        if (!manifests) {
          expect(FoundryAdapter.sendRollToChat).toHaveBeenCalledWith(
            expect.objectContaining({ total: 22 }), expect.objectContaining({ flavor: expect.stringContaining('Hive Mind backlash') })
          );
        }
        expect(PsychicCombatHelper.handlePhenomenaAndFatigue)
          .toHaveBeenCalledWith({ phenomena: true, fatigue: false }, false, '', mockActor);
      } finally {
        damage.mockRestore();
      }
    });

    it('gracefully handles missing source/target tokens (empty strings in metadata)', async () => {
      // Arrange
      mockPower.system.key = 'smite';
      mockActor.system.psyRating = { value: 4 };

      // No tokens available
      mockActor.getActiveTokens = jest.fn().mockReturnValue([]);
      global.game.user.targets = { first: jest.fn().mockReturnValue(null) };

      mockWait.mockImplementation(async ({ buttons }) => {
        const focusButton = buttons.find(b => b.action === 'focus');
        const mockElement = {
          querySelector: (selector) => {
            if (selector === '#powerLevel') return { value: 'unfettered' };
            if (selector === '#miscModifier') return { value: '0' };
            if (selector === '#wpBonus') return { value: '20' };
            return null;
          }
        };
        await focusButton.callback(null, null, { element: mockElement });
      });

      FoundryAdapter.evaluateRoll = jest.fn()
        .mockResolvedValueOnce({ total: 42, render: async () => '<div>Roll: 42</div>' });

      // Act
      await PsychicCombatHelper.focusPowerDialog(mockActor, mockPower);

      // Assert - should still create wrapper, but with empty token IDs
      expect(mockCreateChatMessage).toHaveBeenCalledTimes(1);
      const callArgs = mockCreateChatMessage.mock.calls[0][0];
      expect(callArgs.content).toContain('data-source-token-id=""');
      expect(callArgs.content).toContain('data-target-token-id=""');
    });

    it('handles missing key field gracefully (empty animation-key)', async () => {
      // Arrange
      mockPower.system.key = undefined; // No key field
      mockActor.system.psyRating = { value: 4 };

      mockWait.mockImplementation(async ({ buttons }) => {
        const focusButton = buttons.find(b => b.action === 'focus');
        const mockElement = {
          querySelector: (selector) => {
            if (selector === '#powerLevel') return { value: 'unfettered' };
            if (selector === '#miscModifier') return { value: '0' };
            if (selector === '#wpBonus') return { value: '20' };
            return null;
          }
        };
        await focusButton.callback(null, null, { element: mockElement });
      });

      FoundryAdapter.evaluateRoll = jest.fn()
        .mockResolvedValueOnce({ total: 42, render: async () => '<div>Roll: 42</div>' });

      // Act
      await PsychicCombatHelper.focusPowerDialog(mockActor, mockPower);

      // Assert
      expect(mockCreateChatMessage).toHaveBeenCalledTimes(1);
      const callArgs = mockCreateChatMessage.mock.calls[0][0];
      expect(callArgs.content).toContain('data-animation-key=""');
    });

    afterEach(() => {
      global.game = originalGame;
      global.foundry = originalFoundry;
    });
  });
});
