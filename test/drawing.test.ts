import { describe, expect, it } from 'vitest';
import { MAX_SPARKS, emptyDesign, fromFile, inBounds, packCells, ringDesign, toFile, unpackCells } from '../src/design';
import { checkDrawing } from '../src/draw/checks';
import { History } from '../src/draw/history';
import { flipped, liftAt, liftInside, putDown, same } from '../src/draw/piece';
import { STAMPS, distanceTo, edges, type Stamp } from '../src/draw/shapes';
import { applyStroke, areaOutline, edgeSparks, ringEdges, spreadSparks, type Mirror, type Point, type Settings, type Tool } from '../src/draw/strokes';
import { PRESETS } from '../src/presets';
import { BOARD, mulberry32, type Drawing } from '../src/sim/board';
import { MAT } from '../src/sim/materials';

const C = BOARD / 2;
const blank = (): Drawing => emptyDesign();
const set = (over: Partial<Settings>): Settings => ({ tool: 'ring', material: MAT.core, size: 6, mirror: 1, onlyEmpty: false, snap: true, hollow: false, smooth: true, stamp: 'star', gap: 12, whole: true, area: 'loop', ...over });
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

describe('the whole board', () => {
  it('takes marks right into the corners', () => {
    const d = applyStroke(blank(), [[20, 20], [240, 240]], set({ tool: 'box' }));
    expect(count(d, MAT.core)).toBe(200 * 200);
    expect([at(d, 28, 28), at(d, 227, 227), at(d, 27, 100)]).toEqual([1, 1, 0]);
    expect(fromFile(toFile({ name: 'x', seed: 1, ...d })).cells).toEqual(d.cells);
    expect(applyStroke(d, [[30, 30]], set({ tool: 'spark' })).sparks).toEqual([[30, 30]]);
    expect(count(applyStroke(blank(), [[C, C], [C + 141, C]], set({})), MAT.core)).toBeGreaterThan(39900);
    expect(spreadSparks({ ...d, cells: d.cells.map((id) => (id ? MAT.charge : 0)) }, 8).sparks).toHaveLength(8);
  });
});

