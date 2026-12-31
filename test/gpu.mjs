// Runs real shots in Chrome and checks the promises the game depends on.
import { serve } from './serve.mjs';

const { browser, url, check, watch, end } = await serve();
try {
  const page = await browser.newPage();
  const problems = watch(page);
  await page.goto(`${url}#lab`);
  await page.evaluate(async () => { window.sim = await window.ringFoundry.Simulator.create(); });
  const shot = (id, quality = 'medium', batch = 32) => page.evaluate(async ([id, quality, batch]) => {
    const { design } = window.ringFoundry.PRESETS.find((p) => p.id === id);
    const r = await window.sim.runToEnd(design, quality, batch);
    return { score: r.score, fuel: r.fuelShare, rest: r.rest, squeeze: Math.max(...r.readings.map((x) => x.squeeze)), steps: r.steps, ms: Math.round(r.ms), print: await window.sim.fingerprint(),
      sane: r.readings.every((x) => Object.values(x).every(Number.isFinite)) };
  }, [id, quality, batch]);

  const results = {};
  for (const id of ['even', 'lopsided', 'mirror', 'heart', 'eager', 'soaked']) {
    const r = results[id] = await shot(id);
    check(`${id} runs`, r.sane && r.steps < 3000, `score ${r.score.toFixed(1)}, rest ${r.rest.toFixed(2)}, ${r.steps} steps, ${r.ms} ms`);
  }
  check('an even squeeze beats a lopsided one', results.even.score > 20 && results.lopsided.score < results.even.score / 5);
  check('the sponge stops the chain', results.soaked.score < 1);
  check('a smaller core with a mirror beats a bigger one without', results.mirror.score > results.even.score);
  check('fuel lights in the fuel heart', results.heart.fuel > 0.2);
  check('an oversized core starts early', results.eager.rest > 1 && results.eager.squeeze < 1.1);

  const repeats = [];
  for (let i = 0; i < 10; i++) repeats.push(await shot('even'));
  check('ten repeats match exactly', new Set(repeats.map((r) => r.print + r.score)).size === 1, repeats[0].print);
  // Batch size is what the speed setting changes.
  const slow = await shot('heart', 'medium', 1);
  const fast = await shot('heart', 'medium', 64);
  check('playback speed does not change the result', slow.print === fast.print && slow.score === fast.score, slow.print);
  const high = await shot('even', 'high');
  check('detail level changes the score by under 10%', Math.abs(high.score / results.even.score - 1) < 0.1, `${results.even.score.toFixed(1)} and ${high.score.toFixed(1)}`);
  check('no page errors', problems.length === 0, problems.join('; '));
} catch (error) {
  check('the test ran to the end', false, error.stack);
}
await end();
