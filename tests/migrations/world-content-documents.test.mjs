import { jest } from '@jest/globals';
import { listContentTargets, readContentTarget, writeContentPatch } from '../../src/module/migrations/world-content-documents.mjs';

test('routes linked tokens through one Actor and updates an inactive unlinked token through its synthetic Item', async () => {
  const baseItem = { id: 'bolter', update: jest.fn() };
  const tokenItem = { id: 'bolter', update: jest.fn().mockResolvedValue(true) };
  const worldItem = { id: 'sidebar', update: jest.fn() };
  const baseActor = { id: 'marine', items: new Map([['bolter', baseItem]]) };
  const token = {
    id: 'solo', name: 'Solo marine', actorLink: false, baseActor,
    actor: { items: new Map([['bolter', tokenItem], ['local', { id: 'local' }]]) },
    delta: { toObject: () => ({ items: [{ _id: 'bolter', system: { dmg: '1d10+18' } }, { _id: 'local' }] }) }
  };
  const scene = { id: 'inactive', name: 'Inactive scene', tokens: new Map([
    ['solo', token], ['linked1', { actorLink: true, baseActor }], ['linked2', { actorLink: true, baseActor }]
  ]) };
  const game = {
    items: new Map([['sidebar', worldItem]]), actors: new Map([['marine', baseActor]]),
    scenes: new Map([[scene.id, scene]])
  };
  const { targets, issues } = listContentTargets(game);
  expect(issues).toEqual([]);
  expect(targets.map(target => target.locator)).toEqual([
    { itemId: 'sidebar' }, { actorId: 'marine', itemId: 'bolter' },
    { sceneId: 'inactive', tokenId: 'solo', itemId: 'bolter' }, { sceneId: 'inactive', tokenId: 'solo', itemId: 'local' }
  ]);
  expect(targets[1].inheritors).toHaveLength(1);
  expect(targets[2].override).toEqual({ _id: 'bolter', system: { dmg: '1d10+18' } });
  expect(targets[3].override).toBeUndefined();
  expect(readContentTarget(game, targets[2].locator)).toBe(tokenItem);
  await writeContentPatch(game, targets[2].locator, { 'system.dmg': '1d10+15' });
  expect(tokenItem.update).toHaveBeenCalledWith({ 'system.dmg': '1d10+15' });
  expect(baseItem.update).not.toHaveBeenCalled();
});
