export interface GraphOptions { colour: string; min: number; max: number; line?: number }

/** One small trace. A faint second line shows the previous shot. */
export class Graph {
  private now: [number, number][] = [];
  private before: [number, number][] = [];
  constructor(private canvas: HTMLCanvasElement, private options: GraphOptions) {
    new ResizeObserver(() => this.draw()).observe(canvas);
  }
  start() { if (this.now.length > 1) this.before = this.now; this.now = []; this.draw(); }
  add(points: [number, number][]) { for (const p of points) this.now.push(p); this.draw(); }

  draw() {
    const { canvas, options } = this;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * ratio);
    const h = Math.round(canvas.clientHeight * ratio);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, w, h);
    const all = [...this.now, ...this.before];
    const end = Math.max(10, ...all.map((p) => p[0]));
    const top = Math.max(options.max, ...all.map((p) => p[1] * 1.08));
    const X = (t: number) => (t / end) * w;
    const Y = (v: number) => h - 2 * ratio - ((v - options.min) / (top - options.min)) * (h - 5 * ratio);
    if (options.line !== undefined) {
      g.strokeStyle = 'rgba(236, 228, 208, 0.35)';
      g.setLineDash([3 * ratio, 3 * ratio]);
      g.lineWidth = ratio;
      g.beginPath(); g.moveTo(0, Y(options.line)); g.lineTo(w, Y(options.line)); g.stroke();
      g.setLineDash([]);
    }
    const trace = (points: [number, number][], alpha: number) => {
      if (points.length < 2) return;
      g.globalAlpha = alpha;
      g.strokeStyle = options.colour;
      g.lineWidth = 1.6 * ratio;
      g.lineJoin = 'round';
      g.beginPath();
      points.forEach(([t, v], i) => (i ? g.lineTo(X(t), Y(v)) : g.moveTo(X(t), Y(v))));
      g.stroke();
      g.globalAlpha = 1;
    };
    trace(this.before, 0.28);
    trace(this.now, 1);
  }
}
