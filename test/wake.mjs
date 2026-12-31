// Plays small set-ups and checks what wakes each of the newer cores and fuels, and that it stays asleep
// without that. Add names to run only those: node test/wake.mjs dawn fog
import { open } from './shots.mjs';

const only = process.argv.slice(2);
const { game, shot: play, check, end } = await open();
const { MAT, PRESETS, emptyDesign, ringDesign } = game;
const f = (x) => x.toFixed(2);

/** A jar and a stake joined by copper, with `middle` filling the gap between x = -10 and 10. */
const circuit = (middle, ...more) => [['jar', -60, -8, 14, 16], ['copper', -46, -3, 36, 6], ['copper', 10, -3, 36, 6], ['stake', 46, -8, 14, 16], [middle, -10, -3, 20, 6], ...more];
const rings = (sparks, ...layers) => ({ ...ringDesign('', sparks, layers), deep: true });

/** `spec` is a starter's id, a design or a list of boxes. `swap` turns one material into another first. */
async function shot(spec, swap = {}, options = {}) {
  const from = typeof spec === 'string' ? PRESETS.find((p) => p.id === spec).design : Array.isArray(spec) ? emptyDesign() : spec;
  const design = { ...from, cells: from.cells.slice() };
  if (Array.isArray(spec)) for (const [material, x, y, w, h] of spec) {
    design.cells.forEach((_, i) => {
      const u = (i % 256) - 127.5 - x;
      const v = Math.floor(i / 256) - 127.5 - y;
      if (u >= 0 && u < w && v >= 0 && v < h) design.cells[i] = MAT[material];
    });
  }
  for (const [a, b] of Object.entries(swap)) design.cells.forEach((id, i) => { if (id === MAT[a]) design.cells[i] = MAT[b]; });
  const r = await play(design, options);
  if (!r.readings.every((x) => Object.values(x).every(Number.isFinite))) throw new Error('A reading is not a number.');
  return { ...r, most: (key) => r.readings.reduce((n, x) => Math.max(n, x[key] ?? 0), 0), least: (key) => r.readings.reduce((n, x) => Math.min(n, x[key] ?? 1), 1),
    chain: r.readings.reduce((n, x) => Math.max(n, x.chain), 0) };
}

/** Fires a set-up twice, once with the thing that wakes it swapped for something idle. */
async function wakes(name, spec, swap, by) {
  const [on, off] = await Promise.all([shot(spec), shot(spec, swap)]);
  check(`${by} wakes ${name} core, and nothing else here does`, on.most(name) > 0.5 && on.score > 5 && off.most(name) < 0.05 && off.score < 0.1, `${f(on.score)} and ${f(off.score)}`);
}
async function lights(name, spec, swap, by) {
  const [on, off] = await Promise.all([shot(spec), shot(spec, swap)]);
  check(`${name} fuel burns with ${by} and not without`, on.fuelShare > 0.1 && off.fuelShare < 0.01, `${f(on.fuelShare)} and ${f(off.fuelShare)}`);
}

const kiln = circuit('tinder', ['smoulder', -14, 3, 28, 8], ['ember', -14, 11, 28, 14]);
const lamp = circuit('filament', ['gleam', -12, 3, 24, 10]);

const tests = {
  dawn: () => wakes('dawn', 'daybreak', { filament: 'copper' }, 'light'),
  storm: () => wakes('storm', 'thunderhead', { jar: 'shell' }, 'current'),
  choir: () => wakes('choir', 'loft', { bell: 'shell' }, 'the hum'),
  bloom: () => wakes('bloom', 'spring', { puffball: 'foam' }, 'a cloud of spores'),
  async ember() {
    const [on, off] = await Promise.all([shot(kiln), shot(kiln, { jar: 'shell' })]);
    check('warmth wakes ember core and raises its chain', on.most('ember') > 0.2 && on.chain > off.chain + 0.05 && off.most('ember') < 0.05, `${f(on.most('ember'))} awake, chain ${f(off.chain)} to ${f(on.chain)}`);
  },
  async frost() {
    const [frost, core] = await Promise.all(['frost', 'core'].map((m) => shot(rings(16, [m, 10], ['shell', 6], ['charge', 32]))));
    check('frost core works where core is too thin', frost.score > 5 && core.score < 0.5 * frost.score, `${f(frost.score)} and ${f(core.score)}`);
    check('its own heat sends it to sleep', frost.least('frost') < 0.7, f(frost.least('frost')));
  },
  async crystal() {
    const [even, rough] = await Promise.all([16, 1].map((sparks) => shot(rings(sparks, ['crystal', 12], ['shell', 6], ['charge', 32]))));
    check('crystal core wants an even squeeze', even.score > 10 && rough.score < 0.3 * even.score, `${f(even.score)} and ${f(rough.score)}`);
    check('cracks send it to sleep for good', even.readings.at(-1).crystal < 0.5, f(even.readings.at(-1).crystal));
  },
  hymn: () => lights('hymn', 'evensong', { bell: 'shell' }, 'a loud hum'),
  thunder: () => lights('thunder', circuit('thunder'), { jar: 'shell' }, 'current'),
  fog: () => lights('fog', circuit('tinder', ['tar', -14, 3, 28, 10], ['ice', -14, 13, 9, 12], ['fog', -5, 13, 10, 12], ['ice', 5, 13, 9, 12]), { ice: 'rubber' }, 'damp'),
  async gleam() {
    await lights('gleam', lamp, { filament: 'copper' }, 'light');
    const plain = await shot(lamp, { gleam: 'fuel' });
    check('plain fuel does not light there', plain.fuelShare < 0.01, f(plain.fuelShare));
  },
  async smoulder() {
    const r = await shot(circuit('tinder', ['smoulder', -10, 3, 20, 12]));
    const at = (share) => r.readings.find((x) => x.fuelBurned >= share * r.readings.at(-1).fuelBurned)?.time;
    check('smoulder fuel burns slowly, with no squeeze', r.fuelShare > 0.5 && at(0.9) - at(0.1) > 20, `${f(r.fuelShare)} over ${f(at(0.9) - at(0.1))}`);
  },
  async repeats() {
    const [one, two] = await Promise.all([4, 64].map((batch) => shot(circuit('thunder'), {}, { batch, again: true })));
    check('speed does not change a shot with them', one.print === two.print, one.print);
  },
};

const names = Object.keys(tests).filter((name) => !only.length || only.includes(name));
await Promise.all(names.map((name) => tests[name]().catch((error) => check(`${name} ran to the end`, false, error.stack))));
await end();
