---
name: psychic-flame-powers
description: Avenger uses the shared flame card workflow and calculates penetration from effective Psy Rating
type: project
---

# Psychic Flame Powers

Avenger gained the `flame` quality in May 2026 so its successful Focus Power Test uses the same target application workflow as flame weapons. [Avenger's source entry](../../src/packs-source/psychic-powers/Codex/avenger.json) sets the quality.

`PsychicCombatHelper._rollPsychicDamage()` detects the flag in `attachedQualities` and posts the shared flame damage card via `CombatHelper.createFlamerDamageMessage()`. When token and animation library prerequisites are met, it plays the flame animation. The GM applies the power using the [Flame Attack workflow](flamer_workflow_implementation.md).

The original penetration bug came from parsing the substituted formula as an integer. For example, parsing `2*4` gave 2 instead of 8. Keep a regression case for evaluating Avenger's `2*PR` with the effective Psy Rating from the Focus Power Test. The [psychic flame tests](../../tests/combat/psychic-flamer-workflow.test.mjs) cover the shared card and penetration.
