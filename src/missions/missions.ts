import { ringDesign, sparkCircle } from '../design';
import { BOARD, type Design } from '../sim/board';
import { CRATE, bestSqueeze, corePieces, count, notCore, outsideCrate, type Goal } from './facts';

/** Lines drawn over the board, in cells from its centre. */
export type Mark =
  | { shape: 'circle'; r: number }
  | { shape: 'box'; x: number; y: number; w: number; h: number }
  | { shape: 'dot'; x: number; y: number };

export interface Mission {
  id: string;
  title: string;
  brief: string;
  goals: Goal[];
  /** A harder target on one number. The best value of that number is kept too. */
  extra: Goal;
  hint: string;
  /** Shown with the hint, to point at the next thing to draw. */
  marks: Mark[];
  /** Always shown, because it is part of the rules. */
  outline?: Mark;
  start: Design;
}

/** Every shot mission asks for this, so an oversized core that goes off by itself never counts. */
const calm: Goal = { text: 'Chain at rest 0.99 or less', read: (f) => f.rest, most: 0.99, places: 2 };
const score = (least: number): Goal => ({ text: `Score ${least} or more`, read: (f) => f.shot?.score, least, places: 1 });
const coreAtMost = (most: number): Goal => ({ text: `At most ${most.toLocaleString('en')} cells of core`, read: (f) => count(f.design, 'core'), most });

/** A ring design with an upright slot cut out of its core. */
function slotted(name: string, halfWidth: number, core: number): Design {
  const design = ringDesign(name, 16, [['core', core], ['shell', 5], ['charge', 40]]);
  design.cells.forEach((id, i) => {
    const x = (i % BOARD) + 0.5 - BOARD / 2;
    if (id === 1 && Math.abs(x) < halfWidth) design.cells[i] = 0;
  });
  return design;
}

export const MISSIONS: Mission[] = [
  {
    id: 'chain',
    title: 'Chain',
    brief: 'The chain number says what a reaction will do. Below 1 it dies away, and above 1 it grows. A bigger core lets fewer chain particles escape. Draw this one big enough to reach 1. You do not need to fire it.',
    goals: [
      { text: 'Chain at rest 1.00 or more', read: (f) => f.rest, least: 1, places: 2 },
      { text: 'Nothing on the board but core', read: (f) => notCore(f.design), most: 0, quiet: true },
    ],
    extra: coreAtMost(1150),
    hint: 'Pick Core and the Ring tool. Press at the edge of the core and drag out to the dashed line.',
    marks: [{ shape: 'circle', r: 21 }],
    start: ringDesign('Mission 1: Chain', 0, [['core', 10]]),
  },
  {
    id: 'together',
    title: 'Together',
    brief: 'A core that is ready to go is not safe to leave lying around. Two halves kept apart stay calm until the charge drives them together. These halves start too far apart, so the chain never catches.',
    goals: [
      { text: 'Core in two halves, at least 8 cells apart', read: (f) => corePieces(f.design, 8), least: 2, quiet: true },
      { text: 'Chain at rest 0.90 or less', read: (f) => f.rest, most: 0.9, places: 2 },
      score(1),
    ],
    extra: { text: 'Chain at rest 0.80 or less', read: (f) => f.rest, most: 0.8, places: 2 },
    hint: 'Narrow the gap. Pick Core and the Box tool, set Mirror to Left and right, and fill one of the dashed boxes.',
    marks: [{ shape: 'box', x: -8, y: -15, w: 4, h: 30 }, { shape: 'box', x: 4, y: -15, w: 4, h: 30 }],
    start: slotted('Mission 2: Together', 8, 18),
  },
  {
    id: 'mirror',
    title: 'Mirror',
    brief: 'This design works, but it is greedy with core. A mirror ring bounces escaping chain particles back in, so a smaller core can do the same job. Match its score with less.',
    goals: [coreAtMost(320), calm, score(35)],
    extra: coreAtMost(260),
    hint: 'Pick Mirror and the Ring tool. Press at the edge of the core and drag in to the inner dashed line. Press at the same edge again and drag out to the outer one.',
    marks: [{ shape: 'circle', r: 10 }, { shape: 'circle', r: 15 }],
    start: ringDesign('Mission 3: Mirror', 16, [['core', 12], ['shell', 6], ['charge', 32]]),
  },
  {
    id: 'squeeze',
    title: 'Squeeze',
    brief: 'One spark lights this charge from the top, so the core gets shoved sideways more than squeezed. Make the push arrive from every side at once. More charge is not the answer here.',
    goals: [
      { text: 'Core squeeze 2.05 or more', read: (f) => f.shot && bestSqueeze(f.shot), least: 2.05, places: 2 },
      { text: 'At most 7,000 cells of charge', read: (f) => count(f.design, 'charge'), most: 7000 },
      { text: 'At least 440 cells of core', read: (f) => count(f.design, 'core'), least: 440 },
      calm,
    ],
    extra: { text: 'Core squeeze 2.35 or more', read: (f) => f.shot && bestSqueeze(f.shot), least: 2.35, places: 2 },
    hint: 'Pick the Spark tool and add sparks where the dots are, or use Space evenly.',
    marks: sparkCircle(8, () => 48.5).map(([x, y]) => ({ shape: 'dot', x: x - BOARD / 2, y: y - BOARD / 2 })),
    start: ringDesign('Mission 4: Squeeze', 1, [['core', 12], ['shell', 6], ['charge', 32]]),
  },
  {
    id: 'crate',
    title: 'Small box',
    brief: 'This one has to travel in a crate. Every ring you add takes room from another, so choose what earns its place. It fires as it is, but only just.',
    goals: [
      { text: 'Everything inside the crate', read: (f) => outsideCrate(f.design), most: 0, quiet: true },
      calm,
      score(30),
    ],
    extra: score(45),
    hint: 'The corners of the crate are empty, and charge fits there. After that, a slightly bigger core helps more than anything else, as long as it stays calm at rest.',
    marks: [{ shape: 'circle', r: 13 }],
    outline: { shape: 'box', x: -CRATE, y: -CRATE, w: 2 * CRATE, h: 2 * CRATE },
    start: ringDesign('Mission 5: Small box', 16, [['core', 12], ['shell', 6], ['charge', 18]]),
  },
];
