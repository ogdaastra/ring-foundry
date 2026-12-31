import { MAT, MAT_FLOATS, MAT_SLOTS, packMaterials, usesHum, type MaterialName } from './materials';
import {
  FLOATS_PER_PARTICLE, PARTICLES_PER_CELL, boardOf, buildParticles, scoreOf,
  type Design, type ParticleSet, type Quality,
} from './board';
import * as W from './shaders';

export const TUNING = {
  dtMax: 0.25,
  /** How quickly the reaction level grows for each point above 1. */
  chainTime: 0.12,
  startLevel: -26,
  endTime: 90,
  burstTime: 5,
  /** How quickly spent charge loses its push. */
  cooling: 0.055,
};

export const MAX_PARTICLES = 120_000;

/** One row of readings per simulation step. */
export interface Reading {
  time: number; dt: number; chain: number; level: number;
  coreBurned: number; fuelBurned: number; squeeze: number; peakSqueeze: number;
  x: number; y: number; fastest: number; alive: number;
  /** Shares from 0 to 1 of the wax that is runny, the clay that has set, the lodestone that has let go, and the bells still ringing. */
  melted: number; set: number; released: number; ringing: number;
  /** How full of light the lanterns are, from 0 to 1. */
  glow: number;
  /** Average loudness at the lanterns, and over the whole board. */
  heard: number; hum: number;
}

export interface ShotResult {
  steps: number;
  time: number;
  score: number;
  coreShare: number;
  fuelShare: number;
  /** How full of light the lanterns were at the end, from 0 to 1, and the fullest they got. */
  glow: number;
  bestGlow: number;
  readings: Reading[];
}

export type ViewMode = 'material' | 'heat' | 'squeeze' | 'hum';

type Usage = 'storage' | 'read-only-storage' | 'uniform';
interface Pass { pipeline: GPUComputePipeline; group: GPUBindGroup }

const LOG_FLOATS = W.LOG_VECS * 4;
const LOG_ROW = LOG_FLOATS * 4;
const HUM_CELL = 16;

export class Simulator {
  readonly device: GPUDevice;
  readonly adapterName: string;
  private buf: Record<string, GPUBuffer> = {};
  private passes!: Record<'scatter' | 'grid' | 'gather' | 'prepare' | 'red' | 'black' | 'tally' | 'control'
    | 'scatterHum' | 'gatherHum' | 'ripple' | 'settle', Pass>;
  private drawParticles!: { pipeline: GPURenderPipeline; group: GPUBindGroup };
  private drawHaze!: { pipeline: GPURenderPipeline; group: GPUBindGroup };
  private drawHum!: { pipeline: GPURenderPipeline; group: GPUBindGroup };
  /** Whether this design has a material from the hum set. Other designs skip all of that work. */
  private humming = false;
  /** Particles of each material, by id. */
  private counts = new Array<number>(MAT_SLOTS).fill(0);
  private set: ParticleSet = { data: new Float32Array(0), count: 0, coreCount: 0, fuelCount: 0 };
  private quality: Quality = 'high';
  private holding = true;
  /** Bumped on every load, so late readbacks from an earlier design are dropped. */
  private generation = 0;

  private constructor(device: GPUDevice, adapterName: string, private format: GPUTextureFormat) {
    this.device = device;
    this.adapterName = adapterName;
  }

  static async create(): Promise<Simulator> {
    if (!navigator.gpu) throw new Error('This browser does not offer WebGPU here.');
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('WebGPU is present, but no graphics device answered.');
    const device = await adapter.requestDevice();
    const info = adapter.info;
    const name = [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' ') || 'unnamed device';
    const sim = new Simulator(device, name, navigator.gpu.getPreferredCanvasFormat());
    await sim.build();
    return sim;
  }

