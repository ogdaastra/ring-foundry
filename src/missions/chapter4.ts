import { ringDesign } from '../design';
import { gap, highest } from './facts';
import { apart, atLeast, atMost, box, disc, glows, painted, weighsAtMost, without, type Mission, type Shape } from './kit';

/** A small bell with a block of charge behind it, pointing right. */
const horn = (x: number, half = 6): Shape[] => [['bell', box(x, -half, 6, 2 * half)], ['charge', box(x - 12, -half, 12, 2 * half)]];
/** The wall of an oval. Its two bright spots sit 52 cells either side of the middle. */
const oval = (x: number, y: number) => { const d = Math.hypot(x - 52, y) + Math.hypot(x + 52, y); return d >= 162 && d < 172; };

/** The cold room: bells, lanterns and the hum between them. */
export const CHAPTER4: Mission[] = [
  {
    id: 'lamp',
    title: 'Night lamp',
    from: 'lund',
    says: 'I dropped a spanner in the cold room and a lamp came on.',
    brief: 'A bell hums when it is squeezed suddenly. A lantern fills with light while the hum around it is loud. The hum gets weaker as it spreads. Light this lantern without any core at all.',
    goals: [without('core'), atLeast('lantern', 150), atMost('bell', 80), glows(50)],
    extra: glows(98),
    hint: 'The bell is too far away. Draw another one at the dashed box with its charge behind it, and put a spark at the back of the charge.',
    marks: [{ shape: 'box', x: -32, y: -6, w: 6, h: 12 }, { shape: 'box', x: -44, y: -6, w: 12, h: 12 }],
    start: painted('Mission 16: Night lamp', [[-84, 0]], ['lantern', disc(0, 0, 8)], ...horn(-74)),
    after: { from: 'lund', text: 'I read half a newspaper by it. The news was old, but it was nice to be asked.' },
    issues: { materials: ['bell', 'lantern'] },
  },
  {
    id: 'gallery',
    title: 'The whispering room',
    from: 'roke',
    says: 'My grandmother’s church did this. You could hear people confess from the font.',
    brief: 'Echo is a wall for the hum. In an oval room, everything that leaves one bright spot meets again at the other. The bell is on one of them. Find the other and move the lantern there.',
    goals: [atLeast('lantern', 75), atMost('bell', 120), apart('bell', 'lantern', 90), glows(50)],
    extra: atMost('bell', 80),
    hint: 'The two bright spots are mirror images. The bell sits 52 cells left of the middle, so the lantern belongs 52 cells right of it. Erase the old lantern, or it will drink some of the hum.',
    marks: [{ shape: 'circle', r: 5, x: 52, y: 0 }],
    start: painted('Mission 17: The whispering room', [[-70, 0]], ['echo', oval], ['bell', disc(-52, 0, 6)], ['charge', box(-72, -8, 13, 16)], ['lantern', disc(40, 36, 5)]),
    after: { from: 'roke', text: 'All that way, and it arrived as if it had been posted. Remarkable. Forget I said posted.' },
    issues: { materials: ['echo'] },
  },
  {
    id: 'lens',
    title: 'Reading glass',
    from: 'wren',
    says: 'I need a little more light in the archive. The bell has to stay in the corridor.',
    brief: 'The hum slows down inside a lens, so a round piece bends it toward a spot on the far side. Bells and lantern must stay well apart, and there are no walls to help this time.',
    goals: [atLeast('lantern', 150), atMost('bell', 75), apart('bell', 'lantern', 45), without('echo'), glows(50)],
    extra: glows(70),
    hint: 'Put a disc of lens between them, nearer the lantern than the bell. A small one helps a little, and a bigger one gathers more.',
    marks: [{ shape: 'circle', r: 14, x: -24, y: 0 }],
    start: painted('Mission 18: Reading glass', [[-70, 0]], ['lantern', disc(0, 0, 8)], ...horn(-60)),
    after: { from: 'wren', text: 'I can read the labels now. Somebody has been relabelling them, very neatly.' },
    issues: { materials: ['lens'] },
  },
  {
    id: 'hush',
    title: 'Quiet, please',
    from: 'quill',
    says: 'There is an inspector upstairs. Nothing down here is to glow until they have finished their tea.',
    brief: 'Hush soaks up the hum. These bells stand all round the lantern, and they have to ring. Keep the lantern dark anyway, without moving the bells far away.',
    goals: [
      atLeast('lantern', 200), atLeast('bell', 300),
      { text: '16 cells or less between bell and lantern', read: (f) => gap(f.design, 'bell', 'lantern'), most: 16 },
      { text: 'Bells 80% ringing, or more', read: (f) => f.shot && highest(f.shot, 'ringing') * 100, least: 80 },
      { text: 'Lantern 2% lit, or less', read: (f) => f.shot && highest(f.shot, 'glow') * 100, most: 2 },
    ],
    extra: weighsAtMost(5500),
    hint: 'Swap the foam for hush, then move the bells out a little to make room for more of it. It takes about 14 cells to stop the hum completely.',
    marks: [{ shape: 'circle', r: 8 }, { shape: 'circle', r: 22 }, { shape: 'circle', r: 26 }, { shape: 'circle', r: 50 }],
    start: ringDesign('Mission 19: Quiet, please', 16, [['lantern', 8], ['foam', 10], ['bell', 4], ['charge', 24]]),
    after: { from: 'quill', text: 'They heard nothing and saw nothing, and they had two biscuits.' },
    issues: { materials: ['hush'] },
  },
];
