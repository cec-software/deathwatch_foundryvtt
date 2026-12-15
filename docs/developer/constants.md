# Constants and Magic Numbers

**Location**: `src/module/helpers/constants/` (organized by domain)

Use the shared domain constants for characteristic keys, rule values, and settings-related calculations. Cite the rulebook page when adding a rule-derived constant.

---

## Constant Files

- `combat-constants.mjs` — Combat modifiers, hit locations, ranges, enemy classifications
- `characteristic-constants.mjs` — Character stats, rolls, XP, wounds, initiative
- `psychic-constants.mjs` — Psychic power levels
- `modifier-constants.mjs` — Modifier and effect type system
- `squad-constants.mjs` — Squad mode, cohesion, hordes
- `insanity-constants.mjs` — Insanity Points thresholds, battle traumas
- `corruption-constants.mjs` — Corruption Points thresholds, primarch's curses
- `index.mjs` — Re-exports the shared domain constants listed above

---

## Key Constants

- `CHARACTERISTIC_CONSTANTS.BONUS_DIVISOR` — Base characteristic bonus = floor(value / 10) (Core p. 31)
- `ROLL_CONSTANTS.DEGREES_DIVISOR` — Degrees of Success/Failure = difference / 10 (Core p. 27)
- `HIT_LOCATION_RANGES` — Hit location determination ranges (Core p. 243)
- `INITIATIVE_CONSTANTS` — Initiative formula and decimal precision
- `WOUNDS_CONSTANTS` — Wounds calculation multipliers (SB + 2×TB, Core p. 214)
- `HORDE_CONSTANTS` — Horde outgoing damage dice (floor of remaining Magnitude / 10, capped at two dice)
- `RANGE_MODIFIERS` — Point Blank (+30), Short (+10), Normal (0), Long (-10), Extreme (-30)
- `COMBAT_PENALTIES` — Called Shot (-20), Running Target (-20)
- `COHESION` — Cohesion rank bonuses, Command training bonuses, and the raw damage threshold

---

## Usage Examples

```javascript
// Import from index.mjs (re-exports all)
import {
  CHARACTERISTIC_CONSTANTS,
  ROLL_CONSTANTS
} from "../helpers/constants/index.mjs";

// Or import from specific domain files
import {
  RANGE_MODIFIERS,
  HIT_LOCATIONS
} from "../helpers/constants/combat-constants.mjs";
import { CHARACTERISTICS } from "../helpers/constants/characteristic-constants.mjs";

// ✅ Good: Uses constant with documented source
const bonus = Math.floor(
  characteristic / CHARACTERISTIC_CONSTANTS.BONUS_DIVISOR
);
const dos = Math.floor((target - roll) / ROLL_CONSTANTS.DEGREES_DIVISOR);

```

---

## Adding New Constants

1. Identify the domain (combat, character, psychic, etc.)
2. Add constant to appropriate file in `src/module/helpers/constants/`
3. Include the source rulebook page for rule-derived values
4. Export from `index.mjs` if needed for cross-domain usage

Use the existing modifiers in [combat constants](../../src/module/helpers/constants/combat-constants.mjs) as a reference.
