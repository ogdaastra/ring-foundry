import { BOARD } from '../sim/board';
import type { Point } from './strokes';

/** One byte per cell of the board. 1 is inside. */
export type Mask = Uint8Array;

/** Cells whose middle lies inside a closed outline. Loops that cross themselves are filled in too. */
export function inside(outline: Point[]): Mask {
  const mask = new Uint8Array(BOARD * BOARD);
  /** Where the outline crosses the middle of each row, and whether it is going down or up there. */
  const rows = new Map<number, [x: number, way: number][]>();
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const [high, low, way] = a[1] < b[1] ? [a, b, 1] : [b, a, -1];
    for (let y = Math.max(0, Math.ceil(high[1] - 0.5)); y < Math.min(BOARD, low[1] - 0.5); y++) {
      const x = high[0] + ((y + 0.5 - high[1]) / (low[1] - high[1])) * (low[0] - high[0]);
      const row = rows.get(y);
      if (row) row.push([x, way]);
      else rows.set(y, [[x, way]]);
    }
  });
  for (const [y, cuts] of rows) {
    cuts.sort((p, q) => p[0] - q[0]);
    let depth = 0;
    for (let i = 0; i < cuts.length - 1; i++) {
      depth += cuts[i][1];
      if (!depth) continue;
      const end = Math.min(BOARD, Math.ceil(cuts[i + 1][0] - 0.5));
      for (let x = Math.max(0, Math.ceil(cuts[i][0] - 0.5)); x < end; x++) mask[y * BOARD + x] = 1;
    }
  }
  return mask;
}

/** Distance from the middle of every cell to the middle of the nearest cell in the mask. Infinity when the mask is empty. */
export function distanceTo(mask: Mask): Float32Array {
  // Felzenszwalb and Huttenlocher: the lowest of many parabolas, first down each column and then along each row.
  const far = new Float64Array(BOARD * BOARD);
  mask.forEach((on, i) => { far[i] = on ? 0 : Infinity; });
  const line = new Float64Array(BOARD);
  const at = new Int32Array(BOARD);
  const from = new Float64Array(BOARD + 1);
  const pass = (start: number, step: number) => {
    let k = -1;
    for (let q = 0; q < BOARD; q++) {
      line[q] = far[start + q * step];
      if (line[q] === Infinity) continue;
      let cross = -Infinity;
      while (k >= 0) {
        const p = at[k];
        cross = (line[q] + q * q - line[p] - p * p) / (2 * (q - p));
        if (cross > from[k]) break;
        k--;
      }
      if (k < 0) cross = -Infinity;
      at[++k] = q;
      from[k] = cross;
      from[k + 1] = Infinity;
    }
    if (k < 0) return;
    for (let q = 0, n = 0; q < BOARD; q++) {
      while (from[n + 1] < q) n++;
      far[start + q * step] = (q - at[n]) ** 2 + line[at[n]];
    }
  };
  for (let x = 0; x < BOARD; x++) pass(x, BOARD);
  for (let y = 0; y < BOARD; y++) pass(y * BOARD, 1);
  return Float32Array.from(far, Math.sqrt);
}

/** Leaves only a wall just inside the edge of a mask. */
export function hollow(mask: Mask, thick: number): Mask {
  const depth = distanceTo(mask.map((on) => 1 - on));
  return mask.map((on, i) => (on && depth[i] < thick + 0.5 ? 1 : 0));
}

/** The patch of cells around `start` that `joins` accepts. Corners count as touching when `corners` is set. */
export function patch(start: number, joins: (i: number) => boolean, corners = false): Mask {
  const mask = new Uint8Array(BOARD * BOARD);
  if (!joins(start)) return mask;
  const queue = [start];
  mask[start] = 1;
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % BOARD;
    const y = (i - x) / BOARD;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx && dy && !corners) continue;
        if (x + dx < 0 || y + dy < 0 || x + dx >= BOARD || y + dy >= BOARD) continue;
        const j = i + dy * BOARD + dx;
        if (mask[j] || !joins(j)) continue;
        mask[j] = 1;
        queue.push(j);
      }
    }
  }
  return mask;
}

