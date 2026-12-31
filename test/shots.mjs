// Fires real shots with the game's own simulation, straight from Node and several at once, so no
// browser is needed. Browser tests cover the page; tests that only need a shot's numbers belong here.
//
// On Linux it uses Mesa's software graphics device (sudo apt install mesa-vulkan-drivers), which
// needs about a third of the processor time that Chrome's does. Elsewhere it uses the graphics card.
//
// A shot depends only on the simulation's code, the design and the device, and test/gpu.mjs proves
// that repeats match exactly. So each result is kept in test/_shots under a fingerprint of all of
// those, and is fired again as soon as any of them changes. FRESH=1 fires everything again.
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { deserialize, serialize } from 'node:v8';
import { gunzipSync, gzipSync } from 'node:zlib';
import { build as bundle } from 'vite';

const here = import.meta.dirname;
const KEEP = join(here, '_shots');

const compile = async (entry) => {
  const [{ output }] = await bundle({
    configFile: false, logLevel: 'warn',
    build: { write: false, minify: false, target: 'esnext', lib: { entry: join(here, entry), formats: ['es'] } },
  });
  return output[0].code;
};

function drivers() {
  if (process.platform !== 'linux') return {};
  const all = [process.env.LAVAPIPE, '/usr/share/vulkan/icd.d/lvp_icd.json', '/usr/share/vulkan/icd.d/lvp_icd.x86_64.json'];
  const mesa = all.find((path) => path && existsSync(path));
  if (!mesa) throw new Error("These tests need Mesa's software graphics device: sudo apt install mesa-vulkan-drivers");
  return { VK_DRIVER_FILES: mesa, VK_ICD_FILENAMES: mesa };
}

/** The game's own code, for tests outside the browser. See test/game.ts. */
export async function loadGame() {
  const code = await compile('game.ts');
  const dir = await mkdtemp(join(tmpdir(), 'ring-foundry-'));
  const file = pathToFileURL(join(dir, 'game.mjs')).href;
  await writeFile(new URL(file), code);
  return { game: await import(file), file, dir };
}

/** Opens the game's code, and simulators to fire with. `threads` is how many processor threads each one gets. */
export async function open({ threads = 1 } = {}) {
  const [{ game, file, dir }, physics] = await Promise.all([loadGame(), compile('../src/sim/sim.ts')]);

  let failed = 0;
  const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${detail}`); };

  const crew = [];
  const hire = () => new Promise((resolve, reject) => {
    const child = fork(join(here, 'shooter.mjs'), [file], {
      serialization: 'advanced', stdio: ['ignore', 'inherit', 'pipe', 'ipc'], env: { ...process.env, ...drivers(), LP_NUM_THREADS: String(threads) },
    });
    // Dawn mentions two harmless limits each time it starts.
createInterface({ input: child.stderr }).on('line', (line) => { if (!/artificially reduced/.test(line)) console.error(line); });
    const worker = { child, name: '', done: null };
    child.on('message', (m) => { if (m.ready) { worker.name = m.ready; resolve(worker); } else worker.done(m); });
    child.on('exit', (status) => { const gone = `A simulator stopped by itself (${status}).`; reject(new Error(gone)); worker.done?.({ error: gone }); });
    crew.push(worker);
  });
  const first = await hire();
  const size = Math.max(1, process.platform === 'linux' ? Math.floor(availableParallelism() / threads) : 2);

  const queue = [];
  const work = async (worker) => {
    for (let job; (job = queue.shift());) {
      const answer = await new Promise((resolve) => { worker.done = resolve; worker.child.send(job.order); });
      if (answer.error) job.reject(new Error(answer.error)); else job.resolve(answer.shot);
    }
    worker.busy = false;
  };
  /** Biggest first, so nobody is left waiting for one long shot at the end. */
  const post = (order) => new Promise((resolve, reject) => {
    queue.push({ order, resolve, reject, size: weigh(order.design) });
    queue.sort((a, b) => b.size - a.size);
    setImmediate(() => {
      for (const w of crew) if (w.name && !w.busy && queue.length) { w.busy = true; work(w); }
      if (crew.length < size && queue.length) hire().then((w) => { w.busy = true; return work(w); }).catch(reject);
    });
  });

  const asked = new Map();
  let fired = 0;
  const keyOf = (design, quality, look) => createHash('sha256').update(physics).update(first.name).update(quality)
    .update(JSON.stringify([design.seed, design.sparks, design.deep, look])).update(design.cells).digest('hex').slice(0, 32);

  /** Fires a design, or remembers the answer. `again` always fires, for tests about repeats.
   * `look` asks for more than readings: { watch: a material's id } gives how far it starts from the middle and the nearest
   * it gets, and { spots: [[x, y, radius]] } gives how much core burned in each spot and the chain of each piece. */
  async function shot(design, { quality = 'medium', batch = 32, again = false, look } = {}) {
    const go = () => { fired++; return post({ design, quality, batch, look }); };
    if (again) return go();
    const key = keyOf(design, quality, look);
    if (!asked.has(key)) {
      asked.set(key, (async () => {
        const path = join(KEEP, key);
        if (!process.env.FRESH && existsSync(path)) return deserialize(gunzipSync(await readFile(path)));
        const result = await go();
        await mkdir(KEEP, { recursive: true });
        await writeFile(`${path}.${process.pid}`, gzipSync(serialize(result)));
        await rename(`${path}.${process.pid}`, path);
        return result;
      })());
    }
    return asked.get(key);
  }

  /** Whether a design was fired before with exactly this simulation and driver. */
  const knows = (design, quality = 'medium') => !process.env.FRESH && existsSync(join(KEEP, keyOf(design, quality)));

  return {
    game, shot, check, knows,
    async end() {
      console.log(`${fired} shots fired, ${asked.size} different designs, on ${first.name}`);
      // On the test machines the folder goes from run to run, so drop what nobody asked for.
      if (process.env.CI && existsSync(KEEP)) for (const name of await readdir(KEEP)) if (!asked.has(name)) await rm(join(KEEP, name));
      for (const { child } of crew) child.kill();
      await rm(dir, { recursive: true });
      process.exit(failed ? 1 : 0);
    },
  };
}

/** Roughly how long a design takes. */
export const weigh = (design) => design.cells.reduce((n, id) => n + +(id !== 0), 1500);