describe('any shape', () => {
  const S = set({ tool: 'shape', smooth: false });
  /** A loop with a dent in it, as a hand might draw it. */
  const blob: Point[] = Array.from({ length: 200 }, (_, i) => {
    const a = (i / 200) * Math.PI * 2;
    const r = 30 + 9 * Math.sin(3 * a) + 5 * Math.cos(5 * a);
    return [C + 10 + Math.cos(a) * r, C - 5 + Math.sin(a) * r];
  });
  const lump = applyStroke(blank(), blob, S);

  it('fills an outline drawn corner by corner', () => {
    const d = applyStroke(blank(), [[C, C], [C + 20, C], [C + 20, C + 10], [C, C + 10]], S);
    expect(count(d, MAT.core)).toBe(200);
    expect([at(d, C, C), at(d, C + 19, C + 9), at(d, C - 1, C), at(d, C + 20, C)]).toEqual([1, 1, 0, 0]);
  });

  it('fills a loop that crosses itself, and steadies a shaky one without shrinking it much', () => {
    const twice = applyStroke(blank(), [...blob, ...blob], S);
    expect(twice.cells).toEqual(lump.cells);
    const random = mulberry32(5);
    const shaky = blob.map(([x, y]): Point => [x + random() * 3 - 1.5, y + random() * 3 - 1.5]);
    const calm = applyStroke(blank(), shaky, { ...S, smooth: true });
    const off = calm.cells.reduce((n, id, i) => n + (id !== lump.cells[i] ? 1 : 0), 0);
    expect(off / count(lump, MAT.core)).toBeLessThan(0.05);
  });

  it('measures distance exactly', () => {
    const mask = new Uint8Array(BOARD * BOARD);
    const dots = [[20, 30], [200, 41], [90, 220]];
    for (const [x, y] of dots) mask[y * BOARD + x] = 1;
    const far = distanceTo(mask);
    for (let i = 0; i < far.length; i += 97) {
      const [x, y] = [i % BOARD, Math.floor(i / BOARD)];
      expect(far[i]).toBeCloseTo(Math.min(...dots.map(([a, b]) => Math.hypot(a - x, b - y))), 3);
    }
  });

  it.each(['shape', 'disc', 'box', 'stamp'] as const)('leaves a wall of the right width with a hollow %s', (tool) => {
    const path: Point[] = tool === 'shape' ? blob : [[C - 20, C - 20], [C + 20, C + 21]];
    const solid = applyStroke(blank(), path, set({ tool, smooth: false }));
    const wall = applyStroke(blank(), path, set({ tool, smooth: false, hollow: true, size: 4 }));
    const depth = distanceTo(solid.cells.map((id) => (id ? 0 : 1)));
    solid.cells.forEach((id, i) => { if (wall.cells[i] !== (id && depth[i] < 4.5 ? 1 : 0)) throw new Error('wrong wall'); });
    expect(count(wall, MAT.core)).toBeGreaterThan(100);
  });

  it('draws every stamp upright, and none beyond its size', () => {
    for (const stamp of Object.keys(STAMPS) as Stamp[]) {
      const d = applyStroke(blank(), [[C, C], [C, C - 40]], set({ tool: 'stamp', stamp }));
      expect(count(d, MAT.core), stamp).toBeGreaterThan(600);
      let top = BOARD;
      d.cells.forEach((id, i) => { if (id) { top = Math.min(top, Math.floor(i / BOARD)); if (Math.hypot((i % BOARD) + 0.5 - C, Math.floor(i / BOARD) + 0.5 - C) > 42) throw new Error(stamp); } });
      expect(top, stamp).toBeLessThan(C - 26);
    }
  });

  it('wraps a layer of even thickness round any shape, and never over anything', () => {
    const edge: Point = [C + 10, C - 5];
    const probe = distanceTo(lump.cells);
    let to: Point = [0, 0];
    probe.forEach((d, i) => { if (Math.round(d) === 6) to = [(i % BOARD) + 0.5, Math.floor(i / BOARD) + 0.5]; });
    const d = applyStroke(lump, [edge, to], set({ tool: 'wrap', material: MAT.shell }));
    lump.cells.forEach((id, i) => {
      if (id && d.cells[i] !== id) throw new Error('covered');
      if (!id && (d.cells[i] === MAT.shell) !== probe[i] < 6.5) throw new Error('uneven');
    });
  });

  it('lines the inside of a hollow piece, and changes the skin of a solid one', () => {
    const pipe = applyStroke(applyStroke(blank(), [[C, C], [C + 40, C]], set({ tool: 'disc' })), [[C, C], [C + 30, C]], set({ tool: 'disc', material: 0 }));
    const lined = applyStroke(pipe, [[C + 31, C], [C + 25.5, C]], set({ tool: 'wrap', material: MAT.mirror }));
    expect(at(lined, C + 27, C)).toBe(MAT.mirror);
    expect(at(lined, C + 10, C)).toBe(0);
    expect(at(lined, C + 41, C)).toBe(0);
    const peeled = applyStroke(lump, [[C + 10, C - 5], [C + 10, C - 5]], set({ tool: 'wrap', material: 0 }));
    expect(count(peeled, MAT.core)).toBeLessThan(count(lump, MAT.core));
    expect(applyStroke(lump, [[C + 90, C + 90], [C + 80, C]], set({ tool: 'wrap' }))).toBe(lump);
  });

  it('walks the outer edge only', () => {
    const pipe = PRESETS[0].design.cells.map((id) => (id === MAT.charge ? 1 : 0));
    expect(edges(pipe)).toHaveLength(1);
    const two = new Uint8Array(BOARD * BOARD);
    for (const i of [5 * BOARD + 5, 6 * BOARD + 6, 6 * BOARD + 7]) two[i] = 1;
    expect(edges(two).map((l) => l.length).sort()).toEqual([4, 6]);
  });

  it('lays sparks evenly along the edge of any charge', () => {
    const charge = { ...lump, cells: lump.cells.map((id) => (id ? MAT.charge : 0)) };
    const d = edgeSparks(charge, 16);
    expect(d.sparks).toHaveLength(16);
    expect(checkDrawing({ ...d, cells: d.cells.map((id, i) => (i === C * BOARD + C + 10 ? MAT.core : id)) }).join()).not.toMatch(/not touching/);
    const gaps = d.sparks.map((s, i) => Math.hypot(s[0] - d.sparks[(i + 1) % 16][0], s[1] - d.sparks[(i + 1) % 16][1]));
    expect(Math.min(...gaps)).toBeGreaterThan(Math.max(...gaps) * 0.55);
    const pair = applyStroke(applyStroke(blank(), [[C - 40, C], [C - 30, C]], set({ tool: 'disc', material: MAT.charge })), [[C + 40, C], [C + 50, C]], set({ tool: 'disc', material: MAT.charge }));
    expect(edgeSparks(pair, 8).sparks.filter(([x]) => x < C)).toHaveLength(4);
    expect(edgeSparks(blank(), 8).sparks).toEqual([]);
  });

  it('draws sparks as a trail, and moves one that is dragged', () => {
    const trail = applyStroke(blank(), [[C - 30, C], [C + 30, C]], set({ tool: 'spark', gap: 10 }));
    expect(trail.sparks).toHaveLength(7);
    const moved = applyStroke(trail, [[C, C], [C, C + 20]], set({ tool: 'spark' }));
    expect(moved.sparks).toHaveLength(7);
    expect(moved.sparks).toContainEqual([C, C + 20]);
    expect(applyStroke(trail, [[C - 30, C], [C + 5, C]], set({ tool: 'spark', material: 0 })).sparks).toHaveLength(3);
  });
});

