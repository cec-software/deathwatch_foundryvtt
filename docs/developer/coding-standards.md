# Coding Standards

## CSS Patterns

### Font Size Variables

Defined in `src/styles/variables.css`:

- `--dw-font-size-xs`: 11px
- `--dw-font-size-sm`: 12px
- `--dw-font-size-md`: 13px
- `--dw-font-size-lg`: 14px
- `--dw-font-size-xl`: 16px
- `--dw-font-size-xxl`: 20px
- `--dw-font-size-display`: 24px

### Characteristic Boxes

Defined in `src/styles/components/characteristics.css`:

- Box dimensions: 135px width × 106px height
- Title font: `--dw-font-size-sm` (12px)
- Center value font: `--dw-font-size-xl` (16px)

---

## Error Handling

**Location**: `src/module/helpers/error-handler.mjs`, `validation.mjs`

**Pattern**: Wrap all event listeners with `ErrorHandler.wrap(handler, context)`. Validate all user inputs with `Validation.requireX()` methods before processing.

### Utilities

- `ErrorHandler.wrap(handler, context)` — Wraps async handlers, catches errors, shows notifications
- `ErrorHandler.safe(promise, fallback)` — Returns fallback if promise fails (for non-critical operations)
- `Validation.requireInt(value, fieldName)` — Parse and validate integer
- `Validation.requireActor(actorId, context)` — Validate actor exists
- `Validation.requireDocument(document, docType, context)` — Validate any document exists
- `Validation.parseBoolean(value)` — Parse boolean from string
- `Validation.parseJSON(jsonString, fieldName)` — Parse JSON with error handling

### When to Use Error Handling

- ✅ All sheet event listeners (click, change, drop handlers)
- ✅ All chat message button handlers
- ✅ All async operations that can fail (document updates, rolls, API calls)
- ✅ All user input parsing and validation
- ❌ Pure helper functions (errors caught at caller level)
- ❌ Synchronous getters/setters
- ❌ FoundryAdapter methods (they handle their own errors)

**Example pattern**: See `src/module/sheets/actor-sheet-v2.mjs` for comprehensive usage examples.

---

## HTML Sanitization (XSS Prevention)

**Location**: `src/module/helpers/sanitizer.mjs`

**Pattern**: Use `Sanitizer.escape(text)` or `Sanitizer.html` tagged template for all user-provided strings in HTML.

### Methods

- `Sanitizer.escape(text)` — Escapes HTML special characters
- `Sanitizer.html`\`template\` — Tagged template that auto-escapes all interpolated values

### When to Sanitize

- ✅ Actor names, item names, weapon names (any `name` field)
- ✅ Hit locations from user input
- ✅ Any string from `dataset` attributes
- ✅ Dialog titles and content with user data
- ❌ System-generated constants ("Impact", "Energy")
- ❌ Numeric values (damage, penetration)
- Escape user-provided text that you interpolate into HTML passed to Foundry.

**Example pattern**: See `src/module/helpers/ui/chat-message-builder.mjs` for usage examples.

See [sanitizer tests](../../tests/helpers/sanitizer.test.mjs) for escaping coverage.

---

## Logging System

**Location**: `src/module/helpers/logger.mjs`

**Pattern**: Use `Logger` for all logging instead of direct `console.*` calls. Supports both direct logging and category-based filtering for granular control.

### Logging Methods

#### Direct Logging (Filtered by Log Level)

- `Logger.debug(context, ...args)` — Debug messages (verbose, for developers)
- `Logger.info(context, ...args)` — Important events (system initialization, etc.)
- `Logger.warn(context, ...args)` — Warnings (recoverable errors, deprecated usage)
- `Logger.error(context, ...args)` — Errors (unrecoverable failures)
- `Logger.compatibility(message, { since, until })` — Deprecation warnings

#### Category-Based Logging (User-Configurable)

For granular control, use category loggers that can be toggled on/off in settings:

```javascript
Logger.category('COMBAT.RANGED').debug('Hit roll:', result);
Logger.category('CHARACTER.MODIFIERS').info('Applied modifier:', mod);
```

**Categories are hierarchical** (e.g., `COMBAT.RANGED`, `CHARACTER.WOUNDS`). See `CATEGORY_REGISTRY` in `logger.mjs` for all available categories.

**Performance**: Disabled categories return no-op loggers.

### Log Levels

Configurable in Foundry settings:

- `CONSOLE` — Always output to browser console (for debugging, bypasses Foundry logger)
- `DEBUG` — Shows all messages (verbose)
- `INFO` — Shows info, warn, and error (default)
- `WARN` — Shows warnings and errors only
- `ERROR` — Shows errors only

### Log Categories

Users can enable/disable specific categories in settings. Categories are grouped by subsystem:

- **Combat**: `COMBAT.RANGED`, `COMBAT.MELEE`, `COMBAT.DAMAGE`, `COMBAT.RIGHTEOUS_FURY`, `COMBAT.WEAPON_QUALITIES`, `COMBAT.JAMMING`
- **Character**: `CHARACTER.MODIFIERS`, `CHARACTER.XP`, `CHARACTER.WOUNDS`, `CHARACTER.SKILLS`, `CHARACTER.CHARACTERISTICS`, `CHARACTER.INSANITY`
- **Psychic**: `PSYCHIC.POWERS`, `PSYCHIC.PHENOMENA`, `PSYCHIC.PERILS`
- **Squad**: `SQUAD.COHESION`, `SQUAD.MODES`
- **Items**: `ITEMS.WEAPONS`, `ITEMS.ARMOR`, `ITEMS.CYBERNETICS`, `ITEMS.EQUIPMENT`
- **System**: `SYSTEM.INIT`, `SYSTEM.SETTINGS`, `SYSTEM.MIGRATION`, `SYSTEM.ERROR`

### When to Use Direct and Category Logging

**Use direct logging** (`Logger.debug(context, ...args)`):
- ✅ System initialization/shutdown events
- ✅ Critical errors that should bypass category filtering
- ✅ Deprecation warnings
- ✅ One-off debug messages during development

**Use category logging** (`Logger.category('X.Y').debug(...)`):
- ✅ Detailed subsystem logic (combat calculations, modifier application)
- ✅ Recurring events that could spam logs (weapon quality applications, damage rolls)
- ✅ Debug information that users might want to selectively enable
- ✅ Performance-sensitive hot paths (category check is fast, disabled category loggers are no-ops)

**Never use**:
- ❌ User-facing notifications (use `ui.notifications` instead)
- ❌ Chat messages (use `ChatMessage.create()`)
- ❌ Direct `console.*` calls (use Logger instead)

### Example Usage

```javascript
import { Logger } from "../helpers/logger.mjs";

