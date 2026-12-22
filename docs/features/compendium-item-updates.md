# Compendium Item Updates

[All features](../features.md) · [Compendium packs](compendium-packs.md)

Pack validation syncs selected fields from shared item definitions into bundled enemy actors. In Foundry, GMs can review updates to item copies already in their world and decide which values to adopt.

## Review updates in Foundry

1. Sign in as a GM and open **Game Settings → Configure Settings → Deathwatch → Compendium Item Updates → Open Review**. Deathwatch also checks at world startup when the installed version is newer than the world's last reviewed version or the world has yet to record a review.
2. Compare **Current Value** and **Source Value** for each field. The preview identifies the actor, scene token, or Items sidebar copy and lists any unlinked tokens that inherit an actor's change.
3. Select individual rows or use **Check All** to select every available row. **Apply** writes the selected values. Leave a row unchecked to keep its current value. **Finish without Changes** records the version as reviewed with no changes applied. **Defer** closes the window so you can come back later.
4. Check the **Update Report**. If a source or copy changed after preview, the affected row may be marked **Stale**. A row already matching the source appears as **Already current**. Use **Review** beside an excluded, failed, stale, or unavailable row to check that field again, or **Open Fresh Preview** to rescan. **View Last Report** reopens the saved report.

The package review can update linked copies in the Items sidebar, on world actors, and on unlinked scene tokens. Linked tokens use their world actor's items. An unlinked token inherits changes to fields it shares with its base actor and gets its own review rows for differing source values on overridden fields or token-only items.

The updater compares an item's name, image, and definition fields such as its description, book reference, or damage formula. It protects play state such as quantities, equipped status, loaded ammunition, rounds remaining, and attached upgrades. It can also block changes that conflict with that state, such as reducing a magazine's capacity below its remaining rounds.

The review updates existing items. If a bundled actor now uses two copies of a shared trait to replace one older entry, check the full set of traits on the world actor and any unlinked tokens with their own items. Replacing one Unnatural Characteristic ×3 entry with the shared trait requires two copies to keep the ×3 bonus. Confirm the effective multiplier on the actor sheet after the change. See [stacked traits](compendium-packs.md#actor-items-and-stacked-traits).

An interrupted **Apply** saves its selection and progress in the GM-only **Deathwatch Compendium Review Log**. Reopen the review and choose **Resume Apply** while the same system version is installed. If the updater still reports an active reservation after the browser closed unexpectedly, retry after five minutes. If the system version has changed, use a fresh preview to approve changes for that version.

If the preview lists an item under **Unavailable Sources**, choose **Relink Source** and paste the UUID of its replacement in the original Deathwatch compendium. The replacement must have the same item type. The new link appears in a fresh preview, where you can choose which definition changes to apply.

## Update copies of a custom world item

Create an independent item in the world **Items** sidebar and drag it from there onto the actors that use it. After editing the sidebar item, open its sheet as a GM and choose **Update Actor Copies** from the sheet header controls. Review and apply changes to the copies linked to that item, including eligible copies on scene tokens. The sheet action is available for independent sidebar items. Items imported from Deathwatch compendiums are handled through **Compendium Item Updates**.

Both reviews use the recorded source and require the source and copy to have the same item type. A matching display name alone does not establish a link. The package preview reports unavailable recorded sources and conflicting Deathwatch links. Items without a recorded source and stacks made from mixed sources are skipped.

## Maintain bundled actor items

1. Edit the shared item under `src/packs-source/`. Keep its `_id` stable so existing world copies can still resolve their source. Keep the bundled actor's `_id` and its embedded item's `_id` stable for the same reason.
2. For a shared trait, talent, or psychic power embedded in an actor under `src/packs-source/enemies/`, set the embedded item's top-level `_sourceId` to the shared item's bare `_id`. For example, the Lictor's Ambidextrous entry has its own `_id` and uses `_sourceId: "tal00000000011"` to refer to the Ambidextrous talent.
   Matching weapons and gear can use the same source link. The validator checks that the link resolves. Edit the shared entry and the actor's embedded copy when both need a new image. The embedded copy supplies its own image, rules, and loadout settings.
3. Run `npm run build:validate` and review the changes it writes to enemy JSON. The sync copies the shared image, description, book, and page when the source supplies them, and syncs the modifier list. A source modifier with a value of `0` keeps the actor's full modifier entry when the modifier `_id` matches. Edit the embedded item directly for other fields, such as a psychic power's range or XP cost. A missing `_sourceId` leaves the entry outside this sync. An unresolved `_sourceId` produces a warning and skips the entry.
4. Run `npm run build:packs` to validate and compile the updated packs. Include the intended changes to both the shared definitions and enemy JSON in the same contribution.

At build time, `_sourceId` links an enemy's embedded JSON to the shared definition. At runtime, the compiler gives the embedded item its own source identity, such as `Compendium.deathwatch.enemies.Actor.<actorId>.Item.<itemId>`. An item that came with a bundled enemy therefore follows that specific embedded definition in Foundry, including any enemy-specific values. An item copied directly from an item pack follows its own `Compendium.deathwatch.<pack>.Item.<itemId>` identity.
