# Enemy & Horde System

[All features](../features.md)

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

## Necron recovery

Necrons with a rated Regeneration trait stay in the combat tracker when incapacitated or destroyed. Enable **Skip Defeated** in the combat tracker to pass over them while they await recovery. At the end of each turn, the active GM makes a Toughness test at −20 for each eligible combatant. Success restores Wounds or Magnitude equal to its Regeneration rating, up to its maximum. A failure by fewer than three degrees leaves it waiting for the next turn. A failure by three or more removes it from the tracker as phased out.

An injured Necron that starts its own turn can also use ordinary Regeneration with an unmodified Toughness test. A successful Horde test restores its rating plus one point for each full 10 points of current Magnitude, up to starting Magnitude. Foundry resolves this before the Horde's breaking check. The Reanimation and Horde Regeneration rules are in *The Outer Reach* (Deathwatch, PDF pp. 119–120).

**Automate Necron Reanimation** is enabled by default in Deathwatch world settings. Disable it to apply equipment bonuses or resolve recovery manually. Combatants remain in the tracker for manual recovery. If the tracker cannot advance because all combatants are defeated, resolve the recovery roll manually using the Necron trait's instructions.