  private async build() {
    const d = this.device;
    const make = (name: string, size: number, usage: number) => {
      this.buf[name] = d.createBuffer({ label: name, size, usage });
    };
    const { STORAGE, UNIFORM, COPY_DST, COPY_SRC } = GPUBufferUsage;
    make('params', 48, UNIFORM | COPY_DST);
    make('mats', MAT_SLOTS * MAT_FLOATS * 4, UNIFORM | COPY_DST);
    make('particles', MAX_PARTICLES * FLOATS_PER_PARTICLE * 4, STORAGE | COPY_DST | COPY_SRC);
    make('nodes', W.N * W.N * 12, STORAGE | COPY_DST);
    make('globals', 48, STORAGE | COPY_DST | COPY_SRC);
    make('flow', W.N * W.N * 8, STORAGE | COPY_DST);
    make('coarse', W.M * W.M * 12, STORAGE | COPY_DST);
    make('phi', W.M * W.M * 4, STORAGE | COPY_DST);
    make('tally', W.TALLIES * 4, STORAGE | COPY_DST);
    make('field', W.M * W.M * 16, STORAGE | COPY_DST);
    make('log', W.MAX_STEPS * LOG_ROW, STORAGE | COPY_DST | COPY_SRC);
    make('stir', W.M * W.M * 12, STORAGE | COPY_DST);
    make('hum', W.M * W.M * HUM_CELL, STORAGE | COPY_DST | COPY_SRC);
    make('view', 16, UNIFORM | COPY_DST);
    d.queue.writeBuffer(this.buf.mats, 0, packMaterials());

    const names = ['params', 'mats', 'particles', 'nodes', 'globals', 'flow', 'coarse', 'phi', 'tally', 'field', 'log', 'view', 'stir', 'hum'];
    const layout = (visibility: number, uses: Record<number, Usage>) => d.createBindGroupLayout({
      entries: Object.entries(uses).map(([b, type]) => ({ binding: +b, visibility, buffer: { type } })),
    });
    const group = (l: GPUBindGroupLayout, uses: Record<number, Usage>) => d.createBindGroup({
      layout: l,
      entries: Object.keys(uses).map((b) => ({ binding: +b, resource: { buffer: this.buf[names[+b]] } })),
    });
    const compute = async (label: string, code: string, uses: Record<number, Usage>): Promise<Pass> => {
      const all: Record<number, Usage> = { 0: 'uniform', 1: 'uniform', ...uses };
      const l = layout(GPUShaderStage.COMPUTE, all);
      const pipeline = await d.createComputePipelineAsync({
        label,
        layout: d.createPipelineLayout({ bindGroupLayouts: [l] }),
        compute: { module: d.createShaderModule({ label, code }), entryPoint: 'main' },
      });
      return { pipeline, group: group(l, all) };
    };
    const rw = 'storage' as const;
    const ro = 'read-only-storage' as const;
    const [scatter, grid, gather, prepare, red, black, tally, control, scatterHum, gatherHum, ripple, settle] = await Promise.all([
      compute('scatter', W.scatterWGSL, { 2: ro, 3: rw, 4: ro }),
      compute('grid', W.gridWGSL, { 3: rw, 4: ro, 5: rw }),
      compute('gather', W.gatherWGSL, { 2: rw, 4: ro, 5: ro, 6: rw, 7: ro, 8: rw }),
      compute('prepare', W.prepareWGSL, { 4: ro, 6: rw, 7: ro, 8: rw, 9: rw }),
      compute('sweep red', W.sweepRedWGSL, { 4: ro, 7: rw, 9: ro }),
      compute('sweep black', W.sweepBlackWGSL, { 4: ro, 7: rw, 9: ro }),
      compute('tally', W.tallyWGSL, { 4: ro, 7: ro, 8: rw, 9: ro }),
      compute('control', W.controlWGSL, { 4: rw, 8: rw, 10: rw }),
      compute('scatter with hum', W.scatterHumWGSL, { 2: ro, 3: rw, 4: ro }),
      compute('gather with hum', W.gatherHumWGSL, { 2: rw, 4: ro, 5: ro, 6: rw, 7: ro, 8: rw, 12: rw, 13: ro }),
      compute('ripple', W.rippleWGSL, { 4: ro, 12: rw, 13: rw }),
      compute('settle', W.settleWGSL, { 4: ro, 8: rw, 13: rw }),
    ]);
    this.passes = { scatter, grid, gather, prepare, red, black, tally, control, scatterHum, gatherHum, ripple, settle };

    const draw = async (label: string, code: string, uses: Record<number, Usage>, topology: GPUPrimitiveTopology) => {
      const all: Record<number, Usage> = { 0: 'uniform', 1: 'uniform', 11: 'uniform', ...uses };
      const l = layout(GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, all);
      const module = d.createShaderModule({ label, code });
      const pipeline = await d.createRenderPipelineAsync({
        label,
        layout: d.createPipelineLayout({ bindGroupLayouts: [l] }),
        vertex: { module, entryPoint: 'vs' },
        fragment: {
          module, entryPoint: 'fs',
          targets: [{
            format: this.format,
            blend: {
              color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
              alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            },
          }],
        },
        primitive: { topology },
      });
      return { pipeline, group: group(l, all) };
    };
    this.drawParticles = await draw('particles', W.drawParticlesWGSL, { 2: ro }, 'triangle-strip');
    this.drawHaze = await draw('haze', W.drawHazeWGSL, { 7: ro }, 'triangle-list');
    this.drawHum = await draw('hum', W.drawHumWGSL, { 13: ro }, 'triangle-list');
  }

