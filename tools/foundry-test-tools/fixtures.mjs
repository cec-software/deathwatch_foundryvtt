const scope = 'deathwatch';
const flag = 'testScenario';

function fixtureFlags(id, role) {
  return { [scope]: { [flag]: { id, role } } };
}

function findFixtures(scenario) {
  const isFixture = document => document.getFlag(scope, flag)?.id === scenario.id;
  return {
    scenes: [...game.scenes.values()].filter(isFixture),
    actors: [...game.actors.values()].filter(isFixture)
  };
}

function isComplete(scenario, scenes, actors) {
  const [scene] = scenes;
  if (scenes.length !== 1 || scene.getFlag(scope, flag).role !== 'scene' || actors.length !== scenario.positions.length) {
    return false;
  }
  const tokens = [...scene.tokens.values()];
  return scenario.positions.every(({ role }) => {
    const matches = actors.filter(actor => actor.getFlag(scope, flag).role === role);
    return matches.length === 1 && tokens.some(token => token.actorId === matches[0].id && token.actorLink);
  });
}

export async function runScenario(scenario, action) {
  if (!['load', 'reset', 'remove', 'check'].includes(action)) return;
  const { scenes, actors } = findFixtures(scenario);
  const hasFixtures = scenes.length > 0 || actors.length > 0;
  const complete = isComplete(scenario, scenes, actors);

  if (action === 'check') {
    if (!scenario.check) return ui.notifications.info('This scenario has manual checks in the test-world guide.');
    if (!complete) return ui.notifications.warn('Load or Reset this scenario before running its checks.');
    const results = await scenario.check({
      scene: scenes[0],
      actorsByRole: Object.fromEntries(actors.map(actor => [actor.getFlag(scope, flag).role, actor]))
    });
    return ui.notifications.info(`${scenario.title} passed. ${results.join(' ')}`, { permanent: true });
  }

  if (action === 'load' && hasFixtures) {
    if (complete) await scenes[0].view();
    else ui.notifications.warn(`The ${scenario.title} fixtures are incomplete or duplicated. Run Reset to rebuild them.`);
    return;
  }
  if (action === 'remove' && !hasFixtures) return ui.notifications.info(`There is no ${scenario.title} scenario to remove.`);
  if (action === 'reset' || action === 'remove') {
    const confirmed = await foundry.applications.api.DialogV2.confirm({
      window: { title: `${action === 'reset' ? 'Reset' : 'Remove'} ${scenario.title}?` },
      content: '<p>This deletes the generated scenes, their contents and encounters, and the test actors. '
        + 'Any changes made to them during the test will be lost.</p>',
      rejectClose: false
    });
    if (!confirmed) return;
  }

  const sources = action === 'remove' ? null : await scenario.loadSources?.();
  if (hasFixtures) await removeFixtures(scenes, actors);
  if (action !== 'remove') {
    const scene = await createScenario(scenario, sources);
    await scene.view();
  }
  ui.notifications.info(action === 'remove' ? `Removed ${scenario.title}.` : `${scenario.title} is ready.`);
}

export async function readSource(uuid, documentName, type, name) {
  const document = await fromUuid(uuid);
  if (document?.documentName !== documentName || document.type !== type) {
    throw new Error(`Missing or invalid compendium entry for ${name} (${uuid}).`);
  }
  const data = document.toObject();
  delete data._id;
  delete data.folder;
  return data;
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

async function createScenario(scenario, sources) {
  const actors = await scenario.createActors(sources, role => fixtureFlags(scenario.id, role));
  const scene = await Scene.create({
    name: scenario.sceneName,
    active: false,
    width: 1000,
    height: 1000,
    grid: { type: CONST.GRID_TYPES.SQUARE, size: 100, distance: 3, units: 'm' },
    tokenVision: false,
    flags: fixtureFlags(scenario.id, 'scene')
  });
  if (!scene) throw new Error('Foundry did not create the test scene.');
  const { sceneX, sceneY, size } = scene.getDimensions();
  const level = scene.firstLevel;
  const tokenData = await Promise.all(scenario.positions.map(async ({ name, column, row }, index) => {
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
  if (tokens.length !== scenario.positions.length) throw new Error('Foundry did not place all the test tokens.');
  return scene;
}
