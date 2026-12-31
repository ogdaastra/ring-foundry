import { describe, expect, it } from 'vitest';
import { MAX_SPARKS, emptyDesign, fromFile, inBounds, packCells, ringDesign, toFile, unpackCells } from '../src/design';
import { checkDrawing } from '../src/draw/checks';
import { History } from '../src/draw/history';
import { applyStroke, ringEdges, spreadSparks, type Mirror, type Point, type Settings, type Tool } from '../src/draw/strokes';
import { PRESETS } from '../src/presets';
import { BOARD, mulberry32, type Drawing } from '../src/sim/board';
import { MAT } from '../src/sim/materials';

const C = BOARD / 2;
const blank = (): Drawing => emptyDesign();
const set = (over: Partial<Settings>): Settings => ({ tool: 'ring', material: MAT.core, size: 6, mirror: 1, onlyEmpty: false, snap: true, ...over });
const count = (d: Drawing, id: number) => d.cells.reduce((n, c) => n + (c === id ? 1 : 0), 0);
const at = (d: Drawing, x: number, y: number) => d.cells[y * BOARD + x];

describe('tools', () => {
  it('builds a starter from three ring drags with a shaky hand', () => {
    let d = applyStroke(blank(), [[C + 1.4, C - 1], [C + 12.3, C]], set({}));
    d = applyStroke(d, [[C, C + 13.8], [C, C + 18.2]], set({ material: MAT.shell }));
    d = applyStroke(d, [[C - 16.1, C], [C - 49.7, C]], set({ material: MAT.charge }));
    d = spreadSparks(d, 16);
    const even = PRESETS[0].design;
    expect(d.cells).toEqual(even.cells);
    d.sparks.forEach(([x, y], i) => expect(Math.hypot(x - even.sparks[i][0], y - even.sparks[i][1])).toBeLessThan(0.6));
  });

  it('finds the edges of existing rings', () => {
    expect(ringEdges(PRESETS[0].design.cells)).toEqual([12, 18, 50]);
  });

  it('drags inward as well as outward', () => {
    const out = applyStroke(blank(), [[C + 20, C], [C + 30, C]], set({}));
    expect(applyStroke(blank(), [[C + 30, C], [C + 20, C]], set({})).cells).toEqual(out.cells);
  });

  it('paints an unbroken line however fast the pointer moves', () => {
    const d = applyStroke(blank(), [[C - 60, C - 20], [C + 60, C + 20]], set({ tool: 'brush', size: 1 }));
    for (let x = C - 60; x < C + 60; x++) expect(Array.from({ length: BOARD }, (_, y) => at(d, x, y)).some(Boolean)).toBe(true);
  });

  it.each([1, 2, 3, 6, 7, 30])('gives a brush %i wide the right width', (size) => {
    const d = applyStroke(blank(), [[C + 0.2, C + 0.3]], set({ tool: 'brush', size }));
    const wide = Math.max(...Array.from({ length: BOARD }, (_, y) => d.cells.subarray(y * BOARD, (y + 1) * BOARD).filter(Boolean).length));
    expect(wide).toBe(size);
  });

  it.each<Mirror>([2, 4, 8])('mirrors every tool %i ways', (mirror) => {
    const path: Point[] = [[C + 41, C - 22], [C + 47, C - 28]];
    for (const tool of ['brush', 'disc', 'box'] as const) {
      const one = count(applyStroke(blank(), path, set({ tool })), MAT.core);
      const all = applyStroke(blank(), path, set({ tool, mirror }));
      expect(count(all, MAT.core)).toBe(one * mirror);
      for (let y = 0; y < BOARD; y++) for (let x = 0; x < C; x++) if (at(all, x, y) !== at(all, BOARD - 1 - x, y)) throw new Error('not symmetric');
    }
    expect(applyStroke(blank(), path, set({ tool: 'spark', mirror })).sparks).toHaveLength(mirror);
  });

  it('leaves filled cells alone when asked to', () => {
    const base = PRESETS[0].design;
    const d = applyStroke(base, [[C - 80, C - 4], [C + 80, C + 4]], set({ tool: 'box', material: MAT.foam, onlyEmpty: true }));
    base.cells.forEach((id, i) => { if (id && d.cells[i] !== id) throw new Error('painted over'); });
    expect(count(d, MAT.foam)).toBeGreaterThan(0);
  });

  it('fills one patch and stops at its edges and at the limit', () => {
    const base = PRESETS[0].design;
    const d = applyStroke(base, [[C + 15, C]], set({ tool: 'fill', material: MAT.mirror }));
    expect(count(d, MAT.mirror)).toBe(count(base, MAT.shell));
    const outside = applyStroke(base, [[C + 70, C]], set({ tool: 'fill', material: MAT.foam }));
    outside.cells.forEach((id, i) => { if (id && !inBounds(i % BOARD, Math.floor(i / BOARD))) throw new Error('outside'); });
  });

  it('adds a spark, then takes it away', () => {
    const one = applyStroke(blank(), [[C + 40, C]], set({ tool: 'spark' }));
    expect(one.sparks).toEqual([[C + 40, C]]);
    expect(applyStroke(one, [[C + 41, C + 1]], set({ tool: 'spark' })).sparks).toEqual([]);
  });

  it('hands back the same drawing when a mark changes nothing', () => {
    const base = PRESETS[0].design;
    expect(applyStroke(base, [[C, C], [C + 12, C]], set({}))).toBe(base);
    expect(applyStroke(base, [[2, 2]], set({ tool: 'fill' }))).toBe(base);
    expect(spreadSparks(blank(), 8).sparks).toEqual([]);
  });
});

