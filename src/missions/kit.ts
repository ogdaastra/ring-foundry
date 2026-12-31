import { emptyDesign, ringDesign } from '../design';
import type { Tool } from '../draw/strokes';
import { BOARD, MAX_RADIUS, type Design } from '../sim/board';
import { MAT, MATERIALS, type MaterialName } from '../sim/materials';
import { bestSqueeze, cost, count, gap, highest, weight, type Goal } from './facts';
import type { PersonId } from './people';

/** Lines drawn over the board, in cells from its centre. */
export type Mark =
  | { shape: 'circle'; r: number; x?: number; y?: number }
  | { shape: 'box'; x: number; y: number; w: number; h: number }
  | { shape: 'dot'; x: number; y: number };

export interface Mission {
  id: string;
  title: string;
  /** Who asks for it, and what they say. */
  from: PersonId;
  says: string;
  /** What to do and the rule it teaches. */
  brief: string;
  goals: Goal[];
  /** A harder target on one number. The best value of that number is kept too. */
  extra: Goal;
  hint: string;
  /** Shown with the hint, to point at the next thing to draw. */
  marks: Mark[];
  /** Always shown, because it is part of the rules. */
  outline?: Mark;
  start: Design;
  /** What somebody says when it is done. */
  after: { from: PersonId; text: string };
  /** What the stores hand over with this mission. It stays available from then on. */
  issues?: { materials?: MaterialName[]; tools?: Tool[] };
}

/** Every shot mission asks for this, so an oversized core that goes off by itself never counts. */
export const calm: Goal = { text: 'Chain at rest 0.99 or less', read: (f) => f.rest, most: 0.99, places: 2 };
const named = (m: MaterialName) => MATERIALS[m].label.toLowerCase();
const words = (n: number) => n.toLocaleString('en');
export const score = (least: number): Goal => ({ text: `Score ${least} or more`, read: (f) => f.shot?.score, least, places: 1 });
export const squeezed = (least: number): Goal => ({ text: `Core squeeze ${least.toFixed(2)} or more`, read: (f) => f.shot && bestSqueeze(f.shot), least, places: 2 });
export const restAtMost = (most: number): Goal => ({ text: `Chain at rest ${most.toFixed(2)} or less`, read: (f) => f.rest, most, places: 2 });
export const atMost = (material: MaterialName, most: number): Goal => ({ text: `At most ${words(most)} cells of ${named(material)}`, read: (f) => count(f.design, material), most, avoid: [`more ${named(material)}`, `thicker ${named(material)}`] });
export const atLeast = (material: MaterialName, least: number): Goal => ({ text: `At least ${words(least)} cells of ${named(material)}`, read: (f) => count(f.design, material), least });
export const without = (material: MaterialName): Goal => ({ text: `No ${named(material)}`, read: (f) => count(f.design, material), most: 0, avoid: [named(material)] });
export const costAtMost = (most: number): Goal => ({ text: `Costs ${words(most)} crowns or less`, read: (f) => cost(f.design), most });
export const weighsAtMost = (most: number): Goal => ({ text: `Weighs ${words(most)} or less`, read: (f) => weight(f.design), most });
export const sparksAtMost = (most: number): Goal => ({ text: most === 1 ? 'One spark' : `At most ${most} sparks`, read: (f) => f.design.sparks.length, most, avoid: ['more sparks'] });
export const fuelBurned = (least: number): Goal => ({ text: `${least}% of the fuel burned, or more`, read: (f) => f.shot && f.shot.fuelShare * 100, least });

export const glows = (least: number): Goal => ({ text: `Lantern ${least}% lit, or more`, read: (f) => f.shot && highest(f.shot, 'glow') * 100, least });
export const apart = (a: MaterialName, b: MaterialName, least: number): Goal => ({ text: `${least} cells or more between ${named(a)} and ${named(b)}`, read: (f) => gap(f.design, a, b), least });

/** Takes away every cell that `cut` picks, measured from the centre. */
export function carve(design: Design, cut: (x: number, y: number, id: number) => boolean): Design {
  design.cells.forEach((id, i) => {
    if (id && cut((i % BOARD) + 0.5 - BOARD / 2, Math.floor(i / BOARD) + 0.5 - BOARD / 2, id)) design.cells[i] = 0;
  });
  return design;
}

export type Shape = [material: MaterialName | 'void', inside: (x: number, y: number) => boolean];
export const disc = (cx: number, cy: number, r: number) => (x: number, y: number) => Math.hypot(x - cx, y - cy) < r;
export const box = (left: number, top: number, w: number, h: number) => (x: number, y: number) => x >= left && x < left + w && y >= top && y < top + h;

/** Paints shapes in order, with places in cells from the centre. */
export function painted(name: string, sparks: [x: number, y: number][], ...shapes: Shape[]): Design {
  const design = emptyDesign(name);
  design.cells.forEach((_, i) => {
    const column = i % BOARD;
    const row = Math.floor(i / BOARD);
    if (Math.hypot(column + 0.5 - BOARD / 2, row + 0.5 - BOARD / 2) >= MAX_RADIUS) return;
    for (const [material, hit] of shapes) if (hit(column + 0.5 - BOARD / 2, row + 0.5 - BOARD / 2)) design.cells[i] = MAT[material];
  });
  design.sparks = sparks.map(([x, y]) => [BOARD / 2 + x, BOARD / 2 + y]);
  return design;
}

/** A ring design with an upright slot cut out of its core. */
export const slotted = (name: string, halfWidth: number, core: number) =>
  carve(ringDesign(name, 16, [['core', core], ['shell', 5], ['charge', 40]]), (x, _, id) => id === 1 && Math.abs(x) < halfWidth);
