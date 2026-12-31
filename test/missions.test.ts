import { describe, expect, it } from 'vitest';
import { emptyDesign, fromFile, ringDesign, toFile } from '../src/design';
import { checkDrawing } from '../src/draw/checks';
import { changedOnRight, corePieces, cost, count, inside, outsideCrate, passes, weight, type Facts, type Goal } from '../src/missions/facts';
import { CHAPTERS, MISSIONS, isOpen, kitFor, nextMission, starred } from '../src/missions/campaign';
import { CITATIONS } from '../src/missions/citations';
import { LETTERS, arrived } from '../src/missions/letters';
import { dayKey, measure, order, orderById, orderOfDay, orderRecord } from '../src/missions/orders';
import { FIRED } from '../src/missions/orders-data';
import { suits } from '../src/report';
import { Progress } from '../src/missions/progress';
import { BOARD, type Design } from '../src/sim/board';
import { MAT, type MaterialName } from '../src/sim/materials';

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
      // Two of them are missing something on purpose, and the warning is part of the hint.
      if (m.id !== 'chain' && m.id !== 'beacon') expect(checkDrawing(m.start), m.id).toEqual([]);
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
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    expect(new Set(MISSIONS.map((m) => m.start.name)).size).toBe(MISSIONS.length);
  });
  it('keep the first five where saved progress expects them', () => {
    expect(MISSIONS.slice(0, 5).map((m) => m.id)).toEqual(['chain', 'together', 'mirror', 'squeeze', 'crate']);
  });
  it('number their boards in order', () => {
    MISSIONS.forEach((m, i) => expect(m.start.name).toBe(`Mission ${i + 1}: ${m.title}`));
  });
  it('issue every material they start with or name in a goal', () => {
    for (const m of MISSIONS) {
      const kit = kitFor(m, () => undefined).materials;
      for (const [name, id] of Object.entries(MAT)) {
        if (!id || !m.start.cells.includes(id)) continue;
        expect(kit, `${name} in ${m.id}`).toContain(name as MaterialName);
      }
    }
  });
  it('issue every tool by the end of the first chapter', () => {
    expect(kitFor(MISSIONS[4], () => undefined).tools).toHaveLength(12);
  });
});

describe('chapters', () => {
  const finishedUpTo = (n: number) => { const ids = MISSIONS.slice(0, n).map((m) => m.id); return (id: string) => ids.includes(id) ? 1 : undefined; };
  it('open one after another, with two missions to spare', () => {
    expect(CHAPTERS.map((_, i) => isOpen(i, finishedUpTo(0)))).toEqual(CHAPTERS.map((_, i) => i === 0));
    expect(isOpen(1, finishedUpTo(2))).toBe(false);
    expect(isOpen(1, finishedUpTo(3))).toBe(true);
    expect(CHAPTERS.every((_, i) => isOpen(i, finishedUpTo(MISSIONS.length)))).toBe(true);
  });
  it('stay open once something in them is finished', () => {
    const last = CHAPTERS.length - 1;
    expect(isOpen(last, (id) => id === CHAPTERS[last].missions[0].id ? 1 : undefined)).toBe(true);
  });
  it('offer the next mission that is open, then go back for the ones left out', () => {
    const next = (best: (id: string) => number | undefined, after?: (typeof MISSIONS)[0]) => nextMission(best, (i) => isOpen(i, best), after)?.id;
    expect(next(() => undefined)).toBe('chain');
    expect(next((id) => id === 'crate' ? 1 : undefined, MISSIONS[4])).toBe('chain');
    expect(next(finishedUpTo(5), MISSIONS[4])).toBe(MISSIONS[5].id);
    expect(next(() => 1)).toBeUndefined();
  });
  it('know which best numbers met the extra goal', () => {
    const mirror = MISSIONS[2];
    expect([300, 260, 200].map((n) => starred(mirror, () => n))).toEqual([false, true, true]);
    expect(starred(mirror, () => undefined)).toBe(false);
  });
});

describe('letters', () => {
  it('hang on chapters and missions that exist', () => {
    for (const l of LETTERS) expect(l.after ? MISSIONS.some((m) => m.id === l.after) : !!CHAPTERS[l.chapter!], l.id).toBe(true);
    expect(CHAPTERS.map((_, i) => LETTERS.filter((l) => l.chapter === i).length)).toEqual(CHAPTERS.map(() => 1));
  });
  it('start with one, and all come in the end', () => {
    expect(arrived(() => undefined, (i) => i === 0).map((l) => l.id)).toEqual(['welcome']);
    expect(arrived(() => 1, () => true)).toHaveLength(LETTERS.length);
  });
});

describe('citations', () => {
  it('have separate ids and one way each to be earned', () => {
    expect(new Set(CITATIONS.map((c) => c.id)).size).toBe(CITATIONS.length);
    for (const c of CITATIONS) expect(!!c.shot !== !!c.record, c.id).toBe(true);
  });
});

