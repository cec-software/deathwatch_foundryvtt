const positions = [
  { role: 'attacker', name: '[Test] Toxic Attacker', column: 2, row: 4 },
  { role: 'marine', name: '[Test] Toxic Target Marine', column: 5, row: 4 }
];

const cases = [
  { name: 'Unrated Toxic', quality: { id: 'toxic' }, damage: 8, type: 'Impact', wounds: 3, modifier: '−15', failure: '1d10 Impact' },
  { name: 'Toxic (2d10)', quality: { id: 'toxic', formula: '2d10' }, damage: 8, type: 'Impact', wounds: 3, modifier: '−15', failure: '2d10 Impact' },
  { name: 'Plague Sword (test profile)', quality: { id: 'toxic', value: '2' }, damage: 7, type: 'Rending', wounds: 2, modifier: '−20', failure: '1d10 Rending' },
  { name: 'Absorbed Toxic', quality: { id: 'toxic' }, damage: 5, type: 'Impact', wounds: 0 },
  { name: 'Nurgle’s Rot (test profile)', quality: { id: 'toxic', value: '4' }, damage: 8, type: 'Energy', wounds: 3, modifier: '−40', failure: '1d10 Energy', psychic: true }
];

export default {
  id: 'toxic-toughness-prompts',
  title: 'Toxic Toughness Prompts',
  sceneName: '[Test] Toxic Toughness Prompts',
  positions,
  createActors,
  check
};

async function createActors(_sources, fixtureFlags) {
  const attacker = await Actor.create({
    name: positions[0].name,
    type: 'character',
    flags: fixtureFlags('attacker'),
    system: { characteristics: { bs: { base: 60 }, wil: { base: 60 } }, psyRating: { base: 2 }, wounds: { base: 20, value: 0 } }
  });
  const marine = await Actor.create({
    name: positions[1].name,
    type: 'character',
    flags: fixtureFlags('marine'),
    system: { characteristics: { tg: { base: 50 } }, wounds: { base: 30, value: 0 } }
  });
  if (!attacker || !marine) throw new Error('Foundry did not create both Toxic test actors.');

  const items = await attacker.createEmbeddedDocuments('Item', cases.map(test => {
    const attachedQualities = [{ ...test.quality }];
    return test.psychic ? {
      name: test.name, type: 'psychic-power',
      system: { damageFormula: String(test.damage), penetrationFormula: '0', damageType: test.type, range: '20m', opposed: 'No', attachedQualities }
    } : {
      name: test.name, type: 'weapon',
      system: { class: 'Basic', dmg: String(test.damage), dmgType: test.type, penetration: '0', range: '30', rof: 'S/-/-', equipped: true, attachedQualities }
    };
  }));
  if (items.length !== cases.length) throw new Error('Foundry did not create all Toxic test attacks.');
  return [attacker, marine];
}

async function check({ scene, actorsByRole: { attacker, marine } }) {
  if (game.users.activeGM?.id !== game.user.id) throw new Error('Run Toxic checks as the active GM.');
  if (marine.system.wounds.value !== 0) throw new Error('Reset Toxic Toughness Prompts to restore the target before running checks.');
  const targetToken = scene.tokens.find(token => token.actorId === marine.id && token.actorLink);
  if (!targetToken) throw new Error('Reset Toxic Toughness Prompts to restore the linked target.');

  const systemRoot = new URL('../../../systems/deathwatch/module/', import.meta.url);
  const [{ CombatHelper }, { PsychicCombatHelper }, { DamageCardActions }] = await Promise.all([
    import(new URL('helpers/combat/combat.mjs', systemRoot)),
    import(new URL('helpers/combat/psychic-combat.mjs', systemRoot)),
    import(new URL('chat/damage-card-actions.mjs', systemRoot))
  ]);

  let wounds = 0;
  for (const test of cases) {
    const item = attacker.items.find(item => item.name === test.name);
    if (!item) throw new Error(`Reset Toxic Toughness Prompts to restore ${test.name}.`);
    const visibility = { whisper: [game.user.id], blind: false };
    const rollOptions = { targetToken, visibility };
    const card = await captureMessage(test.name, () => test.psychic
      ? PsychicCombatHelper._rollPsychicDamage(attacker, item, 1, 60, 1, rollOptions)
      : rollWeaponDamage(CombatHelper, attacker, item, rollOptions));
    const hits = card.getFlag('deathwatch', 'damageCard')?.hits;
    if (hits?.length !== 1 || hits[0].damage !== test.damage) {
      throw new Error(`${test.name} did not produce one ${test.damage}-damage hit.`);
    }

    const result = await captureMessage(test.name, () => DamageCardActions.request(card, 0));
    wounds += test.wounds;
    if (DamageCardActions.status(card, 0) !== 'applied' || targetToken.actor.system.wounds.value !== wounds) {
      throw new Error(`${test.name} should leave the target at ${wounds} Wounds taken.`);
    }
    const markup = new DOMParser().parseFromString(result.content, 'text/html');
    const text = markup.body.textContent;
    if (test.modifier) {
      if (!text.includes(`Roll a Toughness test at ${test.modifier}`) || !text.includes(`On failure, take ${test.failure} damage`)) {
        throw new Error(`${test.name} should prompt for Toughness at ${test.modifier} and show ${test.failure} damage on failure.`);
      }
    } else if (text.includes('Roll a Toughness test')) {
      throw new Error(`${test.name} showed a Toxic prompt for a fully absorbed hit.`);
    }
    if (markup.querySelector('.toxic-test-btn') || result.rolls.length) {
      throw new Error(`${test.name} offered an automated Toxic action or rolled a Toxic test.`);
    }
  }
  return ['Four manual prompts had the expected modifiers and extra damage.', 'The absorbed hit showed no prompt.', `The target took only the ${wounds} Wounds from the initial hits.`];
}

async function captureMessage(label, action) {
  const existing = new Set(game.messages.keys());
  await action();
  const messages = game.messages.contents.filter(message => !existing.has(message.id) && message.author?.id === game.user.id);
  if (messages.length !== 1) throw new Error(`Expected one chat card for ${label}, found ${messages.length}.`);
  return messages[0];
}

async function rollWeaponDamage(CombatHelper, attacker, weapon, options) {
  const { DialogV2 } = foundry.applications.api;
  const wait = DialogV2.wait;
  try {
    DialogV2.wait = function (dialog) {
      if (dialog.window?.title !== `Damage: ${weapon.name}`) return wait.call(this, dialog);
      const element = new DOMParser().parseFromString(dialog.content, 'text/html');
      return dialog.buttons.find(button => button.action === 'roll').callback(null, null, { element });
    };
    return await CombatHelper.weaponDamageRoll(attacker, weapon, {
      ...options,
      attackResult: { roll: 24, targetNumber: 60, hits: 1, calledShotLocation: 'Body' }
    });
  } finally {
    DialogV2.wait = wait;
  }
}
