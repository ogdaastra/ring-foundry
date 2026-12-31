import type { Burst } from './burst';

export const NR = 56;
export const NZ = 112;
/** Pictures kept for each second of the cloud's own time. */
export const FRAME_RATE = 10;
export const FRAMES = 420;
/** Bytes per cell: smoke, heat, dust and spare. */
export const CHANNELS = 4;

const DT = 1 / 20;
const SWEEPS = 14;
/** Radius of the first fireball, in cells. */
export const BALL = 8.5;

/**
 * A small fluid simulation of hot smoke, seen as a slice from the axis outward.
 * Heat rises, drags in air and dust below it, curls into a ring, cools, and
 * spreads out where the air above is no longer cooler than the smoke.
 *
 * This is the same toy model that games use for campfires. The units are cells
 * and the constants were tuned by eye.
 */
export class Plume {
  readonly frames = new Uint8Array(FRAMES * NR * NZ * CHANNELS);
  /** Height of the top of the cloud in each picture, in cells. */
  readonly tops = new Float32Array(FRAMES);
  /** Pictures finished so far. */
  ready = 0;

  private step = 0;
  /** Speeds on cell faces: `u` outward, `w` upward. */
  private u = new Float32Array((NR + 1) * NZ);
  private w = new Float32Array(NR * (NZ + 1));
  private u2 = new Float32Array((NR + 1) * NZ);
  private w2 = new Float32Array(NR * (NZ + 1));
  private p = new Float32Array(NR * NZ);
  private div = new Float32Array(NR * NZ);
  private spin = new Float32Array(NR * NZ);
  private smoke = new Float32Array(NR * NZ);
  private heat = new Float32Array(NR * NZ);
  private dust = new Float32Array(NR * NZ);
  private spare = new Float32Array(NR * NZ);

  constructor(private burst: Burst) {
    this.pour(burst.heat, burst.smoke, BALL);
    this.keep();
  }

  get done() { return this.ready >= FRAMES; }

