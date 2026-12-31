import { BOARD, type Design } from '../sim/board';
import { MAT, type MaterialName } from '../sim/materials';
import type { ShotResult } from '../sim/sim';

/** Half the width of the crate in the last mission, in cells. */
export const CRATE = 36;

/** What is known about the board now. Everything here is read off the drawing or measured by the simulation. */
export interface Facts {
  design: Design;
  /** Settled chain reading at rest. Unknown until the simulation answers. */
  rest?: number;
  /** The last finished shot of exactly this drawing. */
  shot?: ShotResult;
}

/** One number a mission looks at, and where it has to land. */
export interface Goal {
  text: string;
  read: (facts: Facts) => number | undefined;
  least?: number;
  most?: number;
  /** Decimal places shown. The number is judged as shown, so 0.996 counts as 1.00. */
  places?: number;
  /** Set when the number itself says nothing useful to the player. */
  quiet?: boolean;
}

export const rounded = (goal: Goal, value: number) => Number(value.toFixed(goal.places ?? 0));

/** Undefined while the number is not known yet. */
export function passes(goal: Goal, facts: Facts): boolean | undefined {
  const value = goal.read(facts);
  if (value === undefined || !Number.isFinite(value)) return undefined;
  const v = rounded(goal, value);
  return v >= (goal.least ?? -Infinity) && v <= (goal.most ?? Infinity);
}

export const count = (design: Design, material: MaterialName) => design.cells.reduce((n, id) => n + +(id === MAT[material]), 0);

export const notCore = (design: Design) => design.cells.reduce((n, id) => n + +(id !== 0 && id !== MAT.core), 0);

/** The highest average squeeze the core reached. */
export const bestSqueeze = (shot: ShotResult) => shot.readings.reduce((most, r) => Math.max(most, r.squeeze), 0);

/** Cells and sparks outside the crate. */
export function outsideCrate({ cells, sparks }: Design): number {
  const out = (x: number, y: number) => Math.max(Math.abs(x - BOARD / 2), Math.abs(y - BOARD / 2)) > CRATE;
  let n = sparks.filter(([x, y]) => out(x, y)).length;
  cells.forEach((id, i) => { if (id && out((i % BOARD) + 0.5, Math.floor(i / BOARD) + 0.5)) n++; });
  return n;
}

/**
 * How many real pieces the core is in. Core closer together than `gap` empty
 * cells counts as one piece, and crumbs under a fifth of the core do not count.
 */
export function corePieces({ cells }: Design, gap: number): number {
  const near: [number, number][] = [];
  const reach = Math.ceil(gap);
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) if ((dx || dy) && Math.hypot(dx, dy) < gap + 1) near.push([dx, dy]);
  }
  const seen = new Uint8Array(cells.length);
  const sizes: number[] = [];
  let total = 0;
  for (let start = 0; start < cells.length; start++) {
    if (cells[start] !== MAT.core || seen[start]) continue;
    const queue = [start];
    seen[start] = 1;
    for (let at = 0; at < queue.length; at++) {
      const x = queue[at] % BOARD;
      const y = Math.floor(queue[at] / BOARD);
      for (const [dx, dy] of near) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= BOARD || ny >= BOARD) continue;
        const i = ny * BOARD + nx;
        if (cells[i] === MAT.core && !seen[i]) { seen[i] = 1; queue.push(i); }
      }
    }
    sizes.push(queue.length);
    total += queue.length;
  }
  return sizes.filter((n) => n >= total / 5).length;
}