describe('moving pieces', () => {
  const two = applyStroke(applyStroke(blank(), [[C - 50, C], [C - 38, C]], set({ tool: 'disc', material: MAT.charge })), [[C + 20, C - 9], [C + 50, C + 20]], set({ tool: 'box', material: MAT.shell }));
  const both = applyStroke(two, [[C - 58, C]], set({ tool: 'spark' }));

  it('picks up one piece with its sparks, and puts it back untouched', () => {
    const p = liftAt(both, [C - 50, C], true)!;
    expect(p.sparks).toHaveLength(1);
    expect(count(p.base, MAT.charge)).toBe(0);
    expect(same(putDown(p), both)).toBe(true);
    const moved = putDown({ ...p, move: [7, -12] });
    expect(count(moved, MAT.charge)).toBe(count(both, MAT.charge));
    expect(moved.sparks).toEqual([[C - 51, C - 12]]);
  });

  it('turns and flips without losing a cell', () => {
    const p = liftAt(both, [C + 30, C], true)!;
    for (const q of [{ ...p, turn: Math.PI / 2 }, { ...p, turn: Math.PI }, flipped(p, 'across'), flipped(p, 'down')]) expect(count(putDown(q), MAT.shell)).toBe(count(both, MAT.shell));
    expect(same(putDown({ ...p, turn: Math.PI * 2 }), both)).toBe(true);
    expect(same(putDown(flipped(flipped(p, 'across'), 'across')), both)).toBe(true);
  });

  it('cuts a part out of the middle of a shape and leaves a gap', () => {
    const ball = applyStroke(blank(), [[C, C], [C + 30, C]], set({ tool: 'disc' }));
    for (const area of ['box', 'round'] as const) {
      const cut = liftInside(ball, areaOutline(area, [[C + 2, C - 8], [C + 14, C + 4]]))!;
      const taken = count({ ...ball, cells: cut.cells }, MAT.core);
      expect(taken).toBeGreaterThan(130);
      expect(count(cut.base, MAT.core)).toBe(count(ball, MAT.core) - taken);
      const away = putDown({ ...cut, move: [55, 0] });
      expect(count(away, MAT.core)).toBe(count(ball, MAT.core));
      expect(at(away, C + 5, C - 5)).toBe(0);
      expect(same(putDown(cut), ball)).toBe(true);
    }
  });

  it('can take one material, or what a loop goes round', () => {
    const nest = PRESETS[0].design;
    const core = liftAt(nest, [C, C], false)!;
    expect(count(core.base, MAT.core)).toBe(0);
    expect(count(core.base, MAT.shell)).toBe(count(nest, MAT.shell));
    expect(core.sparks).toEqual([]);
    expect(count(liftInside(both, [[C, 0], [250, 0], [250, 250], [C, 250]])!.base, MAT.charge)).toBe(count(both, MAT.charge));
    expect(liftAt(both, [C, C + 60], true)).toBeNull();
  });
});

/** A random mark, including ones that start or end outside the limit. */
function randomMark(random: () => number, d: Drawing): Drawing {
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const point = (): Point => [random() * 200 + 28, random() * 200 + 28];
  if (random() < 0.05) return spreadSparks(d, pick([1, 8, 24]));
  return applyStroke(d, Array.from({ length: 1 + Math.floor(random() * 4) }, point), {
    tool: pick<Tool>(['brush', 'shape', 'line', 'ring', 'disc', 'box', 'stamp', 'wrap', 'fill', 'spark']), material: Math.floor(random() * 8), size: 1 + Math.floor(random() * 30),
    mirror: pick<Mirror>([1, 2, 4, 8]), onlyEmpty: random() < 0.3, snap: random() < 0.7,
    hollow: random() < 0.3, smooth: random() < 0.5, stamp: pick(Object.keys(STAMPS) as Stamp[]), gap: 5 + Math.floor(random() * 20), whole: true, area: 'loop',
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
