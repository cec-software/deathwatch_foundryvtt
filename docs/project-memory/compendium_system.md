---
name: compendium_system
description: Compendium pack workflow and ID conventions
type: project
---

# Compendium Sources and Provenance

Edit the tracked files in `src/packs-source/` and generate LevelDB packs with `npm run build:packs`. Use neighboring entries as schema examples. Keep exported pack IDs stable and unique across top-level source documents. Embedded item IDs on enemy and Horde actors must be stable and unique within each parent actor.

Talent `system.compendiumId` matches the talent's `_id`. Weapon quality `system.key` matches the quality's `_id`. The validator also synchronizes selected fields of linked embedded enemy items. Review the resulting JSON diff because the validation command can write those changes.

Author reusable actor items in their shared compendium first, then embed copies with actor-specific settings. Keep bespoke entries whose rules depend on a single actor or encounter embedded on that profile. Follow the [source authoring standard](../../src/packs-source/AGENTS.md#items-on-actors).

When adding or reviewing an actor, express higher ranks of a stackable trait through its supported stacking behavior. For Unnatural Characteristic, use one shared source per characteristic and one embedded copy per rank. Keep distinct embedded IDs even when the copies share one source ID. Two copies yield ×3 and three yield ×4. When converting an older ranked entry, check the entire set of copies and verify the prepared multiplier and bonus before and after the change.

Preserve Foundry provenance when copying content. The GM review workflow uses recorded source UUIDs to propose changes to existing copies and applies the approved definition fields. Compendium data changes and DataModel schema compatibility use different entry points.

See the [pack guide](../developer/compendium.md), [build script reference](reference_build_scripts.md), and [migration guide](../developer/migration-system.md).
