---
name: flamer-workflow-implementation
description: Flame attack card, ammunition and animation timing, and macro target resolution
type: project
---

# Flamer Workflow Implementation

In May 2026, the flame workflow moved animation and ammunition use to the Attack action and moved target application into the Flame Attack macro. Keep weapon, psychic, and macro entry points aligned through the shared flame card format.

- `CombatRouter.executeAttack()` routes flame weapons to `CombatHelper.weaponDamageRoll()` with `isFlamerAttack`. The flame path rolls once for the chat card, plays an effect when source and target tokens are available, and consumes a round where ammunition tracking applies.
- The Damage button is disabled for flame weapons on the character sheet. The GM controls the affected tokens and runs the Flame Attack macro. The macro reads recent cards from the last 20 chat messages and accepts manual input.
- A card supplies a numeric damage total that the macro can reuse. The macro passes its damage input to the resolution step as a formula. An entered dice formula is evaluated for each failed individual dodge or each hit on a Horde. Individual targets get a dodge prompt and, on failure, a separate Catch Fire test.
- The Horde path uses `ceil(range / 4) + 1d5` hits and batches the results. The macro's range comes from its own input.
- Strangleweb retains its damage formula on the shared card, disables ignition through the GM damage handler, and includes manual Deadly Snare instructions on a hit. Legacy cards continue to use the Catch Fire test.

See the [combat guide](../developer/combat-system.md#fire-system), [weapon flame workflow tests](../../tests/combat/flamer-attack-workflow.test.mjs), and [macro tests](../../tests/macros/flame-attack.test.mjs).
