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
- **Deathwatch Training**: Auto-confirms Righteous Fury against xenos targets
- **Initiative**: 1d10 + Agility Bonus + Initiative Bonus

## Cover

The GM decides whether cover protects the target from the shooter's angle and how many Armour Points (AP) it provides to each protected location. Foundry walls and scenery serve as visual references for that ruling.

1. Target an individual and make a ranged attack. After a hit, click **Roll Damage** on the attack card.
2. Expand **Cover** in the damage dialog. Enter the GM's cover AP in each protected location's box. Leave exposed locations blank or set them to **0**. Leave the section collapsed when the target has no cover.
3. Roll damage. Each protected hit shows its own bonus beside the location, such as **Left Leg · +4 AP from cover**. **Apply Damage** uses that value and lists cover separately from the target's armour in the damage breakdown.

For example, if a barricade grants 4 AP to both legs, enter **4** in **Left Leg** and **Right Leg**. A burst that hits the body and left leg applies the bonus to the leg hit only. Cover entries are specific to that damage roll, so a shot from another angle gets its own ruling.

The Cover section is available for ordinary single-target ranged weapon damage. Hordes, melee, flame, area attacks and psychic powers use their own damage workflows. Warp Weapons bypass cover. The GM tracks any deterioration of the obstacle and enters its current AP on later shots.
