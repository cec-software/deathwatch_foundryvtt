# Power armour verification

The [table guide](power-armour.md) covers configuration, operating the suit and adjustments during play. The project’s Phase 1 register contains the printed/PDF page crosswalk and table rulings. The player-managed history decision supersedes the duplicate-table exception in the earlier plan.

## Automated checks

| Source or decision | Tests | Evidence and boundaries |
|---|---|---|
| Rites of Battle pp. 149–155, PDF 150–156. Core Rulebook pp. 161–163, PDF 162–164 | tests/data/power-armor-compendium.test.mjs | Eight profiles and table coverage. The ranges on the final two Battle Scars results follow the user’s adjudication. |
| Rites of Battle pp. 151–155, PDF 152–156. Core pp. 162–163, PDF 163–164 | tests/data/armor-mission.test.mjs, tests/data/armor-profile.test.mjs | Pack bindings, Core identities, conditional modifiers, helmet, component and mission results. An entry’s presence in the pack does not establish its effect in a live encounter. |
| Player-managed selection and suit ownership | tests/data/armor-attachments.test.mjs, tests/data/armor-state.test.mjs, tests/documents/power-armor-roundtrip.test.mjs | Mark limits, different entries from one table, state validation and copy remapping. |
| Rites of Battle pp. 151–152 and 155, PDF 152–153 and 156. Table ruling R4b | tests/combat/errant-gorget.test.mjs, tests/chat/damage-card-actions.test.mjs | Die boundaries, redirected cover, repeated resolution and existing claim handling. |
| Rites of Battle pp. 149–155, PDF 150–156. Core pp. 162, 212 and 277, PDF 163, 213 and 278 | tests/modifiers/armor-context.test.mjs, tests/helpers/armor-cohesion.test.mjs | Scoped bonuses, highest relic and counting each actor once. |

## Foundry verification still required

Use a backed-up disposable world on each supported version, with a GM and an owning player. Import the new pack, open a legacy character, and compare the content preview with the item’s saved state. Check the marked suit and history data after restarting the world.

1. Equip a Mark IV, add three different histories including two from the same table, and attempt a fourth. Swap to another suit and back. Check only one set of bonuses applies and the three original selections persist.
2. Check a replacement helmet, helmet removal, awareness by sight or sound and interaction toggles from the sheet, macro and HUD. Compare each breakdown to the prepared modifier list.
3. Apply a burst to an unlinked Mark VIII token with different body and head cover. Check the same chat card on two clients, apply once and retry after reload. Compare the final location with the wounds and critical effect. Repeat with a helmet removed and with a chest-only component on another Mark. Check hidden rolls as a nonrecipient.
4. Check Iron armour from the rear and greaves from the front with a Primitive attack and actual cover. Compare both directions with the default sheet AP.
5. Spend Cohesion, edit the roster and change leader. Check that recalculation preserves spent points. Transfer an Undefeated suit at seven and verify that its bonus and linked histories survive. Confirm the Solo-only effect prevents Squad entry while active.

Live Foundry rendering, multi-client authority, restricted chat visibility, and old-world migration require runtime verification. The automated results cover the local system and pack data.
