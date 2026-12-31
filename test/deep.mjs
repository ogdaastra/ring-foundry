// Plays small set-ups in Chrome and checks that each deep material keeps its promise, and that
// the deep rules leave older designs alone. Add names to run only those: node test/deep.mjs fuse iron
import { serve } from './serve.mjs';

const only = process.argv.slice(2);
const { browser, url, check, watch, end } = await serve();

/** A jar and a stake joined by copper, with `middle` filling the gap between x = -10 and 10. */
const circuit = (middle, ...more) => ({ paint: [['jar', 'box', -60, -8, 14, 16], ['copper', 'box', -46, -3, 36, 6], ['copper', 'box', 10, -3, 36, 6], ['stake', 'box', 46, -8, 14, 16],
  ...(middle ? [[middle, 'box', -10, -3, 20, 6]] : []), ...more] });
const bang = (material) => ({ sparks: [[0, 0]], paint: [['charge', 'disc', 0, 0, 13], [material, 'box', 26, -14, 6, 28]] });
/** Two shots at once would only slow each other down, so everything on a page runs in turn. */
const f = (x) => x.toFixed(2);

const tests = {
  async solids(shot) {
    const [glass, iron, rubber] = [await shot(bang('glass')), await shot(bang('iron')), await shot(bang('rubber'))];
    check('a bang shatters glass and neither iron nor rubber', glass.cracked > 0.3 && iron.cracked === 0 && rubber.cracked === 0, f(glass.cracked));
  },
  async brick(shot) {
    // A glowing filament makes no gas, so the only way to the ice is through the wall.
    const wall = (material) => shot(circuit('filament', [material, 'box', -8, 3, 16, 4], ['ice', 'box', -8, 7, 16, 6]));
    const [brick, copper] = [await wall('brick'), await wall('copper')];
    check('brick keeps heat from ice that copper lets through', brick.ice < 0.2 * copper.ice && copper.ice > 0.1, `${f(brick.ice)} and ${f(copper.ice)}`);
  },
  async filament(shot) {
    const [lit, broken, loose] = [await shot(circuit('filament')), await shot(circuit(null)), await shot(circuit('filament', ['void', 'box', 46, -8, 14, 16]))];
    check('filament glows in a whole circuit', lit.filament > 0.5 && lit.light > 1, f(lit.filament));
    check('a gap stops the current', broken.flowAt40 < 0.1 * lit.flowAt40, `${f(broken.flowAt40)} and ${f(lit.flowAt40)}`);
    check('so does a missing stake', loose.filamentAt80 < 0.1, f(loose.filamentAt80));
  },
  async fuse(shot) {
    const thin = { paint: [['jar', 'box', -40, -20, 26, 40], ['fuse', 'box', -14, -2, 8, 4], ['stake', 'box', -6, -20, 26, 40]] };
    const [calm, much] = [await shot(circuit('fuse')), await shot(thin)];
    check('a fuse carries a little current and breaks under a lot', calm.fuse < 0.3 && much.fuse > 0.6, `${f(calm.fuse)} and ${f(much.fuse)}`);
  },
  async salt(shot) {
    const [dry, wet] = [await shot(circuit('salt')), await shot(circuit('salt', ['water', 'box', -10, 4, 20, 8], ['water', 'box', -10, -12, 20, 8]))];
    check('damp salt carries current and dry salt does not', dry.salt < 0.05 && wet.salt > 0.2 && wet.flowAt80 > 3 * dry.flowAt80, `${f(dry.flowAt80)} and ${f(wet.flowAt80)}`);
  },
  async suncloth(shot) {
    const r = await shot('relay');
    check('light crosses a gap as current, and a live coil pulls iron in', r.suncloth > 0.3 && r.ironPulled > 4, `${f(r.suncloth)}, iron moved ${f(r.ironPulled)} cells`);
  },
  async thrown(shot) {
    // A closed box with a channel out of it. The block starts at rest and touches nothing but gas.
    const channel = (behind) => shot({ sparks: [[-66, 0]], paint: [['shell', 'box', -84, -22, 100, 44], ['void', 'box', -70, -9, 90, 18], [behind, 'box', -70, -9, 14, 18], ['iron', 'box', -55, -8, 12, 16]] });
    const [pushed, still] = [await channel('charge'), await channel('foam')];
    check('charge throws a loose piece down a channel', pushed.ironPulled > 5 && Math.abs(still.ironPulled) < 1, `${f(pushed.ironPulled)} and ${f(still.ironPulled)} cells`);
  },
  async bits(shot, page) {
    // One piece of core that takes off, and small bits of core that are too small to.
    const r = await page.evaluate(async () => {
      const { MAT, emptyDesign } = window.ringFoundry;
      const { sim } = window;
      const spots = [[0, 0, 20], [0, 42, 5], [-70, -60, 5]];
      const design = { ...emptyDesign(), deep: true };
      design.cells = design.cells.map((_, i) => (spots.some(([x, y, r]) => Math.hypot((i % 256) - 127.5 - x, Math.floor(i / 256) - 127.5 - y) < r) ? MAT.core : 0));
      sim.load(design, 'medium');
      const chain = await sim.chainAtRest();
      const pieces = await sim.chainOfPieces(design.cells);
      const read = async () => new Float32Array(await sim.readBuffer(sim.buffers.particles, sim.particleCount * 48));
      const start = await read();
      await sim.runToEnd(design, 'medium');
      const after = await read();
      const burned = spots.map(([x, y, r]) => { let sum = 0; for (let o = 0; o < start.length; o += 12) if (Math.hypot(start[o] - 128 - x, start[o + 1] - 128 - y) < r + 1) sum += after[o + 10]; return sum; });
      return { chain, pieces, burned };
    });
    check('each piece of core has its own chain at rest', r.pieces.length === 3 && Math.abs(r.pieces[0] - r.chain) < 0.01 && r.chain > 1 && r.pieces[1] < 0.5, r.pieces.map(f).join(', '));
    check('small bits stay quiet when the big piece goes', r.burned[0] > 1 && r.burned[1] < 0.01 && r.burned[2] < 0.01, r.burned.map((b) => b.toExponential(1)).join(', '));
  },
  async magnet(shot) {
    const r = await shot({ paint: [['magnet', 'disc', 0, 0, 8], ['iron', 'disc', -34, 0, 6], ['iron', 'disc', 34, 0, 6]] });
    const none = await shot({ paint: [['magnet', 'disc', 0, 0, 8], ['rubber', 'disc', -34, 0, 6], ['rubber', 'disc', 34, 0, 6]] }, 'rubber');
    check('a magnet pulls iron and not rubber', r.ironPulled > 6 && Math.abs(none.ironPulled) < 0.5, `${f(r.ironPulled)} and ${f(none.ironPulled)} cells`);
  },
  async fire(shot) {
    const r = await shot('slowburn');
    check('current lights tinder, which lights coal and tar, which melt ice', r.tinder > 0.8 && r.coal > 0.2 && r.tar > 0.1 && r.ice > 0.1, `${f(r.coal)} coal, ${f(r.tar)} tar, ${f(r.ice)} ice`);
    const kettle = await shot({ paint: [['jar', 'box', -50, -6, 14, 12], ['tinder', 'box', -36, -6, 12, 12], ['tar', 'box', -24, -12, 26, 24], ['stake', 'box', -36, 6, 12, 8], ['water', 'box', 2, -8, 5, 16], ['brick', 'box', 7, -16, 5, 32], ['brick', 'box', -24, -17, 36, 5], ['brick', 'box', -24, 12, 36, 5]] });
    check('burning tar boils water into damp', kettle.water > 0.1 && kettle.damp > 0.005, f(kettle.water));
  },
  async greenhouse(shot) {
    const [grown, dark, dry] = [await shot('greenhouse'), await shot('greenhouse', 'iron', ['filament']), await shot('greenhouse', 'iron', ['water'])];
    check('moss needs both light and damp', grown.moss > 0.3 && dark.moss < 0.4 * grown.moss && dry.moss < 0.4 * grown.moss, `${f(grown.moss)}, ${f(dark.moss)} in the dark, ${f(dry.moss)} when dry`);
  },
  async bakery(shot) {
    const [risen, flat] = [await shot('bakery'), await shot('bakery', 'iron', ['puffball'])];
    check('puffballs burst and their spores raise yeast', risen.puffball > 0.8 && risen.yeast > 0.2 && flat.yeast < 0.3 * risen.yeast, `${f(risen.yeast)} and ${f(flat.yeast)}`);
  },
  async cellar(shot) {
    const [guarded, bare] = [await shot('cellar'), await shot('cellar', 'iron', ['chalk'])];
    check('vinegar rusts iron, and chalk drinks the fumes', bare.iron > guarded.iron && guarded.iron > 0.1 && guarded.chalk > 0.5, `${f(guarded.iron)} with chalk and ${f(bare.iron)} without`);
    const wire = await shot({ paint: [['vinegar', 'disc', 0, 0, 10], ['copper', 'box', 10, -8, 5, 16]] });
    check('very sour air spoils copper', wire.copper > 0.1, f(wire.copper));
  },
  async witness(shot) {
    const [seen, dud] = [await shot('observer'), await shot('observer', 'iron', ['core'])];
    check('the witness switches on only when a chain passes', seen.witness > 0.8 && seen.filament > 0.5 && dud.witness < 0.05, `${f(seen.witness)} and ${f(dud.witness)}`);
  },
  async older(shot) {
    const [plain, deep] = [await shot('even'), await shot({ id: 'even', deep: true })];
    check('designs without the deep rules skip them', !plain.isDeep && plain.cracked === 0);
    check('the old recipes still work with them', deep.isDeep && Math.abs(deep.score / plain.score - 1) < 0.15, `${plain.score.toFixed(1)} and ${deep.score.toFixed(1)}`);
  },
  async repeats(shot, page) {
    const [one, two] = [await shot('relay', 'iron', [], 4), await shot('relay', 'iron', [], 64)];
    check('speed does not change a deep shot', one.print === two.print, one.print);
    const r = await page.evaluate(async () => {
      const { PRESETS, fx } = window.ringFoundry;
      const { sim } = window;
      const recorder = new fx.Recorder(sim, await fx.Air.create(sim));
      sim.load(PRESETS.find((p) => p.id === 'slowburn').design, 'low');
      await sim.chainAtRest();
      sim.fire();
      recorder.start();
      recorder.run(75);
      const first = await sim.fingerprint();
      recorder.run(75);
      const last = await sim.fingerprint();
      recorder.seek(75);
      const again = await sim.fingerprint();
      recorder.seek(150);
      return { first, last, again, end: await sim.fingerprint() };
    });
    check('a deep replay lands on the same particles', r.first === r.again && r.last === r.end && r.first !== r.last, r.last);
  },
};

