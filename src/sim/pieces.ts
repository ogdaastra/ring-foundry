import { BOARD } from './board';

/**
 * Pieces: every patch of one material, on its own, is a piece. Pieces that
 * touch or nearly touch go on different layers of the grid, so each keeps its
 * own motion. They can press on each other, slide past each other and come
 * apart, but never pass through each other.
 */
export const LAYERS = 4;
/** Pieces closer than this many cells count as neighbours. */
const NEAR = 3;

/** Numbers every patch of one material, from 0. Empty cells get -1. */
export function piecesOf(cells: Uint8Array): { piece: Int32Array; sizes: number[] } {
  const piece = new Int32Array(cells.length).fill(-1);
  const sizes: number[] = [];
  for (let start = 0; start < cells.length; start++) {
    if (!cells[start] || piece[start] >= 0) continue;
    const stack = [start];
    piece[start] = sizes.length;
    let size = 0;
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % BOARD;
      const go = (j: number) => {
        if (cells[j] !== cells[start] || piece[j] >= 0) return;
        piece[j] = sizes.length;
        stack.push(j);
      };
      if (x > 0) go(i - 1);
      if (x < BOARD - 1) go(i + 1);
      if (i >= BOARD) go(i - BOARD);
      if (i < cells.length - BOARD) go(i + BOARD);
    }
    sizes.push(size);
  }
  return { piece, sizes };
}

/** The layer of each cell, from 0 to LAYERS - 1. */
export function layersOf(cells: Uint8Array): Uint8Array {
  const { piece, sizes } = piecesOf(cells);
  // How much of its edge each piece shares with each neighbour.
  const touch = sizes.map(() => new Map<number, number>());
  cells.forEach((id, i) => {
    if (!id) return;
    const x = i % BOARD;
    const a = piece[i];
    for (let dy = 0; dy <= NEAR; dy++) {
      for (let dx = dy ? -NEAR : 1; dx <= NEAR; dx++) {
        const j = i + dy * BOARD + dx;
        if (x + dx < 0 || x + dx >= BOARD || j >= cells.length || !cells[j]) continue;
        const b = piece[j];
        if (a === b) continue;
        touch[a].set(b, (touch[a].get(b) ?? 0) + 1);
        touch[b].set(a, (touch[b].get(a) ?? 0) + 1);
      }
    }
  });
  // Largest first, each on the layer where it shares the least edge.
  const layer = new Int8Array(sizes.length).fill(-1);
  for (const a of sizes.map((_, i) => i).sort((p, q) => sizes[q] - sizes[p] || p - q)) {
    const cost = new Array<number>(LAYERS).fill(0);
    for (const [b, n] of touch[a]) if (layer[b] >= 0) cost[layer[b]] += n;
    layer[a] = cost.indexOf(Math.min(...cost));
  }
  return Uint8Array.from(piece, (p) => (p < 0 ? 0 : layer[p]));
}
