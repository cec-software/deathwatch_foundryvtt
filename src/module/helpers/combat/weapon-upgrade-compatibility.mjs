import { recordedContentIdentity } from '../../migrations/content-sources.mjs';

const pistolOrBasic = ['pistol', 'basic'];
const sightFamilies = ['las', 'solid-projectile', 'bolt', 'plasma'];
const basicSight = { classes: ['basic'], families: sightFamilies, sight: true };

const rules = new Map(Object.entries({
  'arm-weapon-mounting': {
    classes: ['pistol'], families: ['las', 'solid-projectile', 'bolt', 'melta'],
    alternateModel: 'auxiliary-grenade-launcher'
  },
  'astartes-melee-attachment': { classes: ['basic'] },
  'astartes-melee-attachment-chain': { classes: ['basic'] },
  'brain-leech-worms': { models: ['devourer'] },
  'deathwatch-suspensor': { classes: ['heavy'] },
  'dipole-mag-lock': { classes: pistolOrBasic, allowsOneHandedMelee: true },
  'fire-selector': { classes: pistolOrBasic, families: ['bolt', 'solid-projectile'] },
  'motion-predictor': { classes: ['pistol', 'basic', 'heavy', 'mounted'], requiresAutoFire: true, sight: true },
  'preysense-sight': basicSight,
  'red-dot-laser-sight': { classes: pistolOrBasic, families: sightFamilies, sight: true },
  silencer: { models: ['autogun', 'autopistol', 'needle-sniper-rifle'] },
  'telescopic-sight': basicSight,
  tripod: { classes: ['heavy'] },
  'vox-operated': { classes: ['pistol', 'basic', 'grenade', 'heavy'] }
}));

// Existing catalogue copies may predate the weapon model field.
const catalogueModels = new Map([
  ['soli00000000001', 'autogun'],
  ['soli00000000002', 'autopistol'],
  ['exot00000000006', 'needle-sniper-rifle'],
  ['laun00000000002', 'auxiliary-grenade-launcher'],
  ['tyranid000000004', 'devourer']
].map(([id, model]) => [`Compendium.deathwatch.weapons.Item.${id}`, model]));

export function getUpgradeReferenceId(ref) {
  return typeof ref === 'string' ? ref : ref?.id ?? ref?._id;
}

/** Returns the reason to reject a new attachment, or null if it can be installed. */
export function getWeaponUpgradeMismatch(weapon, upgrade, actorItems) {
  const rule = rules.get(upgrade.system?.key);
  if (!rule) return null;

  const system = weapon.system;
  const family = (system.ammoFamily || system.weaponType || '').trim().toLowerCase().replace(/\s+/g, '-');
  // Shotguns use separate ammunition but belong to the Solid Projectile weapon family.
  const weaponFamily = family === 'shotgun' ? 'solid-projectile' : family;
  const weaponClass = (system.class ?? '').trim().toLowerCase();
  const upgradeClass = weaponClass === 'thrown' && family === 'grenade' ? 'grenade' : weaponClass;
  if (rule.models || rule.alternateModel) {
    const model = system.weaponModel || catalogueModels.get(recordedContentIdentity(weapon) ?? weapon.uuid);
    if (rule.alternateModel && rule.alternateModel === model) return null;
    if (rule.models && !rule.models.includes(model)) {
      return `Fits only these weapon models: ${rule.models.map(key => key.replaceAll('-', ' ')).join(', ')}.`;
    }
  }

  if (rule.allowsOneHandedMelee && weaponClass === 'melee') {
    if (!system.wieldingHands) return 'Set the melee weapon’s handedness on its Attributes tab first.';
    if (system.wieldingHands !== 'one') return 'Requires a melee weapon that can be wielded in one hand.';
  } else if (rule.classes && !rule.classes.includes(upgradeClass)) {
    const exception = rule.alternateModel ? ' The Auxiliary Grenade Launcher also fits.' : '';
    return `Requires one of these weapon classes: ${rule.classes.join(', ')}.${exception}`;
  }

  if (rule.families && !rule.families.includes(weaponFamily)) {
    return `Requires one of these weapon families: ${rule.families.map(key => key.replaceAll('-', ' ')).join(', ')}.`;
  }

  if (rule.requiresAutoFire) {
    const [, semiAuto, fullAuto] = (system.effectiveRof || system.rof || '').split('/');
    if (!(Number(semiAuto) > 0 || Number(fullAuto) > 0)) return 'Requires semi-auto or full-auto fire.';
    if (system.isPrimitive || system.attachedQualities?.some(ref => getUpgradeReferenceId(ref) === 'primitive')) {
      return 'Requires a non-Primitive ranged weapon.';
    }
  }

  if (rule.sight) {
    for (const ref of system.attachedUpgrades ?? []) {
      const attached = actorItems.get(getUpgradeReferenceId(ref));
      if (rules.get(attached?.system?.key)?.sight) return `Already has a sight installed (${attached.name}).`;
    }
  }

  return null;
}
