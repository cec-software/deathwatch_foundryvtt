import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { openLauncher } from '../../tools/foundry-test-tools/launcher.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';

const scenarioId = 'flamer-vs-orks';

function createWorld() {
  let lastId = 0;
  const writes = [];
  const game = {
    system: { id: 'deathwatch' },
    user: { isGM: true },
    actors: new Map(),
    scenes: new Map(),
    combats: new Map()
  };

  function createDocument(collection, data) {
    if (collection) expect(data._id).toBeUndefined();
    const doc = { ...structuredClone(data), id: String(++lastId) };
    doc.getFlag = (scope, key) => doc.flags?.[scope]?.[key];
    doc.toObject = () => structuredClone({ ...data, _id: doc.id });
    doc.delete = jest.fn(async () => {
      writes.push(['delete', doc.id]);
      if (collection) collection.delete(doc.id);
      return doc;
    });
    doc.update = jest.fn(async changes => {
      writes.push(['update', doc.id]);
      for (const [path, value] of Object.entries(changes)) doc.system[path.slice('system.'.length)] = value;
      return doc;
    });
    if (collection) {
      collection.set(doc.id, doc);
      writes.push(['create', doc.id]);
    }
    return doc;
  }

  const Actor = {
    create: jest.fn(async data => {
      const actor = createDocument(game.actors, data);
      actor.items = new Map();
      actor.getTokenDocument = jest.fn(async (placement, options) => ({
        toObject: () => ({ _id: 'prototype-id', actorId: actor.id, ...placement, parentId: options?.parent.id })
      }));
      actor.createEmbeddedDocuments = jest.fn(async (type, documents) => {
        expect(type).toBe('Item');
        return documents.map(item => createDocument(actor.items, item));
      });
      return actor;
    })
  };
  const Scene = {
    create: jest.fn(async data => {
      const scene = createDocument(game.scenes, data);
      scene.tokens = new Map();
      scene.view = jest.fn(async () => scene);
      scene.getDimensions = () => ({ sceneX: 200, sceneY: 300, size: 100 });
      scene.createEmbeddedDocuments = jest.fn(async (type, documents) => {
        expect(type).toBe('Token');
        return documents.map(token => createDocument(scene.tokens, token));
      });
      return scene;
    })
  };
  const confirm = jest.fn(async () => true);
  const wait = jest.fn();
  const notifications = { warn: jest.fn(), error: jest.fn(), info: jest.fn() };
  const sources = new Map([
    ['Compendium.deathwatch.weapons.Item.flam00000000001',
      { _id: 'flamer-source', type: 'weapon', name: 'Astartes Flamer', system: { clip: '6' } }],
    ['Compendium.deathwatch.ammunition.Item.clip00000000013',
      { _id: 'fuel-source', type: 'ammunition', name: 'Fuel', system: { capacity: { value: 10, max: 10 } } }],
    ['Compendium.deathwatch.enemies.Actor.enmyork000000001',
      { _id: 'ork-source', type: 'enemy', name: 'Ork Boy', system: { wounds: { base: 15, max: 15, value: 0 } } }]
  ]);
  const fromUuid = jest.fn(async uuid => {
    const source = sources.get(uuid);
    return source && {
      documentName: uuid.includes('.Actor.') ? 'Actor' : 'Item',
      type: source.type,
      toObject: () => structuredClone(source)
    };
  });
  const run = async (action, selectedScenario = scenarioId) => {
    wait.mockImplementationOnce(async options => ({
      action: options.buttons.find(button => button.action === action).action,
      scenarioId: selectedScenario
    }));
    const bindings = {
      game, foundry: { applications: { api: { DialogV2: { confirm, wait } } } },
      ui: { notifications }, fromUuid, Actor, Scene, CONST: { GRID_TYPES: { SQUARE: 1 } }
    };
    const previous = Object.getOwnPropertyDescriptors(globalThis);
    Object.assign(globalThis, bindings);
    try {
      await openLauncher();
    } finally {
      for (const key of Object.keys(bindings)) {
        if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
        else delete globalThis[key];
      }
    }
  };
  const addCombat = (scene, combatants = []) => {
    const combat = createDocument(game.combats, { name: 'Encounter', combatants });
    combat.scene = scene;
    return combat;
  };
  return { Actor, Scene, game, run, confirm, wait, notifications, writes, sources, fromUuid, addCombat };
}

