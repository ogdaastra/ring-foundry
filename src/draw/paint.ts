import { BOARD, VIEW_CELLS } from '../sim/board';
import { MAT, MATERIALS, MATERIAL_NAMES } from '../sim/materials';

/** First cell shown at the left and at the top. */
export const VIEW_START = (BOARD - VIEW_CELLS) / 2;

const mod = (v: number, n: number) => ((v % n) + n) % n;

/**
 * Each material has its own hatching, like a section drawing, so nobody has to
 * tell them apart by colour. Positions are in cells. True where the mark goes.
 */
const HATCH: Record<number, (x: number, y: number) => boolean> = {
  [MAT.core]: (x, y) => Math.hypot(mod(x, 4) - 2, mod(y, 4) - 2) < 0.95,
  [MAT.shell]: (x, y) => mod(x + y, 4) < 1.1,
  [MAT.mirror]: (_, y) => mod(y, 3) < 0.8,
  [MAT.charge]: (x, y) => mod(x - y, 7) < 0.9,
  [MAT.fuel]: (x) => mod(x, 3) < 0.8,
  [MAT.sponge]: (x, y) => mod(x + y, 5) < 0.9 || mod(x - y, 5) < 0.9,
  [MAT.foam]: (x, y) => Math.hypot(mod(x, 6) - 3, mod(y, 6) - 3) < 0.8 || Math.hypot(mod(x + 3, 6) - 3, mod(y + 3, 6) - 3) < 0.8,
  [MAT.wax]: (x, y) => Math.abs(mod(y, 5) - 2.5 + Math.sin(x * 0.9)) < 0.45,
  [MAT.clay]: (x, y) => mod(y, 4) < 0.8 || mod(x + (mod(y, 8) < 4 ? 0 : 4), 8) < 0.8,
  [MAT.bell]: (x, y) => { const r = Math.hypot(mod(x, 7) - 3.5, mod(y, 7) - 3.5); return r > 1.6 && r < 2.5; },
  [MAT.echo]: (x, y) => mod(Math.abs(mod(x, 6) - 3) + y, 4) < 0.9,
  [MAT.lens]: (x, y) => Math.abs(mod(x, 5) - 2.5) + Math.abs(mod(y, 5) - 2.5) < 1.2,
  [MAT.hush]: (x, y) => mod(x, 4) < 0.8 && mod(y, 4) < 2.2 || mod(y + 2, 4) < 0.8 && mod(x + 1, 4) < 2.2,
  [MAT.lantern]: (x, y) => { const [u, v] = [Math.abs(mod(x, 6) - 3), Math.abs(mod(y, 6) - 3)]; return Math.min(u, v) < 0.45 && Math.max(u, v) < 2.2; },
  [MAT.lode]: (x, y) => mod(x, 6) < 3 ? mod(y, 6) < 1 : mod(y + 3, 6) < 1,
  [MAT.glass]: (x, y) => mod(x + y, 9) < 0.7 || mod(x + y + 2, 9) < 0.7,
  [MAT.iron]: (x, y) => mod(x - y, 4) < 1.1 && mod(x + y, 12) < 9,
  [MAT.rubber]: (x, y) => Math.abs(mod(y, 4) - 2 + 1.2 * Math.sin(x * 0.6)) < 0.5,
  [MAT.brick]: (x, y) => mod(y, 5) < 0.8 || mod(x + (mod(y, 10) < 5 ? 0 : 3), 6) < 0.8,
  [MAT.ice]: (x, y) => mod(x * 2 + y, 9) < 1 || mod(x - y * 2, 13) < 1,
  [MAT.water]: (x, y) => Math.abs(mod(y, 6) - 3 + Math.sin(x * 0.7)) < 0.4 && mod(x, 9) < 6,
  [MAT.salt]: (x, y) => mod(x, 5) < 1.6 && mod(y, 5) < 1.6,
  [MAT.moss]: (x, y) => Math.abs(mod(x, 5) - 2.5) < 0.4 + 0.25 * mod(y, 5) && mod(y, 5) < 3,
  [MAT.puffball]: (x, y) => { const r = Math.hypot(mod(x, 8) - 4, mod(y, 8) - 4); return r < 1 || (r > 2.6 && r < 3.3); },
  [MAT.yeast]: (x, y) => Math.hypot(mod(x, 5) - 2.5, mod(y + (mod(x, 10) < 5 ? 0 : 2.5), 5) - 2.5) < 1.3,
  [MAT.coal]: (x, y) => mod(x + 2 * Math.floor(y / 3), 5) < 1.3 && mod(y, 3) < 2,
  [MAT.tar]: (x, y) => Math.abs(mod(x, 6) - 3 + 1.5 * Math.sin(y * 0.5)) < 0.6,
  [MAT.tinder]: (x, y) => (mod(x, 8) < 4 ? mod(x + y, 4) : mod(x - y, 4)) < 0.9,
  [MAT.vinegar]: (x, y) => Math.abs(mod(y, 4) - 2 + 0.8 * Math.sin(x * 1.3)) < 0.35 || Math.hypot(mod(x, 9) - 4, mod(y, 9) - 4) < 0.9,
  [MAT.chalk]: (x, y) => mod(x * 3 + y * 7, 11) < 0.9,
  [MAT.copper]: (_, y) => mod(y, 2.5) < 0.7,
  [MAT.jar]: (x, y) => mod(x, 7) < 1 || (mod(y, 7) < 1 && mod(x, 7) < 4),
  [MAT.filament]: (x, y) => Math.abs(mod(x, 4) - 2 + 1.6 * Math.sin(y * 1.2)) < 0.5,
  [MAT.stake]: (x, y) => mod(y, 6) < 0.9 && Math.abs(mod(x, 8) - 4) < 3 || mod(y + 2, 6) < 0.9 && Math.abs(mod(x, 8) - 4) < 1.6,
  [MAT.coil]: (x, y) => mod(x, 3) < 0.9 && mod(y, 8) > 1.2 || mod(y, 8) < 0.7,
  [MAT.magnet]: (x, y) => { const [u, v] = [Math.abs(mod(x, 7) - 3.5), mod(y, 7)]; return v < 4.5 && u > 1.4 && u < 2.6 || v >= 4.5 && v < 5.7 && u < 2.6; },
  [MAT.fuse]: (x, y) => mod(y, 7) < 0.8 && mod(x, 7) > 2 || Math.hypot(mod(x, 7) - 1, mod(y, 7) - 0.4) < 0.9,
  [MAT.suncloth]: (x, y) => mod(x, 5) < 0.7 || mod(y, 5) < 0.7 || mod(x + y, 5) < 0.6,
  [MAT.witness]: (x, y) => { const [u, v] = [Math.abs(mod(x, 9) - 4.5), Math.abs(mod(y, 6) - 3)]; return Math.abs(u / 4 + v / 2 - 1) < 0.25 || Math.hypot(u, v) < 0.8; },
  // Cores are kinds of dot, and fuels are kinds of upright bar, like the plain ones.
  [MAT.ember]: (x, y) => { const [u, v] = [mod(x, 5) - 2.5, mod(y, 6)]; return v > 1 && v < 5 && Math.abs(u) < 0.32 * (v - 1); },
  [MAT.frost]: (x, y) => { const [u, v] = [Math.abs(mod(x, 7) - 3.5), Math.abs(mod(y, 7) - 3.5)]; return Math.max(u, v) < 2.6 && (Math.min(u, v) < 0.4 || Math.abs(u - v) < 0.5); },
  [MAT.dawn]: (x, y) => { const [u, v] = [mod(x, 8) - 4, mod(y, 6) - 4]; const r = Math.hypot(u, v); return v < 0 && r < 1.7 || v < 0 && r > 2.5 && r < 3.2; },
  [MAT.storm]: (x, y) => { const [u, v] = [mod(x, 7) - 3.5, mod(y, 8) - 4]; return Math.abs(v) < 3.2 && Math.abs(u + v * 0.6 - (v > 0 ? 1.4 : -0.6)) < 0.6; },
  [MAT.choir]: (x, y) => { const r = Math.hypot(mod(x, 9) - 4.5, mod(y, 9) - 4.5); return r < 0.9 || (r > 1.8 && r < 2.5) || (r > 3.4 && r < 4.1); },
  [MAT.crystal]: (x, y) => { const d = Math.abs(mod(x, 7) - 3.5) * 1.3 + Math.abs(mod(y, 9) - 4.5); return d < 1 || (d > 2.9 && d < 3.8); },
  [MAT.bloom]: (x, y) => { const [u, v] = [mod(x, 8) - 4, mod(y, 8) - 4]; const r = Math.hypot(u, v); return r > 1.1 && r < 1.9 + 1.2 * Math.cos(5 * Math.atan2(v, u)); },
  [MAT.fog]: (x, y) => mod(x, 5) < 0.8 && mod(y + x * 0.6, 7) < 4.5,
  [MAT.gleam]: (x, y) => mod(x, 6) < 0.8 || Math.abs(mod(x, 6) - 3.4) + Math.abs(mod(y, 6) - 3) < 1.2,
  [MAT.thunder]: (x, y) => mod(x + 1.4 * Math.abs(mod(y, 4) - 2), 5) < 0.9,
  [MAT.hymn]: (x, y) => mod(x, 6) < 0.8 || Math.hypot(mod(x, 6) - 1.6, mod(y, 5) - 2.5) < 1.1,
  [MAT.smoulder]: (x, y) => mod(x + 0.8 * Math.sin(y * 0.8), 4) < 0.9,
};