/** The accepted cell nearest to a point, or -1 when none is within `reach`. */
export function nearestCell([px, py]: Point, reach: number, accept: (i: number) => boolean): number {
  let best = -1;
  let least = reach;
  for (let y = Math.max(0, Math.floor(py - reach)); y <= Math.min(BOARD - 1, py + reach); y++) {
    for (let x = Math.max(0, Math.floor(px - reach)); x <= Math.min(BOARD - 1, px + reach); x++) {
      const d = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      if (d <= least && accept(y * BOARD + x)) { least = d; best = y * BOARD + x; }
    }
  }
  return best;
}

const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const apart = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Points at even steps along a line. The first is always the start. */
export function evenly(path: Point[], step: number): Point[] {
  const out: Point[] = [path[0]];
  let need = step;
  for (let i = 1; i < path.length; i++) {
    const far = apart(path[i - 1], path[i]);
    let gone = 0;
    while (far - gone >= need) {
      gone += need;
      out.push(between(path[i - 1], path[i], gone / far));
      need = step;
    }
    need -= far - gone;
  }
  return out;
}

/** Averages each point of a closed line with its neighbours. */
const averaged = (loop: Point[], reach: number): Point[] => loop.map((_, i) => {
  let [x, y] = [0, 0];
  for (let k = -reach; k <= reach; k++) {
    const p = loop[(i + k + loop.length) % loop.length];
    x += p[0];
    y += p[1];
  }
  return [x / (2 * reach + 1), y / (2 * reach + 1)];
});

/** Takes the shake out of a loop drawn by hand. */
export function steady(outline: Point[]): Point[] {
  const loop = evenly([...outline, outline[0]], 1);
  const reach = Math.min(3, Math.floor(loop.length / 10));
  return reach < 1 ? outline : averaged(averaged(loop, reach), reach);
}

/** The outer edges of a mask, one closed line for each separate part, with the holes left out. The inside is on the right. */
export function edges(mask: Mask): Point[][] {
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < BOARD && y < BOARD && mask[y * BOARD + x] === 1;
  const seen = new Uint8Array(BOARD * BOARD);
  const out: Point[][] = [];
  for (let y = 0; y < BOARD; y++) {
    for (let x = 0; x < BOARD; x++) {
      // A top edge not walked yet begins a loop. Walking keeps the inside on the right hand.
      if (!on(x, y) || on(x, y - 1) || seen[y * BOARD + x]) continue;
      const loop: Point[] = [];
      let [cx, cy, dx, dy] = [x, y, 1, 0];
      let area = 0;
      do {
        if (dx === 1) seen[cy * BOARD + cx] = 1;
        loop.push([cx, cy]);
        area += cx * dy - cy * dx;
        cx += dx;
        cy += dy;
        // The two cells ahead of this corner.
        const right = on(cx + (dx - dy - 1) / 2, cy + (dy + dx - 1) / 2);
        const left = on(cx + (dx + dy - 1) / 2, cy + (dy - dx - 1) / 2);
        if (!right) [dx, dy] = [-dy, dx];
        else if (left) [dx, dy] = [dy, -dx];
      } while (cx !== x || cy !== y || dx !== 1);
      if (area > 0) out.push(loop);
    }
  }
  return out;
}

/** Places just inside the outer edge of a mask, spaced evenly along it, starting from the top of each part. */
export function alongEdge(mask: Mask, count: number, depth: number): Point[] {
  const loops = edges(mask).map((loop) => {
    const soft = loop.length > 12 ? averaged(averaged(loop, 2), 2) : loop;
    return { soft, long: soft.reduce((n, p, i) => n + apart(p, soft[(i + 1) % soft.length]), 0) };
  }).sort((a, b) => b.long - a.long);
  const out: Point[] = [];
  let long = loops.reduce((n, l) => n + l.long, 0);
  for (const loop of loops) {
    // What is left is shared out by length, longest first, so the total always comes out right.
    const share = Math.min(count - out.length, Math.max(1, Math.round(((count - out.length) * loop.long) / long)));
    long -= loop.long;
    if (share < 1) break;
    const closed = [...loop.soft, loop.soft[0]];
    const spots = evenly(closed, loop.long / share).slice(0, share);
    for (const p of spots) {
      let i = 0;
      loop.soft.forEach((q, k) => { if (apart(p, q) < apart(p, loop.soft[i])) i = k; });
      const n = loop.soft.length;
      const [a, b] = [loop.soft[(i - 2 + n) % n], loop.soft[(i + 2) % n]];
      const far = apart(a, b) || 1;
      out.push([p[0] - ((b[1] - a[1]) / far) * depth, p[1] + ((b[0] - a[0]) / far) * depth]);
    }
  }
  return out;
}