test.each([
  ['a non-GM', world => { world.game.user.isGM = false; }],
  ['another game system', world => { world.game.system.id = 'another-system'; }]
])('rejects %s before opening a dialog or writing documents', async (_label, changeWorld) => {
  const world = createWorld();
  changeWorld(world);
  await world.run('load');
  expect(world.wait).not.toHaveBeenCalled();
  expect(world.writes).toEqual([]);
});

test('loads the tagged scene, actors, linked tokens, and loaded fuel without duplicating them on repeat load', async () => {
  const world = createWorld();
  await world.run('load');
  const [scene] = world.game.scenes.values();
  const actors = [...world.game.actors.values()];
  const [marine] = actors;
  expect(world.game.scenes.size).toBe(1);
  expect(scene.active).toBe(false);
  expect(scene.grid).toMatchObject({ distance: 3, type: 1 });
  expect(scene.getFlag('deathwatch', 'testScenario')).toEqual({ id: scenarioId, role: 'scene' });
  expect(actors.map(actor => actor.getFlag('deathwatch', 'testScenario'))).toEqual(
    ['marine', 'ork-near', 'ork-far', 'ork-control'].map(role => ({ id: scenarioId, role }))
  );
  expect(actors.map(actor => actor.system.wounds)).toEqual([20, 15, 15, 15].map(max => ({ base: max, max, value: 0 })));
  expect(marine.system.fatigue.value).toBe(0);
  const positions = [[400, 700], [600, 700], [800, 700], [700, 1000]];
  expect([...scene.tokens.values()]).toEqual(actors.map((actor, index) => expect.objectContaining({
    actorId: actor.id, actorLink: true, x: positions[index][0], y: positions[index][1], parentId: scene.id
  })));
  const items = [...marine.items.values()];
  const fuel = items.find(item => item.type === 'ammunition');
  const flamer = items.find(item => item.type === 'weapon');
  expect(fuel.system.capacity).toEqual({ value: 6, max: 6 });
  expect(flamer.system).toMatchObject({ equipped: true, loadedAmmo: fuel.id });
  expect(world.notifications.error).not.toHaveBeenCalled();
  world.writes.length = 0;
  await world.run('load');
  expect(world.writes).toEqual([]);
  expect(scene.view).toHaveBeenCalledTimes(2);
});

test('places tokens on the initial level of a Foundry v14 scene', async () => {
  const world = createWorld();
  const create = world.Scene.create.getMockImplementation();
  world.Scene.create.mockImplementation(async data => {
    const scene = await create(data);
    scene.firstLevel = { id: 'initial-level' };
    return scene;
  });
  await world.run('load');
  const [scene] = world.game.scenes.values();
  expect([...scene.tokens.values()].map(token => token.level)).toEqual(Array(4).fill('initial-level'));
  expect(scene.view).toHaveBeenCalledTimes(1);
});

test('declining Reset or Remove performs no writes', async () => {
  const world = createWorld();
  await world.run('load');
  world.confirm.mockResolvedValue(false);
  world.writes.length = 0;
  await world.run('reset');
  await world.run('remove');
  expect(world.confirm).toHaveBeenCalledTimes(2);
  expect(world.writes).toEqual([]);
});

test.each([undefined, { type: 'gear' }])('rejects an invalid fuel source before deleting fixtures', async source => {
  const world = createWorld();
  await world.run('load');
  world.sources.set('Compendium.deathwatch.ammunition.Item.clip00000000013', source);
  world.writes.length = 0;
  await world.run('reset');
  expect(world.writes).toEqual([]);
  expect(world.notifications.error).toHaveBeenCalledWith(expect.stringContaining('Fuel'));
});

