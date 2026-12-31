import { ringDesign, type Layer } from '../design';
import { mulberry32, type Design } from '../sim/board';
import type { MaterialName } from '../sim/materials';
import { cost, count, reach, weight, type Goal } from './facts';
import { atMost, calm, costAtMost, restAtMost, score, sparksAtMost, weighsAtMost, without, type Mission } from './kit';
import { FIRED } from './orders-data';

/**
 * Orders are missions made from a number. Each one is built round a design that
 * test/orders.mjs really fired, and its goals leave that design a little room.
 * So every order can be filled, and the same number gives the same order everywhere.
 */
export interface FiredRow {
  sparks: number;
  layers: Layer[];
  /** Measured by the simulation at medium detail. */
  rest: number;
  score: number;
  /** Read off the drawing. */
  cost: number;
  weight: number;
  reach: number;
  core: number;
}

/** The part of a row that is read off the drawing. */
export const measure = (d: Design) => ({ cost: cost(d), weight: Math.round(weight(d)), reach: Math.round(reach(d)), core: count(d, 'core') });

export const MAX_ORDER = 9999;
const LEVELS = [{ word: 'An easy one', share: 0.2 }, { word: 'A fair one', share: 0.08 }, { word: 'A hard one', share: 0.02 }];

const CLIENTS = [
  'The Sollen Salt Company has a crust that will not crack.',
  'The film studio wants a sunrise, and the real one was late.',
  'The harbour board has lost patience with a sandbank.',
  'The observatory would like a flash to set its clocks by.',
  'The opera is doing the one with the volcano.',
  'The railway has met a hill.',
  'The university wants something loud for its open day.',
  'The seismograph in Tarn has been flat for a year, and its keeper is worried.',
  'The weather office wants to know if it can move a cloud.',
  'The mountain rescue has some snow it does not trust.',
  'The mayor wants to end the fair with something people will remember.',
  'The Ministry has sent a form with every box ticked. We think they mean this.',
];
const THANKS = [
  'They have paid, and they have asked for your name. I gave them mine.',
  'The client writes that it was “ample”.',
  'Paid in full, partly in salt.',
  'They would like another next year. I have told them next year costs more.',
  'A thank you card has come. Petra has pinned it up over the hole in the wall.',
];

interface Limit { goal: Goal; fits: (row: FiredRow) => boolean; outline?: Mission['outline']; calm?: boolean }
const upTo = (value: number, step: number) => Math.ceil(value / step) * step;
const uses = (row: FiredRow, material: MaterialName) => row.layers.some(([m]) => m === material);

/** Every kind of limit that this design would meet. */
function limitsFor(row: FiredRow): Limit[] {
  const most = (key: 'cost' | 'weight' | 'core' | 'sparks' | 'rest', value: number, goal: (n: number) => Goal): Limit => ({ goal: goal(value), fits: (r) => r[key] <= value });
  const wide = Math.ceil(row.reach) + 1;
  const out: Limit[] = [
    most('cost', upTo(row.cost * 1.04, 100), costAtMost),
    most('weight', upTo(row.weight * 1.04, 100), weighsAtMost),
    most('core', upTo(row.core * 1.04, 10), (n) => atMost('core', n)),
    { goal: { text: `Within ${wide} cells of the centre`, read: (f) => reach(f.design), most: wide }, fits: (r) => r.reach <= wide, outline: { shape: 'circle', r: wide } },
  ];
  if (row.sparks <= 8) out.push(most('sparks', row.sparks, sparksAtMost));
  if (row.rest <= 0.88) out.push({ ...most('rest', upTo(row.rest * 100 + 1, 2) / 100, restAtMost), calm: true });
  for (const material of ['shell', 'mirror'] as const) if (!uses(row, material)) out.push({ goal: without(material), fits: (r) => !uses(r, material) });
  return out;
}

const good = FIRED.filter((r) => r.rest <= 0.97 && r.score >= 12);

