// Plays small set-ups and checks that each hum material keeps its promise.
// Add names to run only those: node test/hum.mjs lens wax
import { open } from './shots.mjs';

const only = process.argv.slice(2);
const { game, shot: play, check, knows, end } = await open();

/** A bell on the left struck by its own charge, and a lantern on the right. */
const far = (...more) => ({ sparks: [[-70, 0]], paint: [['bell', 'disc', -50, 0, 6], ['charge', 'box', -72, -8, 14, 16], ['lantern', 'disc', 45, 0, 6], ...more] });
const tube = (...more) => ({ sparks: [[-70, 0]], paint: [['echo', 'box', -40, -16, 80, 4], ['echo', 'box', -40, 12, 80, 4], ['bell', 'disc', -50, 0, 6], ['charge', 'box', -72, -8, 14, 16], ['lantern', 'disc', 30, 0, 6], ...more] });

const tests = {
  async distance(shot) {
    const plain = await shot(far());
    check('a lone bell is too quiet for a far lantern', plain.ringing > 0.3 && plain.bestGlow < 0.1, `heard ${plain.heard.toFixed(2)}`);
  },
  async lens(shot) {
    const r = await shot(far(['lens', 'disc', 10, 0, 18]));
    check('a round lens gathers the hum', r.bestGlow > 0.3, `glow ${r.bestGlow.toFixed(2)}`);
  },
  async echo(shot) {
    const r = await shot(tube());
    check('echo walls carry the hum', r.bestGlow > 0.8, `glow ${r.bestGlow.toFixed(2)}`);
  },
  async hush(shot) {
    const r = await shot(tube(['hush', 'box', -10, -12, 6, 24]));
    check('hush soaks the hum up', r.bestGlow < 0.1, `glow ${r.bestGlow.toFixed(2)}`);
  },
  async wax(shot) {
    const r = await shot(tube(['wax', 'box', -10, -12, 6, 24]));
    check('cold wax turns the hum back', r.bestGlow < 0.1 && r.melted < 0.1, `glow ${r.bestGlow.toFixed(2)}`);
    const door = await shot('door');
    check('wax next to loud bells melts and lets the hum in later', door.melted > 0.8 && door.bestGlow > 0.8 && door.litAt > 45, `lit at ${door.litAt.toFixed(0)}`);
  },
  async clay(shot) {
    const r = await shot(tube(['clay', 'box', -10, -12, 6, 24]));
    check('clay sets and closes behind the first of the hum', r.set > 0.2 && r.bestGlow > 0.1 && r.bestGlow < 0.8, `set ${r.set.toFixed(2)}, glow ${r.bestGlow.toFixed(2)}`);
  },
  async lode(shot) {
    const r = await shot('home');
    check('lodestone meets in the middle and rings the bell', r.ringing > 0.3 && r.bestGlow > 0.4, `ringing ${r.ringing.toFixed(2)}, glow ${r.bestGlow.toFixed(2)}`);
  },
  async gallery(shot) {
    const r = await shot('gallery');
    check('an oval room gathers the hum at its far spot', r.bestGlow > 0.8, `glow ${r.bestGlow.toFixed(2)}`);
    const moved = await shot('gallery', 'medium', undefined, [0, 30]);
    check('and nowhere else', moved.bestGlow < 0.3, `glow ${moved.bestGlow.toFixed(2)}`);
  },
  async beacon(shot) {
    const lit = await shot('beacon');
    check('a lit lantern lets the chain through', lit.score > 20 && lit.bestGlow > 0.9, `score ${lit.score.toFixed(1)}`);
    const deaf = await shot({ rings: [['core', 14], ['lantern', 3], ['shell', 8], ['charge', 38]], count: 16 });
    check('a dark one holds it back', deaf.bestGlow === 0 && deaf.score < lit.score / 2, `score ${deaf.score.toFixed(1)}`);
  },
  async repeats(shot) {
    // Once proven for this version of the simulation, a new shot is held against the remembered one.
    const runs = await Promise.all((proven ? [undefined, 5] : [32, 32, 5]).map((batch) => shot('door', 'medium', batch)));
    check('repeats match exactly at any speed', new Set(runs.map((r) => r.print)).size === 1, runs[0].print);
    const [medium, high] = await Promise.all([shot('lamp'), shot('lamp', 'high')]);
    check('detail level barely changes the light', Math.abs(medium.bestGlow - high.bestGlow) < 0.1, `${medium.bestGlow.toFixed(2)} and ${high.bestGlow.toFixed(2)}`);
  },
};

/** `spec` is a starter's id, rings, or shapes. `move` puts a starter's lantern somewhere else. */
async function shot(spec, quality = 'medium', batch, move) {
  const { MAT, BOARD, PRESETS, ringDesign } = game;
  let design;
  let paint = spec.paint ?? [];
  if (typeof spec === 'string') {
    const found = PRESETS.find((p) => p.id === spec).design;
    design = { ...found, cells: found.cells.slice() };
    if (move) { design.cells.forEach((c, i) => { if (c === MAT.lantern) design.cells[i] = 0; }); paint = [['lantern', 'disc', ...move, 5]]; }
  } else {
    design = ringDesign('test', spec.count ?? 0, spec.rings ?? []);
    design.sparks.push(...(spec.sparks ?? []).map(([x, y]) => [128 + x, 128 + y]));
  }
  for (const [name, shape, x, y, a, b] of paint) {
    design.cells.forEach((_, i) => {
      const u = (i % BOARD) + 0.5 - 128;
      const v = Math.floor(i / BOARD) + 0.5 - 128;
      if (Math.hypot(u, v) < 92 && (shape === 'disc' ? Math.hypot(u - x, v - y) < a : u >= x && u < x + a && v >= y && v < y + b)) design.cells[i] = MAT[name];
    });
  }
  const r = await play(design, batch ? { quality, batch, again: true } : { quality });
  const most = (field) => Math.max(...r.readings.map((x) => x[field]));
  if (!r.readings.every((x) => Object.values(x).every(Number.isFinite))) throw new Error('A reading is not a number.');
  return { score: r.score, bestGlow: r.bestGlow, litAt: r.readings.find((x) => x.glow > 0.5)?.time ?? Infinity, print: r.print,
    melted: most('melted'), set: most('set'), ringing: most('ringing'), heard: most('heard') };
}

const proven = knows(game.PRESETS.find((p) => p.id === 'door').design);
const names = Object.keys(tests).filter((name) => !only.length || only.includes(name));
await Promise.all(names.map((name) => tests[name](shot).catch((error) => check(`${name} ran to the end`, false, error.stack))));
await end();
