---
name: socket_permissions
description: Pattern for player actions on GM-owned actors via socket routing
type: feedback
---

# Player-to-GM Socket Routing

Use the system socket when a supported player action needs a document or world-setting update that the player cannot perform directly. Check actor ownership at the caller for document updates, and route GM-only world-setting changes through an existing action.

[SocketHandler](../../src/module/init/socket.mjs) listens on `system.deathwatch`. Its GM-side dispatch handles named operations including squad ability activation, actor and Horde damage, flame dodge prompts, and HUD actions. The [Horde DataModel](../../src/module/data/actor/horde.mjs) has an example of an ownership check before emitting a batch damage request.

When changing a routed action, verify both the direct owner path and the GM path. Keep the request specific to the operation and resolve and validate its inputs on the receiving side. A receiver's GM check identifies who performs the update. Sender authorization and single-GM execution are separate concerns to account for when working on the handler.

Force channeling requests use a whisper to the active GM. Foundry supplies the requesting user ID through the `createChatMessage` lifecycle hook, and the active GM checks that user's ownership of the attacker before resolving the request.
