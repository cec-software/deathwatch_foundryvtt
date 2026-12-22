import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contentIdProblems } from '../../builds/scripts/pack-document-ids.mjs';

test('shipped Item and Actor documents use unique, authored source IDs', () => {
  const root = 'src/packs-source';
  const missingOrDuplicate = [];
  const ids = new Set();
  const packs = readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('_') && !['tables', 'macros'].includes(entry.name));
  for (const { name: pack } of packs) {
    const files = readdirSync(join(root, pack), { recursive: true, withFileTypes: true });
    for (const file of files.filter(entry => entry.isFile() && entry.name.endsWith('.json'))) {
      const path = join(file.parentPath, file.name);
      const document = JSON.parse(readFileSync(path, 'utf8'));
      if (!document._id || ids.has(document._id)) missingOrDuplicate.push(path);
      ids.add(document._id);
      const embeddedIds = new Set();
      for (const item of document.items ?? []) {
        if (!item._id || embeddedIds.has(item._id)) missingOrDuplicate.push(`${path}: ${item.name}`);
        embeddedIds.add(item._id);
      }
    }
  }
  expect(missingOrDuplicate).toEqual([]);
});

test('validation rejects a missing authored ID and duplicate embedded IDs', () => {
  expect(contentIdProblems('demeanours', { name: 'Untitled' })).toEqual(['missing or invalid source _id']);
  const actor = { _id: 'actor', items: [{ _id: 'same', name: 'First' }, { _id: 'same', name: 'Second' }] };
  expect(contentIdProblems('enemies', actor)).toEqual(['Second: duplicate embedded source _id same']);
});