const COLOUR: Record<number, number[]> = {};
for (const name of MATERIAL_NAMES) COLOUR[MAT[name]] = MATERIALS[name].colour.map((c) => c * 255);

/** Turns cells into a picture of the visible part of the board, and repaints only what changed. */
export class CellPainter {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private image!: ImageData;
  private shown = new Uint8Array(BOARD * BOARD);
  private scale = 0;

  /** `scale` is pixels per cell. */
  update(cells: Uint8Array, scale: number) {
    const all = scale !== this.scale;
    if (all) {
      this.scale = scale;
      this.canvas.width = this.canvas.height = VIEW_CELLS * scale;
      this.image = this.g.createImageData(this.canvas.width, this.canvas.height);
    }
    let [x0, y0, x1, y1] = [BOARD, BOARD, -1, -1];
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === this.shown[i]) continue;
      const x = i % BOARD;
      const y = (i - x) / BOARD;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (!all && x1 < 0) return;
    // One cell wider, because outlines depend on the neighbours.
    const edge = VIEW_START + VIEW_CELLS - 1;
    [x0, y0, x1, y1] = all ? [VIEW_START, VIEW_START, edge, edge]
      : [Math.max(x0 - 1, VIEW_START), Math.max(y0 - 1, VIEW_START), Math.min(x1 + 1, edge), Math.min(y1 + 1, edge)];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.cell(cells, x, y);
    this.g.putImageData(this.image, 0, 0, (x0 - VIEW_START) * scale, (y0 - VIEW_START) * scale, (x1 - x0 + 1) * scale, (y1 - y0 + 1) * scale);
    this.shown.set(cells);
  }

  private cell(cells: Uint8Array, x: number, y: number) {
    const { scale: s, image: { data, width } } = this;
    const i = y * BOARD + x;
    const id = cells[i];
    const left = id !== cells[i - 1];
    const top = id !== cells[i - BOARD];
    const right = id && !cells[i + 1];
    const bottom = id && !cells[i + BOARD];
    for (let v = 0; v < s; v++) {
      let o = (((y - VIEW_START) * s + v) * width + (x - VIEW_START) * s) * 4;
      for (let u = 0; u < s; u++, o += 4) {
        if (!id) { data[o + 3] = 0; continue; }
        const line = (left && u === 0) || (top && v === 0) || (right && u === s - 1) || (bottom && v === s - 1);
        const shade = line ? 0.3 : HATCH[id](x + (u + 0.5) / s, y + (v + 0.5) / s) ? 0.72 : 1;
        const c = COLOUR[id];
        data[o] = c[0] * shade;
        data[o + 1] = c[1] * shade;
        data[o + 2] = c[2] * shade;
        data[o + 3] = 255;
      }
    }
  }
}

/** A small picture of a whole design, for lists. */
export function thumbnail(cells: Uint8Array, label: string): HTMLCanvasElement {
  const painter = new CellPainter();
  painter.update(cells, 1);
  painter.canvas.setAttribute('role', 'img');
  painter.canvas.setAttribute('aria-label', label);
  return painter.canvas;
}

/** A patch of one material's colour and hatching, for its button. */
export function swatch(id: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const s = 4;
  canvas.width = canvas.height = 14 * s;
  const g = canvas.getContext('2d')!;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const shade = HATCH[id]((x + 0.5) / s, (y + 0.5) / s) ? 0.72 : 1;
      g.fillStyle = `rgb(${COLOUR[id].map((c) => Math.round(c * shade)).join(' ')})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return canvas;
}
