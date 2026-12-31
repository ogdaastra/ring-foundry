import { ringDesign } from '../design';
import { bestChain, changedOnRight, cost } from './facts';
import { atLeast, calm, carve, score, sparksAtMost, squeezed, type Mission } from './kit';

const half = ringDesign('Mission 25: Half a drawing', 16, [['foam', 7], ['core', 7], ['mirror', 5], ['shell', 6], ['charge', 45]]);
carve(half, (x, _y, id) => id === 7 || x < 0);
half.sparks = half.sparks.filter(([x]) => x > 128);

/** The Quiet Year: two bureaus, one board. */
export const CHAPTER6: Mission[] = [
  {
    id: 'half',
    title: 'Half a drawing',
    from: 'kane',
    says: 'I have drawn my half. I am told you are good at yours.',
    brief: 'The right half came from Merrow and must stay exactly as Kane drew it. Read it, work out what it is, and draw the left half so that the two close into one.',
    goals: [
      { text: 'Kane’s half left alone', read: (f) => changedOnRight(f.design, half), most: 0, quiet: true },
      calm,
      score(80),
    ],
    extra: sparksAtMost(11),
    hint: 'Draw the same rings on the left. Tick Only fill empty space, and the Ring tool cannot disturb the right half. Leave the middle open, and match her sparks with your own.',
    marks: [{ shape: 'circle', r: 7 }, { shape: 'circle', r: 14 }, { shape: 'circle', r: 19 }, { shape: 'circle', r: 25 }],
    outline: { shape: 'box', x: 0, y: -100, w: 100, h: 200 },
    start: half,
    after: { from: 'kane', text: 'It fits. Of course it fits. We have been drawing it together since 1954.' },
  },
  {
    id: 'last',
    title: 'The last shot',
    from: 'lund',
    says: 'They are closing the Pan on Friday. Let us not leave it on a small one.',
    brief: 'No crate, no scales, no pipe. Sack has gone home early and left his stamp on the desk. Use everything you have learned, and make it a good one.',
    goals: [calm, score(300)],
    extra: score(400),
    hint: 'A hollow core, a mirror, then a ring of fuel under a heavy shell. Each does well alone. They do much better together, with all the charge the board will hold.',
    marks: [{ shape: 'circle', r: 5 }, { shape: 'circle', r: 14 }, { shape: 'circle', r: 19 }],
    start: ringDesign('Mission 26: The last shot', 24, [['core', 10], ['mirror', 5], ['shell', 6], ['charge', 50]]),
    after: { from: 'lund', text: 'I felt that one in my teeth. Right. Somebody help me fold up the flags.' },
  },
  {
    id: 'open',
    title: 'The open drawing',
    from: 'quill',
    says: 'One more. It must be real, it must be fired, and it must do nothing at all.',
    brief: 'Both sides will check this one. It needs a real core and a hard squeeze, so nobody can call it a toy. And the chain must never reach 1, not even at the worst moment.',
    goals: [
      atLeast('core', 450),
      squeezed(2.35),
      { text: 'Best chain 0.99 or less', read: (f) => f.shot && bestChain(f.shot), most: 0.99, places: 2 },
      { text: 'Score 0.0', read: (f) => f.shot?.score, most: 0, places: 1 },
    ],
    extra: { text: 'Costs 22,000 crowns or less', read: (f) => cost(f.design), most: 22_000 },
    hint: 'Sponge beside the core soaks up the chain however hard the squeeze. Put some in the middle and some round the outside, and let the charge do its worst.',
    marks: [{ shape: 'circle', r: 3 }, { shape: 'circle', r: 13 }, { shape: 'circle', r: 16 }],
    start: ringDesign('Mission 27: The open drawing', 16, [['core', 12], ['shell', 6], ['charge', 45]]),
    after: { from: 'roke', text: 'Nought point nine six. A lovely number.' },
  },
];
