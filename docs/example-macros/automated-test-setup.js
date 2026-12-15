// Paste this entire file into a Foundry Script Macro in a Deathwatch test world.
const scope = 'deathwatch';
const flag = 'testScenario';
const scenarioId = 'flamer-vs-orks';
const sceneName = '[Test] Flamer vs. Orks';
const running = Symbol.for('deathwatch.automatedTestSetup.running');
const positions = [
  { role: 'marine', name: '[Test] Marine', column: 2, row: 4 },
  { role: 'ork-near', name: '[Test] Ork Boy (Near)', column: 4, row: 4 },
  { role: 'ork-far', name: '[Test] Ork Boy (Far)', column: 6, row: 4 },
  { role: 'ork-control', name: '[Test] Ork Boy (Control)', column: 5, row: 7 }
];

if (game.system.id !== scope || !game.user.isGM) {
  ui.notifications.warn('Run Automated Test Setup as a GM in a Deathwatch world.');
  return;
}
if (globalThis[running]) return;

const { DialogV2 } = foundry.applications.api;
globalThis[running] = true;
try {
  const action = await DialogV2.wait({
    window: { title: 'Automated Test Setup' },
    content: '<p><strong>Flamer vs. Orks</strong></p><p>Load the test scene, reset it to the starting state, or remove it.</p>',
    buttons: [
      { action: 'load', label: 'Load', default: true },
      { action: 'reset', label: 'Reset' },
      { action: 'remove', label: 'Remove' }
    ],
    rejectClose: false
  });
  if (action) await runScenario(action);
} catch (error) {
  ui.notifications.error(`Automated Test Setup: ${error.message} Check the fixtures and retry with Reset or Remove.`);
} finally {
  delete globalThis[running];
}

function fixtureFlags(role) {
  return { [scope]: { [flag]: { id: scenarioId, role } } };
}

function findFixtures() {
  const isFixture = document => document.getFlag(scope, flag)?.id === scenarioId;
  return {
    scenes: [...game.scenes.values()].filter(isFixture),
    actors: [...game.actors.values()].filter(isFixture)
  };
}

function isComplete(scenes, actors) {
  const [scene] = scenes;
  if (scenes.length !== 1 || scene.getFlag(scope, flag).role !== 'scene' || actors.length !== positions.length) {
    return false;
  }
  const tokens = [...scene.tokens.values()];
  return positions.every(({ role }) => {
    const matches = actors.filter(actor => actor.getFlag(scope, flag).role === role);
    return matches.length === 1 && tokens.some(token => token.actorId === matches[0].id && token.actorLink);
  });
}

async function runScenario(action) {
  const { scenes, actors } = findFixtures();
  const hasFixtures = scenes.length > 0 || actors.length > 0;
  if (action === 'load' && hasFixtures) {
    if (isComplete(scenes, actors)) await scenes[0].view();
    else ui.notifications.warn('The Flamer vs. Orks fixtures are incomplete or duplicated. Run Reset to rebuild them.');
    return;
  }
  if (action === 'remove' && !hasFixtures) {
    ui.notifications.info('There is no Flamer vs. Orks scenario to remove.');
    return;
  }
  if (action === 'reset' || action === 'remove') {
    const confirmed = await DialogV2.confirm({
      window: { title: `${action === 'reset' ? 'Reset' : 'Remove'} Flamer vs. Orks?` },
      content: '<p>This deletes the generated scenes, their contents and encounters, and the test actors. '
        + 'Any changes made to them during the test will be lost.</p>',
      rejectClose: false
    });
    if (!confirmed) return;
  }

  const sources = action === 'remove' ? null : await loadSources();
  if (hasFixtures) await removeFixtures(scenes, actors);
  if (sources) {
    const scene = await createScenario(sources);
    await scene.view();
  }
  ui.notifications.info(action === 'remove' ? 'Removed Flamer vs. Orks.' : 'Flamer vs. Orks is ready.');
}

async function readSource(uuid, documentName, type, name) {
  const document = await fromUuid(uuid);
  if (document?.documentName !== documentName || document.type !== type) {
    throw new Error(`Missing or invalid compendium entry for ${name} (${uuid}).`);
  }
  const data = document.toObject();
  delete data._id;
  delete data.folder;
  return data;
}

