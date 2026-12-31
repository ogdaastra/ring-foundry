import { BOARD, MAX_RADIUS, type Design, type Spark } from './sim/board';
import { MAT, type MaterialName } from './sim/materials';

/**
 * How a design is stored. docs/design-format.md describes it, and saves,
 * missions and share links all depend on it. Change the version when it changes.
 */
export interface DesignFile {
  format: 'ring-foundry-design';
  version: 1;
  name: string;
  seed: number;
  /** Runs of cells, packed by packCells. */
  cells: string;
  /** Spark positions in sixteenths of a cell. */
  sparks: Spark[];
  /** Only there when the design asks for the deep rules. */
  deep?: true;
}

export const MAX_SPARKS = 64;
export const MAX_NAME = 60;
const FINE = 16;
/** Longest text a board can pack into, when no two neighbouring cells match. */
const MAX_PACKED = Math.ceil((BOARD * BOARD * 2 * 4) / 3);
const IDS = new Set<number>(Object.values(MAT));

/** True where a design may have material. Outside is left clear so there is room to watch the burst. */
export const inBounds = (x: number, y: number) => Math.hypot(x + 0.5 - BOARD / 2, y + 0.5 - BOARD / 2) < MAX_RADIUS;

/** Each run of equal cells becomes its material id, then its length, seven bits a byte with the low bits first. */
export function packCells(cells: Uint8Array): string {
  const bytes: number[] = [];
  for (let i = 0; i < cells.length;) {
    let end = i + 1;
    while (end < cells.length && cells[end] === cells[i]) end++;
    bytes.push(cells[i]);
    let run = end - i;
    while (run > 127) { bytes.push((run & 127) | 128); run >>= 7; }
    bytes.push(run);
    i = end;
  }
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function unpackCells(packed: string): Uint8Array {
  const text = atob(packed.replaceAll('-', '+').replaceAll('_', '/'));
  const cells = new Uint8Array(BOARD * BOARD);
  let at = 0;
  for (let i = 0; i < text.length;) {
    const id = text.charCodeAt(i++);
    let run = 0;
    let more = true;
    for (let shift = 0; more; shift += 7) {
      if (i >= text.length || shift > 14) throw new Error('This design is damaged.');
      const b = text.charCodeAt(i++);
      run |= (b & 127) << shift;
      more = b > 127;
    }
    if (!IDS.has(id)) throw new Error('This design uses a material this version does not have.');
    if (!run || at + run > cells.length) throw new Error('This design is damaged.');
    cells.fill(id, at, at + run);
    at += run;
  }
  if (at !== cells.length) throw new Error('This design is damaged.');
  return cells;
}

export function toFile(design: Design): DesignFile {
  return {
    format: 'ring-foundry-design',
    version: 1,
    name: design.name,
    seed: design.seed,
    cells: packCells(design.cells),
    sparks: design.sparks.map(([x, y]) => [Math.round(x * FINE), Math.round(y * FINE)]),
    ...(design.deep ? { deep: true as const } : {}),
  };
}

/** Reads a stored design. It checks everything, because files and links can come from anywhere. */
export function fromFile(data: unknown): Design {
  const f = data as Partial<DesignFile> | null;
  if (f?.format !== 'ring-foundry-design') throw new Error('This is not a Ring Foundry design.');
  if (f.version !== 1) throw new Error('This design was made with a newer version of the game.');
  if (typeof f.cells !== 'string' || f.cells.length > MAX_PACKED || !Array.isArray(f.sparks) || f.sparks.length > MAX_SPARKS) throw new Error('This design is damaged.');
  const cells = unpackCells(f.cells);
  for (let i = 0; i < cells.length; i++) if (cells[i] && !inBounds(i % BOARD, Math.floor(i / BOARD))) cells[i] = 0;
  const sparks = f.sparks.map((s): Spark => {
    const ok = Array.isArray(s) && s.length === 2 && s.every((v) => Number.isInteger(v) && v >= 0 && v <= BOARD * FINE);
    if (!ok) throw new Error('This design is damaged.');
    return [s[0] / FINE, s[1] / FINE];
  });
  const name = typeof f.name === 'string' ? f.name.trim().slice(0, MAX_NAME) : '';
  return { name: name || 'Untitled', seed: Number.isInteger(f.seed) ? f.seed! >>> 0 : 1, cells, sparks, ...(f.deep === true ? { deep: true } : {}) };
}

export const emptyDesign = (name = 'Untitled'): Design => ({ name, seed: 1, cells: new Uint8Array(BOARD * BOARD), sparks: [] });

/** `void` leaves a gap. */
export type Layer = [material: MaterialName | 'void', thickness: number];

/** Builds a design from rings, listed from the centre outward, with sparks spaced evenly round the outer edge of the charge. */
export function ringDesign(name: string, sparkCount: number, layers: Layer[]): Design {
  const design = emptyDesign(name);
  const c = BOARD / 2;
  let edge = 0;
  let chargeEdge = 0;
  const bands = layers.map(([material, thickness]) => {
    edge += thickness;
    if (material === 'charge') chargeEdge = edge;
    return { edge: Math.min(edge, MAX_RADIUS), id: MAT[material] };
  });
  for (let y = 0; y < BOARD; y++) {
    for (let x = 0; x < BOARD; x++) {
      const r = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      design.cells[y * BOARD + x] = bands.find((b) => r < b.edge)?.id ?? 0;
    }
  }
  if (chargeEdge) design.sparks = sparkCircle(sparkCount, () => Math.min(chargeEdge, MAX_RADIUS) - 1.5);
  return design;
}

/** Sparks at even angles from the top, at the distance from the centre that `radius` gives for each angle. */
export function sparkCircle(count: number, radius: (angle: number) => number): Spark[] {
  return Array.from({ length: count }, (_, i): Spark => {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    const fine = (v: number) => Math.round((BOARD / 2 + v * radius(a)) * FINE) / FINE;
    return [fine(Math.cos(a)), fine(Math.sin(a))];
  });
}
