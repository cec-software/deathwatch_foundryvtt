import { applyContentReview, previewContentReview } from './content-runner.mjs';
import { isWorldContentSource } from './content-sources.mjs';

export async function previewWorldItemUpdate(game, sourceUuid) {
  const source = game.items.get(sourceUuid.split('.')[1]);
  if (!game.user?.isGM) throw new Error('A GM must run the compendium updater.');
  if (source?.uuid !== sourceUuid || !isWorldContentSource(source)) {
    throw new Error('Only an independent Item in the world sidebar can update its Actor copies.');
  }
  return previewContentReview(game, sourceUuid);
}

export async function applyWorldItemUpdate(game, approval, store) {
  if (!approval.review?.scope.startsWith('Item.')) throw new Error('Choose a world Item review.');
  return applyContentReview(game, approval, store);
}
