import { MAT_SLOTS } from './materials';
import { LAYERS } from './pieces';

/**
 * The simulation, in WGSL. One step is:
 *   scatter  particles push their weight and motion onto the grid
 *   grid     the grid turns that into velocities
 *   gather   particles read velocities back, move, heat up and burn
 *   prepare, sweepRed, sweepBlack, tally   the chain reaction spreads on a coarser grid
 *   ripple, settle   the hum moves on (only in designs with a material from the hum set)
 *   scatter, grid and gather keep one velocity for each layer of pieces with the deep rules, so pieces can slide and part
 *   weave, brew, thread   the deep rules, in deep-shaders.ts (only in designs that use them)
 *   control  picks the next time step and logs one row of readings
 *
 * All sums over particles use whole numbers. Whole-number addition gives the
 * same total in any order, so repeat runs on one device match exactly.
 */
export const N = 256;
export const M = 128;
/** Longest shot that ends by itself, and how many rows of readings wait to be fetched at once. */
export const MAX_STEPS = 6000;
export const SWEEPS = 6;
/** Totals gathered each step, and vec4f per logged step. */
export const TALLIES = 68;
export const LOG_VECS = 16;
/** Angle the bells' beat turns through per unit of time. */
export const BEAT = 2;

export const common = /* wgsl */ `
const N: i32 = ${N};
const M: i32 = ${M};
const MAX_STEPS: u32 = ${MAX_STEPS}u;
const FIX: f32 = 262144.0;
const COARSE_FIX: f32 = 1048576.0;
const DEAD: u32 = 256u;
const HUM_SPEED: f32 = 4.0;
const HUM_HEAT: f32 = 0.05;
const SING: f32 = 7.0;
const PULL: f32 = 0.001;
const LANTERN_HOT: f32 = 0.5;
const SMOULDER: f32 = 0.2;
const SMOULDER_HOT: f32 = 0.55;
const SMOULDER_TIME: f32 = 150.0;
const LAYERS: i32 = ${LAYERS};
const BEAT: f32 = ${BEAT}.0;

struct Params {
  count: u32,
  perCell: f32,
  coreCount: f32,
  fuelCount: f32,
  dtMax: f32,
  chainTime: f32,
  startLevel: f32,
  endTime: f32,
  burstTime: f32,
  hold: f32,
  cooling: f32,
  deep: f32,
}
struct Mat { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f }
struct Particle { pv: vec4f, C: vec4f, volume: f32, heat: f32, burned: f32, tag: u32 }
// One coarse cell of the hum: height, speed and smoothed loudness. Then how warm the material there is.
struct Hum { u: f32, v: f32, loud: f32, warm: f32 }
struct Globals {
  time: f32, dt: f32, level: f32, chain: f32,
  made: f32, stopAt: f32, done: u32, step: u32,
  // Balance point of all the lodestone still holding on, and how much of it there is.
  middle: vec2f, holding: f32,
  // How much fuel had burned a step ago.
  lastFuel: f32,
}

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<uniform> mats: array<Mat, ${MAT_SLOTS}>;
`;

export const helpers = /* wgsl */ `
fn weights(fx: vec2f) -> array<vec2f, 3> {
  let a = 1.5 - fx;
  let b = fx - 1.0;
  let c = fx - 0.5;
  return array<vec2f, 3>(0.5 * a * a, 0.75 - b * b, 0.5 * c * c);
}
// Which layer of the grid a piece moves on.
fn layerOf(tag: u32) -> i32 { return i32((tag >> 9u) & 3u); }
// How awake a core or fuel is. The older two, and everything else, always are.
fn awake(tag: u32) -> f32 { return f32(tag >> 16u) / 65535.0; }
// Material constants, by the names used in materials.ts.
fn density(id: u32) -> f32 { return mats[id].a.x; }
fn squeeze(id: u32, volume: f32) -> f32 {
  // No pull when stretched: loose material simply drifts apart.
  if (volume >= 1.0) { return 0.0; }
  let h = mats[id].a.z;
  return mats[id].a.y / h * (pow(volume, -h) - 1.0);
}
`;

/** Stirring a thick piece about costs effort. This is the share of the motion within it that is lost this step. */
const thick = /* wgsl */ `
fn drag(id: u32, turned: f32, volume: f32, dt: f32) -> f32 {
  let kind = mats[id].c.w;
  if (kind == 0.0) { return 0.0; }
  return 1.0 - exp(-8.0 * dt * volume * mix(mats[id].e.z, mats[id].e.w, turned) / density(id));
}
`;

