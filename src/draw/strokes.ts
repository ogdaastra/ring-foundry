import { MAX_SPARKS, inBounds, sparkCircle } from '../design';
import { BOARD, REACH, onBoard, type Drawing, type Spark } from '../sim/board';
import { MAT } from '../sim/materials';
import { alongEdge, distanceTo, evenly, hollow, inside, nearestCell, patch, stampOutline, steady, type Mask, type Stamp } from './shapes';

export type Tool = 'brush' | 'shape' | 'line' | 'ring' | 'disc' | 'box' | 'stamp' | 'wrap' | 'fill' | 'select' | 'move' | 'spark';
/** How many copies each mark makes: itself, left and right, both ways, or both ways and across the diagonals. */
export type Mirror = 1 | 2 | 4 | 8;
/** By hand, corner to corner, or out from the middle. */
export type Area = 'loop' | 'box' | 'round';
export type Point = [x: number, y: number];

export interface Settings {
  tool: Tool;
  /** Material id. 0 erases. */
  material: number;
  /** Width of the brush, of a line and of a hollow shape's wall, in cells. */
  size: number;
  mirror: Mirror;
  /** Leave cells that already hold something alone. */
  onlyEmpty: boolean;
  /** Pull marks onto the centre and existing ring edges. */
  snap: boolean;
  /** Draw only the wall of a shape. */
  hollow: boolean;
  /** Take the shake out of shapes drawn by hand. */
  smooth: boolean;
  stamp: Stamp;
  /** Cells between sparks that are drawn as a trail. */
  gap: number;
  /** Move everything that touches, not only one material. */
  whole: boolean;
  /** The outline the Select tool draws. */
  area: Area;
}

/** Tools that draw a closed shape, which can be hollow. */
export const CLOSED: readonly Tool[] = ['shape', 'disc', 'box', 'stamp'];
/** Tools that draw one shape at a size. A click without a drag puts down another of the last size. */
export const SIZED: readonly Tool[] = ['disc', 'box', 'stamp'];
/** Tools that pick things up instead of drawing. */
export const HOLDING: readonly Tool[] = ['select', 'move'];
export const usesWidth = (s: Settings) => s.tool === 'brush' || s.tool === 'line' || (s.hollow && CLOSED.includes(s.tool));

const C = BOARD / 2;
const SPARK_REACH = 4;
/** Rings can grow until they reach the corners. */
export const WIDEST = Math.ceil(REACH * Math.SQRT2);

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
  const counts = Array.from({ length: REACH }, () => new Map<number, number>());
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
  return near[0] ?? Math.min(Math.round(r), WIDEST);
}

/** Centre of a disc: the middle of the board when close to it, otherwise the nearest cell corner. */
export const discCentre = (at: Point, snap: boolean): Point =>
  (snap && fromCentre(at) <= 3 ? [C, C] : [Math.round(at[0]), Math.round(at[1])]);

export const discRadius = (centre: Point, to: Point) => Math.round(Math.hypot(to[0] - centre[0], to[1] - centre[1]));

/** Brush centre that gives every width the same shape wherever it lands. */
export const brushCentre = ([x, y]: Point, size: number): Point =>
  (size % 2 ? [Math.floor(x) + 0.5, Math.floor(y) + 0.5] : [Math.round(x), Math.round(y)]);

/** Where a line, or the top of a stamp, ends. Snapping turns it to the nearest of 24 directions. */
export function turned(from: Point, to: Point, snap: boolean): Point {
  if (!snap) return to;
  const step = Math.PI / 12;
  const a = Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) / step) * step;
  const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return [from[0] + Math.cos(a) * far, from[1] + Math.sin(a) * far];
}

/** The outline of a selection dragged from one point to another, or along a path by hand. */
export function areaOutline(area: Area, path: Point[]): Point[] {
  const [x0, y0] = path[0];
  const [x1, y1] = path[path.length - 1];
  if (area === 'box') return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]): Point => [Math.round(x), Math.round(y)]);
  if (area === 'loop') return path;
  const r = Math.hypot(x1 - x0, y1 - y0);
  return Array.from({ length: 90 }, (_, i): Point => [x0 + Math.cos((i / 45) * Math.PI) * r, y0 + Math.sin((i / 45) * Math.PI) * r]);
}

/** What Wrap works out about the piece under the pointer. It stays the same for a whole drag, so the last answer is kept. */
interface Around { cells: Uint8Array; start: number; piece: Mask; region: Mask; out: Float32Array; deep: Float32Array }
let lastAround: Around | null = null;
function around(cells: Uint8Array, start: number, piece: Mask, open: number): Around {
  if (lastAround?.cells === cells && lastAround.start === start && lastAround.region[open]) return lastAround;
  // Only the side the pointer is on, so a hollow piece can be wrapped outside or lined inside.
  const region = patch(open, (i) => !piece[i]);
  lastAround = { cells, start, piece, region, out: distanceTo(piece), deep: distanceTo(region) };
  return lastAround;
}

/**
 * Follows the edge of whatever is under the first point. Dragging away from it adds
 * a layer of even thickness, and dragging into it changes its outer skin.
 */
