import { buildContentPatch, listDefinitionDifferences, overridesContentField, protectedStateReason } from './item-field-policy.mjs';

export function persistedContent(item) {
  return item.toObject?.() ?? item;
}

export function contentChangeId(locator, path, entryId) {
  return JSON.stringify([locator.sceneId, locator.tokenId, locator.actorId, locator.itemId, path, entryId]);
}

export function planContentReview(targets, sources, fieldPolicy = listDefinitionDifferences) {
  const rows = [];
  for (const target of targets) {
    const { item, locator, context, override, inheritors = [] } = target;
    const link = sources.get(item);
    if (!link) continue;
    const copy = persistedContent(item);
    const source = persistedContent(link.source);
    for (const difference of fieldPolicy(copy, source)) {
      const { path, entryId } = difference;
      if (override && !overridesContentField(override, path)) continue;
      const impacted = inheritors.filter(inheritor => !inheritor.override || !overridesContentField(inheritor.override, path));
      let reason = protectedStateReason(item, copy, buildContentPatch(copy, [difference]));
      for (const inheritor of impacted) {
        if (reason) break;
        const tokenCopy = persistedContent(inheritor.item);
        const tokenReason = protectedStateReason(inheritor.item, tokenCopy, buildContentPatch(tokenCopy, [difference]));
        if (tokenReason) reason = `${inheritor.context}: ${tokenReason}`;
      }
      rows.push({ ...difference, id: contentChangeId(locator, path, entryId), sourceIdentity: link.identity,
        itemName: item.name, locator, context, impacts: impacted.map(inheritor => inheritor.context),
        eligible: !reason, reason, selected: false });
    }
  }
  return rows;
}
