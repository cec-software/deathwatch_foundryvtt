# Attack Animation Setup

Deathwatch's ranged animation hook plays weapon effects through Sequencer and JB2A. Enable `sequencer` and either JB2A Free (`JB2A_DnD5e`) or JB2A Patreon (`jb2a_patreon`) in the world. Ranged playback is built into the system.

## Verify Ranged Playback

1. Place the attacker and defender on the active scene, select the attacker, and target the defender.
2. Roll a ranged attack from the actor sheet. Check for projectile or beam effects between the tokens.
3. Try a burst and compare playback with `data-rounds-fired` on the attack card.
4. If no effect plays, check that the libraries are active, both tokens can be resolved on the canvas, and the chat metadata identifies the weapon.

`AnimationHook` listens to `createChatMessage` and reads the `.dw-attack-roll` element. It handles cards with an explicit `data-attack-type="ranged"`. The card provides `data-actor-id`, `data-item-id`, `data-rounds-fired`, and optional animation and token metadata. Token IDs take precedence over the fallback lookup using the actor's active token and the current user's target.

## Weapon Classification

Set `system.animationKey` on a weapon to override classification. Supported values are `bolt`, `las`, `plasma`, `melta`, `flame`, and `generic`. With an empty override, the helper classifies the attack using the weapon name and damage type. The JB2A asset keys and timing are configured in `AnimationHelper.getAnimationConfig()`.

## Other Attack Paths

Flame attacks use the targeted token to aim the JB2A effect. The attack's effective range sets the distance, and Sequencer clips the flames to a 30° cone.

Grenades use their own animation helper after the final landing point is calculated, including any scatter. Keep explicit attack types on melee, psychic, and grenade cards so the ranged hook skips them. If a separate animation module also plays effects for ranged attacks, remove its overlapping ranged configuration to avoid duplicate playback.

- [Chat animation hook](../../src/module/hooks/animation-hook.mjs)
- [Animation assets and playback](../../src/module/helpers/ui/animation-helper.mjs)
- [Grenade targeting and scatter](../../src/module/helpers/combat/grenade-helper.mjs)
- [Animation hook tests](../../tests/hooks/animation-hook.test.mjs)