/** `deep` holds the declarations and the extra push of the deep rules, when a design uses them. */
export const scatter = (hum: boolean, deep?: { types: string; push: string }) => common + helpers + (hum ? thick : '') + (deep ? `${deep.types}
@group(0) @binding(16) var<storage, read> strain: array<vec4f>;
` : '') + /* wgsl */ `
@group(0) @binding(2) var<storage, read> particles: array<Particle>;
@group(0) @binding(3) var<storage, read_write> nodes: array<atomic<i32>>;
@group(0) @binding(4) var<storage, read> G: Globals;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.count || G.done == 1u) { return; }
  let p = particles[gid.x];
  if ((p.tag & DEAD) != 0u) { return; }
  let id = p.tag & 255u;
  let rho0 = density(id);
  let mass = rho0 / P.perCell;
  let rho = rho0 / p.volume;
  let solid = select(1.0, 1.0 - p.burned, id == 4u);
  var pressure = squeeze(id, p.volume${deep ? ' / size(id, p.burned)' : ''}) * solid + mats[id].a.w * rho * p.heat;
  // Extra resistance while being squeezed fast keeps shock fronts smooth.
  let spread = p.C.x + p.C.w;
  if (spread < 0.0) {
    let stiff = mats[id].a.y * pow(min(p.volume, 1.0), -mats[id].a.z) / rho0;
    let sound = sqrt(stiff + mats[id].a.w * (mats[id].a.w + 1.0) * p.heat);
    pressure += rho * (1.5 * spread * spread - 0.5 * sound * spread);
  }
  let push = 4.0 * G.dt * (p.volume / P.perCell) * pressure;
${deep ? deep.push : ''}  let affine = mat2x2f(
    vec2f(mass * p.C.x + push, mass * p.C.y),
    vec2f(mass * p.C.z, mass * p.C.w + push),
  )${hum ? ` - mass * drag(id, p.burned, p.volume, G.dt)
    * mat2x2f(p.C.x, 0.5 * (p.C.y + p.C.z), 0.5 * (p.C.y + p.C.z), p.C.w)` : ''}${deep ? ' + whole' : ''};
  let base = vec2i(p.pv.xy - 0.5);
  let fx = p.pv.xy - vec2f(base);
  let w = weights(fx);
  let momentum = mass * p.pv.zw;
${deep ? '  let steep = array<vec2f, 3>(fx - 1.5, 2.0 - 2.0 * fx, fx - 0.5);\n' : ''}  for (var i = 0; i < 3; i++) {
    for (var j = 0; j < 3; j++) {
      let weight = w[i].x * w[j].y;
      let offset = vec2f(f32(i), f32(j)) - fx;
      let q = weight * (momentum + affine * offset);
      let n = ((base.y + j) * N + base.x + i) * ${deep ? '5 * LAYERS + 5 * layerOf(p.tag)' : '3'};
      atomicAdd(&nodes[n], i32(round(q.x * FIX)));
      atomicAdd(&nodes[n + 1], i32(round(q.y * FIX)));
      atomicAdd(&nodes[n + 2], i32(round(weight * mass * FIX)));
${deep ? `      // Which way this piece gets thicker, so the grid knows which way its surface faces.
      let slope = vec2f(steep[i].x * w[j].y, w[i].x * steep[j].y) * mass * FIX;
      atomicAdd(&nodes[n + 3], i32(round(slope.x)));
      atomicAdd(&nodes[n + 4], i32(round(slope.y)));
` : ''}    }
  }
}
`;

export const scatterWGSL = scatter(false);
export const scatterHumWGSL = scatter(true);

export const gridWGSL = common + /* wgsl */ `
@group(0) @binding(3) var<storage, read_write> nodes: array<atomic<i32>>;
@group(0) @binding(5) var<storage, read_write> flow: array<vec2f>;
@group(0) @binding(4) var<storage, read> G: Globals;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let i = gid.y * u32(N) + gid.x;
  let mx = f32(atomicExchange(&nodes[i * 3u], 0));
  let my = f32(atomicExchange(&nodes[i * 3u + 1u], 0));
  let m = f32(atomicExchange(&nodes[i * 3u + 2u], 0));
  var v = vec2f(0.0);
  if (m > 8.0) {
    v = vec2f(mx, my) / m;
    let speed = length(v);
    let limit = 0.6 / G.dt;
    if (speed > limit) { v *= limit / speed; }
  }
  flow[i] = v;
}
`;

