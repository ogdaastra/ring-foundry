import type { Drawing } from '../sim/board';

/**
 * Every state is kept whole and never changed, so undo cannot drift from what was
 * drawn. A state is about 65 KB, and unchanged cells or sparks are shared.
 */
export class History {
  private states: Drawing[];
  private at = 0;
  constructor(first: Drawing, private limit = 300) { this.states = [first]; }
  get now() { return this.states[this.at]; }
  get canUndo() { return this.at > 0; }
  get canRedo() { return this.at < this.states.length - 1; }
  push(next: Drawing) {
    this.states.length = this.at + 1;
    this.states.push(next);
    if (this.states.length > this.limit) this.states.shift();
    this.at = this.states.length - 1;
  }
  undo() { if (this.canUndo) this.at--; return this.now; }
  redo() { if (this.canRedo) this.at++; return this.now; }
}