describe('measuring', () => {
  it('adds up a bill and a weight', () => {
    const d = { ...box(emptyDesign(), 0, 0, 10, 10), sparks: [[128, 128]] as [number, number][] };
    expect([cost(d), weight(d)]).toEqual([1040, 400]);
  });
  it('sees what lies in a box', () => {
    const d = box(emptyDesign(), 0, 0, 10, 10);
    expect(inside(d, { x: 8, y: -100, w: 8, h: 200 })).toBe(20);
    expect(inside(d, { x: 10, y: -200, w: 300, h: 400 })).toBe(0);
  });
  it('notices any change on the right, and none on the left', () => {
    const from = { ...box(emptyDesign(), -5, 0, 10, 10), sparks: [[140, 100]] as [number, number][] };
    const copy = () => ({ ...from, cells: from.cells.slice() });
    expect(changedOnRight({ ...box(copy(), -20, 0, 15, 10), sparks: [[140, 100], [20, 100]] }, from)).toBe(0);
    expect(changedOnRight(box(copy(), 0, 0, 1, 1, MAT.shell), from)).toBe(1);
    expect(changedOnRight({ ...copy(), sparks: [[141, 100]] }, from)).toBe(2);
  });
});

describe('orders', () => {
  it('describe the designs that were fired', () => {
    for (const r of FIRED) {
      const d = ringDesign('x', r.sparks, r.layers);
      expect({ ...r, ...measure(d) }, JSON.stringify(r.layers)).toEqual(r);
    }
  });
  it('can always be filled by the design they were built round, and never start filled', () => {
    for (let n = 0; n < 250; n++) {
      const o = order(n);
      const a = o.answer;
      const design = ringDesign('x', a.sparks, a.layers);
      const facts = { design, rest: a.rest, shot: { score: a.score } } as Facts;
      for (const g of [...o.goals, o.extra]) expect(passes(g, facts), `${n}: ${g.text}`).toBe(true);
      expect(new Set(o.goals.map((g) => g.text)).size, String(n)).toBe(o.goals.length);
      expect(o.goals.length).toBeGreaterThan(2);
    }
    // 250 whole boards take 2 to 5 seconds, depending on the machine.
  }, 60_000);
  it('come out the same from the same number or day', () => {
    const terms = (o = orderById('order-1963')) => o?.goals.map((g) => g.text);
    expect(terms()).toEqual(terms(order(1963)));
    const day = new Date(2027, 1, 28, 23, 59);
    expect(terms(orderOfDay(day))).toEqual(terms(orderById('order-2027-02-28')));
    expect(orderById('order-2027-02-30')).toBeUndefined();
    expect(orderById('chain')).toBeUndefined();
  });
  it('change from day to day', () => {
    const days = Array.from({ length: 60 }, (_, i) => orderOfDay(new Date(2027, 0, 1 + i)).number);
    expect(new Set(days).size).toBeGreaterThan(55);
  });
  it('count days in a row across a month, and forgive an unfinished today', () => {
    const today = new Date(2027, 2, 2);
    const ids = [new Date(2027, 1, 27), new Date(2027, 1, 28), new Date(2027, 2, 1)].map((d) => `order-${dayKey(d)}`);
    expect(orderRecord([...ids, 'order-12', 'chain'], today)).toEqual({ filled: 4, streak: 3 });
    expect(orderRecord(ids.slice(0, 2), today).streak).toBe(0);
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
  it('keeps citations and letters apart from missions, and survives damage', () => {
    const s = storage();
    const p = new Progress(s);
    p.finish('a', 1, true);
    p.award('light', 5); p.markRead('welcome'); p.markRead('welcome'); p.everyChapter = true;
    const again = new Progress(s);
    expect([again.citations, again.hasRead('welcome'), again.hasRead('dust'), again.everyChapter, again.best('a')]).toEqual([{ light: 5 }, true, false, true, 1]);
    s.setItem('ring-foundry-file', '{"version":1,"citations":{"x":"y"},"read":7}');
    const hurt = new Progress(s);
    expect([hurt.citations, hurt.hasRead('welcome'), hurt.everyChapter]).toEqual([{}, false, false]);
  });
  it('still counts within the visit when storage is blocked', () => {
    const p = new Progress(null);
    p.finish('a', 1, true);
    expect(p.best('a')).toBe(1);
    expect(() => p.keep('a', toFile(emptyDesign()))).toThrow();
  });
});

describe('advice', () => {
  it('leaves out words a goal rules out', () => {
    const { goals } = MISSIONS[0];
    const avoid = goals.flatMap((g) => g.avoid ?? []);
    expect(suits('Draw a ring of charge on the outside.', avoid)).toBe(false);
    expect(suits('Use a thicker core.', avoid)).toBe(true);
    expect(suits('Use a heavier shellac.', avoid)).toBe(true);
  });
});