export function wrapLayer(cells: Uint8Array, from: Point, to: Point): { thick: number; inward: boolean; mask: Mask } | null {
  const start = nearestCell(from, 4, (i) => cells[i] > 0);
  if (start < 0) return null;
  const hold = (v: number) => Math.max(0, Math.min(BOARD - 1, Math.floor(v)));
  const end = hold(to[1]) * BOARD + hold(to[0]);
  const piece = lastAround?.cells === cells && lastAround.start === start ? lastAround.piece : patch(start, (i) => cells[i] > 0, true);
  const inward = piece[end] === 1;
  let open = end;
  if (inward) for (let reach = 4; reach <= BOARD; reach *= 2) { open = nearestCell(from, reach, (i) => !piece[i]); if (open >= 0) break; }
  const a = around(cells, start, piece, open);
  const thick = Math.round((inward ? a.deep : a.out)[end]);
  const mask = inward ? a.piece.map((on, i) => (on && a.deep[i] < thick + 0.5 ? 1 : 0)) : a.region.map((on, i) => (on && !cells[i] && a.out[i] < thick + 0.5 ? 1 : 0));
  return { thick, inward, mask };
}

/**
 * Applies one mark. `path` runs from where the pointer went down to where it is
 * now. Returns the same drawing when nothing would change.
 */
export function applyStroke(base: Drawing, path: Point[], s: Settings): Drawing {
  const from = path[0];
  const to = path[path.length - 1];
  if (s.tool === 'spark') return markSparks(base, path, s);
  if (HOLDING.includes(s.tool)) return base;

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

  const area = (mask: Mask) => {
    const wall = s.hollow ? hollow(mask, s.size) : mask;
    wall.forEach((on, i) => { if (on) paint(i % BOARD, Math.floor(i / BOARD)); });
  };

  if (s.tool === 'brush' || s.tool === 'line') {
    let last = from;
    for (const next of s.tool === 'line' ? [from, turned(from, to, s.snap)] : path) {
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
    round([C, C], Math.min(a, b), Math.min(Math.max(a, b), WIDEST));
  } else if (s.tool === 'shape') {
    if (path.length > 2) area(inside(s.smooth ? steady(path) : path));
  } else if (s.tool === 'stamp') {
    const centre = discCentre(from, s.snap);
    const top = turned(centre, to, s.snap);
    if (discRadius(centre, top) > 0) area(inside(stampOutline(s.stamp, centre, top)));
  } else if (s.tool === 'wrap') {
    const layer = wrapLayer(base.cells, from, to);
    // Rubbing out only makes sense inward. A new layer never covers anything, wherever its mirror copy lands.
    if (layer && (layer.inward || s.material)) {
      layer.mask.forEach((on, i) => {
        if (!on) return;
        for (const [mx, my] of reflect([(i % BOARD) + 0.5, Math.floor(i / BOARD) + 0.5], s.mirror)) {
          const j = Math.floor(my) * BOARD + Math.floor(mx);
          if (cells[j] === s.material || !inBounds(Math.floor(mx), Math.floor(my)) || (layer.inward ? !cells[j] : cells[j])) continue;
          cells[j] = s.material;
          changed = true;
        }
      });
    }
  } else if (s.hollow && (s.tool === 'disc' || s.tool === 'box')) {
    const mask = new Uint8Array(BOARD * BOARD);
    const solid = applyStroke({ cells: mask, sparks: [] }, path, { ...s, hollow: false, material: 1, mirror: 1, onlyEmpty: false });
    area(solid.cells);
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

const half = (v: number) => Math.round(v * 2) / 2;

/**
 * A click adds a spark, or takes away the one already there. Dragging draws a trail
 * of sparks, or moves the one the drag began on. Erasing only takes away.
 */
function markSparks(base: Drawing, path: Point[], s: Settings): Drawing {
  const from = path[0];
  const to = path[path.length - 1];
  const spots = (at: Point) => reflect([half(at[0]), half(at[1])], s.mirror);
  const without = (gone: Point[]) => base.sparks.filter((spark) => !gone.some((spot) => near(spark, spot, SPARK_REACH)));
  const add = (sparks: Spark[], at: Point) => {
    if (!onBoard(at)) return;
    for (const spot of spots(at)) if (sparks.length < MAX_SPARKS && !sparks.some((o) => near(o, spot, SPARK_REACH))) sparks.push(spot);
  };
  if (!s.material) {
    const kept = without(evenly(path, 1).concat([to]).flatMap(spots));
    return kept.length < base.sparks.length ? { cells: base.cells, sparks: kept } : base;
  }
  const kept = without(spots(from));
  const sparks = kept.length < base.sparks.length ? [...kept] : [...base.sparks];
  if (kept.length < base.sparks.length) {
    if (path.some((p) => !near(p, from, 2))) add(sparks, to);
    return { cells: base.cells, sparks };
  }
  for (const p of evenly(path, s.gap)) add(sparks, p);
  return sparks.length > base.sparks.length ? { cells: base.cells, sparks } : base;
}

/** Replaces every spark with ones that follow the outer edge of the charge, whatever shape it is. */
export function edgeSparks(base: Drawing, count: number): Drawing {
  const mask = base.cells.map((id) => (id === MAT.charge ? 1 : 0));
  const sparks = alongEdge(mask, Math.min(count, MAX_SPARKS), 1.5)
    .map(([x, y]): Spark => [half(x), half(y)]).filter(onBoard);
  return sparks.length ? { cells: base.cells, sparks } : base;
}

/** Replaces every spark with an even circle of them, just inside the outer edge of the charge. */
export function spreadSparks(base: Drawing, count: number): Drawing {
  const edge = (a: number) => {
    for (let r = WIDEST; r > 0; r -= 0.25) {
      if (!onBoard([C + Math.cos(a) * r, C + Math.sin(a) * r])) continue;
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
