import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import { NecronReanimation } from '../../src/module/helpers/combat/necron-reanimation.mjs';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import { HordeBreakingHelper } from '../../src/module/helpers/combat/horde-breaking.mjs';

const gm = { id: 'gm', isGM: true, isActiveGM: true };
const secondGM = { ...gm, id: 'next-gm' };
const turn = (round, index, combatantId) => ({ round, turn: index, combatantId });
const endedTurn = turn(1, 0, 'marine');
const nextTurn = turn(1, 1, 'other-marine');

function makeActor(file, uuid, { damage = 0, status } = {}) {
  const actor = JSON.parse(readFileSync(new URL(
    `../../src/packs-source/enemies/necron/${file}.json`, import.meta.url
  ), 'utf8'));
  actor.id = 'shared-base-id';
  actor.uuid = uuid;
  actor.statuses = new Set(status ? [status] : []);
  actor.system.wounds.value = damage;
  actor.system.characteristics.tg.value = actor.system.characteristics.tg.base;
  actor.toggleStatusEffect = jest.fn(async (id, { active }) => {
    if (active) actor.statuses.add(id);
    else actor.statuses.delete(id);
  });
  return actor;
}

function combatant(id, actor, defeated = false) {
  return { id, actor, defeated, initiative: 10, flags: {} };
}

function makeCombat(rows, id = 'battle') {
  const combat = {
    id, started: true, settings: { skipDefeated: true },
    combatants: new Map(rows.map(row => [row.id, row])),
    deleteEmbeddedDocuments: jest.fn(async (_type, ids) => {
      for (const id of ids) combat.combatants.delete(id);
    })
  };
  for (const row of rows) row.parent = combat;
  return combat;
}

function writeFields(document, changes) {
  for (const [path, value] of Object.entries(changes)) {
    const keys = path.split('.');
    const field = keys.pop();
    const parent = keys.reduce((object, key) => (object[key] ??= {}), document);
    parent[field] = structuredClone(value);
  }
}

