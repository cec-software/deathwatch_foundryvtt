import { readSource } from '../fixtures.mjs';

const positions = [
  { role: 'marine', name: '[Test] Reanimation Marine', column: 2, row: 4 },
  { role: 'warrior', name: '[Test] Necron Warrior', column: 4, row: 3, source: 'warrior' },
  { role: 'retry', name: '[Test] Necron Warrior (Retry)', column: 4, row: 5, source: 'warrior' },
  { role: 'horde', name: '[Test] Necron Warrior Horde', column: 6, row: 3, source: 'horde' },
  { role: 'scarabs', name: '[Test] Canoptek Scarab Swarm', column: 6, row: 5, source: 'scarabs' },
  { role: 'observer', name: '[Test] Reanimation Observer', column: 2, row: 6 }
];

export default {
  id: 'necron-reanimation',
  title: 'Necron Reanimation Protocols',
  sceneName: '[Test] Necron Reanimation Protocols',
  positions,
  loadSources,
  createActors,
  check
};

async function loadSources() {
  const [warrior, horde, scarabs] = await Promise.all([
    readSource('Compendium.deathwatch.enemies.Actor.enmynecr00000001', 'Actor', 'enemy', 'Necron Warrior'),
    readSource('Compendium.deathwatch.enemies.Actor.hordnecr00000001', 'Actor', 'horde', 'Necron Warrior Horde'),
    readSource('Compendium.deathwatch.enemies.Actor.hordnecr00000002', 'Actor', 'horde', 'Canoptek Scarab Swarm')
  ]);
  return { warrior, horde, scarabs };
}

async function createActors(sources, fixtureFlags) {
  const actors = [];
  for (const { role, name, source } of positions) {
    const data = source ? structuredClone(sources[source]) : {
      type: 'character',
      system: { characteristics: { bs: { base: 50 } }, wounds: { base: 20, value: 0 } },
      items: role === 'marine' ? [{
        name: '[Test] Reanimation Gun', type: 'weapon',
        system: { class: 'Basic', dmg: '1d10+30', dmgType: 'Energy', penetration: 15, rof: 'S/3/5', equipped: true }
      }] : []
    };
    const flags = fixtureFlags(role);
    const actor = await Actor.create({
      ...data, name,
      flags: { ...data.flags, deathwatch: { ...data.flags?.deathwatch, ...flags.deathwatch } }
    });
    if (!actor) throw new Error(`Foundry did not create ${name}.`);
    actors.push(actor);
  }
  return actors;
}

