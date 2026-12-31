// One worker of test/shots.mjs. It has a simulator to itself and fires the designs it is sent.
import { create, globals } from 'webgpu';

Object.assign(globalThis, globals);
Object.defineProperty(globalThis, 'navigator', { value: { gpu: create([]) }, configurable: true });
const { Simulator } = await import(process.argv[2]);
const sim = await Simulator.create();
sim.device.lost.then(({ message }) => { console.error(message); process.exit(1); });

const WORDS = 12;
const particles = async () => new Float32Array(await sim.readBuffer(sim.buffers.particles, sim.particleCount * WORDS * 4));

/** Fires a design and follows the particles as well as the readings. See `look` in test/shots.mjs. */
async function closely(design, quality, batch, { watch, spots = [] }) {
  sim.load(design, quality);
  const rest = await sim.chainAtRest();
  const pieces = await sim.chainOfPieces(design.cells);
  /** Average distance of the watched material from the middle of the board. */
  const away = (all) => {
    const tags = new Uint32Array(all.buffer);
    let [n, sum] = [0, 0];
    for (let o = 0; o < all.length; o += WORDS) if ((tags[o + 11] & 255) === watch) { n++; sum += Math.hypot(all[o] - 128, all[o + 1] - 128); }
    return n ? sum / n : 0;
  };
  const first = await particles();
  const start = away(first);
  let [nearest, last] = [start, first];
  const readings = [];
  sim.fire();
  for (let done = false; !done;) {
    sim.encodeSteps(batch, false);
    const now = await sim.progress(readings.length);
    readings.push(...now.rows);
    last = await particles();
    nearest = Math.min(nearest, away(last));
    done = now.done;
  }
  const burned = spots.map(([x, y, r]) => {
    let sum = 0;
    for (let o = 0; o < first.length; o += WORDS) if (Math.hypot(first[o] - 128 - x, first[o + 1] - 128 - y) < r) sum += last[o + 10];
    return sum;
  });
  return { ...sim.summarise(readings), rest, pieces, start, nearest, burned, isDeep: sim.isDeep };
}

process.on('message', async ({ design, quality, batch, look }) => {
  try {
    const shot = look ? await closely(design, quality, batch, look) : await sim.runToEnd(design, quality, batch);
    process.send({ shot: { ...shot, print: await sim.fingerprint() } });
  } catch (error) { process.send({ error: error.stack }); }
});
process.on('disconnect', () => process.exit());
process.send({ ready: sim.adapterName });
