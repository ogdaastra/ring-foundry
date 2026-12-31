import type { Look, Simulator } from '../sim/sim';
import { AIR, type Air } from './air';
import { FRAME_WORDS, finishWGSL, growWGSL, opticsWGSL, plateWGSL, shrinkWGSL, sparksWGSL } from './looks';

const RICH: GPUTextureFormat = 'rgba16float';
const LEVELS = 6;

/** How bright the chain haze is. It floods the picture when the reaction runs away. */
export const hazeOf = (level: number, calm = 1) =>
  0.3 + 0.5 * Math.max(0, Math.min(1, (level + 26) / 26)) + 1.6 * calm * Math.exp(Math.min(0.8, level) - 0.8);

export interface Picture {
  look: Look;
  /** `shock` shows only the air. `data` is flat colour with no effects. */
  view: 'full' | 'data' | 'shock';
  /** 0 to 1, how far the picture is from the step before to the step after. */
  between: number;
  phase: number;
  shake: { x: number; y: number; roll: number; punch: number };
  exposure: number;
  bloom: number;
  /** 1 is full brightness. Less holds back anything bright. */
  calm: number;
  split: number;
  level: number;
  perCell: number;
}

interface Targets {
  size: number;
  shot: GPUTextureView;
  mips: GPUTextureView[];
  shrink: GPUBindGroup[];
  grow: GPUBindGroup[];
  finish: [GPUBindGroup];
  all: GPUTexture[];
}

/** Draws a shot with light, air, smoke and camera effects. */
export class Screen {
  private uniform: GPUBuffer;
  private soft: GPUSampler;
  private targets: Targets | null = null;
  private pipes!: Record<'sparks' | 'optics' | 'shrinkFirst' | 'shrink' | 'grow' | 'finish', GPURenderPipeline>;
  private sparks!: GPUBindGroup;
  private optics!: [GPUBindGroup, GPUBindGroup];
  private lenses: GPUTexture[] = [];
  private plate!: GPUTexture;

