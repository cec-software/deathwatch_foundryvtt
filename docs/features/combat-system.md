# Combat System

[All features](../features.md)

- **Ranged Combat**: BS-based attacks with aim, rate of fire (Single/Semi-Auto/Full-Auto), range modifiers, jamming, and ammunition tracking
- **Melee Combat**: WS-based attacks with All Out Attack, Charge, Called Shot, and Degrees of Success
- **Hit Locations**: Automatic determination with multi-hit location patterns and Called Shot location selection
- **Damage Application**: Armor, penetration, Toughness Bonus, critical damage, and Righteous Fury
- **[Cover](#cover)**: The GM can assign cover Armour Points by hit location in the ranged damage dialog.
- **Target Size Modifiers**: Automatic hit modifiers based on target Size trait (Miniscule to Massive)
- Foundry resolves **weapon qualities** such as Accurate, Tearing, and Melta during attacks. Some qualities, including [Tesla](#gauss-and-tesla), have GM procedures on the item.
- **[Weapon Upgrades](#weapon-upgrade-compatibility)**: Attachable modifications such as sights and suspensors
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

Ranged weapons with a dash in **Clip** show **Ammo — Untracked** in their Attributes. This includes Necron Gauss and Tesla weapons and Tyranid Living Ammunition weapons. Untracked weapons fire without a loaded ammo item and use their own weapon qualities to resolve attacks.

The active GM can choose **Create family** beside either field. The new family is selected on that item and becomes available in both fields across the world. To set up a custom weapon and its ammunition, create the family once and select it on the other item.

Open **Game Settings → Configure Settings → Deathwatch → Manage Ammo Families** to see the built-in and custom families and their assigned world items. The active GM can create or rename custom families there. Renaming preserves all assignments. To delete a custom family, reassign the items listed for it, then select **Refresh assignments** before deleting the family.

For existing compendium copies, use [Compendium Item Updates](../developer/migration-system.md) to apply the family assignments. The review preserves loaded items and remaining rounds. Previously installed, unclassified loads can still be used during the update. Once both items have a family, a mismatch blocks attacks and suppresses the ammunition's modifiers. Unload the item or correct its family to resolve a mismatch.

## Weapon Upgrade Compatibility

Drop a weapon upgrade onto the weapon in the actor's inventory. For shipped upgrades, Foundry checks the weapon's class, family, model, firing modes, and installed sights as required by the upgrade. A weapon can carry one sight, including a Motion Predictor. A rejected drop displays the reason and leaves the inventory and weapon untouched. Existing attachments stay visible and can be removed from the inventory row.

If a custom weapon or an older copy needs a model-specific upgrade, set **Upgrade compatibility model** in the weapon's **Attributes** tab. For a Dipole Mag-Lock on a melee weapon, use **Handedness** to specify whether the weapon can be wielded one-handed.

## Weapon Jams and Unjam

A ranged weapon normally jams on a natural **96–100** for a single shot or **94–100** for semi-auto and full-auto bursts. **Unreliable** weapons jam on **91–100** in any mode. When a **Reliable** weapon would jam, it jams only if a follow-up d10 rolls a 10. A jammed attack scores zero hits and immediately spends one round or charge if the weapon tracks ammo.

Choose **Unjam** on the jammed weapon and make a **Ballistic Skill Test**. The attempt costs a **Full Action**, which the table tracks. Success clears the jam and reseats the feed as part of that action. Failure leaves the weapon jammed. In tracked combat, you can retry starting next round. Chat shows the action, result, degrees, and ammo loss or recovery.

The ammo outcomes apply when the jam recorded a round or charge spent.

| Unjam result | Ammunition |
| --- | --- |
| 2+ degrees of success | Recover the one round or charge spent when the weapon jammed, up to the supply's capacity. |
| 0–1 degrees of success | Lose the selected shot or burst in total, counting the round or charge already spent when the weapon jammed. |
| 0 degrees of failure | No additional loss. |
| 1–2 degrees of failure | Lose one additional round or charge per degree, capped at the shot or burst size. |
| 3+ degrees of failure | Lose the full selected burst in addition to the round or charge spent at the jam. For a single shot, lose one additional round or charge. |

Unjam applies ammo changes to the original feed, including a backpack supply or the magazine that jammed before you switched the Fire Selector. Losses are limited to the ammo available. For example, a five-round burst jam leaves a full 250-round backpack at 249. Clearing it with one degree of success leaves 245. If the first Unjam attempt instead fails with three degrees of failure, the pack drops to 244 and the weapon stays jammed.

## Overheats

A natural attack roll of **91 or higher** overheats the weapon and scores zero hits. An effect that would jam an Overheats weapon causes it to overheat instead. Otherwise applicable ammo expenditure still uses the selected firing mode.

In the overheat dialog, select the firing hand or **Two-handed**. Foundry rolls the weapon's damage as Energy with Penetration 0 against that arm, choosing an arm at random for two-handed fire. Choose **Drop weapon** to avoid that damage as a Free Action if the weapon can be dropped. Foundry unequips it. Equip the weapon again when the wielder recovers it. Closing the dialog posts the rule in chat for manual resolution.

In tracked combat, the weapon can fire again in the second round after it overheats. For example, a weapon that overheats in round 3 can fire again in round 5. Outside tracked combat, the table tracks cooling.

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

## Gauss and Tesla

**Gauss** triggers Fury on a kept natural 9 or 10 on the weapon's initial d10 damage roll. It lets ordinary enemies, NPCs and Hordes attempt confirmation. Enemies and NPCs that already qualify for Fury automatically confirm. Characters use their usual confirmation rules, and bonus dice still chain on a natural 10. The GM can disable this rule for Horde attackers in **Game Settings → Configure Settings → Deathwatch → Gauss Righteous Fury for Hordes**.

**Tesla** uses the ordinary ranged attack workflow for the initial hit. The GM resolves any arcs after applying that hit's damage.

1. Check the kept, unadjusted damage dice and the target's condition. A natural 9 or 10 or a hit that incapacitates the target permits one arc.
2. Randomly choose a different eligible target within **5 m** of the latest target. Allies can be eligible. End the chain if there is no eligible target in range.
3. Roll separate damage for a **Body** hit on the new target. Apply normal defences and weapon qualities, including **Shocking** on the Tesla Carbine. The arc uses neither a new attack roll nor an extra shot.
4. Check the new hit for another qualifying roll or incapacitation. Measure any further arc from the target just hit. End the chain when the hit fails to qualify or no target is eligible.
