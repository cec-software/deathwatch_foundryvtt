import { captureMessage, rollWeaponDamage } from '../weapon-damage.mjs';

const positions = [
  { role: 'attacker', name: '[Test] Devastating Attacker', column: 2, row: 4 },
  { role: 'horde', name: '[Test] Devastating Target Horde', column: 5, row: 3 },
  { role: 'squad', name: '[Test] Squad Mode Marine', column: 5, row: 5 },
  { role: 'solo', name: '[Test] Solo Mode Marine', column: 5, row: 7 }
];

const profiles = [
  { name: 'Devastating (2) — Absorbed', damage: 3, magnitudeLost: 2, outcome: 'Absorbed' },
  { name: 'Devastating (2) — Penetrating', damage: 8, magnitudeLost: 4, outcome: 'Penetrated' }
];

export default {
  id: 'devastating',
  title: 'Devastating',
  sceneName: '[Test] Devastating',
  positions,
  createActors,
  check
};

async function createActors(_sources, fixtureFlags) {
  const actors = [];
  for (const { role, name } of positions) {
    const actor = await Actor.create({
      name,
      type: role === 'horde' ? 'horde' : 'character',
      flags: fixtureFlags(role),
      system: {
        characteristics: { bs: { base: 60 }, tg: { base: 50 } },
        wounds: { base: 20, value: 0 },
        ...(role !== 'horde' && { mode: role === 'squad' ? 'squad' : 'solo' })
      }
    });
    if (!actor) throw new Error(`Foundry did not create ${name}.`);
    actors.push(actor);
  }

  const [attacker] = actors;
  const items = await attacker.createEmbeddedDocuments('Item', profiles.map(({ name, damage }) => ({
    name,
    type: 'weapon',
    system: {
      class: 'Basic', dmg: String(damage), dmgType: 'Impact', penetration: '0',
      range: '30', rof: 'S/-/-', equipped: true,
      attachedQualities: [{ id: 'devastating', value: '2' }],
      modifiers: [{
        name: 'Test penetration-gated Magnitude bonus', type: 'equipment',
        effectType: 'magnitude-bonus-damage', modifier: '1', enabled: true
      }]
    }
  })));
  if (items.length !== profiles.length) throw new Error('Foundry did not create both Devastating test weapons.');
  return actors;
}

async function check({ scene, actorsByRole: { attacker, horde, squad, solo } }) {
  if (game.users.activeGM?.id !== game.user.id) throw new Error('Run Devastating checks as the active GM.');
  if ([horde, squad, solo].some(actor => actor.system.wounds.value !== 0)
      || horde.system.wounds.max !== 20 || squad.system.mode !== 'squad' || solo.system.mode !== 'solo') {
    throw new Error('Reset Devastating to restore the starting Magnitude, Wounds, and modes.');
  }
  const tokenFor = actor => scene.tokens.find(token => token.actorId === actor.id && token.actorLink);
  const targets = [horde, squad, solo].map(tokenFor);
  const weapons = profiles.map(profile => attacker.items.find(item => item.name === profile.name));
  if (targets.some(token => !token) || weapons.some(weapon => !weapon)) {
    throw new Error('Reset Devastating to restore the linked targets and test weapons.');
  }
  const [hordeToken, squadToken, soloToken] = targets;
  const systemRoot = new URL('../../../systems/deathwatch/module/', import.meta.url);
  const [{ CombatHelper }, { DamageCardActions }] = await Promise.all([
    import(new URL('helpers/combat/combat.mjs', systemRoot)),
    import(new URL('chat/damage-card-actions.mjs', systemRoot))
  ]);

  const visibility = { whisper: [game.user.id], blind: false };
  const roll = (weapon, targetToken) => captureMessage(weapon.name, () =>
    rollWeaponDamage(CombatHelper, attacker, weapon, { targetToken, visibility }));

  let expectedLoss = 0;
  for (const [index, profile] of profiles.entries()) {
    const card = await roll(weapons[index], hordeToken);
    expectedLoss += profile.magnitudeLost;
    if (hordeToken.actor.system.wounds.value !== expectedLoss
        || !card.content.includes(`Loses ${profile.magnitudeLost} Magnitude`)
        || !card.content.includes(`${profile.outcome} · Devastating +2 Magnitude damage`)) {
      throw new Error(`${profile.name} should remove ${profile.magnitudeLost} Magnitude and show ${profile.outcome}.`);
    }
  }

  const cohesionState = () => JSON.stringify([
    game.settings.get('deathwatch', 'cohesion'),
    game.settings.get('deathwatch', 'cohesionDamageThisRound')
  ]);
  const startingCohesion = cohesionState();
  const notice = 'Devastating: 1 Cohesion damage (apply manually)';
  for (const [token, expectsNotice] of [[squadToken, true], [soloToken, false]]) {
    const card = await roll(weapons[0], token);
    const hits = card.getFlag('deathwatch', 'damageCard')?.hits;
    if (hits?.length !== 1 || hits[0].damage !== profiles[0].damage || card.content.includes(notice) !== expectsNotice) {
      throw new Error(`${token.name} did not show the expected Devastating damage card.`);
    }
    await captureMessage(token.name, () => DamageCardActions.request(card, 0));
    if (DamageCardActions.status(card, 0) !== 'applied' || token.actor.system.wounds.value !== 0) {
      throw new Error(`${token.name} should absorb the applied hit and take zero Wounds.`);
    }
    if (cohesionState() !== startingCohesion) {
      throw new Error('Devastating should leave the Cohesion pool and round tracker untouched.');
    }
  }

  return [
    'The absorbed hit removed 2 Magnitude and the penetrating hit removed 4, leaving 14.',
    'Only the Squad Mode card showed the manual Cohesion point. Both Marines took zero Wounds and Cohesion stayed untouched.'
  ];
}
