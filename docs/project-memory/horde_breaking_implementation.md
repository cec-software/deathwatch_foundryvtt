---
name: horde_breaking_implementation
description: Horde breaking thresholds, turn timing, and combat tracker sync
type: project
---

# Horde Breaking

The Horde DataModel accumulates Magnitude lost in `system.magnitudeThisTurn`. The GM-side `updateCombat` hook checks this counter at the start of the Horde's turn when the update includes `turn`. The hook resets the counter after processing the check.

- **Automatic break.** Below 25% of starting Magnitude, the Horde breaks even when it has taken no new damage. Disciplined suppresses automatic breaking.
- **Willpower test.** Losing at least 25% of starting Magnitude during the tracked interval calls for a test. Below 50% remaining Magnitude the test takes a −10 penalty. Disciplined removes that penalty.
- **Broken and defeated.** `applyBroken()` sets `broken`, posts a chat message, and marks the combatant defeated if present. The separate destruction path in `receiveBatchDamage()` applies `dead` at maximum Magnitude loss.

Keep persistent low-Magnitude checks separate from checks based on the damage counter. See the [helper](../../src/module/helpers/combat/horde-breaking.mjs), [turn hook](../../src/module/init/socket.mjs), [Horde DataModel](../../src/module/data/actor/horde.mjs), and [breaking tests](../../tests/combat/horde-breaking.test.mjs).
