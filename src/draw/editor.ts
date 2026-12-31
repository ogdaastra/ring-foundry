import { BOARD, REACH, VIEW_CELLS, litBy, type Drawing } from '../sim/board';
import { MAT, MATERIALS, MATERIAL_NAMES } from '../sim/materials';
import { History } from './history';
import { CellPainter, VIEW_START } from './paint';
import { cornersOf, flipped, holds, liftAt, liftInside, middleOf, putDown, resized, same, toBoard, toPiece, type Piece } from './piece';
import { edges, stampOutline } from './shapes';
import { applyStroke, areaOutline, brushCentre, discCentre, discRadius, fromCentre, HOLDING, reflect, ringStart, SIZED, turned, usesWidth, WIDEST, wrapLayer, type Point, type Settings } from './strokes';

const C = BOARD / 2;
export const MAX_BRUSH = 30;
const NAMES = new Map(MATERIAL_NAMES.map((n) => [MAT[n] as number, MATERIALS[n].label]));
const ARROWS: Record<string, Point> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** A place in words, counted from the centre of the board. */
function place([x, y]: Point): string {
  const dx = Math.round(x - C);
  const dy = Math.round(y - C);
  return `${Math.abs(dx)} ${dx < 0 ? 'left' : 'right'}, ${Math.abs(dy)} ${dy < 0 ? 'up' : 'down'}`;
}

interface Hooks {
  /** The drawing has changed for good: a finished mark, undo, redo or a restored version. */
  changed: () => void;
  /** Settings changed from the board itself, such as by the wheel or by picking a material. */
  settings: () => void;
  /** Words for screen readers when the keyboard moves the cursor. */
  say: (text: string) => void;
}

/** The outer edges of a piece as it was lifted. Kept, because the board asks on every frame. */
const pieceEdges = new WeakMap<Uint8Array, Point[][]>();
function edgesOf({ cells }: Piece): Point[][] {
  let known = pieceEdges.get(cells);
  if (!known) pieceEdges.set(cells, known = edges(cells.map((id) => (id ? 1 : 0))));
  return known;
}

/** A line and its mirror copies. */
const reflectAll = (line: Point[], mirror: Settings['mirror']): Point[][] => {
  const copies = line.map((p) => reflect(p, mirror));
  return copies[0].map((_, i) => copies.map((c) => c[i]));
};

interface Stroke {
  path: Point[];
  erase: boolean;
  snap: boolean;
  shown: Drawing;
  /** Set once the pointer has gone far enough to be a drag. */
  moved: boolean;
  /** False between the clicks of a shape that is drawn corner by corner. */
  held: boolean;
  /** For such a shape, the length of the path before each click, so one can be taken back. */
  corners: number[] | null;
}

/** A drag that moves, turns or resizes the piece that is picked up, or draws a loop round a new one. */
interface Grab { how: 'move' | 'turn' | 'size' | 'loop'; from: Point; start: Piece | null; path: Point[] }

const between = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How close a click must be to the first corner to close a shape, in cells. */
const CLOSE = 3;
/** Movement below this is a click, in cells. */
const STILL = 1.5;

/** The drawing board: pointer and keyboard input, undo, and the picture on the canvas. */
export class Editor {
  readonly settings: Settings = { tool: 'shape', material: MAT.core, size: 6, mirror: 1, onlyEmpty: false, snap: true, hollow: false, smooth: true, stamp: 'star', gap: 12, whole: true, area: 'loop' };
  /** The sizes last drawn, which a click repeats and which show under the pointer before it. */
  private last: { disc: number; box: Point; stamp: Point } = { disc: 10, box: [24, 16], stamp: [0, -14] };
  private ghost = new CellPainter();
  private g: CanvasRenderingContext2D;
  private painter = new CellPainter();
  private history!: History;
  private stroke: Stroke | null = null;
  /** What the Move tool holds. */
  piece: Piece | null = null;
  private grab: Grab | null = null;
  private pointer: Point | null = null;
  private byKeyboard = false;
  private frame = 0;
  private enabled = true;

