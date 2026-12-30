# Test World Setup Guide

This guide provides instructions for creating a repeatable test environment for the Deathwatch system.

**Purpose:** Consistent baseline for all manual tests, enabling reset and re-run of test scenarios.

---

## Prerequisites

- Foundry VTT v13 or v14
- Deathwatch system installed and activated
- New world created with Deathwatch system

---

## Setup Overview

1. Create 4 Marine characters (Tactical, Heavy, Assault, Librarian)
2. Create 4 enemy actors (Ork Boy, Tau Fire Warrior, Tyranid Warrior, Ork Mob)
3. Set up combat scene
4. Configure cohesion settings

**Total setup time:** ~45-60 minutes

---

## Step 1: Create Marine Characters

### Marine A - "Tactical" (Ranged Specialist)

**Actor Type:** Character

**Characteristics:**
- BS: 45 (Bonus: 4)
- AG: 40 (Bonus: 4)
- TG: 40 (Bonus: 4)
- WP: 35 (Bonus: 3)

**Equipment (drag from compendiums):**
- Astartes Bolter (Tearing quality)
  - Loaded ammo: Standard Bolt rounds
  - Extra ammo: 4 reload clips in inventory
- 3× Frag Grenades (Blast 4)
- Auspex
- Deathwatch Power Armor (standard)

**Skills:**
- Awareness: +10
- Ballistic Skill Training: +10

**Wounds:** 22
**Fate Points:** 3

---

### Marine B - "Heavy" (Support Weapons)

**Actor Type:** Character

**Characteristics:**
- BS: 43 (Bonus: 4)
- STR: 45 (Bonus: 4)
- TG: 45 (Bonus: 4)

**Equipment:**
- Astartes Heavy Bolter (Storm, Tearing qualities)
  - Loaded ammo: Standard Bolt rounds
  - Extra ammo: 3 reload belts
- Astartes Flamer (Flame quality)
  - Loaded ammo: Promethium
- Deathwatch Power Armor

**Skills:**
- Ballistic Skill Training: +10
- Heavy Weapons Training: +10

**Wounds:** 23

---

### Marine C - "Assault" (Melee Specialist)

**Actor Type:** Character

**Characteristics:**
- WS: 45 (Bonus: 4)
- STR: 45 (Bonus: 4)
- AG: 42 (Bonus: 4)

**Equipment:**
- Astartes Bolt Pistol
  - Loaded ammo: Standard Bolt rounds
  - Extra ammo: 2 reload clips
- Astartes Chainsword (Tearing quality)
- Jump Pack (for charge movement tests)
- Deathwatch Power Armor

**Skills:**
- Weapon Skill Training: +10
- Acrobatics: +10

**Talents:**
- Lightning Attack (make multiple melee attacks)

**Wounds:** 21

---

### Marine D - "Librarian" (Psychic)

**Actor Type:** Character

**Characteristics:**
- WP: 50 (Bonus: 5)
- INT: 42 (Bonus: 4)
- WS: 38 (Bonus: 3)

**Equipment:**
- Force Weapon (1d10+12 R, Balanced, Force quality)
- Psychic Hood (grants "No Perils" modifier)
- Deathwatch Power Armor

**Psychic Powers (drag from compendium):**
1. **Smite** (attack power, PR-based damage)
2. **Iron Arm** (utility power, STR buff)
3. **Compel** (opposed power, targets WP)

**Psy Rating:** 4

**Skills:**
- Psyniscience: +20
- Forbidden Lore (Warp): +10

**Wounds:** 20

---

## Step 2: Create Enemy Actors

### Enemy 1: Ork Boy

**Actor Type:** Enemy

**Characteristics:**
- WS: 35, BS: 25, STR: 40, TG: 40, AG: 25

**Equipment:**
- Choppa (1d10+4 R, Primitive quality)
- Slugga (1d10+3 I, Inaccurate quality)

**Armor:** Leather (2 AP all locations)

**Wounds:** 12

---

### Enemy 2: Tau Fire Warrior

**Actor Type:** Enemy