const gather = (hum: boolean, deep = false) => common + helpers + (hum ? thick : '') + /* wgsl */ `
@group(0) @binding(2) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(5) var<storage, read> flow: array<vec2f>;
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(6) var<storage, read_write> coarse: array<atomic<i32>>;
@group(0) @binding(7) var<storage, read> phi: array<f32>;
@group(0) @binding(8) var<storage, read_write> tally: array<atomic<u32>, ${TALLIES}>;

${hum ? `
@group(0) @binding(12) var<storage, read_write> stir: array<atomic<i32>>;
@group(0) @binding(13) var<storage, read> hum: array<Hum>;
// Loudness and warmth at a place.
fn listen(pos: vec2f) -> vec2f {
  let q = clamp(pos * 0.5 - 0.5, vec2f(0.0), vec2f(f32(M) - 1.001));
  let b = vec2i(q);
  let f = q - vec2f(b);
  let i = b.y * M + b.x;
  let a = hum[i]; let b1 = hum[i + 1]; let c = hum[i + M]; let d = hum[i + M + 1];
  return mix(mix(vec2f(a.loud, a.warm), vec2f(b1.loud, b1.warm), f.x), mix(vec2f(c.loud, c.warm), vec2f(d.loud, d.warm), f.x), f.y);
}
` : ''}
fn sampleChain(pos: vec2f) -> f32 {
  let q = clamp(pos * 0.5 - 0.5, vec2f(0.0), vec2f(f32(M) - 1.001));
  let b = vec2i(q);
  let f = q - vec2f(b);
  let i = b.y * M + b.x;
  return mix(mix(phi[i], phi[i + 1], f.x), mix(phi[i + M], phi[i + M + 1], f.x), f.y);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.count || G.done == 1u) { return; }
  var p = particles[gid.x];
  let id = p.tag & 255u;
  if ((p.tag & DEAD) == 0u) {
    let dt = G.dt;
    let rho0 = density(id);
    let base = vec2i(p.pv.xy - 0.5);
    let fx = p.pv.xy - vec2f(base);
    let w = weights(fx);
    var v = vec2f(0.0);
    var C = vec4f(0.0);${deep ? '\n    var packed = 0.0;' : ''}
    for (var i = 0; i < 3; i++) {
      for (var j = 0; j < 3; j++) {
        ${deep ? 'packed += w[i].x * w[j].y * flow[(base.y + j) * N + base.x + i + (1 + LAYERS + layerOf(p.tag)) * N * N].x;' : ''}
        let g = w[i].x * w[j].y * flow[(base.y + j) * N + base.x + i${deep ? ' + (1 + layerOf(p.tag)) * N * N' : ''}];
        let offset = vec2f(f32(i), f32(j)) - fx;
        v += g;
        C += 4.0 * vec4f(g * offset.x, g * offset.y);
      }
    }
    // P.hold is 1 while designing: chain readings run but nothing moves.
    if (P.hold == 0.0) {
      let spread = C.x + C.w;
      let before = p.volume;
      p.volume = clamp(before * clamp(1.0 + dt * spread, 0.6, 1.4), 0.07, 400.0);
      let change = p.volume - before;
      // Heat falls as material expands and rises as it is squeezed.
      p.heat *= pow(p.volume / before, -mats[id].a.w);
      if (spread < 0.0) {
        let stiff = mats[id].a.y * pow(min(before, 1.0), -mats[id].a.z) / rho0;
        let sound = sqrt(stiff + mats[id].a.w * (mats[id].a.w + 1.0) * p.heat);
        let q = (1.5 * spread * spread - 0.5 * sound * spread) / before;
        p.heat += q * max(-change, 0.0);
      }
      let was = p.burned;
${hum ? `
      let around = listen(p.pv.xy);
      let loud = around.x;
      // Heat creeps toward whatever is next to it, faster in some materials than in others.
      p.heat += (around.y - p.heat) * (1.0 - exp(-dt * mats[id].g.w${deep ? ' * select(1.0, 0.05, id < 3u)' : ''}));
      let kind = u32(mats[id].c.w);
      // Whatever is soaked up from the hum, or lost to thickness, becomes heat.
      p.heat += dt * HUM_HEAT * mats[id].f.y * loud;
      if (kind != 0u) {
        let k = drag(id, was, before, dt);
        let shear = 0.5 * (C.y + C.z);
        p.heat += 0.125 * k * (2.0 - k) * (C.x * C.x + C.w * C.w + 2.0 * shear * shear);
        let d = mats[id].d;
        let stirred = p.heat * mats[id].e.x + loud * mats[id].e.y;
        let want = smoothstep(d.x - d.y, d.x + d.y, stirred);
        if (kind == 1u) {
          p.burned = mix(was, want, 1.0 - exp(-dt * d.z));
        } else if (kind == 2u) {
          p.burned = max(was, mix(was, want, 1.0 - exp(-dt * d.z)));
        } else if (kind == 3u) {
          let struck = max(-change, 0.0) / before * d.z;
          p.burned = (1.0 - (1.0 - was) * exp(-struck)) * exp(-dt * mix(0.05, 1.0, want));
${deep ? `        } else if (kind == 5u) {
          let up = mix(awake(p.tag), want, 1.0 - exp(-dt * d.z));
          p.tag = (p.tag & 0xffffu) | (u32(round(up * 65535.0)) << 16u);
` : ''}        } else {
          let hot = smoothstep(LANTERN_HOT, 2.0 * LANTERN_HOT, p.heat);
          p.burned = min(was + dt * d.z * want, 1.0) * exp(-dt * hot);
        }
        // Twice as far from the middle means twice the pull, so every piece gets there together.
        if (id == 15u && G.holding > 0.0) { v += dt * PULL * (1.0 - was) * (G.middle - p.pv.xy); }
      }
