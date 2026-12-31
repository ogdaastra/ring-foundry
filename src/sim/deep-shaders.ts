import { SWEEPS, TALLIES, common, helpers } from './shaders';
import { MAT_SLOTS } from './materials';
import { LAYERS } from './pieces';

/**
 * The deep rules, in WGSL. They run after `gather`, only in designs that use them:
 *   weave   each piece bends, cracks, feels what is around it, changes, and gives things off
 *   brew    fumes drift and spread, and the grid learns what stands in each cell
 *   thread  current, pull and light settle toward balance, red cells and then black
 */

/** Whole numbers gathered for each coarse cell. */
export const BREW = 13;
/** Where the deep totals start in the tally, and what follows the 24 shares turned. */
const T = 24;
/** Where the shares awake start. */
const WAKE = 56;

export const deepTypes = /* wgsl */ `
struct Deep { feelA: vec4f, feelB: vec4f, turn: vec4f, give: vec4f, body: vec4f, emit: vec4f, breathe: vec4f, drink: vec4f, wire: vec4f, pull: vec4f }
@group(0) @binding(14) var<uniform> deeps: array<Deep, ${MAT_SLOTS}>;
// How many times its first size a piece wants to be.
fn size(id: u32, turned: f32) -> f32 { return 1.0 + deeps[id].give.y * turned; }
// Share of a body's strength that is left.
fn firm(id: u32, turned: f32, heat: f32, crack: f32) -> f32 {
  let g = deeps[id].give;
  let h = heat / g.w;
  let state = select(0.0, turned, (id >= 16u && id < 40u) || id == 8u || id == 9u);
  return mix(1.0, g.z, state) / (1.0 + h * h) * (1.0 - crack);
}
`;

/** The part of the push that comes from a body holding its shape. Added to scatter. */
export const deepPush = /* wgsl */ `
  let s = strain[gid.x];
  let hold = firm(id, p.burned, p.heat, s.z);
  let bend = 4.0 * G.dt * (p.volume / P.perCell) * 2.0 * deeps[id].body.x * hold;
  let shape = mat2x2f(-bend * s.x, -bend * s.y, -bend * s.y, bend * s.x);
  let loose = p.volume / size(id, p.burned);
  // Pulled apart, a body pulls back.
  let tug = 4.0 * G.dt * (p.volume / P.perCell) * deeps[id].body.w * hold * clamp(loose - 1.0, 0.0, 0.5);
  let whole = shape - mat2x2f(tug, 0.0, 0.0, tug);
`;

/**
 * The grid, with one velocity for each layer of pieces. Where layers overlap they
 * press on each other: whatever carries them into each other is shared out
 * evenly, sliding is slowed a little by the press, and parting is free.
 */
export const gridDeepWGSL = common + /* wgsl */ `
@group(0) @binding(3) var<storage, read_write> nodes: array<atomic<i32>>;
@group(0) @binding(5) var<storage, read_write> flow: array<vec2f>;
@group(0) @binding(4) var<storage, read> G: Globals;
const RUB: f32 = 0.0;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let i = i32(gid.y) * N + i32(gid.x);
  var v: array<vec2f, ${LAYERS}>;
  var m: array<f32, ${LAYERS}>;
  var slope: array<vec2f, ${LAYERS}>;
  var all = vec2f(0.0);
  var weight = 0.0;
  var slopes = vec2f(0.0);
  for (var k = 0; k < LAYERS; k++) {
    let n = (i * LAYERS + k) * 5;
    let p = vec2f(f32(atomicExchange(&nodes[n], 0)), f32(atomicExchange(&nodes[n + 1], 0)));
    m[k] = f32(atomicExchange(&nodes[n + 2], 0));
    slope[k] = vec2f(f32(atomicExchange(&nodes[n + 3], 0)), f32(atomicExchange(&nodes[n + 4], 0)));
    if (m[k] <= 8.0) { m[k] = 0.0; continue; }
    v[k] = p / m[k];
    all += p;
    weight += m[k];
    slopes += slope[k];
  }
  if (weight > 0.0) { all /= weight; }
  let limit = 0.6 / G.dt;
  for (var k = 0; k < LAYERS; k++) {
    var own = v[k];
    if (m[k] > 0.0 && m[k] < weight) {
      let facing = slopes - 2.0 * slope[k];
      let size = length(facing);
      if (size > 0.0) {
        let out = facing / size;
        let apart = own - all;
        let into = dot(apart, out);
        if (into > 0.0) {
          let along = apart - into * out;
          own = all + along * max(1.0 - RUB * into / max(length(along), 1e-6), 0.0);
        }
      }
    }
    let speed = length(own);
    if (speed > limit) { own *= limit / speed; }
    flow[i + (k + 1) * N * N] = own;
    // How much of the layer is here, so gas can tell how tightly it is packed.
    flow[i + (k + 1 + LAYERS) * N * N] = vec2f(m[k] / FIX, 0.0);
  }
  let speed = length(all);
  if (speed > limit) { all *= limit / speed; }
  flow[i] = all;
}
`;

