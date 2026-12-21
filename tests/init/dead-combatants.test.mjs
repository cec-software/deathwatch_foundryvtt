import { jest } from '@jest/globals';
import { InitHooks } from '../../src/module/init/hooks.mjs';

describe('Dead combatant removal', () => {
  let hooks, actor, effect, combat;

  beforeEach(() => {
    hooks = new Map();
    global.Hooks = { on: (name, callback) => hooks.set(name, callback) };
    global.CONFIG = { specialStatusEffects: { DEFEATED: 'dead' } };
    game.user.isActiveGM = true;

    actor = { id: 'enemy', uuid: 'Scene.scene.Token.dead.Actor.enemy', documentName: 'Actor', statuses: new Set(['dead']) };
    effect = { parent: actor, active: true, statuses: new Set(['dead']) };
    combat = {
      started: true,
      combatants: [
        { id: 'dead-combatant', actor },
        { id: 'living-combatant', actor: { id: actor.id, uuid: 'Scene.scene.Token.living.Actor.enemy' } }
      ],
      deleteEmbeddedDocuments: jest.fn(async (_type, ids) => {
        await Promise.resolve();
        combat.combatants = combat.combatants.filter(combatant => !ids.includes(combatant.id));
      })
    };
    game.combats = [combat];
    InitHooks._registerActiveEffectHooks();
  });

  it('removes only the affected token when a player applies Dead during combat', async () => {
    await hooks.get('createActiveEffect')(effect, {}, 'player');

    expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledWith('Combatant', ['dead-combatant']);
    expect(combat.combatants.map(entry => entry.id)).toEqual(['living-combatant']);
  });

  it('removes a combatant when an existing Dead effect is enabled', async () => {
    await hooks.get('updateActiveEffect')(effect, { disabled: false });

    expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledWith('Combatant', ['dead-combatant']);
  });

  it('handles overlapping Dead effects without deleting the same combatant twice', async () => {
    const create = hooks.get('createActiveEffect');
    await Promise.all([create(effect), create(effect)]);

    expect(combat.deleteEmbeddedDocuments).toHaveBeenCalledTimes(1);
  });

  it.each(['dead', 'unconscious'])('retains a rated Necron with %s and skips its turn', async status => {
    actor.type = 'enemy';
    actor.items = [
      { type: 'trait', _sourceId: 'trtnecro00000001' },
      { type: 'trait', _sourceId: 'trt000000000031', flags: { deathwatch: { regenerationRating: 5 } } }
    ];
    actor.system = { wounds: { max: 20, value: 14 } };
    actor.statuses = new Set([status]);
    effect.statuses = actor.statuses;
    const [row] = combat.combatants;
    row.parent = combat;
    row.update = jest.fn();
    row.isDefeated = status === 'dead';

    await hooks.get('createActiveEffect')(effect);

    expect(combat.deleteEmbeddedDocuments).not.toHaveBeenCalled();
    if (status === 'unconscious') expect(row.update).toHaveBeenCalledWith({ defeated: true });
    else expect(row.update).not.toHaveBeenCalled();
  });

  it.each([
    ['combat has not started', () => { combat.started = false; }],
    ['the client is not the active GM', () => { game.user.isActiveGM = false; }],
    ['the effect is disabled', () => { effect.active = false; }],
    ['the effect is Broken', () => { effect.statuses = new Set(['broken']); }]
  ])('keeps the combatant when %s', async (_label, setup) => {
    setup();
    await hooks.get('createActiveEffect')(effect);

    expect(combat.deleteEmbeddedDocuments).not.toHaveBeenCalled();
  });
});
