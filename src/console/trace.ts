import type { Arrival } from '../report';
import { CORES, FUELS, MAT, hasCore, type MaterialName } from '../sim/materials';
import { awakeAtRest, type DeepName } from '../sim/deep';
import type { Reading } from '../sim/sim';

/** The quantities the console follows through a shot, one number per step. */
export type Channel = 'chain' | 'squeeze' | 'reaction' | 'score' | 'drift' | 'speed' | 'heard' | 'glow' | 'flow' | 'light' | 'fumes' | 'cracked';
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
  heard: { label: 'Heard', means: 'How loud the hum is at the lanterns', min: 0, max: 6, places: 2 },
  glow: { label: 'Glow', means: 'How full of light the lanterns are. 1 is full', min: 0, max: 1, places: 2 },
  flow: { label: 'Current', means: 'The strongest current anywhere. Filament glows at about 0.3', min: 0, max: 2, places: 2 },
  light: { label: 'Light', means: 'The brightest light anywhere', min: 0, max: 4, places: 2 },
  fumes: { label: 'Fumes', means: 'Damp, sour fume and spores in the air, averaged over the board', min: 0, max: 4, places: 1 },
  cracked: { label: 'Cracked', means: 'How cracked the breakable pieces are. 1 is all to bits', min: 0, max: 1, places: 2 },
};
export const CHANNEL_NAMES = Object.keys(CHANNELS) as Channel[];

const any = (cells: Uint8Array, names: MaterialName[]) => names.some((n) => cells.includes(MAT[n]));
/** Channels past the first six, which only mean something with the right things on the board. */
const extras = (cells: Uint8Array): Channel[] => [
  ...(any(cells, ['lantern']) ? ['heard', 'glow'] as const : []),
  ...(any(cells, ['jar', 'suncloth']) ? ['flow'] as const : []),
  ...(any(cells, ['filament', 'coal', 'tar', 'tinder']) ? ['light'] as const : []),
  ...(any(cells, ['ice', 'water', 'moss', 'puffball', 'coal', 'tar', 'vinegar', 'chalk']) ? ['fumes'] as const : []),
  ...(any(cells, BREAKABLE) ? ['cracked'] as const : []),
];
/** The breakable materials that are only ever used with the deep rules. */
const BREAKABLE: MaterialName[] = ['crystal', 'glass', 'brick', 'ice', 'salt', 'puffball', 'coal', 'chalk', 'jar', 'magnet', 'witness'];

/** The cores and fuels that sleep until something wakes them. */
const SLEEPERS = [...CORES, ...FUELS].filter((n) => !awakeAtRest(MAT[n]));

/** What to show for a design. */
export const channelsFor = (cells: Uint8Array): Channel[] => [...CHANNEL_NAMES.slice(0, 6), ...extras(cells)];
/** The lanes of the chart recorder. Without core there is no chain to follow. */
export const lanesFor = (cells: Uint8Array): Channel[] => {
  const more = extras(cells);
  return hasCore(cells) || !more.some((c) => c !== 'heard' && c !== 'glow') ? ['chain', 'squeeze', 'reaction', 'score', ...more.slice(0, 3)] : ['speed', ...more];
};
/** The six dials. What a design is really about takes the place of what matters least. */
export const dialsFor = (cells: Uint8Array): Channel[] => {
  const more = extras(cells);
  const main: Channel[] = ['chain', 'squeeze', 'reaction', 'score'];
  const all: Channel[] = lanesFor(cells)[0] === 'speed' ? [...more, 'speed', ...main] : [...main, ...more, 'drift', 'speed'];
  return all.slice(0, 6);
};

export const emptyTrace = (): Trace => ({ time: [], chain: [], squeeze: [], reaction: [], score: [], drift: [], speed: [], heard: [], glow: [], flow: [], light: [], fumes: [], cracked: [] });

/** The reaction level is a natural logarithm that starts here. */
const FLOOR = -26;

