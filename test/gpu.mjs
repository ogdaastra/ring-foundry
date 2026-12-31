// Runs real shots and checks the promises the game depends on.
import { open } from './shots.mjs';

const { game, shot, check, knows, end } = await open();
// Another simulator that spreads its work over several threads, so the order of the work changes too.
const spread = await open({ threads: 4 });
const design = (id) => game.PRESETS.find((p) => p.id === id).design;
const squeeze = (r) => Math.max(...r.readings.map((x) => x.squeeze));
// The full proof runs once for each version of the simulation. After that, new shots are held against the remembered one.
const proven = knows(design('even'));
const long = design(proven ? 'even' : 'heart');
try {
  const ids = ['even', 'lopsided', 'mirror', 'heart', 'eager', 'soaked'];
  const [first, repeats, slow, fast, high] = await Promise.all([
    Promise.all(ids.map((id) => shot(design(id)))),
    Promise.all(Array.from({ length: proven ? 1 : 6 }, () => shot(design('even'), { again: true }))),
    // Batch size is what the speed setting changes.
    shot(long, { batch: 1, again: true }),
    shot(long, { batch: 64, again: true }),
    shot(design('even'), { quality: 'high' }),
  ]);
  const results = Object.fromEntries(ids.map((id, i) => [id, first[i]]));
  for (const [id, r] of Object.entries(results)) {
    check(`${id} runs`, r.readings.every((x) => Object.values(x).every(Number.isFinite)) && r.steps < 3000, `score ${r.score.toFixed(1)}, rest ${r.rest.toFixed(2)}, ${r.steps} steps`);
  }
  check('an even squeeze beats a lopsided one', results.even.score > 20 && results.lopsided.score < results.even.score / 5);
  check('the sponge stops the chain', results.soaked.score < 1);
  check('a smaller core with a mirror beats a bigger one without', results.mirror.score > results.even.score);
  check('fuel lights in the fuel heart', results.heart.fuelShare > 0.2);
  check('an oversized core starts early', results.eager.rest > 1 && squeeze(results.eager) < 1.1);

  for (let i = 0; i < (proven ? 1 : 3); i++) repeats.push(await spread.shot(design('even'), { again: true }));
  check(`${repeats.length + 1} repeats match exactly, on one thread or several`, new Set([results.even, ...repeats].map((r) => r.print + r.score)).size === 1, repeats[0].print);
  check('playback speed does not change the result', slow.print === fast.print && slow.score === fast.score, slow.print);
  check('detail level changes the score by under 10%', Math.abs(high.score / results.even.score - 1) < 0.1, `${results.even.score.toFixed(1)} and ${high.score.toFixed(1)}`);
} catch (error) {
  check('the test ran to the end', false, error.stack);
}
await end();
