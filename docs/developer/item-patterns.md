# Item Identification

Choose the identifier that matches the lookup. Use a stable `system.key` where the item schema and consuming logic support one. Names are display labels and users can rename them.

## Rule and Catalog Keys

Weapon qualities declare `system.key` and use the same value for the compendium document's `_id`. Weapon `system.attachedQualities` entries refer to that ID. Use `WeaponQualityHelper` to resolve or query qualities, including entries that carry parameters.

Use item-specific conventions for other rule lookups. For example, the [talent schema](../../src/module/data/item/talent.mjs) and XP calculator use `system.compendiumId` to identify catalog talents for costs and prerequisites.

## Document References

Use an embedded item ID when referring to one concrete instance owned by an actor. For example, a weapon's `loadedAmmo` identifies an ammunition item in the actor's collection, and `attachedUpgrades` stores references consumed by the upgrade helpers. Resolve those references in the owning actor's collection.

Use a source UUID or recorded Foundry provenance when tracking a copy back to its source. The [compendium updater](migration-system.md) uses that relationship to review changes to imported copies. Keep source IDs stable in the pack.

- [Base item DataModel](../../src/module/data/item/base-item.mjs)
- [Weapon quality DataModel](../../src/module/data/item/weapon-quality.mjs) and [quality lookup](../../src/module/helpers/combat/weapon-quality-helper.mjs)
- [Weapon upgrade lookup](../../src/module/helpers/combat/weapon-upgrade-helper.mjs) and [weapon modifier collection](../../src/module/helpers/combat/weapon-modifier-collector.mjs)
