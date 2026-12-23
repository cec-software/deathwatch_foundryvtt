---
name: project_legacy_weapon_modifier_removal
description: April 2026 consolidation of weapon, upgrade, and ammunition modifier collection
type: project
---

# Weapon Modifier Consolidation

In April 2026, duplicate upgrade and ammunition processing was removed from the weapon DataModel. Collect weapon, upgrade, and active ammunition modifiers through `WeaponModifierCollector`. Use the actor's item collection to resolve attached upgrades and ammunition. The fire-selector state can determine the active feed.

`DeathwatchWeapon._applyOwnModifiers()` computes derived weapon values. It applies a damage override before additive changes, honors quality exceptions, and filters rate-of-fire and Blast modifiers by weapon class. Attack-time collection supplies context such as `isSingleShot` and `isAutoFire` for conditional modifiers.

Standard ranged attacks snapshot the weapon's damage profile, including attached qualities and ammunition effects, before rolling and deducting ammo. Delayed damage reads that profile along with fire mode, effective Aim, and degrees of success from the attack result. Use the live weapon for standalone damage and as a fallback for missing values on older cards.

See the [modifier guide](../developer/modifiers.md), [weapon DataModel](../../src/module/data/item/weapon.mjs), and [collector tests](../../tests/combat/weapon-modifier-collector.test.mjs).
