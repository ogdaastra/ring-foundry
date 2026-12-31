import '@fontsource/national-park/latin-500.css';
import '@fontsource/national-park/latin-700.css';
import '@fontsource/courier-prime/latin-400.css';
import '@fontsource/courier-prime/latin-700.css';
import './style.css';
import { startConsole } from './console/console';
import { Countdown } from './console/countdown';
import { bind, prefs } from './console/prefs';
import { startEffects } from './fx/controls';
import * as fx from './fx/lab';
import { effects } from './fx/settings';
import { REMEMBER } from './fx/recorder';
import { Show } from './fx/show';
import { MAX_NAME, emptyDesign, fromFile, ringDesign, toFile } from './design';
import { checkDrawing } from './draw/checks';
import { Editor } from './draw/editor';
import { edgeSparks, spreadSparks } from './draw/strokes';
import { events, type Game } from './game';
import { MISSIONS } from './missions/campaign';
import { CITATIONS } from './missions/citations';
import { passes } from './missions/facts';
import { measure, orderById } from './missions/orders';
import { startMissions } from './missions/start';
import { PRESETS } from './presets';
import { explain, suits } from './report';
import { setUpRooms } from './rooms/index';
import { Session, starter } from './session';
import { BOARD, PARTICLES_PER_CELL, VIEW_CELLS, boardOf, scoreOf, type Design, type Quality } from './sim/board';
import { usesDeep } from './sim/deep';
import { MAT, MATERIALS } from './sim/materials';
import { Simulator, TUNING, type Reading, type ViewMode } from './sim/sim';
import { receiveLinks, setUpSharing } from './share/share';
import { Store } from './store';
import { speaker } from './fx/sound';
import { Library } from './ui/library';
import { Toolbox } from './ui/toolbox';
import { isNew, welcome } from './welcome';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('board');
const fireButton = $<HTMLButtonElement>('fire');
const pauseButton = $<HTMLButtonElement>('pause');
const checkButton = $<HTMLButtonElement>('check');
const nameBox = $<HTMLInputElement>('name');

type Mode = 'design' | 'counting' | 'shot' | 'done' | 'checking';
let mode: Mode = 'design';
let session: Session;
let sim: Simulator | null = null;
let context: GPUCanvasContext | null = null;
/** Light, sound and replay. Without it a shot is drawn plainly. */
let show: Show | null = null;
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
/** Set while the player is in one of the 3D rooms. The shot waits for them. */
let away = false;
/** Words the open mission rules out of any advice. */
let avoid: readonly string[] = [];
/** Missions and orders judge a shot when it ends, so theirs always end by themselves. */
const onMission = () => document.body.dataset.place === 'missions';
/** Set while a change to the drawing has not reached the simulator yet. */
let waiting = 0;

const { on, tell } = events();
/** Missions, the sandbox and share links work through this. */
const game: Game = {
  on,
  design: () => design(),
  show: async (next, keep) => opened(await session.openNew(next, keep)),
  save: () => session.saveOwn(editor.drawing),
  leave: async () => opened(await session.restore()),
  limit: (kit, words = []) => { avoid = words; $('deep-row').hidden = !!kit; toolbox.limit(kit); showDrawing(); },
};

const seedBox = $<HTMLInputElement>('seed');
/** Another seed builds other particles from the same drawing, so it is saved like any change. */
function reseed(seed: number) {
  if (seed !== session.seed) {
    session.seed = seed;
    session.save(editor.drawing);
    drawingChanged();
    tell('changed', design());
  }
  showSession();
}
seedBox.onchange = () => reseed(Math.min(999_999, Math.max(0, Math.round(seedBox.valueAsNumber || 0))));
$('reseed').onclick = () => reseed(Math.floor(Math.random() * 1_000_000));

