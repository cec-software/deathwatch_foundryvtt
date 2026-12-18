# AGENTS.md

Repository instructions for coding assistants working on the Deathwatch Foundry VTT system.

## Start Each Task

1. Open and read [the project memory index](docs/project-memory/MEMORY.md) before starting work. Read the notes it lists for the subsystems and workflows involved in the task.
2. Consult [the developer reference index](docs/developer/README.md) for implementation details. For player and GM guides, see [docs/](docs/).
3. For guided workflows, see [the workflow index](docs/workflows/README.md) and open the relevant `SKILL.md`.

---

## System Overview

This is a **Foundry VTT v13-v14 game system** for Warhammer 40,000: Deathwatch RPG. It implements:

- 4 actor types (Character, NPC, Enemy, Horde) with full combat mechanics
- 17 item types covering weapons, armor, talents, psychic powers, etc.
- 18 pre-built compendium packs with 800+ items, actors, and measured templates
- Complex combat system with 24+ weapon qualities, Righteous Fury, critical damage
- Cohesion & Kill-team system with Solo/Squad Mode abilities
- Psychic powers with Phenomena/Perils and Tyranid Hive Mind backlash
- Fire mechanics (On Fire status, flame weapons, extinguish tests)
- Insanity & Corruption tracking with chapter-specific curses
- **Measured Templates compendium** — Pre-configured drag-and-drop templates for flamers, grenades, and psychic blasts

---

## Quick Start

**Prerequisites**: Node.js v24+ (tested on v24.13.0)

```bash
npm install                 # Install dependencies
npm test                    # Verify installation
npm run build:all:local     # Build packs and deploy locally (requires env/local.env)
```

**First-time setup**: Copy `env/local.env.example` to `env/local.env` and set `LOCAL_DIR` to the existing Deathwatch system directory:

```
LOCAL_DIR=path/to/FoundryVTT/Data/systems/deathwatch
```

**See [docs/developer/build-deploy.md](docs/developer/build-deploy.md) for detailed build commands and deployment setup.**

---

## Essential Commands

### Testing

```bash
npm test                                          # Run all tests
npm test -- tests/combat/combat.test.mjs          # Run specific test file
npm test -- --testPathPatterns="weapon-qualities"  # Run pattern match
npm run test:coverage                             # Generate coverage report
```

### Build & Deploy

```bash
npm run format:json         # Format compendium JSON files
npm run build:packs         # Validate + compile packs to LevelDB
npm run build:copy          # Deploy to local Foundry (reads env/.env)
npm run build:all           # build:packs + build:copy
```

**See [docs/developer/build-deploy.md](docs/developer/build-deploy.md) for complete command reference.**

---

## Developer Reference Documentation

**Location**: `docs/developer/` - Deep-dive reference docs loaded on demand

| Topic               | File                                                          | When to Read                      |
| ------------------- | ------------------------------------------------------------- | --------------------------------- |
| **Getting Started** | [build-deploy.md](docs/developer/build-deploy.md)               | Setup, commands, deployment       |
| **Foundry API**     | [foundry-api.md](docs/developer/foundry-api.md)                 | TextEditor, ApplicationV2, sheets |
| **Architecture**    | [architecture.md](docs/developer/architecture.md)               | DataModels, helpers, init pattern |
| **Combat**          | [combat-system.md](docs/developer/combat-system.md)             | Combat flow, weapon qualities     |
| **Character**       | [modifiers.md](docs/developer/modifiers.md)                     | Modifiers, cybernetics, ranks     |
| **Squad System**    | [cohesion-squad.md](docs/developer/cohesion-squad.md)           | Cohesion, Solo/Squad Mode         |
| **Mental State**    | [insanity-corruption.md](docs/developer/insanity-corruption.md) | IP/CP tracking, curses            |
| **Testing**         | [testing.md](docs/developer/testing.md)                         | Jest, TDD workflow, coverage      |
| **Code Quality**    | [coding-standards.md](docs/developer/coding-standards.md)       | CSS, error handling, logging      |
| **Patterns**        | [item-patterns.md](docs/developer/item-patterns.md)             | Item identification, key field    |
| **Data**            | [compendium.md](docs/developer/compendium.md)                   | Pack system, ID conventions       |
| **Infrastructure**  | [foundry-adapter.md](docs/developer/foundry-adapter.md)         | FoundryAdapter, testability       |
| **Constants**       | [constants.md](docs/developer/constants.md)                     | Magic number elimination          |
| **Migrations**      | [migration-system.md](docs/developer/migration-system.md)       | Data versioning, upgrades         |

**See [docs/developer/README.md](docs/developer/README.md) for full documentation index.**

---

## Project Memory

The repository tracks shared development lessons, workflow preferences, and project history in [docs/project-memory/](docs/project-memory/MEMORY.md). Keep notes focused and update the index when adding or moving a note. Record durable findings here. Treat implementation history as context and verify current behavior against the source, tests, and package scripts. Update affected guides and notes when a change makes their instructions inaccurate. Keep personal settings in your agent's user configuration.

---

## Architecture Quick Reference

### Socket Communication Pattern