  /** Adds a ball of hot smoke just above the ground. */
  private pour(heat: number, smoke: number, radius: number) {
    const rough = this.burst.ragged;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NR; i++) {
      const wobble = rough * 0.9 * Math.sin(i * 1.7 + j * 0.9) * Math.cos(j * 1.3 - i * 0.4);
      const inside = radius - Math.hypot(i + 0.5, j + 0.5 - radius * 0.8) + wobble;
      const a = Math.min(1, Math.max(0, inside / 1.8));
      const k = j * NR + i;
      this.heat[k] = Math.max(this.heat[k], heat * 1.6 * a);
      this.smoke[k] = Math.max(this.smoke[k], (0.3 + smoke * 0.7) * a);
    }
  }

  /** Works on the next pictures until `ms` have gone by. */
  work(ms: number) {
    const end = performance.now() + ms;
    while (!this.done && performance.now() < end) this.advance();
  }

  /** One step, for tests and for `work`. */
  advance() {
    const { u, w, heat, smoke, dust, burst } = this;
    const t = this.step * DT;
    if (burst.second && t < 0.55 && t + DT >= 0.55) this.pour(burst.heat + burst.second * 0.6, 0.1, BALL + burst.second * 3);

    // Hot smoke rises. Heavy dust holds it down a little.
    for (let j = 1; j < NZ; j++) for (let i = 0; i < NR; i++) {
      const a = j * NR + i;
      const b = a - NR;
      w[a] += DT * (11 * (heat[a] + heat[b]) * 0.5 - 0.5 * (dust[a] + dust[b]));
    }
    this.curl();
    this.project();

    this.u2.set(u);
    this.w2.set(w);
    this.carrySpeeds();
    for (const field of [smoke, heat, dust]) this.carry(field);
    this.blur(dust, 0.09);
    this.blur(smoke, 0.012);

    const cool = Math.exp(-0.05 * DT);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NR; i++) {
      const k = j * NR + i;
      const up = (w[k] + w[k + NR]) * 0.5;
      // The air gets warmer with height, so a rising cloud slowly loses its lift and spreads.
      const h = heat[k] - DT * up * 0.0095 * Math.min(1, smoke[k] * 4);
      heat[k] = (h - DT * 0.22 * Math.max(0, h) ** 2) * cool;
      smoke[k] = Math.max(0, smoke[k] + DT * 0.35 * Math.max(0, heat[k] - 0.3) * (1 - smoke[k]) - DT * 0.004 * smoke[k]);
      dust[k] *= 1 - DT * 0.012;
    }
    // Wind along the ground picks up dust, and the column draws it in.
    for (let i = 0; i < NR; i++) {
      const wind = Math.abs(u[i] + u[i + 1]) * 0.5;
      dust[i] = Math.min(1, dust[i] + DT * 0.55 * Math.max(0, wind - 0.7));
      dust[NR + i] = Math.min(1, dust[NR + i] + DT * 0.18 * Math.max(0, wind - 1));
    }

    this.step++;
    if (this.step % Math.round(1 / (DT * FRAME_RATE)) === 0) this.keep();
  }

  /** Puts back some of the small swirls that a coarse grid smears away. */
  private curl() {
    const { u, w, spin } = this;
    for (let j = 1; j < NZ - 1; j++) for (let i = 1; i < NR - 1; i++) {
      const k = j * NR + i;
      const f = j * (NR + 1) + i;
      const dudz = (u[f + NR + 1] + u[f + NR + 2] - u[f - NR - 1] - u[f - NR]) * 0.25;
      const dwdr = (w[k + 1] + w[k + 1 + NR] - w[k - 1] - w[k - 1 + NR]) * 0.25;
      spin[k] = dudz - dwdr;
    }
    const strength = 0.55 + this.burst.ragged * 0.5;
    for (let j = 2; j < NZ - 2; j++) for (let i = 2; i < NR - 2; i++) {
      const k = j * NR + i;
      const gr = (Math.abs(spin[k + 1]) - Math.abs(spin[k - 1])) * 0.5;
      const gz = (Math.abs(spin[k + NR]) - Math.abs(spin[k - NR])) * 0.5;
      const n = DT * strength * spin[k] / (Math.hypot(gr, gz) + 1e-3);
      u[j * (NR + 1) + i] += gz * n;
      w[k] -= gr * n;
    }
  }

  /** Removes any piling up of air, so what flows into a cell flows out again. */
  private project() {
    const { u, w, p, div } = this;
    for (let j = 0; j < NZ; j++) {
      u[j * (NR + 1)] = 0;
      for (let i = 0; i < NR; i++) {
        const k = j * NR + i;
        const f = j * (NR + 1) + i;
        div[k] = ((i + 1) * u[f + 1] - i * u[f]) / (i + 0.5) + w[k + NR] - w[k];
      }
    }
    for (let i = 0; i < NR; i++) w[i] = 0;
    for (let s = 0; s < SWEEPS; s++) for (let odd = 0; odd < 2; odd++) {
      for (let j = 0; j < NZ; j++) for (let i = (j + odd) & 1; i < NR; i += 2) {
        const k = j * NR + i;
        const inner = i / (i + 0.5);
        const outer = (i + 1) / (i + 0.5);
        const below = j > 0 ? 1 : 0;
        const sum = inner * (i > 0 ? p[k - 1] : 0) + outer * (i < NR - 1 ? p[k + 1] : 0)
          + below * (j > 0 ? p[k - NR] : 0) + (j < NZ - 1 ? p[k + NR] : 0);
        p[k] += 1.6 * ((sum - div[k]) / (inner + outer + below + 1) - p[k]);
      }
    }
    for (let j = 0; j < NZ; j++) for (let i = 1; i <= NR; i++) {
      const k = j * NR + i;
      u[j * (NR + 1) + i] -= (i < NR ? p[k] : 0) - p[k - 1];
    }
    for (let j = 1; j <= NZ; j++) for (let i = 0; i < NR; i++) {
      const k = j * NR + i;
      w[k] -= (j < NZ ? p[k] : 0) - p[k - NR];
    }
  }

  /** Reads a grid between its points. `across` is the length of a row. */
  private read(a: Float32Array, across: number, up: number, x: number, y: number) {
    x = Math.min(across - 1.001, Math.max(0, x));
    y = Math.min(up - 1.001, Math.max(0, y));
    const i = x | 0;
    const j = y | 0;
    const fx = x - i;
    const fy = y - j;
    const k = j * across + i;
    return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + across] * (1 - fx) + a[k + across + 1] * fx) * fy;
  }

  private carrySpeeds() {
    const { u, w, u2, w2 } = this;
    const slow = 1 - DT * 0.07;
    for (let j = 0; j < NZ; j++) for (let i = 1; i <= NR; i++) {
      const f = j * (NR + 1) + i;
      const up = this.read(w2, NR, NZ + 1, i - 0.5, j + 0.5);
      u[f] = slow * this.read(u2, NR + 1, NZ, i - DT * u2[f], j - DT * up);
    }
    for (let j = 1; j <= NZ; j++) for (let i = 0; i < NR; i++) {
      const k = j * NR + i;
      const out = this.read(u2, NR + 1, NZ, i + 0.5, j - 0.5);
      w[k] = slow * this.read(w2, NR, NZ + 1, i - DT * out, j - DT * w2[k]);
    }
  }

  private carry(field: Float32Array) {
    const { u, w, spare } = this;
    spare.set(field);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NR; i++) {
      const k = j * NR + i;
      const f = j * (NR + 1) + i;
      field[k] = this.read(spare, NR, NZ, i - DT * (u[f] + u[f + 1]) * 0.5, j - DT * (w[k] + w[k + NR]) * 0.5);
    }
  }

  /** Mixing by eddies smaller than a cell. */
  private blur(field: Float32Array, amount: number) {
    const { spare } = this;
    spare.set(field);
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NR - 1; i++) {
      const k = j * NR + i;
      const inner = i / (i + 0.5);
      const outer = (i + 1) / (i + 0.5);
      const c = spare[k];
      field[k] = c + amount * 0.5 * (inner * ((i ? spare[k - 1] : c) - c) + outer * (spare[k + 1] - c)
        + (spare[k + NR] - c) + ((j ? spare[k - NR] : c) - c));
    }
  }

  private keep() {
    if (this.done) return;
    const { smoke, heat, dust, frames } = this;
    let o = this.ready * NR * NZ * CHANNELS;
    let top = 0;
    // Square roots, because eyes and eight bits both need the detail at the thin end.
    const byte = (x: number) => Math.min(255, Math.round(Math.sqrt(Math.max(0, x)) * 255));
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NR; i++, o += CHANNELS) {
      const k = j * NR + i;
      // Fades to nothing at the edge of the grid, where the slice would otherwise end in a wall.
      const edge = Math.min(1, (NR - 1 - i) / 6, (NZ - 1 - j) / 8);
      frames[o] = byte(smoke[k] * edge);
      frames[o + 1] = byte((heat[k] * edge) / 2);
      frames[o + 2] = byte(dust[k] * edge);
      if (smoke[k] > 0.06) top = j + 1;
    }
    this.tops[this.ready] = top;
    this.ready++;
  }
}
