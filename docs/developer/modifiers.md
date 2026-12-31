# Modifier System

## Overview

Store manual modifiers and characteristic damage in `actor.system.modifiers`. The actor sheet shows these entries under **Effects → Modifiers**. Foundry Active Effects separately provide status conditions and can contribute to modifier collection.

### Situational Bonuses

Automate a situational bonus only when Foundry can identify the qualifying roll or event from the normal workflow, such as a weapon's link to an equipped servo-arm, or when the player can clearly apply it to a single roll. An equipped item alone does not establish that it was used for the test.

When the player or GM must judge whether a bonus applies, put the amount and trigger under a bold **Situational Bonuses** heading in the item description. Tell the player to enter the bonus in the roll's **Misc** field when it applies. For benefits resolved outside a roll, describe the manual adjustment at the point it applies. Use the item's **Modifiers** section for effects that Foundry can apply within their intended scope.

---

## Modifier Schema

Modifier-bearing documents store entries in `system.modifiers`. The numeric value or formula is the entry's `modifier` field:

```json
{
  "modifier": 5,
  "effectType": "characteristic",
  "valueAffected": "str",
  "enabled": true
}
```

---

## Effect Types

- `characteristic` — +5 STR, +10 BS, etc. (applied pre-multiplier)
- `characteristic-bonus` — Adjusts the characteristic bonus, including Unnatural Characteristic multipliers
- `characteristic-post-multiplier` — Applied after Unnatural Characteristic multiplier
- `skill` — +10 to Awareness, +20 to Command, etc.
- `initiative` — Initiative bonus
- `wounds` — Max wounds adjustment
- `armor` — The existing item modifier adds AP at all locations. For power armour, resolve location replacements and directional AP separately with `wornAP` in `src/module/helpers/character/armor-profile.mjs`. The actor adds the existing AP bonus and natural armour separately. Cover belongs to the hit.
- `psy-rating` — Psy Rating modifier
- `movement` — Flat adjustment to the Agility Bonus used for movement, including Size
- `movement-multiplier` — Multiplies the adjusted movement bonus. Multipliers such as Quadruped and Unnatural Speed compound before Half, Full, Charge, and Run are calculated.
- `movement-restriction` — Sets max movement type (e.g., "half" restricts to Half Action moves)
- `psychic-test` — Modifier to Focus Power tests
- `weapon-damage` — Adds weapon damage. Set `valueAffected` to `melee` or `ranged` to restrict the bonus to that attack type. Omit it for a bonus that can apply to either attack type.
- `no-perils` — Suppresses Perils of the Warp (e.g., Psychic Hood)

---

## Modifier Collection and Application

**Two modifier collection systems exist:**

1. **ModifierCollector** (`src/module/helpers/character/modifier-collector.mjs`)
   - For actor-level modifiers (characteristics, skills, wounds, armor, movement, psy rating)
   - Collected once per `prepareDerivedData()` call
   - Sources: actor.system.modifiers, modifiers from active items, and active effects

2. **WeaponModifierCollector** (`src/module/helpers/combat/weapon-modifier-collector.mjs`)
   - For weapon-specific modifiers (damage, penetration, range, righteous fury, etc.)
   - Collected for derived weapon stats and in attack contexts
   - Sources: weapon.system.modifiers, attached upgrades, loaded ammunition

Actor preparation passes an item array to the actor modifier collector. The weapon modifier collector resolves references using `actor.items.get(id)`.

Kroot Physiology suppresses Fieldcraft and Unnatural Perception during actor preparation when worn armour provides more than 3 AP. Individual actors use the highest equipped location AP after armour modifiers. Hordes use `gearArmor`. Natural armour contributes to damage mitigation separately. Older copies of the relevant traits are recognized through their compendium source or original embedded item ID.

### Unnatural Characteristic stacking