/** Outlines in a circle of radius 1, with the top pointing up. */
const polar = (n: number, radius: (i: number) => number): Point[] => Array.from({ length: n }, (_, i): Point => {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2;
  return [Math.cos(a) * radius(i), Math.sin(a) * radius(i)];
});
const curve = (n: number, at: (a: number) => Point): Point[] => Array.from({ length: n }, (_, i) => at((i / n) * Math.PI * 2));
const regular = (n: number) => polar(n, () => 1);

export const STAMPS = {
  oval: { label: 'Oval', outline: curve(72, (a) => [Math.cos(a) * 0.6, Math.sin(a)]) },
  half: { label: 'Half moon', outline: curve(72, (a) => (a < Math.PI ? [-Math.cos(a), 0] : [-Math.cos(a), Math.sin(a)])) },
  crescent: { label: 'Crescent', outline: [
    ...Array.from({ length: 40 }, (_, i): Point => { const a = -0.6 + (i / 39) * (Math.PI + 1.2); return [Math.cos(a), -Math.sin(a) * 0.95]; }),
    ...Array.from({ length: 40 }, (_, i): Point => { const a = Math.PI + 0.42 - (i / 39) * (Math.PI + 0.84); return [Math.cos(a) * 0.72, 0.28 - Math.sin(a) * 0.72]; }),
  ] },
  triangle: { label: 'Triangle', outline: regular(3) },
  square: { label: 'Square', outline: [[-0.71, -0.71], [0.71, -0.71], [0.71, 0.71], [-0.71, 0.71]] },
  pentagon: { label: 'Pentagon', outline: regular(5) },
  hexagon: { label: 'Hexagon', outline: regular(6) },
  star: { label: 'Star', outline: polar(10, (i) => (i % 2 ? 0.45 : 1)) },
  gear: { label: 'Gear', outline: polar(48, (i) => (i % 6 < 3 ? 1 : 0.76)) },
  flower: { label: 'Flower', outline: polar(120, (i) => 0.75 + 0.25 * Math.cos((i / 120) * Math.PI * 12)) },
  cross: { label: 'Cross', outline: [[-0.3, -1], [0.3, -1], [0.3, -0.3], [1, -0.3], [1, 0.3], [0.3, 0.3], [0.3, 1], [-0.3, 1], [-0.3, 0.3], [-1, 0.3], [-1, -0.3], [-0.3, -0.3]] },
  heart: { label: 'Heart', outline: curve(90, (a) => [Math.sin(a) ** 3 * 0.95, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17]) },
  drop: { label: 'Drop', outline: curve(90, (a) => [Math.sin(a) * Math.sin(a / 2) ** 1.5 * 0.75, -Math.cos(a)]) },
  arrow: { label: 'Arrow', outline: [[0, -1], [0.75, -0.1], [0.28, -0.1], [0.28, 1], [-0.28, 1], [-0.28, -0.1], [-0.75, -0.1]] },
} satisfies Record<string, { label: string; outline: Point[] }>;
export type Stamp = keyof typeof STAMPS;

/** A stamp with its middle at one point and its top at another. */
export function stampOutline(stamp: Stamp, [cx, cy]: Point, top: Point): Point[] {
  // The way from the middle to the top, which is up in the outline.
  const [ux, uy] = [top[0] - cx, top[1] - cy];
  return (STAMPS[stamp].outline as Point[]).map(([x, y]): Point => [cx - x * uy - y * ux, cy + x * ux - y * uy]);
}
