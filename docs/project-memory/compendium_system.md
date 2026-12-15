---
name: compendium_system
description: Compendium pack workflow and ID conventions
type: project
---

# Compendium Sources and Provenance

Edit the tracked files in `src/packs-source/` and generate LevelDB packs with `npm run build:packs`. Use neighboring entries as schema examples. Keep exported pack IDs stable and unique across top-level source documents. Embedded item IDs on enemy and Horde actors must be stable and unique within each parent actor.

Talent `system.compendiumId` matches the talent's `_id`. Weapon quality `system.key` matches the quality's `_id`. The validator also synchronizes selected fields of linked embedded enemy items. Review the resulting JSON diff because the validation command can write those changes.

Preserve Foundry provenance when copying content. The GM review workflow uses recorded source UUIDs to propose changes to existing copies and applies the approved definition fields. Compendium data changes and DataModel schema compatibility use different entry points.

See the [pack guide](../developer/compendium.md), [build script reference](reference_build_scripts.md), and [migration guide](../developer/migration-system.md).