/** A random mark, including ones that start or end outside the limit. */
function randomMark(random: () => number, d: Drawing): Drawing {
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const point = (): Point => [random() * 200 + 28, random() * 200 + 28];
  if (random() < 0.05) return spreadSparks(d, pick([1, 8, 24]));
  return applyStroke(d, Array.from({ length: 1 + Math.floor(random() * 4) }, point), {
    tool: pick<Tool>(['brush', 'ring', 'disc', 'box', 'fill', 'spark']), material: Math.floor(random() * 8), size: 1 + Math.floor(random() * 30),
    mirror: pick<Mirror>([1, 2, 4, 8]), onlyEmpty: random() < 0.3, snap: random() < 0.7,
  });
}

describe('undo', () => {
  it('survives 1,000 random edits', () => {
    const random = mulberry32(42);
    const print = (d: Drawing) => JSON.stringify(toFile({ name: 'x', seed: 1, ...d }));
    const history = new History(blank(), 2000);
    const seen = [print(history.now)];
    for (let edits = 0; edits < 1000;) {
      // Now and then step back a little and carry on from there.
      if (random() < 0.1) {
        const back = Math.floor(random() * 5);
        for (let n = 0; n < back && history.canUndo; n++) { history.undo(); seen.pop(); }
        expect(print(history.now)).toBe(seen.at(-1));
      }
      const next = randomMark(random, history.now);
      if (next === history.now) continue;
      edits++;
      history.push(next);
      expect(history.canRedo).toBe(false);
      seen.push(print(next));
    }
    expect(seen.length).toBeGreaterThan(600);
    for (let i = seen.length - 1; i > 0; i--) { expect(print(history.now)).toBe(seen[i]); history.undo(); }
    expect(history.canUndo).toBe(false);
    for (let i = 0; i < seen.length; i++) { expect(print(history.now)).toBe(seen[i]); history.redo(); }
  }, 60_000);

  it('forgets the oldest steps first', () => {
    const history = new History(blank(), 3);
    for (let i = 1; i <= 5; i++) history.push({ cells: history.now.cells, sparks: [[i, 0]] });
    while (history.canUndo) history.undo();
    expect(history.now.sparks).toEqual([[3, 0]]);
  });
});

describe('stored designs', () => {
  it('come back exactly', () => {
    for (const { design } of PRESETS) expect(fromFile(JSON.parse(JSON.stringify(toFile(design))))).toEqual(design);
    const random = mulberry32(7);
    const noisy = { ...emptyDesign('noisy'), cells: new Uint8Array(BOARD * BOARD).map((_, i) => (inBounds(i % BOARD, Math.floor(i / BOARD)) ? 1 + (i % 7) : 0)) };
    expect(fromFile(toFile(noisy))).toEqual(noisy);
    let d = blank();
    for (let i = 0; i < 200; i++) d = randomMark(random, d);
    expect(d.sparks.length).toBeLessThanOrEqual(MAX_SPARKS);
    expect(fromFile(toFile({ name: 'busy', seed: 3, ...d }))).toEqual({ name: 'busy', seed: 3, ...d });
  });

  it('keep the format that older saves and links rely on', () => {
    // If this fails, the format changed: raise the version and keep reading version 1.
    const cells = new Uint8Array(BOARD * BOARD);
    cells.fill(MAT.core, 32896, 32899);
    cells[33000] = MAT.foam;
    expect(packCells(cells)).toBe('AICBAgEDAGUHAQCX_gE');
    expect(unpackCells('AICBAgEDAGUHAQCX_gE')).toEqual(cells);
    // New materials may join at the end, but these ids never change.
    expect(MAT).toMatchObject({ void: 0, core: 1, shell: 2, mirror: 3, charge: 4, fuel: 5, sponge: 6, foam: 7,
      wax: 8, clay: 9, bell: 10, echo: 11, lens: 12, hush: 13, lantern: 14, lode: 15 });
  });

  it('are refused when damaged', () => {
    const good = toFile(PRESETS[0].design);
    for (const bad of [null, 3, {}, { ...good, version: 2 }, { ...good, cells: good.cells.slice(0, -6) }, { ...good, cells: '!!' }, { ...good, cells: '' }, { ...good, cells: 'A'.repeat(1e6) },
      { ...good, cells: 'yICABA' }, { ...good, cells: 'AP____8P' }, { ...good, sparks: [[1]] }, { ...good, sparks: [[NaN, 2]] }, { ...good, sparks: Array(65).fill([1, 1]) }]) {
      expect(() => fromFile(bad)).toThrow();
    }
  });
});

describe('checks', () => {
  it('passes the starters', () => { for (const { design } of PRESETS) expect(checkDrawing(design)).toEqual([]); });
  it('points out what is missing', () => {
    expect(checkDrawing(blank())).toEqual([]);
    expect(checkDrawing(ringDesign('a', 4, [['shell', 9]]))).toHaveLength(2);
    expect(checkDrawing({ ...PRESETS[0].design, sparks: [] })[0]).toMatch(/No spark/);
    expect(checkDrawing({ ...PRESETS[0].design, sparks: [...PRESETS[0].design.sparks, [C, C]] })[0]).toMatch(/^1 spark is/);
    expect(checkDrawing(ringDesign('b', 8, [['core', 9], ['foam', 1], ['charge', 20]]))[0]).toMatch(/one cell thick/);
  });
});
