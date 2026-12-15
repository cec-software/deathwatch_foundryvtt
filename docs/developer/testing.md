# Testing Approach

The system uses Jest with ES modules. `npm test` invokes Node with `--experimental-vm-modules`. [jest.config.mjs](../../jest.config.mjs) discovers `tests/**/*.test.mjs` and loads [tests/setup.mjs](../../tests/setup.mjs) before each test file. The setup provides Foundry globals, document stubs, and mock factories such as `createMockActor()`.

## Commands

```bash
npm test
npm test -- tests/combat/combat.test.mjs
npm test -- --testPathPatterns=weapon-qualities
npm test -- --testNamePattern="damage"
npm run test:watch
npm run test:coverage
```

Coverage uses the text, text-summary, and JSON reporters. Find the JSON report at `coverage/coverage-final.json`. The configured source inventory covers `src/module/**/*.mjs` and excludes the Foundry adapter.

## Where to Add Tests

- Combat flow and attack modifiers live under [tests/combat](../../tests/combat). Individual weapon quality tests live under [tests/weapon-qualities](../../tests/weapon-qualities).
- Actor-level modifier tests are under [tests/modifiers](../../tests/modifiers), and advancement cost tests are in [xp-calculator.test.mjs](../../tests/helpers/xp-calculator.test.mjs).
- Document, DataModel, and sheet tests are under [tests/documents](../../tests/documents), [tests/data](../../tests/data), and [tests/sheets](../../tests/sheets).
- Compendium source and review tests are under [tests/migrations](../../tests/migrations).

Prefer test-driven development for features and bug fixes. Add a test that reproduces the behavior, verify it fails for the expected reason, make the change, and run the relevant tests followed by the full suite. For Foundry UI and multiplayer behavior, also verify the workflow in a running world.

## Coverage Goals

Project targets are 90% for calculations and helper utilities, 70% for document classes, and 60% overall.

## Example

```javascript
import { CombatDialogHelper } from '../../src/module/helpers/combat/combat-dialog.mjs';

it('subtracts effective armor and Toughness Bonus', () => {
  const result = CombatDialogHelper.calculateDamageResult({
    damage: 15,
    armorValue: 5,
    penetration: 2,
    toughnessBonus: 4
  });

  expect(result.woundsTaken).toBe(8);
});
```

For operations that call Foundry, model the dependency with the shared setup or use scoped spies. See [FoundryAdapter testing](foundry-adapter.md#testing).