`ModifierCollector` groups enabled `characteristic-bonus` modifiers by affected characteristic and modifier name. In each multiplier group, the first modifier sets the multiplier and each additional `xN` contributes `N - 1`. For Unnatural Characteristic, equivalent copies of the shared `x2` modifier therefore produce ×2, ×3, ×4 and so on. Keep the shared modifier name and target on each embedded copy so they group together. The result multiplies the characteristic bonus. See [modifier collection](../../src/module/helpers/character/modifier-collector.mjs) and [pack authoring](compendium.md#author-and-review-stackable-traits).

The [Necron roster regression test](../../tests/data/necron-compendium.test.mjs) verifies that two shared copies of each trait prepare both the Canoptek Spyder and generated C’tan Shard at ×3 while the existing roster checks pin their effective Strength and Toughness bonuses.

---

## Weapon Modifier Collection

**Location**: `src/module/helpers/combat/weapon-modifier-collector.mjs`

For weapon-specific modifiers (damage, penetration, range, etc.), use `WeaponModifierCollector` instead of `ModifierCollector`.

**Why separate?**
- **Different lifecycle**: Actor modifiers collected once per update, weapon modifiers collected per attack
- **Different sources**: Weapon + upgrades + ammo (context-dependent)
- **Different context**: Attack context affects which modifiers apply (single-shot vs auto-fire)

### Usage

```javascript
import { WeaponModifierCollector } from '../helpers/combat/weapon-modifier-collector.mjs';

// Collect all weapon-related modifiers
const weaponMods = WeaponModifierCollector.collectWeaponModifiers(weapon, actor, {
  isSingleShot: true,
  isAutoFire: false
});

// Structured output (grouped by effect type)
console.log(weaponMods.damage);           // weapon-damage modifiers
console.log(weaponMods.penetration);      // weapon-penetration modifiers
console.log(weaponMods.characteristic);   // characteristic modifiers (BS bonuses from upgrades)
console.log(weaponMods.righteousFury);    // righteous-fury-threshold modifiers
console.log(weaponMods.magnitudeBonus);   // magnitude-bonus-damage modifiers
console.log(weaponMods.characteristicDamage);  // characteristic-damage effect (or null)
console.log(weaponMods.ignoresNaturalArmor);   // boolean flag
console.log(weaponMods.prematureDetonation);   // { threshold: 101, source: null }
```

### Context-Aware Filtering

Some modifiers only apply in specific contexts:

- **Motion Predictor** (`requiresAutoFire: true`): Only active during semi-auto/full-auto attacks
- **Single-shot upgrades** (`singleShotOnly: true`): Only active when the caller supplies `isSingleShot`

Pass context object to enable filtering:

```javascript
// Single shot attack - Motion Predictor won't be collected
const singleShotMods = WeaponModifierCollector.collectWeaponModifiers(weapon, actor, {
  isSingleShot: true,
  isAutoFire: false
});

// Full-auto attack - Motion Predictor WILL be collected
const fullAutoMods = WeaponModifierCollector.collectWeaponModifiers(weapon, actor, {
  isSingleShot: false,
  isAutoFire: true
});
```

### Collected Sources

`WeaponModifierCollector` collects modifiers from three sources:

1. **Weapon's own modifiers** (`weapon.system.modifiers`)
2. **Attached upgrades** (`weapon.system.attachedUpgrades` → `upgrade.system.modifiers`)
3. **Loaded ammunition** (the active fire-selector feed or `weapon.system.loadedAmmo` → `ammo.system.modifiers`)

Collected modifier entries carry a `source` identifying the contributing item. The result also carries flags and single-effect values.

`WeaponUpgradeHelper` provides upgrade lookup. Use `WeaponModifierCollector.collectWeaponModifiers()` when calculating combat values that can also depend on the weapon or active ammunition.

---

## Cybernetics System

**Location**: `src/module/helpers/cybernetic-helper.mjs`, `src/module/data/item/cybernetic.mjs`

Cybernetics can provide characteristic replacements (e.g., servo-arm replaces natural Strength). This is different from characteristic modifiers — the cybernetic provides a fixed value that completely replaces the natural characteristic.

### Cybernetic Item Fields

- `replacesCharacteristic` — "str", "ag", etc. (which characteristic is replaced)
- `replacementValue` — Fixed characteristic value (e.g., 75 for standard servo-arm)
- `unnaturalMultiplier` — Unnatural characteristic multiplier (e.g., 2 for Unnatural Strength x2)
- `replacementLabel` — Display name for UI (e.g., "Servo-Arm")
- `canBeModified` — Stored on the item. The replacement lookup uses the configured value and multiplier.
- `bodyToughnessBonus` — An equipped Bionic Heart adds +1 Toughness Bonus on Body hits. Wound-based damage applies the highest equipped value after Unnatural Toughness and Felling. Penetration only reduces Armour Points.

The modifier collector skips the obsolete bundled servo-arm, servo-harness, auger array, bionic locomotion, and heart modifiers on older item copies. The compendium update review can remove the old entries and refresh the descriptions while preserving custom modifiers. Older equipped Bionic Hearts can supply the Body bonus through their source ID or legacy Armour Points entry.

### Weapon-Cybernetic Linking

`weapon.system.cyberneticSource` identifies the cybernetic that supplies the weapon's Strength Bonus. It accepts an actor's embedded item ID, a cybernetics compendium UUID, or a legacy bare compendium ID such as `cyb000000001`. Compendium references match the provenance recorded on an actor's copy. If several equipped copies share the same source, set the weapon's reference to the intended embedded item ID.

The linked source must be equipped and supply a fixed Strength. Attack and damage rolls warn and stop when the source is unavailable or ambiguous. Unlinked melee weapons use the actor's Strength Bonus.

The Weapons compendium has separate standalone and harness arm entries in both craftsmanship grades. For harness attacks, use the matching **Astartes Servo-Harness Arm** entry and equip its harness. Each arm has a base profile of `2d10` Impact, Pen 10. The ordinary cybernetic adds 14 and the Exceptional cybernetic adds 16.

### Characteristic Test Flow

1. Player clicks characteristic to roll a test (e.g., Strength test)
2. System checks for equipped cybernetics with `replacesCharacteristic: "str"`
3. If found, dialog shows source selector:
   - "Natural Strength (40) - Bonus: 4"
   - "Servo-Arm (75, Unnatural x2) - Bonus: 14"
4. Natural Strength is selected by default. Select the arm when it performs the test. Macros that skip the dialog can pass `cyberneticId`, or use `useCybernetic: true` when exactly one equipped cybernetic replaces the characteristic.

### Example: Astartes Servo-Arm

```json
{
  "type": "cybernetic",
  "system": {
    "equipped": true,
    "replacesCharacteristic": "str",
    "replacementValue": 75,
    "unnaturalMultiplier": 2,
    "replacementLabel": "Servo-Arm",
    "canBeModified": false
  }
}
```

Exceptional craftsmanship is handled by creating a separate compendium entry with different values (e.g., Str 85 instead of 75).

---

_The modifier protocols are sanctified._ ⚙️

## Armour history modifiers

Author fixed bonuses in the history item's `system.modifiers`. For a suit-dependent entry, set `armorCondition` on the modifier and use a condition supported by `appliesToSuit` in `armor-profile.mjs`. The item collector skips these entries because the equipped profile evaluates them. Keep `historyModifierVersion: 1` on converted items so deleting an entry is respected. The compatibility snapshot in `armor-history-modifiers.mjs` supplies missing effects for earlier embedded copies only.

| Histories | Where effects apply |
| --- | --- |
| A Hero’s Shame, Battered by War | Fixed characteristic and skill entries. |
| Gauntlets of Xirion, Pauldrons of Fury, The Iron Greaves | Item entries for WS, loyalist Fellowship, post-multiplier Strength and Agility. The suit handles arm AP, facing and Pinning. |
| The Emperor’s Finest | Command entry plus separate Fear and Pinning tests. |
| Helm of Mordicus, Mk5 Elements, Mk6 Elements | Helmet, component and interaction choices gate entries. The suit resolves AP and senses. |
| A Hero’s Spirit, Unknown Provenance, Pristine Condition | Solo activation, mission result and damage state gate entries. Pinning and pristine AP use the suit context and worn AP. |
| A Fury Like Lightning, Cower Not Before the Enemy, Death Is Joy, None Shall Escape the Emperor’s Wrath, Thine Arm Be the Scourge of the Impure, Thy Strength Be Legend | Existing item entries. Preserve the reserved disabled melee Dodge and helmet BS entries used by the situational rules. |
| Destroyed and Rebuilt, Cannibalised, Mk7 Elements, Mk8 Elements | Per-location AP changes, donor components and gorget selection. A global armour modifier would affect unrelated locations. |
| Blood of a Battle-Brother, Lead from the Front, Undefeated | Team Cohesion. Undefeated also tracks a declining Fear and Pinning bonus. |
| Blood of Those Who Came Before, Warp Taint | Pinning or Fear only. Record permanent Corruption separately for each wearer. |
| Trophies of Battle, To Forget Is to Forgive. Forget Nothing | Match the recorded target group at attack time. |
| Bring Death from Afar | Moving burst fire and weapon class rules. |
| Last Survivor, Terror Be Thy Friend, Blood of the Enemy | Track temporary Fate and resolve opponent Fear using the suit reminders. |
