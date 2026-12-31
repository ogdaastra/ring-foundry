import { ringDesign, type Layer } from './design';
import { BOARD, MAX_RADIUS, type Design, type Spark } from './sim/board';
import { MAT, type MaterialName } from './sim/materials';

export interface Preset { id: string; note: string; design: Design }

const preset = (id: string, name: string, note: string, sparks: number, ...layers: Layer[]): Preset =>
  ({ id, note, design: ringDesign(name, sparks, layers) });

type Shape = (x: number, y: number) => boolean;
const disc = (cx: number, cy: number, r: number): Shape => (x, y) => Math.hypot(x - cx, y - cy) < r;
const box = (left: number, top: number, w: number, h: number): Shape => (x, y) => x >= left && x < left + w && y >= top && y < top + h;
/** The wall of an oval. Its two bright spots sit at x = -52 and x = 52. */
const oval: Shape = (x, y) => { const d = Math.hypot(x - 52, y) + Math.hypot(x + 52, y); return d >= 162 && d < 172; };

/** Paints shapes in order, with places counted in cells from the centre of the board. */
function painted(name: string, sparks: Spark[], ...shapes: [MaterialName, Shape][]): Design {
  const cells = new Uint8Array(BOARD * BOARD);
  const c = BOARD / 2;
  cells.forEach((_, i) => {
    const x = (i % BOARD) + 0.5 - c;
    const y = Math.floor(i / BOARD) + 0.5 - c;
    if (Math.hypot(x, y) >= MAX_RADIUS) return;
    for (const [material, shape] of shapes) if (shape(x, y)) cells[i] = MAT[material];
  });
  return { name, seed: 1, cells, sparks: sparks.map(([x, y]): Spark => [c + x, c + y]) };
}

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
  preset('lamp', 'Night lamp', 'Squeezed bells hum, and the hum meets in the middle, where a lantern drinks it.', 16,
    ['lantern', 8], ['foam', 10], ['bell', 4], ['charge', 24]),
  preset('door', 'Wax door', 'The same lamp behind a ring of wax. The hum has to melt its way in first.', 16,
    ['lantern', 8], ['wax', 5], ['foam', 5], ['bell', 4], ['charge', 24]),
  { id: 'gallery', note: 'A whisper at one end of an oval room is loud at the other. Move the lantern and it stays dark.',
    design: painted('Whispering room', [[-70, 0]], ['echo', oval], ['bell', disc(-52, 0, 6)], ['charge', box(-72, -8, 13, 16)], ['lantern', disc(52, 0, 5)]) },
  { id: 'home', note: 'No charge at all. Lodestone falls in from every side, lands together and rings the bell.',
    design: painted('Homecoming', [], ['lode', disc(-60, 0, 8)], ['lode', disc(60, 0, 8)], ['lode', disc(0, -36, 8)], ['lode', disc(0, 36, 8)],
      ['bell', disc(0, 0, 7)], ['lantern', disc(26, -26, 4)], ['lantern', disc(-26, 26, 4)], ['lantern', disc(26, 26, 4)], ['lantern', disc(-26, -26, 4)]) },
  preset('beacon', 'Beacon', 'A dark lantern holds the chain back until the bells wake it.', 16,
    ['core', 14], ['lantern', 3], ['shell', 6], ['bell', 2], ['charge', 38]),
];
