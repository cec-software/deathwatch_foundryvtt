import { cpSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEnv } from './loadEnv.mjs';

const system = path.resolve(requireEnv('LOCAL_DIR', 'local'));
const systems = path.dirname(system);
if (path.basename(system).toLowerCase() !== 'deathwatch' || path.basename(systems).toLowerCase() !== 'systems') {
  throw new Error('LOCAL_DIR must point to the Foundry Data/systems/deathwatch directory.');
}

const source = fileURLToPath(new URL('../../tools/foundry-test-tools/', import.meta.url));
const destination = path.join(path.dirname(systems), 'modules', 'deathwatch-test-tools');
cpSync(source, destination, { recursive: true });
console.log(`Installed Deathwatch Test Tools in ${destination}`);
