import { readFileSync } from 'node:fs';
import { XPCalculator } from '../../src/module/helpers/character/xp-calculator.mjs';
import { CharacterDataPreparer } from '../../src/module/sheets/shared/data-preparers/character-data-preparer.mjs';

const loadPack = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const techmarine = loadPack('../../src/packs-source/specialties/techmarine.json');
const ironHands = loadPack('../../src/packs-source/chapters/iron-hands.json');

function makeActor({ rank, specialty, chapter, key, purchased = {} }) {
  const items = new Map([['specialty', specialty], ['chapter', chapter]]);
  return {
    system: {
      rank,
      specialtyId: specialty ? 'specialty' : null,
      chapterId: chapter ? 'chapter' : null,
      skills: { [key]: { characteristic: 'int', ...purchased } }
    },
    items: {
      get: id => items.get(id),
      *[Symbol.iterator]() {}
    }
  };
}

function prepareSkill(actor, key) {
  const context = { system: structuredClone(actor.system) };
  context.system.characteristics = { int: { total: 40 } };
  const previousGame = globalThis.game;
  globalThis.game = {
    i18n: { localize: value => value },
    deathwatch: { config: { Skills: { [key]: key } } }
  };
  try {
    CharacterDataPreparer.prepareChapterAndSpecialty(context, actor);
    CharacterDataPreparer.prepareSkills(context, actor);
    return context.system.skills[key];
  } finally {
    globalThis.game = previousGame;
  }
}

describe('Skill advancement across the sheet and XP views', () => {
  it.each([
    [1, techmarine, 400, 1, -1, 3, -1, 5],
    [3, techmarine, 400, 1, 400, 3, -1, 5],
    [1, null, -1, 3, -1, 5, -1, 7],
    [3, null, 800, 3, -1, 5, -1, 7]
  ])('resolves Security at Rank %i with the selected specialty', (rank, specialty, trained, trainRank, mastered, masterRank, expert, expertRank) => {
    const key = 'security';
    const actor = makeActor({ rank, specialty, key, purchased: { trained: true } });
    expect(prepareSkill(actor, key)).toMatchObject({
      costTrain: trained, trainedRankRequired: trainRank, trainedAvailable: trained >= 0,
      costMaster: mastered, masteredRankRequired: masterRank, masteredAvailable: mastered >= 0,
      costExpert: expert, expertRankRequired: expertRank, expertAvailable: expert >= 0
    });
    expect(XPCalculator.calculateSpentXP(actor)).toBe(XPCalculator.STARTING_XP + Math.max(0, trained));
  });

  it.each([
    [1, 500],
    [5, 400]
  ])('uses the cheapest eligible Tech-Use offer at Rank %i', (rank, expertCost) => {
    const key = 'tech_use';
    const actor = makeActor({
      rank, key, specialty: techmarine, chapter: ironHands,
      purchased: { trained: true, mastered: true, expert: true }
    });
    expect(prepareSkill(actor, key)).toMatchObject({
      costTrain: 0, costMaster: 400, costExpert: expertCost, expertAvailable: true
    });
    const breakdown = XPCalculator.calculateXPBreakdown(actor);
    expect(breakdown.filter(entry => entry.category === 'Skill').map(entry => entry.cost))
      .toEqual([0, 400, expertCost]);
    expect(XPCalculator.calculateSpentXP(actor)).toBe(XPCalculator.STARTING_XP + 400 + expertCost);
  });

  it('does not borrow a Rank 3 general price for a Rank 1 specialty entry', () => {
    const key = 'security';
    const specialty = { system: { rankCosts: {
      1: { skills: { [key]: { costTrain: 900 } } },
      2: { skills: { [key]: { costTrain: 1000 } } }
    } } };
    expect(XPCalculator.resolveSkillAdvance(makeActor({ rank: 2, specialty, key }), key, 'trained'))
      .toEqual({ cost: 900, rankRequired: 1 });
    expect(XPCalculator.resolveSkillAdvance(makeActor({ rank: 3, specialty, key }), key, 'trained'))
      .toEqual({ cost: 800, rankRequired: 1 });
  });

  it('flags a saved rank-locked selection in history', () => {
    const actor = makeActor({ rank: 1, key: 'security', purchased: { trained: true } });
    expect(prepareSkill(actor, 'security')).toMatchObject({
      trainedLockReason: 'Requires Rank 3.'
    });
    expect(XPCalculator.calculateXPBreakdown(actor)).toContainEqual({
      category: 'Skill', source: 'security (Trained)', cost: 0, unavailable: true
    });
  });

  it('leaves a tier with no offers unavailable', () => {
    const key = 'lore_forbidden_archeotech';
    const actor = makeActor({ rank: 8, key });
    expect(prepareSkill(actor, key)).toMatchObject({
      costTrain: -1, trainedRankRequired: -1, trainedAvailable: false,
      trainedLockReason: 'No applicable advancement table offers this tier.'
    });
  });

  it('explains missing prior tiers for otherwise eligible advances', () => {
    const key = 'tech_use';
    const actor = makeActor({ rank: 1, key, chapter: ironHands });
    expect(prepareSkill(actor, key)).toMatchObject({
      trainedLockReason: '',
      masteredLockReason: 'Requires the Trained tier.',
      expertLockReason: 'Requires the +10 tier.'
    });
  });
});
