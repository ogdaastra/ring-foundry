import '@fontsource/saira-semi-condensed/latin-500.css';
import '@fontsource/saira-semi-condensed/latin-700.css';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/courier-prime/latin-700.css';
import './style.css';
import { MATERIALS, MATERIAL_NAMES, type MaterialName } from './sim/materials';
import { MAX_RADIUS, PARTICLES_PER_CELL, radiusOf, rasterise, scoreOf, type Design, type Quality } from './sim/board';
import { Simulator, TUNING, type Reading, type ViewMode } from './sim/sim';
import { PRESETS } from './presets';
import { explain } from './report';
import { Graph } from './ui/graph';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('board');
const fireButton = $<HTMLButtonElement>('fire');
const pauseButton = $<HTMLButtonElement>('pause');
const checkButton = $<HTMLButtonElement>('check');
const graphs = {
  chain: new Graph($('g-chain'), { colour: '#4fd1c5', min: 0, max: 1.5, line: 1 }),
  squeeze: new Graph($('g-squeeze'), { colour: '#c58be8', min: 0, max: 3 }),
  score: new Graph($('g-score'), { colour: '#ffb547', min: 0, max: 20 }),
};

type Mode = 'design' | 'shot' | 'done' | 'checking' | 'broken';
let mode: Mode = 'design';
let design: Design = structuredClone(PRESETS[0].design);
let quality: Quality = 'medium';
let sim: Simulator | null = null;
let context: GPUCanvasContext | null = null;
let settled: Promise<number> = Promise.resolve(0);
let rest = 0;
let readings: Reading[] = [];
let paused = false;
let owed = 0;
let inFlight = 0;
let reading = false;
let lastFrame = 0;
let dirty = true;
/** Bumped whenever the board is reloaded, so stale async work can tell. */
let round = 0;

const rgb = (name: MaterialName) => `rgb(${MATERIALS[name].colour.map((c) => Math.round(c * 255)).join(' ')})`;

function setMode(next: Mode) {
  mode = next;
  const over = radiusOf(design) > MAX_RADIUS;
  const busy = mode === 'shot' || mode === 'checking' || mode === 'broken';
  fireButton.textContent = mode === 'shot' ? 'Stop' : mode === 'done' ? 'Back to board' : 'Fire';
  fireButton.disabled = !sim || mode === 'checking' || mode === 'broken' || (mode === 'design' && (over || !design.layers.length));
  pauseButton.disabled = mode !== 'shot';
  pauseButton.textContent = paused ? 'Resume' : 'Pause';
  checkButton.disabled = !sim || busy || over || !design.layers.length;
  $<HTMLSelectElement>('quality').disabled = busy;
  for (const el of document.querySelectorAll<HTMLInputElement>('.bench button, .layers input, .layers select, #sparks')) el.disabled = busy;
}

