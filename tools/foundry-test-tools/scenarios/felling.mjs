import { readSource } from '../fixtures.mjs';
import { captureMessage, rollWeaponDamage } from '../weapon-damage.mjs';

// Each pair is [Felling rating, expected TB] at Toughness 50.
const targets = [
  { role: 'ordinary', multiplier: 1, cases: [[0, 5], [1, 5]] },
  { role: 'double', multiplier: 2, cases: [[0, 10], [1, 5], [2, 5]] },
  { role: 'triple', multiplier: 3, cases: [[0, 15], [1, 10], [2, 5], [3, 5], [0, 15]] },
  { role: 'quadruple', multiplier: 4, cases: [[1, 15], [2, 10]] },
  { role: 'horde', multiplier: 3 }
];
const positions = [
  { role: 'attacker', name: '[Test] Felling Psyker', column: 2, row: 4 },
  ...targets.map(({ role, multiplier }, index) => ({
    role, name: `[Test] Felling ${role} (TB ${5 * multiplier})`, column: 5, row: 1 + index * 2
  }))
];
const powerName = 'Psychic Felling (2)';
const weaponName = rating => rating ? `Felling (${rating})` : 'Control weapon';

export default {
  id: 'felling',
  title: 'Felling',
  sceneName: '[Test] Felling',
  positions,
  loadSources: () => readSource('Compendium.deathwatch.traits.Item.trt000000000052', 'Item', 'trait', 'Unnatural Toughness'),
  createActors,
  check
};

async function createActors(trait, fixtureFlags) {
  const actors = [];
  for (const { role, name } of positions) {
    const actor = await Actor.create({
      name, type: role === 'horde' ? 'horde' : 'character', flags: fixtureFlags(role),
      system: {
        characteristics: { tg: { base: 50 }, bs: { base: 60 }, wil: { base: 60 } },
        wounds: { base: 50, value: 0 },
        ...(role === 'attacker' && { psyRating: { base: 2 } })
      }
    });
    if (!actor) throw new Error(`Foundry did not create ${name}.`);
    actors.push(actor);
    const target = targets.find(target => target.role === role);
    if (target?.multiplier > 1) {
      const ranks = Array.from({ length: target.multiplier - 1 }, () => foundry.utils.deepClone(trait));
      await actor.createEmbeddedDocuments('Item', ranks);
    }
  }

  const weapons = [0, 1, 2, 3].map(rating => ({
    name: weaponName(rating), type: 'weapon',
    system: {
      class: 'Basic', dmg: '16', dmgType: 'Impact', penetration: '0', range: '30', rof: 'S/-/-', equipped: true,
      attachedQualities: rating ? [{ id: 'felling', value: String(rating) }] : []
    }
  }));
  await actors[0].createEmbeddedDocuments('Item', [...weapons, {
    name: powerName, type: 'psychic-power',
    system: {
      damageFormula: '16', penetrationFormula: '0', damageType: 'Energy', range: '20m', opposed: 'No',
      attachedQualities: [{ id: 'felling', value: '2' }]
    }
  }]);
  return actors;
}

async function check({ scene, actorsByRole }) {
  if (game.users.activeGM?.id !== game.user.id) throw new Error('Run Felling checks as the active GM.');
  const { attacker } = actorsByRole;
  const tokens = {};
  for (const { role, multiplier } of targets) {
    const actor = actorsByRole[role];
    tokens[role] = scene.tokens.find(token => token.actorId === actor.id && token.actorLink);
    if (!tokens[role] || actor.system.wounds.value !== 0 || actor.system.characteristics.tg.mod !== 5 * multiplier) {
      throw new Error(`Reset Felling to restore the ${role} target with TB ${5 * multiplier}.`);
    }
  }

  const root = new URL('../../../systems/deathwatch/module/', import.meta.url);
  const [{ CombatHelper }, { PsychicCombatHelper }, { DamageCardActions }, { DamageCard }] = await Promise.all([
    import(new URL('helpers/combat/combat.mjs', root)),
    import(new URL('helpers/combat/psychic-combat.mjs', root)),
    import(new URL('chat/damage-card-actions.mjs', root)),
    import(new URL('helpers/ui/damage-card.mjs', root))
  ]);
  const visibility = { whisper: [game.user.id], blind: false };
  for (const { role, cases } of targets) {
    if (!cases) continue;
    const targetToken = tokens[role];
    const attacks = cases.map(([rating, tb]) => ({ name: weaponName(rating), rating, tb }));
    if (role === 'triple') attacks.push({ name: powerName, rating: 2, tb: 5 });
    let wounds = 0;
    for (const { name, rating, tb } of attacks) {
      const item = attacker.items.getName(name);
      if (!item) throw new Error(`Reset Felling to restore ${name}.`);
      const options = { targetToken, visibility };
      const card = await captureMessage(name, () => item.type === 'psychic-power'
        ? PsychicCombatHelper._rollPsychicDamage(attacker, item, 1, 60, 1, options)
        : rollWeaponDamage(CombatHelper, attacker, item, options));
      const hits = card.getFlag('deathwatch', 'damageCard')?.hits;
      if (hits?.length !== 1 || hits[0].damage !== 16 || (hits[0].felling ?? 0) !== rating) {
        throw new Error(`${name} should produce one hit for 16 damage with rating ${rating}.`);
      }
      const result = await captureMessage(name, () => DamageCardActions.request(card, 0));
      wounds += 16 - tb;
      if (DamageCardActions.status(card, 0) !== 'applied' || targetToken.actor.system.wounds.value !== wounds
          || !result.content.includes(`TB: ${tb}</em>`)) {
        throw new Error(`${name} against ${role} should show TB ${tb} and leave ${wounds} wounds taken.`);
      }
    }
  }

  const horde = tokens.horde;
  const hits = [0, 1, 2, 0].map(felling => DamageCard.hit({
    damageType: 'Impact', penetration: 0, location: 'Body', felling
  }, new Roll('8').evaluateSync()));
  const batch = await captureMessage('mixed Felling', () => DamageCard.publish(
    attacker, 'Mixed Felling', horde, CombatHelper.getTokenReference(horde), hits, visibility
  ));
  if (horde.actor.system.wounds.value !== 1 || !batch.content.includes('TB 15, 10, 5, 15')) {
    throw new Error('Only Felling (2) should penetrate the Horde. Expected TB 15, 10, 5, 15 and one Magnitude lost.');
  }
  for (const { role, multiplier } of targets) {
    const tg = actorsByRole[role].system.characteristics.tg;
    if (tg.baseMod !== 5 || tg.unnaturalMultiplier !== multiplier || tg.mod !== 5 * multiplier) {
      throw new Error(`Felling changed the prepared Toughness of ${role}.`);
    }
  }
  return ['Weapon and psychic hits passed at T 50. The mixed Horde batch removed one Magnitude.'];
}
