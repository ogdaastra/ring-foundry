import './console.css';
import { toFile } from '../design';
import { cue } from '../fx/sound';
import type { Game } from '../game';
import { arrival, type Arrival } from '../report';
import { boardOf, type Design, type Quality } from '../sim/board';
import { MAT } from '../sim/materials';
import type { Reading } from '../sim/sim';
import { ArrivalScope } from './arrival';
import { Chart, INK, OTHER_INK } from './chart';
import { LogWindow } from './compare';
import { $, make } from './dom';
import { Gauge } from './gauge';
import { makeKnob } from './knob';
import { Lamp } from './lamp';
import { ShotLog, type LogShot } from './log';
import { letter } from './sheet';
import { Wall } from './wall';
import { CHANNELS, CHANNEL_NAMES, EVENTS, channelsFor, dialsFor, emptyTrace, indexAt, lampsAt, pointOf, push, thin, timeline, type Channel, type EventName, type Point, type Trace } from './trace';

export interface ConsoleHooks {
  score: (r: Reading) => number;
  /** Detail of the shot on the board, and how many particles that puts in each cell. */
  detail: () => { quality: Quality; perCell: number };
}

const ZONES: Partial<Record<Channel, { from: number; to: number; colour: string }>> = {
  chain: { from: 1, to: 99, colour: '#3f8f5f' },
  drift: { from: 1, to: 99, colour: '#c4452f' },
};

