import { readSource } from '../fixtures.mjs';

const positions = [
  { role: 'marine', name: '[Test] Jamming Marine', column: 2, row: 4 },
  { role: 'target', name: '[Test] Jamming Target', column: 5, row: 4 }
];

const loadouts = [
  { name: '[Test] Godwyn Bolter (Magazine)', weapon: 'godwyn', ammo: ['bolts'] },
  { name: '[Test] Godwyn Bolter (Fire Selector)', weapon: 'godwyn', ammo: ['bolts', 'kraken'], selector: true },
  { name: '[Test] Heavy Bolter (Backpack)', weapon: 'heavy', ammo: ['backpack'] }
];

const ammoCapacity = { bolts: 28, kraken: 12, backpack: 250 };

export default {
  id: 'jamming-and-unjam',
  title: 'Jamming and Unjam',
  sceneName: '[Test] Jamming and Unjam',
  positions,
  loadSources,
  createActors,
  check
};

async function loadSources() {
  const [godwyn, heavy, bolts, kraken, backpack, selector] = await Promise.all([
    readSource('Compendium.deathwatch.weapons.Item.bolt00000000001', 'Item', 'weapon', 'Astartes Bolter (Godwyn)'),
    readSource('Compendium.deathwatch.weapons.Item.bolt00000000002', 'Item', 'weapon', 'Astartes Heavy Bolter'),
    readSource('Compendium.deathwatch.ammunition.Item.clip00000000001', 'Item', 'ammunition', 'Bolter Rounds'),
    readSource('Compendium.deathwatch.ammunition.Item.clip00000000003', 'Item', 'ammunition', 'Kraken Rounds'),
    readSource('Compendium.deathwatch.ammunition.Item.clip00000000018', 'Item', 'ammunition', 'Backpack Ammo Supply'),
    readSource('Compendium.deathwatch.weapon-upgrades.Item.wupg000000000009', 'Item', 'weapon-upgrade', 'Fire Selector')
  ]);
  return { godwyn, heavy, bolts, kraken, backpack, selector };
}

async function createActors(sources, fixtureFlags) {
  const marine = await Actor.create({
    name: positions[0].name,
    type: 'character',
    flags: fixtureFlags('marine'),
    system: { characteristics: { bs: { base: 50 } }, wounds: { base: 20, value: 0 } }
  });
  if (!marine) throw new Error('Foundry did not create the Jamming Marine.');

  for (const loadout of loadouts) {
    const weaponData = structuredClone(sources[loadout.weapon]);
    weaponData.name = loadout.name;
    Object.assign(weaponData.system, { equipped: true, jammed: false, loadedAmmo: null });
    weaponData.system.attachedQualities ??= [];
    if (!weaponData.system.attachedQualities.some(({ id }) => id === 'unreliable')) {
      weaponData.system.attachedQualities.push({ id: 'unreliable' });
    }
    const supplies = loadout.ammo.map(key => {
      const ammo = structuredClone(sources[key]);
      ammo.system.capacity = { value: ammoCapacity[key], max: ammoCapacity[key] };
      return ammo;
    });
    const equipment = [weaponData, ...supplies];
    if (loadout.selector) equipment.push(structuredClone(sources.selector));

    const items = await marine.createEmbeddedDocuments('Item', equipment);
    const weapon = items.find(item => item.type === 'weapon');
    const ammo = items.filter(item => item.type === 'ammunition');
    const selector = items.find(item => item.type === 'weapon-upgrade');
    if (!weapon || ammo.length !== supplies.length || (loadout.selector && !selector)) {
      throw new Error(`Foundry did not create all equipment for ${loadout.name}.`);
    }
    const update = { 'system.loadedAmmo': ammo[0].id };
    if (selector) {
      update['system.attachedUpgrades'] = [...(weapon.system.attachedUpgrades ?? []), { id: selector.id }];
      update['system.fireSelectorAmmoIds'] = ammo.map(item => item.id);
    }
    if (!await weapon.update(update)) throw new Error(`Foundry did not load ${weapon.name}.`);
  }

  const target = await Actor.create({
    name: positions[1].name,
    type: 'enemy',
    flags: fixtureFlags('target'),
    system: { classification: 'human', wounds: { base: 100, value: 0 } }
  });
  if (!target) throw new Error('Foundry did not create the Jamming Target.');
  return [marine, target];
}

function check({ actorsByRole: { marine } }) {
  const ammoIds = new Set();
  for (const loadout of loadouts) {
    const weapon = [...marine.items.values()].find(item => item.type === 'weapon' && item.name === loadout.name);
    if (!weapon?.system.equipped || weapon.system.jammed) {
      throw new Error(`Reset Jamming and Unjam to restore ${loadout.name}.`);
    }
    if (!weapon.system.attachedQualities?.some(({ id }) => id === 'unreliable')) {
      throw new Error(`Reset Jamming and Unjam to restore Unreliable on ${loadout.name}.`);
    }
    const ids = loadout.selector ? weapon.system.fireSelectorAmmoIds : [weapon.system.loadedAmmo];
    const fullSupply = ids?.length === loadout.ammo.length && ids.every((id, index) => {
      const ammo = marine.items.get(id);
      const capacity = ammoCapacity[loadout.ammo[index]];
      if (ammoIds.has(id) || ammo?.type !== 'ammunition' || !ammo.system.ammoFamilies?.includes(weapon.system.ammoFamily)
        || ammo.system.capacity?.value !== capacity || ammo.system.capacity?.max !== capacity) return false;
      ammoIds.add(id);
      return true;
    });
    const installedSelector = !loadout.selector || weapon.system.attachedUpgrades?.some(({ id }) =>
      marine.items.get(id)?.system.key === 'fire-selector');
    if (!fullSupply || !installedSelector || weapon.system.loadedAmmo !== ids[0]) {
      throw new Error(`Reset Jamming and Unjam to restore the loaded ammo for ${loadout.name}.`);
    }
  }
  return ['Three equipped Unreliable weapons with distinct loaded feeds.', 'Both selector magazines and the 250-round backpack are full.'];
}
