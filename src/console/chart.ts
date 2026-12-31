import { make } from './dom';
import { CHANNELS, highest, indexAt, type Channel, type Trace } from './trace';

export interface Series { trace: Trace; colour: string; name: string }

/** This shot, and the one it is held against. Checked for colour-blind readers on this paper. */
export const INK = '#2b62b0';
export const OTHER_INK = '#c25a12';
const PAPER = '#f1ead6';
const TEXT = '#2c2620';
const FAINT = '#6a5f50';
const FONT = "'National Park', sans-serif";
/** How much time the strip shows while it runs. */
const WINDOW = 26;
const LEFT = 62;

interface Options { channels: Channel[]; label: string; hover?: (time: number | null) => void }

/** Chart paper with one lane for each channel, all on the same time scale. */
export class Chart {
  readonly canvas = make('canvas');
  private series: Series[] = [];
  private marks: { time: number; key: string }[] = [];
  /** Set while the paper is running. */
  private live: number | null = null;
  private pointer: number | null = null;
  private span = { from: 0, to: 10 };
  private tops: number[] = [];

  constructor(host: HTMLElement, private o: Options) {
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', o.label);
    host.append(this.canvas);
    new ResizeObserver(() => this.draw()).observe(this.canvas);
    this.canvas.addEventListener('pointermove', (e) => this.point(this.timeAt(e.offsetX)));
    this.canvas.addEventListener('pointerleave', () => this.point(null));
  }

  /** Changes which channels have a lane. */
  lanes(channels: Channel[]) { this.o.channels = channels; }

  show(series: Series[], marks: { time: number; key: string }[] = []) {
    this.series = series;
    this.marks = marks;
    this.live = null;
    this.draw();
  }

  /** Runs the paper past the pens, with the newest reading at the pens. */
  run(series: Series[], now: number) {
    this.series = series;
    this.marks = [];
    this.live = now;
    this.draw();
  }

  /** Puts the cursor at a time, or takes it away. */
  cursor(time: number | null) {
    if (time === this.pointer) return;
    this.pointer = time;
    this.draw();
  }

  private point(time: number | null) {
    if (this.live !== null) return;
    this.cursor(time);
    this.o.hover?.(time);
  }

  private get right() { return this.live === null ? 10 : 26; }
  private timeAt(x: number) {
    const { from, to } = this.span;
    return Math.min(to, Math.max(from, from + ((x - LEFT) / (this.canvas.clientWidth - LEFT - this.right)) * (to - from)));
  }

  draw() {
    const { canvas, series, o } = this;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const g = canvas.getContext('2d')!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);

    const longest = Math.max(10, ...series.map((s) => s.trace.time[s.trace.time.length - 1] ?? 0));
    this.span = this.live === null ? { from: 0, to: longest } : { from: this.live - WINDOW, to: this.live };
    const { from, to } = this.span;
    const X = (t: number) => LEFT + ((t - from) / (to - from)) * (w - LEFT - this.right);
    const foot = 17;
    const lane = (h - foot) / o.channels.length;

