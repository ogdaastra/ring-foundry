import { fromFile, type DesignFile } from '../design';
import type { Design } from '../sim/board';

/** Mission progress lives in this browser's local storage, apart from the player's own designs. */
const KEY = 'ring-foundry-missions';
const boardKey = (id: string) => `${KEY}-board-${id}`;

interface Saved {
  version: 1;
  /** The mission that was open last, or null for the sandbox. */
  open: string | null;
  /** The best number for each finished mission. */
  best: Record<string, number>;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export class Progress {
  private kept: Saved = { version: 1, open: null, best: {} };

  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> | null) {}

  /** Read afresh each time, because another tab may have finished a mission. */
  private read(): Saved {
    try {
      const data: unknown = JSON.parse(this.storage?.getItem(KEY) ?? 'null');
      if (isRecord(data) && data.version === 1 && isRecord(data.best)) {
        const best = Object.entries(data.best).filter((e): e is [string, number] => Number.isFinite(e[1]));
        this.kept = { version: 1, open: typeof data.open === 'string' ? data.open : null, best: Object.fromEntries(best) };
      }
    } catch { /* Unreadable or blocked: carry on with what this tab knows. */ }
    return this.kept;
  }

  private write(next: Saved) {
    this.kept = next;
    try { this.storage?.setItem(KEY, JSON.stringify(next)); } catch (error) { console.warn(error); }
  }

  get open() { return this.read().open; }
  set open(id: string | null) { this.write({ ...this.read(), open: id }); }

  best(id: string): number | undefined { return this.read().best[id]; }

  /** Records a finished mission, keeping the better of the old and new numbers. */
  finish(id: string, value: number, lowerIsBetter: boolean) {
    const now = this.read();
    const old = now.best[id];
    if (old !== undefined && (lowerIsBetter ? old <= value : old >= value)) return;
    this.write({ ...now, best: { ...now.best, [id]: value } });
  }

  /** The player's board for a mission, if they changed it and it still reads. */
  board(id: string): Design | undefined {
    try {
      const text = this.storage?.getItem(boardKey(id));
      return text ? fromFile(JSON.parse(text)) : undefined;
    } catch (error) {
      console.warn(error);
      return undefined;
    }
  }

  /** Throws when it cannot be saved, so the page can say so. */
  keep(id: string, file: DesignFile) {
    if (!this.storage) throw new Error('No storage');
    this.storage.setItem(boardKey(id), JSON.stringify(file));
  }
}

/** Some browsers throw just for looking at localStorage. */
export function browserStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}