async function open() {
  const page = await browser.newPage();
  const problems = watch(page);
  await page.goto(`${url}#lab`);
  await page.evaluate(async () => { window.sim = await window.ringFoundry.Simulator.create(); });
  /** `spec` is a starter's id or shapes. `watched` is the material whose way to the middle is measured, and `gone` is taken off a starter. */
  const shot = (spec, watched = 'iron', gone = [], batch = 32) => page.evaluate(async ([spec, watched, gone, batch]) => {
    const { MAT, PRESETS, emptyDesign } = window.ringFoundry;
    const { sim } = window;
    const name = typeof spec === 'string' ? spec : spec.id;
    const from = name ? PRESETS.find((p) => p.id === name).design : emptyDesign();
    const design = { ...from, cells: from.cells.slice(), sparks: [...from.sparks, ...(spec.sparks ?? []).map(([x, y]) => [128 + x, 128 + y])], ...(spec.deep ? { deep: true } : {}) };
    for (const m of gone) design.cells.forEach((c, i) => { if (c === MAT[m]) design.cells[i] = 0; });
    for (const [material, shape, x, y, a, b] of spec.paint ?? []) {
      design.cells.forEach((_, i) => {
        const u = (i % 256) + 0.5 - 128;
        const v = Math.floor(i / 256) + 0.5 - 128;
        if (Math.hypot(u, v) < 92 && (shape === 'disc' ? Math.hypot(u - x, v - y) < a : u >= x && u < x + a && v >= y && v < y + b)) design.cells[i] = MAT[material];
      });
    }
    /** Average distance of a material from the middle of the board. */
    const away = async () => {
      const all = new Float32Array(await sim.readBuffer(sim.buffers.particles, sim.particleCount * 48));
      const tags = new Uint32Array(all.buffer);
      let [n, sum] = [0, 0];
      for (let o = 0; o < all.length; o += 12) if ((tags[o + 11] & 255) === MAT[watched]) { n++; sum += Math.hypot(all[o] - 128, all[o + 1] - 128); }
      return n ? sum / n : 0;
    };
    sim.load(design, 'medium');
    const start = await away();
    await sim.chainAtRest();
    sim.fire();
    const readings = [];
    /** The nearest the watched material came to the middle. A loose piece can fly on past it. */
    let nearest = start;
    for (let done = false; !done;) {
      sim.encodeSteps(batch, false);
      const now = await sim.progress(readings.length);
      readings.push(...now.rows);
      nearest = Math.min(nearest, await away());
      done = now.done;
    }
    const r = { readings, score: sim.summarise(readings).score };
    if (!r.readings.every((x) => Object.values(x).every(Number.isFinite))) throw new Error('A reading is not a number.');
    const near = (t) => r.readings.findLast((x) => x.time <= t);
    const most = {};
    for (const x of r.readings) for (const k in x) most[k] = Math.max(most[k] ?? 0, x[k]);
    return { cracked: 0, ...most, score: r.score, isDeep: sim.isDeep, print: await sim.fingerprint(), ironPulled: start - nearest,
      flowAt40: near(40).flow ?? 0, flowAt80: near(80).flow ?? 0, filamentAt80: near(80).filament ?? 0 };
  }, [spec, watched, gone, batch]);
  return { page, shot, problems };
}

const queue = Object.keys(tests).filter((name) => !only.length || only.includes(name));
await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
  const { page, shot, problems } = await open();
  for (let name; (name = queue.shift());) {
    try { await tests[name](shot, page); } catch (error) { check(`${name} ran to the end`, false, error.stack); }
  }
  check('no page errors', problems.length === 0, problems.join('; '));
}));
await end();