function expectValue(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label}: expected ${expected}, got ${actual}.`);
}

async function waitFor(predicate, label) {
  // Foundry dispatches the turn and effect hooks without awaiting their document writes.
  const deadline = Date.now() + 10000;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

async function advance(combat, adapter, rolls, finished) {
  const evaluateRoll = adapter.evaluateRoll;
  const remaining = [...rolls];
  try {
    adapter.evaluateRoll = function (formula, ...args) {
      if (formula !== '1d100') return evaluateRoll.call(this, formula, ...args);
      const total = remaining.shift();
      if (total === undefined) throw new Error('The scenario received an unexpected d100 roll.');
      return Promise.resolve({ total });
    };
    await combat.nextTurn();
    await waitFor(finished, 'the scripted recovery result');
    expectValue(remaining.length, 0, 'Unused recovery rolls');
  } finally {
    adapter.evaluateRoll = evaluateRoll;
  }
}

async function check({ scene, actorsByRole }) {
  if (game.users.activeGM?.id !== game.user.id) throw new Error('Run Necron Reanimation checks as the active GM.');
  if ([...game.combats.values()].some(combat => combat.scene?.id === scene.id)) {
    throw new Error('Reset Necron Reanimation before running its checks again.');
  }
  const defeated = CONFIG.specialStatusEffects.DEFEATED;
  const tokens = Object.fromEntries(positions.map(({ role }) => {
    const actor = actorsByRole[role];
    const matches = [...scene.tokens.values()].filter(token => token.actorId === actor.id && token.actorLink);
    if (matches.length !== 1 || actor.system.wounds.value !== 0 || actor.statuses.has(defeated) || actor.statuses.has('unconscious')) {
      throw new Error(`Reset Necron Reanimation to restore ${actor.name} and its token.`);
    }
    return [role, matches[0]];
  }));

  const systemRoot = new URL('../../../systems/deathwatch/module/', import.meta.url);
  const [{ FoundryAdapter }, { NECRON_REANIMATION_SETTING, NecronReanimation }, { DamageCard }, { DamageCardActions }] = await Promise.all([
    import(new URL('helpers/foundry-adapter.mjs', systemRoot)),
    import(new URL('helpers/combat/necron-reanimation.mjs', systemRoot)),
    import(new URL('helpers/ui/damage-card.mjs', systemRoot)),
    import(new URL('chat/damage-card-actions.mjs', systemRoot))
  ]);
  if (!game.settings.get('deathwatch', NECRON_REANIMATION_SETTING)) {
    throw new Error('Enable Automate Necron Reanimation in Deathwatch world settings before running checks.');
  }
  if (!foundry.documents.collections.CombatEncounters.settings.skipDefeated) {
    throw new Error('Enable Skip Defeated in Combat Tracker settings before running checks.');
  }
  for (const [role, rating] of Object.entries({ warrior: 5, retry: 5, horde: 5, scarabs: 0 })) {
    expectValue(NecronReanimation.getRating(actorsByRole[role]), rating, `${role} recovery rating`);
  }

  const combat = await Combat.create({ scene: scene.id, active: false });
  if (!combat) throw new Error('Foundry did not create the test encounter.');
  const initiatives = Object.fromEntries(positions.map(({ role }, index) => [role, 60 - 10 * index]));
  const rows = await combat.createEmbeddedDocuments('Combatant', positions.map(({ role }) => ({
    actorId: actorsByRole[role].id, sceneId: scene.id, tokenId: tokens[role].id, initiative: initiatives[role]
  })));
  expectValue(rows.length, positions.length, 'Created combatants');
  const idsByToken = new Map(rows.map(row => [row.tokenId, row.id]));
  const ids = Object.fromEntries(positions.map(({ role }) => [role, idsByToken.get(tokens[role].id)]));
  const row = role => combat.combatants.get(ids[role]);
  const receipt = (role, attempt = 'reanimate') => row(role)?.getFlag('deathwatch', 'reanimation')?.[attempt];
  const remaining = role => actorsByRole[role].system.wounds.max - actorsByRole[role].system.wounds.value;

  await combat.startCombat();
  expectValue(combat.current.combatantId, ids.marine, 'Opening turn');
  const hit = DamageCard.hit({ location: 'Body', damageType: 'Energy', penetration: 25 },
    await new Roll('60').evaluate({ allowInteractive: false }));
  const visibility = { whisper: [game.user.id], blind: false };
  for (const role of ['warrior', 'retry', 'horde', 'scarabs']) {
    const token = tokens[role];
    const actor = actorsByRole[role];
    const horde = actor.type === 'horde';
    const hits = Array.from({ length: horde ? actor.system.wounds.max : 1 }, () => hit);
    const damage = await DamageCard.publish(actorsByRole.marine, '[Test] Reanimation damage', token,
      { sceneId: scene.id, tokenId: token.id }, hits, visibility);
    if (!horde) {
      await DamageCardActions.request(damage, 0);
      expectValue(DamageCardActions.status(damage, 0), 'applied', `${role} damage card`);
      expectValue(remaining(role) < 0, true, `${role} took critical damage`);
      // The GM adjudicates the fatal critical and applies the ordinary defeat condition.
      await actor.toggleStatusEffect(defeated, { active: true });
    } else {
      expectValue(remaining(role), 0, `${role} destroyed Magnitude`);
    }
  }

  await waitFor(() => !row('scarabs'), 'ordinary Scarab removal');
  expectValue(scene.tokens.has(tokens.scarabs.id), true, 'Destroyed Scarab token remains on the scene');
  const recoverable = new Map([['warrior', 25], ['retry', 54], ['horde', 25]]);
  for (const role of recoverable.keys()) expectValue(row(role)?.isDefeated, true, `${role} retained and defeated`);
  // Use the encounter's actual embedded collection order for simultaneous attempts.
  const rollsById = new Map([...recoverable].map(([role, total]) => [ids[role], total]));
  const rolls = [...combat.combatants.keys()].filter(id => rollsById.has(id)).map(id => rollsById.get(id));
  await advance(combat, FoundryAdapter, rolls, () => [...recoverable.keys()].every(role => receipt(role)?.complete));
  expectValue(combat.current.combatantId, ids.observer, 'Skip Defeated target');
  for (const role of ['warrior', 'horde']) {
    expectValue(receipt(role)?.outcome, 'restore', `${role} reanimation result`);
    expectValue(remaining(role), 5, `${role} restored Wounds or Magnitude`);
    expectValue(row(role)?.isDefeated, false, `${role} cleared defeat`);
    expectValue(row(role)?.initiative, initiatives[role], `${role} initiative`);
  }
  expectValue(receipt('retry')?.outcome, 'retry', 'Failed reanimation result');
  expectValue(row('retry')?.isDefeated, true, 'Retry remains defeated');

  const retryRow = row('retry');
  await advance(combat, FoundryAdapter, [55], () => !row('retry'));
  expectValue(retryRow.getFlag('deathwatch', 'reanimation')?.reanimate?.outcome, 'phase-out', 'Second reanimation result');
  expectValue(scene.tokens.has(tokens.retry.id), true, 'Phased-out token remains on the scene');
  expectValue(combat.current.combatantId, ids.marine, 'Next round opening turn');

  await advance(combat, FoundryAdapter, [45], () => receipt('warrior', 'regenerate')?.complete);
  expectValue(combat.current.combatantId, ids.warrior, 'Restored Warrior takes its turn');
  expectValue(remaining('warrior'), 10, 'Warrior Wounds after start-of-turn Regeneration');
  return ['Warrior and Horde returned at 5 Wounds or Magnitude with initiative intact.',
    'The second Warrior retried, phased out, and kept its token. The Scarabs were removed from the tracker.',
    'The restored Warrior regenerated to 10 Wounds at the start of its turn.'];
}
