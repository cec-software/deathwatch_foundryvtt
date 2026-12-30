# Enemy & Horde System

[All features](../features.md)

- Enemy actor type with full characteristics, skills, psy rating, and movement
- Horde actor type with magnitude-based health and single armor value
- Horde-specific combat: blast hits, flame hits, melee DoS-based hits, explosive bonuses
- Batch damage application with collapsible hit-by-hit summary messages
- Natural Armour system with ignores-natural-armour ammunition support
- Enemy classification (human/xenos/chaos) for Deathwatch Training integration
- **186 pre-built enemies and Hordes** in the Enemies compendium:
  - **Tyranids**: Termagants, Hormagaunts, Warriors, Carnifex, Hive Tyrant, and more
  - **Orks**: Boyz, Sluggas, Nobz, Warboss, Meganobz, and horde variants
  - **Chaos**: 39 individuals and five Hordes, including Traitor Legion specialists, named commanders, Greater Daemons and Samech machines
  - **Necron encounters**: 26 entries from *The Outer Reach*, including a generated C’tan Shard example

## Chaos roster and loadouts

The **Great Unclean One, Lord of Change, Bloodletter, Daemonette, Pink Horror, Blue Horror and Plaguebearer** use *Mark of the Xenos*. To review changes in an existing encounter, import a separate copy first and compare its Wounds, traits and equipped attacks. Existing world copies keep their previous statistics until you update or replace them. Earlier Black Crusade weapons remain available in Weapons.

- **Daemonic protection** depends on the attacker. Check the prepared Toughness Bonus and the total in the actor notes. Apply only the difference manually on ordinary hits. Force weapons, psychic powers, holy attacks and daemonic attackers bypass that difference. The **Daemon Prince** already prepares TB 8. Use TB 4 for a bypassing hit. Each Marine entering its aura tests Willpower with the aura penalty. Losing Cohesion on failure is separate from testing Fear.
- **Pink and Blue Horrors** can use Warpfire or claws. When an individual Pink Horror dies, place two unlinked Blue Horrors within 1 m if space allows. For a Pink Horror Horde, halve Magnitude damage and round up instead. Roll the Strength 20 field manually. It cannot overload.
- **Bloodletters** use the fixed Hellblade bonus. Give a Bloodletter Horde Disciplined and Blood Soaked Tide. The **Lord of Change** uses the staff or claws and beak. Track psychic powers and Fate effects on the sheet. Check Warp Weapon armour bypass manually.
- **Plaguebearers** use Deathwatch Toxic. Use the numeric Toxic rank on Black Crusade weapons such as the Giant Plaguesword. Resolve the Juggernaut’s Concussive (2) and the Mutant Devotee’s Primitive damage caps manually.

