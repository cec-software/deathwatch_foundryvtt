# Combat System

## Combat Flow

`CombatRouter` dispatches weapon attacks to the ranged or melee helper, or to the dedicated flame or grenade workflow where applicable. The attack helper rolls against the modified characteristic and supplies the result for damage resolution. Damage can also be rolled separately through `CombatHelper.weaponDamageRoll()`.

The damage roll builds the formula and applies relevant qualities and modifiers. Chat damage controls call the combat helper and actor damage methods. Effective penetration reduces armor to a minimum of zero. Remaining armor and Toughness Bonus reduce damage, with special handling for qualities and cover. For individual actors, wounds beyond maximum can trigger critical effects.

`WeaponQualityHelper` resolves attached qualities. Their mechanical effects are applied in the attack and damage helpers. For example, Tearing adds a die and drops the lowest die. Accurate provides +10 when aiming and can add up to 2d10 to the first hit of an aimed single shot, at one die per two degrees of success. Melta doubles penetration at a distance strictly below half the weapon's range.

## Righteous Fury

Eligible damage rolls can trigger Fury at the applicable die threshold (normally a natural 10, with a 5 on a d5 also qualifying). Confirmation rolls `1d100` against the attack target number and succeeds at or below it. Volatile and Deathwatch Training against xenos auto-confirm. Confirmed Fury adds 1d10 damage, and qualifying bonus rolls can continue the chain. See [RighteousFuryHelper](../../src/module/helpers/combat/righteous-fury-helper.mjs).

## Hordes

Hordes track Magnitude lost in `system.wounds.value`. A hit that deals damage after armor and Toughness normally removes one Magnitude. Blast adds its rating in hits, Explosive damage adds one hit on the applicable ranged paths, and melee gets one hit per two degrees of success with a minimum of one on success. Power Field adds one melee hit. Flame uses `ceil(range / 4) + 1d5`. The psychic Horde hit calculation uses effective Psy Rating. A Horde's outgoing damage bonus is one d10 per ten points of remaining Magnitude, capped at two dice. See [HordeCombatHelper](../../src/module/helpers/combat/horde-combat.mjs).

## Psychic Powers

The Focus Power Test uses Willpower and selected bonuses (including up to five times effective Psy Rating), capped at 90.

| Power level | Effective Psy Rating | Side effects |
|---|---|---|
| Fettered | Half base, rounded up | No Phenomena |
| Unfettered | Base | Phenomena on doubles |
| Push | Base + 3 | Phenomena on every roll, plus Fatigue on doubles |

Phenomena can lead to Perils. Tyranid psykers take 1d10 Energy backlash that ignores armor and Toughness when Phenomena would occur. See [PsychicCombatHelper](../../src/module/helpers/combat/psychic-combat.mjs).

### Force Weapons

The damage card offers a single channel attempt after a Force weapon deals wounds to an individual target. The wielder chooses Fettered, Unfettered, or Push for a Challenging (+0) Focus Power Test opposed by the target's Willpower. The psyker can add five times effective Psy Rating. Unnatural Willpower adds to effective Psy Rating and to successful opposed degrees, and Fatigue penalizes either participant's test. The standard Warp effects apply. Each net Degree of Success deals 1d10 damage that ignores Armour and Toughness Bonus. Critical effects use Energy at the original hit location. When a GM is online, the active GM resolves the request using the original damage card and token. See [ForceChannel](../../src/module/helpers/combat/force-channel.mjs).

## Fire System

### Flame Weapons & Psychic Powers (quality: `flame`)


1. Roll a flame weapon attack to post a flame damage card without a Ballistic Skill test. The flame power path posts the same card after a successful Focus Power Test. Weapon attacks consume one round where ammunition tracking applies.
2. Select the tokens in the affected area. The Macros pack's **Templates** folder provides Region placement macros to help mark the area.
3. Run **Flame Attack** from the Macros pack. It offers the most recent flame cards found among the last 20 chat messages and supports manual input. The selected card supplies damage, penetration, and damage type. The dialog has a separate range input for Horde hit calculations.
4. Click **Burn** to process the selected tokens. Individual targets get a GM-side Agility dodge dialog. A failed dodge resolves damage and a separate Agility test to catch fire. Hordes receive a batch of `ceil(range / 4) + 1d5` damage rolls.

The card exposes `data-flamer-damage`, `data-flamer-pen`, `data-flamer-type`, `data-flamer-range`, `data-actor-id`, `data-weapon-name`, and `data-timestamp`. See the [Flame Attack macro implementation](../../src/module/macros/flame-attack.mjs).

### On Fire Status

- Applied to token via `actor.setCondition('on-fire', true)`
- Each round on actor's turn: GM prompted to apply fire effects
- Fire effects (`applyOnFireEffects`): 1d10 Energy damage (ignores armor), +1 Fatigue, WP test to act normally
- Power Armor: Auto-passes WP test
- Extinguish test: AG − 20 (Hard), removes On Fire status on success

### Fire Macros

Available in the Macros compendium (Compendium Packs > Deathwatch: Macros):

- 🔥 Flame Attack — Dropdown selector shows recent flamer damage rolls, GM applies to selected token(s)
- 🔥 On Fire Round — GM selects token, applies On Fire effects for this round

**Flame Attack macro workflow:**
- Parses last 20 chat messages for `data-flamer-damage` attributes
- Dropdown shows attacker name and damage values (e.g., "Brother Marcus (10, Pen 4, Energy)")
- Defaults to most recent roll
- GM selects one or more tokens (blue borders) before running macro
- Macro processes all selected tokens in single invocation
- Manual entry still available if needed

---

## Hotbar Macros

### Drag & Drop from Character Sheet

- **Weapons** → Attack/Damage choice dialog (or pre-load options in macro command)
- **Psychic powers** → Opens Focus Power Test directly
- **Other items** → Generic item roll (posts description to chat)

**Macro presets**: Edit the macro command to pre-load attack options. See [Hotbar Macros](../hotbar-macros.md) for full list of options.

---

_Combat protocols sanctified by the Machine God._ ⚙️
