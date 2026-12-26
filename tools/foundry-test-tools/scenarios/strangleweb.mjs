import { readSource } from '../fixtures.mjs';
import { captureMessage } from '../weapon-damage.mjs';

const positions = [
  { role: 'termagant', name: '[Test] Strangleweb Termagant', column: 2, row: 4 },
  { role: 'individual', name: '[Test] Web Target', column: 4, row: 4 },
  { role: 'horde', name: '[Test] Web Target Horde', column: 6, row: 4 },
  { role: 'marine', name: '[Test] Flamer Marine', column: 2, row: 6 },
  { role: 'flammable', name: '[Test] Flamer Target', column: 5, row: 6 },
  { role: 'control', name: '[Test] Outside the Cone', column: 5, row: 8 }
];

export default {
  id: 'strangleweb',
  title: 'Strangleweb and Deadly Snare',
  sceneName: '[Test] Strangleweb and Deadly Snare',
  positions,
  loadSources,
  createActors,
  check
};

async function loadSources() {
  const [termagant, flamer, fuel] = await Promise.all([
    readSource('Compendium.deathwatch.enemies.Actor.enmytyranid00002', 'Actor', 'enemy', 'Termagant'),
    readSource('Compendium.deathwatch.weapons.Item.flam00000000001', 'Item', 'weapon', 'Astartes Flamer'),
    readSource('Compendium.deathwatch.ammunition.Item.clip00000000013', 'Item', 'ammunition', 'Fuel')
  ]);
  const web = termagant.items.find(item => item._id === 'eityranid0200010');
  if (web?.system.dmg !== '1d10' || Number(web.system.range) !== 30) {
    throw new Error('The Termagant is missing its 30 m Strangleweb profile. Install the current system packs.');
  }
  for (const item of termagant.items.filter(item => item.type === 'weapon')) {
    item.system.equipped = item === web;
  }
  return { termagant, flamer, fuel };
}

async function createActors({ termagant, flamer, fuel }, fixtureFlags) {
  const actors = [];
  for (const { role, name } of positions) {
    const type = role === 'marine' ? 'character' : role === 'horde' ? 'horde' : 'enemy';
    const system = role === 'termagant' ? termagant.system : {
      characteristics: { ag: { base: 0 }, tg: { base: role === 'horde' ? 100 : 10 } },
      wounds: { base: 30, max: 30, value: 0 }
    };
    const actor = await Actor.create({ name, type, system, flags: fixtureFlags(role),
      ...(role === 'termagant' && { img: termagant.img, items: termagant.items }) });
    if (!actor) throw new Error(`Foundry did not create ${name}.`);
    actors.push(actor);

    if (role === 'marine') {
      fuel.system.capacity = { value: 6, max: 6 };
      flamer.system.equipped = true;
      flamer.system.loadedAmmo = null;
      const [weapon, ammo] = await actor.createEmbeddedDocuments('Item', [flamer, fuel]);
      if (!weapon || !ammo || !await weapon.update({ 'system.loadedAmmo': ammo.id })) {
        throw new Error('Foundry did not equip the Marine with a loaded Flamer.');
      }
    }
  }
  return actors;
}

async function check({ scene, actorsByRole }) {
  if (game.users.activeGM?.id !== game.user.id || canvas.scene?.id !== scene.id) {
    throw new Error('Open the scenario scene and run checks as the active GM.');
  }
  const { termagant, individual, horde, marine, flammable, control } = actorsByRole;
  if ([individual, horde, flammable, control].some(actor => actor.system.wounds.value || actor.statuses.has('on-fire'))) {
    throw new Error('Reset the scenario before running checks on actors that have already been hit.');
  }
  const systemRoot = new URL('../../../systems/deathwatch/module/', import.meta.url);
  const [{ CombatRouter }, { flameAttack }] = await Promise.all([
    import(new URL('helpers/combat/combat-router.mjs', systemRoot)),
    import(new URL('macros/flame-attack.mjs', systemRoot))
  ]);
  const fireWeapon = (actor, name) => {
    const weapon = actor.items.find(item => item.name === name && item.system.equipped);
    if (!weapon) throw new Error(`Reset the scenario to equip ${name}.`);
    return captureMessage(name, () => CombatRouter.executeAttack(actor, weapon));
  };

  const webCard = await fireWeapon(termagant, 'Strangleweb');
  const profile = webCard.getFlag('deathwatch', 'flameAttack')?.damageProfile;
  if (profile?.canIgnite !== false || !profile.deadlySnare || profile.formula !== '1d10' || profile.devastatingRating !== 1) {
    throw new Error('The Strangleweb card must carry its formula, Deadly Snare, Devastating (1), and disabled ignition.');
  }

  const webResults = await applyLatestFlameCard(flameAttack, individual);
  const snare = webResults.find(message => message.flavor?.includes('Deadly Snare'))?.flavor ?? '';
  if (!['Agility Test', 'Strength', '1d10 Impact', 'Escaping ends the effect'].every(text => snare.includes(text))
    || webResults.some(message => message.flavor?.includes('Catch Fire Test')) || individual.statuses.has('on-fire')) {
    throw new Error('The individual web hit should print the GM procedure and skip ignition.');
  }

  const hordeResults = await applyLatestFlameCard(flameAttack, horde);
  const flameHits = hordeResults.find(message => message.flavor?.includes('Flame vs Horde'))?.rolls[0]?.total;
  if (!flameHits || horde.system.wounds.value !== 8 + flameHits || horde.statuses.has('on-fire')) {
    throw new Error('The Horde should lose one Magnitude per web hit from Devastating (1), even with base damage absorbed.');
  }

  await fireWeapon(marine, 'Astartes Flamer');
  const flamerResults = await applyLatestFlameCard(flameAttack, flammable);
  if (!flamerResults.some(message => message.flavor?.includes('Catch Fire Test')) || !flammable.statuses.has('on-fire')) {
    throw new Error('The normal Flamer should still run its catch-fire test and ignite the zero-Agility target.');
  }
  if (control.system.wounds.value || control.statuses.has('on-fire')) throw new Error('The control token was affected.');
  return ['The web displayed the GM’s Deadly Snare procedure without ignition.',
    'Devastating (1) applied to each Horde hit. The normal Flamer still ignited its target.'];
}

async function applyLatestFlameCard(flameAttack, actor) {
  const target = canvas.tokens.placeables.find(token => token.document.actorLink && token.actor?.id === actor.id);
  if (!target) throw new Error(`No linked token found for ${actor.name}.`);
  const controlled = [...canvas.tokens.controlled];
  const { DialogV2 } = foundry.applications.api;
  const wait = DialogV2.wait;
  const existing = new Set(game.messages.keys());
  try {
    target.control({ releaseOthers: true });
    DialogV2.wait = function (dialog) {
      const action = dialog.window?.title === '🔥 Flame Attack' ? 'burn' : 'roll';
      const button = dialog.buttons.find(button => button.action === action);
      if (action === 'roll' && !/^(?:🔥 Dodge Flame|Dodge Web):/.test(dialog.window?.title)) {
        return wait.call(this, dialog);
      }
      const element = new DOMParser().parseFromString(dialog.content, 'text/html');
      return button.callback(null, null, { element });
    };
    await flameAttack();
    return game.messages.contents.filter(message => !existing.has(message.id) && message.author?.id === game.user.id);
  } finally {
    DialogV2.wait = wait;
    target.release();
    for (const token of controlled) token.control({ releaseOthers: false });
  }
}
