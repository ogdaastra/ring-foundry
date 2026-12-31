import type { Arrival } from '../report';
import { MAT, type MaterialName } from '../sim/materials';
import type { Reading } from '../sim/sim';

/** The quantities the console follows through a shot, one number per step. */
export type Channel = 'chain' | 'squeeze' | 'reaction' | 'score' | 'drift' | 'speed' | 'heard' | 'glow';
export type Trace = Record<Channel | 'time', number[]>;
export type Point = Record<Channel | 'time', number>;

export interface ChannelInfo {
  label: string;
  /** What the number means, in a few plain words. */
  means: string;
  min: number;
  /** Top of the scale. Charts and dials stretch past it when a shot does. */
  max: number;
  places: number;
  /** A level worth marking on the scale. */
  line?: number;
}

export const CHANNELS: Record<Channel, ChannelInfo> = {
  chain: { label: 'Chain', means: 'Above 1 the reaction grows, below 1 it dies away', min: 0, max: 2, places: 2, line: 1 },
  squeeze: { label: 'Squeeze', means: 'How tightly the core is packed, compared with rest', min: 0, max: 4, places: 2, line: 1 },
  reaction: { label: 'Reaction', means: 'Strength of the reaction. Each step up is ten times stronger', min: 0, max: 12, places: 1 },
  score: { label: 'Score', means: 'Energy let go so far', min: 0, max: 100, places: 1 },
  drift: { label: 'Drift', means: 'How far the middle of the core has slid, in cells', min: 0, max: 6, places: 1 },
  speed: { label: 'Fastest', means: 'Speed of the fastest particle, in cells per unit of time', min: 0, max: 40, places: 1 },
  heard: { label: 'Heard', means: 'How loud the hum is at the lanterns', min: 0, max: 3, places: 2 },
  glow: { label: 'Glow', means: 'How full of light the lanterns are. 1 is full', min: 0, max: 1, places: 2 },
};
export const CHANNEL_NAMES = Object.keys(CHANNELS) as Channel[];

/** What to show for a design. The last two only mean something with lanterns on the board. */
export const channelsFor = (cells: Uint8Array): Channel[] => (cells.includes(MAT.lantern) ? CHANNEL_NAMES : CHANNEL_NAMES.slice(0, 6));
/** The six dials. Lanterns take the place of the two that matter least. */
export const dialsFor = (cells: Uint8Array): Channel[] => (cells.includes(MAT.lantern) ? ['chain', 'squeeze', 'reaction', 'score', 'heard', 'glow'] : CHANNEL_NAMES.slice(0, 6));

export const emptyTrace = (): Trace => ({ time: [], chain: [], squeeze: [], reaction: [], score: [], drift: [], speed: [], heard: [], glow: [] });

/** The reaction level is a natural logarithm that starts here. */
const FLOOR = -26;

export function pointOf(r: Reading, start: Reading, score: (r: Reading) => number): Point {
  return {
    time: r.time, chain: r.chain, squeeze: r.squeeze, reaction: Math.max(0, (r.level - FLOOR) / Math.LN10),
    score: score(r), drift: Math.hypot(r.x - start.x, r.y - start.y), speed: r.fastest, heard: r.heard, glow: r.glow,
  };
}

export function push(trace: Trace, p: Point) {
  for (const k in trace) trace[k as Channel].push(p[k as Channel]);
}

/** The step nearest a time. */
export function indexAt({ time }: Trace, t: number): number {
  let lo = 0;
  let hi = time.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (time[mid] < t) lo = mid; else hi = mid;
  }
  return hi > 0 && t - time[lo] < time[hi] - t ? lo : Math.max(hi, 0);
}

export const highest = (values: number[]) => values.reduce((a, b) => Math.max(a, b), 0);

/** Fewer points and digits, for keeping. The steps with each channel's highest value always stay. */
export function thin(trace: Trace, most = 300): Trace {
  const n = trace.time.length;
  const keep = new Set<number>();
  for (let i = 0; i < Math.min(n, most); i++) keep.add(n <= most ? i : Math.round((i / (most - 1)) * (n - 1)));
  if (n) for (const c of CHANNEL_NAMES) keep.add(Math.max(0, trace[c].indexOf(highest(trace[c]))));
  const picks = [...keep].sort((a, b) => a - b);
  return Object.fromEntries(Object.entries(trace).map(([k, v]) => [k, picks.map((i) => Math.round(v[i] * 1000) / 1000)])) as Trace;
}

