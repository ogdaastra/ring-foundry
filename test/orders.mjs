// Fires every design behind the orders again and rewrites src/missions/orders-data.ts.
// Run it after a material changes. Needs `npm run build` first. It takes about ten minutes.
import { readFile, writeFile } from 'node:fs/promises';
import { build, rings } from './solutions.mjs';
import { serve } from './serve.mjs';

const file = new URL('../src/missions/orders-data.ts', import.meta.url);
const old = await readFile(file, 'utf8');
const recipes = [...old.matchAll(/sparks: (\d+), layers: (\[\[.*?\]\])/g)].map(([, sparks, layers]) => ({ sparks: +sparks, layers: JSON.parse(layers.replaceAll("'", '"')) }));
const { browser, url, end } = await serve();
const page = await browser.newPage();
await page.goto(`${url}#lab`);
await page.evaluate(`window.build = ${build}`);
await page.evaluate(async () => { window.sim = await window.ringFoundry.Simulator.create(); });
const rows = [];
for (const { sparks, layers } of recipes) {
  const r = await page.evaluate(async (moves) => {
    const design = window.build(moves);
    const { rest, score } = await window.sim.runToEnd(design, 'medium');
    return { rest: +rest.toFixed(2), score: +score.toFixed(1), ...window.ringFoundry.measure(design) };
  }, rings(sparks, ...layers));
  const words = JSON.stringify(layers).replaceAll('"', "'").replaceAll(',', ', ');
  rows.push(`  { sparks: ${sparks}, layers: ${words}, rest: ${r.rest}, score: ${r.score}, cost: ${r.cost}, weight: ${r.weight}, reach: ${r.reach}, core: ${r.core} },`);
  console.log(rows.at(-1));
}
await writeFile(file, `${old.slice(0, old.indexOf('= [\n') + 4)}${rows.join('\n')}\n];\n`);
await end();
