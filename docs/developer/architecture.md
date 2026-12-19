# Architecture

## Foundry v13–v14 TypeDataModel Pattern

The system uses Foundry's programmatic schema approach:

- **DataModel classes** (`src/module/data/`) define schemas and derived data computation for all actor/item types
- **Document classes** (`src/module/documents/`) are thin shells that delegate to DataModels
- Actor document: `src/module/documents/actor.mjs` (delegates to `DeathwatchActorBase` → `DeathwatchCharacter/Enemy/Horde/NPC`)
- Item document: `src/module/documents/item.mjs` (delegates to `DeathwatchItemBase` → the registered item DataModels)

---

## Rank Prerequisite System

Skills and talents have rank requirements before they can be purchased. The XP calculator returns `-1` for advances not available at the current rank.

### Skill Structure (`src/module/data/skills.json`)

```json
{
  "awareness": {
    "isBasic": true,
    "characteristic": "per",
    "descriptor": "",
    "training": {
      "trained": { "cost": 0, "rank": 1 },
      "mastered": { "cost": 300, "rank": 2 },
      "expert": { "cost": 800, "rank": 3 }
    }
  },
  "chem_use": {
    "isBasic": false,
    "characteristic": "int",
    "descriptor": "Crafting, Investigation",
    "training": {
      "trained": { "cost": 800, "rank": 1 },
      "mastered": null,
      "expert": null
    }
  }
}
```

### Talent Field (`rankRequired`)

- Talent items have a `rankRequired` field (1-8) in their schema
- `talent.system.effectiveCost` returns `-1` if character rank < required rank
- `talent.system.effectiveRankRequired` stores the effective rank after overrides

### Advancement Offers

`XPCalculator.resolveSkillAdvance()` considers the base skill table, flat chapter and specialty costs, and specialty rank tables as independent offers. It returns the lowest cost available at the current rank and the earliest qualifying rank. Flat overrides are rank 1 offers. They use tier fields such as `costTrain`, `costMaster`, and `costExpert` inside the skill entry.

For example, an entry in `specialty.system.rankCosts["1"].skills` can offer `{ "chem_use": { "costTrain": 400 } }`. A cheaper eligible offer for the same tier takes precedence. Talent costs use catalog source IDs and also account for stackable talents and subsequent purchase costs.

---

## Polymorphic Combat System

`DeathwatchActorBase` defines shared methods such as `getArmorValue()`, `getDefenses()`, and `receiveDamage()`. Hordes override defense and damage handling and use `receiveBatchDamage()` for multi-hit attacks.

