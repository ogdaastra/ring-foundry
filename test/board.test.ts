import { describe, expect, it } from 'vitest';
import { BOARD, BURN_SPEED, MAX_RADIUS, buildParticles, packTag, radiusOf, rasterise } from '../src/sim/board';
import { MAT } from '../src/sim/materials';
import { MAX_PARTICLES } from '../src/sim/sim';
import { arrivalGap, explain } from '../src/report';
import { PRESETS } from '../src/presets';

const byId = (id: string) => PRESETS.find((p) => p.id === id)!.design;
const at = (x: number, y: number) => y * BOARD + x;

describe('board', () => {
  it('lays rings from the centre outward', () => {
    const { cells } = rasterise(byId('even'));
    const c = BOARD / 2;
    expect(cells[at(c, c)]).toBe(MAT.core);
    expect(cells[at(c + 14, c)]).toBe(MAT.shell);
    expect(cells[at(c + 30, c)]).toBe(MAT.charge);
    expect(cells[at(c + 60, c)]).toBe(MAT.void);
  });

  it('keeps every preset inside the board', () => {
    for (const p of PRESETS) expect(radiusOf(p.design)).toBeLessThanOrEqual(MAX_RADIUS);
  });

  it('never needs more particles than the buffers hold', () => {
    const full = { name: 'full', seed: 1, sparks: 1, layers: [{ material: 'foam' as const, thickness: MAX_RADIUS }] };
    expect(buildParticles(rasterise(full), 'high', 1).count).toBeLessThanOrEqual(MAX_PARTICLES);
  });

  it('builds identical particles from the same seed', () => {
    const board = rasterise(byId('heart'));
    expect(buildParticles(board, 'medium', 7).data).toEqual(buildParticles(board, 'medium', 7).data);
    expect(buildParticles(board, 'medium', 7).data).not.toEqual(buildParticles(board, 'medium', 8).data);
  });

  it('burns outward from a spark at close to the set speed', () => {
    const { burnTime, sparks: [[sx, sy]] } = rasterise(byId('lopsided'));
    const c = BOARD / 2;
    // Straight down from the spark to the inside edge of the charge.
    const i = at(c, Math.round(sy) + 25);
    const true_ = Math.hypot(c + 0.5 - sx, Math.round(sy) + 25.5 - sy) / BURN_SPEED;
    expect(burnTime[i]).toBeGreaterThan(true_ * 0.95);
    expect(burnTime[i]).toBeLessThan(true_ * 1.08);
  });

  it('marks charge that no spark can reach as never burning', () => {
    const design = { ...byId('even'), layers: [
      { material: 'core' as const, thickness: 5 }, { material: 'charge' as const, thickness: 5 },
      { material: 'shell' as const, thickness: 5 }, { material: 'charge' as const, thickness: 10 }] };
    const { burnTime } = rasterise(design);
    expect(burnTime[at(BOARD / 2 + 7, BOARD / 2)]).toBe(Infinity);
    expect(packTag(MAT.charge, Infinity) >>> 16).toBe(0xffff);
  });
});

describe('report', () => {
  const shot = (over: object) => ({ steps: 1, time: 1, score: 0, coreShare: 0, fuelShare: 0,
    readings: [{ time: 1, dt: 1, chain: 0.9, level: -20, coreBurned: 0, fuelBurned: 0, squeeze: 1.1, peakSqueeze: 1, x: 128, y: 128, fastest: 1, alive: 1 }], ...over });
  it('blames an uneven push when one spark is used', () => {
    const d = byId('lopsided');
    expect(arrivalGap(rasterise(d))).toBeGreaterThan(20);
    expect(arrivalGap(rasterise(d))).toBeLessThan(80);
    expect(arrivalGap(rasterise(byId('even')))).toBeLessThan(2);
    expect(explain(d, rasterise(d), 0.9, shot({})).verdict).toMatch(/uneven/);
  });
  it('blames an early start when the chain grows at rest', () => {
    const d = byId('eager');
    expect(explain(d, rasterise(d), 1.13, shot({ score: 9 })).verdict).toMatch(/early/);
  });
  it('notices a missing core', () => {
    const d = { ...byId('even'), layers: [{ material: 'charge' as const, thickness: 20 }] };
    expect(explain(d, rasterise(d), 0, shot({})).why).toMatch(/no core/);
  });
});
