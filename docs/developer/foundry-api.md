# Foundry VTT API Reference

The Deathwatch manifest supports Foundry v13 and v14. Consult the API reference for the generation you are targeting. [Foundry v13 API](https://foundryvtt.com/api/v13/) · [Foundry v14 API](https://foundryvtt.com/api/v14/)

## ApplicationV2 Sheets

Deathwatch registers [DeathwatchActorSheetV2](../../src/module/sheets/actor-sheet-v2.mjs) and [DeathwatchItemSheetV2](../../src/module/sheets/item-sheet-v2.mjs) as the default sheets. Static handlers are mapped under `DEFAULT_OPTIONS.actions` and referenced from Handlebars via `data-action`. For example, a skill roll button uses `data-action="rollSkill"` and passes a skill key in its dataset.

### Rich Text

The [character biography template](../../src/templates/actor/actor-character-sheet.html) uses a `<prose-mirror>` element with a field path, raw source value, and document UUID. Editable views use the source value, while read-only views render enriched HTML. [EnrichmentHelper](../../src/module/sheets/shared/utils/enrichment-helper.mjs) populates `context.enriched` with `TextEditor.enrichHTML()` and the document context.

```handlebars
{{#if editable}}
  <prose-mirror name="system.description"
                value="{{source.description}}"
                document-uuid="{{actor.uuid}}">
  </prose-mirror>
{{else}}
  {{{enriched.description}}}
{{/if}}
```

The sheet supplies `context.source` from the actor's source system data. Use the same binding pattern for other editable sheet fields. [Foundry TextEditor](https://foundryvtt.com/api/v14/classes/foundry.applications.ux.TextEditor.html)

## DialogV2

Use `foundry.applications.api.DialogV2` for native dialogs. Button callbacks receive the event, button, and dialog. Use `button.form` for form data or `dialog.element` for DOM queries.

```javascript
const value = await foundry.applications.api.DialogV2.wait({
  content: '<input name="answer" type="text">',
  rejectClose: false,
  buttons: [{
    label: 'Submit',
    action: 'submit',
    callback: (event, button) => button.form.elements.answer.value
  }]
});
```

[Foundry v13 DialogV2](https://foundryvtt.com/api/v13/classes/foundry.applications.api.DialogV2.html) · [Foundry v14 DialogV2](https://foundryvtt.com/api/v14/classes/foundry.applications.api.DialogV2.html)

The [Foundry adapter](foundry-adapter.md) provides a compatibility wrapper for system dialogs that use the older callback shape.

## Combat and Chat Hooks

Follow the guard used by the subsystem being modified. The [combat hooks](../../src/module/init/hooks.mjs), [socket hooks](../../src/module/init/socket.mjs), and [template cleanup](../../src/module/init/template-cleanup.mjs) use `updateCombat` to react to turn or round changes. Use the current combatant and the relevant user guard when an update should cause a single world-level side effect. [Foundry Combat](https://foundryvtt.com/api/v14/classes/foundry.documents.Combat.html)

The system registers [chat button handlers](../../src/module/chat/button-handlers.mjs) during `init` so existing cards have working controls when they render. For a private message, pass explicit user IDs in `whisper`. For chat card formatting and escaping, see [Coding Standards](coding-standards.md).

## Area Templates

The system's template macros and blast grenades create Scene Region documents. The [template cleanup hook](../../src/module/init/template-cleanup.mjs) checks the previous combat turn and round against the flags on attack Regions. Follow the [existing template macros](../../src/packs-source/macros/templates) when adding a new shape.
