# Data Migrations and Compendium Item Updates

Deathwatch uses DataModel migrations for schema compatibility and a GM review workflow for updating existing copies of compendium items.

## Schema Migrations

Implement schema compatibility in the affected DataModel's static `migrateData(source)` method and delegate to `super.migrateData(source)`. For example, the weapon DataModel fills an empty `clip` from a legacy `capacity.max`. The talent DataModel converts legacy characteristic and talent prerequisite fields.

Keep migrations safe when Foundry supplies partial data or a document has already been migrated. Exercise the migration with both legacy and current source data.

- [Weapon DataModel](../../src/module/data/item/weapon.mjs)
- [Talent DataModel](../../src/module/data/item/talent.mjs)

## Temporary Compatibility Code

Mark temporary runtime fallbacks with `TODO(compat-cleanup)`. Name the legacy data they handle, the upgrade condition that makes removal safe, and any related call sites. Include a target release when one has been decided.

Before removing a fallback, verify that every supported upgrade path converts or excludes the affected data, including worlds that skip releases. For compendium fixes, check existing world, actor, and unlinked token items, including copies without recorded provenance. A rebuilt pack or a completed optional GM review can still leave legacy copies behind.

## Compendium Item Updates

The GM can open **Compendium Item Updates** in system settings. During `ready`, the system checks `deathwatch.lastReviewedSystemVersion` and offers a package review when the installed version is newer or has never been reviewed. A clean scan with no proposed changes or read issues records the version immediately. The GM can also review copies of an original world item from its sidebar context menu.

The review scans world items and actor items, including items on unlinked scene tokens. Package scope follows recorded Deathwatch compendium sources, including embedded items on compendium actors. World-item scope follows actor and token item copies linked to the selected original world item. The updater reads provenance from `flags.deathwatch.contentSource`, `_stats.compendiumSource`, and `flags.core.sourceId`. The sources must agree when several are present. Preserve document and embedded-item IDs when editing pack source.

The planner compares persisted fields allowed by the item field policy. The GM selects proposed changes in the preview. Apply checks that sources and targets still match the approved differences and records outcomes in a private GM journal. The review can resume an interrupted application for the same version after its world-level reservation expires. Active writers renew their reservation and check it before writes. Completing a package review advances the recorded version. An individual world-item review leaves that version tracking to the package workflow.

The package preview lists missing recorded sources. For a consistent legacy link, the GM can supply a replacement UUID from the same pack and item type. The updater records the replacement separately and honors it while the original provenance still matches.

## Implementation and Verification

| Source | Responsibility |
|---|---|
| [Content review app](../../src/module/ui/content-migration-app.mjs) | Startup prompt, preview, approval, and reports |
| [Source resolver](../../src/module/migrations/content-sources.mjs) | Recorded provenance and source lookup |
| [World document discovery](../../src/module/migrations/world-content-documents.mjs) | World items, actor items, and unlinked token items |
| [Field policy](../../src/module/migrations/item-field-policy.mjs) | Updatable definition fields and preserved gameplay fields |
| [Planner](../../src/module/migrations/content-planner.mjs) | Differences based on persisted data |
| [Runner](../../src/module/migrations/content-runner.mjs) | Preview, revalidation, application, and reports |
| [Review storage](../../src/module/migrations/content-review-storage.mjs) | Private journal and writer reservation |

Run `npm test -- tests/migrations` for the updater tests. In a copy of a Foundry world, verify that an imported item with recorded provenance receives the selected definition changes and retains its gameplay state. Check that unselected changes, stale items, and unresolved sources are handled as expected.
