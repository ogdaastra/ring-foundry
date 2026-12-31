import { MAX_SPARKS, inBounds, sparkCircle } from '../design';
import { BOARD, MAX_RADIUS, type Drawing, type Spark } from '../sim/board';
import { MAT } from '../sim/materials';

export type Tool = 'brush' | 'ring' | 'disc' | 'box' | 'fill' | 'spark';
/** How many copies each mark makes: itself, left and right, both ways, or both ways and across the diagonals. */
export type Mirror = 1 | 2 | 4 | 8;
export type Point = [x: number, y: number];

export interface Settings {
  tool: Tool;
  /** Material id. 0 erases. */
  material: number;
  /** Brush width in cells. */
  size: number;
  mirror: Mirror;
  /** Leave cells that already hold something alone. */
  onlyEmpty: boolean;
  /** Pull marks onto the centre and existing ring edges. */
  snap: boolean;
}

const C = BOARD / 2;
const SPARK_REACH = 4;

export const fromCentre = ([x, y]: Point) => Math.hypot(x - C, y - C);

export function reflect([x, y]: Point, mirror: Mirror): Point[] {
  const out: Point[] = [[x, y]];
  if (mirror >= 2) out.push(...out.map(([a, b]): Point => [BOARD - a, b]));
  if (mirror >= 4) out.push(...out.map(([a, b]): Point => [a, BOARD - b]));
  if (mirror >= 8) out.push(...out.map(([a, b]): Point => [b, a]));
  return out;
}

/** Kept because the board asks on every pointer move, and finished cells never change. */
const edgesOf = new WeakMap<Uint8Array, number[]>();

/** Whole-number distances from the centre where one mostly solid ring gives way to another. */
export function ringEdges(cells: Uint8Array): number[] {
  const known = edgesOf.get(cells);
  if (known) return known;
  const counts = Array.from({ length: MAX_RADIUS + 1 }, () => new Map<number, number>());
  for (let y = 0; y < BOARD; y++) {
    for (let x = 0; x < BOARD; x++) {
      const band = counts[Math.floor(fromCentre([x + 0.5, y + 0.5]))];
      const id = cells[y * BOARD + x];
      band?.set(id, (band.get(id) ?? 0) + 1);
    }
  }
  const main = counts.map((band) => {
    const total = [...band.values()].reduce((a, b) => a + b, 0);
    for (const [id, n] of band) if (n > total * 0.6) return id;
    return -1;
  });
  const edges = main.flatMap((id, r) => (r > 0 && id !== main[r - 1] ? [r] : []));
  edgesOf.set(cells, edges);
  return edges;
}

/** Where a ring starts when the pointer goes down at this point. */
export function ringStart(cells: Uint8Array, at: Point, snap: boolean): number {
  const r = fromCentre(at);
  const near = snap ? [0, ...ringEdges(cells)].filter((e) => Math.abs(e - r) <= 3).sort((a, b) => Math.abs(a - r) - Math.abs(b - r)) : [];
  return near[0] ?? Math.min(Math.round(r), MAX_RADIUS);
}

/** Centre of a disc: the middle of the board when close to it, otherwise the nearest cell corner. */
export const discCentre = (at: Point, snap: boolean): Point =>
  (snap && fromCentre(at) <= 3 ? [C, C] : [Math.round(at[0]), Math.round(at[1])]);

export const discRadius = (centre: Point, to: Point) => Math.round(Math.hypot(to[0] - centre[0], to[1] - centre[1]));

/** Brush centre that gives every width the same shape wherever it lands. */
export const brushCentre = ([x, y]: Point, size: number): Point =>
  (size % 2 ? [Math.floor(x) + 0.5, Math.floor(y) + 0.5] : [Math.round(x), Math.round(y)]);

/**
 * Applies one mark. `path` runs from where the pointer went down to where it is
 * now. Returns the same drawing when nothing would change.
 */