function drawBench() {
  const presets = $('presets');
  presets.replaceChildren(...PRESETS.map((p) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = p.design.name;
    b.setAttribute('aria-pressed', String(p.design.name === design.name));
    b.onclick = () => { design = structuredClone(p.design); drawBench(); reload(); };
    return b;
  }));
  $('note').textContent = PRESETS.find((p) => p.design.name === design.name)?.note ?? 'Your own design.';
  const list = $('layers');
  list.replaceChildren(...design.layers.map((layer, i) => {
    const li = document.createElement('li');
    const chip = document.createElement('i');
    chip.style.background = rgb(layer.material);
    const pick = document.createElement('select');
    pick.setAttribute('aria-label', `Ring ${i + 1} material`);
    for (const name of MATERIAL_NAMES) pick.add(new Option(MATERIALS[name].label, name, false, name === layer.material));
    pick.title = MATERIALS[layer.material].hint;
    pick.onchange = () => { layer.material = pick.value as MaterialName; changed(true); };
    const slide = document.createElement('input');
    Object.assign(slide, { type: 'range', min: '1', max: '48', value: String(layer.thickness) });
    slide.setAttribute('aria-label', `Ring ${i + 1} thickness`);
    const out = document.createElement('output');
    out.textContent = String(layer.thickness);
    slide.oninput = () => { layer.thickness = +slide.value; out.textContent = slide.value; changed(false); };
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove ring ${i + 1}`);
    remove.onclick = () => { design.layers.splice(i, 1); changed(true); };
    li.append(chip, pick, slide, out, remove);
    return li;
  }));
  $<HTMLSelectElement>('sparks').value = String(design.sparks);
  $<HTMLSelectElement>('quality').value = quality;
  drawSize();
}

function drawSize() {
  const r = radiusOf(design);
  $('size').textContent = r > MAX_RADIUS ? `Too wide: ${r} of ${MAX_RADIUS}` : `${r} of ${MAX_RADIUS} from centre to edge`;
  $('size').classList.toggle('over', r > MAX_RADIUS);
}

function changed(redraw: boolean) {
  design.name = 'Custom';
  if (redraw) drawBench();
  else {
    drawSize();
    $('note').textContent = 'Your own design.';
    for (const b of $('presets').children) b.setAttribute('aria-pressed', 'false');
  }
  reload();
}

let queued = 0;
function reload() {
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(putOnBoard);
}

/** Lays the design out at rest and settles its resting chain reading. */
function putOnBoard() {
  if (!sim) return;
  round++;
  const mine = round;
  readings = [];
  paused = false;
  $('report').replaceChildren();
  sim.load(design, quality);
  setMode('design');
  dirty = true;
  $('squeeze').textContent = '1.00';
  $('score').textContent = '0.0';
  $('rest').textContent = 'Settling…';
  settled = sim.chainAtRest();
  settled.then((value) => {
    if (mine !== round || Number.isNaN(value)) return;
    rest = value;
    $('chain').textContent = value.toFixed(2);
    $('rest').textContent = value >= 1 ? 'Above 1 at rest: it will start early.' : 'At rest. It grows above 1.';
    dirty = true;
  }).catch(broke);
}

async function fire() {
  if (!sim) return;
  const mine = round;
  fireButton.disabled = true;
  await settled;
  if (mine !== round || mode !== 'design') return;
  for (const g of Object.values(graphs)) g.start();
  sim.fire();
  readings = [];
  $('rest').textContent = `It was ${rest.toFixed(2)} at rest.`;
  owed = 0;
  setMode('shot');
}

function finish() {
  if (!sim) return;
  const shot = sim.summarise(readings);
  const { verdict, why, tip } = explain(design, rasterise(design), rest, shot);
  const h = document.createElement('h3');
  h.textContent = `${verdict}. Score ${shot.score.toFixed(1)}`;
  const parts = [why, `Try this: ${tip}`].map((text) => {
    const p = document.createElement('p');
    p.textContent = text;
    return p;
  });
  $('report').replaceChildren(h, ...parts);
  setMode('done');
}

async function collect() {
  if (!sim || reading) return;
  reading = true;
  const mine = round;
  try {
    const p = await sim.progress(readings.length);
    if (!p || mine !== round || mode !== 'shot') return;
    readings.push(...p.rows);
    const score = (r: Reading) => scoreOf(r.coreBurned, r.fuelBurned, PARTICLES_PER_CELL[quality]);
    graphs.chain.add(p.rows.map((r) => [r.time, r.chain]));
    graphs.squeeze.add(p.rows.map((r) => [r.time, r.squeeze]));
    graphs.score.add(p.rows.map((r) => [r.time, score(r)]));
    const last = readings[readings.length - 1];
    if (last) {
      $('chain').textContent = last.chain.toFixed(2);
      $('squeeze').textContent = last.squeeze.toFixed(2);
      $('score').textContent = score(last).toFixed(1);
    }
    if (p.done) finish();
  } finally {
    reading = false;
  }
}

function frame(now: number) {
  requestAnimationFrame(frame);
  if (!sim || !context || mode === 'broken' || mode === 'checking') return;
  // Speed only changes how many steps run per second. It never changes a step.
  const elapsed = Math.min(now - lastFrame, 100) / 1000;
  lastFrame = now;
  if (mode === 'shot' && !paused && inFlight < 2) {
    owed += elapsed * 60 * +$<HTMLSelectElement>('speed').value;
    const steps = Math.min(Math.floor(owed), 16);
    if (steps > 0) {
      owed = Math.min(owed - steps, 4);
      sim.encodeSteps(steps);
      inFlight++;
      sim.device.queue.onSubmittedWorkDone().finally(() => { inFlight--; });
      collect().catch(broke);
      dirty = true;
    }
  }
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const size = Math.min(Math.round(canvas.clientWidth * ratio), sim.device.limits.maxTextureDimension2D);
  if (size > 0 && canvas.width !== size) { canvas.width = size; canvas.height = size; dirty = true; }
  if (!dirty || !size) return;
  dirty = false;
  const level = readings.length ? readings[readings.length - 1].level : -26;
  const haze = $<HTMLInputElement>('haze').checked ? 0.3 + 0.5 * Math.max(0, Math.min(1, (level + 26) / 26)) : 0;
  const zoom = 1.28;
  sim.draw(context.getCurrentTexture().createView(), $<HTMLSelectElement>('view').value as ViewMode, zoom, haze, $<HTMLInputElement>('soft').checked ? 0.55 : 1);
}

async function speedCheck() {
  if (!sim) return;
  const out = $('check-out');
  const runs = 10;
  round++;
  setMode('checking');
  const times: number[] = [];
  const scores = new Set<string>();
  const prints = new Set<string>();
  let steps = 0;
  try {
    for (let i = 0; i < runs; i++) {
      out.textContent = `Shot ${i + 1} of ${runs}…`;
      const r = await sim.runToEnd(design, quality);
      times.push(r.ms);
      scores.add(r.score.toFixed(6));
      prints.add(await sim.fingerprint());
      steps = r.steps;
    }
    times.sort((a, b) => a - b);
    const middle = (times[4] + times[5]) / 2;
    out.textContent = [
      `${design.name}, ${quality} detail, ${sim.particleCount.toLocaleString('en')} particles`,
      `${(middle / 1000).toFixed(2)} s for a typical shot (slowest ${(times[runs - 1] / 1000).toFixed(2)} s)`,
      `${Math.round(steps / (middle / 1000)).toLocaleString('en')} steps a second, and normal speed needs 60`,
      scores.size === 1 && prints.size === 1
        ? 'All ten shots matched exactly.'
        : `The shots did not match: ${scores.size} different scores, ${prints.size} different end states.`,
      `Graphics: ${sim.adapterName}`,
    ].join('\n');
  } catch (error) {
    out.textContent = 'The check stopped before it finished.';
    broke(error);
    return;
  }
  mode = 'design';
  putOnBoard();
}

function broke(error: unknown) {
  if (mode === 'broken') return;
  console.error(error);
  setMode('broken');
  const box = $('problem');
  box.hidden = false;
  box.textContent = 'The graphics device stopped answering. Your design is safe.\n';
  const again = document.createElement('button');
  again.type = 'button';
  again.textContent = 'Restart the board';
  again.onclick = () => start();
  box.append(again);
}

async function start() {
  const box = $('problem');
  try {
    sim = await Simulator.create();
    const mine = sim;
    mine.device.lost.then((info) => { if (sim === mine) broke(info.message); });
    context = sim.configure(canvas);
    box.hidden = true;
    mode = 'design';
    inFlight = 0;
    putOnBoard();
  } catch (error) {
    sim = null;
    box.hidden = false;
    box.textContent = `${error instanceof Error ? error.message : 'The simulation could not start.'}\n\nTry a current version of Chrome, Edge or Safari on a computer, with graphics acceleration turned on.`;
    setMode('broken');
  }
}

fireButton.onclick = () => {
  if (mode === 'design') fire().catch(broke);
  else if (mode === 'shot' || mode === 'done') putOnBoard();
};
pauseButton.onclick = () => { paused = !paused; setMode(mode); };
checkButton.onclick = () => { speedCheck(); };
$('add').onclick = () => { design.layers.push({ material: 'foam', thickness: 4 }); changed(true); };
$<HTMLSelectElement>('sparks').onchange = (e) => { design.sparks = +(e.target as HTMLSelectElement).value; changed(true); };
$<HTMLSelectElement>('quality').onchange = (e) => { quality = (e.target as HTMLSelectElement).value as Quality; reload(); };
for (const id of ['view', 'haze', 'soft']) $(id).onchange = () => { dirty = true; };
$<HTMLInputElement>('soft').checked = matchMedia('(prefers-reduced-motion: reduce)').matches;

// test/gpu.mjs opens the page at #lab and drives the simulator itself. Software
// graphics in headless Chrome cannot show a WebGPU canvas, so the board stays off there.
drawBench();
setMode('design');
if (location.hash !== '#lab') {
  start();
  requestAnimationFrame(frame);
}
Object.assign(window, { ringFoundry: { Simulator, PRESETS, TUNING, MATERIALS, current: () => sim } });
