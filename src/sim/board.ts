import { awakeAtRest, WAKE_FROM } from './deep';
import { CORES, FUELS, MAT, MATERIALS, amountOf } from './materials';
import { layersOf } from './pieces';

/** Cells along one side of the board. */
export const BOARD = 256;
/** How far the drawing area reaches from the centre to each side. All of the board that shows can be drawn on. */
export const REACH = 100;
/** The board was once a circle of this radius. The starters and missions made then still keep to it. */
export const MAX_RADIUS = 92;
/** How fast a burn front crosses the charge, in cells per unit of time. */
export const BURN_SPEED = 2.2;

/** How many cells the screen shows from side to side. */
export const VIEW_CELLS = 2 * REACH;

/** Where a spark sits, in cells from the top left corner of the board. */
export type Spark = [x: number, y: number];

/** Whether a point lies on the part of the board that can be drawn on. */
export const onBoard = ([x, y]: Spark): boolean => Math.abs(x - BOARD / 2) < REACH && Math.abs(y - BOARD / 2) < REACH;

/** What the player draws. Treat it as read-only: every edit builds a new one. */
export interface Drawing {
  /** One material id per cell, row by row from the top left. 0 is empty. */
  cells: Uint8Array;
  sparks: Spark[];
}

export interface Design extends Drawing {
  name: string;
  seed: number;
  /** Runs the deep rules even without a material that needs them. */
  deep?: boolean;
}

export type Quality = 'low' | 'medium' | 'high';
export const PARTICLES_PER_CELL: Record<Quality, number> = { low: 1, medium: 2, high: 4 };

export const FLOATS_PER_PARTICLE = 12;

export interface Board extends Drawing {
  /** When the burn front reaches each cell. Infinity where it never does. */
  burnTime: Float32Array;
}

export const boardOf = ({ cells, sparks }: Drawing): Board => ({ cells, sparks, burnTime: burnTimes(cells, sparks) });

/** Charge cells a spark lights directly, with their distance from it. None means the spark does nothing. */
export function litBy([sx, sy]: Spark, cells: Uint8Array): [cell: number, distance: number][] {
  const lit: [number, number][] = [];
  for (let y = Math.max(0, Math.floor(sy) - 3); y <= Math.min(BOARD - 1, sy + 3); y++) {
    for (let x = Math.max(0, Math.floor(sx) - 3); x <= Math.min(BOARD - 1, sx + 3); x++) {
      const i = y * BOARD + x;
      if (cells[i] === MAT.charge) lit.push([i, Math.hypot(x + 0.5 - sx, y + 0.5 - sy)]);
    }
  }
  return lit;
}

/** Shortest travel time through charge cells from the nearest spark. */
export function burnTimes(cells: Uint8Array, sparks: Spark[]): Float32Array {
  const time = new Float32Array(BOARD * BOARD).fill(Infinity);
  const heap: [number, number][] = [];
  /** Records a time if it is the best so far. Rounds first, so stored and queued times compare equal. */
  const offer = (exact: number, i: number) => {
    const t = Math.fround(exact);
    if (!(t < time[i])) return;
    time[i] = t;
    heap.push([t, i]);
    let n = heap.length - 1;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (heap[p][0] <= heap[n][0]) break;
      [heap[p], heap[n]] = [heap[n], heap[p]];
      n = p;
    }
  };
  const pop = () => {
    const first = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1;
        const r = l + 1;
        let s = n;
        if (l < heap.length && heap[l][0] < heap[s][0]) s = l;
        if (r < heap.length && heap[r][0] < heap[s][0]) s = r;
        if (s === n) break;
        [heap[s], heap[n]] = [heap[n], heap[s]];
        n = s;
      }
    }
    return first;
  };
  // Seed a small patch with true distances, so fronts start out round.
  for (const spark of sparks) for (const [i, far] of litBy(spark, cells)) offer(far / BURN_SPEED, i);
  // Knight moves as well as straight and diagonal ones keep the front close to round.
  const moves: [number, number, number][] = [];
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const far = Math.max(Math.abs(dx), Math.abs(dy));
      if (far === 0 || (far === 2 && Math.abs(dx * dy) !== 2)) continue;
      moves.push([dx, dy, Math.hypot(dx, dy) / BURN_SPEED]);
    }
  }
  while (heap.length) {
    const [t, i] = pop();
    if (t > time[i]) continue;
    const x = i % BOARD;
    const y = (i - x) / BOARD;
    for (const [dx, dy, cost] of moves) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= BOARD || ny >= BOARD) continue;
      const j = ny * BOARD + nx;
      if (cells[j] === MAT.charge) offer(t + cost, j);
    }
  }
  return time;
}

