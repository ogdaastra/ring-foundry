import { ringDesign, type Layer } from './design';
import type { Design } from './sim/board';

export interface Preset { id: string; note: string; design: Design }

const preset = (id: string, name: string, note: string, sparks: number, ...layers: Layer[]): Preset =>
  ({ id, note, design: ringDesign(name, sparks, layers) });

export const PRESETS: Preset[] = [
  preset('even', 'Even squeeze', 'Sixteen sparks press the core from every side at once.', 16,
    ['core', 12], ['shell', 6], ['charge', 32]),
  preset('lopsided', 'Lopsided', 'The same rings with one spark, so the push comes from the top first.', 1,
    ['core', 12], ['shell', 6], ['charge', 32]),
  preset('mirror', 'Mirror ring', 'A smaller core, with a mirror sending chain particles back in.', 16,
    ['core', 10], ['mirror', 5], ['shell', 5], ['charge', 32]),
  preset('heart', 'Fuel heart', 'Fuel in the middle lights if the core gets hot enough around it.', 16,
    ['fuel', 5], ['core', 7], ['mirror', 5], ['shell', 5], ['charge', 34]),
  preset('eager', 'Too eager', 'A core so big that it starts before the squeeze arrives.', 16,
    ['core', 16], ['shell', 8], ['charge', 40]),
  preset('soaked', 'Soaked', 'It squeezes well, but a sponge soaks up the chain.', 16,
    ['core', 12], ['sponge', 6], ['charge', 32]),
];
