import { make } from './dom';

/** A lamp behind a labelled window. It can be on, off, or showing that it was on earlier. */
export class Lamp {
  readonly el = make('li', { className: 'lamp' });
  private state = make('span', { className: 'hidden' });
  private now = '';

  constructor(label: string, colour: 'green' | 'amber' | 'red', private words = { on: 'on', was: 'was on', off: 'off' }) {
    this.el.dataset.colour = colour;
    this.el.append(make('span', { textContent: label }), this.state);
    this.set('off');
  }

  set(state: 'on' | 'was' | 'off') {
    if (state === this.now) return;
    this.now = state;
    this.el.dataset.state = state;
    this.state.textContent = `, ${this.words[state]}`;
  }

  /** Turns on, or remembers that it was on. */
  show(on: boolean) { this.set(on ? 'on' : this.now === 'off' ? 'off' : 'was'); }
}
