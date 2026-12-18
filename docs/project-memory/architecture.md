---
name: architecture
description: Core architectural patterns used in this system
type: project
---

# Architecture

- `src/module/deathwatch.mjs` coordinates startup. Look in `src/module/init/` for settings, CONFIG registration, hook registration, and socket dispatch. Chat handlers register during `init` so existing cards work on reload.
- `src/module/documents/` contains Actor and Item documents. Their TypeDataModels in `src/module/data/` define schema and derived values. For damage, follow `receiveDamage()` or the Horde override and `receiveBatchDamage()`. Horde wounds store Magnitude lost and maximum Magnitude.
- `CombatRouter` is the shared entry point for weapon and psychic actions from sheets, hotbar macros, and Token Action HUD. Keep rule calculations in helpers and use existing FoundryAdapter methods for operations they cover. The Jest setup supplies Foundry globals for adapter calls.
- `ModifierCollector` collects actor-level modifiers and applies derived values. `WeaponModifierCollector` collects weapon, upgrade, and ammunition modifiers for derived weapon stats and combat actions. Preserve those entry points when adding modifiers.

See the [architecture guide](../developer/architecture.md), [combat guide](../developer/combat-system.md), and [modifier guide](../developer/modifiers.md).