**Characteristics:**
- BS: 40, AG: 35, TG: 30

**Equipment:**
- Pulse Rifle (1d10+5 E, range 100m)

**Armor:** Battlesuit (4 AP all locations)

**Wounds:** 10

---

### Enemy 3: Tyranid Warrior

**Actor Type:** Enemy

**Characteristics:**
- WS: 45, BS: 40, STR: 50, TG: 50, AG: 40

**Equipment:**
- Bonesword (1d10+10 R)
- Devourer (1d10+5 R, Storm quality)

**Traits:**
- Tyranid (for Hive Mind backlash tests)

**Armor:** Carapace (6 AP all locations)

**Wounds:** 25

---

### Enemy 4: Ork Mob (Horde)

**Actor Type:** Horde

**Magnitude:** 30

**Characteristics:**
- WS: 30, BS: 20, STR: 40, TG: 30

**Equipment:**
- Choppas (1d10+4 R per hit)

**Armor:** Leather scraps (2 AP)

**Wounds per magnitude:** 2

---

## Step 3: Set Up Combat Scene

**Scene Name:** "Test Combat Arena"

**Grid:** 30×30 squares (3 meters per square = 90m × 90m area)

**Zones:**
1. **Ranged Zone (North):** 20-25m separation between starting positions
   - Place 4 markers: "Marine Start N1", "Marine Start N2", "Enemy Start N1", "Enemy Start N2"
   
2. **Melee Zone (South):** Adjacent positioning (3m separation)
   - Place 4 markers: "Marine Start S1", "Marine Start S2", "Enemy Start S1", "Enemy Start S2"

3. **Cover Markers (Optional):** Place 2-3 obstacles (walls, crates) labeled "Cover" for manual modifier testing

**Lighting:** Bright light (no vision penalties)

**Token Starting Positions:**
- Marine A: Marine Start N1
- Marine B: Marine Start N2
- Marine C: Marine Start S1
- Marine D: Marine Start S2
- Enemies: Placed as needed per scenario

---

## Step 4: Configure Cohesion Settings

**Open Game Settings > Deathwatch:**

1. **Squad Leader:** Select Marine A (Tactical)
2. **Cohesion Value:** 7
3. **Cohesion Max:** 10
4. **Cohesion Modifier:** 0 (GM adjustment)

