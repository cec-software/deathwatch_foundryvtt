# Features

## Character Management
- Full character sheet with all nine Deathwatch characteristics (WS, BS, STR, TG, AG, INT, PER, WIL, FS)
- Comprehensive skill system with 100+ basic and advanced skills
- Characteristic advances (Simple → Intermediate → Trained → Expert, +5 each)
- Wounds and fatigue tracking with token bar integration
- Biography, chapter assignment, specialty selection, and rank progression
- XP tracking with automatic rank calculation and spent XP computation
- Modifier system supporting temporary and permanent adjustments from multiple sources
- Movement calculation with modifier and restriction support
- **Cybernetics**: Characteristic replacement system (e.g., servo-arms replace natural Strength with cybernetic Strength)
  - Weapon-cybernetic linking for automatic strength bonus calculation
  - Characteristic source selection dialog for tests (natural vs. cybernetic)
  - Exceptional craftsmanship variants with enhanced capabilities
- **Insanity & Corruption**: Mental state tracking with XP-based recovery
  - Insanity Points (IP) accumulation with threshold-based mechanical penalties
  - Corruption Points (CP) tracking with primarch's curse activation at 100 CP
  - Primarch's Curse: Chapter-specific permanent mutations (Blood Angels: Red Thirst & Black Rage, etc.)
  - Battle Traumas: Triggered at high insanity thresholds with ongoing mechanical effects
  - XP purchase for insanity reduction (100 XP per point) with 1d5 recovery rolls
  - Integrated mental state panel on character sheet

## Combat System
- **Ranged Combat**: BS-based attacks with aim, rate of fire (Single/Semi-Auto/Full-Auto), range modifiers, jamming, and ammunition tracking
- **Melee Combat**: WS-based attacks with All Out Attack, Charge, Called Shot, and Degrees of Success
- **Hit Locations**: Automatic determination with multi-hit location patterns and Called Shot location selection
- **Damage Application**: Armor, penetration, Toughness Bonus, critical damage, and Righteous Fury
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

## Psychic Powers
- Psy Rating system with modifier support (visible for Librarian specialty)
- 68 psychic powers across Codex, Divination, Telepathy, Chapter, and Tyranid disciplines
- **Focus Power Tests**: WP-based with power levels (Fettered/Unfettered/Push) and effective Psy Rating
- **Psychic Phenomena & Perils**: Auto-draws from roll tables with cascade mechanics
- **Opposed Willpower Tests**: For powers like Compel, Dominate, Mind Probe, and Tyranid psychic powers
- **Tyranid Psyker Backlash**: Hive Mind backlash (1d10 Energy) instead of Phenomena/Perils tables
- **Psychic Damage Powers**: PR substitution in damage formulas, auto-roll, horde hits
- Force weapon integration: passive damage/penetration bonus + active channeling via opposed Willpower

## Cohesion & Kill-Team
- **Cohesion Pool**: Shared Kill-team resource based on squad leader's Fellowship Bonus + rank + Command skill + GM modifier
- **Cohesion Panel**: Floating UI window with +1/−1, Recalculate, Edit, Set Leader, and Cohesion Challenge buttons
- **Cohesion Challenge**: 1d10 ≤ current Cohesion to pass (for entering/maintaining Squad Mode)
- **Solo/Squad Mode**: Per-character mode tracking with colored indicators in Cohesion Panel
- **Solo Mode Abilities**: Personal combat enhancements (Codex and Chapter-specific), rank-gated
- **Squad Mode Abilities**: Coordinated Kill-team actions (Attack Patterns, Defensive Stances) that cost Cohesion
- **Sustained Tracking**: Active sustained abilities displayed in Cohesion Panel with deactivation controls
- **Auto-Drop**: All characters forced to Solo Mode when Cohesion reaches 0
- **Multiplayer Support**: Socket-based Squad Mode activation for non-GM players

## Enemy & Horde System
- Enemy actor type with full characteristics, skills, psy rating, and movement
- Horde actor type with magnitude-based health and single armor value
- Horde-specific combat: blast hits, flame hits, melee DoS-based hits, explosive bonuses
- Batch damage application with collapsible hit-by-hit summary messages
- Natural Armour system with ignores-natural-armour ammunition support
- Enemy classification (human/xenos/chaos) for Deathwatch Training integration
- **70 pre-built enemies** across three factions:
  - **Tyranids**: Termagants, Hormagaunts, Warriors, Carnifex, Hive Tyrant, and more
  - **Orks**: Boyz, Sluggas, Nobz, Warboss, Meganobz, and horde variants
  - **Chaos**: 27 enemies including Daemon Princes, Bloodletters, Plaguebearers, Chaos Space Marines, Heretics, Cultists, Horrors, and more

## Macros
The system includes three types of macros for streamlined gameplay:

- **Drag-and-Drop Item Macros**: Drag weapons, psychic powers, or other items from character sheets to the hotbar
  - Weapons → Attack/Damage choice dialog with full combat options
  - Psychic powers → Focus Power Test dialog
  - Other items → Post description to chat
  - **Weapon Presets**: Edit macro commands to pre-load rate of fire, aim, called shot, etc.
  
- **Compendium Macros**: Pre-built macros in the **Macros** compendium pack (drag to hotbar)
  - Quick Dodge, Quick Parry, Dodge or Parry, Defensive Stance
  - Combat Reactions (advanced with auto-modifiers)
  - Flame Attack, On Fire Round (GM macros)
  
- **Custom Scripting API**: Write your own macros using the Deathwatch API
  - `game.deathwatch.rollSkill(actorId, skillName, options)`
  - `game.deathwatch.rollCharacteristic(actorId, charKey, options)`
  - Full difficulty presets, modifier support, and dialog control

📖 **Complete guide**: [Macro System Guide](macro-guide.md)

## Compendium Packs
19 pre-built compendium packs with book references and page numbers:

| Pack | Entries | Description |
|------|---------|-------------|
| Weapons | 93 | Imperial, Tau, Ork, and Tyranid weapons |
| Armor | 16 | Power Armor variants with histories |
| Ammunition | 21 | Bolt, energy, exotic, and special rounds |
| Gear | 56 | Equipment, tools, consumables, drugs |
| Talents | 281 | Combat, social, and specialist talents |
| Traits | 65 | Creature and character traits |
| Chapters | 9 | Space Marine chapters with XP cost overrides and primarch's curse |
| Specialties | 53 | 6 specialties + 47 Solo/Squad Mode special abilities |
| Implants | 19 | Standard Space Marine biological implants |
| Cybernetics | 17 | Servo-arms, servo-harness, auger array, bionic organs, MIU |
| Weapon Qualities | 38 | Accurate, Tearing, Melta, Force, etc. |
| Weapon Upgrades | 14 | Sights, stabilisers, attachments |
| Psychic Powers | 68 | Codex, Divination, Telepathy, Chapter, Tyranid |
| Demeanours | 19 | Personality traits |
| Battle Traumas | 5 | Insanity-triggered mental afflictions with mechanical effects |
| Critical Effects | 160 | By damage type (Energy, Explosive, Impact, Rending) |
| Enemies | 70 | Tyranids, Orks, and Chaos enemies with horde variants |
| Macros | 7 | Pre-built macros (combat reactions, flame attacks, fire effects) |
| Roll Tables | 5 | Scatter, Haywire, Psychic Phenomena, Perils of the Warp, Battle Trauma |