const deepBox = $<HTMLInputElement>('deep');
deepBox.onchange = () => {
  session.deep = deepBox.checked;
  session.save(editor.drawing);
  drawingChanged();
  tell('changed', design());
};
/** Views of things that only the deep rules have. */
const DEEP_VIEWS = ['strain', 'air', 'current', 'light', 'pull'];
function showDeep() {
  const needed = usesDeep({ cells: editor.drawing.cells });
  deepBox.checked = needed || session.deep;
  deepBox.disabled = needed;
  $('deep-note').textContent = needed ? 'A material on the board needs these.'
    : 'Layers bend and crack, heat travels, and fumes, light and current spread.';
  const view = $<HTMLSelectElement>('view');
  for (const o of view.options) if (DEEP_VIEWS.includes(o.value)) o.hidden = o.disabled = !deepBox.checked;
  if (view.selectedOptions[0]?.disabled) view.value = 'material';
}

const quality = () => $<HTMLSelectElement>('quality').value as Quality;
const design = (): Design => ({ name: session.name, seed: session.seed, ...(session.deep ? { deep: true } : {}), ...editor.drawing });
const isEmpty = () => !editor.drawing.cells.some((id) => id);

const editor = new Editor($<HTMLCanvasElement>('draft'), emptyDesign(), {
  changed: () => { session.save(editor.drawing); drawingChanged(); tell('changed', design()); },
  settings: () => toolbox.show(),
  say: (text) => { $('said').textContent = text; },
});
const toolbox = new Toolbox(editor);

function setMode(next: Mode) {
  mode = next;
  document.body.dataset.mode = mode;
  const drawing = mode === 'design';
  editor.setEnabled(drawing);
  document.querySelector<HTMLElement>('.tools')!.inert = !drawing;
  document.querySelector<HTMLElement>('.bench')!.inert = !drawing;
  fireButton.textContent = { design: 'Fire', checking: 'Fire', counting: 'Hold', shot: 'Stop', done: 'Back to board' }[mode];
  pauseButton.disabled = mode !== 'shot' && mode !== 'counting';
  pauseButton.textContent = mode === 'counting' ? 'Fire now' : paused ? 'Resume' : 'Pause';
  $('countdown').hidden = mode !== 'counting';
  showLights();
  $<HTMLSelectElement>('quality').disabled = !drawing;
  for (const id of ['new', 'designs', 'name']) $<HTMLButtonElement>(id).disabled = mode === 'checking';
  showDrawing();
  dirty = true;
}

function showLights() {
  const dim = prefs.lights === 'off' || (prefs.lights === 'auto' && (mode === 'counting' || mode === 'shot'));
  document.body.dataset.lights = dim ? 'off' : 'on';
}

const countdown = new Countdown((count) => {
  $('count-left').textContent = String(count.left);
  if ($('count-call').textContent !== count.call) $('count-call').textContent = count.call;
  tell('count', count);
});