// Direct logging (always respects log level)
Logger.info("SYSTEM.INIT", "System initialized");
Logger.error("SYSTEM.ERROR", "Failed to load skills", error);

// Category logging (user can disable entire categories)
const combatLogger = Logger.category('COMBAT.RANGED');
combatLogger.debug("Calculating hit roll", { target, modifiers });
combatLogger.info("Attack result:", { success: true, degrees: 3 });

// One-liner for infrequent logs
Logger.category('CHARACTER.WOUNDS').warn("Wound threshold exceeded");

// Deprecation warnings
Logger.compatibility("rollItemMacro() is deprecated", {
  since: "2.1.0",
  until: "3.0.0"
});
```

### Adding New Categories

To add a new category:

1. Add entry to `CATEGORY_REGISTRY` in `logger.mjs`:
   ```javascript
   'COMBAT.NEW_FEATURE': { group: 'combat', key: 'new-feature', label: 'New Feature' }
   ```

2. Use the category in code:
   ```javascript
   Logger.category('COMBAT.NEW_FEATURE').debug('Feature activated');
   ```

3. Users can enable/disable it in System Settings → Configure Category Logging

**Migration note**: The old `debug()` function from `debug.mjs` is deprecated and now delegates to `Logger.debug()`. Update code to use `Logger` directly.

---

## Async/Await Consistency

### Rules

- All async functions must use `async`/`await` (no `.then()` or `.catch()` promise chains)
- Extract dialog callbacks >20 lines to named functions
- Each helper function should have single, clear responsibility
- No nested callback pyramids

**Error handling**: Async functions wrapped with `ErrorHandler.wrap()` automatically catch errors. Sheet class methods use try-catch blocks.

---

## JSDoc Documentation

**Required**: All public methods in helper classes, DataModels, sheets, and init modules must have JSDoc with `@param`, `@returns`, and brief description.

### Format

```javascript
/**
 * Brief one-line description (imperative: "Calculate", "Apply", "Get").
 *
 * Optional longer explanation of algorithm, edge cases, or behavior.
 *
 * @param {Type} paramName - Parameter description
 * @param {Type} [optionalParam] - Optional parameter
 * @returns {Type} Return value description
 */
```

### When Required

- ✅ All public static methods in helper classes
- ✅ All public instance methods in DataModel classes
- ✅ Public sheet methods and lifecycle overrides such as `_prepareContext()`
- ✅ All methods in initialization modules
- ❌ Private methods (prefixed with `_`)
- ❌ Trivial getters/setters with obvious behavior
- ❌ Test helper methods

**Example**: See `src/module/helpers/combat/combat.mjs` for comprehensive JSDoc examples.

---

## Chat Message Styling

### Cross-Theme Compatibility

**Problem**: Chat messages with dark backgrounds + dark text are unreadable in dark Foundry themes.

Use theme text colors or pair explicit foreground and background colors. Check contrast in both Foundry themes.

```javascript
// ✅ GOOD: Bright text with translucent background
await ChatMessage.create({
  content: `
    <div style="border: 3px solid #cc0000; padding: 12px; background: rgba(139, 0, 0, 0.2);">
      <h3 style="color: #ff0000; font-weight: bold;">Header</h3>
      <p><strong style="color: #ffffff;">White text body</strong></p>
      <p style="color: #dddddd;">Light gray supplemental text</p>
    </div>
  `
});

// ❌ BAD: Dark background with dark or insufficiently bright text
await ChatMessage.create({
  content: `
    <div style="background: #1a0000; color: #666;">
      <p>Can't read this in dark themes</p>
    </div>
  `
});
```

**Guidelines:**
- Use pure white (`#ffffff`) for primary text
- Use light gray (`#dddddd` - `#f0f0f0`) for secondary text
- Avoid solid dark backgrounds (use `rgba(R, G, B, 0.2)` instead)
- Test messages in both light and dark Foundry themes

---

_Code quality protocols sanctified. Praise the Omnissiah._ ⚙️
