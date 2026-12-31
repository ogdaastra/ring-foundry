import type { DesignFile } from '../design';
import type { Quality } from '../sim/board';
import type { EventName, Trace } from './trace';

/** One finished shot, with everything the report and the comparison need. */
export interface LogShot {
  /** Counts up from 1 in this browser, and never repeats. */
  number: number;
  fired: number;
  name: string;
  detail: Quality;
  file: DesignFile;
  rest: number;
  score: number;
  time: number;
  coreShare: number;
  fuelShare: number;
  verdict: string;
  why: string;
  tip: string;
  /** How unevenly the burn arrived. Null when it never did. */
  gap: number | null;
  cover: number;
  events: { name: EventName; time: number }[];
  trace: Trace;
}

const KEPT = 60;

const done = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });

/** The shot log, in a database of its own. Without storage it lasts until the page closes. */
export class ShotLog {
  private memory: LogShot[] = [];
  private db: Promise<IDBDatabase | null>;

  constructor() {
    this.db = new Promise((yes) => {
      try {
        const request = indexedDB.open('ring-foundry-log', 1);
        request.onupgradeneeded = () => { request.result.createObjectStore('shots', { keyPath: 'number', autoIncrement: true }); };
        request.onsuccess = () => yes(request.result);
        request.onerror = () => yes(null);
        setTimeout(() => yes(null), 3000);
      } catch { yes(null); }
    });
  }

  private async store() { return (await this.db)?.transaction('shots', 'readwrite').objectStore('shots'); }

  async add(shot: Omit<LogShot, 'number'>): Promise<LogShot> {
    try {
      const store = await this.store();
      if (store) {
        const number = await done(store.add(shot)) as number;
        for (const key of (await done(store.getAllKeys())).slice(0, -KEPT)) store.delete(key);
        return { ...shot, number };
      }
    } catch (error) { console.warn(error); }
    const kept = { ...shot, number: (this.memory.at(-1)?.number ?? 0) + 1 };
    this.memory = [...this.memory, kept].slice(-KEPT);
    return kept;
  }

  /** Newest first. */
  async all(): Promise<LogShot[]> {
    try {
      const store = await this.store();
      if (store) return (await done<LogShot[]>(store.getAll())).reverse();
    } catch (error) { console.warn(error); }
    return [...this.memory].reverse();
  }
}
