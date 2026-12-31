import { describe, expect, it } from 'vitest';
import { changedCells } from '../src/console/compare';
import { emptyTrace, highest, indexAt, pointOf, push, thin, timeline } from '../src/console/trace';
import { ringDesign } from '../src/design';
import { arrival } from '../src/report';
import { boardOf } from '../src/sim/board';
import type { Reading } from '../src/sim/sim';

const reading = (over: Partial<Reading>): Reading => ({
  time: 0, dt: 0.25, chain: 0.9, level: -26, coreBurned: 0, fuelBurned: 0, squeeze: 1, peakSqueeze: 1, x: 128, y: 128, fastest: 0, alive: 100, melted: 0, set: 0, released: 0, ringing: 0, glow: 0, heard: 0, hum: 0, ...over,
} as Reading);
const none = () => 0;

describe('arrival by direction', () => {
  it('is nearly even with many sparks, and late on the far side with one', () => {
    const even = arrival(boardOf(ringDesign('', 16, [['core', 12], ['shell', 6], ['charge', 32]])));
    const one = arrival(boardOf(ringDesign('', 1, [['core', 12], ['shell', 6], ['charge', 32]])));
    expect(even.times.every((t) => t < Infinity)).toBe(true);
    expect(even.last - even.first).toBeCloseTo(even.gap);
    expect(even.gap).toBeLessThan(2);
    expect(one.gap).toBeGreaterThan(10);
  });
  it('is empty without charge', () => {
    const bare = arrival(boardOf(ringDesign('', 0, [['core', 12]])));
    expect([bare.gap, bare.first, bare.last]).toEqual([Infinity, Infinity, Infinity]);
    expect(bare.times.every((t) => t === Infinity)).toBe(true);
  });
});

describe('traces', () => {
  it('measures drift from where the core began, and reaction in steps of ten', () => {
    const p = pointOf(reading({ x: 131, y: 132, level: -26 + Math.LN10 * 3 }), reading({}), none);
    expect(p.drift).toBeCloseTo(5);
    expect(p.reaction).toBeCloseTo(3);
  });
  it('finds the nearest step', () => {
    const t = { ...emptyTrace(), time: [0, 1, 2, 5] };
    expect([-1, 0.4, 0.6, 3, 4, 99].map((x) => indexAt(t, x))).toEqual([0, 0, 1, 2, 3, 3]);
    expect(indexAt(emptyTrace(), 3)).toBe(0);
  });
  it('keeps both ends and every peak when it thins', () => {
    const t = emptyTrace();
    for (let i = 0; i < 5000; i++) push(t, { time: i, chain: i === 1237 ? 9 : 1, squeeze: i === 3001 ? 7 : 1, reaction: 0, score: 0, drift: 0, speed: 0, heard: 0, glow: 0, flow: 0, light: 0, fumes: 0, cracked: 0 });
    const small = thin(t, 200);
    expect(small.time.length).toBeLessThan(210);
    expect([small.time[0], small.time.at(-1)]).toEqual([0, 4999]);
    expect([highest(small.chain), highest(small.squeeze)]).toEqual([9, 7]);
    expect(thin(emptyTrace())).toEqual(emptyTrace());
  });
});

describe('order of events', () => {
  const push0 = { gap: 1, cover: 1, first: 9, last: 10, times: [] };
  it('gives the first time of each, in order', () => {
    const rows = [reading({ time: 1 }), reading({ time: 10, squeeze: 1.4 }), reading({ time: 20, chain: 1.2, squeeze: 1.6 }), reading({ time: 25, chain: 1.3, coreBurned: 5 }), reading({ time: 30, chain: 0.5, squeeze: 0.2 })];
    const all = timeline(rows, none, { core: 100, fuel: 0 }, push0);
    expect(all.map((e) => [e.name, e.time])).toEqual([['lit', 1], ['through', 10], ['squeezed', 10], ['growing', 20], ['reacting', 25], ['dying', 30], ['apart', 30]]);
  });
  it('says nothing about a burn that never came, or a chain that never grew', () => {
    const all = timeline([reading({ time: 1 }), reading({ time: 90 })], none, { core: 100, fuel: 0 }, { gap: Infinity, cover: 0, first: Infinity, last: Infinity, times: [] });
    expect(all).toEqual([]);
  });
});

it('finds the cells that changed between two designs', () => {
  const a = ringDesign('', 16, [['core', 12]]);
  const b = { ...a, cells: a.cells.slice() };
  b.cells[500] = 3;
  expect(changedCells(a.cells, b.cells)).toEqual([500]);
});
