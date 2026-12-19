import { jest } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { installMagazine, selectMagazine } from '../../src/module/sheets/shared/handlers/ammunition-handlers.mjs';
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';
import { WeaponModifierCollector } from '../../src/module/helpers/combat/weapon-modifier-collector.mjs';
import { getAmmoCompatibility } from '../../src/module/helpers/combat/ammo-compatibility.mjs';
import { CombatHelper } from '../../src/module/helpers/combat/combat.mjs';

const weapon = {
  id: 'weapon', type: 'weapon', name: 'Heavy Bolter',
  system: { ammoFamily: 'bolt', class: 'Heavy', clip: '60' },
  update: jest.fn()
};
const ammo = {
  id: 'ammo', type: 'ammunition', name: 'Melta Canister',
  system: {
    ammoFamilies: ['melta'], capacity: { value: 5 },
    modifiers: [{ enabled: true, modifier: '2d10', effectType: 'weapon-damage-override' }]
  }
};
const selector = { id: 'selector', type: 'weapon-upgrade', system: { key: 'fire-selector' } };
const actor = { items: new Map([[weapon.id, weapon], [ammo.id, ammo], [selector.id, selector]]) };

beforeEach(() => {
  jest.clearAllMocks();
  game.user.id = 'gm';
  game.users = { activeGM: game.user };
  weapon.system.loadedAmmo = null;
  weapon.system.attachedUpgrades = [];
  weapon.system.fireSelectorAmmoIds = [];
  weapon.system.ammoFamily = 'bolt';
  ammo.system.ammoFamilies = ['melta'];
});

test.each([false, true])('rejects incompatible loading with Fire Selector enabled = %s', async enabled => {
  if (enabled) weapon.system.attachedUpgrades = [{ id: selector.id }];
  expect(await installMagazine(actor, weapon, ammo.id)).toBe(false);
  expect(weapon.update).not.toHaveBeenCalled();
});

test('loads a shared supply into a matching family', async () => {
  ammo.system.ammoFamilies = ['melta', 'bolt'];
  expect(await installMagazine(actor, weapon, ammo.id)).toBe(true);
  expect(weapon.update).toHaveBeenCalledWith({ 'system.loadedAmmo': ammo.id });
});

test('requires both items to be classified on a new load', async () => {
  weapon.system.ammoFamily = '';
  expect(await installMagazine(actor, weapon, ammo.id)).toBe(false);
  expect(weapon.update).not.toHaveBeenCalled();
});

test('blocks an existing incompatible load from firing or changing weapon damage', () => {
  weapon.system.loadedAmmo = ammo.id;
  expect(CombatDialogHelper.validateWeaponForAttack(weapon, actor).valid).toBe(false);
  expect(WeaponModifierCollector.collectWeaponModifiers(weapon, actor).damageOverride).toBeNull();
});

test('blocks switching to an incompatible magazine already in a Fire Selector', async () => {
  weapon.system.attachedUpgrades = [{ id: selector.id }];
  weapon.system.fireSelectorAmmoIds = [ammo.id];
  expect(await selectMagazine(actor, weapon, ammo.id)).toBe(false);
  expect(weapon.update).not.toHaveBeenCalled();
});

test('allows an existing unclassified load to fire while a world is being updated', () => {
  weapon.system.loadedAmmo = ammo.id;
  weapon.system.ammoFamily = '';
  expect(CombatDialogHelper.validateWeaponForAttack(weapon, actor).valid).toBe(true);
});

test('blocks an incompatible flamer load without consuming it', async () => {
  const flamer = { ...weapon, system: { ...weapon.system, ammoFamily: 'flame', loadedAmmo: ammo.id, dmg: '1d10' } };
  await CombatHelper.weaponDamageRoll(actor, flamer, { isFlamerAttack: true });
  expect(ui.notifications.warn).toHaveBeenCalledWith(expect.stringContaining('accepts Flame ammunition'));
  expect(ChatMessage.create).not.toHaveBeenCalled();
});

test.each([
  ['bolt/bolter-heavy', 'clip-hellfire', 'compatible'],
  ['bolt/bolter-heavy', 'clip-melta-canister', 'incompatible'],
  ['bolt/bolter-heavy', 'missile-frag', 'incompatible'],
  ['bolt/bolter-heavy', 'clip-grenades', 'incompatible'],
  ['melta/melta-multi-maxima', 'clip-melta-canister', 'compatible'],
  ['launcher/astartes-missile-launcher-soundstrike', 'missile-frag', 'compatible'],
  ['grenade/frag-grenade', 'clip-grenades', 'compatible']
])('classifies %s with %s as %s using the compendium data', (weaponPath, ammoPath, expected) => {
  const loadPackItem = path => JSON.parse(readFileSync(new URL(`../../src/packs-source/${path}.json`, import.meta.url), 'utf8'));
  const catalogWeapon = loadPackItem(`weapons/imperial/${weaponPath}`);
  const catalogAmmo = loadPackItem(`ammunition/${ammoPath}`);
  expect(getAmmoCompatibility(catalogWeapon, catalogAmmo)).toBe(expected);
});
