import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ClassicLevel } from 'classic-level';

const options = { keyEncoding: 'utf8', valueEncoding: 'json' };

async function buildSnapshot(root) {
  mkdirSync(join(root, 'src'));
  cpSync('src/packs-source', join(root, 'src/packs-source'), { recursive: true });
  copyFileSync('src/system.json', join(root, 'src/system.json'));
  execFileSync(process.execPath, [resolve('builds/scripts/compilePacks.mjs')], { cwd: root, stdio: 'pipe' });
  const output = join(root, 'src/packs');
  const entries = [];
  for (const pack of readdirSync(output).filter(name => !['tables', 'macros'].includes(name))) {
    const database = new ClassicLevel(join(output, pack), options);
    try {
      for (const collection of pack === 'enemies' ? ['actors', 'actors.items'] : ['items']) {
        for await (const [key, document] of database.sublevel(collection, options).iterator()) {
          const identity = document.flags?.deathwatch?.contentSource;
          if (collection === 'items') expect(identity).toBe(`Compendium.deathwatch.${pack}.Item.${key}`);
          if (collection === 'actors.items') {
            const [actorId, itemId] = key.split('.');
            expect(identity).toBe(`Compendium.deathwatch.${pack}.Actor.${actorId}.Item.${itemId}`);
            if (itemId === 'eityranid0300016') expect(document.system.dmg).toBe('1d10+6');
          }
          entries.push([pack, collection, key, document._id, identity]);
        }
      }
    } finally {
      await database.close();
    }
  }
  return entries;
}

test('compiles identical source IDs and provenance in two clean pack builds', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'deathwatch-pack-build-'));
  try {
    const first = join(scratch, 'first');
    const second = join(scratch, 'second');
    mkdirSync(first);
    mkdirSync(second);
    const reference = await buildSnapshot(first);
    expect(reference.length).toBeGreaterThan(1000);
    expect(await buildSnapshot(second)).toEqual(reference);
  } finally {
    rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}, 30000);
