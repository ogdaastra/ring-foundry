import type { Reading, Simulator } from '../sim/sim';
import { MAX_STEPS, N } from '../sim/shaders';
import { MAT_SLOTS } from '../sim/materials';

/**
 * The air above the board. The simulation itself moves only the materials, in
 * empty space. This adds an invented gas around them that they push and heat,
 * so shock waves, wind, smoke and heat haze come from what the materials did.
 * It only watches: nothing here can change a shot or its score.
 */
export const AIR = 208;
/** Where the air's grid starts inside the simulation's. */
export const AIR_AT = (N - AIR) / 2;
const REST = { pressure: 1, density: 1 };
const EAR_ROW = 32;

const shared = /* wgsl */ `
const N: i32 = ${N};
const A: i32 = ${AIR};
const AT: i32 = ${AIR_AT};
const P0: f32 = ${REST.pressure.toFixed(1)};
const GAMMA: f32 = 1.4;
struct Params { count: u32, perCell: f32 }
struct Mat { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f }
struct Particle { pv: vec4f, C: vec4f, volume: f32, heat: f32, burned: f32, tag: u32 }
struct Globals { time: f32, dt: f32, level: f32, chain: f32, made: f32, stopAt: f32, done: u32, step: u32 }
fn pressureOf(q: vec4f) -> f32 { return (GAMMA - 1.0) * (q.w - 0.5 * dot(q.yz, q.yz) / q.x); }
`;

/** Adds up weight, heat and smoke in each air cell. Whole numbers again, so replays match. */
const matterWGSL = shared + /* wgsl */ `
@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<uniform> mats: array<Mat, ${MAT_SLOTS}>;
@group(0) @binding(2) var<storage, read> particles: array<Particle>;
@group(0) @binding(3) var<storage, read> G: Globals;
@group(0) @binding(4) var<storage, read_write> soup: array<atomic<i32>>;
@group(0) @binding(5) var<storage, read_write> sums: array<atomic<u32>, 8>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.count || G.done == 1u) { return; }
  let p = particles[gid.x];
  if ((p.tag & 256u) != 0u) { return; }
  let id = p.tag & 255u;
  let mass = mats[id].a.x / P.perCell;
  let smoke = select(select(0.15 * smoothstep(20.0, 200.0, p.heat), select(0.0, 0.35, id == 26u || id == 27u), id > 7u), 1.0, id == 4u) * p.burned;
  atomicAdd(&sums[0], u32(mass * p.heat * 16.0));
  if (id == 4u) { atomicAdd(&sums[1], u32(mass * p.burned * 256.0)); }
  atomicMax(&sums[2], u32(p.heat * 16.0));
  atomicAdd(&sums[3], u32(min(mass * dot(p.pv.zw, p.pv.zw), 4000.0) * 16.0));
  let c = vec2i(p.pv.xy) - AT;
  if (any(c < vec2i(0)) || any(c >= vec2i(A))) { return; }
  let i = (c.y * A + c.x) * 3;
  atomicAdd(&soup[i], i32(mass * 65536.0));
  atomicAdd(&soup[i + 1], i32(mass * p.heat * 1024.0));
  atomicAdd(&soup[i + 2], i32(mass * smoke * 65536.0));
}
`;

/**
 * One step of a gas with shocks (second-order, HLL fluxes), dragged and heated
 * by the materials. gas = (density, momentum, energy). dust = (smoke in the
 * air, dust in the air, heat in the plate, how scoured the plate is).
 */
