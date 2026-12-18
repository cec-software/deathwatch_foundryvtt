---
name: feedback_code_quality
description: Code quality standards and common mistakes to avoid
type: feedback
---

# Code Quality Practices

## Logging

Use the project `Logger` for runtime logging. Direct methods respect the configured log level. Use category loggers for detailed subsystem output so users can enable individual categories. Check `Logger.CATEGORY_REGISTRY` for category names.

## Imports

Verify that every referenced class or function is imported. A missing `ChatMessageBuilder` import previously broke actor sheet item card actions. Run the relevant tests when changing imports and verify that the tests exercise the affected action.

## Verification

Use the focused command during development and run `npm test` after code changes. Investigate failed assertions before changing expectations. See [coding standards](../developer/coding-standards.md) and [testing standards](testing_standards.md).
