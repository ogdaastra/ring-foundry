import { BOARD, MAX_RADIUS, VIEW_CELLS, litBy, type Drawing } from '../sim/board';
import { MAT, MATERIALS, MATERIAL_NAMES } from '../sim/materials';
import { History } from './history';
import { CellPainter, VIEW_START } from './paint';
import { applyStroke, brushCentre, discCentre, discRadius, fromCentre, ringStart, type Point, type Settings } from './strokes';

const C = BOARD / 2;
export const MAX_BRUSH = 30;
const NAMES = new Map(MATERIAL_NAMES.map((n) => [MAT[n] as number, MATERIALS[n].label]));
const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface Hooks {
  /** The drawing has changed for good: a finished mark, undo, redo or a restored version. */
  changed: () => void;
  /** Settings changed from the board itself, such as by the wheel or by picking a material. */
  settings: () => void;
  /** Words for screen readers when the keyboard moves the cursor. */
  say: (text: string) => void;
}

interface Stroke { path: Point[]; erase: boolean; snap: boolean; shown: Drawing }

/** The drawing board: pointer and keyboard input, undo, and the picture on the canvas. */
export class Editor {
  readonly settings: Settings = { tool: 'ring', material: MAT.core, size: 6, mirror: 1, onlyEmpty: false, snap: true };
  private g: CanvasRenderingContext2D;
  private painter = new CellPainter();
  private history!: History;
  private stroke: Stroke | null = null;
  private pointer: Point | null = null;
  private byKeyboard = false;
  private frame = 0;
  private enabled = true;

