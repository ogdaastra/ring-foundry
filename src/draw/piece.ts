import { MAX_SPARKS, inBounds } from '../design';
import { BOARD, MAX_RADIUS, litBy, type Drawing, type Spark } from '../sim/board';
import { distanceTo, inside, nearestCell, patch, type Mask } from './shapes';
import { fromCentre, type Point } from './strokes';

/**
 * Something picked up off the board. It keeps its cells as they were lifted, so
 * turning it many times does not wear it away.
 */
export interface Piece {
  /** The board without it. */
  base: Drawing;
  cells: Uint8Array;
  sparks: Spark[];
  /** The middle it turns about, and half its width and height, before any change. */
  middle: Point;
  half: Point;
  move: Point;
  /** Clockwise, in radians. */
  turn: number;
  /** Below zero is flipped. */
  size: Point;
}

const spin = ([x, y]: Point, a: number): Point => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

function lift({ cells, sparks }: Drawing, mask: Mask, takes: (spark: Spark) => boolean): Piece | null {
  let [x0, y0, x1, y1] = [BOARD, BOARD, 0, 0];
  const taken = new Uint8Array(cells.length);
  const left = cells.slice();
  cells.forEach((id, i) => {
    if (!id || !mask[i]) return;
    const x = i % BOARD;
    const y = (i - x) / BOARD;
    taken[i] = id;
    left[i] = 0;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
  });
  const mine = sparks.filter(takes);
  if (x1 <= x0) {
    if (!mine.length) return null;
    [x0, y0] = [Math.min(...mine.map((s) => s[0])) - 2, Math.min(...mine.map((s) => s[1])) - 2];
    [x1, y1] = [Math.max(...mine.map((s) => s[0])) + 2, Math.max(...mine.map((s) => s[1])) + 2];
  }
  // A middle on a cell corner makes quarter turns land exactly on cells.
  const middle: Point = [Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2)];
  return {
    base: { cells: left, sparks: sparks.filter((s) => !takes(s)) },
    cells: taken, sparks: mine, middle,
    half: [Math.max(middle[0] - x0, x1 - middle[0]), Math.max(middle[1] - y0, y1 - middle[1])],
    move: [0, 0], turn: 0, size: [1, 1],
  };
}

/** Picks up what lies at a point: everything that touches it, or only its patch of one material. Its sparks come too. */
export function liftAt(drawing: Drawing, at: Point, whole: boolean): Piece | null {
  const { cells } = drawing;
  const start = nearestCell(at, 3, (i) => cells[i] > 0);
  if (start < 0) return null;
  const mask = whole ? patch(start, (i) => cells[i] > 0, true) : patch(start, (i) => cells[i] === cells[start]);
  const far = distanceTo(mask);
  return lift(drawing, mask, (spark) => {
    const lit = litBy(spark, cells);
    if (lit.length) return lit.some(([i]) => mask[i]);
    return whole && inBounds(Math.floor(spark[0]), Math.floor(spark[1])) && far[Math.floor(spark[1]) * BOARD + Math.floor(spark[0])] <= 3;
  });
}

/** Picks up whatever lies inside a loop. */
export function liftInside(drawing: Drawing, loop: Point[]): Piece | null {
  const mask = inside(loop);
  return lift(drawing, mask, ([x, y]) => mask[Math.floor(y) * BOARD + Math.floor(x)] === 1);
}

export const middleOf = (p: Piece): Point => [p.middle[0] + p.move[0], p.middle[1] + p.move[1]];

/** Where a place on the piece, counted from its middle, now lies on the board. */
export function toBoard(p: Piece, [x, y]: Point): Point {
  const [a, b] = spin([x * p.size[0], y * p.size[1]], p.turn);
  const [cx, cy] = middleOf(p);
  return [cx + a, cy + b];
}

/** The other way round. */
export function toPiece(p: Piece, [x, y]: Point): Point {
  const [cx, cy] = middleOf(p);
  const [a, b] = spin([x - cx, y - cy], -p.turn);
  return [a / p.size[0], b / p.size[1]];
}

const signs: Point[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
export const cornersOf = (p: Piece): Point[] => signs.map(([a, b]) => toBoard(p, [a * p.half[0], b * p.half[1]]));

/** True where a press takes hold of the piece. */
export const holds = (p: Piece, at: Point): boolean => {
  const [x, y] = toPiece(p, at);
  return Math.abs(x) <= p.half[0] && Math.abs(y) <= p.half[1];
};

/** The board with the piece put down where it is now. It covers what it lands on. */
export function putDown(p: Piece): Drawing {
  const cells = p.base.cells.slice();
  const corners = cornersOf(p);
  const span = (i: 0 | 1) => {
    const all = corners.map((c) => c[i]);
    return [Math.max(0, Math.floor(Math.min(...all))), Math.min(BOARD - 1, Math.ceil(Math.max(...all)))];
  };
  const [x0, x1] = span(0);
  const [y0, y1] = span(1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!inBounds(x, y)) continue;
      const [u, v] = toPiece(p, [x + 0.5, y + 0.5]);
      const [a, b] = [Math.floor(u + p.middle[0]), Math.floor(v + p.middle[1])];
      if (a < 0 || b < 0 || a >= BOARD || b >= BOARD) continue;
      const id = p.cells[b * BOARD + a];
      if (id) cells[y * BOARD + x] = id;
    }
  }
  const landed = p.sparks.map(([x, y]) => toBoard(p, [x - p.middle[0], y - p.middle[1]]))
    .map(([x, y]): Spark => [Math.round(x * 16) / 16, Math.round(y * 16) / 16]).filter((s) => fromCentre(s) < MAX_RADIUS);
  return { cells, sparks: [...p.base.sparks, ...landed].slice(0, MAX_SPARKS) };
}

/** Mirrors a piece about its own middle, as seen on the board. */
export const flipped = (p: Piece, way: 'across' | 'down'): Piece =>
  ({ ...p, turn: -p.turn, size: way === 'across' ? [-p.size[0], p.size[1]] : [p.size[0], -p.size[1]] });

const LIMITS = [0.15, 8];
export const resized = (p: Piece, x: number, y = x): Piece => {
  const keep = (v: number) => Math.sign(v || 1) * Math.max(LIMITS[0], Math.min(LIMITS[1], Math.abs(v)));
  return { ...p, size: [keep(p.size[0] * x), keep(p.size[1] * y)] };
};

export const same = (a: Drawing, b: Drawing) =>
  a.sparks.length === b.sparks.length && a.sparks.every((s, i) => s[0] === b.sparks[i][0] && s[1] === b.sparks[i][1]) && a.cells.every((id, i) => id === b.cells[i]);

