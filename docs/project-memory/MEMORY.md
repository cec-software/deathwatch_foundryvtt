# Project Memory Index

These version-controlled notes capture shared project context, development practices, and implementation history for the Deathwatch Foundry VTT system.

Start with the repository [AGENTS.md](../../AGENTS.md), then read the notes relevant to your task. Use the [developer reference index](../developer/README.md) for detailed subsystem documentation.

When adding or moving a note, update this index. Keep notes focused and actionable. Use `name`, `description`, and `type` frontmatter when applicable. Keep personal preferences in your coding assistant's user configuration. The UI preferences below describe conventions for this project.

---

## Foundation Memories

- [Project Overview](project_overview.md) — Deathwatch RPG system for Foundry VTT v13–v14
- [Architecture](architecture.md) — TypeDataModel pattern, helper organization
- [Development Workflow](development_workflow.md) — Build, test, deploy commands

## System Memories

- [Testing Standards](testing_standards.md) — Jest with ES modules and test-driven development
- [Compendium System](compendium_system.md) — Shared item authoring, actor-specific exceptions, trait stacking, and source IDs
- [Macro System](macro_system.md) — Three-tier macro architecture (compendium, API, drag-drop)

## UI Conventions

- [UI Preferences](user_ui_preferences.md) — Compact layouts, information density, small sizing increments

## Feedback

- [Code Quality Standards](feedback_code_quality.md) — Logger usage, missing imports, test-first development
- [Characteristic Damage Migration](feedback_characteristic_damage_migration.md) — Visible characteristic damage in the actor Effects tab
- [Socket Permissions Pattern](socket_permissions.md) — Player-to-GM action routing for document and settings updates

## Projects

- [Flamer Workflow Implementation](flamer_workflow_implementation.md) — Flame damage card, ammunition and animation timing, and macro target resolution
- [Psychic Flame Powers](psychic_flame_powers.md) — Avenger psychic power uses flamer workflow, penetration calculation bug fix
- [WebP Conversion](project_webp_conversion.md) — Icon conversion history and image utility behavior
- [TDD Example: XP Calculator](project_tdd_example.md) — Reference implementation of test-driven development workflow
- [Legacy Weapon Modifier Removal](project_legacy_weapon_modifier_removal.md) — Consolidated weapon, upgrade, and ammunition modifier collection
- [Horde Breaking Implementation](horde_breaking_implementation.md) — Breaking thresholds, turn timing, and combat tracker sync

## Reference

- [Build Scripts](reference_build_scripts.md) — Location and purpose of build pipeline scripts
- [Test Organization](reference_tests.md) — Test file structure and patterns
- [Animation System Architecture](animation_system.md) — Chat message data attributes, AnimationHook behavior, preventing dual-firing bugs
