import { BOARD, type Design } from '../sim/board';
import { MAT, hasCore } from '../sim/materials';
import type { ShotResult } from '../sim/sim';
import { CHAPTERS, MISSIONS, finished, starred, type Best } from './campaign';
import { bestSqueeze, cost, count } from './facts';

export interface Fired { design: Design; rest: number; shot: ShotResult }
/** Orders filled in all, and days in a row up to today. */
export interface Orders { filled: number; streak: number }

export interface Citation {
  id: string;
  title: string;
  text: string;
  /** Judged on what a shot measured, in missions, orders and the sandbox alike. */
  shot?: (fired: Fired) => boolean;
  /** Judged on what has been finished so far. */
  record?: (best: Best, orders: Orders) => boolean;
}

function coreOffset({ cells }: Design): number {
  let n = 0;
  let x = 0;
  let y = 0;
  cells.forEach((id, i) => { if (id === MAT.core) { n++; x += (i % BOARD) + 0.5; y += Math.floor(i / BOARD) + 0.5; } });
  return n ? Math.hypot(x / n - BOARD / 2, y / n - BOARD / 2) : 0;
}

export const CITATIONS: Citation[] = [
  { id: 'light', title: 'First light', text: 'Score 1 or more.', shot: ({ shot }) => shot.score >= 1 },
  { id: 'hundred', title: 'Three figures', text: 'Score 100 or more.', shot: ({ shot }) => shot.score >= 100 },
  { id: 'windows', title: 'Sollen needs new windows', text: 'Score 300 or more.', shot: ({ shot }) => shot.score >= 300 },
  { id: 'match', title: 'One match', text: 'Score 15 or more with a single spark.', shot: ({ design, shot }) => design.sparks.length === 1 && shot.score >= 15 },
  { id: 'vice', title: 'The vice', text: 'Squeeze the core to 3.00 or more.', shot: ({ shot }) => bestSqueeze(shot) >= 3 },
  { id: 'thrift', title: 'Friend of the comptroller', text: 'Score 30 or more for 11,000 crowns or less.', shot: ({ design, shot }) => shot.score >= 30 && cost(design) <= 11_000 },
  { id: 'plate', title: 'Clean plate', text: 'Get 30% of the core to react.', shot: ({ shot }) => shot.coreShare >= 0.3 },
  { id: 'furnace', title: 'Out of bed', text: 'Burn 80% of at least 75 cells of fuel.', shot: ({ design, shot }) => shot.fuelShare >= 0.8 && count(design, 'fuel') >= 75 },
  { id: 'offcentre', title: 'Off the middle', text: 'Score 25 or more with the core 20 cells from the centre of the board.', shot: ({ design, shot }) => shot.score >= 25 && coreOffset(design) >= 20 },
  { id: 'sleeper', title: 'Deep sleeper', text: 'Squeeze 400 cells of core to 2.40 or more, and score 0.0.', shot: ({ design, shot }) => count(design, 'core') >= 400 && bestSqueeze(shot) >= 2.4 && shot.score < 0.05 },
  { id: 'eager', title: 'Could not wait', text: 'Have a shot go off before the squeeze arrives.', shot: ({ rest, shot }) => rest >= 1 && shot.score >= 1 && bestSqueeze(shot) < 1.3 },
  { id: 'coreless', title: 'You forgot something', text: 'Fire a design with no core in it.', shot: ({ design }) => !hasCore(design.cells) && count(design, 'charge') > 0 },
  ...CHAPTERS.map((c, i): Citation => ({
    id: `chapter-${c.missions[0].id}`, title: `File ${i + 1} closed`, text: `Finish every mission in “${c.title}”.`,
    record: (best) => finished(c.missions, best) === c.missions.length,
  })),
  { id: 'extra', title: 'A little further', text: 'Meet the extra goal of five missions.', record: (best) => MISSIONS.filter((m) => starred(m, best)).length >= 5 },
  { id: 'every', title: 'Nothing left in the tray', text: 'Meet the extra goal of every mission.', record: (best) => MISSIONS.every((m) => starred(m, best)) },
  { id: 'order', title: 'Open for business', text: 'Fill an order.', record: (_, o) => o.filled >= 1 },
  { id: 'ten', title: 'Regular customers', text: 'Fill ten orders.', record: (_, o) => o.filled >= 10 },
  { id: 'streak', title: 'Good attendance', text: 'Fill the order of the day three days running.', record: (_, o) => o.streak >= 3 },
];
