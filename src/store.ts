import type { DesignFile } from './design';

export interface Saved {
  id: string;
  /** Goes up by one with every save, so two open tabs can tell when they clash. */
  rev: number;
  updated: number;
  file: DesignFile;
}

/** A design as it was when it was fired, kept so the player can go back to it. */
export interface Shot { key?: number; design: string; fired: number; score: number; file: DesignFile }

export const SHOTS_KEPT = 20;

const done = <T>(r: IDBRequest<T>) => new Promise<T>((yes, no) => { r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
const finished = (t: IDBTransaction) => new Promise<void>((yes, no) => {
  t.oncomplete = () => yes();
  t.onerror = t.onabort = () => no(t.error ?? new Error('The save was stopped.'));
});

/** Saved designs and shots, in this browser's own database. Nothing leaves the computer. */
export class Store {
  private constructor(private db: IDBDatabase) {}

  static async open(): Promise<Store> {
    const request = indexedDB.open('ring-foundry', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('designs', { keyPath: 'id' });
      db.createObjectStore('shots', { keyPath: 'key', autoIncrement: true }).createIndex('design', 'design');
      db.createObjectStore('settings');
    };
    const db = await Promise.race([
      done(request),
      new Promise<never>((_, no) => { setTimeout(() => no(new Error('Storage did not answer.')), 3000); }),
    ]);
    return new Store(db);
  }

  private async in<T>(stores: string[], work: (get: (name: string) => IDBObjectStore) => Promise<T>): Promise<T> {
    const t = this.db.transaction(stores, 'readwrite');
    const end = finished(t);
    end.catch(() => {});
    const result = await work((name) => t.objectStore(name));
    await end;
    return result;
  }

  /** Newest first. */
  async list(): Promise<Saved[]> {
    const all = await this.in(['designs'], (s) => done<Saved[]>(s('designs').getAll()));
    return all.sort((a, b) => b.updated - a.updated);
  }

  /** The design that was open last, if it still exists. */
  current(): Promise<Saved | undefined> {
    return this.in(['designs', 'settings'], async (s) => {
      const id = await done<string | undefined>(s('settings').get('current'));
      return id === undefined ? undefined : done<Saved | undefined>(s('designs').get(id));
    });
  }

  setCurrent(id: string) {
    return this.in(['settings'], (s) => done(s('settings').put(id, 'current')));
  }

  /**
   * Saves over the copy this tab last saw. If another tab saved in between, or
   * deleted it, this one becomes a separate design, so neither is lost.
   */
  save(id: string, rev: number, file: DesignFile): Promise<Saved> {
    return this.in(['designs', 'settings'], async (s) => {
      const there = await done<Saved | undefined>(s('designs').get(id));
      const clash = (there?.rev ?? 0) !== rev;
      const saved: Saved = clash
        ? { id: crypto.randomUUID(), rev: 1, updated: Date.now(), file: { ...file, name: `${file.name} (other tab)` } }
        : { id, rev: rev + 1, updated: Date.now(), file };
      await done(s('designs').put(saved));
      await done(s('settings').put(saved.id, 'current'));
      return saved;
    });
  }

  remove(id: string) {
    return this.in(['designs', 'shots'], async (s) => {
      await done(s('designs').delete(id));
      for (const key of await done(s('shots').index('design').getAllKeys(id))) await done(s('shots').delete(key));
    });
  }

  /** Newest first. */
  async shots(design: string): Promise<Shot[]> {
    return (await this.in(['shots'], (s) => done<Shot[]>(s('shots').index('design').getAll(design)))).reverse();
  }

  addShot(shot: Shot) {
    return this.in(['shots'], async (s) => {
      await done(s('shots').add(shot));
      const keys = await done(s('shots').index('design').getAllKeys(shot.design));
      for (const key of keys.slice(0, -SHOTS_KEPT)) await done(s('shots').delete(key));
    });
  }
}