  constructor(private canvas: HTMLCanvasElement, first: Drawing, private hooks: Hooks) {
    this.g = canvas.getContext('2d')!;
    this.open(first);
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => { if (this.stroke?.held || this.grab) { this.move(e); this.up(); } });
    canvas.addEventListener('pointercancel', () => this.cancel());
    canvas.addEventListener('pointerleave', () => { if (!this.stroke && !this.byKeyboard) { this.pointer = null; this.redraw(); } });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      const sized = SIZED.includes(this.settings.tool);
      if ((!sized && !usesWidth(this.settings)) || !e.deltaY || e.ctrlKey) return;
      e.preventDefault();
      const by = e.deltaY < 0 ? 1 : -1;
      if (sized) this.resizeNext(by);
      else this.resizeBrush(by);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => this.key(e));
    canvas.addEventListener('blur', () => { if (this.byKeyboard) { this.byKeyboard = false; this.pointer = null; this.cancel(); } });
    new ResizeObserver(() => this.redraw()).observe(canvas);
  }

  get drawing() { return this.history.now; }
  get canUndo() { return this.history.canUndo; }
  get canRedo() { return this.history.canRedo; }

  /** Starts on another design, with fresh undo steps. */
  open({ cells, sparks }: Drawing) { this.drop(); this.history = new History({ cells, sparks }); this.redraw(); }

  /** Makes a whole new drawing the next undo step. */
  apply(next: Drawing) {
    this.drop();
    this.commit(next);
  }

  private commit(next: Drawing) {
    if (next !== this.drawing) { this.history.push(next); this.hooks.changed(); }
    this.redraw();
  }

  /** Lets go of a half-made mark and of the piece. The drawing stays as it is. */
  private drop() {
    this.stroke = null;
    this.grab = null;
    if (this.piece) this.hold(null);
  }

  private hold(piece: Piece | null) {
    this.piece = piece;
    this.hooks.settings();
  }

  /** Closes a shape that is still waiting for corners. */
  complete() { if (this.stroke?.corners) this.finish(); }

  /** Call after the tool changes, so nothing is left over from the last one. */
  toolChanged() {
    if (this.stroke?.corners && this.settings.tool !== 'shape') this.stroke = null;
    if (!HOLDING.includes(this.settings.tool)) { this.piece = null; this.grab = null; }
    this.redraw();
  }

  /** Changes the piece that is picked up, as one step to undo. */
  private change(piece: Piece) {
    const next = putDown(piece);
    this.hold(piece);
    this.commit(same(next, this.drawing) ? this.drawing : next);
  }

  flip(way: 'across' | 'down') { if (this.piece) this.change(flipped(this.piece, way)); }
  turn(degrees: number) { if (this.piece) this.change({ ...this.piece, turn: this.piece.turn + (degrees * Math.PI) / 180 }); }
  resize(by: number) { if (this.piece) this.change(resized(this.piece, by)); }
  /** Leaves the piece where it is and picks up a second one like it. */
  copy() {
    if (!this.piece) return;
    const { move, ...rest } = this.piece;
    const step = middleOf(this.piece)[0] < C ? 10 : -10;
    this.change({ ...rest, base: putDown(this.piece), move: [move[0] + step, move[1] + 10] });
  }
  remove() {
    if (!this.piece) return;
    const { base } = this.piece;
    this.hold(null);
    this.commit(base);
    this.hooks.say('Piece removed.');
  }

  undo() { this.step(this.canUndo, () => this.history.undo()); }
  redo() { this.step(this.canRedo, () => this.history.redo()); }
  private step(can: boolean, go: () => void) {
    // Undo in the middle of a mark drops the mark and leaves finished work alone.
    if (this.stroke?.corners && this.stroke.corners.length > 1) {
      this.stroke.path.length = this.stroke.corners.pop()!;
      this.preview();
      return this.redraw();
    }
    if (this.stroke || this.grab) return this.cancel();
    if (!can || !this.enabled) return;
    if (this.piece) this.hold(null);
    go();
    this.hooks.changed();
    this.redraw();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) { this.drop(); this.pointer = null; }
    this.redraw();
  }

  resizeBrush(by: number) {
    this.settings.size = Math.max(1, Math.min(MAX_BRUSH, this.settings.size + by));
    this.hooks.settings();
    this.redraw();
  }

  /** Makes the next disc, box or stamp larger or smaller. */
  resizeNext(by: number) {
    const { tool } = this.settings;
    const { last } = this;
    const keep = (v: number) => Math.max(2, Math.min(2 * REACH, v));
    if (tool === 'disc') last.disc = Math.max(1, Math.min(REACH, last.disc + by));
    else if (tool === 'box') last.box = [keep(last.box[0] + 2 * by), keep(last.box[1] + 2 * by)];
    else {
      const far = Math.hypot(...last.stamp);
      const grown = Math.max(3, Math.min(REACH, far + by)) / far;
      last.stamp = [last.stamp[0] * grown, last.stamp[1] * grown];
    }
    if (this.stroke) this.preview();
    this.redraw();
  }

  /** The drag that would draw a shape of the last size, with its middle at a point. */
  private repeat(at: Point): Point[] {
    const { last } = this;
    if (this.settings.tool === 'box') {
      const [x, y] = [Math.round(at[0] - last.box[0] / 2) + 0.5, Math.round(at[1] - last.box[1] / 2) + 0.5];
      return [[x, y], [x + last.box[0] - 1, y + last.box[1] - 1]];
    }
    const [x, y] = discCentre(at, true);
    return this.settings.tool === 'disc' ? [[x, y], [x + last.disc, y]] : [[x, y], [x + last.stamp[0], y + last.stamp[1]]];
  }

  private remember([from, to]: Point[]) {
    const { tool } = this.settings;
    if (tool === 'box') this.last.box = [0, 1].map((i) => Math.abs(Math.floor(from[i]) - Math.floor(to[i])) + 1) as Point;
    const centre = discCentre(from, this.stroke!.snap);
    if (tool === 'disc') this.last.disc = Math.max(1, discRadius(centre, to));
    if (tool === 'stamp') {
      const top = turned(centre, to, this.stroke!.snap);
      this.last.stamp = [top[0] - centre[0], top[1] - centre[1]];
    }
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
    if (this.grab || (this.stroke && (this.stroke.held || e.button === 2))) return this.cancel();
    this.byKeyboard = false;
    this.pointer = this.at(e);
    if (e.altKey) return this.pick();
    this.canvas.setPointerCapture(e.pointerId);
    if (this.stroke) return this.corner();
    if (HOLDING.includes(this.settings.tool)) return this.take(!e.shiftKey);
    this.begin(e.button === 2, !e.shiftKey);
  }

  private move(e: PointerEvent) {
    if (!this.enabled) return;
    // Browsers bundle fast movement. Unpacking it keeps quick brush strokes round.
    const all = e.getCoalescedEvents?.() ?? [];
    const points = (all.length ? all : [e]).map((p) => this.at(p));
    this.byKeyboard = false;
    this.pointer = points[points.length - 1];
    this.snapping = !e.shiftKey;
    if (this.grab) this.drag(points);
    else this.extend(points);
    this.redraw();
  }

  /** Whether Shift is up, for the tools that ask while a drag is under way. */
  private snapping = true;

  private up() {
    if (this.grab) return this.letGo();
    const s = this.stroke!;
    if (this.settings.tool !== 'shape') return this.finish();
    const pressed = s.corners?.at(-1) ?? 0;
    const start = s.path[pressed];
    if (s.path.slice(pressed).some((p) => between(p, start) >= STILL)) {
      if (!s.corners) return this.finish();
    } else s.path.length = pressed + 1;
    // A click instead of a drag: the shape goes on corner by corner.
    s.corners ??= [0];
    s.held = false;
    this.preview();
    this.redraw();
  }

  /** Adds a corner to a shape, or closes it when the click is back at the start or on the last corner again. */
  private corner() {
    const s = this.stroke!;
    const at = this.pointer!;
    const closes = between(at, s.path[0]) <= CLOSE || between(at, s.path[s.path.length - 1]) < STILL;
    if (closes && s.path.length > 2) return this.finish();
    s.corners!.push(s.path.length);
    s.path.push(at);
    s.held = !this.byKeyboard;
    this.preview();
    this.redraw();
  }

  /** Takes hold of a handle, of the piece, or of whatever lies under the pointer. Otherwise a loop begins. */
  private take(snap: boolean) {
    const at = this.pointer!;
    this.snapping = snap;
    const handle = this.piece && this.handles(this.piece).find((h) => between(h.at, at) <= this.reach());
    let how: Grab['how'] = handle?.how ?? 'move';
    if (!handle && !(this.piece && holds(this.piece, at))) {
      // Select always begins a new outline, even on top of something. Move takes what is there first.
      this.hold(this.settings.tool === 'select' ? null : liftAt(this.drawing, at, this.settings.whole));
      if (!this.piece) how = 'loop';
    }
    this.grab = { how, from: at, start: this.piece, path: [at] };
    this.redraw();
  }

  private drag(points: Point[]) {
    const g = this.grab!;
    const to = points[points.length - 1];
    if (!g.start) { g.path.push(...points); return; }
    const middle = middleOf(g.start);
    if (g.how === 'move') {
      const move: Point = [Math.round(g.start.move[0] + to[0] - g.from[0]), Math.round(g.start.move[1] + to[1] - g.from[1])];
      this.piece = { ...g.start, move };
      const [x, y] = middleOf(this.piece);
      // Pieces settle onto the centre of the board, like discs do.
      if (this.snapping && fromCentre([x, y]) <= 3) this.piece.move = [C - g.start.middle[0], C - g.start.middle[1]];
    } else if (g.how === 'turn') {
      const angle = (p: Point) => Math.atan2(p[1] - middle[1], p[0] - middle[0]);
      const turn = g.start.turn + angle(to) - angle(g.from);
      const step = Math.PI / 12;
      this.piece = { ...g.start, turn: this.snapping ? Math.round(turn / step) * step : turn };
    } else if (this.snapping) {
      this.piece = resized(g.start, between(to, middle) / Math.max(1, between(g.from, middle)));
    } else {
      const [x, y] = toPiece(g.start, to);
      const [a, b] = toPiece(g.start, g.from);
      this.piece = resized(g.start, Math.max(0.01, x / (a || 1)), Math.max(0.01, y / (b || 1)));
    }
  }

  private letGo() {
    const g = this.grab!;
    this.grab = null;
    if (g.start) return this.piece === g.start ? this.redraw() : this.change(this.piece!);
    const area = this.settings.tool === 'select' ? this.settings.area : 'loop';
    const far = g.path.some((p) => between(p, g.from) >= STILL);
    this.hold(far ? liftInside(this.drawing, areaOutline(area, g.path)) : null);
    this.redraw();
  }

  /** How far a handle can be grabbed from, in cells. */
  private reach() { return (14 * VIEW_CELLS) / this.canvas.clientWidth; }

  private handles(p: Piece): { how: 'turn' | 'size'; at: Point }[] {
    const inView = (v: number) => Math.max(VIEW_START + 4, Math.min(VIEW_START + VIEW_CELLS - 4, v));
    const seen = ([x, y]: Point): Point => [inView(x), inView(y)];
    const top = p.half[1] + 9 / Math.abs(p.size[1]);
    return [{ how: 'size', at: seen(toBoard(p, p.half)) }, { how: 'turn', at: seen(toBoard(p, [0, -top])) }];
  }

  private begin(erase: boolean, snap: boolean) {
    this.stroke = { path: [this.pointer!], erase, snap, shown: this.drawing, moved: false, held: true, corners: null };
    this.extend([this.pointer!]);
    this.redraw();
  }

  private marking(s: Stroke): Settings {
    // Corners that were clicked one by one are meant to be corners.
    return { ...this.settings, snap: s.snap, smooth: this.settings.smooth && !s.corners, material: s.erase ? 0 : this.settings.material };
  }

  private extend(points: Point[]) {
    const s = this.stroke;
    if (!s) return;
    const { tool } = this.settings;
    if (tool === 'brush') {
      // Brush marks only ever grow, so each move adds to what is already shown.
      s.shown = applyStroke(s.shown, [s.path[s.path.length - 1], ...points], this.marking(s));
      s.path.push(...points);
      return;
    }
    if (tool === 'shape' || tool === 'spark') {
      if (s.held) for (const p of points) if (between(p, s.path[s.path.length - 1]) >= 0.5) s.path.push(p);
    } else s.path = tool === 'fill' ? [points[points.length - 1]] : [s.path[0], points[points.length - 1]];
    s.moved ||= between(s.path[0], s.path[s.path.length - 1]) >= STILL;
    this.preview();
  }

  /** Works out what the board looks like with the mark that is under way. */
  private preview() {
    const s = this.stroke!;
    const path = s.corners && !s.held && this.pointer ? [...s.path, this.pointer]
      : SIZED.includes(this.settings.tool) && !s.moved ? this.repeat(s.path[0]) : s.path;
    s.shown = applyStroke(this.drawing, path, this.marking(s));
  }

  private finish() {
    const s = this.stroke;
    if (!s) return;
    // The line to the pointer was only a preview.
    if (s.corners) s.shown = applyStroke(this.drawing, s.path, this.marking(s));
    if (s.moved) this.remember(s.path);
    this.stroke = null;
    this.commit(s.shown);
  }

  private cancel() {
    this.stroke = null;
    if (this.grab) this.piece = this.grab.start;
    this.grab = null;
    this.redraw();
  }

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
      if (this.piece) {
        const { move } = this.piece;
        this.change({ ...this.piece, move: [move[0] + way[0] * far, move[1] + way[1] * far] });
        const [x, y] = middleOf(this.piece);
        this.hooks.say(`Piece at ${place([x, y])}.`);
        return e.preventDefault();
      }
      const from = this.pointer ?? [C, C];
      const clamp = (v: number) => Math.max(C - REACH + 0.5, Math.min(C + REACH - 0.5, v));
      this.pointer = [clamp(from[0] + way[0] * far), clamp(from[1] + way[1] * far)];
      this.byKeyboard = true;
      if (this.grab) this.drag([this.pointer]);
      else this.extend([this.pointer]);
      this.hooks.say(this.describe());
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (e.repeat) return e.preventDefault();
      this.byKeyboard = true;
      this.pointer ??= [C, C];
      if (this.settings.tool === 'select') {
        if (this.grab) this.letGo();
        else if (this.piece) this.hold(null);
        else this.take(true);
        this.hooks.say(this.grab ? 'Selection started. Move with the arrow keys, then press Space again.'
          : this.piece ? 'Selected. Move it with the arrow keys, then press Space to let go.' : 'Nothing is selected.');
      } else if (this.settings.tool === 'move') {
        this.hold(this.piece ? null : liftAt(this.drawing, this.pointer, this.settings.whole));
        this.hooks.say(this.piece ? 'Picked up. Move it with the arrow keys, then press Space to let go.' : 'Nothing is picked up.');
      } else if (this.settings.tool === 'shape' && (e.key === ' ' || !this.stroke)) {
        if (this.stroke) this.corner();
        else { this.begin(false, true); this.stroke!.corners = [0]; this.stroke!.held = false; }
        this.hooks.say(this.stroke ? 'Corner placed. Move and press Space for the next one, or Enter to close the shape.' : 'Shape closed.');
      } else if (this.stroke) { this.finish(); this.hooks.say('Mark finished.'); }
      else { this.begin(false, true); this.hooks.say('Mark started. Move with the arrow keys, then press Space again.'); }
    } else if (e.key === 'Escape' && (this.stroke || this.grab)) {
      this.cancel();
      this.hooks.say('Mark dropped.');
    } else if (this.piece && e.key === 'Escape') {
      this.cancel();
      this.hold(null);
      this.hooks.say('Let go.');
    } else return;
    e.preventDefault();
    this.redraw();
  }

  private describe(): string {
    const [x, y] = this.pointer!;
    const id = this.drawing.cells[Math.floor(y) * BOARD + Math.floor(x)];
    return `${place([x, y])}. ${NAMES.get(id) ?? 'Empty'}.`;
  }

  private draw() {
    const { canvas, g } = this;
    const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
    if (!size) return;
    if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
    const k = size / VIEW_CELLS;
    const ink = size / canvas.clientWidth;
    const now = this.stroke?.shown ?? (this.grab?.start && this.piece ? putDown(this.piece) : this.drawing);
    const X = (v: number) => (v - VIEW_START) * k;
    const circle = (x: number, y: number, r: number) => { g.beginPath(); g.arc(X(x), X(y), r * k, 0, Math.PI * 2); g.stroke(); };
    const line = (a: Point, b: Point) => { g.beginPath(); g.moveTo(X(a[0]), X(a[1])); g.lineTo(X(b[0]), X(b[1])); g.stroke(); };
    g.clearRect(0, 0, size, size);

    // Guides: squares of ten cells, with every fifth line and the middle ones brighter. The Ring tool gets rings instead.
    g.lineWidth = ink;
    g.strokeStyle = 'rgba(236, 228, 208, 0.07)';
    const rings = this.settings.tool === 'ring';
    if (rings) for (let r = 10; r < WIDEST; r += 10) circle(C, C, r);
    for (let d = 10 - REACH; d < REACH; d += 10) {
      if (rings && d) continue;
      g.strokeStyle = `rgba(236, 228, 208, ${d === 0 ? 0.16 : d % 50 ? 0.05 : 0.1})`;
      line([C - REACH, C + d], [C + REACH, C + d]);
      line([C + d, C - REACH], [C + d, C + REACH]);
    }

    this.painter.update(now.cells, Math.max(3, Math.ceil(k)));
    g.imageSmoothingEnabled = true;
    g.drawImage(this.painter.canvas, 0, 0, size, size);

    if (this.settings.mirror > 1 && !HOLDING.includes(this.settings.tool) && this.settings.tool !== 'ring') {
      g.setLineDash([5 * ink, 5 * ink]);
      g.strokeStyle = 'rgba(255, 181, 71, 0.55)';
      const d = REACH;
      line([C, C - REACH], [C, C + REACH]);
      if (this.settings.mirror > 2) line([C - REACH, C], [C + REACH, C]);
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

  /** The cells a click would change, faintly, so a shape can be placed before it is drawn. */
  private drawGhost(path: Point[]) {
    const { cells } = this.drawing;
    const next = applyStroke(this.drawing, path, { ...this.settings, snap: false }).cells;
    this.ghost.update(next.map((id, i) => (id === cells[i] ? 0 : id)), 3);
    this.g.globalAlpha = 0.6;
    this.g.drawImage(this.ghost.canvas, 0, 0, this.canvas.width, this.canvas.height);
    this.g.globalAlpha = 1;
  }

  /** Shows what a mark would do, and its size in cells while it is being made. */
  private drawCursor(k: number, ink: number, X: (v: number) => number) {
    const { g, pointer, stroke, settings, piece } = this;
    const outline = (path: () => void) => {
      for (const [colour, width] of [['rgba(12, 12, 12, 0.75)', 3], ['#ffd591', 1.25]] as const) {
        g.strokeStyle = colour;
        g.lineWidth = width * ink;
        g.beginPath();
        path();
        g.stroke();
      }
    };
    const follow = (points: Point[], close = false) => outline(() => {
      points.forEach(([x, y]) => g.lineTo(X(x), X(y)));
      if (close) g.closePath();
    });
    if (piece) {
      // The edge of the cut itself, and a frame to hang the handles on.
      for (const loop of edgesOf(piece)) follow(loop.map(([x, y]) => toBoard(piece, [x - piece.middle[0], y - piece.middle[1]])), true);
      g.setLineDash([4 * ink, 4 * ink]);
      follow(cornersOf(piece), true);
      g.setLineDash([]);
      const [size, turn] = this.handles(piece);
      const spot = (at: Point, draw: (x: number, y: number, r: number) => void) => {
        g.beginPath();
        draw(X(at[0]), X(at[1]), 6 * ink);
        g.fillStyle = '#ffd591';
        g.strokeStyle = 'rgba(12, 12, 12, 0.85)';
        g.lineWidth = 2 * ink;
        g.stroke();
        g.fill();
      };
      spot(size.at, (x, y, r) => g.rect(x - r, y - r, 2 * r, 2 * r));
      spot(turn.at, (x, y, r) => g.arc(x, y, r, 0, Math.PI * 2));
    }
    if (!pointer) return;
    const snap = stroke?.snap ?? true;
    const sized = SIZED.includes(settings.tool);
    const [from, to] = sized && !stroke?.moved ? this.repeat(stroke?.path[0] ?? pointer) : [stroke?.path[0] ?? pointer, pointer];
    let label = '';
    if (sized && !stroke) this.drawGhost([from, to]);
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
        const b = Math.min(Math.round(fromCentre(pointer)), WIDEST);
        circle(C, C, a);
        circle(C, C, b);
        label = `${Math.min(a, b)} to ${Math.max(a, b)}, ${Math.abs(a - b)} thick`;
      } else if (a) circle(C, C, a);
      else cross([C, C]);
    } else if (settings.tool === 'disc') {
      const centre = discCentre(from, snap);
      cross(centre);
      const r = discRadius(centre, to);
      circle(...centre, r);
      label = `${r * 2} wide`;
    } else if (settings.tool === 'box') {
      const side = (i: 0 | 1) => [Math.floor(Math.min(from[i], to[i])), Math.floor(Math.max(from[i], to[i])) + 1];
      const [x0, x1] = side(0);
      const [y0, y1] = side(1);
      outline(() => g.rect(X(x0), X(y0), (x1 - x0) * k, (y1 - y0) * k));
      label = `${x1 - x0} by ${y1 - y0}`;
    } else if (settings.tool === 'line') {
      const end = turned(from, pointer, snap);
      const [x, y] = brushCentre(stroke ? end : pointer, settings.size);
      circle(x, y, settings.size / 2);
      if (stroke) label = `${Math.round(between(from, end))} long`;
    } else if (settings.tool === 'stamp') {
      const centre = discCentre(from, snap);
      const top = stroke?.moved ? turned(centre, to, snap) : to;
      cross(centre);
      if (discRadius(centre, top) > 0) {
        follow(stampOutline(settings.stamp, centre, top), true);
        label = `${discRadius(centre, top) * 2} across`;
      }
    } else if (settings.tool === 'shape') {
      if (stroke) {
        const line = stroke.corners && !stroke.held ? [...stroke.path, pointer] : stroke.path;
        for (const copy of reflectAll(line, settings.mirror)) follow(copy);
        if (stroke.corners) circle(from[0], from[1], CLOSE);
      }
      cross(pointer);
    } else if (settings.tool === 'wrap') {
      cross(pointer);
      const layer = stroke && wrapLayer(this.drawing.cells, from, pointer);
      if (layer) label = layer.inward ? `${layer.thick} deep` : `${layer.thick} thick`;
    } else {
      if (this.grab?.how === 'loop') follow(areaOutline(settings.tool === 'select' ? settings.area : 'loop', this.grab.path), settings.tool === 'select' && settings.area !== 'loop');
      cross(pointer);
    }
    if (this.byKeyboard && settings.tool !== 'box') cross(pointer);
    if (!label) return;
    g.font = `700 ${14 * ink}px 'National Park', sans-serif`;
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