export interface Order extends Mission {
  number: number;
  level: string;
  /** The design it was built round, for the tests. */
  answer: FiredRow;
}

export function order(number: number, id = `order-${number}`, name = `Order ${number}`): Order {
  const random = mulberry32(Math.imul(number + 1, 2654435761));
  const pick = <T>(all: T[]) => all[Math.floor(random() * all.length)];
  const level = pick(LEVELS);
  let choice: { row: FiredRow; least: number; limits: Limit[]; off: number } | undefined;
  // Tries some pairs of limits and keeps the one that comes closest to the wanted difficulty.
  for (let i = 0; i < 24; i++) {
    const row = pick(good);
    const least = Math.floor(row.score * 0.9);
    const all = limitsFor(row);
    const first = pick(all);
    const second = pick(all.filter((l) => l !== first && !(l.outline && first.outline)));
    const share = FIRED.filter((r) => r.rest <= 0.99 && r.score >= least && first.fits(r) && second.fits(r)).length / FIRED.length;
    const off = Math.abs(Math.log(share / level.share));
    if (!choice || off < choice.off) choice = { row, least, limits: [first, second], off };
  }
  const { row, least, limits } = choice!;
  const edges: number[] = [];
  let edge = 0;
  for (const [, thickness] of row.layers) edges.push(edge += thickness);
  const words = row.layers.map(([m]) => m === 'void' ? 'a gap' : m);
  return {
    id, number, level: level.word, answer: row,
    title: name,
    from: 'sack',
    says: pick(CLIENTS),
    brief: `${level.word}. Draw it any way you like, as long as it meets the client’s terms.`,
    // A client who wants it calmer than usual has already said so.
    goals: [...limits.map((l) => l.goal), ...(limits.some((l) => l.calm) ? [] : [calm]), score(least)],
    extra: score(Math.floor(row.score * 0.98)),
    hint: `The archive has one that works. From the middle outward it goes ${words.slice(0, -1).join(', ')} and ${words.at(-1)}, with ${row.sparks} sparks.`,
    marks: edges.slice(0, 2).map((r) => ({ shape: 'circle', r })),
    outline: limits.find((l) => l.outline)?.outline,
    start: ringDesign(name, 8, [['core', 9], ['shell', 4], ['charge', 14]]),
    after: { from: 'sack', text: pick(THANKS) },
  };
}

const two = (n: number) => String(n).padStart(2, '0');
/** The player's own date, because the day should change at their midnight. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** The same day gives everybody the same order, with no server to ask. */
export function orderOfDay(day: Date): Order {
  const key = dayKey(day);
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const number = ((h ^ (h >>> 15)) >>> 0) % (MAX_ORDER + 1);
  return order(number, `order-${key}`, `Order of ${day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`);
}

const DAY = /^order-(\d{4})-(\d\d)-(\d\d)$/;

/** Rebuilds an order from its id. */
export function orderById(id: string | null): Order | undefined {
  const day = id?.match(DAY);
  if (day) {
    const date = new Date(+day[1], +day[2] - 1, +day[3]);
    return dayKey(date) === day.slice(1).join('-') ? orderOfDay(date) : undefined;
  }
  const number = id?.match(/^order-(\d{1,4})$/);
  return number ? order(+number[1]) : undefined;
}

export const isOrder = (mission: Mission): mission is Order => 'number' in mission;

/** Orders filled in all, and days in a row up to today. Today not being done yet does not break the run. */
export function orderRecord(ids: string[], today: Date) {
  const done = new Set(ids);
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let streak = 0;
  if (!done.has(`order-${dayKey(day)}`)) day.setDate(day.getDate() - 1);
  while (done.has(`order-${dayKey(day)}`)) { streak++; day.setDate(day.getDate() - 1); }
  return { filled: ids.filter((id) => id.startsWith('order-')).length, streak };
}