**Configure Squad Mode Ability (on Marine A's character sheet):**
- Name: "Tactical Spacing"
- Cost: 2 cohesion
- Description: "Grant all squad members +10 to Dodge tests"
- Active: No (will activate during testing)

**Set All Marines to Squad Mode:**
- Open each Marine character sheet
- Navigate to Combat tab
- Set Mode: Squad Mode (green indicator)

---

## Reset Instructions

After completing a test run, reset the test world to its initial state:

### 1. Restore Actor Health
- Open each Marine character sheet
- Set Wounds to max (Marine A: 22, Marine B: 23, Marine C: 21, Marine D: 20)
- Set Fatigue to 0
- Open each Enemy actor sheet
- Set Wounds to max (Ork Boy: 12, Tau: 10, Tyranid: 25)
- Set Ork Mob magnitude to 30

### 2. Reset Cohesion
- Open Cohesion Panel (shield icon in Token Controls)
- Adjust cohesion value to 7
- Deactivate any active Squad Mode abilities

### 3. Clear Status Effects
- Select all tokens on scene
- Right-click → Clear All Conditions
- Verify no "On Fire", "Stunned", or other statuses remain

### 4. Reload Ammunition
- Open each Marine character sheet
- Navigate to Equipment tab
- For each weapon, set ammo count to full:
  - Bolter: Full magazine + 4 reloads
  - Heavy Bolter: Full magazine + 3 reloads
  - Flamer: Full tank
  - Bolt Pistol: Full magazine + 2 reloads

### 5. Reset Token Positions
- Delete all tokens from combat scene
- Drag actors from sidebar to starting positions:
  - Marine A → Marine Start N1
  - Marine B → Marine Start N2
  - Marine C → Marine Start S1
  - Marine D → Marine Start S2
- Do not place enemy tokens (scenarios will specify placement)

### 6. Clear Combat Tracker
- Open Combat Tracker
- Click "End Combat" if active
- Remove all combatants

---

## Verification Checklist

After setup (or after reset), verify:

- ☐ All 4 Marines exist in Actors sidebar
- ☐ All 4 Enemies exist in Actors sidebar
- ☐ Combat scene has 30×30 grid with zone markers
- ☐ Cohesion settings: 7/10, Squad Leader = Marine A
- ☐ All Marines in Squad Mode (green indicator)
- ☐ Marine tokens on scene at starting positions
- ☐ No enemy tokens on scene (placed per scenario)
- ☐ Combat tracker is empty

---

## Automated Test Setup

Use a local Deathwatch build from the same checkout as the test add-on. The scripted checks exercise the installed system's combat workflow.

1. From the repository, run `npm run test-tools:install` using the existing `LOCAL_DIR` in `env/local.env`. This installs the separate add-on under Foundry's `Data/modules/deathwatch-test-tools/`.
2. Restart Foundry after the first install. In your Deathwatch test world, sign in as GM and enable **Deathwatch Test Tools** under **Game Settings ? Manage Modules**.
3. Create or edit a hotbar macro named **Automated Test Setup** with type **Script**. Paste the [launcher command](../example-macros/automated-test-setup.js) and save it.
4. Run the launcher, select a scenario, and choose **Load**. Use one GM client when setting up fixtures or running checks.

After updating the test tools, rerun the install command and reload the world. The hotbar command works with every installed scenario. The add-on lives under `tools/foundry-test-tools/` and is excluded from the published Deathwatch system.

| Action | Result |
| --- | --- |
| **Load** | Creates the scenario on first use. On later runs, opens the existing scene with its current state. |
| **Reset** | After confirmation, replaces the generated scene and actors, restores starting ammunition, and starts with no conditions, templates, or encounters. |
| **Remove** | After confirmation, deletes the selected scenario?s scene, its contents and encounters, and its fixture actors. |
| **Run Checks** | Runs the selected scenario?s scripted assertions where available. |

Keep any documents you wish to retain outside the generated scene. Reset and Remove use document flags, so they preserve unrelated scenes and actors with similar names. They stop if another scene or encounter references the fixtures. Chat history and world settings remain available between runs. Deathwatch's normal actor creation may create its shared **Enemies** folder.

### Flamer vs. Orks

1. Load once, reload the browser, then Load again. Check that Foundry reopens the same scene and still shows one Marine and three Orks.
2. Select the Marine, target the nearer Ork, and place **Flamer Template** from the Macros compendium. Check that the two Orks to the east are inside the cone and the control is outside.
3. Attack from the Marine's sheet and check that the fuel goes from 6 to 5. Select the two intended targets and use **Flame Attack** from the Macros compendium. Resolve Dodge and Catch Fire as prompted. Check that the control's wounds and conditions stay the same.
4. Move one of the Orks, apply a condition, and start a test encounter. Run **Reset** and check the original positions, clear conditions, full fuel, and empty encounter state. Run **Remove** and confirm only the generated scenario is gone.
5. If a player role can execute script macros in the test world, confirm the macro rejects that role before offering any setup action.

### Felling

As the active GM, choose **Felling**, then **Load** and **Run Checks**. The scenario applies fixed 16-damage weapon hits against Toughness 50 with ordinary through ×4 Toughness Bonus. It checks the minimum bonus, an unrated control after rated hits, and a psychic power with Felling (2). Four 8-damage hits against the ×3 Horde should show TB 15, 10, 5, 15 and remove one Magnitude. Choose **Reset** before repeating.

### Strangleweb and Deadly Snare

Choose **Load**, then **Run Checks** as the active GM with the scene open. The check fires the Termagant's Strangleweb and the Marine's Astartes Flamer through the normal weapon attack route and feeds their saved chat cards into **Flame Attack**. It verifies the individual Deadly Snare prompt and skipped ignition, the Horde's Devastating (1) loss for each hit, and normal flamer ignition. The outside-cone control stays untouched. Choose **Reset** before repeating.

For the visual and GM checks, start from a fresh scenario.

1. Control the Termagant and target **Web Target** to its east. Run **Flamer Template** from the Macros compendium with a range of 30 m. The individual and Horde should be inside the 30° cone, with **Outside the Cone** clearly beyond it.
2. Attack from the Termagant's sheet, select the individual and Horde tokens, and apply the Strangleweb card with **Flame Attack**. Resolve the individual dodge at its default Agility 0 so it fails. Check the `1d10` Impact damage and Deadly Snare instructions. The Horde should lose Magnitude through Devastating (1). Check that the chat has no Catch Fire test for either hit.
3. Resolve the printed **Deadly Snare** instructions as GM. Use a failed initial Agility result and track the immobilised, Helpless target. On a trapped turn, use a failed Strength or Agility escape result and apply `1d10` Impact, Pen 0, with normal armour and Toughness. Use a successful escape result on a later turn and end the effect. Check that turn changes alone apply no repeat damage.
4. Fire the Marine's Flamer at **Flamer Target** and apply that card. The target's Agility 0 makes both tests fail, so it gains **On Fire**. To check a successful Catch Fire test, raise its Agility to 100 and use a dodge modifier of −100. Clear its existing condition before that check.

### Righteous Fury

Select **Righteous Fury**, choose **Load**, then choose **Run Checks** as the active GM. The scenario uses a player character as the attacker. If you already loaded an earlier version with an NPC attacker, choose **Reset** to replace it. A scripted five-hit burst uses the production weapon damage workflow. The check expects one private card with five damage actions, totals of 37, 15, 22, 28, and 14, and eleven saved rolls. It attempts to apply the first hit concurrently and again after completion, then checks that the target took exactly 37 wounds and the row reads **Applied**.

The card and wounds are left in the test world for inspection. Use **Reset** before rerunning. Use a second client for manual player-to-GM routing checks.

### Jamming and Unjam

Select **Jamming and Unjam**, then **Load**. The scene contains a linked Marine PC with Ballistic Skill 50 and a linked target. All three weapons start equipped and loaded with the Unreliable quality.

| Weapon | Starting feed | Attack modes |
| --- | --- | --- |
| Godwyn Bolter (Magazine) | 28 standard rounds | Single, semi-auto (3) |
| Godwyn Bolter (Fire Selector) | 28 standard rounds active, with 12 Kraken rounds in the second slot | Single, semi-auto (3) |
| Heavy Bolter (Backpack) | 250 rounds | Full auto (6) |

1. Choose **Run Checks** before firing to verify the loadout and ammo links. Attack and Unjam use normal dice rolls.
2. Select the Marine, target the dummy, and attack. Record the ammo count before each roll. Unreliable weapons jam on an unmodified 91+ in every firing mode. The jam removes one round and scores zero hits.
3. Start an encounter with the Marine to test retry timing. Use **Unjam** and inspect chat for the Full Action, Ballistic Skill test result, degree count, and ammo change. With a target of 50, a roll of 30 or less recovers the one lost round. A roll of 31–50 costs the selected shot or burst in total, including the round lost when the weapon jammed. A roll of 60–69 loses one more round, and 80+ loses the selected burst, up to the ammo remaining. A failed test blocks another attempt until the next round.
4. On a Fire Selector jam, switch to Kraken before unjamming. Check that any refund or additional loss applies to the original magazine. On a Heavy Bolter jam, check that a severe failed Unjam costs at most six more rounds from the backpack.
5. Use **Reset** to restore the starting loadout before repeating. **Load** reopens the current fixtures with their existing state.

### Necron Reanimation Protocols

Select **Necron Reanimation Protocols** and choose **Load**. The scene has two Necron Warriors, a Warrior Horde, a Canoptek Scarab Swarm, and two living characters to advance initiative. Use a system build that includes Necron recovery. Enable **Automate Necron Reanimation** in Deathwatch world settings and **Skip Defeated** in the Combat Tracker.

Choose **Run Checks** as the active GM. The check creates and advances an encounter in the generated scene. It uses fixed damage through the system's damage cards and applies the defeated condition to the Warriors after their fatal critical damage, as a GM would. The Horde damage path applies defeat directly when Magnitude reaches zero.

| Check | Expected outcome |
| --- | --- |
| Defeat | The Warriors and Warrior Horde keep their tracker entries. The Scarab Swarm leaves initiative and retains its scene token. |
| First turn advance | The tracker skips defeated combatants. The Warrior and Horde roll 25 against Toughness 25 and return at 5 Wounds or Magnitude at their original initiative. The other Warrior rolls 54 and stays defeated pending a retry. |
| Second turn advance | The retrying Warrior rolls 55 and phases out. Its tracker entry is removed and its token remains. |
| Restored Warrior's turn | The Warrior rolls 45 for Regeneration and reaches 10 Wounds remaining. |

The encounter and chat results remain available for inspection. Choose **Reset** before rerunning. For manual checks with normal rolls, reset and set up initiative before applying damage. To verify GM handoff, advance manually from a second GM client after the first GM disconnects.

### Toxic Toughness Prompts

Select **Toxic Toughness Prompts**, choose **Load**, then choose **Run Checks** as the active GM. The scene has a test attacker and an unarmoured Marine with Toughness Bonus 5. The scripted check applies five fixed hits through weapon and psychic damage cards. The Plague Sword and Nurgle’s Rot fixtures use simplified damage profiles so the expected results are repeatable.

| Attack | Initial Wounds | Manual Toughness test | Extra damage on failure |
| --- | ---: | --- | --- |
| Unrated Toxic | 3 | −15 | `1d10` Impact |
| Toxic (2d10) | 3 | −15 | `2d10` Impact |
| Plague Sword (test profile) | 2 | −20 | `1d10` Rending |
| Absorbed Toxic | 0 | None | None |
| Nurgle’s Rot (test profile) | 3 | −40 | `1d10` Energy |

The Marine finishes with 11 Wounds taken. The private damage results remain available for the GM to inspect. Choose **Reset** before rerunning.

To check the player view, reset and grant a test player Owner permission on **[Test] Toxic Target Marine**. In a second client, open the Marine’s sheet. As GM, target the Marine, use **Damage** on one of the test weapons with a public roll, then click **Apply Damage**. In the player client, verify that the result names the Marine and shows the modifier. Roll Toughness from the Marine’s sheet and resolve any extra damage manually.

### Devastating

Select **Devastating**, choose **Load**, then choose **Run Checks** as the active GM. The scene includes an attacker with two fixed-damage weapons, a 20-Magnitude Horde, and Marines in Squad Mode and Solo Mode. The targets have Toughness Bonus 5. Both weapons have Devastating (2) and a separate +1 Magnitude bonus that requires penetration.

| Target and hit | Expected outcome |
| --- | --- |
| Horde, 3 raw damage | The ordinary hit is absorbed. Devastating removes 2 Magnitude. |
| Horde, 8 raw damage | The hit removes 4 Magnitude. This includes 1 for penetrating, 1 from the penetration-gated bonus, and 2 from Devastating. The Horde has 14 Magnitude left. |
| Squad Mode Marine, 3 raw damage | The damage card shows **Devastating: 1 Cohesion damage (apply manually)**. Applying the hit deals zero Wounds. |
| Solo Mode Marine, 3 raw damage | Applying the hit deals zero Wounds. The card omits the Cohesion notice. |

The checks compare the Cohesion pool and round tracker before and after applying the Marine hits. Use **Reset** before rerunning. The GM can inspect the private cards left in chat.

### Add a scenario

Add a module named after its kebab-case ID under `tools/foundry-test-tools/scenarios/` and register it in `launcher.mjs`. Each scenario defines its title, scene name, fixture roles and positions, and how to create its actors. A scenario may supply `loadSources` for compendium inputs and `check` for scripted assertions. The runner owns scene placement, fixture flags, and cleanup.

---

_The test world stands ready, Tech-Priest. May the Omnissiah guide our validation rituals._ ⚙️