export function applyStroke(base: Drawing, path: Point[], s: Settings): Drawing {
  const from = path[0];
  const to = path[path.length - 1];
  if (s.tool === 'spark') return toggleSparks(base, to, s);

  const cells = base.cells.slice();
  let changed = false;
  const paint = (x: number, y: number) => {
    if (!inBounds(x, y)) return;
    for (const [mx, my] of reflect([x + 0.5, y + 0.5], s.mirror)) {
      const i = Math.floor(my) * BOARD + Math.floor(mx);
      if (cells[i] === s.material || (s.onlyEmpty && s.material && cells[i])) continue;
      cells[i] = s.material;
      changed = true;
    }
  };
  const round = ([cx, cy]: Point, inner: number, outer: number) => {
    for (let y = Math.max(0, Math.floor(cy - outer)); y < Math.min(BOARD, cy + outer); y++) {
      for (let x = Math.max(0, Math.floor(cx - outer)); x < Math.min(BOARD, cx + outer); x++) {
        const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (r >= inner && r < outer) paint(x, y);
      }
    }
  };

  if (s.tool === 'brush') {
    let last = from;
    for (const next of path) {
      const steps = Math.max(1, Math.ceil(Math.hypot(next[0] - last[0], next[1] - last[1]) * 2));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        // The small extra keeps a one-cell brush from missing its own cell.
        round(brushCentre([last[0] + (next[0] - last[0]) * t, last[1] + (next[1] - last[1]) * t], s.size), 0, s.size / 2 + 0.01);
      }
      last = next;
    }
  } else if (s.tool === 'ring') {
    const a = ringStart(base.cells, from, s.snap);
    const b = Math.round(fromCentre(to));
    round([C, C], Math.min(a, b), Math.min(Math.max(a, b), MAX_RADIUS));
  } else if (s.tool === 'disc') {
    const centre = discCentre(from, s.snap);
    round(centre, 0, discRadius(centre, to));
  } else if (s.tool === 'box') {
    const lo = (i: 0 | 1) => Math.max(0, Math.floor(Math.min(from[i], to[i])));
    const hi = (i: 0 | 1) => Math.min(BOARD - 1, Math.floor(Math.max(from[i], to[i])));
    for (let y = lo(1); y <= hi(1); y++) for (let x = lo(0); x <= hi(0); x++) paint(x, y);
  } else {
    for (const seed of reflect(to, s.mirror)) changed = flood(cells, seed, s) || changed;
  }
  return changed ? { cells, sparks: base.sparks } : base;
}

/** Fills the patch of matching cells around a point. */
function flood(cells: Uint8Array, [px, py]: Point, s: Settings): boolean {
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  if (!inBounds(x0, y0)) return false;
  const was = cells[y0 * BOARD + x0];
  if (was === s.material || (s.onlyEmpty && s.material && was)) return false;
  const queue = [y0 * BOARD + x0];
  cells[queue[0]] = s.material;
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % BOARD;
    const y = (i - x) / BOARD;
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      const j = ny * BOARD + nx;
      if (!inBounds(nx, ny) || cells[j] !== was) continue;
      cells[j] = s.material;
      queue.push(j);
    }
  }
  return true;
}

const near = (a: Point, b: Point, reach: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) < reach;

/** Adds a spark, or takes away the one already there. Erasing only takes away. */
function toggleSparks(base: Drawing, at: Point, s: Settings): Drawing {
  const spots = reflect([Math.round(at[0] * 2) / 2, Math.round(at[1] * 2) / 2], s.mirror);
  const kept = base.sparks.filter((spark) => !spots.some((spot) => near(spark, spot, SPARK_REACH)));
  if (kept.length < base.sparks.length) return { cells: base.cells, sparks: kept };
  if (!s.material || fromCentre(at) >= MAX_RADIUS) return base;
  const sparks: Spark[] = [...base.sparks];
  for (const spot of spots) if (sparks.length < MAX_SPARKS && !sparks.some((o) => near(o, spot, SPARK_REACH))) sparks.push(spot);
  return sparks.length > base.sparks.length ? { cells: base.cells, sparks } : base;
}

/** Replaces every spark with an even circle of them, just inside the outer edge of the charge. */
export function spreadSparks(base: Drawing, count: number): Drawing {
  const edge = (a: number) => {
    for (let r = MAX_RADIUS; r > 0; r -= 0.25) {
      if (base.cells[Math.floor(C + Math.sin(a) * r) * BOARD + Math.floor(C + Math.cos(a) * r)] === MAT.charge) return r;
    }
    return 0;
  };
  const found = sparkCircle(count, () => 1).map(([x, y]) => edge(Math.atan2(y - C, x - C)));
  const hits = found.filter((r) => r > 0).sort((a, b) => a - b);
  if (!hits.length) return base;
  // A round charge is only jagged because cells are square, so give all its sparks one distance.
  const middle = hits[hits.length >> 1];
  const isRound = hits.length === count && hits[count - 1] - hits[0] < 2;
  const sparks = sparkCircle(count, (a) => (isRound ? middle : edge(a)) - 1.5)
    .filter((_, i) => found[i] > 0);
  return { cells: base.cells, sparks };
}
