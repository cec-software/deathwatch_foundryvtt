# Insanity & Corruption System

The Character DataModel stores points and history for both tracks. The character sheet provides point entry and history, and the helpers post changes and test results to chat.

## Insanity

Adding Insanity Points can trigger a Willpower test when the total crosses a new 10-point threshold. The current track determines the modifier to this test. Failed tests can award a Battle Trauma from the Battle Trauma Table.

| Insanity Points | Track | Trauma test modifier |
|---|---|---|
| 0–30 | 0 | +0 |
| 31–60 | 1 | −10 |
| 61–90 | 2 | −20 |
| 91–99 | 3 | −30 |
| 100 or more | Removal threshold | — |

The chapter item's curse data determines the active Primarch's Curse level from the character's Insanity Points. The character sheet lets players spend 100 XP per point removed, subject to the current track floor of 0, 31, 61, or 91 IP. Reaching 100 IP invokes the character removal workflow.

## Corruption

Corruption Points track taint. At 100 CP or more, the system invokes the Purity Threshold removal workflow. The sheet provides point and history tracking for Corruption. Primarch's Curse progression follows the Insanity track.

## Source

- [Character data and derived state](../../src/module/data/actor/character.mjs)
- [Insanity tests, trauma, and XP reduction](../../src/module/helpers/insanity/insanity-helper.mjs) and [Insanity thresholds](../../src/module/helpers/constants/insanity-constants.mjs)
- [Corruption and character removal](../../src/module/helpers/corruption/corruption-helper.mjs) and [Corruption threshold](../../src/module/helpers/constants/corruption-constants.mjs)
- [Chapter curse configuration](../../src/module/data/item/chapter.mjs)