/** Wires the instruments to the game. They listen to its events and never change a shot. */
export function startConsole(game: Game, { score, detail }: ConsoleHooks) {
  // While drawing: is it ready, will it start by itself, and will the push be even?
  const restMeter = new Gauge({ label: 'Chain at rest', title: 'How the reaction would go with no squeeze at all. In the red it starts before you want it to.', min: 0, max: 1.5, places: 2, zone: { from: 1, to: 99, colour: '#c4452f' }, id: 'rest-chain' });
  const scope = new ArrivalScope();
  $('bench-meters').replaceChildren(restMeter.el, scope.el);
  const ready = { on: 'ready', was: 'ready', off: 'not ready' };
  const locks = { core: new Lamp('Core', 'green', ready), charge: new Lamp('Charge', 'green', ready), sparks: new Lamp('Sparks', 'green', ready), rest: new Lamp('Holding', 'green', ready) };
  $('interlocks').replaceChildren(...Object.values(locks).map((l) => l.el));
  locks.core.el.title = 'Lit when there is core on the board';
  locks.charge.el.title = 'Lit when there is charge on the board';
  locks.sparks.el.title = 'Lit when a spark touches the charge';
  locks.rest.el.title = 'Lit when the chain at rest is below 1, so it will not start early';

  // During and after a shot.
  const dials = Object.fromEntries(CHANNEL_NAMES.map((c) => [c, new Gauge({ ...CHANNELS[c], title: CHANNELS[c].means, zone: ZONES[c], id: `dial-${c}` })])) as Record<Channel, Gauge>;
  const lamps = Object.fromEntries(Object.entries(EVENTS).map(([name, e]) => [name, new Lamp(e.lamp, e.colour)])) as Record<EventName, Lamp>;
  const key = make('p', { className: 'chart-key' });
  const chart = new Chart($('recorder'), { channels: ['chain', 'squeeze', 'reaction', 'score'], label: 'Chart of the shot. The full report has the same numbers in a table.', hover: (t) => seek(t) });
  $('recorder').append(key);

  for (const id of ['speed', 'view', 'count']) makeKnob($<HTMLSelectElement>(id), () => cue('switch'));

  const log = new ShotLog();
  const windows = new LogWindow(log, game);
  const wall = new Wall();
  let latest: LogShot | null = null;
  let previous: Trace | null = null;
  log.all().then((all) => { latest ??= all[0] ?? null; previous ??= all[0]?.trace ?? null; wall.show(all); }).catch(console.error);
  $('log-open').onclick = $('compare-open').onclick = () => { windows.show().catch(console.error); };
  $('report-open').onclick = () => { if (latest) windows.report(latest); };

  let rest = 0;
  let trace = emptyTrace();
  let points: Point[] = [];
  let rows: Reading[] = [];
  let amounts = { core: 0, fuel: 0 };
  let push0: Arrival | null = null;
  let paper = 0;

  const count = (design: Design, id: number) => design.cells.reduce((n, c) => n + +(c === id), 0);

  /** Puts up the dials, lamps and lanes that mean something for this design. */
  function lay({ cells }: Design) {
    $('dials').replaceChildren(...dialsFor(cells).map((c) => dials[c].el));
    $('annunciator').replaceChildren(...Object.entries(EVENTS).filter(([, e]) => !e.only || cells.includes(MAT[e.only])).map(([name]) => lamps[name as EventName].el));
    chart.lanes(['chain', 'squeeze', 'reaction', 'score', ...channelsFor(cells).slice(6)]);
  }

  function look(design: Design) {
    lay(design);
    restMeter.el.classList.toggle('unused', !design.cells.includes(MAT.core));
    const board = boardOf(design);
    push0 = arrival(board);
    scope.show(push0);
    locks.core.set(design.cells.includes(MAT.core) ? 'on' : 'off');
    locks.charge.set(design.cells.includes(MAT.charge) ? 'on' : 'off');
    locks.sparks.set(board.burnTime.some((t) => t < Infinity) ? 'on' : 'off');
    locks.rest.set('off');
  }

  let waiting = 0;
  const lookSoon = (design: Design) => { clearTimeout(waiting); waiting = window.setTimeout(() => look(design), 130); };

  function idle() {
    cancelAnimationFrame(paper);
    trace = emptyTrace();
    rows = [];
    points = [];
    for (const c of CHANNEL_NAMES) { dials[c].reset(); dials[c].set(c === 'chain' ? rest : c === 'squeeze' ? 1 : 0); }
    for (const l of Object.values(lamps)) l.set('off');
  }

  /** Paper rolls at the resting values while the count runs. */
  function roll() {
    cancelAnimationFrame(paper);
    const flat = emptyTrace();
    for (const time of [-60, 0]) push(flat, { time, chain: rest, squeeze: 1, reaction: 0, score: 0, drift: 0, speed: 0, heard: 0, glow: 0 });
    const start = performance.now();
    const step = (now: number) => {
      chart.run([{ trace: flat, colour: INK, name: 'This shot' }], Math.min(-0.5, -14 + (now - start) / 400));
      paper = requestAnimationFrame(step);
    };
    paper = requestAnimationFrame(step);
  }

  /** Shows one moment of the finished shot on the dials and lamps, or its end. */
  function seek(time: number | null) {
    if (!points.length || document.body.dataset.mode !== 'done') return;
    showPoint(time === null ? points.length - 1 : indexAt(trace, time), time !== null);
    chart.cursor(time);
  }

  let grew = false;
  function showPoint(i: number, live: boolean) {
    const p = points[i];
    for (const c of CHANNEL_NAMES) dials[c].set(p[c]);
    const on = lampsAt(rows[i], p, { grew: live ? points.slice(0, i + 1).some((x) => x.chain > 1) : grew }, amounts, push0!);
    for (const name in on) lamps[name as EventName].set(on[name as EventName] ? 'on' : first.get(name as EventName)! <= p.time ? 'was' : 'off');
  }
  let first = new Map<EventName, number>();

  look(game.design());
  game.on('opened', (design) => { look(design); restMeter.reset(); });
  game.on('changed', lookSoon);
  game.on('rest', ({ design, chain }) => {
    rest = chain;
    restMeter.set(chain);
    locks.rest.set(chain < 1 && design.cells.some(Boolean) ? 'on' : 'off');
    if (document.body.dataset.mode === 'design') idle();
  });
  game.on('count', ({ left, of }) => { if (left === of) { idle(); roll(); } });
  game.on('fired', ({ design }) => {
    clearTimeout(waiting);
    look(design);
    locks.rest.set(rest < 1 ? 'on' : 'off');
    idle();
    grew = false;
    first = new Map();
    const { perCell } = detail();
    amounts = { core: count(design, MAT.core) * perCell, fuel: count(design, MAT.fuel) * perCell };
  });
  game.on('readings', (more) => {
    for (const r of more) {
      rows.push(r);
      const p = pointOf(r, rows[0], score);
      points.push(p);
      push(trace, p);
      grew ||= p.chain > 1;
      const on = lampsAt(r, p, { grew }, amounts, push0!);
      for (const name in on) {
        if (on[name as EventName] && !first.has(name as EventName)) {
          first.set(name as EventName, r.time);
          if (name === 'drifting') cue('alarm');
        }
        lamps[name as EventName].show(on[name as EventName]);
      }
    }
    const p = points[points.length - 1];
    for (const c of CHANNEL_NAMES) dials[c].set(p[c]);
    chart.run([{ trace, colour: INK, name: 'This shot' }], p.time);
  });
  game.on('cleared', () => { cancelAnimationFrame(paper); idle(); });
  game.on('shot', ({ design, rest: was, result, report }) => {
    const events = timeline(rows, score, amounts, push0!);
    const series = [{ trace, colour: INK, name: 'This shot' }, ...(previous ? [{ trace: previous, colour: OTHER_INK, name: 'Shot before' }] : [])];
    chart.show(series, events.map((e, i) => ({ time: e.time, key: letter(i) })));
    key.replaceChildren(...series.map((s) => {
      const ink = make('i', { className: 'ink' });
      ink.style.background = s.colour;
      return make('span', {}, ink, s.name);
    }));
    const kept = thin(trace);
    previous = kept;
    const file = toFile(design);
    latest = {
      number: 0, fired: Date.now(), name: design.name, detail: detail().quality, file, rest: was, score: result.score, time: result.time,
      coreShare: result.coreShare, fuelShare: result.fuelShare, ...report, gap: push0!.gap === Infinity ? null : push0!.gap, cover: push0!.cover, events, trace: kept,
    };
    const { number: _, ...entry } = latest;
    const mine = latest;
    log.add(entry).then((s) => { wall.add(s); if (latest === mine) latest = s; }).catch(console.error);
  });

  return { seek };
}
