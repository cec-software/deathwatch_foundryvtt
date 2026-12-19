---
name: macro_system
description: Three-tier macro architecture for player and GM automation
type: project
---

# Macro System

- **Item hotbar macros.** Dropping an owned item creates a macro that stores its UUID. Weapons use the shared combat router with an Attack/Damage prompt or presets. Psychic powers open the Focus Power Test flow. Other items use their normal roll. See [Hotbar Macros](../hotbar-macros.md).
- **Compendium macros.** Source pairs live under `src/packs-source/macros/` in `actions/`, `system/`, and `templates/`. These cover combat reactions, flame and On Fire actions, character initialization, and Region templates. The compiler reads the sibling JavaScript into the compiled macro. See [macro development](../developer/macro-development.md) and the [Macros pack guide](../macros-compendium.md).
- **Custom scripting.** The public API on `game.deathwatch` includes `rollSkill`, `rollCharacteristic`, `getDifficulties`, and `getCharacteristics`. The skill and characteristic API modules delegate to `RollExecutor`, which is also used by sheet roll handlers. See the [macro API](../macro-api.md) for signatures and examples.
- **Test-world launcher.** `tools/foundry-test-tools/` is a separate add-on installed with `npm run test-tools:install`. Keep scenario modules and the shared fixture lifecycle outside `src/` so Deathwatch releases exclude them. See [Automated Test Setup](../tests/TEST-WORLD-SETUP.md#automated-test-setup).