test('reports interrupted creation, refuses to load its partial fixtures, and recovers on Reset', async () => {
  const world = createWorld();
  world.Scene.create.mockRejectedValueOnce(new Error('Scene write failed'));
  await world.run('load');
  const partial = [...world.game.actors.values()];
  expect(partial.length).toBeGreaterThan(0);
  expect(world.notifications.error).toHaveBeenCalledWith(expect.stringContaining('Scene write failed'));
  world.writes.length = 0;
  await world.run('load');
  expect(world.writes).toEqual([]);
  expect(world.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('Reset'));
  await world.run('reset');
  expect(world.game.scenes.size).toBe(1);
  expect(world.game.actors.size).toBe(4);
  expect(partial.every(actor => actor.delete.mock.calls.length === 1)).toBe(true);
});

test('removes only tagged fixtures and their scene encounter, even without compendium sources', async () => {
  const world = createWorld();
  await world.run('load');
  const [scene] = world.game.scenes.values();
  const [marine] = world.game.actors.values();
  const otherActor = await world.Actor.create({ name: marine.name });
  const otherScene = await world.Scene.create({ name: scene.name });
  const encounter = world.addCombat(scene);
  const otherEncounter = world.addCombat(otherScene);
  world.sources.clear();
  await world.run('remove');
  expect([...world.game.actors.values()]).toEqual([otherActor]);
  expect([...world.game.scenes.values()]).toEqual([otherScene]);
  expect([...world.game.combats.values()]).toEqual([otherEncounter]);
  expect(encounter.delete).toHaveBeenCalledTimes(1);
});

test.each(['token', 'combatant'])('preserves all fixtures if an external %s references a generated actor', async kind => {
  const world = createWorld();
  await world.run('load');
  const [marine] = world.game.actors.values();
  const otherScene = await world.Scene.create({ name: 'Other Scene' });
  if (kind === 'token') {
    await otherScene.createEmbeddedDocuments('Token', [{ name: 'External marine', actorId: marine.id }]);
  } else {
    world.addCombat(otherScene, [{ name: 'External marine', actorId: marine.id }]);
  }
  world.writes.length = 0;
  await world.run('remove');
  expect(world.writes).toEqual([]);
  expect(world.notifications.error).toHaveBeenCalledWith(expect.stringContaining('External marine'));
});

test('reports a deletion failure and can retry without deleting other fixture documents early', async () => {
  const world = createWorld();
  await world.run('load');
  const [scene] = world.game.scenes.values();
  scene.delete.mockRejectedValueOnce(new Error('Scene deletion failed'));
  await world.run('remove');
  expect(world.game.actors.size).toBe(4);
  expect(world.notifications.error).toHaveBeenCalledWith(expect.stringContaining('Scene deletion failed'));
  await world.run('remove');
  expect(world.game.actors.size).toBe(0);
});

test('keeps a second macro invocation from dispatching while the first is pending', async () => {
  const world = createWorld();
  const first = world.run('load');
  await world.run('load');
  await first;
  expect(world.wait).toHaveBeenCalledTimes(1);
  expect(world.game.scenes.size).toBe(1);
  expect(world.game.actors.size).toBe(4);
});

test('the launcher loads Righteous Fury alongside Flamer vs. Orks and removes only the selected scenario', async () => {
  const world = createWorld();
  await world.run('load');
  await world.run('load', 'righteous-fury');
  expect([...world.game.scenes.values()].map(scene => scene.getFlag('deathwatch', 'testScenario').id))
    .toEqual(['flamer-vs-orks', 'righteous-fury']);
  expect(world.game.actors.size).toBe(6);
  await world.run('remove', 'righteous-fury');
  expect([...world.game.scenes.values()].map(scene => scene.getFlag('deathwatch', 'testScenario').id))
    .toEqual(['flamer-vs-orks']);
  expect(world.game.actors.size).toBe(4);
});

test('the Toxic scenario loads a Marine and fixed weapon and psychic attack profiles', async () => {
  const world = createWorld();
  await world.run('load', 'toxic-toughness-prompts');

  const [scene] = world.game.scenes.values();
  const [attacker, marine] = world.game.actors.values();
  expect(scene.name).toBe('[Test] Toxic Toughness Prompts');
  expect([...scene.tokens.values()].map(token => [token.actorId, token.actorLink]))
    .toEqual([[attacker.id, true], [marine.id, true]]);
  expect(marine.system.characteristics.tg.base).toBe(50);
  expect([...attacker.items.values()].map(item => [
    item.type, item.system.dmg ?? item.system.damageFormula, item.system.attachedQualities[0]
  ])).toEqual([
    ['weapon', '8', { id: 'toxic' }],
    ['weapon', '8', { id: 'toxic', formula: '2d10' }],
    ['weapon', '7', { id: 'toxic', value: '2' }],
    ['weapon', '5', { id: 'toxic' }],
    ['psychic-power', '8', { id: 'toxic', value: '4' }]
  ]);
  expect(world.notifications.error).not.toHaveBeenCalled();
});