` : ''}
      if (id == 4u) {
        let ticks = p.tag >> 16u;
        if (ticks != 65535u) {
          p.burned = max(was, clamp((G.time - f32(ticks) / 32.0) / 2.5, 0.0, 1.0));
        }
      } else if (id == 1u) {
        let rate = exp(min(G.level, 12.0)) * sampleChain(p.pv.xy);
        p.burned = 1.0 - (1.0 - was) * exp(-min(rate * dt, 4.0));
      } else if (id == 5u) {
        let hot = p.heat * p.heat;
        let rate = 1.1 / p.volume * hot / (hot + 1600.0) * smoothstep(3.0, 9.0, p.heat);
        p.burned = 1.0 - (1.0 - was) * exp(-min(rate * dt, 4.0));
${deep ? `      } else if (mats[id].h.x == 1.0) {
        let rate = exp(min(G.level, 12.0)) * sampleChain(p.pv.xy) * mix(mats[id].h.y, 1.0, awake(p.tag));
        p.burned = 1.0 - (1.0 - was) * exp(-min(rate * dt, 4.0));
      } else if (mats[id].h.x == 2.0) {
        let warm = p.heat / mix(mats[id].h.y, mats[id].h.z, awake(p.tag));
        let rate = mats[id].i.x * pow(p.volume, -mats[id].i.y) * warm * warm / (warm * warm + 1600.0) * smoothstep(3.0, 9.0, warm);
        p.burned = 1.0 - (1.0 - was) * exp(-min(rate * dt, 4.0));
` : ''}      }
      p.heat = clamp(p.heat + (p.burned - was) * mats[id].b.x, 0.0, 3000.0);
      // Spent charge cools quickly, so its push only adds up if it arrives together.
${deep ? `      // With the deep rules, spent charge only cools once it has room to spread. While it is shut in it goes on making hot gas.
      if (id == 4u) {
        // Gas shut in a chamber fills it evenly, so its size follows from how tightly it is packed.
        let seen = rho0 / max(packed, 0.001);
        let sure = (1.0 - smoothstep(3.0, 6.0, seen)) * p.burned * (1.0 - exp(-dt * 2.0));
        let real = mix(p.volume, seen, sure);
        p.heat *= pow(real / p.volume, -mats[id].a.w);
        p.volume = real;
        let room = smoothstep(2.0, 6.0, p.volume);
        let since = G.time - f32(p.tag >> 16u) / 32.0;
        p.heat += dt * SMOULDER * p.burned * (1.0 - room) * exp(-max(since, 0.0) / SMOULDER_TIME) * max(1.0 - p.heat / SMOULDER_HOT, 0.0);
        p.heat *= exp(-dt * P.cooling * p.burned * room);
      }
` : `      if (id == 4u) { p.heat *= exp(-dt * P.cooling * p.burned); }
`}      let next = p.pv.xy + dt * v;
      p.pv = vec4f(next, v);
      p.C = C;
      if (any(next < vec2f(3.0)) || any(next > vec2f(f32(N) - 4.0)) ) { p.tag |= DEAD; }
      particles[gid.x] = p;
    }
  }

  ${deep ? `let chains = id == 1u || mats[id].h.x == 1.0;
  if (chains) { atomicAdd(&tally[1], u32(round(p.burned * mats[id].h.w * 4096.0))); }
  if (id == 5u || mats[id].h.x == 2.0) { atomicAdd(&tally[2], u32(round(p.burned * mats[id].h.w * 4096.0))); }`
  : `let chains = id == 1u;
  if (chains) { atomicAdd(&tally[1], u32(round(p.burned * 4096.0))); }
  if (id == 5u) { atomicAdd(&tally[2], u32(round(p.burned * 4096.0))); }`}
  ${hum ? 'if (id >= 8u && id < 16u) { atomicAdd(&tally[id + 2u], u32(round(p.burned * 4096.0))); }' : ''}
  if ((p.tag & DEAD) != 0u) { return; }

  let sound = sqrt(mats[id].a.y * pow(min(p.volume, 1.0), -mats[id].a.z) / density(id)
    + mats[id].a.w * (mats[id].a.w + 1.0) * p.heat);
  atomicMax(&tally[0], u32((length(p.pv.zw) + sound) * 1024.0));
  if (chains) {
    atomicAdd(&tally[3], u32(round(256.0 / p.volume)));
    atomicMax(&tally[4], u32(1024.0 / p.volume));
    atomicAdd(&tally[5], u32(round(p.pv.x * 16.0)));
    atomicAdd(&tally[6], u32(round(p.pv.y * 16.0)));
    atomicAdd(&tally[7], 1u);
  }

  // Lay down what this particle does to the chain reaction, per coarse cell.
  let mass = density(id) / P.perCell * 0.25;
  let part = vec3f(mats[id].b.y * (1.0 - p.burned) * mix(mats[id].h.y, 1.0, awake(p.tag)), mats[id].b.z${hum ? ' * mix(1.0, mats[id].d.w, p.burned)' : ''}, mats[id].b.w) * mass;
  ${hum ? `// The same for the hum: slowing, soaking up and singing.
  let live = vec3f(mix(mats[id].f.x, mats[id].f.w, p.burned * p.burned), mats[id].f.y, mats[id].f.z * p.burned) * (0.25 / P.perCell);
  let carry = mats[id].g.w * mass * vec2f(min(p.heat, 100.0 / max(mats[id].g.w, 0.001)), 1.0);
  if (id == 15u) {
    let held = 64.0 * (1.0 - p.burned);
    atomicAdd(&tally[20], u32(round(p.pv.x * held)));
    atomicAdd(&tally[21], u32(round(p.pv.y * held)));
    atomicAdd(&tally[22], u32(round(held)));
  }
  if (id == 14u) { atomicAdd(&tally[18], u32(round(min(listen(p.pv.xy).x, 20.0) * 256.0))); }` : ''}
  let q = p.pv.xy * 0.5 - 0.5;
  let b = vec2i(floor(q));
  let f = q - vec2f(b);
  for (var i = 0; i < 2; i++) {
    for (var j = 0; j < 2; j++) {
      let c = b + vec2i(i, j);
      if (any(c < vec2i(0)) || any(c >= vec2i(M))) { continue; }
      let w = select(1.0 - f.x, f.x, i == 1) * select(1.0 - f.y, f.y, j == 1);
      let n = (c.y * M + c.x) * 3;
      atomicAdd(&coarse[n], i32(round(part.x * w * COARSE_FIX)));
      atomicAdd(&coarse[n + 1], i32(round(part.y * w * COARSE_FIX)));
      atomicAdd(&coarse[n + 2], i32(round(part.z * w * COARSE_FIX)));
      ${hum ? `let s = (c.y * M + c.x) * 5;
      atomicAdd(&stir[s], i32(round(live.x * w * COARSE_FIX)));
      atomicAdd(&stir[s + 1], i32(round(live.y * w * COARSE_FIX)));
      atomicAdd(&stir[s + 2], i32(round(live.z * w * COARSE_FIX)));
      atomicAdd(&stir[s + 3], i32(round(carry.x * w * 65536.0)));
      atomicAdd(&stir[s + 4], i32(round(carry.y * w * 65536.0)));` : ''}
    }
  }
}
`;

export const gatherWGSL = gather(false);
export const gatherHumWGSL = gather(true);
export const gatherDeepWGSL = gather(true, true);

/**
 * The hum is a plain wave on the coarse grid: each cell is tugged toward the
 * height of its neighbours. Bells drive it up and down on one shared beat.
 */
export const rippleWGSL = common + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(12) var<storage, read_write> stir: array<atomic<i32>>;
@group(0) @binding(13) var<storage, read_write> hum: array<Hum>;

fn at(x: i32, y: i32) -> f32 {
  if (x < 0 || y < 0 || x >= M || y >= M) { return 0.0; }
  return hum[y * M + x].u;
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let x = i32(gid.x);
  let y = i32(gid.y);
  let i = y * M + x;
  let slow = f32(atomicExchange(&stir[i * 5], 0)) / COARSE_FIX;
  let muffle = f32(atomicExchange(&stir[i * 5 + 1], 0)) / COARSE_FIX;
  let sing = f32(atomicExchange(&stir[i * 5 + 2], 0)) / COARSE_FIX;
  let heat = f32(atomicExchange(&stir[i * 5 + 3], 0));
  let carriers = f32(atomicExchange(&stir[i * 5 + 4], 0));
  hum[i].warm = heat / max(carriers, 1.0);
  let around = at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1);
  let speed = 0.5 * HUM_SPEED / (1.0 + slow);
  // The rim of the board swallows the hum, so nothing comes back from the edge.
  let rim = 1.0 - smoothstep(0.0, 10.0, f32(min(min(x, y), min(M - 1 - x, M - 1 - y))));
  let tug = speed * speed * (around - 4.0 * hum[i].u) + SING * sing * sin(BEAT * G.time);
  hum[i].v = (hum[i].v + G.dt * tug) * exp(-G.dt * (muffle + 0.004 + rim));
}
`;

export const settleWGSL = common + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(8) var<storage, read_write> tally: array<atomic<u32>, ${TALLIES}>;
@group(0) @binding(13) var<storage, read_write> hum: array<Hum>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let i = gid.y * u32(M) + gid.x;
  hum[i].u += G.dt * hum[i].v;
  let swing = hum[i].v / BEAT;
  hum[i].loud = mix(hum[i].loud, 2.0 * swing * swing, 1.0 - exp(-G.dt / 2.5));
  atomicAdd(&tally[19], u32(round(min(hum[i].loud, 200.0) * 1024.0)));
}
`;

