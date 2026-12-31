import type { Arrival } from '../report';
import { make } from './dom';

/**
 * A round screen that shows when the burn will reach the inside of the charge, by direction.
 * It is worked out from the drawing alone: an even design draws a circle, and late parts bulge outward.
 */
export class ArrivalScope {
  readonly el: HTMLElement;
  private canvas = make('canvas');
  private out = make('output');
  private now: Arrival | null = null;

  constructor() {
    this.canvas.setAttribute('role', 'img');
    this.el = make('div', { className: 'scope', title: 'When the burn reaches the inside of the charge, seen from the core. A circle is an even push. A bulge arrives late, and a gap has no charge.' },
      this.canvas, make('div', { className: 'gauge-foot' }, make('span', { textContent: 'Uneven by' }), this.out));
    new ResizeObserver(() => this.draw()).observe(this.canvas);
  }

  show(arrival: Arrival) {
    this.now = arrival;
    const known = arrival.gap < Infinity;
    this.out.textContent = known ? arrival.gap.toFixed(1) : '–';
    this.canvas.setAttribute('aria-label', known
      ? `The burn arrives over ${arrival.gap.toFixed(1)} units of time, from ${Math.round(arrival.cover * 100)}% of directions.` : 'No burn reaches the inside of the charge.');
    this.draw();
  }

  private draw() {
    const { canvas, now } = this;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const g = canvas.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, w * ratio / 2, h * ratio / 2);
    const R = Math.min(w, h) / 2 - 4;
    g.strokeStyle = 'rgba(134, 219, 164, 0.22)';
    g.lineWidth = 1;
    for (const r of [0.45, 0.72, 1]) { g.beginPath(); g.arc(0, 0, R * r, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(-R, 0); g.lineTo(R, 0); g.moveTo(0, -R); g.lineTo(0, R); g.stroke();
    if (!now || now.gap === Infinity) return;
    // The scale only stretches for a gap over 12, so a small wobble stays small.
    const range = Math.max(12, now.gap);
    const n = now.times.length;
    g.strokeStyle = '#a6f3bd';
    g.shadowColor = '#58d987';
    g.shadowBlur = 5;
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.beginPath();
    let down = false;
    for (let i = 0; i <= n; i++) {
      const t = now.times[i % n];
      if (t === Infinity) { down = false; continue; }
      const a = (i / n) * Math.PI * 2;
      const r = R * (0.45 + 0.5 * ((t - now.first) / range));
      if (down) g.lineTo(Math.cos(a) * r, Math.sin(a) * r); else g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      down = true;
    }
    g.stroke();
    g.shadowBlur = 0;
  }
}