describe('Necron reanimation', () => {
  let originalGame;
  let roll;
  let update;
  let chat;

  beforeEach(() => {
    originalGame = global.game;
    global.game = { ...originalGame, user: gm, users: { activeGM: gm } };
    roll = jest.spyOn(FoundryAdapter, 'evaluateRoll').mockResolvedValue({ total: 25 });
    update = jest.spyOn(FoundryAdapter, 'updateDocument').mockImplementation(async (doc, changes) => writeFields(doc, changes));
    chat = jest.spyOn(FoundryAdapter, 'createChatMessage').mockResolvedValue();
    jest.spyOn(FoundryAdapter, 'getSetting').mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    global.game = originalGame;
  });

  test.each([[25, 'restore'], [26, 'retry'], [54, 'retry'], [55, 'phase-out']])(
    'a roll of %i against 25 results in %s', (roll, outcome) => {
      expect(NecronReanimation.resolveAttempt({ target: 25, roll })).toBe(outcome);
    }
  );

  test.each([
    ['reanimate', 20, 28, 5, 15], ['reanimate', 30, 30, 5, 25], ['reanimate', 3, 3, 5, 0],
    ['regenerate-enemy', 20, 8, 5, 3], ['regenerate-enemy', 20, 1, 5, 0],
    ['regenerate-horde', 70, 20, 5, 10], ['regenerate-horde', 70, 2, 5, 0]
  ])('%s at max %i and damage %i with rating %i results in damage %i', (kind, max, damageTaken, rating, value) => {
    expect(NecronReanimation.getRecoveryUpdate({ max, damageTaken, rating, kind }))
      .toEqual({ 'system.wounds.value': value });
  });

  test('requires a Necron trait and a valid, linked Regeneration rating', () => {
    const warrior = makeActor('necron-warrior', 'warrior');
    const scarab = makeActor('canoptek-scarab-swarm', 'scarab');
    expect(NecronReanimation.getRating(warrior)).toBe(5);
    expect(NecronReanimation.getRating(scarab)).toBe(0);
    const regeneration = warrior.items.find(item => item.flags?.deathwatch?.regenerationRating);
    const fake = { ...regeneration, _sourceId: undefined, _id: 'homemade', system: {} };
    expect(NecronReanimation.getRating({ ...warrior, items: [warrior.items.find(item => item.name === 'Necron'), fake] })).toBe(0);
    expect(NecronReanimation.getRating({ ...warrior, items: [regeneration] })).toBe(0);
    regeneration.flags.deathwatch.regenerationRating = 1.5;
    expect(NecronReanimation.getRating(warrior)).toBe(0);
  });

  test('recognizes copies of compiled actor traits after Foundry assigns new item IDs', () => {
    const warrior = makeActor('necron-warrior', 'warrior');
    for (const item of warrior.items) {
      item.flags ??= {};
      item.flags.deathwatch ??= {};
      item.flags.deathwatch.contentSource = `Compendium.deathwatch.enemies.Actor.${warrior._id}.Item.${item._id}`;
      delete item._sourceId;
      delete item.system.key;
      item._id = 'imported-' + item._id;
      item.name = 'Renamed ' + item.name;
    }
    expect(NecronReanimation.getRating(warrior)).toBe(5);
  });

  test('recognizes shared trait keys on future actors without legacy compendium IDs', () => {
    const actor = { type: 'enemy', items: [
      { type: 'trait', name: 'Relentless Construct', system: { key: 'necron' } },
      { type: 'trait', name: 'Repairs', system: { key: 'regeneration' }, flags: { deathwatch: { regenerationRating: 6 } } }
    ] };
    expect(NecronReanimation.getRating(actor)).toBe(6);
  });

  test('retains recoverable combatants with automation off and leaves the GM in control', async () => {
    FoundryAdapter.getSetting.mockReturnValue(false);
    const warrior = combatant('warrior', makeActor('necron-warrior', 'warrior', { status: 'dead', damage: 22 }));
    const horde = combatant('horde', makeActor('necron-warrior-horde', 'horde', { damage: 30 }));
    const scarab = combatant('scarab', makeActor('canoptek-scarab-swarm', 'scarab', { status: 'dead', damage: 30 }));
    const combat = makeCombat([warrior, horde, scarab]);
    expect([warrior, horde, scarab].map(row => NecronReanimation.shouldRetainCombatant(row))).toEqual([true, true, false]);
    await NecronReanimation.onTurnChange(combat, endedTurn, nextTurn);
    expect(roll).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  test('recovers simultaneous unlinked casualties independently in the event combat', async () => {
    const first = makeActor('necron-warrior', 'Scene.a.Token.first.Actor.shared', { damage: 24, status: 'dead' });
    first.statuses.add('stunned');
    first.system.critical = { value: 4 };
    const second = makeActor('necron-warrior', 'Scene.a.Token.second.Actor.shared', { damage: 12, status: 'unconscious' });
    const horde = makeActor('necron-warrior-horde', 'Scene.a.Token.horde.Actor.shared', { damage: 30, status: 'dead' });
    const healthy = makeActor('necron-warrior', 'healthy');
    const combat = makeCombat([combatant('first', first), combatant('second', second, true),
      combatant('horde', horde), combatant('healthy', healthy)]);
    game.combat = makeCombat([], 'other-battle');
    roll.mockResolvedValueOnce({ total: 25 }).mockResolvedValueOnce({ total: 54 }).mockResolvedValueOnce({ total: 25 });

    await NecronReanimation.onTurnChange(combat, endedTurn, nextTurn);

    expect(roll).toHaveBeenCalledTimes(3);
    expect(first.system.wounds.value).toBe(15);
    expect(first.system.critical).toEqual({ value: 4 });
    expect(first.statuses).toEqual(new Set(['stunned']));
    expect(second.system.wounds.value).toBe(12);
    expect(second.statuses.has('unconscious')).toBe(true);
    expect(horde.system.wounds.value).toBe(25);
    expect(healthy.system.wounds.value).toBe(0);
    expect(combat.combatants.get('first').initiative).toBe(10);
    expect(NecronReanimation.shouldRetainCombatant(combat.combatants.get('second'))).toBe(true);
    expect(chat).toHaveBeenCalledWith(expect.objectContaining({ whisper: [gm.id], content: expect.stringContaining('retry') }));
  });

  test('phases out on three degrees of failure and leaves the scene token', async () => {
    const actor = makeActor('necron-warrior', 'warrior', { damage: 22, status: 'dead' });
    const row = { ...combatant('warrior', actor), token: { delete: jest.fn() } };
    const combat = makeCombat([row]);
    roll.mockResolvedValue({ total: 55 });
    await NecronReanimation.onTurnChange(combat, endedTurn, nextTurn);
    expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledWith('Combatant', ['warrior']);
    expect(NecronReanimation.shouldRetainCombatant(row)).toBe(false);
    expect(row.token.delete).not.toHaveBeenCalled();
    expect(chat).toHaveBeenCalledWith(expect.objectContaining({ content: expect.stringContaining('phases out') }));
  });

  test('still rolls on the next forward turn when phase-outs reduce the turn index', async () => {
    const first = makeActor('necron-warrior', 'first', { damage: 22, status: 'dead' });
    const second = makeActor('necron-warrior', 'second', { damage: 22, status: 'dead' });
    const retrying = makeActor('necron-warrior', 'retrying', { damage: 22, status: 'dead' });
    const combat = makeCombat([combatant('first', first), combatant('second', second), combatant('retrying', retrying)]);
    roll.mockResolvedValueOnce({ total: 55 }).mockResolvedValueOnce({ total: 55 }).mockResolvedValueOnce({ total: 54 });

    await NecronReanimation.onTurnChange(combat, turn(1, 2, 'marine'), turn(1, 3, 'other-marine'));
    await NecronReanimation.onTurnChange(combat, turn(1, 3, 'other-marine'), turn(1, 1, 'other-marine'));
    await NecronReanimation.onTurnChange(combat, turn(1, 1, 'other-marine'), turn(1, 2, 'third-marine'));

    expect(combat.combatants.size).toBe(1);
    expect(roll).toHaveBeenCalledTimes(4);
    expect(retrying.system.wounds.value).toBe(15);
  });

  test('ignores backward and reordered turns, and starting combat only regenerates the incoming actor', async () => {
    const dead = makeActor('necron-warrior', 'dead', { damage: 22, status: 'dead' });
    const alive = makeActor('necron-warrior', 'incoming', { damage: 8 });
    const combat = makeCombat([combatant('dead', dead), combatant('incoming', alive)]);
    await NecronReanimation.onTurnChange(combat, turn(0, null, null), turn(1, 0, 'incoming'));
    await NecronReanimation.onTurnChange(combat, turn(1, 0, 'incoming'), turn(1, 1, 'incoming'));
    await NecronReanimation.onTurnChange(combat, turn(1, 2, 'dead'), turn(1, 1, 'incoming'));
    expect(roll).toHaveBeenCalledTimes(1);
    expect(alive.system.wounds.value).toBe(3);
    expect(dead.system.wounds.value).toBe(22);
  });

  test('serializes rapid round advances with one combatant and checks the regenerated Horde before breaking', async () => {
    const horde = makeActor('necron-warrior-horde', 'horde', { damage: 20 });
    const combat = makeCombat([combatant('horde', horde)]);
    const witnessed = [];
    jest.spyOn(HordeBreakingHelper, 'checkBreaking').mockImplementation(actor => {
      witnessed.push(actor.system.wounds.value);
      return { autoBreaks: false, needsTest: false };
    });
    const first = turn(1, 0, 'horde');
    const second = turn(2, 0, 'horde');
    const third = turn(3, 0, 'horde');
    await Promise.all([
      NecronReanimation.onTurnChange(combat, first, second),
      NecronReanimation.onTurnChange(combat, second, third),
      NecronReanimation.onTurnChange(combat, first, second)
    ]);
    expect(roll).toHaveBeenCalledTimes(2);
    expect(witnessed).toEqual([14, 8]);
    expect(horde.system.wounds.value).toBe(8);
  });

  test('a failed actor write leaves a receipt for the next GM without consuming another roll', async () => {
    const warrior = makeActor('necron-warrior', 'warrior', { status: 'dead', damage: 22 });
    const combat = makeCombat([combatant('warrior', warrior, true)]);
    update.mockImplementation(async (doc, changes) => {
      if (doc === warrior) throw Error('offline');
      writeFields(doc, changes);
    });
    await expect(NecronReanimation.onTurnChange(combat, endedTurn, nextTurn)).rejects.toThrow('offline');
    game.user = secondGM;
    game.users.activeGM = secondGM;
    update.mockImplementation(async (doc, changes) => writeFields(doc, changes));

    await NecronReanimation.onTurnChange(combat, endedTurn, nextTurn);
    await NecronReanimation.onTurnChange(combat, endedTurn, nextTurn);

    expect(roll).toHaveBeenCalledTimes(1);
    expect(warrior.system.wounds.value).toBe(15);
    expect(warrior.statuses.has('dead')).toBe(false);
    expect(combat.combatants.get('warrior').defeated).toBe(false);
  });

  test.each([27, 15])('authority handoff after the receipt respects newer damage of %i', async newerDamage => {
    const warrior = makeActor('necron-warrior', 'warrior', { status: 'dead', damage: 22 });
    const row = combatant('warrior', warrior);
    const combat = makeCombat([row]);
    update.mockImplementationOnce(async (doc, changes) => {
      writeFields(doc, changes);
      game.users.activeGM = secondGM;
    });
    await NecronReanimation.onTurnChange(combat, endedTurn, nextTurn);
    expect(warrior.system.wounds.value).toBe(22);
    warrior.system.wounds.value = newerDamage;
    game.user = secondGM;

    await NecronReanimation.onTurnChange(combat, endedTurn, nextTurn);

    expect(warrior.system.wounds.value).toBe(newerDamage);
    expect(warrior.statuses.has('dead')).toBe(true);
    expect(roll).toHaveBeenCalledTimes(1);
    expect(chat).toHaveBeenCalledWith(expect.objectContaining({ whisper: [secondGM.id], content: expect.stringContaining('GM') }));
  });

  test('clears only the recovery marker on a multi-status critical injury', async () => {
    const warrior = makeActor('necron-warrior', 'warrior', { status: 'unconscious', damage: 19 });
    warrior.statuses.add('stunned');
    const injury = { id: 'critical', active: true, statuses: new Set(['unconscious', 'stunned']), changes: [{ key: 'injury' }] };
    warrior.effects = new Map([[injury.id, injury]]);
    update.mockImplementation(async (doc, changes) => {
      if (doc === injury) {
        injury.statuses = new Set(changes.statuses);
        warrior.statuses = new Set(changes.statuses);
      } else {
        writeFields(doc, changes);
      }
    });
    warrior.toggleStatusEffect.mockResolvedValue();
    const combat = makeCombat([combatant('warrior', warrior, true)]);

    await NecronReanimation.onTurnChange(combat, endedTurn, nextTurn);

    expect(warrior.effects.get(injury.id)).toBe(injury);
    expect(injury.changes).toEqual([{ key: 'injury' }]);
    expect(warrior.statuses).toEqual(new Set(['stunned']));
    expect(warrior.system.wounds.value).toBe(15);
  });

  test('resumes a recovery interrupted after updating wounds and before clearing the defeat marker', async () => {
    const warrior = makeActor('necron-warrior', 'warrior', { status: 'dead', damage: 22 });
    const combat = makeCombat([combatant('warrior', warrior, true)]);
    warrior.toggleStatusEffect.mockRejectedValueOnce(Error('interrupted'));
    await expect(NecronReanimation.onTurnChange(combat, endedTurn, nextTurn)).rejects.toThrow('interrupted');
    expect(warrior.system.wounds.value).toBe(15);
    expect(warrior.statuses.has('dead')).toBe(true);

    await NecronReanimation.onTurnChange(combat, nextTurn, turn(2, 0, 'other-marine'));

    expect(roll).toHaveBeenCalledTimes(1);
    expect(warrior.statuses.has('dead')).toBe(false);
    expect(combat.combatants.get('warrior').defeated).toBe(false);
  });

  test('when no one can advance, leaves the retained combatant available for manual recovery', async () => {
    const warrior = combatant('warrior', makeActor('necron-warrior', 'warrior', { status: 'dead', damage: 21 }), true);
    const combat = makeCombat([warrior]);
    const current = turn(1, 0, warrior.id);
    await NecronReanimation.onTurnChange(combat, current, current);
    expect(NecronReanimation.shouldRetainCombatant(warrior)).toBe(true);
    expect(roll).not.toHaveBeenCalled();
    expect(combat.deleteEmbeddedDocuments).not.toHaveBeenCalled();

    await NecronReanimation.onTurnChange(combat, current, turn(2, null, null));
    expect(warrior.actor.system.wounds.value).toBe(15);
  });
});