Hordes track maximum Magnitude in `system.wounds.max` and Magnitude lost in `system.wounds.value`. They use one armor value. Each hit that exceeds effective armor and Toughness Bonus normally removes one Magnitude. See [Horde combat](combat-system.md#hordes) for attack-specific hit calculations.

---

## Helper Organization

Helpers separate rule calculations from operations that depend on Foundry.

### Combat Helpers (`src/module/helpers/combat/`)

- `combat.mjs` — Main combat logic (hit location, armor, damage application)
- `ranged-combat.mjs` — BS tests, range modifiers, rate of fire, jamming
- `melee-combat.mjs` — WS tests, charge, All Out Attack, Called Shot
- `horde-combat.mjs` — Magnitude damage and attack-specific hit counts
- `psychic-combat.mjs` — Focus Power tests, Psy Rating, Phenomena/Perils
- `weapon-quality-helper.mjs` — Weapon quality lookup and ratings
- `weapon-upgrade-helper.mjs` — Weapon attachment modifiers
- `fire-helper.mjs` — Fire damage and Agility/Willpower test helpers
- `critical-effects.mjs` — Critical effect lookup and application
- `righteous-fury-helper.mjs` — Righteous Fury auto-confirm for xenos

### Character Helpers (`src/module/helpers/character/`)

- `modifier-collector.mjs` — Collects and applies actor-level modifiers
- `modifiers.mjs` — Manages actor modifier entries and their edit dialog
- `xp-calculator.mjs` — XP computation, rank determination
- `wound-helper.mjs` — Wound status styling helper
- `skill-loader.mjs` — Loads skill definitions from JSON

### UI Helpers (`src/module/helpers/ui/`)

- `templates.mjs` — Preloads Handlebars templates
- `handlebars.js` — Custom Handlebars helpers

### Other Helpers

- `cohesion.mjs` — Cohesion pool calculation, damage, rally tests
- `mode-helper.mjs` — Solo/Squad Mode activation, Squad Ability tracking
- `initiative.mjs` — Initiative dialog with modifier input
- `foundry-adapter.mjs` — Wraps Foundry API calls for testability (see [foundry-adapter.md](foundry-adapter.md))
- `constants/` — System-wide constants organized by domain (see [constants.md](constants.md))

---

## Modular Initialization Architecture

The system uses a clean modular initialization pattern:

### Main Entry Point (`src/module/deathwatch.mjs`)

- Imports all modules and delegates initialization
- Hooks.once('init'): Register chat handlers and settings, load skill definitions, expose `game.deathwatch`, configure CONFIG, register hooks and sheets, and preload templates
- Hooks.once('ready'): Initialize the socket and ready-time features, including hotbar drops, combat tracker defaults, HUD integration, and the compendium review prompt

### Initialization Modules (`src/module/init/`)

- `settings.mjs` — `SettingsRegistrar.register()` — All world/client settings
- `config.mjs` — `ConfigRegistrar.configure()` — CONFIG.Combat, CONFIG.Actor/Item dataModels
- `hooks.mjs` — `InitHooks.register()` — Initiative override, actor/effect/combat/scene hooks
- `socket.mjs` — `SocketHandler.initialize()` — Socket listener, cohesion panel updates
- `ready-hook.mjs` — `ReadyHook.initialize()` — Hotbar drop, combat tracker defaults, HUD integration, compendium review

### Chat Handlers (`src/module/chat/`)

- `button-handlers.mjs` — `ChatButtonHandlers.register()` — Chat button handlers (apply damage, shocking test, etc.)

**Pattern**: Each module exports a single class with a static `register()` or `initialize()` method. The main entry point calls these in order. Chat handlers register during `init` because existing cards can render before `ready`.

---

## Token Action HUD Integration

The integration is under [src/module/token-action-hud](../../src/module/token-action-hud). The Core API ready hook is registered at module load. It initializes the system manager, action handler, and roll handler using the classes provided by Token Action HUD Core. The ready-time availability check reads `enableTokenActionHUD` and the active Core module.

The action handler builds weapon, skill, characteristic, and psychic power actions. The roll handler decodes values such as `weapon|<itemId>|attack`, `skill|awareness`, `characteristic|ws`, and `psychic-power|<itemId>` and dispatches through the system's combat and roll entry points. It sends `tah-action` through the system socket when routing an unowned actor action to a GM.

See the [HUD guide](../token-action-hud-guide.md) and [roll parity tests](../../tests/token-action-hud/roll-parity.test.mjs).

---

## System Notes

- **Foundry version**: Minimum v13, verified and maximum v14 in [src/system.json](../../src/system.json)
- **Grid**: 3 meters per square (metric)
- **Token bars**: Primary = Wounds, Secondary = Fatigue
- **Initiative formula**: `1d10 + @agBonus + @initiativeBonus`
- **Status effects**: Custom status effect list in `src/module/helpers/status-effects.mjs` (includes On Fire, Stunned, Prone, etc.)
- **Enemy auto-folder**: Newly created Enemy/Horde actors are automatically moved to an "Enemies" folder
- **Skip Defeated**: The ready hook sets this default when the GM has no existing value
- **Dead combatants**. Applying or enabling the Dead status during an encounter removes the affected combatant from initiative. To return a revived token to initiative, clear Dead and add the token back to combat.

---

_The sacred architecture is documented. Praise the Omnissiah._ ⚙️