  constructor(private canvas: HTMLCanvasElement, first: Drawing, private hooks: Hooks) {
    this.g = canvas.getContext('2d')!;
    this.open(first);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => { if (this.stroke) { this.move(e); this.finish(); } });
    canvas.addEventListener('pointercancel', () => this.cancel());
    canvas.addEventListener('pointerleave', () => { if (!this.stroke && !this.byKeyboard) { this.pointer = null; this.redraw(); } });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      if (this.settings.tool !== 'brush' || !e.deltaY || e.ctrlKey) return;
      e.preventDefault();
      this.resizeBrush(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => this.key(e));
    canvas.addEventListener('blur', () => { if (this.byKeyboard) { this.byKeyboard = false; this.pointer = null; this.cancel(); } });
    new ResizeObserver(() => this.redraw()).observe(canvas);
  }

  get drawing() { return this.history.now; }
  get canUndo() { return this.history.canUndo; }
  get canRedo() { return this.history.canRedo; }

  /** Starts on another design, with fresh undo steps. */
  open({ cells, sparks }: Drawing) { this.stroke = null; this.history = new History({ cells, sparks }); this.redraw(); }

  /** Makes a whole new drawing the next undo step. */
  apply(next: Drawing) {
    this.stroke = null;
    if (next !== this.drawing) { this.history.push(next); this.hooks.changed(); }
    this.redraw();
  }

  undo() { this.step(this.canUndo, () => this.history.undo()); }
  redo() { this.step(this.canRedo, () => this.history.redo()); }
  private step(can: boolean, go: () => void) {
    // Undo in the middle of a mark drops the mark and leaves finished work alone.
    if (this.stroke) return this.cancel();
    if (!can || !this.enabled) return;
    go();
    this.hooks.changed();
    this.redraw();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) { this.stroke = null; this.pointer = null; }
    this.redraw();
  }

  resizeBrush(by: number) {
    this.settings.size = Math.max(1, Math.min(MAX_BRUSH, this.settings.size + by));
    this.hooks.settings();
    this.redraw();
  }

  redraw() {
    if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw(); });
  }

  private at(e: PointerEvent): Point {
    const box = this.canvas.getBoundingClientRect();
    return [VIEW_START + ((e.clientX - box.left) / box.width) * VIEW_CELLS, VIEW_START + ((e.clientY - box.top) / box.height) * VIEW_CELLS];
  }

  private down(e: PointerEvent) {
    if (!this.enabled || (e.button !== 0 && e.button !== 2)) return;
    // A second finger or button during a mark drops it, so a stray touch leaves nothing behind.
    if (this.stroke) return this.cancel();
    this.byKeyboard = false;
    this.pointer = this.at(e);
    if (e.altKey) return this.pick();
    this.canvas.setPointerCapture(e.pointerId);
    this.begin(e.button === 2, !e.shiftKey);
  }

  private move(e: PointerEvent) {
    if (!this.enabled) return;
    // Browsers bundle fast movement. Unpacking it keeps quick brush strokes round.
    const all = e.getCoalescedEvents?.() ?? [];
    const points = (all.length ? all : [e]).map((p) => this.at(p));
    this.byKeyboard = false;
    this.pointer = points[points.length - 1];
    this.extend(points);
    this.redraw();
  }

  private begin(erase: boolean, snap: boolean) {
    this.stroke = { path: [this.pointer!], erase, snap, shown: this.drawing };
    this.extend([this.pointer!]);
    this.redraw();
  }

  private extend(points: Point[]) {
    const s = this.stroke;
    if (!s) return;
    const settings = { ...this.settings, snap: s.snap, material: s.erase ? 0 : this.settings.material };
    if (settings.tool === 'brush') {
      // Brush marks only ever grow, so each move adds to what is already shown.
      s.shown = applyStroke(s.shown, [s.path[s.path.length - 1], ...points], settings);
      s.path.push(...points);
    } else {
      s.path = [s.path[0], points[points.length - 1]];
      if (settings.tool === 'fill' || settings.tool === 'spark') s.path.shift();
      s.shown = applyStroke(this.drawing, s.path, settings);
    }
  }

  private finish() {
    const s = this.stroke;
    this.stroke = null;
    if (s) this.apply(s.shown);
  }

  private cancel() { this.stroke = null; this.redraw(); }

  /** Takes the material under the pointer. */
  pick() {
    if (!this.pointer) return;
    const [x, y] = this.pointer.map(Math.floor);
    this.settings.material = this.drawing.cells[y * BOARD + x] ?? 0;
    this.hooks.settings();
    this.redraw();
  }

  private key(e: KeyboardEvent) {
    if (!this.enabled || e.ctrlKey || e.metaKey || e.altKey) return;
    const way = ARROWS[e.key];
    if (way) {
      const far = e.shiftKey ? 10 : 1;
      const from = this.pointer ?? [C, C];
      const clamp = (v: number) => Math.max(C - MAX_RADIUS, Math.min(C + MAX_RADIUS, v));
      this.pointer = [clamp(from[0] + way[0] * far), clamp(from[1] + way[1] * far)];
      this.byKeyboard = true;
      this.extend([this.pointer]);
      this.hooks.say(this.describe());
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (e.repeat) return e.preventDefault();
      this.byKeyboard = true;
      this.pointer ??= [C, C];
      if (this.stroke) { this.finish(); this.hooks.say('Mark finished.'); }
      else { this.begin(false, true); this.hooks.say('Mark started. Move with the arrow keys, then press Space again.'); }
    } else if (e.key === 'Escape' && this.stroke) {
      this.cancel();
      this.hooks.say('Mark dropped.');
    } else return;
    e.preventDefault();
    this.redraw();
  }

  private describe(): string {
    const [x, y] = this.pointer!;
    const dx = Math.round(x - C);
    const dy = Math.round(y - C);
    const id = this.drawing.cells[Math.floor(y) * BOARD + Math.floor(x)];
    return `${Math.abs(dx)} ${dx < 0 ? 'left' : 'right'}, ${Math.abs(dy)} ${dy < 0 ? 'up' : 'down'}. ${NAMES.get(id) ?? 'Empty'}.`;
  }

  private draw() {
    const { canvas, g } = this;
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (!size) return;
    if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
    const k = size / VIEW_CELLS;
    const ink = size / canvas.clientWidth;
    const now = this.stroke?.shown ?? this.drawing;
    const X = (v: number) => (v - VIEW_START) * k;
    const circle = (x: number, y: number, r: number) => { g.beginPath(); g.arc(X(x), X(y), r * k, 0, Math.PI * 2); g.stroke(); };
    const line = (a: Point, b: Point) => { g.beginPath(); g.moveTo(X(a[0]), X(a[1])); g.lineTo(X(b[0]), X(b[1])); g.stroke(); };
    g.clearRect(0, 0, size, size);

    // Guides: rings every ten cells, a cross at the centre, and the limit.
    g.lineWidth = ink;
    g.strokeStyle = 'rgba(236, 228, 208, 0.07)';
    for (let r = 10; r < MAX_RADIUS; r += 10) circle(C, C, r);
    line([C - MAX_RADIUS, C], [C + MAX_RADIUS, C]);
    line([C, C - MAX_RADIUS], [C, C + MAX_RADIUS]);
    g.strokeStyle = 'rgba(236, 228, 208, 0.3)';
    circle(C, C, MAX_RADIUS);

    this.painter.update(now.cells, Math.max(3, Math.ceil(k)));
    g.imageSmoothingEnabled = true;
    g.drawImage(this.painter.canvas, 0, 0, size, size);

    if (this.settings.mirror > 1) {
      g.setLineDash([5 * ink, 5 * ink]);
      g.strokeStyle = 'rgba(255, 181, 71, 0.55)';
      const d = MAX_RADIUS * Math.SQRT1_2;
      line([C, C - MAX_RADIUS], [C, C + MAX_RADIUS]);
      if (this.settings.mirror > 2) line([C - MAX_RADIUS, C], [C + MAX_RADIUS, C]);
      if (this.settings.mirror > 4) { line([C - d, C - d], [C + d, C + d]); line([C - d, C + d], [C + d, C - d]); }
      g.setLineDash([]);
    }

    for (const spark of now.sparks) {
      const live = litBy(spark, now.cells).length > 0;
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const r = (i % 2 ? 0.42 : 1) * 7 * ink;
        g.lineTo(X(spark[0]) + Math.cos(a) * r, X(spark[1]) + Math.sin(a) * r);
      }
      g.closePath();
      g.fillStyle = live ? '#fff3c9' : '#6d6a60';
      g.strokeStyle = '#1b0f07';
      g.lineWidth = 2 * ink;
      g.stroke();
      g.fill();
    }
    if (this.enabled) this.drawCursor(k, ink, X);
  }

  /** Shows what a mark would do, and its size in cells while it is being made. */
  private drawCursor(k: number, ink: number, X: (v: number) => number) {
    const { g, pointer, stroke, settings } = this;
    if (!pointer) return;
    const snap = stroke?.snap ?? true;
    const from = stroke?.path[0] ?? pointer;
    let label = '';
    const outline = (path: () => void) => {
      for (const [colour, width] of [['rgba(12, 12, 12, 0.75)', 3], ['#ffd591', 1.25]] as const) {
        g.strokeStyle = colour;
        g.lineWidth = width * ink;
        g.beginPath();
        path();
        g.stroke();
      }
    };
    const circle = (x: number, y: number, r: number) => { if (r > 0) outline(() => g.arc(X(x), X(y), r * k, 0, Math.PI * 2)); };
    const cross = ([x, y]: Point) => outline(() => {
      const d = 6 * ink;
      g.moveTo(X(x) - d, X(y)); g.lineTo(X(x) + d, X(y)); g.moveTo(X(x), X(y) - d); g.lineTo(X(x), X(y) + d);
    });
    if (settings.tool === 'brush') {
      const [x, y] = brushCentre(pointer, settings.size);
      circle(x, y, settings.size / 2);
    } else if (settings.tool === 'ring') {
      const a = ringStart(this.drawing.cells, from, snap);
      if (stroke) {
        const b = Math.min(Math.round(fromCentre(pointer)), MAX_RADIUS);
        circle(C, C, a);
        circle(C, C, b);
        label = `${Math.min(a, b)} to ${Math.max(a, b)}, ${Math.abs(a - b)} thick`;
      } else if (a) circle(C, C, a);
      else cross([C, C]);
    } else if (settings.tool === 'disc') {
      const centre = discCentre(from, snap);
      cross(centre);
      if (stroke) {
        const r = discRadius(centre, pointer);
        circle(...centre, r);
        label = `${r * 2} wide`;
      }
    } else if (settings.tool === 'box' && stroke) {
      const side = (i: 0 | 1) => [Math.floor(Math.min(from[i], pointer[i])), Math.floor(Math.max(from[i], pointer[i])) + 1];
      const [x0, x1] = side(0);
      const [y0, y1] = side(1);
      outline(() => g.rect(X(x0), X(y0), (x1 - x0) * k, (y1 - y0) * k));
      label = `${x1 - x0} by ${y1 - y0}`;
    } else cross(pointer);
    if (this.byKeyboard && settings.tool !== 'box') cross(pointer);
    if (!label) return;
    g.font = `700 ${14 * ink}px 'Saira Semi Condensed', sans-serif`;
    const w = g.measureText(label).width + 14 * ink;
    const size = VIEW_CELLS * k;
    const x = Math.min(X(pointer[0]) + 14 * ink, size - w - 4 * ink);
    const y = Math.max(4 * ink, X(pointer[1]) - 34 * ink);
    g.fillStyle = 'rgba(20, 22, 24, 0.92)';
    g.fillRect(x, y, w, 24 * ink);
    g.fillStyle = '#ffb547';
    g.textBaseline = 'middle';
    g.fillText(label, x + 7 * ink, y + 12.5 * ink);
  }
}
