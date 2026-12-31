import { ringDesign } from '../design';
import { corePieces, highest, litAt } from './facts';
import { atLeast, atMost, disc, glows, painted, restAtMost, score, without, type Mission, type Shape } from './kit';

const corners: Shape[] = [[-26, -26], [26, -26], [-26, 26], [26, 26]].map(([x, y]): Shape => ['lantern', disc(x, y, 4)]);

/** Things that change: wax, clay, lodestone, and a lantern put to work. */
export const CHAPTER5: Mission[] = [
  {
    id: 'door',
    title: 'The wax door',
    from: 'lund',
    says: 'Can it wait until I am back up the stairs? It is a lot of stairs.',
    brief: 'Cold wax turns the hum back. Heat and hum melt it, and then it lets the hum through. Use it as a door that opens late, so the lantern lights, but not too soon.',
    goals: [
      atLeast('lantern', 200), glows(50),
      { text: 'Half lit at time 55 or later', read: (f) => f.shot && litAt(f.shot), least: 55, places: 1 },
    ],
    extra: { text: 'Half lit at time 60 or later', read: (f) => f.shot && litAt(f.shot), least: 60, places: 1 },
    hint: 'Draw a ring of wax straight round the lantern, where the foam is. A thicker door takes longer to melt.',
    marks: [{ shape: 'circle', r: 8 }, { shape: 'circle', r: 13 }],
    start: ringDesign('Mission 20: The wax door', 16, [['lantern', 8], ['foam', 10], ['bell', 4], ['charge', 24]]),
    after: { from: 'lund', text: 'Top step, kettle on, and then it lit. You have a gift.' },
    issues: { materials: ['wax'] },
  },
  {
    id: 'clay',
    title: 'The potter',
    from: 'sack',
    says: 'Six hundred cells of clay, and most of it came back wet. We are not paying for mud.',
    brief: 'Clay sets hard when the hum reaches it, and it never softens again. But set clay is a wall. The first part to set keeps the hum away from the rest, so think about which side it sets from.',
    goals: [
      atLeast('clay', 600), atMost('bell', 500),
      { text: '90% of the clay set, or more', read: (f) => f.shot && highest(f.shot, 'set') * 100, least: 90 },
    ],
    extra: atMost('bell', 320),
    hint: 'A solid lump sets on the outside and stays wet in the middle. Make it a ring with nothing inside, touching the bells, so that no part is far from the hum.',
    marks: [{ shape: 'circle', r: 12 }, { shape: 'circle', r: 19 }, { shape: 'circle', r: 22 }],
    start: ringDesign('Mission 21: The potter', 16, [['clay', 14], ['foam', 4], ['bell', 3], ['charge', 19]]),
    after: { from: 'sack', text: 'Set, all of it. I have a new ashtray. It weighs more than my desk.' },
    issues: { materials: ['clay'] },
  },
  {
    id: 'home',
    title: 'Homecoming',
    from: 'roke',
    says: 'It is not pulled by the other pieces, you see. It is pulled by the middle of all of them.',
    brief: 'Every piece of lodestone is drawn to the balance point of all the lodestone on the board, and they all arrive together. Ring this bell and light the lamps without a single cell of charge.',
    goals: [without('charge'), atLeast('lantern', 200), glows(50)],
    extra: atMost('lode', 650),
    hint: 'With two pieces the balance point is off to one side, so they miss the bell. Put a matching piece opposite each one, and the balance point is the bell itself.',
    marks: [{ shape: 'circle', r: 8, x: 60, y: 0 }, { shape: 'circle', r: 8, x: 0, y: 36 }],
    start: painted('Mission 22: Homecoming', [], ['lode', disc(-60, 0, 8)], ['lode', disc(0, -36, 8)], ['bell', disc(0, 0, 7)], ...corners),
    after: { from: 'roke', text: 'No spark, no smoke. They just wanted to be in the same place. I had to go and sit down.' },
    issues: { materials: ['lode'] },
  },
  {
    id: 'pull',
    title: 'Two halves, no spark',
    from: 'kane',
    says: 'We tried this with one magnet and a great deal of string.',
    brief: 'Lodestone carries whatever it is touching along with it. This core sits in two calm halves, and there is no charge to push them. Let the stone bring them together hard enough to start the chain.',
    goals: [
      without('charge'),
      { text: 'Core in two halves, at least 8 cells apart', read: (f) => corePieces(f.design, 8), least: 2, quiet: true },
      restAtMost(0.75), score(30),
    ],
    extra: score(90),
    hint: 'The stone on the left has nothing to meet. Wrap the right half in the same thickness of it, and leave the gap in the middle clear.',
    marks: [{ shape: 'circle', r: 18 }, { shape: 'circle', r: 28 }, { shape: 'box', x: -5, y: -30, w: 10, h: 60 }],
    start: painted('Mission 23: Two halves, no spark', [], ['lode', (x, y) => x < 0 && Math.hypot(x, y) < 28], ['core', disc(0, 0, 18)], ['void', (x) => Math.abs(x) < 5]),
    after: { from: 'kane', text: 'So that is how. Do not worry, I shall act surprised.' },
  },
  {
    id: 'beacon',
    title: 'By lamplight',
    from: 'roke',
    says: 'A dark lantern is thirsty. A lit one has had enough. Think about that beside a core.',
    brief: 'Dark lantern soaks up chain particles like sponge, and lit lantern lets them pass. So a core too big to be safe can sleep behind a dark lantern, and wake only when the bells light it.',
    goals: [atLeast('core', 600), atLeast('lantern', 250), restAtMost(0.9), score(40)],
    extra: score(100),
    hint: 'It has a lantern but no bells, so it stays thirsty the whole time. Put two cells of bell between the shell and the charge, where the push will hit them first.',
    marks: [{ shape: 'circle', r: 23 }, { shape: 'circle', r: 25 }],
    start: ringDesign('Mission 24: By lamplight', 16, [['core', 14], ['lantern', 3], ['shell', 6], ['charge', 40]]),
    after: { from: 'roke', text: 'Asleep until it is told otherwise. I should like a copy of this one. For my own records.' },
  },
];
