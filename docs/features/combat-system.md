# Combat System

[All features](../features.md)

- **Ranged Combat**: BS-based attacks with aim, rate of fire (Single/Semi-Auto/Full-Auto), range modifiers, jamming, and ammunition tracking
- **Melee Combat**: WS-based attacks with All Out Attack, Charge, Called Shot, and Degrees of Success
- **Hit Locations**: Automatic determination with multi-hit location patterns and Called Shot location selection
- **Damage Application**: Armor, penetration, Toughness Bonus, critical damage, and Righteous Fury
- **[Cover](#cover)**: The GM can assign cover Armour Points by hit location in the ranged damage dialog.
- **Target Size Modifiers**: Automatic hit modifiers based on target Size trait (Miniscule to Massive)
- **24+ Weapon Qualities**: Accurate, Tearing, Melta, Primitive, Force, Power Field, Twin-Linked, Storm, and more — all automated
- **Weapon Upgrades**: Attachable modifications (Red-Dot Laser Sight, Telescopic Sight, etc.)
- **Ammunition Modifiers**: Special ammo types that modify weapon damage, rate of fire, blast radius, and more
- **Flame Weapons & Powers**: Automatic routing for flame-quality weapons and psychic powers (e.g., Avenger)
  - Attack/Focus Power button rolls damage once and displays in chat (no attack roll needed)
  - Optional targeting: plays animation toward first targeted token if available
  - Ammunition tracking: deducts 1 round per shot for weapons (non-horde actors only)
  - GM selects all tokens in cone (shift-click or drag-select) and runs Flame Attack macro once
  - Macro processes all selected tokens automatically—each makes Agility dodge test and Catch Fire test
  - Alternative: Select and process one token at a time (single-token workflow)
  - Psychic powers with flame quality (Avenger) use identical workflow after successful Focus Power Test
- **Fire System**: On Fire round processing with damage, fatigue, Willpower tests, Power Armour auto-pass, and extinguish tests
- **[Righteous Fury](#righteous-fury-and-damage-cards)**: Included in the damage total for each hit
- **Initiative**: 1d10 + Agility Bonus + Initiative Bonus

## Ammunition Compatibility

In the weapon sheet's **Attributes** tab, choose one **Ammo Family**. In the ammunition sheet's **Attributes** tab, select one or more **Fits** families. A new load requires a match. This applies to regular loads and Fire Selector magazines. The existing Grenades supply can still be used by thrown grenade weapons.

The active GM can choose **Create family** beside either field. The new family is selected on that item and becomes available in both fields across the world. To set up a custom weapon and its ammunition, create the family once and select it on the other item.

Open **Game Settings → Configure Settings → Deathwatch → Manage Ammo Families** to see the built-in and custom families and their assigned world items. The active GM can create or rename custom families there. Renaming preserves all assignments. To delete a custom family, reassign the items listed for it, then select **Refresh assignments** before deleting the family.

For existing compendium copies, use [Compendium Item Updates](../developer/migration-system.md) to apply the family assignments. The review preserves loaded items and remaining rounds. Previously installed, unclassified loads can still be used during the update. Once both items have a family, a mismatch blocks attacks and suppresses the ammunition's modifiers. Unload the item or correct its family to resolve a mismatch.

## Cover

The GM decides whether cover protects the target from the shooter's angle and how many Armour Points (AP) it provides to each protected location. Foundry walls and scenery serve as visual references for that ruling.

1. Target an individual and make a ranged attack. After a hit, click **Roll Damage** on the attack card.
2. Expand **Cover** in the damage dialog. Enter the GM's cover AP in each protected location's box. Leave exposed locations blank or set them to **0**. Leave the section collapsed when the target has no cover.
3. Roll damage. Expand **Roll details** on the damage card to see the cover AP for each hit. **Apply Damage** uses that value and lists cover separately from the target's armour in the damage breakdown.

For example, if a barricade grants 4 AP to both legs, enter **4** in **Left Leg** and **Right Leg**. A burst that hits the body and left leg applies the bonus to the leg hit only. Cover entries are specific to that damage roll, so a shot from another angle gets its own ruling.

The Cover section is available for ordinary single-target ranged weapon damage. Hordes, melee, flame, area attacks and psychic powers use their own damage workflows. Warp Weapons bypass cover. The GM tracks any deterioration of the obstacle and enters its current AP on later shots.

## Righteous Fury and Damage Cards

Characters and NPCs or enemies with **Touched by the Fates** can trigger Righteous Fury with a natural 10 on a damage die. A 5 on Foundry's d5 also qualifies. Hellfire Rounds trigger on a 9 or 10. The attacker repeats the original modified WS or BS test once, with automatic confirmation from Volatile or from Deathwatch Training against a xenos target. A failed confirmation keeps the original damage. A confirmed hit gains 1d10 damage, with another 1d10 for every bonus die that shows a natural 10. A bonus 9 ends the chain, including with Hellfire Rounds.

Resolve the original **Opposed Willpower Test** from the psychic attack card before rolling damage. If the psyker wins and triggers Fury, the original Focus Power Test is rolled again at the same power level with its saved modifiers. An opposed power also repeats the defender's Willpower Test with the saved adjustment. These confirmation rolls cause no Warp effects.

The damage card lists each hit's total before Armour and Toughness, including any Fury bonus. Open **Roll details** to see the dice, confirmation, penetration, damage type and cover. Use **Apply Damage** on each hit against an individual target. The result is saved as **Applied**. With no GM online, the card author can apply damage if they also own the target. **GM required** indicates a hit needs a GM. If a hit shows **Check damage**, the GM verifies the target's wounds and effects before marking the hit applied or allowing another attempt. Horde damage resolves automatically and its card reports the Magnitude lost.
