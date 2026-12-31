import { expect, it } from 'vitest';
import { PRESETS } from '../src/presets';
import { MATERIAL_NAMES } from '../src/sim/materials';
import { TIPS } from '../src/sim/tips';

const NAMES = PRESETS.map((p) => p.design.name);

it.each(MATERIAL_NAMES)('%s has a short tip', (name) => {
  const { where, how, test } = TIPS[name];
  expect(how.length).toBeGreaterThanOrEqual(2);
  expect(how.length).toBeLessThanOrEqual(4);
  for (const text of [where, ...how, test]) {
    expect(text).toMatch(/^[A-Z0-9].*\.$/);
    expect(text.length).toBeLessThanOrEqual(150);
  }
});

it('only sends players to starters that exist', () => {
  for (const { test } of Object.values(TIPS)) {
    const named = /^(?:Open|In|Fire) ((?:[A-Z][a-z]+)(?: [a-z]+)?)(?=,| and| with|\.)/.exec(test)?.[1];
    if (named) expect(NAMES).toContain(named);
  }
});