**Player actions on GM-owned actors** require socket routing (Foundry document permissions):

```javascript
// Check permissions first
const canUpdate =
  game.user.isGM || actor.testUserPermission(game.user, "OWNER");

if (!canUpdate) {
  // Route through socket - GM will execute with their permissions
  game.socket.emit("system.deathwatch", {
    type: "actionType",
    actorId: actor.id,
    data: {
      /* action data */
    }
  });
  return;
}

// Direct execution (user has permission)
await actor.system.doSomething(data);
```

**Socket handler (GM-only):**

```javascript
game.socket.on("system.deathwatch", async (data) => {
  if (data.type === "actionType" && game.user.isGM) {
    const actor = game.actors.get(data.actorId);
    await actor.system.doSomething(data.data);
  }
});
```

See `src/module/init/socket.mjs` for registered handlers.

### Animation System

**Chat Message Data Attributes** - Combat helpers create chat messages with `data-attack-type` attribute:
- `"ranged"` - Guns (bolters, las, plasma) → AnimationHook plays weapon animation
- `"grenade"` - Thrown/grenades → GrenadeHelper plays grenade animation
- `"melee"` - Melee weapons → Automated Animations handles
- `"psychic"` - Psychic powers → Automated Animations handles

**AnimationHook** (`src/module/hooks/animation-hook.mjs`) only processes explicit `attackType === 'ranged'`. No default fallbacks.

**Critical:** All ranged attack dialogs MUST set `data-attack-type` explicitly to prevent dual-firing animations.

### Foundry v13-v14 TypeDataModel Pattern

- **DataModel classes** (`src/module/data/`) define schemas and derived data
- **Document classes** (`src/module/documents/`) are thin shells that delegate to DataModels
- **Initialization** (`src/module/init/`) uses modular pattern with static `register()` methods

**See [docs/developer/architecture.md](docs/developer/architecture.md) for detailed architecture documentation.**

### Helper Organization

- **Combat** (`src/module/helpers/combat/`) — Pure combat logic, weapon qualities, damage
- **Character** (`src/module/helpers/character/`) — Modifiers, XP, ranks, wounds
- **UI** (`src/module/helpers/ui/`) — Chat messages, templates, dialogs
- **Core** (`src/module/helpers/`) — Logger, error handler, validation, FoundryAdapter

**All helpers are pure functions (testable without Foundry globals).**

### Key Patterns

- **FoundryAdapter** — All Foundry API calls routed through adapter for testability ([foundry-adapter.md](docs/developer/foundry-adapter.md))
- **Item Keys** — Never match by ID/name, use `key` field ([item-patterns.md](docs/developer/item-patterns.md))
- **CHARACTERISTICS Constant** — Source of truth for characteristic keys (ws, bs, str, tg, ag, int, per, wil, fs). Never hardcode. Import from `src/module/helpers/constants/characteristic-constants.mjs`
- **Constants** — No magic numbers, use constants from `src/module/helpers/constants/` ([constants.md](docs/developer/constants.md))
- **Error Handling** — Wrap event listeners with `ErrorHandler.wrap()` ([coding-standards.md](docs/developer/coding-standards.md))
- **Logging** — Use `Logger.category('X.Y').debug()` for subsystem logs or `Logger.debug()` for one-off messages. Never use `console.*` ([coding-standards.md](docs/developer/coding-standards.md))

---

## Testing Philosophy

**Prefer Test-Driven Development (TDD)** when implementing features or fixing bugs.

1. Write failing test first
2. Implement minimal fix
3. Verify all tests pass
4. Refactor if needed

**For debugging:** Identify the root cause, examine working patterns, and verify a hypothesis before implementing a fix. Use the systematic-debugging skill if available.

**See [docs/developer/testing.md](docs/developer/testing.md) and [docs/project-memory/testing_standards.md](docs/project-memory/testing_standards.md) for complete testing documentation.**

---

## Git Branch Strategy

- **Main branch**: `main`

When creating PRs, target the `main` branch.

---

## System Notes

- **Foundry version**: Supports v13 and v14 (tested on v14.x, uses v14 Region API for templates)
- **Grid**: 3 meters per square (metric)
- **Token bars**: Primary = Wounds, Secondary = Fatigue
- **Initiative formula**: `1d10 + @agBonus + @initiativeBonus`
- **Enemy auto-folder**: New Enemy/Horde actors auto-move to "Enemies" folder
- **Skip Defeated**: Combat tracker defaults to skipping defeated combatants
- **Measured Templates**: Drag from "Measured Templates" compendium to canvas. Templates are pre-configured for common weapons (flamers, grenades) and psychic powers. GM determines which tokens are hit.

---

## Need More Detail?

- **Architecture deep-dive?** → [docs/developer/architecture.md](docs/developer/architecture.md)
- **Combat mechanics?** → [docs/developer/combat-system.md](docs/developer/combat-system.md)
- **Testing approach?** → [docs/developer/testing.md](docs/developer/testing.md)
- **Coding standards?** → [docs/developer/coding-standards.md](docs/developer/coding-standards.md)
- **All developer docs** → [docs/developer/README.md](docs/developer/README.md)
