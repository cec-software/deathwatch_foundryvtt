# Cohesion & Kill-Team System

The shared pool is stored in `deathwatch.cohesion` as `{ value, max }`. Other world settings track the squad leader actor ID (`squadLeader`), the GM's adjustment (`cohesionModifier`), sustained abilities (`activeSquadAbilities`), and whether the pool has already lost Cohesion this round (`cohesionDamageThisRound`).

## Maximum Cohesion

`CohesionHelper.calculateCohesionMax()` adds the squad leader's Fellowship Bonus (Fellowship divided by 10, rounded down), rank bonus, highest Command training bonus, and GM adjustment. The result is floored at zero.

| Input | Bonus |
|---|---|
| Rank 1–3 / 4–5 / 6–8 | +0 / +1 / +2 |
| Command untrained / trained / mastered / expert | +0 / +1 / +2 / +3 |

For example, Fellowship 45, Rank 5, mastered Command, and a +1 GM modifier give 8 maximum Cohesion.

## Mode and Abilities

Each character stores its mode in `system.mode` (`solo` or `squad`). The Cohesion Panel exposes the pool, leader, character modes, and sustained abilities. A Cohesion Challenge succeeds when `1d10` is at or below current Cohesion. When the pool reaches zero, the GM-side settings hook drops the squad to Solo Mode and clears sustained abilities.

Abilities use embedded `special-ability` items. `CohesionPanel.activateSquadAbility()` checks mode, cost, and whether the actor is already sustaining an ability. Activation spends Cohesion and records the ability in the world setting if it is sustained. Deactivation removes that entry while keeping the activation cost spent. Non-GM activation and deactivation requests go through `activateSquadAbility` and `deactivateSquadAbility` on the system socket.

## Cohesion Damage and Rally

The qualifying damage check uses at least 10 raw damage from a weapon with Accurate, Blast, or Devastating. The helper also provides a Fear eligibility check. The Cohesion damage prompt offers a Command or Fellowship rally test. Success prevents the loss. Failure or accepting the damage costs 1 Cohesion and marks the round as damaged. Recovery uses `recoverCohesion()`, capped at the pool maximum.

Devastating shows its additional point of Cohesion damage for a target in Squad Mode on the weapon damage card, or on a failed flame dodge result. This notice is independent of Wounds and the qualifying raw damage check. The GM adjudicates and applies the point manually.

## Source and Tests

- [Cohesion calculations](../../src/module/helpers/cohesion.mjs) and [mode and ability checks](../../src/module/helpers/mode-helper.mjs)
- [Cohesion Panel](../../src/module/ui/cohesion-panel.mjs), [world settings](../../src/module/init/settings.mjs), [socket handlers](../../src/module/init/socket.mjs), and [chat actions](../../src/module/chat/button-handlers.mjs)
- [Cohesion tests](../../tests/helpers/cohesion.test.mjs)
