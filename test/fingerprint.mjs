// Prints a fingerprint of everything test/campaign.mjs depends on: the game's compiled code and the
// tests' own. If all of it passed before, the checks on GitHub do not start eight machines to say so again.
import { createHash } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { loadGame } from './shots.mjs';

const { file, dir } = await loadGame();
const hash = createHash('sha256');
for (const path of [file, ...['campaign', 'solutions', 'shots', 'shooter'].map((name) => new URL(`${name}.mjs`, import.meta.url)), new URL('../package-lock.json', import.meta.url)]) hash.update(await readFile(new URL(path)));
await rm(dir, { recursive: true });
console.log(hash.digest('hex').slice(0, 32));