  get hasHum() { return this.humming; }
  get particleCount() { return this.set.count; }

  /** Puts a design on the board, at rest. */
  load(design: Design, quality: Quality) {
    this.generation++;
    this.quality = quality;
    this.set = buildParticles(boardOf(design), quality, design.seed);
    if (this.set.count > MAX_PARTICLES) throw new Error(`Design needs ${this.set.count} particles, over the limit.`);
    this.humming = usesHum(design.cells);
    this.counts.fill(0);
    for (const id of design.cells) this.counts[id] += PARTICLES_PER_CELL[quality];
    const q = this.device.queue;
    const zero = (name: string) => q.writeBuffer(this.buf[name], 0, new Uint8Array(this.buf[name].size));
    zero('nodes'); zero('flow'); zero('coarse'); zero('tally'); zero('field'); zero('stir'); zero('hum');
    q.writeBuffer(this.buf.particles, 0, this.set.data);
    q.writeBuffer(this.buf.phi, 0, new Float32Array(W.M * W.M).fill(0.002));
    this.reset(true);
  }

  private reset(hold: boolean) {
    this.holding = hold;
    const params = new ArrayBuffer(48);
    new Uint32Array(params, 0, 1)[0] = this.set.count;
    new Float32Array(params).set([
      PARTICLES_PER_CELL[this.quality], this.set.coreCount, this.set.fuelCount, TUNING.dtMax,
      TUNING.chainTime, TUNING.startLevel, TUNING.endTime, TUNING.burstTime, hold ? 1 : 0, TUNING.cooling,
    ], 1);
    this.device.queue.writeBuffer(this.buf.params, 0, params);
    this.device.queue.writeBuffer(this.buf.globals, 0, new Float32Array([0, 0.05, TUNING.startLevel, 0]));
    // Keep `made` (word 4) when firing, so the settled reaction field carries straight on.
    if (hold) this.device.queue.writeBuffer(this.buf.globals, 16, new Float32Array(1));
    this.device.queue.writeBuffer(this.buf.globals, 20, new Uint32Array(7));
  }

  /** Settles the chain reading for a design at rest and returns it. */
  async chainAtRest(rounds = 90): Promise<number> {
    if (!this.holding) throw new Error('The shot has already started.');
    const gen = this.generation;
    this.encodeSteps(rounds);
    const g = await this.readBuffer(this.buf.globals, 32);
    return gen === this.generation ? new Float32Array(g)[3] : NaN;
  }

