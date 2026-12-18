# Build & Deploy

## Quick Start

**Prerequisites**: Node.js v24 and npm

```bash
npm install                 # Install dependencies
npm test                    # Verify installation
npm run build:all:local     # Build packs and deploy after configuring env/local.env
```

**First-time setup**: Copy `env/local.env.example` to `env/local.env`, set `LOCAL_DIR` to your existing Deathwatch system directory, and run `npm run build:all:local`. The default copy command reads `env/.env`.

---

## Development Commands

### Testing

```bash
npm test                    # Run all tests
npm run test:watch          # Watch mode
npm run test:coverage       # Generate coverage summary and JSON report

# Run specific test file
npm test -- tests/combat/combat.test.mjs

# Run tests matching a pattern
npm test -- --testPathPatterns="weapon-qualities"
```

### Build & Deploy

```bash
npm run format:json         # Compact and format all compendium JSON files
npm run build:validate      # Validate pack sources and sync select embedded fields
npm run build:packs         # Format, validate, and compile to LevelDB
npm run build:copy          # Copy src/ to local Foundry installation (see .env)
npm run build:all           # Run build:packs + build:copy
node builds/scripts/convertToWebp.mjs <file-or-dir>  # Convert PNG/JPG to WebP (⚠️ auto-deletes originals)
node builds/scripts/convertToWebp.mjs --trim <file.webp>  # Remove white background + trim
node builds/scripts/convertToWebp.mjs --trim-black <file.webp>  # Remove black background + trim
```

Set `LOCAL_DIR` to your existing Deathwatch system directory. The copy script clears that directory before copying runtime files from `src/` and skips `packs-source`. The default copy command reads `env/.env`. The `:local` variants read `env/local.env`.

---

## Git Branch Strategy

When creating PRs, target the `main` branch.

---

## Environment Configuration

### .env File Structure

```bash
# Path to your Deathwatch system directory
LOCAL_DIR=path/to/FoundryVTT/Data/systems/deathwatch
```

### Build Pipeline

1. Edit the tracked sources under `src/packs-source/`.
2. Run `npm run build:packs` to format and validate the sources and compile LevelDB packs in `src/packs/`.
3. Run the configured copy command to deploy the built system to `LOCAL_DIR`.

### Macro Sources

Compendium script macros have sibling `.js` and `.json` files. The pack compiler inserts the script into the compiled macro. See [macro development](macro-development.md).

## Testing Strategy

See the [testing guide](testing.md) for commands, test locations, mocks, and coverage goals.

---

## Releases

Pushes to `main` trigger the release workflow. It computes a version with GitVersion, runs tests, compiles packs, stages the manifest and ZIP, and publishes a tagged GitHub Release. See [Releases](../releases.md) for version bumps and release assets.

For a local check, run the tests, build the packs, and verify the changed behavior in Foundry. Check [schema migrations and compendium item updates](migration-system.md) when persisted data changes.

---

_Blessed deployment protocols complete._ ⚙️