interface Bilinear { name: string; from: string; at: string }
const sample = ({ name, from, at }: Bilinear) => /* wgsl */ `
fn ${name}(pos: vec2f) -> vec4f {
  let q = clamp(pos * 0.5 - 0.5, vec2f(0.0), vec2f(f32(M) - 1.001));
  let b = vec2i(q);
  let f = q - vec2f(b);
  let i = b.y * M + b.x${at};
  return mix(mix(${from}[i], ${from}[i + 1], f.x), mix(${from}[i + M], ${from}[i + M + 1], f.x), f.y);
}
`;

export const weaveWGSL = common + helpers + deepTypes + /* wgsl */ `
@group(0) @binding(2) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(7) var<storage, read> phi: array<f32>;
@group(0) @binding(8) var<storage, read_write> tally: array<atomic<u32>, ${TALLIES}>;
@group(0) @binding(15) var<storage, read_write> brew: array<atomic<i32>>;
@group(0) @binding(16) var<storage, read_write> strain: array<vec4f>;
@group(0) @binding(17) var<storage, read> air: array<vec4f>;
@group(0) @binding(19) var<storage, read> web: array<vec4f>;
${sample({ name: 'breath', from: 'air', at: ' + i32(G.step & 1u) * M * M' })}
${sample({ name: 'field', from: 'web', at: '' })}
fn chainAt(pos: vec2f) -> f32 {
  let b = clamp(vec2i(pos * 0.5), vec2i(0), vec2i(M - 1));
  return phi[b.y * M + b.x];
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= P.count || G.done == 1u) { return; }
  var p = particles[gid.x];
  let id = p.tag & 255u;
  let d = deeps[id];
  if ((p.tag & DEAD) != 0u) {
    if (id >= 16u && id < 40u) { atomicAdd(&tally[id + ${T - 16}u], u32(round(p.burned * 4096.0))); }
    return;
  }
  let dt = G.dt;
  let rho0 = density(id);
  var s = strain[gid.x];
  let was = p.burned;

  // Bending. The stored bend turns with the piece, and past its limits it stays bent or cracks.
  if (d.body.x > 0.0) {
    let turn = dt * (p.C.y - p.C.z);
    let c = cos(turn);
    let n = sin(turn);
    var bend = vec2f(s.x * c - s.y * n, s.x * n + s.y * c) + 0.5 * dt * vec2f(p.C.x - p.C.w, p.C.y + p.C.z);
    var far = length(bend);
    let stretch = 0.5 * max(p.volume / size(id, was) - 1.0, 0.0);
    let worst = max(far, stretch);
    if (worst > d.body.z) { s.z = 1.0 - (1.0 - s.z) * exp(-dt * 4.0 * (worst / d.body.z - 1.0)); }
    // Squeezed hard, a body flows. Otherwise it keeps its shape much better.
    let limit = d.body.y * (1.0 + 7.0 * smoothstep(0.8, 0.95, p.volume / size(id, was)));
    if (far > limit) {
      // Bending for good takes effort, and the effort becomes heat.
      p.heat += min(4.0 * d.body.x * firm(id, was, p.heat, s.z) * limit * (far - limit) / rho0, 0.5);
      bend *= limit / far;
      far = limit;
    }
    if (far > 0.6) { bend *= 0.6 / far; }
    s = vec4f(bend, s.z, 0.0);
  }

  let fumes = breath(p.pv.xy);
  let near = field(p.pv.xy);
  // Damp air carries heat away.
  p.heat *= exp(-dt * 0.04 * min(fumes.x, 4.0));
  p.heat += dt * d.emit.w * min(near.w * near.w, 4.0);

  // One rule for changing: add up what it feels, and turn past a level.
  var turned = was;
  if (d.turn.w > 0.0) {
    let reach = clamp((G.level + log(chainAt(p.pv.xy) + 1e-9) + 14.0) / 14.0, 0.0, 2.0);
    let stirred = dot(d.feelA, vec4f(min(p.heat, 8.0), min(fumes.xyz, vec3f(3.0)))) + dot(d.feelB, vec4f(min(near.w, 3.0), reach, s.z, min(near.z, 3.0)));
    let want = smoothstep(d.turn.x - d.turn.y, d.turn.x + d.turn.y, stirred);
    if (d.turn.w == 4.0) {
      // Cores and fuels wake and doze off, and use up their energy apart from that.
      let up = mix(awake(p.tag), want, 1.0 - exp(-dt * d.turn.z));
      p.tag = (p.tag & 0xffffu) | (u32(round(up * 65535.0)) << 16u);
    } else if (d.turn.w == 1.0) {
      turned = mix(was, want, 1.0 - exp(-dt * d.turn.z));
    } else if (d.turn.w == 2.0) {
      turned = 1.0 - (1.0 - was) * exp(-dt * d.turn.z * want);
    } else {
      turned = (1.0 - (1.0 - was) * exp(-dt * d.turn.z * want)) * exp(-dt * smoothstep(1.2, 2.4, p.heat));
    }
    p.burned = turned;
    p.heat = clamp(p.heat + (turned - was) * d.give.x, 0.0, 3000.0);
  }
  let grown = max(turned - was, 0.0);

  // Pull tugs iron and magnets up the slope of the field.
  if (d.pull.w > 0.0) {
    let slope = vec2f(field(p.pv.xy + vec2f(2.0, 0.0)).y - field(p.pv.xy - vec2f(2.0, 0.0)).y,
      field(p.pv.xy + vec2f(0.0, 2.0)).y - field(p.pv.xy - vec2f(0.0, 2.0)).y) * 0.25;
    let push = d.pull.w * 0.4 * slope / rho0;
    p.pv = vec4f(p.pv.xy, p.pv.zw + dt * push / (1.0 + 4.0 * length(push)));
  }

  particles[gid.x] = p;
  strain[gid.x] = s;

  if (id >= 40u) { atomicAdd(&tally[id + ${WAKE - 40}u], u32(round(awake(p.tag) * 4096.0))); }
  else if (id >= 16u) { atomicAdd(&tally[id + ${T - 16}u], u32(round(turned * 4096.0))); }
  if (d.body.z < 1000.0) {
    atomicAdd(&tally[${T + 24}], u32(round(s.z * 4096.0)));
    atomicAdd(&tally[${T + 25}], 1u);
  }
  // Anything solid still in one piece and on its way keeps the shot going.
  if (id != 4u && p.volume < 1.6 * size(id, turned) && length(p.pv.zw) > 0.12) { atomicAdd(&tally[${T - 1}], 1u); }
  // The clock must follow the stiffest piece.
  let hold = firm(id, turned, p.heat, s.z);
  let loose = min(p.volume / size(id, turned), 1.0);
  let sound = sqrt((mats[id].a.y * pow(loose, -mats[id].a.z) + 2.0 * hold * (d.body.x + d.body.w)) / rho0
    + mats[id].a.w * (mats[id].a.w + 1.0) * p.heat);
  atomicMax(&tally[0], u32((length(p.pv.zw) + sound) * 1024.0));

  // Lay down what it gives off, takes in and lets through.
  let part = 0.25 / P.perCell;
  let whole = 1.0 - 0.95 * s.z;
  let left = select(1.0 - turned, 1.0, d.turn.w == 3.0 || d.turn.w == 0.0);
  let out = d.emit.xyz * grown + d.breathe.xyz * select(turned, 1.0 - turned, d.turn.w == 2.0) * dt;
  let shine = d.breathe.w * select(turned, 4.0 * turned * (1.0 - turned) + 0.3 * turned * smoothstep(0.3, 1.0, p.heat), d.turn.w == 2.0);
  let gives = array<f32, ${BREW}>(
    out.x, out.y, out.z,
    d.drink.x * left, d.drink.y * left, d.drink.z * left,
    d.drink.w, 1.0,
    mix(d.wire.x, d.wire.y, select(0.0, turned, id >= 16u)) * whole, mix(d.wire.z, d.wire.w, turned) * whole, d.pull.x,
    d.pull.y * (1.0 - turned) + d.pull.z * min(near.w, 3.0), shine,
  );
  let q = p.pv.xy * 0.5 - 0.5;
  let b = vec2i(floor(q));
  let f = q - vec2f(b);
  for (var i = 0; i < 2; i++) {
    for (var j = 0; j < 2; j++) {
      let c = b + vec2i(i, j);
      if (any(c < vec2i(0)) || any(c >= vec2i(M))) { continue; }
      let w = select(1.0 - f.x, f.x, i == 1) * select(1.0 - f.y, f.y, j == 1) * part * COARSE_FIX;
      let n = (c.y * M + c.x) * ${BREW};
      for (var k = 0; k < ${BREW}; k++) {
        if (gives[k] != 0.0) { atomicAdd(&brew[n + k], i32(round(gives[k] * w))); }
      }
    }
  }
}
`;

