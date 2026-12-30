# Combat System

## Combat Flow

`CombatRouter` dispatches weapon attacks to the ranged or melee helper, or to the dedicated flame or grenade workflow where applicable. Standard ranged attacks record the fire mode, effective Aim, degrees of success, range context, and weapon damage profile on the attack card. The profile captures the attached qualities and ammunition effects from the shot. Both the chat button and the weapon damage action read the same record. Older cards use the available attack data and can recover fire mode from their chat markup. Standalone damage uses the current weapon profile.

The Blind trait and Blinded status automatically fail Ballistic Skill tests and apply a single −30 penalty to Weapon Skill tests at resolution. A ranged attack still uses its actual die for weapon mishaps and consumes ammunition as usual. Players handle whether other tests require or benefit from sight using the existing roll controls and table adjudication.

The damage roll builds the formula and applies relevant qualities and modifiers. Chat damage controls call the combat helper and actor damage methods. Effective penetration reduces armor to a minimum of zero. Remaining armor and Toughness Bonus reduce damage, with special handling for qualities and cover. For individual actors, wounds beyond maximum can trigger critical effects.

True Grit halves each hit's new Critical Damage, including any attacker critical-damage bonus, and rounds up. Add the reduced amount to the actor's existing Critical Damage to determine the critical effect level.

`WeaponQualityHelper` resolves attached qualities. Their mechanical effects are applied in the attack and damage helpers. For example, Tearing adds a die and drops the lowest die. Accurate provides +10 when aiming. An aimed single shot from an Accurate Basic weapon adds one die per two degrees of success, up to 2d10, on the first hit. Melta doubles penetration at a distance strictly below half the weapon's range.

Weapon and psychic damage cards carry the Toxic quality into damage resolution. The Flame Attack macro reads the recorded flame damage profile, including Toxic and Devastating, and can also read legacy flame cards. When a hit deals Wounds to an individual target, the damage result prompts for a manual Toughness test and shows the extra damage for failure. Bare Toxic and an explicit `formula` use −5 per Wound suffered and deal extra Impact damage on failure, defaulting to `1d10`. A numeric `value` uses the Black Crusade rule, which imposes −10 per rank and deals `1d10` of the hit's damage type on failure. The extra damage bypasses armor and Toughness Bonus. Older items can still use `rating` for a rank or a dice expression in `value` for extra damage.

## Righteous Fury

