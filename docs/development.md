# Development

See the [developer reference](developer/README.md) for subsystem guides and the [workflow index](workflows/README.md) for common development tasks.

## Prerequisites
- [Node.js 24 or later](https://nodejs.org/)
- [Foundry VTT v13 or v14](https://foundryvtt.com/)

## Setup
```bash
git clone https://github.com/cec-software/deathwatch_foundryvtt.git
cd deathwatch_foundryvtt
npm ci
```

For local deployment, copy `env/local.env.example` to `env/local.env` and set
`LOCAL_DIR` to the existing Deathwatch system directory in your Foundry data
folder. The copy command clears that directory before copying the build. Run
`npm run build:all:local` to compile and deploy. The default commands
`npm run build:copy` and `npm run build:all` read `env/.env`.

| Command | Description |
|---------|-------------|
| `npm test` | Run all tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Run tests with coverage report |
| `npm run format:json` | Compact + Prettier JSON formatting |
| `npm run build:packs` | Validate and compile compendium packs |
| `npm run build:copy` | Deploy to local Foundry installation |
| `npm run build:all` | Validate + build packs + deploy |
| `npm run build:all:local` | Validate, build, and deploy using `env/local.env` |

## Project Structure
```
src/
├── module/
│   ├── data/                  # TypeDataModel classes (v13 programmatic schemas)
│   │   ├── actor/             # Character, NPC, Enemy, Horde DataModels
│   │   └── item/              # 17 item type DataModels
│   ├── documents/             # Actor & Item document shells
│   ├── helpers/               # 30+ helper modules
│   │   ├── combat/            # Combat logic (11 files)
│   │   ├── character/         # Character data computation (6 files)
│   │   └── ui/                # UI/presentation helpers (5 files)
│   ├── ui/                    # UI Application classes (CohesionPanel)
│   ├── sheets/                # Actor and Item sheet UI
│   └── deathwatch.mjs         # System entry point
├── packs-source/              # Compendium JSON source files (version controlled)
├── packs/                     # Compiled LevelDB packs (generated)
├── styles/                    # Modular CSS (variables, 10 component files)
├── templates/                 # Handlebars HTML templates
├── icons/                     # Item, weapon, enemy artwork
└── system.json                # Foundry system manifest
tests/                         # Jest test suites
builds/scripts/                # Build, validation, and deployment scripts
```

## Architecture

The system uses Foundry v13-v14's **TypeDataModel** pattern:

- **DataModel classes** (`src/module/data/`) define programmatic schemas and derived data logic for all 4 actor types and 17 item types
- **Document classes** (`src/module/documents/`) are thin shells that delegate to DataModels
- **Helper classes** (`src/module/helpers/`) contain pure business logic (combat calculations, modifier collection, XP computation) for testability
- **Polymorphic combat** — `DeathwatchActorBase` defines combat methods (`getArmorValue`, `getDefenses`, `receiveDamage`, etc.) overridden by Horde for magnitude-based mechanics
- **FoundryAdapter** wraps all Foundry API calls, enabling unit testing without a running Foundry instance
- **Socket communication** for multiplayer Squad Mode activation

## Testing

Tests use **Jest** with ES modules. Foundry VTT globals are mocked in `tests/setup.mjs`.

```bash
# Run a single test file
npm test -- tests/combat/combat.test.mjs

# Run tests matching a pattern
npm test -- --testPathPattern="weapon-qualities"
```

Coverage reports are generated at `coverage/lcov-report/index.html`.

## Adding Compendium Content

1. Create a JSON file in the appropriate `src/packs-source/` subdirectory
2. Assign a unique `_id` following the pack's ID convention (see `_templates/` for examples)
3. Run `npm run build:packs` to validate and compile
4. The build will fail if any duplicate IDs are detected across all packs

## Modifier System

Items, talents, chapters, and traits can modify character attributes via the modifier system:

```json
{
  "name": "Chapter Strength Bonus",
  "modifier": 5,
  "effectType": "characteristic",
  "valueAffected": "str",
  "enabled": true
}
```

Supported effect types: `characteristic`, `characteristic-post-multiplier`, `skill`, `initiative`, `wounds`, `armor`, `psy-rating`, `movement`, `movement-restriction`, `psychic-test`, `no-perils`

See [Releases](releases.md) for GitVersion and the GitHub release workflow.