export type EventName = 'lit' | 'through' | 'squeezed' | 'growing' | 'reacting' | 'fuel' | 'drifting' | 'dying' | 'apart' | 'ringing' | 'glowing' | 'runny' | 'set' | 'loose';

/** Levels at which the event lamps come on. */
export const LEVELS = { squeezed: 1.2, reacting: 0.002, fuel: 0.01, drifting: 1, apart: 0.5, ringing: 0.05, most: 0.5 };

export interface Amounts { core: number; fuel: number }

/** Which lamps should be lit for one reading. */
export function lampsAt(r: Reading, p: Point, before: { grew: boolean }, amounts: Amounts, arrival: Arrival): Record<EventName, boolean> {
  return {
    lit: arrival.gap < Infinity && r.time <= arrival.last,
    through: r.time >= arrival.last,
    squeezed: p.squeeze >= LEVELS.squeezed,
    growing: p.chain > 1,
    reacting: amounts.core > 0 && r.coreBurned / amounts.core >= LEVELS.reacting,
    fuel: amounts.fuel > 0 && r.fuelBurned / amounts.fuel >= LEVELS.fuel,
    drifting: amounts.core > 0 && p.drift >= LEVELS.drifting,
    dying: before.grew && p.chain < 1,
    apart: amounts.core > 0 && p.squeeze < LEVELS.apart,
    ringing: r.ringing >= LEVELS.ringing,
    glowing: r.glow >= LEVELS.most,
    runny: r.melted >= LEVELS.most,
    set: r.set >= LEVELS.most,
    loose: r.released >= LEVELS.most,
  };
}

/** The first time each event was seen in a shot, in the order they came. */
export function timeline(readings: Reading[], score: (r: Reading) => number, amounts: Amounts, arrival: Arrival): { name: EventName; time: number }[] {
  const seen = new Map<EventName, number>();
  const before = { grew: false };
  for (const r of readings) {
    const p = pointOf(r, readings[0], score);
    before.grew ||= p.chain > 1;
    const on = lampsAt(r, p, before, amounts, arrival);
    for (const name in on) if (on[name as EventName] && !seen.has(name as EventName)) seen.set(name as EventName, r.time);
  }
  return [...seen].map(([name, time]) => ({ name, time })).sort((a, b) => a.time - b.time);
}

export const EVENTS: Record<EventName, { lamp: string; says: string; colour: 'green' | 'amber' | 'red'; only?: MaterialName }> = {
  lit: { lamp: 'Charge burning', says: 'The sparks lit the charge', colour: 'amber' },
  through: { lamp: 'Burned through', says: 'The burn had reached the inside of the charge all round', colour: 'amber' },
  squeezed: { lamp: 'Core squeezed', says: 'The core was packed a fifth tighter than at rest', colour: 'green' },
  growing: { lamp: 'Chain growing', says: 'The chain passed 1 and the reaction began to grow', colour: 'green' },
  reacting: { lamp: 'Core reacting', says: 'Enough of the core was reacting to measure', colour: 'green' },
  fuel: { lamp: 'Fuel lit', says: 'The fuel lit', colour: 'green' },
  drifting: { lamp: 'Core drifting', says: 'The core had slid one cell off centre', colour: 'red' },
  dying: { lamp: 'Chain dying', says: 'The chain fell back below 1', colour: 'red' },
  apart: { lamp: 'Core apart', says: 'The core had spread to twice its size at rest', colour: 'red' },
  ringing: { lamp: 'Bells ringing', says: 'The bells began to ring', colour: 'green', only: 'bell' },
  glowing: { lamp: 'Lanterns lit', says: 'The lanterns were half full of light', colour: 'green', only: 'lantern' },
  runny: { lamp: 'Wax runny', says: 'Half the wax had gone runny', colour: 'amber', only: 'wax' },
  set: { lamp: 'Clay set', says: 'Half the clay had set hard', colour: 'amber', only: 'clay' },
  loose: { lamp: 'Stones loose', says: 'Half the lodestone had let go', colour: 'amber', only: 'lode' },
};
