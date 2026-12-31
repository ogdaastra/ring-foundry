// Fires a design for every mission after the first chapter, and for a few orders. Every starting
// board must fail, and the solutions in test/solutions.mjs must meet the goals and then the extra.
// It also earns every citation a shot can earn.
// Add mission ids or order numbers to fire only those, or a share of the work such as 1/3.
import { CITED, SOLUTIONS, build, rings } from './solutions.mjs';
import { serve } from './serve.mjs';

const { browser, url, check, watch, end } = await serve();
const ORDERS = ['order-7', 'order-1963', 'order-2026-12-31', 'order-5150', 'order-808', 'order-2027-01-01'];
try {
  const page = await browser.newPage();
  const problems = watch(page);
  await page.goto(`${url}#lab`);
  await page.evaluate(`window.build = ${build}`);
  const missions = await page.evaluate(async () => {
    window.sim = await window.ringFoundry.Simulator.create();
    return window.ringFoundry.MISSIONS.map((m) => m.id);
  });
  const later = missions.slice(5);
  check('every mission has a solution', later.every((id) => SOLUTIONS[id]), later.filter((id) => !SOLUTIONS[id]).join(' '));

  const cited = await page.evaluate(() => window.ringFoundry.CITATIONS.filter((c) => c.shot).map((c) => c.id));
  check('every citation for a shot has a shot', cited.every((id) => CITED[id]), cited.filter((id) => !CITED[id]).join(' '));

  let ids = [...later.filter((id) => SOLUTIONS[id]), ...ORDERS, ...cited.map((id) => `citation-${id}`)];
  const [arg] = process.argv.slice(2);
  const share = arg?.match(/^(\d+)\/(\d+)$/);
  if (share) ids = ids.filter((_, i) => i % +share[2] === +share[1] - 1);
  else if (arg) ids = process.argv.slice(2).map((x) => (/^[\d-]+$/.test(x) ? `order-${x}` : x));

  /** Fires a design at the detail missions use, and judges it with the mission's own goals. */
  const fire = (id, moves) => page.evaluate(async ([id, moves]) => {
    const { MISSIONS, orderById, passes } = window.ringFoundry;
    const m = MISSIONS.find((x) => x.id === id) ?? orderById(id);
    const design = moves ? window.build(moves) : m.start;
    const shot = await window.sim.runToEnd(design, 'medium');
    const facts = { design, rest: shot.rest, shot };
    const show = (g) => `${g.text}: ${g.read(facts)?.toFixed(g.places ?? 0)}`;
    return { met: m.goals.every((g) => passes(g, facts)), extra: passes(m.extra, facts), detail: [...m.goals, m.extra].map(show).join(', ') };
  }, [id, moves]);

  for (const id of ids) {
    if (id.startsWith('citation-')) {
      const name = id.slice('citation-'.length);
      const earned = await page.evaluate(async ([name, moves]) => {
        const design = window.build(moves);
        const shot = await window.sim.runToEnd(design, 'medium');
        return { ok: window.ringFoundry.CITATIONS.find((c) => c.id === name).shot({ design, rest: shot.rest, shot }), detail: `score ${shot.score.toFixed(1)}, core ${shot.coreShare.toFixed(3)}, fuel ${shot.fuelShare.toFixed(2)}, squeeze ${Math.max(...shot.readings.map((r) => r.squeeze)).toFixed(2)}` };
      }, [name, CITED[name]]);
      check(`${id} can be earned`, earned.ok, earned.detail);
      continue;
    }
    const start = await fire(id);
    check(`${id} fails as it starts`, !start.met, start.detail);
    if (SOLUTIONS[id]) {
      const pass = await fire(id, SOLUTIONS[id].pass);
      check(`${id} can be passed`, pass.met, pass.detail);
      const extra = await fire(id, SOLUTIONS[id].extra);
      check(`${id} has a reachable extra`, extra.met && extra.extra, extra.detail);
    } else {
      const row = await page.evaluate((id) => window.ringFoundry.orderById(id).answer, id);
      const extra = await fire(id, rings(row.sparks, ...row.layers));
      check(`${id} can be filled, with its extra`, extra.met && extra.extra, extra.detail);
    }
  }
  check('no page errors', problems.length === 0, problems.join('; '));
} catch (error) {
  check('the test ran to the end', false, error.stack);
}
await end();