const airWGSL = shared + /* wgsl */ `
@group(0) @binding(0) var<storage, read> G: Globals;
@group(0) @binding(1) var<storage, read> flow: array<vec2f>;
@group(0) @binding(2) var<storage, read_write> soup: array<atomic<i32>>;
@group(0) @binding(3) var<storage, read> gas: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> gasNext: array<vec4f>;
@group(0) @binding(5) var<storage, read> dust: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> dustNext: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> matter: array<vec4f>;

fn at(x: i32, y: i32) -> i32 { return clamp(y, 0, A - 1) * A + clamp(x, 0, A - 1); }
fn prim(i: i32) -> vec4f {
  let q = gas[i];
  return vec4f(q.x, q.yz / q.x, max(pressureOf(q), 0.02));
}
fn slope(a: vec4f, b: vec4f, c: vec4f) -> vec4f {
  let l = b - a;
  let r = c - b;
  return select(vec4f(0.0), select(r, l, abs(l) < abs(r)), l * r > vec4f(0.0));
}
fn whole(w: vec4f) -> vec4f {
  return vec4f(w.x, w.x * w.yz, w.w / (GAMMA - 1.0) + 0.5 * w.x * dot(w.yz, w.yz));
}
/** Flow of everything through a face, with x pointing across it. */
fn cross(l: vec4f, r: vec4f) -> vec4f {
  let cl = sqrt(GAMMA * l.w / l.x);
  let cr = sqrt(GAMMA * r.w / r.x);
  let sl = min(min(l.y - cl, r.y - cr), 0.0);
  let sr = max(max(l.y + cl, r.y + cr), 0.0);
  let ql = whole(l);
  let qr = whole(r);
  let fl = ql * l.y + vec4f(0.0, l.w, 0.0, l.w * l.y);
  let fr = qr * r.y + vec4f(0.0, r.w, 0.0, r.w * r.y);
  return (sr * fl - sl * fr + sl * sr * (qr - ql)) / max(sr - sl, 1e-5);
}
fn both(a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f) -> vec4f {
  let s0 = 0.5 * slope(a, b, c);
  let s1 = 0.5 * slope(b, c, d);
  let s2 = 0.5 * slope(c, d, e);
  return cross(c + s1, d - s2) - cross(b + s0, c - s1);
}
fn turn(w: vec4f) -> vec4f { return w.xzyw; }
fn dustAt(p: vec2f) -> vec4f {
  let q = clamp(p, vec2f(0.0), vec2f(f32(A) - 1.001));
  let b = vec2i(q);
  let f = q - vec2f(b);
  let i = b.y * A + b.x;
  return mix(mix(dust[i], dust[i + 1], f.x), mix(dust[i + A], dust[i + A + 1], f.x), f.y);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let x = i32(gid.x);
  let y = i32(gid.y);
  let i = y * A + x;
  // After the end, copy, so both halves hold the last state.
  if (G.done == 1u) { gasNext[i] = gas[i]; dustNext[i] = dust[i]; return; }
  let dt = G.dt;
  let c = prim(i);
  var q = gas[i]
    - dt * both(prim(at(x - 2, y)), prim(at(x - 1, y)), c, prim(at(x + 1, y)), prim(at(x + 2, y)))
    - dt * both(turn(prim(at(x, y - 2))), turn(prim(at(x, y - 1))), turn(c), turn(prim(at(x, y + 1))), turn(prim(at(x, y + 2)))).xzyw;

  let mass = f32(atomicExchange(&soup[i * 3], 0)) / 65536.0;
  let heat = f32(atomicExchange(&soup[i * 3 + 1], 0)) / 1024.0;
  let smoke = f32(atomicExchange(&soup[i * 3 + 2], 0)) / 65536.0;
  matter[i] = vec4f(mass, heat, smoke, 0.0);

  // The materials drag the air along with them, and warm it.
  var rho = clamp(q.x, 0.04, 12.0);
  var v = q.yz / max(q.x, 0.04);
  var p = max((GAMMA - 1.0) * (q.w - 0.5 * dot(v, v) * rho), 0.02);
  let grip = 1.0 - exp(-dt * 6.0 * min(mass, 4.0));
  v = mix(v, flow[(y + AT) * N + x + AT], grip);
  p += (1.0 - exp(-dt * 0.8)) * min(heat, 400.0) * 0.12;
  // Air far from its resting state drifts back, a little faster where it is thin.
  p = clamp(p, 0.02, 900.0);
  let top = 0.45 / dt;
  let quick = length(v) + sqrt(GAMMA * p / rho);
  if (quick > top) { let k = top / quick; v *= k; p *= k * k; }
  gasNext[i] = whole(vec4f(rho, v, p));

  // Smoke and dust ride on the wind. Dust lies on the plate until the wind lifts it.
  var d = dust[i];
  let ride = dustAt(vec2f(f32(x), f32(y)) - dt * v);
  let warm = max(p / rho - 1.3, 0.0);
  let lift = clamp(dt * 0.35 * max(length(v) * min(rho, 2.0) - 0.35, 0.0), 0.0, 1.0) * (1.0 - d.w);
  d.x = clamp(ride.x * exp(-dt * 0.02) + dt * 0.35 * smoke, 0.0, 6.0);
  d.y = clamp(ride.y * exp(-dt * 0.03) + lift, 0.0, 6.0);
  d.z = clamp(d.z + dt * (0.02 * min(warm, 60.0) + 0.01 * min(heat, 400.0)) - dt * 0.035 * d.z, 0.0, 12.0);
  d.w += lift;
  dustNext[i] = d;
}
`;

