import { readSource } from '../fixtures.mjs';

const positions = [
  { role: 'marine', name: '[Test] Marine', column: 2, row: 4 },
  { role: 'ork-near', name: '[Test] Ork Boy (Near)', column: 4, row: 4 },
  { role: 'ork-far', name: '[Test] Ork Boy (Far)', column: 6, row: 4 },
  { role: 'ork-control', name: '[Test] Ork Boy (Control)', column: 5, row: 7 }
];

export default {
  id: 'flamer-vs-orks',
  title: 'Flamer vs. Orks',
  sceneName: '[Test] Flamer vs. Orks',
  positions,
  loadSources,
  createActors
};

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

async function createActors({ flamer, fuel, ork }, fixtureFlags) {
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

  return actors;
}
