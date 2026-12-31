import { make } from './dom';

export interface GaugeOptions {
  label: string;
  title: string;
  min: number;
  max: number;
  places: number;
  /** A coloured stretch of the scale. */
  zone?: { from: number; to: number; colour: string };
  id?: string;
}

const SWEEP = 104; // Degrees from one end of the scale to the other.
const still = matchMedia('(prefers-reduced-motion: reduce)');

const moving = new Set<Gauge>();
let frame = 0;
let last = 0;
/** One loop moves every needle, and stops once they have all settled. */
function loop(now: number) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  for (const g of moving) if (g.swing(dt)) moving.delete(g);
  frame = moving.size ? requestAnimationFrame(loop) : 0;
}

/** A needle meter. The needle has weight, so it lags and settles a little like a real one. The number below is exact. */
export class Gauge {
  readonly el: HTMLElement;
  readonly out = make('output');
  private needle = make('i', { className: 'needle' });
  private face = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private at = 0;
  private speed = 0;
  private want = 0;
  private top: number;

  constructor(private o: GaugeOptions) {
    this.top = o.max;
    if (o.id) this.out.id = o.id;
    this.face.setAttribute('viewBox', '0 0 100 58');
    this.face.setAttribute('aria-hidden', 'true');
    this.el = make('div', { className: 'gauge', title: o.title },
      make('div', { className: 'gauge-face' }, this.face, this.needle),
      make('div', { className: 'gauge-foot' }, make('span', { textContent: o.label }), this.out));
    this.scale();
    this.set(o.min, true);
  }

  private angle(v: number) { return ((v - this.o.min) / (this.top - this.o.min) - 0.5) * SWEEP; }

  private scale() {
    const { o, top } = this;
    const on = (deg: number, r: number) => {
      const a = ((deg - 90) * Math.PI) / 180;
      return `${(50 + Math.cos(a) * r).toFixed(2)} ${(62 + Math.sin(a) * r).toFixed(2)}`;
    };
    const arc = (a: number, b: number, r: number) => `M${on(a, r)}A${r} ${r} 0 0 1 ${on(b, r)}`;
    let marks = '';
    let numbers = '';
    for (let i = 0; i <= 20; i++) {
      const deg = (i / 20 - 0.5) * SWEEP;
      marks += `M${on(deg, 46)}L${on(deg, i % 5 ? 49.5 : 53)}`;
      if (i % 10) continue;
      const [x, y] = on(deg, 37).split(' ');
      numbers += `<text x="${x}" y="${+y + 3}">${+(o.min + (i / 20) * (top - o.min)).toFixed(2)}</text>`;
    }
    const z = o.zone;
    this.face.innerHTML = `${z ? `<path d="${arc(this.angle(z.from), this.angle(Math.min(Math.max(z.to, z.from), top)), 49.5)}" stroke="${z.colour}" stroke-width="7"/>` : ''}
      <path class="ticks" d="${arc(-SWEEP / 2, SWEEP / 2, 46)}${marks}"/>${numbers}`;
  }

  /** Stretches the scale when a reading runs off the end of it. */
  private fit(v: number) {
    let top = this.top;
    while (v > top) top *= 2;
    if (top !== this.top) { this.top = top; this.scale(); }
  }

  reset() { if (this.top !== this.o.max) { this.top = this.o.max; this.scale(); } }

  set(v: number, jump = false) {
    if (!Number.isFinite(v)) return;
    this.fit(v);
    this.out.textContent = v.toFixed(this.o.places);
    this.want = Math.max(-SWEEP / 2 - 2, this.angle(v));
    if (jump || still.matches) {
      this.at = this.want;
      this.speed = 0;
      this.show();
    } else {
      moving.add(this);
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
    }
  }

  /** Moves the needle on a little. True once it has settled. */
  swing(dt: number): boolean {
    this.speed += ((this.want - this.at) * 210 - this.speed * 19) * dt;
    this.at += this.speed * dt;
    const done = Math.abs(this.want - this.at) < 0.05 && Math.abs(this.speed) < 0.4;
    if (done) { this.at = this.want; this.speed = 0; }
    this.show();
    return done;
  }

  private show() { this.needle.style.transform = `rotate(${this.at.toFixed(2)}deg)`; }
}
