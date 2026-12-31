// Fires every design behind the orders again and rewrites src/missions/orders-data.ts.
// Run it after a material changes.
import { readFile, writeFile } from 'node:fs/promises';
import { open } from './shots.mjs';
import { build, rings } from './solutions.mjs';

const file = new URL('../src/missions/orders-data.ts', import.meta.url);
const old = await readFile(file, 'utf8');
const recipes = [...old.matchAll(/sparks: (\d+), layers: (\[\[.*?\]\])/g)].map(([, sparks, layers]) => ({ sparks: +sparks, layers: JSON.parse(layers.replaceAll("'", '"')) }));
const { game, shot, end } = await open();
const rows = await Promise.all(recipes.map(async ({ sparks, layers }) => {
  const design = build(game, rings(sparks, ...layers));
  const { rest, score } = await shot(design);
  const r = { rest: +rest.toFixed(2), score: +score.toFixed(1), ...game.measure(design) };
  const words = JSON.stringify(layers).replaceAll('"', "'").replaceAll(',', ', ');
  return `  { sparks: ${sparks}, layers: ${words}, rest: ${r.rest}, score: ${r.score}, cost: ${r.cost}, weight: ${r.weight}, reach: ${r.reach}, core: ${r.core} },`;
}));
console.log(rows.join('\n'));
await writeFile(file, `${old.slice(0, old.indexOf('= [\n') + 4)}${rows.join('\n')}\n];\n`);
await end();
