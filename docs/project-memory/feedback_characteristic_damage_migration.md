---
name: feedback_characteristic_damage_migration
description: Store characteristic damage as a visible and editable system modifier
type: feedback
---

# Characteristic Damage as a System Modifier

Store characteristic damage in `actor.system.modifiers` so players can view, toggle, and remove the penalty under **Effects → Modifiers**. This replaced the dedicated characteristic damage fields in April 2026.

The [chat action](../../src/module/chat/button-handlers.mjs) uses a negative modifier with `effectType: 'characteristic'`, the characteristic key in `valueAffected`, and `source: 'Characteristic Damage'`. New entries are enabled constant Circumstance modifiers. Damage from the same named effect to the same characteristic accumulates in the existing entry.

Use the [modifier guide](../developer/modifiers.md) for the data model and handling of actor effects.
