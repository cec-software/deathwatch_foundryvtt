---
name: reference_build_scripts
description: Build script locations and purposes
type: reference
---

# Build Scripts

Scripts live in [builds/scripts](../../builds/scripts). [package.json](../../package.json) defines the command order.

- `compactJson.mjs` organizes and compacts source records. `npm run format:json` then runs Prettier.
- `validatePacks.mjs` checks document IDs, talent compendium IDs, and weapon quality ID/key matches. It also synchronizes linked embedded content and warns about missing images.
- `compilePacks.mjs` writes LevelDB data for Item, Actor, RollTable, and Macro packs. It builds pack folders from source subdirectories and fills macro commands from sibling JavaScript sources.
- `copyLocal.mjs` reads the configured `LOCAL_DIR`, clears that directory's contents, and copies runtime files from `src/`. The default scripts read `env/.env` and the `:local` scripts read `env/local.env`.
- `stageRelease.mjs` stages the manifest and system files for the CI release. See the [release workflow](../../.github/workflows/release.yml) and [release guide](../releases.md).
- `migrateEnemyIds.mjs` is a maintenance script for assigning enemy and Horde IDs. Existing source IDs are part of compendium provenance, so preserve them during ordinary data edits.

See the [build and deploy guide](../developer/build-deploy.md) for setup and commands.