  /** Releases a loaded design. Call after chainAtRest so the reaction field is settled. */
  fire() { this.reset(false); }

  /** Queues some steps. Steps after the shot ends do nothing. */
  encodeSteps(count: number) {
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    const run = (p: Pass, x: number, y = 1) => {
      if (!x) return; // An empty board has no particles.
      pass.setPipeline(p.pipeline);
      pass.setBindGroup(0, p.group);
      pass.dispatchWorkgroups(x, y);
    };
    const P = this.passes;
    const groups = Math.ceil(this.set.count / 64);
    // Nothing hums or changes state while the design waits at rest.
    const live = this.humming && !this.holding;
    for (let i = 0; i < count; i++) {
      if (!this.holding) {
        run(live ? P.scatterHum : P.scatter, groups);
        run(P.grid, W.N / 8, W.N / 8);
      }
      run(live ? P.gatherHum : P.gather, groups);
      run(P.prepare, W.M / 8, W.M / 8);
      for (let s = 0; s < W.SWEEPS; s++) {
        run(P.red, W.M / 16, W.M / 8);
        run(P.black, W.M / 16, W.M / 8);
      }
      run(P.tally, W.M / 8, W.M / 8);
      if (live) {
        run(P.ripple, W.M / 8, W.M / 8);
        run(P.settle, W.M / 8, W.M / 8);
      }
      run(P.control, 1);
    }
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  private async readBuffer(source: GPUBuffer, size: number, offset = 0): Promise<ArrayBuffer> {
    const staging = this.device.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const encoder = this.device.createCommandEncoder();
    encoder.copyBufferToBuffer(source, offset, staging, 0, size);
    this.device.queue.submit([encoder.finish()]);
    await staging.mapAsync(GPUMapMode.READ);
    const copy = staging.getMappedRange().slice(0);
    staging.destroy();
    return copy;
  }

  /** Reads progress plus any log rows after `from`. Returns null if the design changed meanwhile. */
  async progress(from: number): Promise<{ steps: number; done: boolean; rows: Reading[] } | null> {
    const gen = this.generation;
    const g = await this.readBuffer(this.buf.globals, 32);
    if (gen !== this.generation) return null;
    const words = new Uint32Array(g);
    const steps = words[7];
    const rows: Reading[] = [];
    if (steps > from) {
      const raw = new Float32Array(await this.readBuffer(this.buf.log, (steps - from) * LOG_ROW, from * LOG_ROW));
      if (gen !== this.generation) return null;
      for (let o = 0; o < raw.length; o += LOG_FLOATS) {
        const [time, dt, chain, level, coreBurned, fuelBurned, squeeze, peakSqueeze, x, y, fastest, alive] = raw.subarray(o, o + 12);
        const [melted, set, ringing, glow, released, heard, hum] = raw.subarray(o + 12, o + LOG_FLOATS);
        const share = (total: number, name: MaterialName) => total / Math.max(this.counts[MAT[name]], 1);
        rows.push({ time, dt, chain, level, coreBurned, fuelBurned, squeeze, peakSqueeze, x, y, fastest, alive,
          melted: share(melted, 'wax'), set: share(set, 'clay'), released: share(released, 'lode'), ringing: share(ringing, 'bell'),
          glow: share(glow, 'lantern'), heard: share(heard, 'lantern'), hum });
      }
    }
    return { steps, done: words[6] === 1, rows };
  }

  summarise(readings: Reading[]): ShotResult {
    const last = readings[readings.length - 1];
    const perCell = PARTICLES_PER_CELL[this.quality];
    return {
      steps: readings.length,
      time: last?.time ?? 0,
      score: last ? scoreOf(last.coreBurned, last.fuelBurned, perCell) : 0,
      coreShare: last && this.set.coreCount ? last.coreBurned / this.set.coreCount : 0,
      fuelShare: last && this.set.fuelCount ? last.fuelBurned / this.set.fuelCount : 0,
      glow: last?.glow ?? 0,
      bestGlow: readings.reduce((most, r) => Math.max(most, r.glow), 0),
      readings,
    };
  }

  /** Runs a whole shot as fast as the device allows, without drawing. */
  async runToEnd(design: Design, quality: Quality, batch = 32): Promise<ShotResult & { ms: number; rest: number }> {
    this.load(design, quality);
    const rest = await this.chainAtRest();
    this.fire();
    const start = performance.now();
    const readings: Reading[] = [];
    for (;;) {
      this.encodeSteps(batch);
      const p = await this.progress(readings.length);
      if (!p) throw new Error('The design changed during a timed run.');
      readings.push(...p.rows);
      if (p.done) break;
    }
    return { ...this.summarise(readings), ms: performance.now() - start, rest };
  }

  /** A short fingerprint of every particle, for checking that two runs match exactly. */
  async fingerprint(): Promise<string> {
    const words = new Uint32Array(await this.readBuffer(this.buf.particles, this.set.count * FLOATS_PER_PARTICLE * 4));
    let h = 0x811c9dc5;
    for (const w of words) h = Math.imul(h ^ w, 0x01000193) ^ (h >>> 15);
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /** Set `particles` to false to draw the chain haze alone, as a backdrop for the drawing board. */
  draw(target: GPUTextureView, mode: ViewMode, zoom: number, haze: number, light = 1, particles = true) {
    const modes: Record<ViewMode, number> = { material: 0, heat: 1, squeeze: 2, hum: 3 };
    this.device.queue.writeBuffer(this.buf.view, 0, new Float32Array([modes[mode], light, zoom, haze]));
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: target,
        clearValue: { r: 0.035, g: 0.04, b: 0.045, a: 1 }, loadOp: 'clear', storeOp: 'store',
      }],
    });
    if (haze > 0 && this.set.coreCount) {
      pass.setPipeline(this.drawHaze.pipeline);
      pass.setBindGroup(0, this.drawHaze.group);
      pass.draw(3);
    }
    const drawHum = this.humming && !this.holding;
    const layer = (p: { pipeline: GPURenderPipeline; group: GPUBindGroup }, vertices: number, instances = 1) => {
      pass.setPipeline(p.pipeline);
      pass.setBindGroup(0, p.group);
      pass.draw(vertices, instances);
    };
    if (particles && this.set.count) {
      layer(this.drawParticles, 4, this.set.count);
    }
    if (particles && drawHum) layer(this.drawHum, 3);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
  }

  /** Draws off screen and returns the pixels, row by row, as red, green, blue, alpha. */
  async snapshot(size: number, mode: ViewMode, zoom: number, haze: number, light = 1): Promise<Uint8Array> {
    const stride = Math.ceil((size * 4) / 256) * 256;
    const texture = this.device.createTexture({
      size: [size, size], format: this.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
    const buffer = this.device.createBuffer({ size: stride * size, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    this.draw(texture.createView(), mode, zoom, haze, light);
    const encoder = this.device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: stride }, [size, size]);
    this.device.queue.submit([encoder.finish()]);
    const raw = new Uint8Array(await this.readBuffer(buffer, stride * size));
    texture.destroy();
    buffer.destroy();
    const out = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) out.set(raw.subarray(y * stride, y * stride + size * 4), y * size * 4);
    if (this.format === 'bgra8unorm') {
      for (let i = 0; i < out.length; i += 4) [out[i], out[i + 2]] = [out[i + 2], out[i]];
    }
    return out;
  }

  configure(canvas: HTMLCanvasElement): GPUCanvasContext {
    const context = canvas.getContext('webgpu');
    if (!context) throw new Error('This browser could not open a WebGPU canvas.');
    context.configure({ device: this.device, format: this.format, alphaMode: 'opaque' });
    return context;
  }
}
