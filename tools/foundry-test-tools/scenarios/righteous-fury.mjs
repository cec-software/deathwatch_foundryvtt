const positions = [
  { role: 'attacker', name: '[Test] Fury Attacker', column: 2, row: 4 },
  { role: 'target', name: '[Test] Fury Target', column: 5, row: 4 }
];

export default {
  id: 'righteous-fury',
  title: 'Righteous Fury',
  sceneName: '[Test] Righteous Fury',
  positions,
  createActors,
  check
};

async function createActors(_sources, fixtureFlags) {
  const attacker = await Actor.create({
    name: positions[0].name,
    type: 'character',
    flags: fixtureFlags('attacker'),
    system: { characteristics: { bs: { base: 50 } }, wounds: { base: 20, value: 0 } },
    items: [
      { name: '[Test] Fury Boltgun', type: 'weapon', system: { class: 'Basic', dmg: '1d10+12', dmgType: 'Impact', penetration: 5, rof: 'S/3/5' } }
    ]
  });
  if (!attacker) throw new Error('Foundry did not create the Fury attacker.');
  const target = await Actor.create({
    name: positions[1].name,
    type: 'enemy',
    flags: fixtureFlags('target'),
    system: { classification: 'human', characteristics: { tg: { base: 0 } }, wounds: { base: 100, value: 0 } }
  });
  if (!target) throw new Error('Foundry did not create the Fury target.');
  return [attacker, target];
}

function expectValue(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`Righteous Fury ${label} expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}.`);
  }
}

async function check({ scene, actorsByRole: { attacker, target } }) {
  if (attacker.type !== 'character') throw new Error('Reset Righteous Fury to replace the old attacker with a player character.');
  if (game.users.activeGM?.id !== game.user.id) throw new Error('Run Righteous Fury checks as the active GM.');
  if (target.system.wounds.value !== 0) throw new Error('Reset Righteous Fury to restore the target before running checks.');
  const weapon = attacker.items.find(item => item.type === 'weapon' && item.name === '[Test] Fury Boltgun');
  if (!weapon) throw new Error('Reset Righteous Fury to restore the test weapon.');
  const targets = scene.tokens.filter(token => token.actorId === target.id);
  if (targets.length !== 1) throw new Error('Reset Righteous Fury to restore exactly one target token.');
  const [targetToken] = targets;

  const systemRoot = new URL('../../../systems/deathwatch/module/', import.meta.url);
  const [{ CombatHelper }, { DamageCardActions }] = await Promise.all([
    import(new URL('helpers/combat/combat.mjs', systemRoot)),
    import(new URL('chat/damage-card-actions.mjs', systemRoot))
  ]);

  const existing = new Set(game.messages.keys());
  await rollBurst(CombatHelper, attacker, weapon, targetToken);
  const messages = game.messages.contents.filter(message => !existing.has(message.id) && message.author?.id === game.user.id);
  expectValue(messages.length, 1, 'damage message count');
  const [message] = messages;
  const card = message.getFlag('deathwatch', 'damageCard');
  expectValue(card?.tokenInfo, CombatHelper.getTokenReference(targetToken), 'original target');
  expectValue(card?.hits.map(hit => hit.damage), [37, 15, 22, 28, 14], 'hit totals');
  expectValue(message.rolls.map(roll => roll.total), [22, 40, 10, 5, 15, 22, 90, 22, 23, 6, 14], 'roll sequence');
  const markup = new DOMParser().parseFromString(message.content, 'text/html');
  expectValue(markup.querySelectorAll('.dw-apply-hit').length, 5, 'Apply Damage buttons');
  expectValue(markup.querySelectorAll('.dw-damage-card details:not([open])').length, 1, 'collapsed Roll details');

  const apply = () => DamageCardActions.request(message, 0);
  await Promise.all([apply(), apply()]);
  await apply();
  expectValue(DamageCardActions.status(message, 0), 'applied', 'first hit state');
  expectValue(targetToken.actor.system.wounds.value, 37, 'wounds after repeated application');
  return ['One card, five hits, eleven rolls.', 'The first hit applied 37 wounds once.'];
}

async function rollBurst(CombatHelper, attacker, weapon, targetToken) {
  const { DialogV2 } = foundry.applications.api;
  const wait = DialogV2.wait;
  const random = CONFIG.Dice.randomUniform;
  const faces = [[10, 10], [40, 100], [10, 10], [5, 10], [3, 10], [10, 10], [90, 100], [10, 10], [23, 100], [6, 10], [2, 10]];
  try {
    CONFIG.Dice.randomUniform = () => 0.05;
    const probe = await new Roll('1d10').evaluate({ allowInteractive: false });
    if (![1, 10].includes(probe.total)) throw new Error('Could not calibrate Foundry’s test dice.');
    CONFIG.Dice.randomUniform = () => {
      const next = faces.shift();
      if (!next) throw new Error('The Fury burst rolled more dice than expected.');
      const [face, size] = next;
      const sample = (face - 0.5) / size;
      return probe.total === 1 ? sample : 1 - sample;
    };
    // Submit only this damage dialog with its defaults. The production callback
    // still rolls, resolves and publishes damage through the normal paths.
    DialogV2.wait = function (options) {
      if (options.window?.title !== `Damage: ${weapon.name}`) return wait.call(this, options);
      const element = new DOMParser().parseFromString(options.content, 'text/html');
      return options.buttons.find(button => button.action === 'roll').callback(null, null, { element });
    };
    await CombatHelper.weaponDamageRoll(attacker, weapon, {
      attackResult: { roll: 24, targetNumber: 50, hits: 5 },
      targetToken,
      visibility: { whisper: [game.user.id], blind: false }
    });
    expectValue(faces.length, 0, 'unused test dice');
  } finally {
    CONFIG.Dice.randomUniform = random;
    DialogV2.wait = wait;
  }
}
