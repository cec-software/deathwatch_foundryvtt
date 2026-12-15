# FoundryAdapter Pattern

[FoundryAdapter](../../src/module/helpers/foundry-adapter.mjs) wraps common Foundry calls used by system helpers. Use the existing adapter for rolls, chat, notifications, document mutations, settings, dialogs, collection lookups, and socket calls. `CanvasHelper.measureDistance()`, exported from the same module, handles canvas distance measurement. Foundry hooks and sheet lifecycle methods remain integration entry points.

## Common Methods

| Area | Methods |
|---|---|
| Rolls and chat | `evaluateRoll`, `sendRollToChat`, `createChatMessage`, `getChatSpeaker` |
| Notifications | `showNotification` |
| Documents | `updateDocument`, `createEmbeddedDocuments`, `deleteEmbeddedDocuments`, `deleteDocument` |
| Settings | `getSetting`, `setSetting`, `registerSetting` |
| Dialogs | `showDialog`, `showConfirmDialog`, `showPromptDialog` |
| Actors and items | `getActor`, `getItem`, `createActor`, `createItem` |
| User and socket | `isGM`, `getUser`, `onSocketMessage`, `emitSocketMessage` |

`showDialog()` adapts button and render callbacks to DialogV2, supplying a jQuery wrapper around the dialog element for callers that use the older callback shape. Use the native callback shape when working directly with DialogV2. See [Foundry API patterns](foundry-api.md#dialogv2).

## Testing

[Jest setup](../../tests/setup.mjs) supplies the Foundry globals consumed by the real adapter. For an isolated unit test, spy on a specific adapter method and restore it afterwards.

```javascript
import { jest } from '@jest/globals';
import { FoundryAdapter } from '../../src/module/helpers/foundry-adapter.mjs';
import { CohesionHelper } from '../../src/module/helpers/cohesion.mjs';

afterEach(() => jest.restoreAllMocks());

it('does not post a cohesion damage prompt when the pool is empty', async () => {
  jest.spyOn(FoundryAdapter, 'getSetting').mockReturnValueOnce({ value: 0, max: 10 });
  const post = jest.spyOn(FoundryAdapter, 'createChatMessage');

  await CohesionHelper.handleCohesionDamage();

  expect(post).not.toHaveBeenCalled();
});
```