/** Four microphones near the edges, and a few sums, written down once per step. */
const earWGSL = shared + /* wgsl */ `
@group(0) @binding(0) var<storage, read> G: Globals;
@group(0) @binding(1) var<storage, read> gas: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> sums: array<atomic<u32>, 8>;
@group(0) @binding(3) var<storage, read_write> ears: array<vec4f>;

fn hear(x: i32, y: i32) -> f32 {
  var p = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) { p += pressureOf(gas[(y + j) * A + x + i]); } }
  return p / 9.0 - P0;
}

@compute @workgroup_size(1)
fn main() {
  if (G.done == 1u) { return; }
  let mid = A / 2;
  let far = 88;
  let row = G.step % ${MAX_STEPS}u * 2u;
  ears[row] = vec4f(hear(mid + far, mid), hear(mid, mid + far), hear(mid - far - 1, mid), hear(mid, mid - far - 1));
  ears[row + 1u] = vec4f(
    f32(atomicExchange(&sums[0], 0u)) / 16.0,
    f32(atomicExchange(&sums[1], 0u)) / 256.0,
    f32(atomicExchange(&sums[2], 0u)) / 16.0,
    f32(atomicExchange(&sums[3], 0u)) / 16.0,
  );
}
`;

/** What the microphones and the light meter read in one step. */
export interface Ear {
  /** Air pressure above rest at the right, bottom, left and top. */
  east: number; south: number; west: number; north: number;
  /** All the heat in the materials. */
  heat: number;
  /** Weight of charge burned so far. */
  charge: number;
  hottest: number;
  motion: number;
}
/** A step with everything known about it. */
export type Moment = Reading & Ear;

export class Air {
  readonly buf: Record<string, GPUBuffer> = {};
  private turn = 0;
  private groups!: { matter: GPUBindGroup; air: [GPUBindGroup, GPUBindGroup]; ear: [GPUBindGroup, GPUBindGroup] };
  private pipes!: { matter: GPUComputePipeline; air: GPUComputePipeline; ear: GPUComputePipeline };

  private constructor(private sim: Simulator) {}