export function pointOf(r: Reading, start: Reading, score: (r: Reading) => number): Point {
  return {
    time: r.time, chain: r.chain, squeeze: r.squeeze, reaction: Math.max(0, (r.level - FLOOR) / Math.LN10),
    score: score(r), drift: Math.hypot(r.x - start.x, r.y - start.y), speed: r.fastest, heard: r.heard, glow: r.glow,
    flow: r.flow ?? 0, light: r.light ?? 0, fumes: 100 * ((r.damp ?? 0) + (r.sour ?? 0) + (r.spore ?? 0)), cracked: r.cracked ?? 0,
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

export type EventName = 'lit' | 'through' | 'squeezed' | 'growing' | 'reacting' | 'fuel' | 'drifting' | 'dying' | 'apart' | 'ringing' | 'glowing' | 'runny' | 'set' | 'loose'
  | 'live' | 'shining' | 'burning' | 'steaming' | 'melted' | 'rusted' | 'grown' | 'burst' | 'broken' | 'tripped' | 'noticed' | 'woken';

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
    live: p.flow >= 0.15,
    shining: p.light >= 0.4,
    burning: Math.max(r.coal ?? 0, r.tar ?? 0, r.tinder ?? 0) >= 0.1,
    steaming: (r.water ?? 0) >= 0.1,
    melted: (r.ice ?? 0) >= LEVELS.most,
    rusted: (r.iron ?? 0) >= 0.25,
    grown: Math.max(r.moss ?? 0, r.yeast ?? 0) >= 0.25,
    burst: (r.puffball ?? 0) >= 0.25,
    broken: p.cracked >= 0.2,
    tripped: (r.fuse ?? 0) >= LEVELS.most,
    noticed: (r.witness ?? 0) >= LEVELS.most,
    woken: SLEEPERS.some((n) => (r[n as DeepName] ?? 0) >= LEVELS.most),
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

export const EVENTS: Record<EventName, { lamp: string; says: string; colour: 'green' | 'amber' | 'red'; only?: MaterialName | MaterialName[] }> = {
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
  live: { lamp: 'Current on', says: 'Current began to run', colour: 'green', only: ['jar', 'suncloth'] },
  shining: { lamp: 'Shining', says: 'Something was giving off light', colour: 'green', only: ['filament', 'coal', 'tar', 'tinder'] },
  burning: { lamp: 'On fire', says: 'A tenth of something had burned', colour: 'amber', only: ['coal', 'tar', 'tinder'] },
  steaming: { lamp: 'Steam', says: 'A tenth of the water had boiled away', colour: 'amber', only: 'water' },
  melted: { lamp: 'Ice melted', says: 'Half the ice had melted', colour: 'amber', only: 'ice' },
  rusted: { lamp: 'Rusting', says: 'A quarter of the iron had rusted', colour: 'red', only: 'iron' },
  grown: { lamp: 'Growing', says: 'A quarter of what can grow had grown', colour: 'green', only: ['moss', 'yeast'] },
  burst: { lamp: 'Spores out', says: 'The puffballs burst', colour: 'amber', only: 'puffball' },
  broken: { lamp: 'Breaking', says: 'The breakable pieces were a fifth cracked', colour: 'red', only: BREAKABLE },
  tripped: { lamp: 'Fuse gone', says: 'Half the fuse had burned out', colour: 'red', only: 'fuse' },
  noticed: { lamp: 'Chain seen', says: 'Half the witness had seen the chain go by', colour: 'green', only: 'witness' },
  woken: { lamp: 'Awake', says: 'Half of a sleeping core or fuel had woken', colour: 'green', only: SLEEPERS },
};
/** The lamps worth putting up for a design. */
export const lampsFor = (cells: Uint8Array) => (Object.keys(EVENTS) as EventName[]).filter((name) => { const { only } = EVENTS[name]; return !only || any(cells, [only].flat()); });
