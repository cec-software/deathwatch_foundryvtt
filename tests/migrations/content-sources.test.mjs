import { jest } from '@jest/globals';
import { contentCopyData, resolveContentSource } from '../../src/module/migrations/content-sources.mjs';

const packId = 'deathwatch.weapons';
const weaponId = 'wep000000000001';
const packUuid = `Compendium.${packId}.Item.${weaponId}`;
const weapon = { id: weaponId, type: 'weapon', name: 'Godwyn Bolter', uuid: packUuid };
const pack = {
  documentName: 'Item',
  index: new Map([[weaponId, weapon]]),
  getDocument: async id => id === weaponId ? weapon : undefined
};
const game = { system: { id: 'deathwatch' }, packs: new Map([[packId, pack]]), items: new Map() };

describe('content source identities', () => {
  it.each([
    { _stats: { compendiumSource: packUuid } },
    { flags: { core: { sourceId: `Compendium.${packId}.${weaponId}` } } },
    { _stats: { compendiumSource: packUuid }, flags: { core: { sourceId: `Compendium.${packId}.${weaponId}` } } }
  ])('resolves a renamed copy by its recorded identity', async provenance => {
    const copy = { name: 'Shoots Nice', type: 'weapon', ...provenance };
    expect(await resolveContentSource(copy, game)).toEqual({ identity: packUuid, source: weapon });
  });

  it.each([
    { name: weapon.name },
    { _stats: { compendiumSource: 'Compendium.other.weapons.Item.wep000000000001' } },
    { _stats: { compendiumSource: `Compendium.${packId}.Item.obsolete` } },
    { _stats: { compendiumSource: packUuid }, flags: { core: { sourceId: 'Item.another' } } },
    { _stats: { compendiumSource: packUuid }, type: 'trait' },
    { _stats: { compendiumSource: packUuid }, flags: { deathwatch: { mixedContentSources: true } } }
  ])('leaves unreliable or changed source identities local', async provenance => {
    expect(await resolveContentSource({ type: 'weapon', ...provenance }, game)).toBeNull();
  });

  it('distinguishes an unreadable indexed Item from a missing one', async () => {
    const unreadable = { ...pack, getDocument: async () => undefined };
    const currentGame = { ...game, packs: new Map([[packId, unreadable]]) };
    await expect(resolveContentSource({ type: 'weapon', _stats: { compendiumSource: packUuid } }, currentGame))
      .rejects.toThrow(packUuid);
  });

  it('resolves the exact NPC variant and leaves an embedded Item without provenance local', async () => {
    const variantUuid = 'Compendium.deathwatch.enemies.Actor.tyranid.Item.devourer';
    const variant = { type: 'weapon', system: { dmg: '1d10+6' } };
    const actor = { items: new Map([['devourer', variant]]) };
    const enemies = { documentName: 'Actor', getDocument: jest.fn().mockResolvedValue(actor) };
    const currentGame = { ...game, packs: new Map([...game.packs, ['deathwatch.enemies', enemies]]) };
    const item = { type: 'weapon', flags: { deathwatch: { contentSource: variantUuid } } };
    expect(await resolveContentSource(item, currentGame)).toEqual({ identity: variantUuid, source: variant });
    expect(enemies.getDocument).toHaveBeenCalledWith('tyranid');
    expect(await resolveContentSource({ type: 'psychic-power', name: 'Mind Blast' }, currentGame)).toBeNull();
  });

  it('records sidebar lineage and preserves pack lineage when copying a pack import', async () => {
    const worldUuid = 'Item.sidebar';
    const original = { id: 'sidebar', uuid: worldUuid, type: 'weapon', name: weapon.name };
    const currentGame = { ...game, items: new Map([[original.id, original]]) };
    const fromSidebar = contentCopyData({ ...original, toObject: () => ({ type: 'weapon', name: weapon.name }) });
    expect(await resolveContentSource(fromSidebar, currentGame)).toEqual({ identity: worldUuid, source: original });

    const packCopy = contentCopyData({
      ...original,
      toObject: () => ({ type: 'weapon', _stats: { compendiumSource: packUuid } })
    });
    expect(await resolveContentSource(packCopy, currentGame)).toEqual({ identity: packUuid, source: weapon });
  });

  it('leaves a copy of an Actor-local Item without a source', async () => {
    const local = contentCopyData({ uuid: 'Actor.actor.Item.local', toObject: () => ({ type: 'weapon' }) });
    expect(await resolveContentSource(local, game)).toBeNull();
  });
});
