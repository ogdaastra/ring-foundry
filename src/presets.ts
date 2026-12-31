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

/** A jar, a gap to fill between x = -20 and 20, and a stake, joined by copper at this height. */
const wire = (y: number): [MaterialName, Shape][] => [['copper', box(-50, y - 3, 100, 6)], ['void' as MaterialName, box(-10, y - 3, 20, 6)], ['jar', box(-64, y - 8, 14, 16)], ['stake', box(50, y - 8, 14, 16)]];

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
  { id: 'greenhouse', note: 'A jar lights a filament. The light and the damp from the water wake the moss, and it grows into the gap.',
    design: painted('Greenhouse', [], ...wire(-6), ['filament', box(-10, -9, 20, 6)], ['moss', box(-16, 3, 32, 8)], ['water', box(-20, 16, 40, 12)], ['glass', box(-24, 29, 48, 3)], ['glass', box(-24, 3, 3, 29)], ['glass', box(21, 3, 3, 29)]) },
  { id: 'relay', note: 'Light crosses the gap. The filament wakes the suncloth, and the suncloth powers a coil that hauls iron in from both sides.',
    design: painted('Relay', [], ...wire(-32), ['filament', box(-14, -35, 28, 6)], ['suncloth', box(-16, -24, 32, 8)], ['copper', box(-3, -16, 6, 8)], ['coil', box(-8, -8, 16, 16)], ['copper', box(-3, 8, 6, 30)], ['stake', box(-8, 38, 16, 10)],
      ['iron', disc(-24, 0, 6)], ['iron', disc(24, 0, 6)]) },
  { id: 'slowburn', note: 'Current lights the tinder, tinder lights the tar and coal, and the ice has a bad day.',
    design: painted('Slow burn', [], ...wire(0), ['tinder', box(-10, -3, 20, 6)], ['coal', box(-16, -15, 32, 12)], ['tar', box(-16, 3, 32, 7)], ['coal', box(-16, 10, 32, 6)], ['ice', box(-16, -27, 32, 11)], ['water', box(-16, 17, 32, 10)], ['brick', box(-20, -31, 40, 4)], ['brick', box(-20, 27, 40, 4)]) },
  { id: 'cellar', note: 'Vinegar in the middle. Its fumes rust the iron, unless the chalk drinks them first.',
    design: painted('Vinegar cellar', [], ['glass', (x, y) => Math.hypot(x, y) < 44 && Math.hypot(x, y) > 40], ['vinegar', disc(0, 0, 11)], ['iron', box(-32, -12, 9, 24)], ['chalk', box(15, -20, 5, 40)], ['iron', box(24, -12, 9, 24)]) },
  { id: 'bakery', note: 'A small bang bursts the puffballs, and the spores set the yeast rising.',
    design: painted('Bakery', [[0, 0]], ['brick', (x, y) => { const r = Math.hypot(x, y); return r > 48 && r < 54; }], ['yeast', (x, y) => { const r = Math.hypot(x, y); return r > 22 && r < 32; }], ['puffball', (x, y) => { const r = Math.hypot(x, y); return r > 9 && r < 17; }], ['charge', disc(0, 0, 5)]) },
  { id: 'window', note: 'One bang, four walls. Glass shatters, iron dents, brick cracks and rubber springs back. Try the Bending view.',
    design: painted('Four walls', [[0, 0]], ['glass', box(-34, -14, 5, 28)], ['iron', box(29, -14, 5, 28)], ['brick', box(-14, -34, 28, 5)], ['rubber', box(-14, 29, 28, 5)], ['charge', disc(0, 0, 13)]) },
  { id: 'observer', note: 'The witness only carries current once a chain has passed it. When the core goes, the light comes on.',
    design: { ...ringDesign('Witness', 16, [['core', 12], ['shell', 6], ['charge', 32]]) } },
  { id: 'daybreak', note: 'No charge, no squeeze. Two filaments light up a dawn core from both sides, and it wakes.',
    design: painted('Daybreak', [], ['jar', box(-62, -12, 16, 24)], ['stake', box(46, -12, 16, 24)], ['copper', box(-46, -34, 6, 68)], ['copper', box(40, -34, 6, 68)],
      ['filament', box(-40, -34, 80, 6)], ['filament', box(-40, 28, 80, 6)], ['dawn', disc(0, 0, 21)]) },
  { id: 'thunderhead', note: 'The core is part of the circuit. It wakes as the current comes through.',
    design: painted('Thunderhead', [], ['jar', box(-66, -14, 22, 28)], ['stake', box(44, -14, 22, 28)], ['copper', box(-44, -7, 88, 14)], ['mirror', disc(0, 0, 24)], ['storm', disc(0, 0, 19)], ['copper', box(-44, -7, 27, 14)], ['copper', box(17, -7, 27, 14)]) },
  preset('loft', 'Choir loft', 'Too much core to leave awake, but this one sleeps until the bells ring.', 16,
    ['choir', 14], ['shell', 6], ['bell', 3], ['charge', 34]),
  preset('evensong', 'Evensong', 'No core at all. The hum meets in the middle, warms the hymn fuel and lights it.', 16,
    ['hymn', 8], ['foam', 10], ['bell', 4], ['charge', 24]),
  { id: 'banked', note: 'A flash of tinder sets the smoulder fuel going, and its slow heat works into the ember core.',
    design: painted('Banked fire', [], ...wire(-26), ['tinder', box(-24, -29, 48, 6)], ['smoulder', box(-24, -23, 48, 44)], ['ember', box(-16, -15, 32, 32)]) },
  { id: 'spring', note: 'One small bang bursts the puffballs. The spores sink into the bloom core and wake it, slowly.',
    design: painted('Late spring', [[0, -34], [0, 34]], ['puffball', disc(0, 0, 30)], ['bloom', disc(0, 0, 22)], ['puffball', disc(0, 0, 5)], ['charge', disc(0, -34, 5)], ['charge', disc(0, 34, 5)]) },
];

// The witness starter is the first one with a lamp wired up outside it.
{
  const design = PRESETS.find((p) => p.id === 'observer')!.design;
  const add = painted('', [], ['jar', box(-20, 80, 12, 12)], ['copper', box(-8, 84, 5, 5)], ['witness', box(-3, 76, 8, 13)], ['filament', box(5, 84, 10, 5)], ['stake', box(15, 80, 12, 12)]);
  add.cells.forEach((id, i) => { if (id) design.cells[i] = id; });
}