  private constructor(private sim: Simulator, private air: Air) {
    const d = sim.device;
    this.uniform = d.createBuffer({ label: 'frame', size: FRAME_WORDS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.soft = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  }

  static async create(sim: Simulator, air: Air): Promise<Screen> {
    const screen = new Screen(sim, air);
    const d = sim.device;
    const pipe = (label: string, code: string, formats: GPUTextureFormat[], add = false, topology: GPUPrimitiveTopology = 'triangle-list') => {
      const module = d.createShaderModule({ label, code });
      const blend: GPUBlendState | undefined = add
        ? { color: { srcFactor: 'constant', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } : undefined;
      return d.createRenderPipelineAsync({
        label, layout: 'auto', vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: formats.map((format) => ({ format, blend })) },
        primitive: { topology },
      });
    };
    const [sparks, optics, shrinkFirst, shrink, grow, finish, plate] = await Promise.all([
      pipe('sparks', sparksWGSL, [RICH], true, 'triangle-strip'), pipe('optics', opticsWGSL, [RICH, RICH, RICH]),
      pipe('bright parts', shrinkWGSL(true), [RICH]), pipe('shrink', shrinkWGSL(false), [RICH]), pipe('grow', growWGSL, [RICH], true),
      pipe('finish', finishWGSL, [sim.format]), pipe('plate', plateWGSL, ['rgba8unorm']), sim.canPaint(RICH),
    ]);
    screen.pipes = { sparks, optics, shrinkFirst, shrink, grow, finish };
    const { TEXTURE_BINDING, RENDER_ATTACHMENT } = GPUTextureUsage;
    screen.lenses = ['bend', 'dust', 'body'].map((label) => d.createTexture({ label, size: [AIR, AIR], format: RICH, usage: TEXTURE_BINDING | RENDER_ATTACHMENT }));
    screen.plate = d.createTexture({ label: 'plate', size: [2048, 2048], format: 'rgba8unorm', usage: TEXTURE_BINDING | RENDER_ATTACHMENT });
    const uniform = { buffer: screen.uniform };
    const of = sim.buffers;
    screen.sparks = screen.group(sparks, uniform, { buffer: of.mats }, { buffer: of.particles });
    const lens = (latest: 0 | 1) => screen.group(optics, uniform, ...['gas', 'dust'].flatMap((n) => [{ buffer: air.buf[`${n}${1 - latest}`] }, { buffer: air.buf[`${n}${latest}`] }]), { buffer: air.buf.matter });
    screen.optics = [lens(0), lens(1)];
    const encoder = d.createCommandEncoder();
    const pass = encoder.beginRenderPass({ colorAttachments: [{ view: screen.plate.createView(), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(plate);
    pass.draw(3);
    pass.end();
    d.queue.submit([encoder.finish()]);
    return screen;
  }

  private group(pipeline: GPURenderPipeline, ...resources: GPUBindingResource[]) {
    return this.sim.device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0), entries: resources.map((resource, binding) => ({ binding, resource })),
    });
  }

  private resize(size: number): Targets {
    if (this.targets?.size === size) return this.targets;
    for (const t of this.targets?.all ?? []) t.destroy();
    const d = this.sim.device;
    const all: GPUTexture[] = [];
    const make = (label: string, side: number) => {
      const t = d.createTexture({ label, size: [side, side], format: RICH, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT });
      all.push(t);
      return t.createView();
    };
    const shot = make('shot', size);
    const mips = Array.from({ length: LEVELS }, (_, i) => make(`glow ${i}`, Math.max(4, size >> (i + 1))));
    const { pipes, soft } = this;
    this.targets = {
      size, shot, mips, all,
      shrink: mips.map((_, i) => this.group(i ? pipes.shrink : pipes.shrinkFirst, i ? mips[i - 1] : shot, soft)),
      grow: mips.slice(1).map((from) => this.group(pipes.grow, from, soft)),
      finish: [this.group(pipes.finish, { buffer: this.uniform }, soft, shot, mips[0], mips[LEVELS - 2], ...this.lenses.map((t) => t.createView()), this.plate.createView())],
    };
    return this.targets;
  }

  /** `size` is the working size in pixels. The result is stretched to fill the target. */
  draw(target: GPUTextureView, size: number, p: Picture) {
    const { sim, pipes } = this;
    const d = sim.device;
    const t = this.resize(Math.max(64, Math.round(size)));
    const full = p.view === 'full';
    const back = p.look.back ?? 0;
    d.queue.writeBuffer(this.uniform, 0, new Float32Array([
      t.size, p.look.zoom, p.between, p.phase, p.shake.x, p.shake.y, p.shake.roll, p.shake.punch,
      p.exposure, p.bloom, p.calm, { full: 0, data: 1, shock: 2 }[p.view], 0.13, back, p.split, p.level, p.perCell, 1, 0, 0,
    ]));
    const encoder = d.createCommandEncoder();
    const begin = (views: GPUTextureView[], keep = false) => encoder.beginRenderPass({
      colorAttachments: views.map((view) => ({ view, clearValue: [0, 0, 0, 0], loadOp: keep ? 'load' : 'clear', storeOp: 'store' })),
    });
    const fill = (pass: GPURenderPassEncoder, pipeline: GPURenderPipeline, group: GPUBindGroup) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(3);
    };

    const shot = begin([t.shot]);
    sim.paint(shot, RICH, { ...p.look, thin: full ? 1 : 0 });
    if (full && sim.particleCount) {
      shot.setBlendConstant([1, 1, 1, 1]);
      shot.setPipeline(pipes.sparks);
      shot.setBindGroup(0, this.sparks);
      shot.draw(4, sim.particleCount);
    }
    shot.end();

    if (p.view !== 'data') {
      const lens = begin(this.lenses.map((x) => x.createView()));
      fill(lens, pipes.optics, this.optics[this.air.latest]);
      lens.end();
    }
    // The plate is lit from the second smallest size, which is already smoothed by the smallest. That one alone looks square.
    // Glow: shrink the bright parts step by step, then add each size back on the way up.
    if (full) {
      t.mips.forEach((view, i) => {
        const pass = begin([view]);
        fill(pass, i ? pipes.shrink : pipes.shrinkFirst, t.shrink[i]);
        pass.end();
      });
      for (let i = LEVELS - 2; i >= 0; i--) {
        const pass = begin([t.mips[i]], true);
        pass.setBlendConstant([0.85, 0.85, 0.85, 1]);
        fill(pass, pipes.grow, t.grow[i]);
        pass.end();
      }
    }
    const last = begin([target]);
    fill(last, pipes.finish, t.finish[0]);
    last.end();
    d.queue.submit([encoder.finish()]);
  }

  destroy() {
    for (const t of [...this.targets?.all ?? [], ...this.lenses, this.plate]) t.destroy();
    this.uniform.destroy();
  }
}