/**
 * With the deep rules each piece of core has a chain of its own. For every coarse cell:
 *   phi    how many chain particles are there
 *   own    (made last round, the piece's chain, the piece's level, 0)
 * A piece's chain is the most that any of its cells makes, passed from core cell to core cell.
 */
export const ownTypes = /* wgsl */ `
@group(0) @binding(20) var<storage, read_write> own: array<vec4f>;
const FADE: f32 = 0.998;
const NONE: f32 = -40.0;
`;

/** field = (spread rate, loss, make, source) for each coarse cell. */
const prepare = (deep: boolean) => common + (deep ? ownTypes : '') + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(6) var<storage, read_write> coarse: array<atomic<i32>>;
@group(0) @binding(7) var<storage, read> phi: array<f32>;
@group(0) @binding(8) var<storage, read_write> tally: array<atomic<u32>, ${TALLIES}>;
@group(0) @binding(9) var<storage, read_write> field: array<vec4f>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let i = gid.y * u32(M) + gid.x;
  let make = f32(atomicExchange(&coarse[i * 3u], 0)) / COARSE_FIX;
  let lose = f32(atomicExchange(&coarse[i * 3u + 1u], 0)) / COARSE_FIX;
  let bounce = f32(atomicExchange(&coarse[i * 3u + 2u], 0)) / COARSE_FIX;
  // Empty space leaks. Solid material in the way reduces that leak.
  let leak = 0.05 * exp(-6.0 * (bounce + lose));
  ${deep ? 'let source = make * clamp(own[i].x / max(own[i].y, 0.0001), 0.0, 1.0);' : 'let source = select(make, make * phi[i] / G.made, G.made > 0.0);'}
  field[i] = vec4f(1.0 / (3.0 * (bounce + lose + 0.04)), lose + leak + 0.0005, make, source);
  atomicAdd(&tally[8], u32(round(source * 268435456.0)));
}
`;

export const prepareWGSL = prepare(false);
export const prepareDeepWGSL = prepare(true);

const sweep = (colour: 0 | 1) => common + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(7) var<storage, read_write> phi: array<f32>;
@group(0) @binding(9) var<storage, read> field: array<vec4f>;

fn link(a: f32, b: f32) -> f32 { return 2.0 * a * b / (a + b); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let y = i32(gid.y);
  let x = i32(gid.x) * 2 + ((y + ${colour}) & 1);
  let i = y * M + x;
  let f = field[i];
  var total = 0.0;
  var sum = f.w;
  if (x > 0) { let d = link(f.x, field[i - 1].x); total += d; sum += d * phi[i - 1]; } else { total += f.x; }
  if (x < M - 1) { let d = link(f.x, field[i + 1].x); total += d; sum += d * phi[i + 1]; } else { total += f.x; }
  if (y > 0) { let d = link(f.x, field[i - M].x); total += d; sum += d * phi[i - M]; } else { total += f.x; }
  if (y < M - 1) { let d = link(f.x, field[i + M].x); total += d; sum += d * phi[i + M]; } else { total += f.x; }
  phi[i] = max(mix(phi[i], sum / (total + f.y), 1.6), 0.0);
}
`;
export const sweepRedWGSL = sweep(0);
export const sweepBlackWGSL = sweep(1);

