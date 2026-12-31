import { make } from './dom';
import type { LogShot } from './log';

/** What hangs beside the board when there is room: a clock, and signs filled in from the shot log. */
export class Wall {
  private left = make('div', { className: 'wall wall-left', hidden: true });
  private right = make('div', { className: 'wall wall-right', hidden: true });
  private hands = [make('i', { className: 'hour' }), make('i', { className: 'minute' }), make('i', { className: 'second' })];
  private since = make('output');
  private fired = make('output');
  private best = make('output');
  private bestName = make('span');
  private shots: LogShot[] = [];

  constructor() {
    const clock = make('div', { className: 'clock' }, ...Array.from({ length: 12 }, (_, i) => {
      const mark = make('b');
      mark.style.transform = `rotate(${i * 30}deg)`;
      return mark;
    }), ...this.hands);
    clock.setAttribute('aria-hidden', 'true');
    this.left.append(clock, make('p', { className: 'sign' }, this.since, make('span', { textContent: 'good shots since the last dud' })));
    this.right.append(make('p', { className: 'counter' }, make('span', { textContent: 'Shots fired' }), this.fired),
      make('p', { className: 'sign' }, make('span', { textContent: 'Best on the log' }), this.best, this.bestName));
    const stage = document.querySelector<HTMLElement>('.stage')!;
    const screen = stage.querySelector<HTMLElement>('.screen')!;
    screen.before(this.left);
    screen.after(this.right);
    new ResizeObserver(() => {
      const side = (stage.clientWidth - screen.offsetWidth) / 2;
      for (const wall of [this.left, this.right]) {
        wall.hidden = side < 122;
        wall.style.width = `${Math.min(side - 24, 190)}px`;
      }
    }).observe(stage);
    this.tick();
    setInterval(() => this.tick(), 1000);
    this.show([]);
  }

  private tick() {
    if (this.left.hidden || document.hidden) return;
    const now = new Date();
    const minutes = now.getMinutes() + now.getSeconds() / 60;
    [now.getHours() * 30 + minutes / 2, minutes * 6, now.getSeconds() * 6].forEach((deg, i) => { this.hands[i].style.transform = `rotate(${deg}deg)`; });
  }

  add(shot: LogShot) { this.show([shot, ...this.shots]); }

  /** Newest first. */
  show(shots: LogShot[]) {
    this.shots = shots;
    const dud = shots.findIndex((s) => s.score < 1);
    const good = dud < 0 ? shots.length : dud;
    this.since.textContent = shots.length ? String(good) : '–';
    this.since.nextElementSibling!.textContent = shots.length ? `good ${good === 1 ? 'shot' : 'shots'} since the last dud` : 'No shots fired yet';
    this.fired.replaceChildren(...String(shots[0]?.number ?? 0).padStart(4, '0').split('').map((d) => make('b', { textContent: d })));
    const best = shots.reduce<LogShot | null>((a, b) => (b.score >= 1 && b.score > (a?.score ?? 0) ? b : a), null);
    this.best.textContent = best ? best.score.toFixed(1) : '–';
    this.bestName.textContent = best ? best.name : 'Nothing yet';
  }
}
