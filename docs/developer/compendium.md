# Compendium Pack System

The registered packs and document types are listed in [src/system.json](../../src/system.json). Edit the source JSON under `src/packs-source/`. The build writes generated LevelDB packs to `src/packs/`.

## Adding or Editing Content

1. Put the document in the appropriate pack directory. Individual enemies and hordes both belong to the `enemies` Actor pack. Use a neighboring entry of the same type as the schema example. The `_templates` directory contains starting points, some of which retain legacy fields.
2. Assign a unique, stable top-level `_id` across the source packs. Follow nearby entries for naming conventions, such as `plas00000000004` for a plasma weapon or `cyb000000001` for a cybernetic. For enemy Actors, also give each embedded item a stable ID that is unique within its parent. The update workflow relies on those IDs.
3. For talents, set `system.compendiumId` to the top-level `_id`. For weapon qualities, make `system.key` match `_id`. Include `system.book` and `system.page` where the source is known.
4. Run `npm run build:packs`, review any tracked JSON changes produced by the build, and test the compiled document in Foundry.

When an actor uses a reusable item, create or reuse its standalone compendium definition first, then embed a copy with the actor's loadout. Keep entries that depend on a particular actor or encounter embedded on that actor. The [source authoring standard](../../src/packs-source/AGENTS.md#items-on-actors) describes how to choose and preserve per-actor values.

For a matching embedded weapon, armor or gear item, use the shared item's bare ID in the embedded item's top-level `_sourceId`. The validator checks that the source resolves. The actor copy supplies its own system fields, including equipped state and profile citations.

For a current weapon example, see the [Ragefire plasma gun source](../../src/packs-source/weapons/imperial/plasma/plasma-gun-ragefire.json). It uses `system.dmg` for the damage formula, `dmgType` for damage type, `class` for the weapon class, `rof` for the fire modes, and `attachedQualities` entries such as `{ "id": "volatile" }`. See the [weapon DataModel](../../src/module/data/item/weapon.mjs) for field types and defaults.

### Author and review stackable traits

Use the trait's supported stacking behavior when creating new actors or reviewing existing sources. For Unnatural Characteristic, use the shared definition for the characteristic and embed one copy per rank. Each copy has its own stable embedded `_id` and points to the same shared `_sourceId`. Two copies of the shared trait produce ×3. The [modifier guide](modifiers.md#unnatural-characteristic-stacking) explains how the actor combines them.

When replacing an older single ×3 entry, preserve its embedded ID on the first shared copy and assign a new ID to the second. Review the complete set of items after pack validation and confirm the prepared multiplier and effective bonus. The world item update review works on existing item copies, so check the complete stack separately when the number of items on an already imported actor changes. See [compendium item updates](migration-system.md#compendium-item-updates).

## Build Pipeline

| Command or stage | Behavior |
|---|---|
| `npm run format:json` | Compacts source JSON and formats it with Prettier. |
| `npm run build:validate` | Checks cross-pack top-level ID uniqueness, source IDs, talent compendium IDs, and weapon quality ID/key matches. Synchronizes select fields of embedded enemy traits, talents, and psychic powers linked by `_sourceId`. Linked traits inherit a shared rule key when the embedded copy has none. Missing images produce warnings. |
| `npm run build:packs` | Formats, validates, and compiles the packs. Macro commands are populated from sibling JavaScript during compilation. |

The validator checks build invariants. Use the actual DataModel and a Foundry check for schema and gameplay verification. See [macro development](macro-development.md) for macro pairs, [item identification](item-patterns.md) for cross-references, and [compendium item updates](migration-system.md) for how changes reach existing world copies.