/** The same settling, one piece at a time. Core that touches shares its chain and its level. */
const ownSweep = (colour: 0 | 1) => common + ownTypes + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(9) var<storage, read> field: array<vec4f>;

fn link(a: f32, b: f32) -> f32 { return 2.0 * a * b / (a + b); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let y = i32(gid.y);
  let x = i32(gid.x) * 2 + ((y + ${colour}) & 1);
  let i = y * M + x;
  let f = field[i];
  let me = own[i];
  let core = f.z > 0.002;
  var steps = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  var total = 0.0;
  var sum = f.w;
  var best = 0.0;
  var level = select(NONE, me.z, core);
  for (var k = 0; k < 4; k++) {
    let c = vec2i(x, y) + steps[k];
    if (any(c < vec2i(0)) || any(c >= vec2i(M))) { total += f.x; continue; }
    let j = c.y * M + c.x;
    let near = own[j];
    let d = link(f.x, field[j].x);
    total += d;
    sum += d * near.x;
    if (field[j].z > 0.002) {
      if (core) { best = max(best, near.y * FADE); }
      level = max(level, select(near.z - 0.05, near.z, core));
    } else if (!core) { level = max(level, near.z - 0.02); }
  }
  let here = max(mix(me.x, sum / (total + f.y), 1.5), 0.0);
  own[i] = vec4f(here, max(here, best), level, 0.0);
}
`;
export const ownRedWGSL = ownSweep(0);
export const ownBlackWGSL = ownSweep(1);

/** Each piece's level climbs or falls by its own chain. What the rest of the game reads is worked out from that. */
export const ownTallyWGSL = common + ownTypes + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(7) var<storage, read_write> phi: array<f32>;
@group(0) @binding(8) var<storage, read_write> tally: array<atomic<u32>, ${TALLIES}>;
@group(0) @binding(9) var<storage, read> field: array<vec4f>;
const BRIGHT: f32 = 0.085;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let i = gid.y * u32(M) + gid.x;
  var me = own[i];
  if (field[i].z > 0.002) {
    if (P.hold == 0.0) { me.z = clamp(me.z + G.dt * (me.y - 1.0) / P.chainTime, P.startLevel, 14.0); }
    own[i] = me;
    atomicMax(&tally[9], u32(me.y * 1048576.0));
    atomicMax(&tally[55], u32((me.z - P.startLevel) * 65536.0));
  }
  phi[i] = BRIGHT * min(me.x, 2.0) * exp(clamp(me.z - G.level, -60.0, 2.0));
}
`;

export const tallyWGSL = common + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(7) var<storage, read> phi: array<f32>;
@group(0) @binding(8) var<storage, read_write> tally: array<atomic<u32>, ${TALLIES}>;
@group(0) @binding(9) var<storage, read> field: array<vec4f>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let i = gid.y * u32(M) + gid.x;
  atomicAdd(&tally[9], u32(round(field[i].z * phi[i] * 268435456.0)));
}
`;

export const controlWGSL = common + /* wgsl */ `
@group(0) @binding(4) var<storage, read_write> G: Globals;
@group(0) @binding(8) var<storage, read_write> tally: array<atomic<u32>, ${TALLIES}>;
@group(0) @binding(10) var<storage, read_write> log: array<vec4f>;

fn take(i: u32) -> f32 { return f32(atomicExchange(&tally[i], 0u)); }

