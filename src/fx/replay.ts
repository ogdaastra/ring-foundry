import type { Mark } from './timeline';

export interface ReplayHooks {
  play: (on: boolean) => void;
  jump: (step: number) => void;
  speed: (rate: number) => void;
  clip: () => void;
  picture: () => void;
}

const SPEEDS: [value: number, label: string][] = [[1, 'Normal'], [0.5, '1/2'], [0.25, '1/4'], [0.125, '1/8'], [0.03125, '1/32'], [-0.25, 'Back 1/4'], [-1, 'Back']];
const icon = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const ICONS = {
  play: icon('M7 4.5v15l12-7.5z'), pause: icon('M7 5h4v14H7zM13.5 5h4v14h-4z'),
  before: icon('M5 5h2.5v14H5zM20 5v14L9 12z'), after: icon('M16.500 5H19v14h-2.500zM4 5v14l11-7z'),
  back: icon('M15 5v14l-9-7z'), on: icon('M9 5v14l9-7z'),
};

/** The bar under a finished shot: play, drag, step, and jump between the big moments. */
export class ReplayBar {
  private range = Object.assign(document.createElement('input'), { type: 'range', min: '0', step: '1' });
  private name = document.createElement('output');
  private ticks = document.createElement('div');
  private toggle: HTMLButtonElement;
  private select = document.createElement('select');
  private extras: HTMLButtonElement[] = [];
  private marks: Mark[] = [];
  private playing = false;

  constructor(private place: HTMLElement, hooks: ReplayHooks) {
    const button = (label: string, html: string, onclick: () => void) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', title: label, innerHTML: html, onclick });
      b.setAttribute('aria-label', label);
      return b;
    };
    const at = () => +this.range.value;
    const move = (step: number) => { hooks.play(false); hooks.jump(Math.max(1, Math.min(+this.range.max, step))); };
    this.toggle = button('Play replay', ICONS.play, () => hooks.play(!this.playing));
    this.range.setAttribute('aria-label', 'Place in the shot');
    this.range.oninput = () => move(at());
    this.ticks.className = 'replay-ticks';
    this.name.className = 'replay-name';
    for (const [value, label] of SPEEDS) this.select.add(new Option(label, String(value)));
    this.select.value = '0.25';
    this.select.onchange = () => hooks.speed(+this.select.value);
    this.select.setAttribute('aria-label', 'Replay speed');
    const track = document.createElement('div');
    track.className = 'replay-track';
    track.append(this.ticks, this.range);
    const row = document.createElement('div');
    row.className = 'replay-row';
    this.extras = [
      Object.assign(document.createElement('button'), { type: 'button', textContent: 'Picture', title: 'Save this moment as a picture', onclick: hooks.picture }),
      Object.assign(document.createElement('button'), { type: 'button', textContent: 'Clip', title: 'Save the burst in slow motion as a video', onclick: hooks.clip }),
    ];
    row.append(
      button('Previous moment', ICONS.before, () => move([...this.marks].reverse().find((m) => m.step < at() - 2)?.step ?? 1)),
      button('One step back', ICONS.back, () => move(at() - 1)),
      this.toggle,
      button('One step on', ICONS.on, () => move(at() + 1)),
      button('Next moment', ICONS.after, () => move(this.marks.find((m) => m.step > at() + 2)?.step ?? +this.range.max)),
      this.select, this.name, ...this.extras,
    );
    this.bar.append(track, row);
  }
  private bar = Object.assign(document.createElement('div'), { className: 'replay-bar' });

  get speed() { return +this.select.value; }
  set speed(rate: number) { this.select.value = String(rate); }
  allowClip(on: boolean) { this.extras[1].hidden = !on; }

  show(steps: number, marks: Mark[]) {
    if (!this.bar.isConnected) this.place.append(this.bar);
    this.range.max = String(steps);
    this.marks = marks;
    this.ticks.replaceChildren(...marks.map((m) => {
      const i = document.createElement('i');
      i.style.left = `${(m.step / steps) * 100}%`;
      return i;
    }));
  }
  hide() { this.bar.remove(); }

  at(step: number, playing: boolean) {
    this.range.value = String(Math.round(step));
    const near = [...this.marks].reverse().find((m) => step >= m.step - 1);
    const name = near?.name ?? 'Charge lit';
    if (this.name.textContent !== name) this.name.textContent = name;
    this.range.setAttribute('aria-valuetext', `Step ${Math.round(step)} of ${this.range.max}, ${name}`);
    if (playing !== this.playing || !this.toggle.dataset.set) {
      this.playing = playing;
      this.toggle.dataset.set = '';
      this.toggle.innerHTML = playing ? ICONS.pause : ICONS.play;
      const label = playing ? 'Pause replay' : 'Play replay';
      this.toggle.title = label;
      this.toggle.setAttribute('aria-label', label);
    }
  }
}
