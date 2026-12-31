import { emptyDesign, fromFile, toFile, type DesignFile } from './design';
import { PRESETS } from './presets';
import type { Design, Drawing } from './sim/board';
import type { Saved, Store } from './store';

export type SaveState = 'untouched' | 'saving' | 'saved' | 'failed';

/** Starters and new boards use the deep rules. Older saves, links and missions keep the rules they were made with. */
export const starter = (design: Design): Design => ({ ...design, deep: true });

/** The open design's name, seed and place in the store. The drawing itself lives in the editor. */
export class Session {
  name = '';
  seed = 1;
  /** Whether the open design asks for the deep rules. */
  deep = false;
  /** Unset until the first change, so looking at a starter does not fill the list. */
  id: string | undefined;
  state: SaveState = 'untouched';
  private rev = 0;
  /** Set while a design is kept somewhere else, such as by a mission. */
  private keep: ((file: DesignFile) => void | Promise<void>) | undefined;
  /** Saves run one at a time, in order. Opening another design waits for them. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly store: Store | null, private changed: () => void) {}

  /** Reopens the last design, or the first starter. */
  async restore(): Promise<Design> {
    try {
      const saved = await this.store?.current();
      if (saved) return await this.openSaved(saved);
    } catch (error) { console.error(error); }
    return this.openNew(starter(PRESETS[0].design));
  }

  /**
   * Shows a design without saving it. It joins the saved designs at the first change,
   * and until then the last saved design stays the one that reopens.
   */
  async openNew(design: Design = emptyDesign(), keep?: Session['keep']): Promise<Design> {
    await this.idle();
    this.settle(design, undefined, 0, 'untouched');
    this.keep = keep;
    return design;
  }

  async openSaved(saved: Saved): Promise<Design> {
    const design = fromFile(saved.file);
    await this.idle();
    this.settle(design, saved.id, saved.rev, 'saved');
    return design;
  }

  private settle(design: Design, id: string | undefined, rev: number, state: SaveState) {
    this.keep = undefined;
    this.name = design.name;
    this.seed = design.seed;
    this.deep = !!design.deep;
    this.id = id;
    this.rev = rev;
    this.state = state;
    if (id) this.queue = this.queue.then(() => this.store?.setCurrent(id)).catch(console.error);
    this.changed();
  }

  /** Saves straight away. Marks are rare enough that waiting would only risk losing one. */
  save(drawing: Drawing) {
    const { keep } = this;
    if (keep) {
      const file = toFile({ name: this.name, seed: this.seed, deep: this.deep, ...drawing });
      this.state = 'saving';
      this.changed();
      this.queue = this.queue.then(() => keep(file)).then(() => { this.state = 'saved'; }, (error) => { console.error(error); this.state = 'failed'; }).then(() => this.changed());
      return;
    }
    if (this.id === undefined && PRESETS.some((p) => p.design.name === this.name)) this.name += ' copy';
    this.id ??= crypto.randomUUID();
    this.state = 'saving';
    this.changed();
    const design = { seed: this.seed, deep: this.deep, ...drawing };
    this.queue = this.queue.then(async () => {
      if (!this.store) throw new Error('No storage');
      const saved = await this.store.save(this.id!, this.rev, toFile({ name: this.name, ...design }));
      if (saved.id !== this.id) this.name = saved.file.name;
      this.id = saved.id;
      this.rev = saved.rev;
      this.state = 'saved';
    }).catch((error) => {
      if (this.store) console.error(error);
      this.state = 'failed';
    }).then(() => this.changed());
  }

  addShot(fired: number, score: number, drawing: Drawing) {
    if (this.id === undefined || !this.store) return;
    const file = toFile({ name: this.name, seed: this.seed, deep: this.deep, ...drawing });
    this.queue = this.queue.then(() => this.store!.addShot({ design: this.id!, fired, score, file })).catch(console.error);
  }

  /** Moves a design that is only being looked at, or kept elsewhere, into the player's saved designs. */
  async saveOwn(drawing: Drawing) {
    await this.idle();
    this.keep = undefined;
    this.save(drawing);
    await this.idle();
  }

  /** Waits for every save so far, including any that are asked for while waiting. */
  async idle() {
    for (let q; q !== this.queue;) { q = this.queue; await q; }
  }
}