    // Time lines, and the holes the paper is driven by.
    const step = to - from > 60 ? 20 : to - from > 30 ? 10 : 5;
    g.lineWidth = 1;
    g.font = `500 11px ${FONT}`;
    g.textBaseline = 'alphabetic';
    for (let t = Math.ceil(from / step) * step; t <= to; t += step) {
      const x = Math.round(X(t)) + 0.5;
      g.strokeStyle = 'rgba(38, 104, 78, 0.2)';
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h - foot); g.stroke();
      if (t < 0 || x > w - 12) continue;
      g.fillStyle = FAINT;
      g.textAlign = 'center';
      g.fillText(String(t), x, h - 4);
    }
    g.textAlign = 'left';
    g.fillStyle = FAINT;
    g.fillText('Time', 6, h - 4);

    o.channels.forEach((c, i) => {
      const info = CHANNELS[c];
      const top0 = i * lane;
      const most = Math.max(...series.map((s) => highest(s.trace[c] ?? [])), 0);
      let top = info.max;
      while (most > top) top *= 2;
      // A quiet channel gets a finer scale, so small readings still show.
      if (this.live === null && most > 0) while (info.line === undefined && most < top / 4 && top > info.max / 4) top /= 2;
      this.tops[i] = top;
      const Y = (v: number) => top0 + lane - 3 - ((v - info.min) / (top - info.min)) * (lane - 9);
      g.strokeStyle = 'rgba(38, 104, 78, 0.45)';
      g.beginPath(); g.moveTo(0, Math.round(top0 + lane) + 0.5); g.lineTo(w, Math.round(top0 + lane) + 0.5); g.stroke();
      if (info.line !== undefined) {
        g.strokeStyle = 'rgba(38, 104, 78, 0.55)';
        const y = Math.round(Y(info.line)) + 0.5;
        g.beginPath(); g.moveTo(LEFT, y); g.lineTo(w, y); g.stroke();
      }
      g.save();
      g.beginPath(); g.rect(LEFT, top0, w - LEFT, lane); g.clip();
      for (const s of [...series].reverse()) {
        const { time } = s.trace;
        const values = s.trace[c];
        if (time.length < 2 || !values) continue;
        const start = Math.max(0, indexAt(s.trace, from) - 1);
        g.strokeStyle = s.colour;
        g.lineWidth = 1.7;
        g.lineJoin = 'round';
        g.beginPath();
        for (let n = start; n < time.length && (n === start || time[n - 1] <= to); n++) (n === start ? g.moveTo(X(time[n]), Y(values[n])) : g.lineTo(X(time[n]), Y(values[n])));
        g.stroke();
      }
      g.restore();

      // Names stand on the paper, over the start of the lane.
      g.fillStyle = TEXT;
      g.font = `700 12px ${FONT}`;
      g.fillText(info.label, 6, top0 + Math.min(16, lane / 2));
      g.font = `500 11px ${FONT}`;
      const read = this.pointer ?? this.live;
      if (read !== null && lane >= 30) {
        series.forEach((s, n) => {
          if (!s.trace[c]?.length || (this.live !== null && n)) return;
          const v = s.trace[c][indexAt(s.trace, read)];
          const y = top0 + 30 + n * 13;
          if (y > top0 + lane) return;
          if (series.length > 1) { g.fillStyle = s.colour; g.fillRect(6, y - 7, 3, 8); }
          g.fillStyle = TEXT;
          g.fillText(v.toFixed(info.places), series.length > 1 ? 13 : 6, y);
        });
      } else if (lane >= 30) {
        g.fillStyle = FAINT;
        g.fillText(`to ${top}`, 6, top0 + 30);
      }
      if (this.live !== null) this.pen(g, w, Y(series[0]?.trace[c].at(-1) ?? 0), top0, lane);
    });

    let edge = -Infinity;
    for (const { time, key } of this.marks) {
      const x = Math.round(X(time)) + 0.5;
      g.strokeStyle = 'rgba(44, 38, 32, 0.45)';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, 13); g.lineTo(x, h - foot); g.stroke();
      g.fillStyle = TEXT;
      g.textAlign = 'center';
      g.font = `700 11px ${FONT}`;
      edge = Math.min(Math.max(x, edge + 9), w - 6);
      g.fillText(key, edge, 11);
      g.textAlign = 'left';
    }
    if (this.pointer !== null && this.live === null) {
      const x = X(this.pointer);
      g.strokeStyle = TEXT;
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h - foot); g.stroke();
      g.textAlign = 'center';
      const at = Math.min(x, w - 18);
      g.fillStyle = TEXT;
      g.fillRect(at - 17, h - foot + 1, 34, foot - 2);
      g.fillStyle = PAPER;
      g.fillText(this.pointer.toFixed(1), at, h - 4);
      g.textAlign = 'left';
    }
  }

  /** The pen arm, resting on the newest reading. */
  private pen(g: CanvasRenderingContext2D, w: number, y: number, top: number, lane: number) {
    const x = w - this.right;
    const clamped = Math.max(top + 2, Math.min(top + lane - 2, y));
    g.strokeStyle = '#1c211f';
    g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(w + 2, top + lane / 2); g.lineTo(x, clamped); g.stroke();
    g.fillStyle = INK;
    g.beginPath(); g.arc(x, clamped, 3, 0, 7); g.fill();
  }
}