  static async create(sim: Simulator): Promise<Air> {
    const air = new Air(sim);
    const d = sim.device;
    const { STORAGE, COPY_DST, COPY_SRC } = GPUBufferUsage;
    const make = (label: string, size: number) => { air.buf[label] = d.createBuffer({ label, size, usage: STORAGE | COPY_DST | COPY_SRC }); };
    const cells = AIR * AIR;
    make('soup', cells * 12);
    make('sums', 32);
    for (const name of ['gas0', 'gas1', 'dust0', 'dust1', 'matter']) make(name, cells * 16);
    make('ears', MAX_STEPS * EAR_ROW);
    const pipe = (label: string, code: string) => d.createComputePipelineAsync({
      label, layout: 'auto', compute: { module: d.createShaderModule({ label, code }), entryPoint: 'main' },
    });
    const [matter, wind, ear] = await Promise.all([pipe('matter', matterWGSL), pipe('air', airWGSL), pipe('ear', earWGSL)]);
    air.pipes = { matter, air: wind, ear };
    const { buf } = air;
    const of = sim.buffers;
    const group = (p: GPUComputePipeline, ...buffers: GPUBuffer[]) => d.createBindGroup({
      layout: p.getBindGroupLayout(0), entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    const step = (a: 0 | 1) => group(wind, of.globals, of.flow, buf.soup, buf[`gas${a}`], buf[`gas${1 - a}`], buf[`dust${a}`], buf[`dust${1 - a}`], buf.matter);
    air.groups = {
      matter: group(matter, of.params, of.mats, of.particles, of.globals, buf.soup, buf.sums),
      air: [step(0), step(1)],
      ear: [group(ear, of.globals, buf.gas1, buf.sums, buf.ears), group(ear, of.globals, buf.gas0, buf.sums, buf.ears)],
    };
    air.reset();
    return air;
  }

  /** Still, clean air. */
  reset() {
    const q = this.sim.device.queue;
    const still = new Float32Array(AIR * AIR * 4);
    for (let i = 0; i < still.length; i += 4) { still[i] = REST.density; still[i + 3] = REST.pressure / 0.4; }
    const none = new Float32Array(AIR * AIR * 4);
    for (const i of [0, 1]) { q.writeBuffer(this.buf[`gas${i}`], 0, still); q.writeBuffer(this.buf[`dust${i}`], 0, none); }
    q.writeBuffer(this.buf.soup, 0, new Int32Array(AIR * AIR * 3));
    q.writeBuffer(this.buf.sums, 0, new Uint32Array(8));
    q.writeBuffer(this.buf.matter, 0, none);
    this.turn = 0;
  }

  /** Runs inside each step of a shot. */
  follow = (pass: GPUComputePassEncoder) => {
    const { pipes, groups, turn } = this;
    const count = Math.ceil(this.sim.particleCount / 64);
    if (!count) return;
    pass.setPipeline(pipes.matter);
    pass.setBindGroup(0, groups.matter);
    pass.dispatchWorkgroups(count);
    pass.setPipeline(pipes.air);
    pass.setBindGroup(0, groups.air[turn]);
    pass.dispatchWorkgroups(AIR / 8, AIR / 8);
    pass.setPipeline(pipes.ear);
    pass.setBindGroup(0, groups.ear[turn]);
    pass.dispatchWorkgroups(1);
    this.turn = 1 - turn;
  };

  /** Which half holds the state after the last step. The other holds the step before. */
  get latest() { return this.turn as 0 | 1; }

  /** What carries over between steps, as copied from and as restored to. */
  stateBuffers(): { buffer: GPUBuffer; size: number; also: GPUBuffer }[] {
    const { buf, turn } = this;
    return ['gas', 'dust'].map((name) => ({ buffer: buf[`${name}${turn}`], also: buf[`${name}${1 - turn}`], size: buf.gas0.size }));
  }

  /** What was heard from one step to another, or up to where the log starts over. */
  async listen(from: number, to: number): Promise<Ear[]> {
    if (to <= from) return [];
    const row = from % MAX_STEPS;
    const raw = new Float32Array(await this.sim.readBuffer(this.buf.ears, Math.min(to - from, MAX_STEPS - row) * EAR_ROW, row * EAR_ROW));
    const out: Ear[] = [];
    for (let o = 0; o < raw.length; o += 8) {
      const [east, south, west, north, heat, charge, hottest, motion] = raw.subarray(o, o + 8);
      out.push({ east, south, west, north, heat, charge, hottest, motion });
    }
    return out;
  }

  destroy() { for (const b of Object.values(this.buf)) b.destroy(); }
}
