import { cpSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const [version, repository, output] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version ?? '') ||
    !/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !output) {
  throw new Error('Usage: node builds/scripts/stageRelease.mjs <version> <owner/repo> <output>');
}

const source = resolve('src');
const destination = resolve(output);
if (existsSync(destination)) {
  throw new Error(`Release output already exists: ${destination}`);
}

const manifest = JSON.parse(readFileSync(join(source, 'system.json'), 'utf8'));
const { packs, esmodules, styles } = manifest;
for (const { path } of packs) {
  if (!existsSync(join(source, path, 'CURRENT'))) {
    throw new Error(`Missing compiled compendium: ${path}`);
  }
}
for (const path of [...esmodules, ...styles]) {
  if (!statSync(join(source, path)).isFile()) {
    throw new Error(`Manifest entry is not a file: ${path}`);
  }
}

const repositoryUrl = `https://github.com/${repository}`;
manifest.version = version;
manifest.url = repositoryUrl;
manifest.manifest = `${repositoryUrl}/releases/latest/download/system.json`;
manifest.download = `${repositoryUrl}/releases/download/v${version}/deathwatch.zip`;

cpSync(source, destination, {
  recursive: true,
  filter: path => relative(source, path) !== 'packs-source'
});
writeFileSync(join(destination, 'system.json'), `${JSON.stringify(manifest, null, 2)}\n`);
