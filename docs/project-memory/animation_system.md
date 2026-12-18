---
name: animation-system
description: Animation hook architecture for weapon attacks - how data-attack-type prevents dual-firing animations
type: reference
---

# Attack Animation Routing

The ranged hook listens for `createChatMessage` and handles `.dw-attack-roll` cards explicitly marked `data-attack-type="ranged"`. Keep the attack type explicit. An earlier fallback treated untyped cards as ranged and caused duplicate projectiles on attack paths with their own animations.

- Ranged cards provide actor and item IDs, rounds fired, and optional token IDs and animation override. The hook uses Sequencer and JB2A when available.
- Grenade throws resolve scatter and animate at their final impact location through the grenade helper.
- Flame weapons and flame psychic powers can play their own effect when the attack is made. The Flame Attack macro applies the effects to selected targets.
- Melee and ordinary psychic cards use separate attack types so the ranged hook skips them.

See the [hook](../../src/module/hooks/animation-hook.mjs), [hook tests](../../tests/hooks/animation-hook.test.mjs), and [animation setup guide](../developer/automated-animations-setup.md).