Eligible actors can trigger one Fury chain per hit. Use the kept raw damage dice to detect qualifying results (normally a natural 10, a 9 or 10 with Hellfire, or a natural 5 on Foundry's d5). Confirm once against the recorded attack target number. Volatile and Deathwatch Training against xenos automatically confirm weapon Fury. Roll plain bonus d10s until the first result below 10 and add every bonus die to the hit before mitigation. See [RighteousFuryHelper](../../src/module/helpers/combat/righteous-fury-helper.mjs).

Standard weapon damage resolves the Gauss quality once per card. Gauss lets ordinary enemies, NPCs and Hordes attempt Fury on a kept natural 9 or 10 on a d10. An enemy or NPC already eligible for Fury automatically confirms with Gauss. Characters use their usual confirmation rules. For the initial trigger, combine Gauss's threshold with any lower threshold already supplied by a weapon or its ammunition. The world setting `deathwatch.gaussRighteousFuryForHordes` defaults to enabled. It controls Gauss for Horde attackers.

Weapon and psychic damage keep evaluated rolls on a single chat message with the hit breakdown. Individual hits store their damage inputs and application state in message flags. The active GM processes apply requests using the original token. GM requests carry only the message ID and hit index, and Foundry supplies the sender identity through the chat document creation hook. With no active GM, the card author must also own the target. The persisted claim protects against repeat application when a connection drops during an update. See [DamageCard](../../src/module/helpers/ui/damage-card.mjs) and [DamageCardActions](../../src/module/chat/damage-card-actions.mjs).

## Hordes

Hordes track Magnitude lost in `system.wounds.value`. A hit that deals damage after armor and Toughness normally removes one Magnitude. Each successful Blast impact scores hits equal to its rating, Explosive damage adds one hit per successful ranged attack after Blast, and melee gets one hit per two degrees of success with a minimum of one on success. Power Field adds one melee hit. Flame uses `ceil(range / 4) + 1d5`. The psychic Horde hit calculation uses effective Psy Rating. A Horde's outgoing damage bonus is one d10 per ten points of remaining Magnitude, capped at two dice. See [HordeCombatHelper](../../src/module/helpers/combat/horde-combat.mjs).

Devastating adds its rating to Magnitude damage on each hit, including hits whose ordinary damage is absorbed. The damage breakdown reports absorption independently of the Devastating bonus. Penetration-gated Magnitude modifiers still require the hit to deal ordinary damage. Flame cards carry the rated quality into the Flame Attack macro.

### Necron Reanimation and Regeneration

The active GM processes forward `combatTurnChange` events for the encounter supplied by Foundry. End-of-turn reanimation runs before incoming Regeneration and Horde breaking. Starting combat can run the incoming checks. It has no outgoing turn to resolve. The helper retains eligible defeated combatants and uses their encounter identity when saving recovery outcomes. See [NecronReanimation](../../src/module/helpers/combat/necron-reanimation.mjs).

Each combatant stores separate latest reanimation and Regeneration receipts under `flags.deathwatch.reanimation`. A receipt records the original state, roll, outcome, and intended damage taken before the actor changes. Incomplete receipts can resume after an interruption. Recovery preserves unrelated effects and compares the current wounds and recovery markers with the receipt before applying it. The automation setting can be disabled for manual rolls with equipment bonuses. See [GM recovery instructions](../features/enemies-and-hordes.md#necron-recovery).

## Psychic Powers

The Focus Power Test uses Willpower and selected bonuses (including up to five times effective Psy Rating), capped at 90.

| Power level | Effective Psy Rating | Side effects |
|---|---|---|
| Fettered | Half base, rounded up | No Phenomena |
| Unfettered | Base | Phenomena on doubles |
| Push | Base + 3 | Phenomena on every roll, plus Fatigue on doubles |

Phenomena can lead to Perils. Tyranid psykers take 1d10 Energy backlash that ignores armor and Toughness when Phenomena would occur. See [PsychicCombatHelper](../../src/module/helpers/combat/psychic-combat.mjs).

Opposed powers record the casting inputs and original target on the Focus Power card. Damage waits for the original opposition to resolve. A Fury check rerolls Focus Power at the recorded target number and, for opposed powers, also rerolls the defender using the recorded Willpower and GM adjustment. Fury confirmation skips Warp effects and uses the shared audience of the original tests.

### Force Weapons

The damage card offers a single channel attempt after a Force weapon deals wounds to an individual target. The wielder chooses Fettered, Unfettered, or Push for a Challenging (+0) Focus Power Test opposed by the target's Willpower. The psyker can add five times effective Psy Rating. Unnatural Willpower adds to effective Psy Rating and to successful opposed degrees, and Fatigue penalizes either participant's test. The standard Warp effects apply. Each net Degree of Success deals 1d10 damage that ignores Armour and Toughness Bonus. Critical effects use Energy at the original hit location. When a GM is online, the active GM resolves the request using the original damage card and token. See [ForceChannel](../../src/module/helpers/combat/force-channel.mjs).

## Fire System

### Flame Weapons & Psychic Powers (quality: `flame`)


1. Roll a flame weapon attack to post a flame damage card without a Ballistic Skill test. The flame power path posts the same card after a successful Focus Power Test. Weapon attacks consume one round where ammunition tracking applies.
2. Select the tokens in the affected area. The Macros pack's **Templates** folder provides Region placement macros to help mark the area.
3. Run **Flame Attack** from the Macros pack. It offers the most recent flame cards found among the last 20 chat messages and supports manual input. The selected card supplies damage, penetration, and damage type. The dialog has a separate range input for Horde hit calculations.
4. Click **Burn** to process the selected tokens. Individual targets get a GM-side Agility dodge dialog. A failed dodge resolves damage. Ordinary flame hits then make a separate Agility test to catch fire. Hordes receive a batch of `ceil(range / 4) + 1d5` damage rolls.

Strangleweb uses the same cone and dodge procedure. Its flame card retains the weapon formula and marks ignition as disabled. A failed dodge deals the hit's Impact damage and posts Deadly Snare instructions for the GM to resolve, including the initial Agility test, the escape options, and the damage to apply on each turn the target remains trapped. The Horde path applies Devastating (1) to each hit. Earlier cards without an ignition flag use the ordinary Catch Fire test.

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
