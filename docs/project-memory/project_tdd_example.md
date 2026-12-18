---
name: project_tdd_example
description: Reference example of TDD workflow from XP calculator lowest-cost implementation
type: project
---

# TDD Example: XP Calculator Lowest-Cost Logic

In April 2026, an Iron Hands Techmarine advance exposed a precedence bug. Chapter training cost 300 XP and the specialty rank table offered 400 XP. The old calculation charged 400 XP. A failing unit test captured the expected 12,300 XP total versus the erroneous 12,400 XP.

1. Write a regression that models the conflict between both eligible offers.
2. Run it by name to verify that it fails on the price difference.
3. Implement the cheapest eligible offer and verify the unit test.
4. Run the suite. Update affected integration expectations only where the requirements actually change the result.

```bash
npm test -- --testPathPatterns=xp-calculator --testNamePattern="chapter is cheaper"
```

Current skill cost selection is in `XPCalculator.resolveSkillAdvance()`. Each table offer has its own rank eligibility and negative costs are excluded. The April implementation is historical context. See the [calculator](../../src/module/helpers/character/xp-calculator.mjs) and [regression tests](../../tests/helpers/xp-calculator.test.mjs) for current behavior.
