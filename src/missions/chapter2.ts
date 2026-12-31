import { ringDesign } from '../design';
import { inside, type Box } from './facts';
import { atLeast, calm, carve, costAtMost, restAtMost, score, sparksAtMost, weighsAtMost, type Mission } from './kit';

/** The water main under the Pan. */
const PIPE: Box = { x: 12, y: -100, w: 8, h: 200 };
/** Half the width of the hole in "The missing middle". */
const HOLE = 5;

/** The audit: the same job with less of everything. */
export const CHAPTER2: Mission[] = [
  {
    id: 'bill',
    title: 'The bill',
    from: 'sack',
    says: 'Thirteen thousand crowns. For a noise.',
    brief: 'Every cell has a price, and so does every spark. Core and mirror are dear, and charge is cheap until you see how much of it there is. Get the same score for less money.',
    goals: [costAtMost(12_000), calm, score(33)],
    extra: costAtMost(10_800),
    hint: 'Eight sparks do nearly as well as sixteen. Swap the outside of the core for mirror, then trim the charge from the outside in.',
    marks: [{ shape: 'circle', r: 10 }, { shape: 'circle', r: 15 }, { shape: 'circle', r: 44 }],
    start: ringDesign('Mission 6: The bill', 16, [['core', 12], ['shell', 6], ['charge', 32]]),
    after: { from: 'sack', text: 'Approved. I have also found four crowns in your sofa.' },
  },
  {
    id: 'sparks',
    title: 'Three sparks',
    from: 'sack',
    says: 'Sixteen fuses? The last man managed with his lighter.',
    brief: 'With few sparks the burn reaches some sides late, and the push goes lopsided. The further the burn has to travel, the rounder it gets. Work with three sparks at most.',
    goals: [sparksAtMost(3), calm, score(30)],
    extra: sparksAtMost(2),
    hint: 'A mirror ring helps the core forgive an uneven push. After that, a much thicker charge gives two sparks time to wrap all the way round.',
    marks: [{ shape: 'circle', r: 10 }, { shape: 'circle', r: 15 }],
    start: ringDesign('Mission 7: Three sparks', 3, [['core', 12], ['shell', 6], ['charge', 32]]),
    after: { from: 'lund', text: 'Three fuses, three seconds saved. I am going to learn to whistle.' },
  },
  {
    id: 'pipe',
    title: 'The water main',
    from: 'lund',
    says: 'The town would like to keep its baths.',
    brief: 'A water pipe runs under the Pan, and nothing may stand on it. The Ring tool always draws around the middle of the board. Disc draws around any point you like.',
    goals: [
      { text: 'Nothing on the pipe', read: (f) => inside(f.design, PIPE), most: 0, quiet: true },
      calm,
      score(25),
    ],
    extra: score(42),
    hint: 'Start again further left. Draw discs around the dot from the largest to the smallest: charge, shell, then core. Then use Space evenly.',
    marks: [{ shape: 'dot', x: -40, y: 0 }, { shape: 'circle', r: 48, x: -40, y: 0 }, { shape: 'circle', r: 12, x: -40, y: 0 }],
    outline: { shape: 'box', ...PIPE },
    start: carve(ringDesign('Mission 8: The water main', 16, [['core', 12], ['shell', 6], ['charge', 32]]), (x) => x >= PIPE.x && x < PIPE.x + PIPE.w),
    after: { from: 'lund', text: 'Not a drip. The mayor sent a cake. It is shaped like a pipe.' },
  },
  {
    id: 'light',
    title: 'Light load',
    from: 'quill',
    says: 'The bridge at Sollen is rated for goats.',
    brief: 'Shell and core weigh the most by far. Charge weighs a quarter as much, and foam almost nothing. Find a design that still works when the scales say no.',
    goals: [weighsAtMost(7000), calm, score(20)],
    extra: score(33),
    hint: 'Leave the shell out altogether. Put mirror straight round the core, then a thin ring of foam, then charge out to the last line.',
    marks: [{ shape: 'circle', r: 11 }, { shape: 'circle', r: 16 }, { shape: 'circle', r: 44 }],
    start: ringDesign('Mission 9: Light load', 16, [['core', 12], ['shell', 6], ['charge', 32]]),
    after: { from: 'quill', text: 'It crossed. The goats have lodged a complaint.' },
  },
  {
    id: 'hollow',
    title: 'The missing middle',
    from: 'wren',
    says: 'I found this in a drawer. There is a hole in it. On purpose, I think.',
    brief: 'A core with nothing in the middle is calmer at rest, so it can hold more material. When the squeeze comes it falls in on itself. Keep the hole and see how far it goes.',
    goals: [
      { text: 'The middle left empty', read: (f) => inside(f.design, { x: -HOLE + 1, y: -HOLE + 1, w: 2 * HOLE - 2, h: 2 * HOLE - 2 }), most: 0, quiet: true },
      atLeast('core', 400),
      calm,
      score(80),
    ],
    extra: restAtMost(0.9),
    hint: 'Add a mirror round the core and a heavy shell round that, then plenty of charge. A wider hole with a thinner core around it stays calmer still.',
    marks: [{ shape: 'circle', r: 13 }, { shape: 'circle', r: 18 }, { shape: 'circle', r: 23 }, { shape: 'circle', r: 65 }],
    outline: { shape: 'circle', r: HOLE },
    start: ringDesign('Mission 10: The missing middle', 16, [['foam', 5], ['core', 8], ['shell', 6], ['charge', 34]]),
    after: { from: 'wren', text: 'That drawing has no name on it, only a date. A Thursday.' },
  },
];
// The drawer drawing starts with a real hole.
carve(CHAPTER2[4].start, (_x, _y, id) => id === 7);