const wires = /* wgsl */ `struct Wire { carry: f32, pour: f32, sink: f32, pull: f32, block: f32, shine: f32, matter: f32, pad: f32 }`;

export const brewWGSL = common + wires + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(5) var<storage, read> flow: array<vec2f>;
@group(0) @binding(8) var<storage, read_write> tally: array<atomic<u32>, ${TALLIES}>;
@group(0) @binding(15) var<storage, read_write> brew: array<atomic<i32>>;
@group(0) @binding(17) var<storage, read_write> air: array<vec4f>;
@group(0) @binding(18) var<storage, read_write> wires: array<Wire>;
@group(0) @binding(19) var<storage, read> web: array<vec4f>;

fn at(c: vec2i, half: i32) -> vec4f {
  if (any(c < vec2i(0)) || any(c >= vec2i(M))) { return vec4f(0.0); }
  return air[half + c.y * M + c.x];
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let c = vec2i(gid.xy);
  let i = c.y * M + c.x;
  var got: array<f32, ${BREW}>;
  for (var k = 0; k < ${BREW}; k++) { got[k] = f32(atomicExchange(&brew[i * ${BREW} + k], 0)) / COARSE_FIX; }
  wires[i] = Wire(got[8] + 0.00001, got[9] * smoothstep(0.0, 6.0, G.time), got[10], got[11], got[6], got[12], got[7], 0.0);

  // Whatever moves through a cell drags its fumes along.
  let n = c.y * 2 * N + c.x * 2;
  let wind = 0.25 * (flow[n] + flow[n + 1] + flow[n + N] + flow[n + N + 1]);
  let source = vec2f(c) - 0.5 * G.dt * wind;
  let b = vec2i(floor(source));
  let f = source - vec2f(b);
  let old = i32(G.step & 1u) * M * M;
  let blown = mix(mix(at(b, old), at(b + vec2i(1, 0), old), f.x), mix(at(b + vec2i(0, 1), old), at(b + vec2i(1, 1), old), f.x), f.y);
  let here = at(c, old);
  let around = at(c + vec2i(1, 0), old) + at(c - vec2i(1, 0), old) + at(c + vec2i(0, 1), old) + at(c - vec2i(0, 1), old);
  // Fumes spread fast in the open and creep through anything solid.
  let spread = 0.8 / (1.0 + 3.0 * got[7]);
  var next = blown + G.dt * (spread * (around - 4.0 * here)) + vec4f(got[0], got[1], got[2], 0.0);
  next *= exp(-G.dt * (vec4f(got[3], got[4], got[5], 0.0) + vec4f(0.006, 0.008, 0.004, 0.0)));
  next = clamp(next, vec4f(0.0), vec4f(50.0));
  air[M * M - old + i] = next;

  atomicMax(&tally[${T + 26}], u32(web[i].z * 1024.0));
  atomicMax(&tally[${T + 27}], u32(web[i].w * 1024.0));
  atomicAdd(&tally[${T + 28}], u32(round(next.x * 1024.0)));
  atomicAdd(&tally[${T + 29}], u32(round(next.y * 1024.0)));
  atomicAdd(&tally[${T + 30}], u32(round(next.z * 1024.0)));
}
`;

/** web = (push behind the current, pull, light, current) for each coarse cell. */
const thread = (colour: 0 | 1) => common + wires + /* wgsl */ `
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(18) var<storage, read> wires: array<Wire>;
@group(0) @binding(19) var<storage, read_write> web: array<vec4f>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  if (P.count == 0u || mats[0].a.x < 0.0 || G.done == 1u) { return; }
  let y = i32(gid.y);
  let x = i32(gid.x) * 2 + ((y + ${colour}) & 1);
  let i = y * M + x;
  let w = wires[i];
  var steps = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  var volts = w.pour;
  var ways = w.pour + w.sink + 0.000001;
  var sum = vec2f(0.0);
  var links: array<f32, 4>;
  var near: array<f32, 4>;
  for (var k = 0; k < 4; k++) {
    let c = vec2i(x, y) + steps[k];
    if (any(c < vec2i(0)) || any(c >= vec2i(M))) { continue; }
    let j = c.y * M + c.x;
    let link = 2.0 * w.carry * wires[j].carry / (w.carry + wires[j].carry);
    links[k] = link;
    near[k] = web[j].x;
    ways += link;
    volts += link * web[j].x;
    sum += web[j].yz;
  }
  let v = clamp(mix(web[i].x, volts / ways, 1.5), 0.0, 1.0);
  var across = vec2f(0.0);
  for (var k = 0; k < 4; k++) { across[k / 2] += 0.5 * abs(links[k] * (near[k] - v)); }
  let pull = max(mix(web[i].y, (sum.x + w.pull) / 4.01, 1.5), 0.0);
  let light = max(mix(web[i].z, (sum.y + w.shine) / (4.03 + 1.5 * w.block), 1.4), 0.0);
  web[i] = vec4f(v, pull, light, 10.0 * length(across));
}
`;
export const threadRedWGSL = thread(0);
export const threadBlackWGSL = thread(1);

/** Settling rounds each step. The web carries over, so a few are enough. */
export const THREADS = SWEEPS;

/** Fumes, light, current or pull, laid over the shot. */
export const drawWebWGSL = common + /* wgsl */ `
struct View { mode: f32, light: f32, zoom: f32, level: f32, back: f32, thin: f32 }
@group(0) @binding(4) var<storage, read> G: Globals;
@group(0) @binding(11) var<uniform> view: View;
@group(0) @binding(17) var<storage, read> air: array<vec4f>;
@group(0) @binding(19) var<storage, read> web: array<vec4f>;

struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f }

@vertex
fn vs(@builtin(vertex_index) v: u32) -> Out {
  var out: Out;
  let c = vec2f(f32((v << 1u) & 2u), f32(v & 2u));
  out.at = vec4f(c * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(c.x, 1.0 - c.y);
  return out;
}
${sample({ name: 'breath', from: 'air', at: ' + i32(G.step & 1u) * M * M' })}
${sample({ name: 'field', from: 'web', at: '' })}

@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let pos = ((in.uv - 0.5) / view.zoom + 0.5) * f32(N);
  let a = 1.0 - exp(-breath(pos).xyz * vec3f(0.9, 1.1, 1.4));
  let w = field(pos);
  let mist = vec3f(0.62, 0.76, 0.86) * a.x + vec3f(0.66, 0.74, 0.12) * a.y + vec3f(0.95, 0.66, 0.4) * a.z;
  let glow = 1.0 - exp(-w.z * 1.3);
  if (view.mode == 5.0) { return vec4f(mist * 0.8, 0.25 * max(a.x, max(a.y, a.z))); }
  if (view.mode == 6.0) {
    let run = 1.0 - exp(-w.w * 1.4);
    return vec4f(vec3f(0.12, 0.3, 0.75) * w.x + vec3f(1.0, 0.82, 0.35) * run, 0.0);
  }
  if (view.mode == 7.0) { return vec4f(vec3f(1.0, 0.86, 0.58) * glow, 0.0); }
  if (view.mode == 8.0) {
    // Lines of equal pull, like the rings on a map.
    let k = log2(1.0 + 8.0 * w.y) * 3.0;
    let line = 1.0 - smoothstep(0.0, 0.18, abs(fract(k) - 0.5));
    return vec4f(vec3f(0.9, 0.3, 0.42) * (0.1 * min(k, 5.0) + 0.5 * line * f32(w.y > 0.02)), 0.0);
  }
  return vec4f(mist * 0.24 + vec3f(1.0, 0.8, 0.45) * glow * glow * 0.4 * view.light, 0.1 * max(a.x, a.y));
}
`;