@compute @workgroup_size(1)
fn main() {
  if (mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let fastest = take(0u) / 1024.0;
  let coreBurned = take(1u) / 4096.0;
  let fuelBurned = take(2u) / 4096.0;
  let squeezed = take(3u) / 256.0;
  let peak = take(4u) / 1024.0;
  let cx = take(5u) / 16.0;
  let cy = take(6u) / 16.0;
  let alive = max(take(7u), 1.0);
  let before = take(8u);
  let after = take(9u);

  let heldX = take(20u);
  let heldY = take(21u);
  G.holding = take(22u);
  if (G.holding > 0.0) { G.middle = vec2f(heldX, heldY) / G.holding; }

  G.made = after / 268435456.0;
  G.chain = select(0.0, after / before, before > 0.0);
  if (P.deep == 1.0) { G.chain = after / 1048576.0; }
  if (P.hold == 1.0) { return; }

  let growth = (G.chain - 1.0) / P.chainTime;
  // With the deep rules the level is that of the liveliest piece.
  let liveliest = P.startLevel + take(55u) / 65536.0;
  G.level = select(clamp(G.level + G.dt * growth, P.startLevel, 14.0), liveliest, P.deep == 1.0);
  G.time += G.dt;

  let row = G.step % MAX_STEPS * ${LOG_VECS}u;
  log[row] = vec4f(G.time, G.dt, G.chain, G.level);
  log[row + 1u] = vec4f(coreBurned, fuelBurned, squeezed / alive, peak);
  log[row + 2u] = vec4f(cx / alive, cy / alive, fastest, alive);
  log[row + 3u] = vec4f(take(10u), take(11u), take(12u), take(16u)) / 4096.0;
  log[row + 4u] = vec4f(take(17u) / 4096.0, take(18u) / 256.0, take(19u) / 1024.0 / f32(M * M), 0.0);
  if (P.deep == 1.0) {
    for (var i = 0u; i < 6u; i++) {
      let t = 24u + i * 4u;
      log[row + 5u + i] = vec4f(take(t), take(t + 1u), take(t + 2u), take(t + 3u)) / 4096.0;
    }
    let cracked = take(48u) / 4096.0;
    log[row + 11u] = vec4f(cracked / max(take(49u), 1.0), take(50u) / 1024.0, take(51u) / 1024.0, take(52u) / 1024.0 / f32(M * M));
    log[row + 12u] = vec4f(take(53u), take(54u), 0.0, 0.0) / 1024.0 / f32(M * M);
    for (var i = 0u; i < 3u; i++) {
      let t = 56u + i * 4u;
      log[row + 13u + i] = vec4f(take(t), take(t + 1u), take(t + 2u), take(t + 3u)) / 4096.0;
    }
  }
  G.step += 1u;

  // Stop a little after a real burst, or when time runs out on a dud.
  // An endless shot only stops when it is told to.
  let endless = P.endTime > 1e8;
  // Some fuels light without a core and take their time, so with the deep rules fuel only counts once it has nearly stopped burning.
  let lit = fuelBurned / max(P.fuelCount, 1.0);
  let burning = P.deep == 1.0 && (lit < 0.02 || (fuelBurned - G.lastFuel) / max(P.fuelCount, 1.0) > 0.002 * G.dt);
  G.lastFuel = fuelBurned;
  let used = max(coreBurned / max(P.coreCount, 1.0), select(lit, 0.0, burning));
  if (!endless && used > 0.002 && G.stopAt == 0.0 && growth < 0.0) { G.stopAt = G.time + P.burstTime; }
  // With the deep rules, a shot is not over while something solid is still on its way, or while the chain is growing.
  let moving = ((take(23u) > 0.02 * f32(P.count) && G.chain > 0.3) || G.chain > 1.002) && G.time < 8.0 * P.endTime;
  if ((G.time > P.endTime && !moving) || (G.stopAt > 0.0 && G.time > G.stopAt) || (!endless && G.step >= MAX_STEPS)) { G.done = 1u; }

  var dt = min(P.dtMax, select(0.4, 0.6, P.deep == 1.0) / max(fastest, 0.001));
  // Once the reaction is strong enough to matter, follow it closely.
  if (G.level > -6.0 && growth > 0.0) { dt = min(dt, 0.35 / growth); }
  G.dt = max(dt, 0.0015);
}
`;

export const drawParticlesWGSL = common + /* wgsl */ `
struct View { mode: f32, light: f32, zoom: f32, level: f32, back: f32, thin: f32 }
@group(0) @binding(2) var<storage, read> particles: array<Particle>;
@group(0) @binding(11) var<uniform> view: View;
@group(0) @binding(16) var<storage, read> strain: array<vec4f>;

struct Out {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) colour: vec3f,
  @location(2) @interpolate(flat) glow: f32,
  @location(3) @interpolate(flat) fade: f32,
}

fn ramp(t: f32) -> vec3f {
  let a = vec3f(0.10, 0.07, 0.24);
  let b = vec3f(0.62, 0.16, 0.42);
  let c = vec3f(0.98, 0.55, 0.22);
  let d = vec3f(1.0, 0.96, 0.82);
  let x = clamp(t, 0.0, 1.0) * 3.0;
  if (x < 1.0) { return mix(a, b, x); }
  if (x < 2.0) { return mix(b, c, x - 1.0); }
  return mix(c, d, x - 2.0);
}

