import { describe, expect, it } from 'vitest';
import { emptyDesign, fromFile, ringDesign, toFile } from '../src/design';
import { checkDrawing } from '../src/draw/checks';
import { corePieces, count, outsideCrate, passes, type Facts, type Goal } from '../src/missions/facts';
import { MISSIONS } from '../src/missions/missions';
import { Progress } from '../src/missions/progress';
import { BOARD, type Design } from '../src/sim/board';
import { MAT } from '../src/sim/materials';

const box = (design: Design, x0: number, y0: number, w: number, h: number, id: number = MAT.core) => {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) design.cells[(y + BOARD / 2) * BOARD + x + BOARD / 2] = id;
  return design;
};

describe('goals', () => {
  const goal: Goal = { text: '', read: (f) => f.rest, least: 1, places: 2 };
  const at = (rest?: number): Facts => ({ design: emptyDesign(), rest });
  it('judges the number the player sees', () => {
    expect(passes(goal, at(0.9951))).toBe(true);
    expect(passes(goal, at(0.9949))).toBe(false);
  });
  it('does not guess before the number is known', () => {
    expect(passes(goal, at())).toBeUndefined();
    expect(passes(goal, at(NaN))).toBeUndefined();
  });
});

describe('core pieces', () => {
  it('needs a real gap', () => {
    expect(corePieces(box(box(emptyDesign(), -20, -5, 16, 10), 4, -5, 16, 10), 8)).toBe(2);
    expect(corePieces(box(box(emptyDesign(), -20, -5, 17, 10), 4, -5, 16, 10), 8)).toBe(1);
  });
  it('is not fooled by a crumb', () => {
    expect(corePieces(box(box(emptyDesign(), -20, -5, 16, 10), 20, 0, 3, 3), 8)).toBe(1);
  });
  it('finds none on an empty board', () => { expect(corePieces(emptyDesign(), 8)).toBe(0); });
});

describe('the crate', () => {
  it('holds exactly 72 by 72 cells', () => {
    expect(outsideCrate(box(emptyDesign(), -36, -36, 72, 72))).toBe(0);
    expect(outsideCrate(box(emptyDesign(), -37, -36, 73, 72))).toBe(72);
  });
  it('counts sparks too', () => { expect(outsideCrate({ ...emptyDesign(), sparks: [[10, 10], [128, 128]] })).toBe(1); });
});

describe('missions', () => {
  it('start from boards that survive saving and need no warnings', () => {
    for (const m of MISSIONS) {
      expect(fromFile(JSON.parse(JSON.stringify(toFile(m.start))))).toEqual(m.start);
      if (m.id !== 'chain') expect(checkDrawing(m.start)).toEqual([]);
    }
  });
  it('do not start finished', () => {
    // Drawing goals only. test/missions.mjs fires every starting board as well.
    const drawing = (id: string) => MISSIONS.find((m) => m.id === id)!;
    expect(count(drawing('mirror').start, 'core')).toBeGreaterThan(320);
    expect(outsideCrate(drawing('crate').start)).toBe(0);
    expect(corePieces(drawing('together').start, 8)).toBe(2);
  });
  it('have separate names and ids', () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(5);
    expect(new Set(MISSIONS.map((m) => m.start.name)).size).toBe(5);
  });
});

describe('progress', () => {
  const storage = () => {
    const all = new Map<string, string>();
    return { getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => { all.set(k, v); } };
  };
  it('keeps the better number, whichever way is better', () => {
    const p = new Progress(storage());
    p.finish('a', 300, true); p.finish('a', 320, true); p.finish('a', 250, true);
    p.finish('b', 40, false); p.finish('b', 35, false);
    expect([p.best('a'), p.best('b'), p.best('c')]).toEqual([250, 40, undefined]);
  });
  it('sees what another tab finished', () => {
    const shared = storage();
    const [one, two] = [new Progress(shared), new Progress(shared)];
    one.finish('a', 1, true); two.finish('b', 2, true); one.open = 'b';
    expect([two.best('a'), two.best('b'), two.open]).toEqual([1, 2, 'b']);
  });
  it('brings a board back, and ignores a damaged one', () => {
    const s = storage();
    const p = new Progress(s);
    const design = ringDesign('x', 4, [['core', 9], ['charge', 9]]);
    p.keep('a', toFile(design));
    expect(p.board('a')).toEqual(design);
    s.setItem('ring-foundry-missions-board-a', '{"format":');
    s.setItem('ring-foundry-missions', '[1');
    expect(p.board('a')).toBeUndefined();
    expect(p.open).toBeNull();
  });
  it('still counts within the visit when storage is blocked', () => {
    const p = new Progress(null);
    p.finish('a', 1, true);
    expect(p.best('a')).toBe(1);
    expect(() => p.keep('a', toFile(emptyDesign()))).toThrow();
  });
});
