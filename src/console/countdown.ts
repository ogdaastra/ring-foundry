import type { Prefs } from './prefs';

/** What the range calls out at each count. Counts with no line stay quiet. */
const FULL: Record<number, string> = {
  10: 'The Pan is clear', 8: 'Recorders to speed', 6: 'Sparks charged', 4: 'Goggles on', 3: 'Keys turned', 2: 'Stand by', 1: 'Stand by',
};
const SHORT: Record<number, string> = { 3: 'The Pan is clear', 2: 'Recorders running', 1: 'Stand by' };

export interface Count { left: number; of: number; call: string }

/** Counts down before a shot. Resolves true when the shot may go, and false when it was held. */
export class Countdown {
  private timer = 0;
  private end: ((go: boolean) => void) | null = null;

  constructor(private tick: (count: Count) => void) {}

  get running() { return !!this.end; }

  start(length: Prefs['count']): Promise<boolean> {
    this.hold();
    if (length === 'off') return Promise.resolve(true);
    const [of, wait, calls] = length === 'full' ? [10, 1000, FULL] as const : [3, 650, SHORT] as const;
    return new Promise((yes) => {
      this.end = yes;
      let left: number = of;
      let call = '';
      const beat = () => {
        if (!left) return this.finish(true);
        call = calls[left] ?? call;
        this.tick({ left, of, call });
        left--;
        this.timer = window.setTimeout(beat, wait);
      };
      beat();
    });
  }

  /** Skips whatever is left of the count. */
  now() { this.finish(true); }
  hold() { this.finish(false); }

  private finish(go: boolean) {
    clearTimeout(this.timer);
    const { end } = this;
    this.end = null;
    end?.(go);
  }
}
