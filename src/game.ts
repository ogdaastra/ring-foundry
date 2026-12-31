import type { DesignFile } from './design';
import type { Report } from './report';
import type { Design } from './sim/board';
import type { Count } from './console/countdown';
import type { Kit } from './ui/toolbox';
import type { Reading, ShotResult } from './sim/sim';

export interface GameEvents {
  /** Another design was put on the board. */
  opened: Design;
  /** The player finished a mark, or used undo or redo. */
  changed: Design;
  /** The chain reading for the design at rest has settled. */
  rest: { design: Design; chain: number };
  /** One beat of the countdown before a shot. */
  count: Count;
  /** The charge was set off. */
  fired: { design: Design; rest: number };
  /** New readings came back while a shot runs, oldest first. */
  readings: Reading[];
  /** The step on show, while a shot runs and while its replay is played or dragged. */
  playhead: { reading: Reading; step: number; steps: number; playing: boolean };
  /** The countdown was held, or a shot was stopped or cleared away. */
  cleared: void;
  /** A shot ran to its end. Stopped shots do not count. */
  shot: { design: Design; rest: number; result: ShotResult; report: Report };
}

/** What missions, the sandbox and share links may use. main.ts makes the only one. */
export interface Game {
  /** The design on the board now. */
  design: () => Design;
  /**
   * Puts a design on the board. The player's saved designs are not touched.
   * With `keep`, every change goes there and never to the saved designs. Without
   * it, the design joins the saved ones at the player's first change.
   */
  show: (design: Design, keep?: (file: DesignFile) => void | Promise<void>) => Promise<void>;
  /** Saves the design on the board with the player's own, and carries on there. */
  save: () => Promise<void>;
  /** Reopens the design the player had saved last, or the first starter. */
  leave: () => Promise<void>;
  /**
   * Shows only these materials and tools in the toolbox, or everything for null.
   * Reports and warnings that use a word in `avoid` are left out.
   */
  limit: (kit: Kit | null, avoid?: readonly string[]) => void;
  /** Listens for an event. Returns a function that stops listening. */
  on: <K extends keyof GameEvents>(event: K, listener: (detail: GameEvents[K]) => void) => () => void;
}

export function events() {
  const all = new Map<keyof GameEvents, Set<(detail: never) => void>>();
  return {
    on<K extends keyof GameEvents>(event: K, listener: (detail: GameEvents[K]) => void) {
      const set = all.get(event) ?? new Set();
      all.set(event, set.add(listener));
      return () => { set.delete(listener); };
    },
    /** One listener's mistake must not stop the shot or the other listeners. */
    tell<K extends keyof GameEvents>(event: K, detail: GameEvents[K]) {
      for (const listener of [...all.get(event) ?? []]) {
        try { (listener as (d: GameEvents[K]) => void)(detail); } catch (error) { console.error(error); }
      }
    },
  };
}
