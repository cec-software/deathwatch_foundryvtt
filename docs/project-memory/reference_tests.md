---
name: reference_tests
description: Test file organization and structure
type: reference
---

# Test Organization

[Jest configuration](../../jest.config.mjs) loads [tests/setup.mjs](../../tests/setup.mjs) and discovers `tests/**/*.test.mjs`. The setup provides Foundry globals and factories such as `createMockActor()` and `createMockWeapon()`. Use the existing tests to match the shape of Foundry collections and documents when mocking them.

- Combat rolls and damage are under [tests/combat](../../tests/combat), and individual quality tests are under [tests/weapon-qualities](../../tests/weapon-qualities).
- Actor modifiers are under [tests/modifiers](../../tests/modifiers). XP and rank cases are in [xp-calculator.test.mjs](../../tests/helpers/xp-calculator.test.mjs).
- Shared compendium identity and world review cases are under [tests/migrations](../../tests/migrations).
- Macro and hotbar behavior is covered under [tests/macros](../../tests/macros) and [tests/hotbar](../../tests/hotbar).

See the [testing guide](../developer/testing.md) for commands and coverage output, and [Testing Standards](testing_standards.md) for the project's TDD approach.
