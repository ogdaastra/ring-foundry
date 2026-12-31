// Fires designs for every mission that needs a shot, and for a few orders. Every starting board must
// fail, and the solutions in test/solutions.mjs must meet the goals and then the extra. It also earns
// every citation a shot can earn. test/missions.mjs draws the first chapter's solutions with the mouse.
// Add mission ids or order numbers to fire only those, or a share of the work such as 1/3.
import { open, weigh } from './shots.mjs';
import { CITED, SOLUTIONS, build, nudged, rings } from './solutions.mjs';

const { game, shot, check, end } = await open();
const { MISSIONS, CITATIONS, orderById, passes } = game;
const ORDERS = ['order-7', 'order-1963', 'order-2026-12-31', 'order-5150', 'order-808', 'order-2027-01-01'];
const find = (id) => MISSIONS.find((m) => m.id === id) ?? orderById(id);

/** Fires a design at the detail missions use, and judges it with the mission's own goals. */
async function fire(m, design) {
  const s = await shot(design);
  const facts = { design, rest: s.rest, shot: s };
  const show = (g) => `${g.text}: ${g.read(facts)?.toFixed(g.places ?? 0)}`;
  return { met: m.goals.every((g) => passes(g, facts)), extra: passes(m.extra, facts), detail: [...m.goals, m.extra].map(show).join(', ') };
}

const jobs = [];
const add = (design, run) => jobs.push({ size: design ? weigh(design) : 0, run });

function mission(id) {
  const m = find(id);
  add(m.start, async () => {
    // A board that breaks a rule before it is fired fails whatever the shot does.
    const broken = m.goals.find((g) => passes(g, { design: m.start }) === false);
    const start = broken ? { met: false, detail: `${broken.text}: ${broken.read({ design: m.start })}` } : await fire(m, m.start);
    check(`${id} fails as it starts`, !start.met, start.detail);
  });
  if (SOLUTIONS[id]) {
    const from = SOLUTIONS[id].onStart ? m.start : undefined;
    for (const [kind, name] of [['pass', 'can be passed'], ['extra', 'has a reachable extra']]) {
      const design = build(game, SOLUTIONS[id][kind], from);
      add(design, async () => {
        const r = await fire(m, design);
        check(`${id} ${name}`, r.met && (kind === 'pass' || r.extra), r.detail);
      });
    }
    return;
  }
  const { sparks, layers } = m.answer;
  add(build(game, rings(sparks, ...layers)), async () => {
    // Scores differ by a few percent from one graphics device to the next, and the extra goal asks for
    // 98% of what the archive's design scored on another. So a design one or two cells away may be needed.
    let r;
    for (const near of nudged(layers)) {
      r = await fire(m, build(game, rings(sparks, ...near)));
      if (r.met && r.extra) { check(`${id} can be filled, with its extra`, true, `${r.detail}${near === layers ? '' : `, with ${near.join(' ').replaceAll(',', ' ')}`}`); return; }
    }
    check(`${id} can be filled, with its extra`, false, r.detail);
  });
}

function citation(id) {
  const design = build(game, CITED[id]);
  add(design, async () => {
    const s = await shot(design);
    check(`citation-${id} can be earned`, CITATIONS.find((c) => c.id === id).shot({ design, rest: s.rest, shot: s }),
      `score ${s.score.toFixed(1)}, core ${s.coreShare.toFixed(3)}, fuel ${s.fuelShare.toFixed(2)}, squeeze ${Math.max(...s.readings.map((r) => r.squeeze)).toFixed(2)}`);
  });
}

const later = MISSIONS.slice(1).map((m) => m.id); // The first is passed without firing.
check('every mission has a solution', later.every((id) => SOLUTIONS[id]), later.filter((id) => !SOLUTIONS[id]).join(' '));
const cited = CITATIONS.filter((c) => c.shot).map((c) => c.id);
check('every citation for a shot has a shot', cited.every((id) => CITED[id]), cited.filter((id) => !CITED[id]).join(' '));

const args = process.argv.slice(2);
const share = args[0]?.match(/^(\d+)\/(\d+)$/);
if (args.length && !share) for (const id of args) { if (id.startsWith('citation-')) citation(id.slice(9)); else mission(/^[\d-]+$/.test(id) ? `order-${id}` : id); }
else {
  for (const id of [...later.filter((id) => SOLUTIONS[id]), ...ORDERS]) mission(id);
  for (const id of cited.filter((id) => CITED[id])) citation(id);
}
// Each share takes the biggest job left whenever it has the least to do, so they finish together.
let mine = jobs;
if (share) {
  const loads = Array.from({ length: +share[2] }, () => ({ size: 0, jobs: [] }));
  for (const job of [...jobs].sort((a, b) => b.size - a.size)) {
    const least = loads.reduce((a, b) => (b.size < a.size ? b : a));
    least.jobs.push(job);
    least.size += job.size;
  }
  mine = loads[+share[1] - 1].jobs;
}
await Promise.all(mine.map(({ run }) => run().catch((error) => check('the test ran to the end', false, error.stack))));
await end();
