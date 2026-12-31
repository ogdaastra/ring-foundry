import { expect, it } from 'vitest';
import { BOARD } from '../src/sim/board';
import { LAYERS, layersOf } from '../src/sim/pieces';

const box = (cells: Uint8Array, id: number, x: number, y: number, w: number, h: number) => {
  for (let j = y; j < y + h; j++) cells.fill(id, j * BOARD + x, j * BOARD + x + w);
};

it('puts pieces that touch or nearly touch on different layers', () => {
  const cells = new Uint8Array(BOARD * BOARD);
  box(cells, 2, 40, 40, 100, 40);
  box(cells, 0, 50, 50, 80, 20);
  box(cells, 1, 51, 51, 20, 18);
  box(cells, 1, 100, 51, 20, 18);
  const layers = layersOf(cells);
  const at = (x: number, y: number) => layers[y * BOARD + x];
  expect(at(42, 42)).not.toBe(at(60, 60));
  expect(at(42, 42)).not.toBe(at(110, 60));
  expect(at(42, 42)).toBe(at(138, 78));
  expect(Math.max(...layers)).toBeLessThan(LAYERS);
});

it('copes with a board full of tiny pieces', () => {
  const layers = layersOf(new Uint8Array(BOARD * BOARD).map((_, i) => 1 + ((i * 7 + (i >> 8)) % 39)));
  expect(Math.max(...layers)).toBeLessThan(LAYERS);
});