/** Everything around the board that depends on what is drawn. */
function showDrawing() {
  const empty = isEmpty();
  if (session) showDeep();
  fireButton.disabled = !sim || mode === 'checking' || (mode === 'design' && empty);
  checkButton.disabled = !sim || empty;
  $<HTMLButtonElement>('undo').disabled = !editor.canUndo;
  $<HTMLButtonElement>('redo').disabled = !editor.canRedo;
  $<HTMLButtonElement>('clear').disabled = empty && !editor.drawing.sparks.length;
  $('start').hidden = !empty;
  $('checks').replaceChildren(...checkDrawing(editor.drawing).filter((text) => suits(text, avoid)).map((text) => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
}

function showSession() {
  if (document.activeElement !== nameBox) nameBox.value = session.name;
  seedBox.value = String(session.seed);
  const words = { untouched: '', saving: 'Saving…', saved: 'Saved', failed: 'Not saved: this browser is blocking storage' };
  $('saved').textContent = words[session.state];
  $('saved').classList.toggle('failed', session.state === 'failed');
}

function drawingChanged() {
  showDrawing();
  if (mode !== 'design') return putOnBoard();
  // Several quick marks need only one new reading.
  round++;
  clearTimeout(waiting);
  waiting = window.setTimeout(putOnBoard, 120);
  $('rest-note').textContent = sim ? 'Settling…' : '';
}

/** Puts another design on the board. */
function opened(next: Design) {
  editor.open(next);
  $('last').replaceChildren();
  putOnBoard();
  tell('opened', design());
}

/** Hands the drawing to the simulator and settles its resting chain reading. */
function putOnBoard() {
  clearTimeout(waiting);
  waiting = 0;
  round++;
  const mine = round;
  const stopped = mode === 'counting' || mode === 'shot' || mode === 'done';
  countdown.hold();
  readings = [];
  paused = false;
  $('report').replaceChildren();
  if (mode !== 'design') setMode('design');
  else showDrawing();
  if (stopped) tell('cleared', undefined);
  if (!sim) return;
  sim.load(design(), quality());
  dirty = true;
  $('rest-note').textContent = 'Settling…';
  settled = sim.chainAtRest();
  settled.then((value) => {
    if (mine !== round || Number.isNaN(value)) return;
    rest = value;
    $('rest-note').textContent = isEmpty() ? '' : !editor.drawing.cells.includes(MAT.core) ? 'The chain only grows above 1, and it needs a core.' : value >= 1 ? 'Above 1, so it will start early.' : 'It grows above 1. Squeezing raises it.';
    dirty = true;
    // Each separate piece has a chain of its own, and the dial shows the highest.
    sim?.chainOfPieces(editor.drawing.cells).then((all) => {
      if (mine !== round || all.length < 2) return;
      const more = all.length > 5 ? ` and ${all.length - 5} more` : '';
      $('rest-note').textContent = `${all.length} separate pieces of core, each with its own chain: ${all.slice(0, 5).map((v) => v.toFixed(2)).join(', ')}${more}.`;
    }).catch(broke);
    tell('rest', { design: design(), chain: value });
  }).catch(broke);
}

async function fire() {
  if (!sim) return;
  editor.complete();
  if (waiting) putOnBoard();
  const mine = round;
  fireButton.disabled = true;
  await settled;
  if (mine !== round || mode !== 'design' || !sim) return;
  if (prefs.count !== 'off') {
    setMode('counting');
    const go = await countdown.start(prefs.count);
    // Holding the count, or opening another design, has already cleared the board.
    if (!go || mine !== round || !sim) return;
  }
  sim.fire(!onMission() && prefs.ends === 'hand');
  readings = [];
  owed = 0;
  setMode('shot');
  tell('fired', { design: design(), rest });
}

const paragraph = (text: string) => Object.assign(document.createElement('p'), { textContent: text });

function finish() {
  if (!sim) return;
  const shot = sim.summarise(readings);
  const report = explain(boardOf(editor.drawing), rest, shot);
  if (!suits(report.tip, avoid)) report.tip = 'Press Hint on the mission card for one way through.';
  const { verdict, why, tip } = report;
  const h = document.createElement('h3');
  h.textContent = `${verdict}. Score ${shot.score.toFixed(1)}`;
  $('report').replaceChildren(h, paragraph(why), paragraph(`Try this: ${tip}`));
  $('last').replaceChildren(paragraph(`Last shot scored ${shot.score.toFixed(1)}. ${tip}`));
  session.addShot(Date.now(), shot.score, editor.drawing);
  setMode('done');
  tell('shot', { design: design(), rest, result: shot, report });
}

async function collect() {
  // Past this an endless shot plays on, but its graphs and replay are full.
  if (!sim || reading || (sim.endless && readings.length >= REMEMBER)) return;
  reading = true;
  const mine = round;
  try {
    const p = await sim.progress(readings.length);
    if (!p || mine !== round || mode !== 'shot') return;
    readings.push(...p.rows);
    if (p.rows.length) tell('readings', p.rows);
    if (p.done) finish();
  } finally {
    reading = false;
  }
}

function frame(now: number) {
  requestAnimationFrame(frame);
  if (!sim || away || mode === 'checking') return;
  // Speed only changes how many steps run per second. It never changes a step.
  const elapsed = Math.min(now - lastFrame, 100) / 1000;
  lastFrame = now;
  if (mode === 'shot' && !paused && inFlight < 2) {
    // A long flight with nothing else going on plays faster, until the chain wakes up.
    const last = readings.at(-1);
    const hurry = last && last.time > 60 && last.level < -12 && last.alive > 1 && !onMission() ? 3 : 1;
    owed += elapsed * 60 * hurry * +$<HTMLSelectElement>('speed').value;
    const steps = Math.min(Math.floor(owed), 16);
    if (steps > 0) {
      owed = Math.min(owed - steps, 4);
      if (show) show.advance(steps); else sim.encodeSteps(steps);
      inFlight++;
      sim.device.queue.onSubmittedWorkDone().finally(() => { inFlight--; });
      collect().catch(broke);
      dirty = true;
    }
  }
  if (show?.tick(elapsed, +$<HTMLSelectElement>('speed').value, paused)) dirty = true;
  if (!context) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const size = Math.min(Math.round(canvas.clientWidth * ratio), sim.device.limits.maxTextureDimension2D);
  if (size > 0 && canvas.width !== size) { canvas.width = size; canvas.height = size; dirty = true; }
  if (!dirty || !size) return;
  dirty = false;
  paint(context.getCurrentTexture().createView(), size);
}

const scene = () => ({ view: $<HTMLSelectElement>('view').value, haze: $<HTMLInputElement>('haze').checked });

function paint(target: GPUTextureView, size: number) {
  if (!sim) return;
  if (show && mode !== 'design') return show.draw(target, size, scene());
  const level = readings.length ? readings[readings.length - 1].level : -26;
  const haze = $<HTMLInputElement>('haze').checked ? 0.3 + 0.5 * Math.max(0, Math.min(1, (level + 26) / 26)) : 0;
  // While drawing, the drawing board lies on top and only the haze shows through from here.
  const view = $<HTMLSelectElement>('view').value;
  sim.draw(target, {
    mode: view === 'shock' ? 'material' : view as ViewMode, zoom: BOARD / VIEW_CELLS,
    haze, light: effects().calmLight ? 0.55 : 1, particles: mode !== 'design',
  });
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
      const r = await sim.runToEnd(design(), quality());
      times.push(r.ms);
      scores.add(r.score.toFixed(6));
      prints.add(await sim.fingerprint());
      steps = r.steps;
    }
    times.sort((a, b) => a - b);
    const middle = (times[4] + times[5]) / 2;
    out.textContent = [
      `${session.name}, ${quality()} detail, ${sim.particleCount.toLocaleString('en')} particles`,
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
  putOnBoard();
}

/** Drawing carries on without a graphics device. Only firing needs one. */
function noDevice(message: string, button: string) {
  show?.destroy();
  show = null;
  sim = null;
  context = null;
  round++;
  $('rest-note').textContent = '';
  const box = $('problem');
  box.hidden = false;
  const again = document.createElement('button');
  again.type = 'button';
  again.textContent = button;
  again.onclick = () => { again.disabled = true; startSim(); };
  box.replaceChildren(message, again);
  setMode('design');
}

function broke(error: unknown) {
  if (!sim) return;
  console.error(error);
  noDevice('The graphics device stopped answering. Your design is safe.', 'Restart it');
}

async function startSim() {
  $('rest-note').textContent = 'Warming up the graphics card…';
  try {
    const mine = await Simulator.create();
    mine.device.lost.then((info) => { if (sim === mine) broke(info.message); });
    // test/drawing.mjs uses #blind, because headless Chrome cannot show a WebGPU canvas.
    if (location.hash !== '#blind' && location.hash !== '#photo') context = mine.configure(canvas);
    if (location.hash !== '#blind') {
      show = await Show.create(mine, game, {
        tell, broke, perCell: () => PARTICLES_PER_CELL[quality()], changed: () => { dirty = true; },
        score: (r) => scoreOf(r.coreBurned, r.fuelBurned, PARTICLES_PER_CELL[quality()]),
      }, canvas).catch((error) => { console.error(error); return null; });
      if (show) show.scene = scene;
    }
    sim = mine;
    $('problem').hidden = true;
    inFlight = 0;
    reading = false;
    putOnBoard();
  } catch (error) {
    noDevice(`${error instanceof Error ? error.message : 'The simulation could not start.'} You can still draw. To fire, use a current Chrome, Edge or Safari on a computer, with graphics acceleration turned on.`, 'Try again');
  }
}

async function start() {
  const store = await Store.open().catch((error) => { console.warn(error); return null; });
  session = new Session(store, showSession);
  const library = new Library($<HTMLDialogElement>('library'), session, {
    open: async (from) => opened('starter' in from ? await session.openNew(from.starter) : await session.openSaved(from.saved)),
    restore: (file) => {
      if (mode !== 'design') putOnBoard();
      const { cells, sparks, deep } = fromFile(file);
      session.deep = !!deep;
      editor.apply({ cells, sparks });
    },
    gone: async () => opened(await session.openNew(starter(PRESETS[0].design))),
  });
  setUpSharing(game);
  setUpRooms(game, (gone) => {
    away = gone;
    if (gone && mode === 'counting') putOnBoard();
    if (gone) speaker.hush();
    dirty = true;
  });
  const linked = await receiveLinks(game).open();
  if (!linked) opened(await session.restore());
  $('designs').onclick = () => { library.show().catch(console.error); };
  $('new').onclick = async () => { opened(await session.openNew(starter(emptyDesign()))); $('draft').focus(); };
  nameBox.onchange = () => {
    session.name = nameBox.value.trim().slice(0, MAX_NAME) || 'Untitled';
    nameBox.value = session.name;
    session.save(editor.drawing);
  };
  // Nothing can be drawn until there is somewhere to save it.
  document.querySelector('main')!.inert = false;
  nameBox.onkeydown = (e) => { if (e.key === 'Enter') nameBox.blur(); };
  const { seek } = startConsole(game, { score: (r) => scoreOf(r.coreBurned, r.fuelBurned, PARTICLES_PER_CELL[quality()]), detail: () => ({ quality: quality(), perCell: PARTICLES_PER_CELL[quality()] }) });
  game.on('playhead', ({ reading: { time } }) => seek(time));
  startEffects(game);
  const { begin } = await startMissions(game);
  // It also covers the moment the graphics card needs to get ready.
  if (!linked && !session.id && isNew() && !document.querySelector('dialog[open]')) welcome(begin);
  await startSim();
  requestAnimationFrame(frame);
}

fireButton.onclick = () => {
  if (mode === 'design') fire().catch(broke);
  // Stopping an endless shot ends it there and reads it out.
  else if (mode === 'shot' && sim?.endless && readings.length) finish();
  else putOnBoard();
};
pauseButton.onclick = () => { if (mode === 'counting') return countdown.now(); paused = !paused; setMode(mode); };
checkButton.onclick = () => { speedCheck(); };
$('undo').onclick = () => editor.undo();
$('redo').onclick = () => editor.redo();
$('clear').onclick = () => { const { cells, sparks } = emptyDesign(); editor.apply({ cells, sparks }); };
$('edge').onclick = () => editor.apply(edgeSparks(editor.drawing, +$<HTMLSelectElement>('spread-count').value));
$('spread').onclick = () => editor.apply(spreadSparks(editor.drawing, +$<HTMLSelectElement>('spread-count').value));
for (const id of ['settings']) {
  const box = $<HTMLDialogElement>(id);
  $(`${id}-open`).onclick = () => box.showModal();
  box.onclick = (e) => { if (e.target === box || (e.target as Element).closest('.close')) box.close(); };
}
bind('count', $<HTMLSelectElement>('count'));
bind('ends', $<HTMLSelectElement>('ends'));
bind('lights', $<HTMLSelectElement>('lights'), showLights);
$<HTMLSelectElement>('quality').onchange = putOnBoard;
for (const id of ['view', 'haze']) $(id).onchange = () => { dirty = true; };

/** For tests at #photo, where the browser cannot show a WebGPU canvas: puts one frame on the page as a plain picture. */
async function photo() {
  if (!sim) return;
  const size = canvas.clientWidth * 2;
  const pixels = await sim.capture(size, (view) => paint(view, size));
  canvas.width = canvas.height = size;
  canvas.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(new Uint8ClampedArray(pixels), size, size), 0, 0);
}

Object.assign(window, { ringFoundry: { Simulator, fx, show: () => show, photo, PRESETS, TUNING, MATERIALS, game, editor, ringDesign, toFile, fromFile, current: () => sim, readings: () => readings } });
// test/campaign.mjs judges its shots with the missions' own goals.
Object.assign((window as unknown as { ringFoundry: object }).ringFoundry, { MAT, BOARD, emptyDesign, MISSIONS, passes, orderById, measure, CITATIONS });
// test/gpu.mjs opens the page at #lab and drives the simulator itself, so the game stays off there.
if (location.hash !== '#lab') start();
