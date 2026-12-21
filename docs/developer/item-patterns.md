# Item Identification

Choose the identifier that matches the lookup. Use a stable `system.key` where the item schema and consuming logic support one. Names are display labels and users can rename them.

## Rule and Catalog Keys

Weapon qualities declare `system.key` and use the same value for the compendium document's `_id`. A weapon stores each attached quality as an object with an `id` and an optional `value`. Dragging a quality onto a weapon uses its rule key as the ID and saves its display name with the attachment. A custom quality with a blank key uses its document ID. Use `WeaponQualityHelper` to query qualities that have a rule in the compendium, including entries that carry parameters.

Use item-specific conventions for other rule lookups. For example, the [talent schema](../../src/module/data/item/talent.mjs) and XP calculator use `system.compendiumId` to identify catalog talents for costs and prerequisites.

## Document References

Use an embedded item ID when referring to one concrete instance owned by an actor. For example, a weapon's `loadedAmmo` identifies an ammunition item in the actor's collection, and `attachedUpgrades` stores references consumed by the upgrade helpers. Resolve those references in the owning actor's collection.

Use a source UUID or recorded Foundry provenance when tracking a copy back to its source. The [compendium updater](migration-system.md) uses that relationship to review changes to imported copies. Keep source IDs stable in the pack.

For ammunition compatibility, weapons store a single `system.ammoFamily` key and ammunition stores the list `system.ammoFamilies`. Built-in labels and the world setting for custom labels are in the [compatibility helper](../../src/module/helpers/combat/ammo-compatibility.mjs). These keys are shared by all compatible weapon models. `loadedAmmo` still identifies one inventory item. The load handler requires a family match when installing ammunition. For installed ammunition, combat and Fire Selector block a known mismatch and tolerate missing assignments during compendium review.

Use a dash in `system.clip` for a ranged weapon with untracked ammunition. The weapon sheet derives **Untracked** from an explicit hyphen or em dash in Clip. This category blocks magazine installation and suppresses modifiers from stale ammo links. Keep `system.ammoFamily` empty on these profiles and use the weapon's own qualities for special combat rules. Melee and thrown weapons retain their own handling.

- [Base item DataModel](../../src/module/data/item/base-item.mjs)
- [Weapon quality DataModel](../../src/module/data/item/weapon-quality.mjs) and [quality lookup](../../src/module/helpers/combat/weapon-quality-helper.mjs)
- [Weapon upgrade lookup](../../src/module/helpers/combat/weapon-upgrade-helper.mjs) and [weapon modifier collection](../../src/module/helpers/combat/weapon-modifier-collector.mjs)
