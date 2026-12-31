import { contentCopyData } from '../../migrations/content-sources.mjs';

export async function suitCopyData(suit, destination, copyHistory, copies = []) {
  const data = contentCopyData(suit);
  delete data._id;
  const source = suit.actor ?? suit.parent;
  const ids = data.system.attachedHistories ?? [];
  const choices = data.system.armorState?.historyChoices ?? {};
  const mapped = new Map();
  for (const id of new Set(ids)) {
    const history = source?.items?.get(id);
    if (history?.type !== 'armor-history') throw new Error('Resolve missing armour history before copying: ' + id);
  }
  for (const id of new Set(ids)) {
    const history = source.items.get(id);
    const historyData = contentCopyData(history);
    delete historyData._id;
    const copy = await copyHistory(historyData);
    if (!copy?.id) throw new Error('History copy cancelled');
    copies.push(copy);
    mapped.set(id, copy.id);
  }
  data.system.equipped = false;
  data.system.attachedHistories = ids.map(id => mapped.get(id));
  const remapped = {};
  for (const [oldId, choice] of Object.entries(choices)) {
    const next = { ...choice };
    if (next.spirit) next.spirit = 'off';
    if (next.marine) next.marine = 'off';
    if (next.loyalist) next.loyalist = 'off';
    remapped[mapped.get(oldId) ?? oldId] = next;
  }
  data.system.armorState = { ...data.system.armorState, historyChoices: remapped };
  for (const field of ['marine', 'church', 'inquisition']) {
    if (data.system.armorState[field]) data.system.armorState[field] = 'off';
  }
  return data;
}

export async function copyOwnedSuit(suit, destination) {
  if (!destination.isOwner) return null;
  const copies = [];
  try {
    const create = data => Item.create(data, { parent: destination });
    const data = await suitCopyData(suit, destination, create, copies);
    const created = await create(data);
    if (!created) throw new Error('Suit copy cancelled');
    return created;
  } catch (error) {
    for (const history of copies) {
      const referenced = destination.items.some(item => item.system?.attachedHistories?.includes(history.id));
      if (!referenced) await history.delete();
    }
    throw error;
  }
}
