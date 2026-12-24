import { getWeaponUpgradeMismatch } from '../../src/module/helpers/combat/weapon-upgrade-compatibility.mjs';

describe('weapon upgrade compatibility', () => {
  test.each([
    ['arm-weapon-mounting', { class: 'Pistol', ammoFamily: 'melta' }, { class: 'Basic', ammoFamily: 'melta' }],
    ['astartes-melee-attachment', { class: 'Basic' }, { class: 'Pistol' }],
    ['astartes-melee-attachment-chain', { class: 'Basic' }, { class: 'Melee' }],
    ['brain-leech-worms', { weaponModel: 'devourer' }, { class: 'Basic' }],
    ['deathwatch-suspensor', { class: 'Heavy' }, { class: 'Mounted' }],
    ['dipole-mag-lock', { class: 'Melee', wieldingHands: 'one' }, { class: 'Melee', wieldingHands: 'two' }],
    ['fire-selector', { class: 'Basic', ammoFamily: 'bolt' }, { class: 'Basic', ammoFamily: 'las' }],
    ['motion-predictor', { class: 'Basic', rof: '-/-/5' }, { class: 'Basic', rof: 'S/2/-', attachedQualities: [{ id: 'primitive' }] }],
    ['preysense-sight', { class: 'Basic', ammoFamily: 'plasma' }, { class: 'Pistol', ammoFamily: 'plasma' }],
    ['red-dot-laser-sight', { class: 'Pistol', ammoFamily: 'las', rof: 'S/3/-' }, { class: 'Heavy', ammoFamily: 'las' }],
    ['silencer', { weaponModel: 'autogun' }, { class: 'Basic', ammoFamily: 'solid-projectile' }],
    ['telescopic-sight', { class: 'Basic', ammoFamily: 'shotgun' }, { class: 'Basic', ammoFamily: 'flame' }],
    ['tripod', { class: 'Heavy' }, { class: 'Basic' }],
    ['vox-operated', { class: 'Thrown', ammoFamily: 'grenade' }, { class: 'Thrown' }]
  ])('%s accepts compatible targets and rejects incompatible targets', (key, compatible, incompatible) => {
    const upgrade = { system: { key } };
    const items = new Map();
    expect(getWeaponUpgradeMismatch({ system: compatible }, upgrade, items)).toBeNull();
    expect(getWeaponUpgradeMismatch({ system: incompatible }, upgrade, items)).toEqual(expect.any(String));
  });

  test('an older renamed copy can qualify using its recorded catalogue model', () => {
    const weapon = {
      name: 'Renamed launcher',
      flags: { deathwatch: { contentSource: 'Compendium.deathwatch.weapons.laun00000000002' } },
      system: { class: 'n/a', ammoFamily: 'grenade-launcher' }
    };
    const upgrade = { system: { key: 'arm-weapon-mounting' } };
    expect(getWeaponUpgradeMismatch(weapon, upgrade, new Map())).toBeNull();
  });

  test('custom upgrades with no catalogue rule remain attachable', () => {
    const weapon = { system: { class: 'Melee' } };
    const upgrade = { system: { key: 'custom-upgrade' } };
    expect(getWeaponUpgradeMismatch(weapon, upgrade, new Map())).toBeNull();
  });
});
