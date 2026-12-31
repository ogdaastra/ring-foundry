import { MAT, MATERIALS, type MaterialName } from './materials';

/** Cells along one side of the board. */
export const BOARD = 256;
/** Designs must stay inside this radius so there is room to watch them burst. */
export const MAX_RADIUS = 92;
/** How fast a burn front crosses the charge, in cells per unit of time. */
export const BURN_SPEED = 2.2;

export interface Layer { material: MaterialName; thickness: number }
export interface Design {
  name: string;
  /** From the centre outward. */
  layers: Layer[];
  /** How many sparks sit around the outer edge of the charge. */
  sparks: number;
  seed: number;
}

export type Quality = 'low' | 'medium' | 'high';
export const PARTICLES_PER_CELL: Record<Quality, number> = { low: 1, medium: 2, high: 4 };

export const FLOATS_PER_PARTICLE = 12;

export interface Board {
  cells: Uint8Array;
  sparks: [number, number][];
  /** When the burn front reaches each cell. Infinity where it never does. */
  burnTime: Float32Array;
}

export function radiusOf(design: Design): number {
  return design.layers.reduce((r, l) => r + l.thickness, 0);
}

export function rasterise(design: Design): Board {
  const cells = new Uint8Array(BOARD * BOARD);
  const c = BOARD / 2;
  let edge = 0;
  let chargeEdge = 0;
  const bands = design.layers.map((l) => {
    edge += l.thickness;
    if (l.material === 'charge') chargeEdge = edge;
    return { edge: Math.min(edge, MAX_RADIUS), id: MAT[l.material] };
  });
  for (let y = 0; y < BOARD; y++) {
    for (let x = 0; x < BOARD; x++) {
      const r = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      const band = bands.find((b) => r < b.edge);
      if (band) cells[y * BOARD + x] = band.id;
    }
  }
  const sparks: [number, number][] = [];
  if (chargeEdge > 0) {
    const r = Math.min(chargeEdge, MAX_RADIUS) - 1.5;
    for (let i = 0; i < design.sparks; i++) {
      const a = (i / design.sparks) * Math.PI * 2 - Math.PI / 2;
      sparks.push([c + Math.cos(a) * r, c + Math.sin(a) * r]);
    }
  }
  return { cells, sparks, burnTime: burnTimes(cells, sparks) };
}

/** Shortest travel time through charge cells from the nearest spark. */
export function burnTimes(cells: Uint8Array, sparks: [number, number][]): Float32Array {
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
  for (const [sx, sy] of sparks) {
    // Seed a small patch with true distances, so fronts start out round.
    for (let y = Math.floor(sy) - 3; y <= sy + 3; y++) {
      for (let x = Math.floor(sx) - 3; x <= sx + 3; x++) {
        const i = y * BOARD + x;
        if (cells[i] !== MAT.charge) continue;
        offer(Math.hypot(x + 0.5 - sx, y + 0.5 - sy) / BURN_SPEED, i);
      }
    }
  }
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
  /** Total weight of core and of fuel, used to turn burn totals into a score. */
  coreCount: number;
  fuelCount: number;
}

export function buildParticles(board: Board, quality: Quality, seed: number): ParticleSet {
  const offsets = OFFSETS[quality];
  const filled = board.cells.reduce((n, id) => n + (id ? 1 : 0), 0);
  const count = filled * offsets.length;
  const data = new Float32Array(count * FLOATS_PER_PARTICLE);
  const tags = new Uint32Array(data.buffer);
  const random = mulberry32(seed);
  const jitter = 0.12 / Math.sqrt(offsets.length);
  let o = 0;
  let coreCount = 0;
  let fuelCount = 0;
  for (let y = 0; y < BOARD; y++) {
    for (let x = 0; x < BOARD; x++) {
      const i = y * BOARD + x;
      const id = board.cells[i];
      if (!id) continue;
      for (const [ox, oy] of offsets) {
        data[o] = x + ox + (random() - 0.5) * 2 * jitter;
        data[o + 1] = y + oy + (random() - 0.5) * 2 * jitter;
        data[o + 8] = 1; // volume compared with rest; heat (9) and share burned (10) start at 0
        tags[o + 11] = packTag(id, id === MAT.charge ? board.burnTime[i] : Infinity);
        if (id === MAT.core) coreCount++;
        if (id === MAT.fuel) fuelCount++;
        o += FLOATS_PER_PARTICLE;
      }
    }
  }
  return { data, count, coreCount, fuelCount };
}

/** Energy released, scaled so a good five-layer design lands near 100. */
export function scoreOf(coreBurned: number, fuelBurned: number, perCell: number): number {
  const core = (coreBurned / perCell) * MATERIALS.core.density * MATERIALS.core.energy;
  const fuel = (fuelBurned / perCell) * MATERIALS.fuel.density * MATERIALS.fuel.energy;
  return (core + fuel) / SCORE_UNIT;
}
export const SCORE_UNIT = 2500;
