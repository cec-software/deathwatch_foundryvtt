---
name: horde_breaking_implementation
description: Horde breaking thresholds, turn timing, and combat tracker sync
type: project
---

# Horde Breaking

The Horde DataModel tracks damage in `system.hordeBreaking`, scoped to the combat, round, and active combatant. Losses in the same turn accumulate. Losing at least 25% of starting Magnitude in one turn queues a Willpower Test for the Horde's next turn. The active GM's `combatTurnChange` hook handles turn changes and round rollover. It reads the incoming Horde again after Necron recovery. A dismissed prompt leaves its test pending.

Routed damage carries the target Token UUID and, when known, the encounter ID. The GM verifies encounter membership against the target token, including when another encounter is shown in the GM's tracker.

- **Ordinary Hordes.** A pending test takes −10 below 50% of starting Magnitude. Below 25%, the Horde automatically breaks at the start of its turn.
- **Fearless and Disciplined.** Fearless skips all Magnitude-based breaking checks. Disciplined rolls without the ordinary penalty and replaces automatic breaking below 25% with a test at −10, per Living Errata v1.1.
- **Retreat and destruction.** Broken Hordes stay in initiative. Chat gives the GM the highest movement rate for fleeing or the Fighting Withdrawal instructions. Destruction applies `dead` when Magnitude reaches zero. The active effect hook retains rated Necron Hordes for reanimation and removes ordinary dead Hordes from encounters in progress.

See the [helper](../../src/module/helpers/combat/horde-breaking.mjs), [turn hook](../../src/module/init/socket.mjs), [Horde DataModel](../../src/module/data/actor/horde.mjs), and [breaking tests](../../tests/combat/horde-breaking.test.mjs).