@vertex
fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Out {
  var out: Out;
  let p = particles[i];
  let id = p.tag & 255u;
  // How far it has turned, or how awake it is.
  let turned = select(p.burned, f32(p.tag >> 16u) / 65535.0, id >= 40u);
  let corner = vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0;
  let warm = clamp(log(1.0 + p.heat) / 6.0, 0.0, 1.0);
  let gas = clamp((p.volume - 1.0) * 0.6 + warm * 2.0, 0.0, 1.0);
  // Stretched material is drawn bigger and fainter, so a burst reads as glowing gas.
  let swell = 1.0 + gas * clamp(sqrt(p.volume) - 1.0, 0.0, 2.2);
  let size = (select(0.64, 0.86, P.perCell == 2.0) + 0.35 * gas) * swell / sqrt(P.perCell);
  let at = (p.pv.xy - view.back * p.pv.zw + corner * size) / f32(N) * 2.0 - 1.0;
  out.at = vec4f(at.x * view.zoom, -at.y * view.zoom, 0.0, 1.0);
  if ((p.tag & DEAD) != 0u) { out.at = vec4f(2.0, 2.0, 0.0, 1.0); }
  out.uv = corner;
  if (view.mode == 1.0) {
    out.colour = ramp(log(1.0 + p.heat) / 7.0);
  } else if (view.mode == 2.0) {
    out.colour = ramp(log2(1.0 / p.volume + 1.0) / 3.6);
  } else if (view.mode == 3.0) {
    out.colour = mats[id].c.xyz * 0.22 + mats[id].g.xyz * 0.7 * select(0.0, turned, id >= 8u);
  } else if (view.mode == 4.0) {
    // Bent pieces warm up in colour, and cracked ones go pale.
    let s = strain[i];
    out.colour = mix(mats[id].c.xyz * 0.25 + ramp(length(s.xy) * 9.0) * smoothstep(0.002, 0.02, length(s.xy)), vec3f(0.92, 0.95, 1.0), s.z * 0.85);
  } else if (view.mode > 4.0) {
    out.colour = mix(mats[id].c.xyz, mats[id].g.xyz, turned * f32(id >= 8u)) * 0.26;
  } else {
    let hot = mix(vec3f(1.0, 0.66, 0.36), vec3f(1.0, 0.95, 0.86), smoothstep(0.35, 0.9, warm));
    var base = select(mats[id].c.xyz, mix(mats[id].c.xyz, mats[id].g.xyz, turned), id >= 8u);
    if (id == 4u) {
      // Spent charge dims to smoke behind a bright burn front, so the core stays easy to see.
      let front = p.burned * (1.0 - p.burned) * 4.0;
      base = mix(base, vec3f(0.36, 0.16, 0.11), p.burned) + vec3f(0.5, 0.42, 0.25) * front * view.light;
    }
    out.colour = mix(base, hot * view.light, smoothstep(0.1, 0.55, warm));
  }
  out.glow = gas;
  out.fade = mix(1.0, 1.0 / (1.0 + 0.12 * max(p.volume - 1.0, 0.0)), view.thin) / pow(swell, 1.3);
  return out;
}

@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let r = dot(in.uv, in.uv);
  // Cold cells are solid squares. Hot ones soften into round sparks.
  let alpha = mix(1.0, (1.0 - smoothstep(0.35, 1.0, r)) * 0.8, in.glow) * in.fade;
  return vec4f(in.colour * alpha, alpha * mix(1.0, 0.55, in.glow));
}
`;

export const drawHazeWGSL = common + /* wgsl */ `
struct View { mode: f32, light: f32, zoom: f32, level: f32, back: f32, thin: f32 }
@group(0) @binding(7) var<storage, read> phi: array<f32>;
@group(0) @binding(11) var<uniform> view: View;

struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f }

@vertex
fn vs(@builtin(vertex_index) v: u32) -> Out {
  var out: Out;
  let c = vec2f(f32((v << 1u) & 2u), f32(v & 2u));
  out.at = vec4f(c * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(c.x, 1.0 - c.y);
  return out;
}

@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let q = clamp(((in.uv - 0.5) / view.zoom + 0.5) * f32(M) - 0.5, vec2f(0.0), vec2f(f32(M) - 1.001));
  let b = vec2i(q);
  let f = q - vec2f(b);
  let i = b.y * M + b.x;
  let a = mix(mix(phi[i], phi[i + 1], f.x), mix(phi[i + M], phi[i + M + 1], f.x), f.y);
  let glow = clamp(log2(1.0 + a * 900.0) / 7.0, 0.0, 1.0);
  let c = vec3f(0.16, 0.78, 0.74) * glow * glow * view.level;
  return vec4f(c, 0.0);
}
`;

/** Crests of the hum are warm and troughs are cool, so overlapping rings show where they add up and where they cancel. */
export const drawHumWGSL = common + /* wgsl */ `
struct View { mode: f32, light: f32, zoom: f32, level: f32, back: f32, thin: f32 }
@group(0) @binding(13) var<storage, read> hum: array<Hum>;
@group(0) @binding(11) var<uniform> view: View;

struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f }

@vertex
fn vs(@builtin(vertex_index) v: u32) -> Out {
  var out: Out;
  let c = vec2f(f32((v << 1u) & 2u), f32(v & 2u));
  out.at = vec4f(c * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(c.x, 1.0 - c.y);
  return out;
}

@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let q = clamp(((in.uv - 0.5) / view.zoom + 0.5) * f32(M) - 0.5, vec2f(0.0), vec2f(f32(M) - 1.001));
  let b = vec2i(q);
  let f = q - vec2f(b);
  let i = b.y * M + b.x;
  let swing = mix(mix(hum[i].v, hum[i + 1].v, f.x), mix(hum[i + M].v, hum[i + M + 1].v, f.x), f.y) / BEAT;
  let tint = select(vec3f(0.25, 0.5, 1.0), vec3f(1.0, 0.72, 0.3), swing > 0.0);
  let c = tint * (1.0 - exp(-abs(swing) * 1.2)) * mix(0.35, 0.8, f32(view.mode == 3.0));
  return vec4f(c, 0.0);
}
`;
