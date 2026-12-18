# Compendium Macro Development

Each compendium script macro pairs a JSON metadata file with a JavaScript source file of the same basename in the same directory. Existing groups under `src/packs-source/macros/` include `actions/`, `system/`, and `templates/`.

For example, Flame Attack uses [flame-attack.json](../../src/packs-source/macros/actions/flame-attack.json) and [flame-attack.js](../../src/packs-source/macros/actions/flame-attack.js). The script calls the runtime helper exposed on `game.deathwatch`.

## Add or Edit a Macro

1. Follow the [macro template](../../src/packs-source/_templates/macro-template.json) or an existing macro pair. Give the metadata a unique, stable `_id`, set `type` to `script`, and leave `command` empty.
2. Edit the sibling `.js` file. Use the public `game.deathwatch` API when it provides the operation you need.
3. Run `npm run build:packs`. The [pack compiler](../../builds/scripts/compilePacks.mjs) reads the sibling script into the compiled macro's `command`. Keep both source files under version control.
4. Deploy with `npm run build:copy:local` after setting up [local deployment](build-deploy.md). Reload Foundry, open the Macros compendium, and run the updated macro. Reimport any existing world or hotbar copy if needed.

The standalone `buildMacros.mjs` script writes to source JSON. Use the pack compiler for routine builds so the tracked metadata retains its empty `command`.

For player-facing macro usage and scripting examples, see the [macro guide](../macro-guide.md) and [macro API](../macro-api.md).