test('Run Checks requires loaded fixtures for the selected scenario', async () => {
  const world = createWorld();
  await world.run('load');
  world.writes.length = 0;
  await world.run('check', 'righteous-fury');
  expect(world.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('Load or Reset'));
  expect(world.writes).toEqual([]);
});

test('Devastating loads linked targets in both modes and resets only its own fixtures', async () => {
  const world = createWorld();
  await world.run('load');
  const [otherScene] = world.game.scenes.values();
  const id = 'devastating';
  await world.run('load', id);

  const scene = [...world.game.scenes.values()].find(doc => doc.getFlag('deathwatch', 'testScenario').id === id);
  const fixtures = [...world.game.actors.values()].filter(doc => doc.getFlag('deathwatch', 'testScenario').id === id);
  const [attacker, horde, squad, solo] = fixtures;
  expect([...scene.tokens.values()].map(token => [token.actorId, token.actorLink]))
    .toEqual(fixtures.map(actor => [actor.id, true]));
  expect(horde).toMatchObject({ type: 'horde', system: { wounds: { base: 20, value: 0 } } });
  expect([squad.system.mode, solo.system.mode]).toEqual(['squad', 'solo']);
  expect([horde, squad, solo].map(actor => actor.system.characteristics.tg.base)).toEqual([50, 50, 50]);
  const weapons = [...attacker.items.values()];
  expect(weapons.map(weapon => weapon.system.dmg)).toEqual(['3', '8']);
  for (const weapon of weapons) {
    expect(weapon.system.attachedQualities).toEqual([{ id: 'devastating', value: '2' }]);
    expect(weapon.system.modifiers[0]).toMatchObject({ effectType: 'magnitude-bonus-damage', modifier: '1', enabled: true });
  }

  await world.run('reset', id);
  expect(world.game.scenes.get(otherScene.id)).toBe(otherScene);
  expect(world.game.scenes.has(scene.id)).toBe(false);
  expect(world.game.actors.size).toBe(8);
  expect(world.notifications.error).not.toHaveBeenCalled();
});

test('Jamming and Unjam creates and resets a PC with three ready-to-fire bolt feeds', async () => {
  const world = createWorld();
  for (const [pack, file] of [
    ['weapons', 'imperial/bolt/bolter-godwyn'],
    ['weapons', 'imperial/bolt/bolter-heavy'],
    ['ammunition', 'clip-bolter'],
    ['ammunition', 'clip-kraken'],
    ['ammunition', 'clip-backpack-bolt'],
    ['weapon-upgrades', 'fire-selector']
  ]) {
    const source = JSON.parse(readFileSync(new URL(`../../src/packs-source/${pack}/${file}.json`, import.meta.url)));
    world.sources.set(`Compendium.deathwatch.${pack}.Item.${source._id}`, source);
  }
  const id = 'jamming-and-unjam';
  await world.run('load', id);
  const getMarine = () => [...world.game.actors.values()].find(actor => actor.type === 'character');
  const marine = getMarine();
  expect(marine.system.characteristics.bs.base).toBe(50);
  const weapons = [...marine.items.values()].filter(item => item.type === 'weapon');
  const [magazine, selector, backpack] = weapons;
  expect(weapons.map(weapon => marine.items.get(weapon.system.loadedAmmo)?.system.capacity.value)).toEqual([28, 28, 250]);
  expect(new Set(weapons.map(weapon => weapon.system.loadedAmmo)).size).toBe(3);
  for (const weapon of weapons) {
    expect(weapon.system.equipped).toBe(true);
    expect(weapon.system.attachedQualities.map(({ id }) => id)).toEqual(['tearing', 'unreliable']);
    expect(CombatDialogHelper.validateWeaponForAttack(weapon, marine)).toEqual({ valid: true });
  }
  expect(CombatDialogHelper.validateRofOption(2, backpack, marine)).toEqual({ valid: true });
  expect(selector.system.fireSelectorAmmoIds.map(ammoId => marine.items.get(ammoId).name)).toEqual([
    'Bolter Rounds', 'Kraken Rounds'
  ]);
  const [scene] = world.game.scenes.values();
  expect(scene.tokens.size).toBe(2);
  await world.run('check', id);
  expect(world.notifications.info).toHaveBeenCalledWith(expect.stringContaining('Jamming and Unjam passed'), { permanent: true });
  expect(world.notifications.error).not.toHaveBeenCalled();

  marine.items.get(magazine.system.loadedAmmo).system.capacity.value = 0;
  await world.run('load', id);
  expect(getMarine()).toBe(marine);
  await world.run('reset', id);
  const resetMarine = getMarine();
  const resetWeapon = [...resetMarine.items.values()].find(item => item.name === magazine.name);
  expect(resetMarine).not.toBe(marine);
  expect(resetMarine.items.get(resetWeapon.system.loadedAmmo).system.capacity.value).toBe(28);
  expect(resetWeapon.system.attachedQualities).toContainEqual({ id: 'unreliable' });
});

