import { contentCopyData, recordedContentIdentity } from '../../migrations/content-sources.mjs';

const pending = new WeakMap();

function serialized(suit, operation) {
  const previous = pending.get(suit) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(operation);
  pending.set(suit, next);
  return next.finally(() => {
    if (pending.get(suit) === next) pending.delete(suit);
  });
}

const originalHistories = [
  null, 'cower', 'emperors-wrath', 'arm', 'joy', 'lightning', 'strength', 'terror', 'lead', 'death', 'forget'
];

export function historyIdentity(history) {
  if (history.system?.historyKey) return history.system;
  const source = recordedContentIdentity(history) ?? history.id;
  const match = source?.split('.').at(-1).match(/^armorhist(\d{7})$/);
  const resultMin = Number(match?.[1]);
  if (!originalHistories[resultMin]) return history.system ?? {};
  return { ...history.system, historyTable: 'core', resultMin, historyKey: originalHistories[resultMin] };
}

export function armorMark(suit) {
  if (suit?.type !== 'armor') return null;
  if (suit.system.powerArmorMark) return suit.system.powerArmorMark;
  const source = recordedContentIdentity(suit) ?? suit.id;
  if (source?.split('.').at(-1) === 'armor00000000001') return 7;
  return null;
}

function sameHistory(a, b) {
  if (!a || !b) return false;
  const left = historyIdentity(a).historyKey;
  const right = historyIdentity(b).historyKey;
  if (left && right) return left === right;
  const identity = item => recordedContentIdentity(item) || item.flags?.core?.sourceId || item.uuid;
  const first = identity(a);
  const second = identity(b);
  return first && second ? first === second : a.name && a.name === b.name;
}

export function historyPolicy(suit, histories, candidate) {
  const mark = armorMark(suit);
  const source = recordedContentIdentity(suit) ?? suit.id;
  const legacyLimit = source?.endsWith('armor00000000002') || /artificer/i.test(suit.name) ? 2 : 1;
  const limit = mark ? [null, null, null, null, 3, 2, 2, 1, 1][mark] : legacyLimit;
  let reason = '';
  if (histories.some(item => sameHistory(item, candidate))) {
    reason = candidate.name + ' is already attached to ' + suit.name + '.';
  } else if (limit !== null && histories.length >= limit) {
    reason = suit.name + ' can only have ' + limit + ' armor ' + (limit === 1 ? 'history' : 'histories') + '.';
  } else if (!mark && ['armor00000000002', 'armor00000000003'].includes(source?.split('.').at(-1))
    && candidate.system?.historyTable && candidate.system.historyTable !== 'core') {
    reason = 'This suit accepts Core histories only.';
  }
  return { allowed: !reason, reason, limit };
}

export function attachHistory(suit, item, actor = suit.actor ?? suit.parent) {
  return serialized(suit, async () => {
    if (!actor?.items || suit.isOwner === false || actor.isOwner === false) {
      ui.notifications.warn('Place this armour on a character you own before attaching histories.');
      return;
    }
    const ids = suit.system.attachedHistories ?? [];
    const histories = ids.map(id => actor.items.get(id));
    const policy = historyPolicy(suit, histories, item);
    if (!policy.allowed || (item.id && ids.includes(item.id) && item.parent === actor)) {
      ui.notifications.warn(policy.reason || 'History already attached.');
      return;
    }
    const external = item.parent !== actor;
    const history = external ? await Item.create(contentCopyData(item), { parent: actor }) : item;
    if (!history?.id) return;
    try {
      await suit.update({ 'system.attachedHistories': [...ids, history.id] });
    } catch (error) {
      const used = actor.items.some(owned => owned.system?.attachedHistories?.includes(history.id));
      if (external && !used) await history.delete();
      throw error;
    }
    ui.notifications.info(item.name + ' attached to ' + suit.name + '.');
  });
}

export function detachHistory(suit, id) {
  return serialized(suit, () => {
    const ids = suit.system.attachedHistories ?? [];
    const changes = { 'system.attachedHistories': ids.filter(key => key !== id) };
    if (suit.system.armorState?.historyChoices?.[id]) {
      changes['system.armorState.historyChoices.-=' + id] = null;
    }
    return suit.update(changes);
  });
}

export async function toggleEquipment(item, actor) {
  const equipped = !item.system.equipped;
  if (!equipped || !armorMark(item)) return item.update({ 'system.equipped': equipped });
  const changes = [{ _id: item.id, 'system.equipped': true }];
  for (const other of actor.items.values()) {
    if (other.id !== item.id && armorMark(other) && other.system.equipped) {
      changes.push({ _id: other.id, 'system.equipped': false });
    }
  }
  return actor.updateEmbeddedDocuments('Item', changes);
}