async function loadSources() {
  const [flamer, fuel, ork] = await Promise.all([
    readSource('Compendium.deathwatch.weapons.Item.flam00000000001', 'Item', 'weapon', 'Astartes Flamer'),
    readSource('Compendium.deathwatch.ammunition.Item.clip00000000013', 'Item', 'ammunition', 'Fuel'),
    readSource('Compendium.deathwatch.enemies.Actor.enmyork000000001', 'Actor', 'enemy', 'Ork Boy')
  ]);
  if (Number(flamer.system.clip) !== 6 || ork.system.wounds.base !== 15) {
    throw new Error('The Astartes Flamer clip or Ork Boy wounds differ from the test baseline.');
  }
  return { flamer, fuel, ork };
}

async function removeFixtures(scenes, actors) {
  const sceneIds = new Set(scenes.map(scene => scene.id));
  const actorIds = new Set(actors.map(actor => actor.id));
  const encounters = [];
  for (const scene of game.scenes.values()) {
    if (sceneIds.has(scene.id)) continue;
    const token = [...scene.tokens.values()].find(document => actorIds.has(document.actorId));
    if (token) throw new Error(`Token "${token.name}" in "${scene.name}" uses a test actor. Remove that reference first.`);
  }
  for (const encounter of game.combats.values()) {
    if (sceneIds.has(encounter.scene?.id)) {
      encounters.push(encounter);
      continue;
    }
    const combatant = [...encounter.combatants.values()].find(document =>
      actorIds.has(document.actorId) || sceneIds.has(document.sceneId));
    if (combatant) {
      throw new Error(`Combatant "${combatant.name}" in another encounter uses the test scene or a test actor. Remove that reference first.`);
    }
  }

  for (const document of [...encounters, ...scenes, ...actors]) {
    if (!await document.delete()) throw new Error(`Foundry did not delete "${document.name}".`);
  }
}

async function createScenario({ flamer, fuel, ork }) {
  const marine = await Actor.create({
    name: positions[0].name,
    type: 'character',
    flags: fixtureFlags('marine'),
    system: { wounds: { base: 20, max: 20, value: 0 }, fatigue: { value: 0 } }
  });
  if (!marine) throw new Error('Foundry did not create the test Marine.');
  fuel.system.capacity = { value: 6, max: 6 };
  flamer.system.equipped = true;
  flamer.system.loadedAmmo = null;
  const equipment = await marine.createEmbeddedDocuments('Item', [flamer, fuel]);
  const weapon = equipment.find(item => item.type === 'weapon');
  const ammo = equipment.find(item => item.type === 'ammunition');
  if (!weapon || !ammo || !await weapon.update({ 'system.loadedAmmo': ammo.id })) {
    throw new Error('Foundry did not equip the Marine with a loaded Flamer.');
  }

  const actors = [marine];
  ork.system.wounds.value = 0;
  for (const { role, name } of positions.slice(1)) {
    const actor = await Actor.create({ ...structuredClone(ork), name, flags: fixtureFlags(role) });
    if (!actor) throw new Error(`Foundry did not create "${name}".`);
    actors.push(actor);
  }

  const scene = await Scene.create({
    name: sceneName,
    active: false,
    width: 1000,
    height: 1000,
    grid: { type: CONST.GRID_TYPES.SQUARE, size: 100, distance: 3, units: 'm' },
    tokenVision: false,
    flags: fixtureFlags('scene')
  });
  if (!scene) throw new Error('Foundry did not create the test scene.');
  const { sceneX, sceneY, size } = scene.getDimensions();
  const level = scene.firstLevel;
  const tokenData = await Promise.all(positions.map(async ({ name, column, row }, index) => {
    const token = await actors[index].getTokenDocument({
      name,
      x: sceneX + column * size,
      y: sceneY + row * size,
      actorLink: true,
      width: 1,
      height: 1,
      ...(level && { level: level.id })
    }, { parent: scene });
    const data = token.toObject();
    delete data._id;
    return data;
  }));
  const tokens = await scene.createEmbeddedDocuments('Token', tokenData);
  if (tokens.length !== positions.length) throw new Error('Foundry did not place all four test tokens.');
  return scene;
}
