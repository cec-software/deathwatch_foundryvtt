const PACK_SOURCE = /^Compendium\.(deathwatch\.[^.]+)\.(?:(Item|Actor)\.)?([^.]+)(?:\.Item\.([^.]+))?$/;
const WORLD_SOURCE = /^Item\.([^.]+)$/;

function parseIdentity(uuid) {
  if (typeof uuid !== 'string') return null;
  const world = WORLD_SOURCE.exec(uuid);
  if (world) return { identity: uuid, id: world[1] };

  const pack = PACK_SOURCE.exec(uuid);
  if (!pack) return null;
  const [, packId, documentName = 'Item', id, embeddedId] = pack;
  if ((documentName === 'Actor') !== Boolean(embeddedId)) return null;
  const suffix = embeddedId ? `.Item.${embeddedId}` : '';
  return { identity: `Compendium.${packId}.${documentName}.${id}${suffix}`, packId, documentName, id, embeddedId };
}

function recordedSources(data) {
  return [data.flags?.deathwatch?.contentSource, data._stats?.compendiumSource, data.flags?.core?.sourceId]
    .filter(value => value != null && value !== '');
}

export function contentCopyData(item) {
  const data = item.toObject();
  if (recordedSources(data).length || !parseIdentity(item.uuid)) return data;

  data.flags ??= {};
  data.flags.deathwatch ??= {};
  data.flags.deathwatch.contentSource = item.uuid;
  return data;
}

export function isWorldContentItem(item) {
  return typeof item?.uuid === 'string' && WORLD_SOURCE.test(item.uuid);
}

export function isWorldContentSource(item) {
  return isWorldContentItem(item) && !recordedSources(item.toObject?.() ?? item).length;
}

function originalSourceLink(data) {
  if (data.flags?.deathwatch?.mixedContentSources) return null;
  const sources = recordedSources(data).map(parseIdentity);
  const link = sources[0];
  return link && sources.every(source => source?.identity === link.identity) ? link : null;
}

function sourceLink(item) {
  const data = item.toObject?.() ?? item;
  const original = originalSourceLink(data);
  const relink = data.flags?.deathwatch?.contentSourceRelink;
  const replacement = parseIdentity(relink?.to);
  return original?.packId && relink?.from === original.identity && replacement?.packId === original.packId
    ? replacement : original;
}

export function hasRecordedPackageSource(item) {
  const data = item.toObject?.() ?? item;
  return !data.flags?.deathwatch?.mixedContentSources
    && recordedSources(data).some(value => typeof value === 'string' && value.startsWith('Compendium.deathwatch.'));
}

export function recordedContentIdentity(item) {
  return sourceLink(item)?.identity;
}

/** Resolve a persisted Item source. Reject failed reads so a review cannot report them as a clean scan. */
export async function resolveContentSource(item, game) {
  return readSource(item, game, sourceLink(item));
}

async function readSource(item, game, link) {
  if (!link) return null;

  let source;
  if (link.packId) {
    const pack = game.packs.get(link.packId);
    if (!pack || pack.documentName !== link.documentName) return null;

    try {
      const document = await pack.getDocument(link.id);
      if (!document && pack.index?.has(link.id)) throw new Error('The indexed source document was unavailable.');
      source = link.embeddedId ? document?.items.get(link.embeddedId) : document;
    } catch (error) {
      throw new Error(`Could not read content source ${link.identity}.`, { cause: error });
    }
  } else {
    if (item.uuid === link.identity) return null;
    source = game.items.get(link.id);
    if (source && recordedSources(source.toObject?.() ?? source).length) return null;
  }

  return source && source.type === item.type ? { identity: link.identity, source } : null;
}

export async function resolveContentRelink(item, game, previousIdentity, replacementUuid) {
  const original = originalSourceLink(item.toObject?.() ?? item);
  const current = sourceLink(item);
  if (!original?.packId || current?.identity !== previousIdentity || await readSource(item, game, current)) {
    throw new Error('The recorded source changed or is available again. Open a fresh preview.');
  }

  const replacement = parseIdentity(replacementUuid.trim());
  if (replacement?.packId !== original.packId || !await readSource(item, game, replacement)) {
    throw new Error('Enter the UUID of an available item of the same type in the original Deathwatch compendium.');
  }
  return { from: original.identity, to: replacement.identity };
}
