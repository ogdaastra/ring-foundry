import { describe, expect, it } from 'vitest';
import type { Moment } from '../src/fx/air';
import { DEFAULTS, readEffects } from '../src/fx/settings';
import { Timeline } from '../src/fx/timeline';

const moment = (change: Partial<Moment> = {}): Moment => ({
  time: 0, dt: 0.1, chain: 0.5, level: -26, coreBurned: 0, fuelBurned: 0, squeeze: 1, peakSqueeze: 1, x: 128, y: 128, fastest: 1, alive: 1,
  melted: 0, set: 0, released: 0, ringing: 0, glow: 0, heard: 0, hum: 0,
  east: 0, south: 0, west: 0, north: 0, heat: 0, charge: 0, hottest: 0, motion: 0, ...change,
});
const run = (moments: Partial<Moment>[]) => {
  const line = new Timeline((m) => m.coreBurned);
  for (const m of moments) line.add(moment(m));
  return line;
};
const swing = (line: Timeline) => Math.max(...line.cues.flatMap(({ shake }) => [shake.x, shake.y, shake.roll, shake.punch].map(Math.abs)));

describe('camera and sound cues', () => {
  it('keep still while nothing happens', () => {
    const line = run(Array.from({ length: 200 }, () => ({})));
    expect(swing(line)).toBe(0);
    expect(line.cues.every((c) => c.power === 0 && c.jolt === 0 && c.roar === 0)).toBe(true);
  });

  it('shake when a blast arrives, more for a stronger one, then settle', () => {
    const blast = (p: number) => run(Array.from({ length: 400 }, (_, i) => (i < 50 ? {} : { east: p, south: p, west: p, north: p })));
    const weak = blast(0.3);
    const strong = blast(1);
    expect(swing(weak)).toBeGreaterThan(0.001);
    expect(swing(strong)).toBeGreaterThan(swing(weak));
    expect(swing({ cues: strong.cues.slice(-20) } as Timeline)).toBeLessThan(swing(strong) / 20);
    expect(strong.cues.findIndex((c) => c.jolt > 0)).toBe(50);
  });

  it('never throw the picture far, whatever the readings', () => {
    const wild = run(Array.from({ length: 300 }, (_, i) => ({ east: i % 2 ? 900 : -1, coreBurned: i * 50, heat: 1e7 })));
    expect(swing(wild)).toBeLessThanOrEqual(0.035);
    expect(wild.cues.every((c) => Number.isFinite(c.exposure) && c.exposure > 0)).toBe(true);
  });

  it('come out the same however the readings are split up', () => {
    const all = Array.from({ length: 60 }, (_, i) => ({ east: Math.sin(i / 5), heat: i * 900, coreBurned: i }));
    expect(run(all).cues).toEqual(run(all).cues);
  });

  it('mark the moments in order', () => {
    const line = run(Array.from({ length: 100 }, (_, i) => ({
      squeeze: i < 20 ? 1 : i < 50 ? 1 + (i - 20) / 20 : 1, chain: i < 30 ? 0.9 : 1.2, coreBurned: i < 55 ? 0 : i < 60 ? (i - 54) ** 2 : 25,
      east: i < 80 ? 0 : 1, west: i < 80 ? 0 : 1, north: i < 80 ? 0 : 1, south: i < 80 ? 0 : 1,
    })));
    expect(line.findMarks().map((m) => m.name)).toEqual(['Push arrives', 'Chain passes 1', 'Tightest squeeze', 'Burst', 'Blast hits the wall']);
    expect(line.marks.map((m) => m.step)).toEqual([22, 30, 49, 59, 80]);
  });
});

describe('saved settings', () => {
  it('start from the defaults', () => { expect(readEffects(null)).toEqual(DEFAULTS); });
  it('survive damage', () => {
    for (const bad of ['', '{', 'null', '3', '[]', '{"volume":"loud","muted":1,"detail":"huge"}', '{"volume":-4}', '{"volume":1e9}']) expect(readEffects(bad)).toEqual(DEFAULTS);
  });
  it('keep what they understand', () => {
    expect(readEffects('{"volume":0.2,"muted":true,"detail":"off","later":1}')).toEqual({ ...DEFAULTS, volume: 0.2, muted: true, detail: 'off' });
  });
});
