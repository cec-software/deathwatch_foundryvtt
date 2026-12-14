export function listContentTargets(game) {
  const targets = [];
  const issues = [];
  const actorTargets = new Map();
  for (const item of game.items.values()) {
    targets.push({ item, locator: { itemId: item.id } });
  }
  for (const actor of game.actors.values()) {
    const items = new Map();
    actorTargets.set(actor.id, items);
    for (const item of actor.items.values()) {
      const target = { item, locator: { actorId: actor.id, itemId: item.id }, context: actor.name, inheritors: [] };
      targets.push(target);
      items.set(item.id, target);
    }
  }

  for (const scene of game.scenes.values()) {
    for (const token of scene.tokens.values()) {
      if (token.actorLink) continue;
      const actor = token.actor;
      if (!token.baseActor || !actor) {
        issues.push(`${scene.name} / ${token.name}: the token base Actor is unavailable.`);
        continue;
      }
      const overrides = new Map((token.delta?.toObject().items ?? []).map(item => [item._id, item]));
      for (const item of actor.items.values()) {
        const inheritedFrom = actorTargets.get(token.baseActor.id)?.get(item.id);
        const override = overrides.get(item.id);
        const context = `${scene.name} / ${token.name}`;
        if (inheritedFrom) inheritedFrom.inheritors.push({ item, context, override });
        if (inheritedFrom && !override) continue;
        targets.push({ item, locator: { sceneId: scene.id, tokenId: token.id, itemId: item.id },
          context, override: inheritedFrom ? override : undefined });
      }
    }
  }
  return { targets, issues };
}

export function readContentTarget(game, locator) {
  const { sceneId, tokenId, actorId, itemId } = locator;
  if (sceneId) {
    const token = game.scenes.get(sceneId)?.tokens.get(tokenId);
    return token && !token.actorLink ? token.actor?.items.get(itemId) : undefined;
  }
  if (actorId) return game.actors.get(actorId)?.items.get(itemId);
  return game.items.get(itemId);
}

export async function writeContentPatch(game, locator, patch) {
  const item = readContentTarget(game, locator);
  if (!item) throw new Error('The target Item is no longer available.');
  const updated = await item.update(patch);
  if (!updated) throw new Error('Foundry did not update the target Item.');
  return updated;
}
