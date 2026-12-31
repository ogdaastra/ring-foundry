import { BOARD, type Design } from '../sim/board';
import { MAT, MATERIALS, MATERIAL_NAMES, type MaterialName } from '../sim/materials';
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
  /** Words that advice may not use while this goal is asked for, so the shot report never argues with the mission. */
  avoid?: string[];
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

/** The highest chain reading of the shot. */
export const bestChain = (shot: ShotResult) => shot.readings.reduce((most, r) => Math.max(most, r.chain), 0);

/** What the comptroller charges for one cell, in crowns. */
export const PRICES: Record<MaterialName, number> = {
  core: 10, shell: 3, mirror: 5, charge: 1, fuel: 12, sponge: 4, foam: 1,
  wax: 2, clay: 2, bell: 8, echo: 6, lens: 7, hush: 3, lantern: 9, lode: 8,
  glass: 3, iron: 4, rubber: 3, brick: 2, ice: 1, water: 1, salt: 1, moss: 2, puffball: 3, yeast: 2,
  coal: 2, tar: 2, tinder: 1, vinegar: 2, chalk: 1,
  copper: 6, jar: 9, filament: 7, stake: 3, coil: 9, magnet: 8, fuse: 4, suncloth: 10, witness: 11,
  ember: 9, frost: 14, dawn: 11, storm: 12, choir: 12, crystal: 18, bloom: 10,
  fog: 8, gleam: 9, thunder: 10, hymn: 10, smoulder: 3,
};
export const SPARK_PRICE = 40;

export function cost({ cells, sparks }: Design): number {
  const each = [0];
  for (const name of MATERIAL_NAMES) each[MAT[name]] = PRICES[name];
  return cells.reduce((n, id) => n + each[id], sparks.length * SPARK_PRICE);
}

export function weight({ cells }: Design): number {
  const each = [0];
  for (const name of MATERIAL_NAMES) each[MAT[name]] = MATERIALS[name].density;
  return cells.reduce((n, id) => n + each[id], 0);
}

/** How far the drawing reaches from the centre of the board, in cells. */
export function reach({ cells, sparks }: Design): number {
  let far = 0;
  const c = BOARD / 2;
  cells.forEach((id, i) => { if (id) far = Math.max(far, Math.hypot((i % BOARD) + 0.5 - c, Math.floor(i / BOARD) + 0.5 - c)); });
  for (const [x, y] of sparks) far = Math.max(far, Math.hypot(x - c, y - c));
  return far;
}

/** The empty distance between the nearest pieces of two materials. Unknown when either is missing. */
export function gap({ cells }: Design, a: MaterialName, b: MaterialName): number | undefined {
  const where = (name: MaterialName) => {
    const at: number[] = [];
    cells.forEach((id, i) => { if (id === MAT[name]) at.push(i % BOARD, Math.floor(i / BOARD)); });
    return at;
  };
  const [one, two] = [where(a), where(b)];
  let least = Infinity;
  for (let i = 0; i < one.length; i += 2) {
    for (let j = 0; j < two.length; j += 2) least = Math.min(least, (one[i] - two[j]) ** 2 + (one[i + 1] - two[j + 1]) ** 2);
  }
  return least === Infinity ? undefined : Math.sqrt(least) - 1;
}

/** The highest value of one reading during the shot. */
export const highest = (shot: ShotResult, key: 'glow' | 'set' | 'ringing' | 'melted') => shot.readings.reduce((most, r) => Math.max(most, r[key]), 0);

/** When the lanterns were first half full. Zero if they never were. */
export const litAt = (shot: ShotResult) => shot.readings.find((r) => r.glow >= 0.5)?.time ?? 0;

export interface Box { x: number; y: number; w: number; h: number }

/** Cells and sparks inside a box, measured from the centre of the board. */
export function inside({ cells, sparks }: Design, { x, y, w, h }: Box): number {
  const c = BOARD / 2;
  const hit = (px: number, py: number) => px >= x && px < x + w && py >= y && py < y + h;
  let n = sparks.filter(([px, py]) => hit(px - c, py - c)).length;
  for (let row = Math.max(0, c + y); row < Math.min(BOARD, c + y + h); row++) {
    for (let col = Math.max(0, c + x); col < Math.min(BOARD, c + x + w); col++) n += +(cells[row * BOARD + col] !== 0);
  }
  return n;
}

/** Cells right of the middle that differ from another drawing, and sparks there that were moved, added or lost. */
export function changedOnRight(design: Design, from: Design): number {
  const c = BOARD / 2;
  let n = 0;
  design.cells.forEach((id, i) => { if (i % BOARD >= c && id !== from.cells[i]) n++; });
  const right = (d: Design) => new Set(d.sparks.filter(([x]) => x > c).map((s) => s.join()));
  const [now, before] = [right(design), right(from)];
  return n + [...now].filter((s) => !before.has(s)).length + [...before].filter((s) => !now.has(s)).length;
}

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