Five [Black Crusade conversions](../superpowers/plans/enemies/2026-12-27-chaos.md#2-black-crusade-profiles) use fixed bonuses on the actor. Check the sheet notes for movement and conditional protection. Apply the Daemonic bonus once against ordinary damage and omit it against attacks that bypass it.

- **Brazen Myrmidon** starts with the Hellblade. Track kills separately and reset after combat. To switch, unequip it and equip both Flame-blades. Subtract 2 from each Flame-blade roll to cancel Crushing Blow.
- **Cackling Abomination** affects everyone within 10 m. Track its outburst once per encounter.
- **Ax’senaea the Thrice-Possessed** can strike at 3 m with the whip. Use +10 only on its Lightning Attack and clear the adjustment before attacking with claws.
- **Tech-Assassin** imposes −20 on incoming ranged attacks. Import each **Velocireaper** separately. Record its sensor lock on that copy and apply Blind to that creature when its array takes damage.

The [native profile guide](../superpowers/plans/enemies/2026-12-27-chaos-native.md) lists 16 Deathwatch encounters. The pack also includes earlier Black Crusade conversions. Check the book and page on each sheet when selecting a profile.

Import a separate copy for each loadout. Unequip the current choice before equipping its replacement. The Obliterator begins with a power fist and lascannon. Spend a Half Action to form a replacement and keep two weapons formed at most. On the Possessed Marine choose one mutation. Only a new natural attack replaces the claws.

For Samech, use the Cogitator as an unarmed controller. Track wounds on each connected host. Mark the Servitor's shield and each of the Spire Slayer's two projectors separately. Only one field can intercept a hit.

The **Chaos Heretic Horde** ships as one GM adaptation with Magnitude 30, WS 28 and AP 5. To run the published encounter, duplicate it, set WS to 35 and Magnitude to 34, and retain BS 25, AP 5, Size (Massive), Blood Soaked Tide and movement 3/6/9/18. Each fighter has a monoedged blade, autopistol, three reloads and respirator. See *Deathwatch Core Rulebook*, PDF pp. 361 and 365.

## Necron roster and loadouts

Open **Compendium Packs → Enemies** and import the profiles for your encounter. The roster includes Warriors and a Warrior Horde, Immortals, Scarabs and a Scarab Swarm, Spyders, Wraiths, Deathmarks, Lychguard, Destroyers, Flayed Ones, nobles, five Cryptek Harbingers, and named adversaries. All 26 entries have portraits and token art. Duplicate **C’tan Shard (Generated Example)** and use its actor notes to build a different Shard encounter.

Check the actor description before switching its equipment. To give an Immortal its Tesla Carbine, unequip its Gauss Blaster and equip the carbine. A Lychguard can exchange its Warscythe for the paired Hyperphase Sword and Dispersion Shield. For an Overlord using the Gauntlet of Fire, equip both attack profiles and use the one that matches the attack.

## Necron recovery

Necron enemies and Hordes with rated Regeneration stay in the combat tracker when incapacitated or destroyed. Enable **Skip Defeated** to pass over them while they await recovery. At the end of each combat turn, Foundry rolls a **−20 Toughness Test** for every eligible downed Necron under the active GM. The Scarab and Scarab Swarm lack rated Regeneration and follow ordinary defeat handling.

| Reanimation result | Outcome |
| --- | --- |
| Success | An individual returns with Wounds remaining equal to its Regeneration rating. A Horde returns at that much Magnitude. The combatant keeps its initiative. |
| Failure by fewer than three degrees | The combatant stays in the tracker and tries again after the next turn. |
| Failure by three or more degrees | The combatant phases out. Foundry removes its tracker entry and leaves its token on the scene. |

At the start of its own turn, an injured active Necron rolls an unmodified **Toughness Test** for ordinary Regeneration. On success, an individual recovers Wounds equal to its rating. A Horde recovers its rating plus one for every full 10 points of its current Magnitude, up to its starting Magnitude. Foundry resolves this before checking Horde breaking.

**Automate Necron Reanimation** is enabled by default in **Game Settings → Configure Settings → Deathwatch** and controls both recovery rolls. Before advancing combat when an equipped item modifies recovery, turn off the setting and use the manual procedure in the **Necron** trait. Combatants awaiting recovery stay in the tracker. If no combatant can advance the turn, resolve recovery manually. Re-enable the setting after the encounter. See *The Outer Reach*, PDF pp. 119–120.

## Necron abilities the GM resolves

Open the relevant trait, weapon quality, or gear description during play. Foundry provides the normal attack and damage workflows. [Gauss Righteous Fury and Tesla arcs](combat-system.md#gauss-and-tesla) are described in the combat guide.

| Ability or item | GM procedure |
| --- | --- |
| **Ravenous** | After a qualifying melee hit against the Scarab Swarm, roll 1d100. On 01–25, the GM resolves the destruction of the weapon that landed the hit after the attack finishes. Ranged hits and Power Field weapons skip the check. |
| **Eternal Veteran** | Once per combat, the Immortal spends a Half Action and makes a +0 Logic Test. Success gives Warriors within 50 m +10 BS for one turn. Failure by three or more degrees gives them −10 BS for one turn. A smaller failure has no effect. |
| **Phylactery** | Spend a Ready Action and track 1d10+5 rounds. Increase Unnatural Toughness by one step and apply the automatic recovery outcome in the item description. Revert the increase at expiry. |
| **Resurrection Orb** | An eligible Necron within 50 m of the equipped Orb, including its bearer, can reroll a failed Toughness Test once. Use the reroll result. This applies to Regeneration and Reanimation tests. |
| **Phase Shifter** | Resolve the Protection Rating 45 field without overload. On a melee hit with three or more degrees of success, skip the target’s parry and armour and apply Toughness normally. |
| **Gauntlet of Fire** | Use the normal Flame workflow for the ranged profile. For a melee hit, follow that profile’s description for ignition, subsequent fire damage, and any WS adjustment. |