test('Righteous Fury uses a PC and Reset replaces a legacy NPC attacker', async () => {
  const world = createWorld();
  const attacker = () => [...world.game.actors.values()].find(actor =>
    actor.getFlag('deathwatch', 'testScenario')?.role === 'attacker');
  await world.run('load', 'righteous-fury');
  const legacy = attacker();
  expect(legacy.type).toBe('character');
  legacy.type = 'npc';
  await world.run('check', 'righteous-fury');
  expect(world.notifications.error).toHaveBeenCalledWith(expect.stringContaining('Reset Righteous Fury'));
  await world.run('reset', 'righteous-fury');
  expect(attacker()).toMatchObject({ type: 'character' });
  expect(legacy.delete).toHaveBeenCalledTimes(1);
});

test('Necron Reanimation Protocols loads current compendium profiles and resets its fixtures', async () => {
  const world = createWorld();
  for (const file of ['necron-warrior', 'necron-warrior-horde', 'canoptek-scarab-swarm']) {
    const source = JSON.parse(readFileSync(new URL(`../../src/packs-source/enemies/necron/${file}.json`, import.meta.url)));
    world.sources.set(`Compendium.deathwatch.enemies.Actor.${source._id}`, source);
  }
  const id = 'necron-reanimation';
  await world.run('load', id);
  expect(world.notifications.error).not.toHaveBeenCalled();
  const [scene] = world.game.scenes.values();
  const actors = [...world.game.actors.values()];
  expect(scene.getFlag('deathwatch', 'testScenario')).toEqual({ id, role: 'scene' });
  expect(actors.map(actor => [actor.getFlag('deathwatch', 'testScenario').role, actor.type, actor.system.wounds.base])).toEqual([
    ['marine', 'character', 20], ['warrior', 'enemy', 20], ['retry', 'enemy', 20],
    ['horde', 'horde', 30], ['scarabs', 'horde', 30], ['observer', 'character', 20]
  ]);
  expect(actors.slice(1, 5).map(actor => actor.img)).toEqual([
    'systems/deathwatch/icons/enemies/necron/necron-warrior.webp',
    'systems/deathwatch/icons/enemies/necron/necron-warrior.webp',
    'systems/deathwatch/icons/enemies/necron/necron-warrior-horde.webp',
    'systems/deathwatch/icons/enemies/necron/canoptek-scarab-swarm.webp'
  ]);
  expect([...scene.tokens.values()].map(token => token.actorId)).toEqual(actors.map(actor => actor.id));
  const encounter = world.addCombat(scene);
  await world.run('reset', id);
  expect(encounter.delete).toHaveBeenCalledTimes(1);
  expect(world.game.actors.size).toBe(6);
  expect(actors.every(actor => actor.delete.mock.calls.length === 1)).toBe(true);
});
