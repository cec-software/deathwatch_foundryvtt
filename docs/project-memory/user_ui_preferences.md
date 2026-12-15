---
name: user_ui_preferences
description: Project UI conventions for sheet layouts and information density
type: reference
---

**Prefer compact, information-dense layouts.** User favors smaller UI elements with efficient use of space over larger, spacious designs.

The characteristic box sizing settled at 135 px wide after reviewing a wider layout. Use the existing sheet density as the baseline.

**How to apply:**
1. Start with compact dimensions when designing new UI elements
2. When user requests "bigger" or "more", start with small increments around 10–15 px
3. Test readability but favor density over generous spacing

**Validated Dimensions:**
- Characteristic boxes: 135 px wide × 106 px high
- Characteristic title: 12px font (var(--dw-font-size-sm))
- Characteristic value: 16px font (var(--dw-font-size-xl))
- Sheet header name: 16px font (reduced from default)

See [characteristic styles](../../src/styles/components/characteristics.css) and [sheet header styles](../../src/styles/components/sheets.css).
