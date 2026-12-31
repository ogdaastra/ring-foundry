import { describe, expect, it } from 'vitest';
import { toFile } from '../src/design';
import { PRESETS } from '../src/presets';
import { ShotLog, bestDesigns, readRecords, trim, type Outcome, type ShotRecord } from '../src/rooms/log';
import { EXHIBITS, HALLS, TESTS } from '../src/rooms/museum/exhibits';
import { MODELS } from '../src/rooms/museum/models';
import { POOL, ROOMS, SPOTS, WIDE, roomAt, walkTo } from '../src/rooms/museum/plan';
import { arrivalAt, burstOf, gauge } from '../src/rooms/range/burst';
import { FRAMES, NR, NZ, Plume } from '../src/rooms/range/plume';

const good: Outcome = { score: 110, coreShare: 0.8, fuelShare: 0, rest: 0.6, chain: 1.4, squeeze: 2, gap: 0, cover: 1, drift: [0, 0] };
const record = (fired: number, score: number, preset = 0): ShotRecord => ({ fired, name: `Shot ${fired}`, outcome: { ...good, score }, file: toFile(PRESETS[preset].design) });

describe('shot log', () => {
  it('drops anything in storage that is not a shot', () => {
    const fine = record(1, 5);
    const bad = [null, 7, {}, { ...fine, fired: 'x' }, { ...fine, outcome: { ...fine.outcome, score: null } }, { ...fine, outcome: { ...fine.outcome, drift: [1] } }, { ...fine, file: { cells: 'zz' } }];
    expect(readRecords(JSON.stringify([...bad, fine]))).toEqual([fine]);
    for (const text of [null, '', '{', '{}', '"a"']) expect(readRecords(text)).toEqual([]);
  });

  it('shows each drawing once, by its best shot', () => {
    const best = bestDesigns([record(1, 5), record(2, 50), record(3, 20, 1), record(4, 0.01, 2)], 6);
    expect(best.map((r) => r.fired)).toEqual([2, 3]);
  });

  it('keeps an old good shot when many new ones follow', () => {
    const all = [record(1, 500, 1), ...Array.from({ length: 40 }, (_, i) => record(i + 2, 1))];
    const kept = trim(all);
    expect(kept.length).toBeLessThanOrEqual(20);
    expect(kept.some((r) => r.fired === 1)).toBe(true);
    expect(kept[0].fired).toBe(41);
  });

  it('works for the visit when storage is refused', () => {
    const refuse = () => { throw new Error('refused'); };
    const log = new ShotLog({ getItem: refuse, setItem: refuse });
    const shot = { design: PRESETS[0].design, rest: 0.5, result: { score: 9, coreShare: 0.1, fuelShare: 0, readings: [] } };
    log.add(shot as never, 1);
    expect(log.all().map((r) => r.outcome.score)).toEqual([9]);
  });
});

describe('burst', () => {
  it('grows with the score', () => {
    const sizes = [0.01, 0.1, 1, 10, 100, 1000].map((score) => burstOf({ ...good, score }).size);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(new Set(sizes).size).toBe(sizes.length);
  });

  it('shows what went wrong', () => {
    expect(burstOf(good).kind).toBe('clean');
    expect(burstOf({ ...good, score: 0.01, coreShare: 0 }).kind).not.toBe('clean');
    expect(burstOf({ ...good, rest: 1.1, score: 6 }).kind).toBe('early');
    expect(burstOf({ ...good, drift: [9, 0], gap: 12 }).kind).toBe('leaning');
    expect(burstOf({ ...good, fuelShare: 0.6, score: 320 }).kind).toBe('twin');
  });

  it('reaches far gauges later and weaker', () => {
    const b = burstOf(good);
    const peak = (d: number) => Math.max(...Array.from({ length: 400 }, (_, i) => gauge(i / 40, d, b)));
    expect(arrivalAt(350, b)).toBeGreaterThan(arrivalAt(100, b));
    expect(peak(100)).toBeGreaterThan(peak(350));
    expect(gauge(arrivalAt(350, b) - 0.1, 350, b)).toBe(0);
  });
});

describe('cloud', () => {
  it('rises, stays finite and comes out the same every time', () => {
    const run = () => { const p = new Plume(burstOf(good)); while (!p.done) p.advance(); return p; };
    const [a, b] = [run(), run()];
    expect(a.ready).toBe(FRAMES);
    expect(a.frames.every((v, i) => v === b.frames[i])).toBe(true);
    expect(a.tops.every(Number.isFinite)).toBe(true);
    expect(a.tops[120]).toBeGreaterThan(a.tops[10] + 10);
    expect(Math.max(...a.tops)).toBeLessThanOrEqual(NZ);
    expect(a.frames.length).toBe(FRAMES * NR * NZ * 4);
  }, 60_000);
});

describe('museum', () => {
  it('gives every exhibit a place, a model, words and a source', () => {
    const ids = EXHIBITS.map((e) => e.id).sort();
    expect(new Set(ids).size).toBe(ids.length);
    expect(SPOTS.map((s) => s.id).sort()).toEqual(ids);
    expect(Object.keys(MODELS).sort()).toEqual(ids);
    for (const e of EXHIBITS) {
      expect(e.text.length, e.id).toBeGreaterThan(0);
      expect(e.sources.length, e.id).toBeGreaterThan(0);
      for (const s of e.sources) expect(new URL(s.url).protocol).toBe('https:');
      expect(roomAt(SPOTS.find((s) => s.id === e.id)!.z).id, e.id).toBe(e.hall);
    }
    for (const h of HALLS) expect(EXHIBITS.some((e) => e.hall === h.id)).toBe(true);
  });

  it('counts the same number of tests in the words and on the wall', () => {
    const sum = TESTS.reduce((n, [, tests]) => n + tests, 0);
    expect(sum).toBe(2056);
    expect(EXHIBITS.find((e) => e.id === 'listening')!.text.join(' ')).toContain('2,056');
  });

  it('keeps visitors inside, whichever way they push', () => {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let me = { x: 0, z: 6 };
    const seen = new Set<string>();
    for (let i = 0; i < 60_000; i++) {
      // Mostly onward, so the walk gets through every doorway.
      const a = i % 3000 < 1500 ? Math.atan2(-me.x * 0.3 + (random() - 0.5) * 6, -1) : random() * 7;
      me = walkTo(me, Math.sin(a) * 0.5, Math.cos(a) * 0.5, []);
      expect(Math.abs(me.x)).toBeLessThan(WIDE / 2);
      expect(me.z).toBeLessThan(ROOMS[0].from);
      expect(me.z).toBeGreaterThan(ROOMS.at(-1)!.to);
      if (Math.abs(me.x) < POOL.x - 0.01 && Math.abs(me.z - POOL.at) < POOL.z - 0.01) throw new Error(`in the water at ${me.x}, ${me.z}`);
      seen.add(roomAt(me.z).id);
    }
    expect(seen.size).toBe(ROOMS.length);
  });
});
