// Plays small set-ups and checks that each deep material keeps its promise, and that
// the deep rules leave older designs alone. Add names to run only those: node test/deep.mjs fuse iron
import { open } from './shots.mjs';

const only = process.argv.slice(2);
const { game, shot: play, check, end } = await open();

/** A jar and a stake joined by copper, with `middle` filling the gap between x = -10 and 10. */
const circuit = (middle, ...more) => ({ paint: [['jar', 'box', -60, -8, 14, 16], ['copper', 'box', -46, -3, 36, 6], ['copper', 'box', 10, -3, 36, 6], ['stake', 'box', 46, -8, 14, 16],
  ...(middle ? [[middle, 'box', -10, -3, 20, 6]] : []), ...more] });
const bang = (material) => ({ sparks: [[0, 0]], paint: [['charge', 'disc', 0, 0, 13], [material, 'box', 26, -14, 6, 28]] });
const f = (x) => x.toFixed(2);

const tests = {
  async solids(shot) {
    const [glass, iron, rubber] = await Promise.all([shot(bang('glass')), shot(bang('iron')), shot(bang('rubber'))]);
    check('a bang shatters glass and neither iron nor rubber', glass.cracked > 0.3 && iron.cracked === 0 && rubber.cracked === 0, f(glass.cracked));
  },
  async brick(shot) {
    // A glowing filament makes no gas, so the only way to the ice is through the wall.
    const wall = (material) => shot(circuit('filament', [material, 'box', -8, 3, 16, 4], ['ice', 'box', -8, 7, 16, 6]));
    const [brick, copper] = await Promise.all([wall('brick'), wall('copper')]);
    check('brick keeps heat from ice that copper lets through', brick.ice < 0.2 * copper.ice && copper.ice > 0.1, `${f(brick.ice)} and ${f(copper.ice)}`);
  },
  async filament(shot) {
    const [lit, broken, loose] = await Promise.all([shot(circuit('filament')), shot(circuit(null)), shot(circuit('filament', ['void', 'box', 46, -8, 14, 16]))]);
    check('filament glows in a whole circuit', lit.filament > 0.5 && lit.light > 1, f(lit.filament));
    check('a gap stops the current', broken.flowAt40 < 0.1 * lit.flowAt40, `${f(broken.flowAt40)} and ${f(lit.flowAt40)}`);
    check('so does a missing stake', loose.filamentAt80 < 0.1, f(loose.filamentAt80));
  },
  async fuse(shot) {
    const thin = { paint: [['jar', 'box', -40, -20, 26, 40], ['fuse', 'box', -14, -2, 8, 4], ['stake', 'box', -6, -20, 26, 40]] };
    const [calm, much] = await Promise.all([shot(circuit('fuse')), shot(thin)]);
    check('a fuse carries a little current and breaks under a lot', calm.fuse < 0.3 && much.fuse > 0.6, `${f(calm.fuse)} and ${f(much.fuse)}`);
  },
  async salt(shot) {
    const [dry, wet] = await Promise.all([shot(circuit('salt')), shot(circuit('salt', ['water', 'box', -10, 4, 20, 8], ['water', 'box', -10, -12, 20, 8]))]);
    check('damp salt carries current and dry salt does not', dry.salt < 0.05 && wet.salt > 0.2 && wet.flowAt80 > 3 * dry.flowAt80, `${f(dry.flowAt80)} and ${f(wet.flowAt80)}`);
  },
  async suncloth(shot) {
    const r = await shot('relay');
    check('light crosses a gap as current, and a live coil pulls iron in', r.suncloth > 0.3 && r.ironPulled > 4, `${f(r.suncloth)}, iron moved ${f(r.ironPulled)} cells`);
  },
  async thrown(shot) {
    // A closed box with a channel out of it. The block starts at rest and touches nothing but gas.
    const channel = (behind) => shot({ sparks: [[-66, 0]], paint: [['shell', 'box', -84, -22, 100, 44], ['void', 'box', -70, -9, 90, 18], [behind, 'box', -70, -9, 14, 18], ['iron', 'box', -55, -8, 12, 16]] });
    const [pushed, still] = await Promise.all([channel('charge'), channel('foam')]);
    check('charge throws a loose piece down a channel', pushed.ironPulled > 5 && Math.abs(still.ironPulled) < 1, `${f(pushed.ironPulled)} and ${f(still.ironPulled)} cells`);
  },
  async bits() {
    // One piece of core that takes off, and small bits of core that are too small to.
    const spots = [[0, 0, 20], [0, 42, 5], [-70, -60, 5]];
    const design = { ...game.emptyDesign(), deep: true };
    design.cells = design.cells.map((_, i) => (spots.some(([x, y, r]) => Math.hypot((i % 256) - 127.5 - x, Math.floor(i / 256) - 127.5 - y) < r) ? game.MAT.core : 0));
    const r = await play(design, { look: { spots: spots.map(([x, y, r]) => [x, y, r + 1]) } });
    check('each piece of core has its own chain at rest', r.pieces.length === 3 && Math.abs(r.pieces[0] - r.rest) < 0.01 && r.rest > 1 && r.pieces[1] < 0.5, r.pieces.map(f).join(', '));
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
    const [grown, dark, dry] = await Promise.all([shot('greenhouse'), shot('greenhouse', 'iron', ['filament']), shot('greenhouse', 'iron', ['water'])]);
    check('moss needs both light and damp', grown.moss > 0.3 && dark.moss < 0.4 * grown.moss && dry.moss < 0.4 * grown.moss, `${f(grown.moss)}, ${f(dark.moss)} in the dark, ${f(dry.moss)} when dry`);
  },
  async bakery(shot) {
    const [risen, flat] = await Promise.all([shot('bakery'), shot('bakery', 'iron', ['puffball'])]);
    check('puffballs burst and their spores raise yeast', risen.puffball > 0.8 && risen.yeast > 0.2 && flat.yeast < 0.3 * risen.yeast, `${f(risen.yeast)} and ${f(flat.yeast)}`);
  },
  async cellar(shot) {
    const [guarded, bare] = await Promise.all([shot('cellar'), shot('cellar', 'iron', ['chalk'])]);
    check('vinegar rusts iron, and chalk drinks the fumes', bare.iron > guarded.iron && guarded.iron > 0.1 && guarded.chalk > 0.5, `${f(guarded.iron)} with chalk and ${f(bare.iron)} without`);
    const wire = await shot({ paint: [['vinegar', 'disc', 0, 0, 10], ['copper', 'box', 10, -8, 5, 16]] });
    check('very sour air spoils copper', wire.copper > 0.1, f(wire.copper));
  },
  async witness(shot) {
    const [seen, dud] = await Promise.all([shot('observer'), shot('observer', 'iron', ['core'])]);
    check('the witness switches on only when a chain passes', seen.witness > 0.8 && seen.filament > 0.5 && dud.witness < 0.05, `${f(seen.witness)} and ${f(dud.witness)}`);
  },
  async older(shot) {
    const [plain, deep] = await Promise.all([shot('even'), shot({ id: 'even', deep: true })]);
    check('designs without the deep rules skip them', !plain.isDeep && plain.cracked === 0);
    check('the old recipes still work with them', deep.isDeep && Math.abs(deep.score / plain.score - 1) < 0.15, `${plain.score.toFixed(1)} and ${deep.score.toFixed(1)}`);
  },
  async repeats(shot) {
    const [one, two] = await Promise.all([4, 64].map((batch) => shot('relay', 'iron', [], batch)));
    check('speed does not change a deep shot', one.print === two.print, one.print);
  },
};

/** `spec` is a starter's id or shapes. `watched` is the material whose way to the middle is measured, and `gone` is taken off a starter. */
async function shot(spec, watched = 'iron', gone = [], batch) {
  const { MAT, PRESETS, emptyDesign } = game;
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
  const r = await play(design, { ...(batch ? { batch, again: true } : {}), look: { watch: MAT[watched] } });
  if (!r.readings.every((x) => Object.values(x).every(Number.isFinite))) throw new Error('A reading is not a number.');
  const near = (t) => r.readings.findLast((x) => x.time <= t);
  const most = {};
  for (const x of r.readings) for (const k in x) most[k] = Math.max(most[k] ?? 0, x[k]);
  // A loose piece can fly on past the middle, so what counts is the nearest it came.
  return { cracked: 0, ...most, score: r.score, isDeep: r.isDeep, print: r.print, ironPulled: r.start - r.nearest,
    flowAt40: near(40).flow ?? 0, flowAt80: near(80).flow ?? 0, filamentAt80: near(80).filament ?? 0 };
}

const names = Object.keys(tests).filter((name) => !only.length || only.includes(name));
await Promise.all(names.map((name) => tests[name](shot).catch((error) => check(`${name} ran to the end`, false, error.stack))));
await end();