/** Small seeded generator, so a design plus a seed always builds the same particles. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Material id in the low bits, burn time in 1/32 units above bit 16. All ones means "never". */
export function packTag(id: number, burnTime: number): number {
  const ticks = Number.isFinite(burnTime) ? Math.min(Math.round(burnTime * 32), 0xfffe) : 0xffff;
  return ((ticks << 16) | id) >>> 0;
}

const OFFSETS: Record<Quality, [number, number][]> = {
  low: [[0.5, 0.5]],
  medium: [[0.25, 0.25], [0.75, 0.75]],
  high: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]],
};

export interface ParticleSet {
  data: Float32Array<ArrayBuffer>;
  count: number;
  /** Total amount of every core and of every fuel, counted in particles of the plain kinds. */
  coreCount: number;
  fuelCount: number;
}

/** With `layered`, each piece also carries its layer in bits 9 and 10 of its tag. */
export function buildParticles(board: Board, quality: Quality, seed: number, layered = false): ParticleSet {
  const layers = layered ? layersOf(board.cells) : null;
  const offsets = OFFSETS[quality];
  const filled = board.cells.reduce((n, id) => n + (id ? 1 : 0), 0);
  const count = filled * offsets.length;
  const data = new Float32Array(count * FLOATS_PER_PARTICLE);
  const tags = new Uint32Array(data.buffer);
  const random = mulberry32(seed);
  const jitter = 0.12 / Math.sqrt(offsets.length);
  let o = 0;
  /** Cores and fuels that sleep and wake keep how awake they are where charge keeps its burn time. */
  const awake = new Map<number, number>();
  for (const id of new Set(board.cells)) if (id >= WAKE_FROM) awake.set(id, awakeAtRest(id) * 65535);
  for (let y = 0; y < BOARD; y++) {
    for (let x = 0; x < BOARD; x++) {
      const i = y * BOARD + x;
      const id = board.cells[i];
      if (!id) continue;
      for (const [ox, oy] of offsets) {
        data[o] = x + ox + (random() - 0.5) * 2 * jitter;
        data[o + 1] = y + oy + (random() - 0.5) * 2 * jitter;
        data[o + 8] = 1; // volume compared with rest; heat (9) and share burned (10) start at 0
        tags[o + 11] = (awake.has(id) ? (awake.get(id)! << 16) | id : packTag(id, id === MAT.charge ? board.burnTime[i] : Infinity)) | (layers ? layers[i] << 9 : 0);
        o += FLOATS_PER_PARTICLE;
      }
    }
  }
  return { data, count, coreCount: amountOf(CORES, board.cells) * offsets.length, fuelCount: amountOf(FUELS, board.cells) * offsets.length };
}

/** Energy released, scaled so a good five-layer design lands near 100. */
export function scoreOf(coreBurned: number, fuelBurned: number, perCell: number): number {
  const core = (coreBurned / perCell) * MATERIALS.core.density * MATERIALS.core.energy;
  const fuel = (fuelBurned / perCell) * MATERIALS.fuel.density * MATERIALS.fuel.energy;
  return (core + fuel) / SCORE_UNIT;
}
export const SCORE_UNIT = 2500;
