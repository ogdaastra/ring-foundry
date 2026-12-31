import { N } from '../sim/shaders';
import { MAT_SLOTS } from '../sim/materials';
import { AIR, AIR_AT } from './air';

/** Everything the picture depends on for one frame. The order matches `U` below. */
export const FRAME_WORDS = 20;

const frame = /* wgsl */ `
struct Frame {
  size: f32, zoom: f32, between: f32, phase: f32,
  shake: vec3f, punch: f32,
  exposure: f32, bloom: f32, calm: f32, view: f32,
  streak: f32, back: f32, split: f32, level: f32,
  perCell: f32, air: f32, pad1: f32, pad2: f32,
}
`;

const triangle = /* wgsl */ `
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex
fn vs(@builtin(vertex_index) v: u32) -> Out {
  var out: Out;
  let c = vec2f(f32((v << 1u) & 2u), f32(v & 2u));
  out.at = vec4f(c * 2.0 - 1.0, 0.0, 1.0);
  out.uv = vec2f(c.x, 1.0 - c.y);
  return out;
}
`;

/** Hot, fast particles drawn again as light, stretched along the way they are moving. */
export const sparksWGSL = frame + /* wgsl */ `
struct Mat { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, i: vec4f }
struct Particle { pv: vec4f, C: vec4f, volume: f32, heat: f32, burned: f32, tag: u32 }
@group(0) @binding(0) var<uniform> U: Frame;
@group(0) @binding(1) var<uniform> mats: array<Mat, ${MAT_SLOTS}>;
@group(0) @binding(2) var<storage, read> particles: array<Particle>;

struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) light: vec3f }

fn hash(n: u32) -> f32 {
  var x = n * 747796405u + 2891336453u;
  x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u;
  return f32((x >> 22u) ^ x) / 4294967295.0;
}
/** Dull red, orange, yellow-white, then blue-white. */
fn fire(heat: f32) -> vec3f {
  let t = log(1.0 + heat);
  return vec3f(smoothstep(0.6, 3.2, t), 0.85 * smoothstep(1.7, 5.2, t), smoothstep(3.4, 7.0, t) * 1.15);
}

@vertex
fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Out {
  var out: Out;
  out.at = vec4f(2.0, 2.0, 0.0, 1.0);
  let p = particles[i];
  if ((p.tag & 256u) != 0u) { return out; }
  let id = p.tag & 255u;
  let luck = hash(i);
  var light = fire(p.heat) * (0.05 + 0.32 * smoothstep(1.0, 7.0, log(1.0 + p.heat)));
  if (id == 4u) {
    let front = p.burned * (1.0 - p.burned) * 4.0;
    light += vec3f(1.25, 0.55, 0.16) * front * (0.35 + 0.9 * luck * luck) + vec3f(0.10, 0.03, 0.008) * p.heat * p.burned;
  }
  // From id 8 up, burned means how far a piece has turned. Lanterns fill with light, and bells ring.
  if (id == 14u) { light += mats[id].g.xyz * p.burned * (1.1 + 0.3 * luck); }
  // Coal, tar and tinder glow while they burn, unevenly, like embers.
  if (id >= 26u && id <= 28u) { light += vec3f(1.3, 0.42, 0.09) * p.burned * (1.0 - p.burned) * (0.4 + 2.6 * luck * luck); }
  // Cores and fuels shine a little in their own colour while they are awake and unspent.
  if (id >= 40u) { light += mats[id].g.xyz * f32(p.tag >> 16u) / 65535.0 * (1.0 - p.burned) * 0.16; }
  if (id == 10u) { light += mats[id].g.xyz * p.burned * 0.2; }
  // Squeezed material that has not caught yet glows faintly in its own colour.
  light += mats[id].c.xyz * 0.05 * max(1.0 / p.volume - 1.6, 0.0);
  let speed = length(p.pv.zw);
  var size = 0.95 / sqrt(U.perCell) * (1.0 + clamp(sqrt(p.volume) - 1.0, 0.0, 1.6));
  var len = clamp(speed * U.streak, 0.0, 5.0);
  // A few thin ones outlast the rest, like flying sparks.
  if (luck > 0.93 && speed > 1.5 && p.heat > 0.3) {
    light = light * 2.5 + vec3f(0.7, 0.36, 0.12) * smoothstep(1.5, 8.0, speed);
    len *= 2.6;
    size *= 0.5;
  }
  if (max(light.x, max(light.y, light.z)) < 0.012) { return out; }
  let way = select(vec2f(1.0, 0.0), p.pv.zw / max(speed, 1e-4), speed > 1e-3);
  let corner = vec2f(f32(v & 1u), f32(v >> 1u)) * 2.0 - 1.0;
  let across = vec2f(-way.y, way.x);
  let spot = p.pv.xy - U.back * p.pv.zw + way * (corner.x * (size + len) - len) + across * corner.y * size;
  let at = (spot / f32(${N}) * 2.0 - 1.0) * U.zoom;
  out.at = vec4f(at.x, -at.y, 0.0, 1.0);
  out.uv = corner;
  // The same light spread over a longer streak is dimmer.
  // Packed particles overlap, so each gives less. That keeps detail inside a bright core.
  out.light = light * U.calm * clamp(p.volume, 0.3, 1.0) * 1.25 * size / (size + 0.45 * len) * min(4.0 / U.perCell, 2.0) / (1.0 + 0.35 * max(p.volume - 1.0, 0.0) / (p.volume + 6.0) * 6.0);
  return out;
}

@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let r = dot(in.uv, in.uv);
  let a = max(1.0 - r, 0.0);
  return vec4f(in.light * a * a, 0.0);
}
`;

/** Turns the raw air into textures that can be sampled smoothly. */
export const opticsWGSL = frame + triangle + /* wgsl */ `
const A: i32 = ${AIR};
@group(0) @binding(0) var<uniform> U: Frame;
@group(0) @binding(1) var<storage, read> gasA: array<vec4f>;
@group(0) @binding(2) var<storage, read> gasB: array<vec4f>;
@group(0) @binding(3) var<storage, read> dustA: array<vec4f>;
@group(0) @binding(4) var<storage, read> dustB: array<vec4f>;
@group(0) @binding(5) var<storage, read> matter: array<vec4f>;

fn at(p: vec2i) -> i32 { let c = clamp(p, vec2i(0), vec2i(A - 1)); return c.y * A + c.x; }
fn gas(p: vec2i) -> vec4f { let i = at(p); return mix(gasA[i], gasB[i], U.between); }
struct Three { @location(0) bend: vec4f, @location(1) dust: vec4f, @location(2) body: vec4f }

@fragment
fn fs(in: Out) -> Three {
  let p = vec2i(in.at.xy);
  let q = gas(p);
  let r = vec2f(gas(p + vec2i(1, 0)).x - gas(p - vec2i(1, 0)).x, gas(p + vec2i(0, 1)).x - gas(p - vec2i(0, 1)).x) * 0.5;
  let pressure = 0.4 * (q.w - 0.5 * dot(q.yz, q.yz) / q.x);
  var body = vec4f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let w = f32((2 - abs(i)) * (2 - abs(j))) / 16.0;
    body += w * vec4f(matter[at(p + vec2i(i, j))].xyz, 0.0);
  } }
  let i = at(p);
  var out: Three;
  out.bend = vec4f(r, min(max(pressure / q.x - 1.0, 0.0), 60.0), pressure - 1.0);
  out.dust = mix(dustA[i], dustB[i], U.between);
  out.body = vec4f(body.xyz, length(q.yz) / q.x);
  return out;
}
`;

/** The steel plate under the shot: brightness, slope in two directions, and shine. Drawn once. */
export const plateWGSL = triangle + /* wgsl */ `
fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1.0, 0.0)), u.x), mix(hash(i + vec2f(0.0, 1.0)), hash(i + 1.0), u.x), u.y);
}
fn groove(d: f32, w: f32) -> f32 { return 1.0 - smoothstep(0.0, w, abs(d)); }
/** Height of the plate at a point, in cells from its middle. */
fn height(p: vec2f) -> f32 {
  var h = 0.0;
  // Bolted panels, each fifty cells wide.
  let panel = abs(fract(p / 50.0 + 0.5) - 0.5) * 50.0;
  h -= groove(min(panel.x, panel.y), 0.42);
  let bolt = length(abs(fract(p / 50.0) - 0.5) * 50.0 - 21.0);
  h += 0.9 * (1.0 - smoothstep(1.0, 1.35, bolt)) - 0.5 * groove(bolt - 1.6, 0.3);
  return h + 0.10 * noise(p * vec2f(0.5, 7.0)) + 0.05 * noise(p * 5.0);
}
@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let p = (in.uv - 0.5) * 256.0;
  let e = 0.18;
  let h = height(p);
  let n = vec2f(height(p + vec2f(e, 0.0)) - h, height(p + vec2f(0.0, e)) - h) * 0.6;
  // Painted marks: a ruler along all four sides, longer every ten cells.
  let q = abs(p);
  let side = max(q.x, q.y);
  let along = select(p.x, p.y, q.x > q.y);
  let long = select(1.6, 3.2, abs(fract(along / 10.0 + 0.5) - 0.5) < 0.05);
  let tick = groove((fract(along / 2.0 + 0.5) - 0.5) * 2.0, 0.22) * step(98.0 - long, side) * step(side, 98.0);
  let wear = 0.72 + 0.28 * noise(p * 0.09) - 0.22 * noise(p * 0.31 + 9.0) * noise(p * 1.7);
  let paint = tick * (0.55 + 0.45 * step(0.35, noise(p * 2.3)));
  let steel = wear * (0.55 + 0.45 * smoothstep(-1.0, -0.1, h));
  return vec4f(clamp(steel * 0.62 + paint * 0.38, 0.0, 1.0), clamp(n * 0.5 + 0.5, vec2f(0.0), vec2f(1.0)), clamp(0.35 + 0.4 * wear - paint, 0.0, 1.0));
}
`;

export const shrinkWGSL = (first: boolean) => triangle + /* wgsl */ `
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var soft: sampler;
@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(picture));
  var sum = vec3f(0.0);
  var total = 0.0;
  for (var j = -1; j <= 1; j += 2) { for (var i = -1; i <= 1; i += 2) {
    var c = max(textureSampleLevel(picture, soft, in.uv + vec2f(f32(i), f32(j)) * e, 0.0).rgb, vec3f(0.0));
    ${first ? `
    // Only light that is brighter than the paint around it spreads. Lone bright dots count for less, so they do not flicker.
    let top = max(c.r, max(c.g, c.b));
    c = min(c * smoothstep(0.75, 1.9, top), vec3f(24.0));
    let w = 1.0 / (1.0 + top);` : 'let w = 1.0;'}
    sum += c * w;
    total += w;
  } }
  return vec4f(sum / total, 0.0);
}
`;

export const growWGSL = triangle + /* wgsl */ `
@group(0) @binding(0) var picture: texture_2d<f32>;
@group(0) @binding(1) var soft: sampler;
@fragment
fn fs(in: Out) -> @location(0) vec4f {
  let e = 1.0 / vec2f(textureDimensions(picture));
  var sum = vec3f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    sum += textureSampleLevel(picture, soft, in.uv + vec2f(f32(i), f32(j)) * e, 0.0).rgb * f32((2 - abs(i)) * (2 - abs(j)));
  } }
  return vec4f(sum / 16.0, 0.0);
}
`;

/** Puts the plate, the shot, the air and the light together. */
export const finishWGSL = frame + triangle + /* wgsl */ `
@group(0) @binding(0) var<uniform> U: Frame;
@group(0) @binding(1) var soft: sampler;
@group(0) @binding(2) var shot: texture_2d<f32>;
@group(0) @binding(3) var glow: texture_2d<f32>;
@group(0) @binding(4) var wide: texture_2d<f32>;
@group(0) @binding(5) var bend: texture_2d<f32>;
@group(0) @binding(6) var dust: texture_2d<f32>;
@group(0) @binding(7) var body: texture_2d<f32>;
@group(0) @binding(8) var plate: texture_2d<f32>;

fn hash(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(12.9898, 78.233))) * 43758.5453); }
fn noise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2f(1.0, 0.0)), u.x), mix(hash(i + vec2f(0.0, 1.0)), hash(i + 1.0), u.x), u.y);
}
fn read(t: texture_2d<f32>, uv: vec2f) -> vec4f { return textureSampleLevel(t, soft, uv, 0.0); }
/** A smoother enlargement than the sampler's own, so the air's coarse grid does not show. */
fn smoothRead(t: texture_2d<f32>, uv: vec2f) -> vec4f {
  let size = vec2f(textureDimensions(t));
  let p = uv * size - 0.5;
  let i = floor(p);
  let f = p - i;
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  let w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  let w3 = f * f * f / 6.0;
  let g0 = w0 + w1;
  let g1 = 1.0 - g0;
  let a = (i - 0.5 + w1 / g0) / size;
  let b = (i + 1.5 + w3 / g1) / size;
  return g0.y * (g0.x * read(t, a) + g1.x * read(t, vec2f(b.x, a.y))) + g1.y * (g0.x * read(t, vec2f(a.x, b.y)) + g1.x * read(t, b));
}
/** Leaves darker tones alone and rolls bright ones off towards white. */
fn film(light: vec3f, top: f32) -> vec3f {
  let c = max(light, vec3f(0.0));
  let a = 0.5 * top;
  let peak = max(c.r, max(c.g, c.b));
  let to = select(a + (top - a) * (1.0 - exp(-(peak - a) / (top - a))), peak, peak < a);
  // Scaling keeps the colour, and rolling off each channel alone turns it white. Real film does some of both.
  let each = select(a + (top - a) * (1.0 - exp(-(c - a) / (top - a))), c, c < vec3f(a));
  return mix(c * to / max(peak, 1e-4), each, 0.8);
}

@fragment
fn fs(in: Out) -> @location(0) vec4f {
  // Shake moves the camera, so everything moves together.
  let s = sin(U.shake.z);
  let k = cos(U.shake.z);
  var uv = in.uv - 0.5;
  uv = (vec2f(uv.x * k - uv.y * s, uv.x * s + uv.y * k) * (1.0 - U.punch) + U.shake.xy) + 0.5;
  if (U.view == 1.0) {
    let c = read(shot, uv);
    return vec4f(vec3f(0.035, 0.04, 0.045) * (1.0 - c.a) + c.rgb, 1.0);
  }

  let cell = (uv - 0.5) / U.zoom * ${N}.0 + ${N / 2}.0;
  let air = (cell - ${AIR_AT}.0) / ${AIR}.0;
  let b = smoothRead(bend, air);
  let d = smoothRead(dust, air);
  let m = read(body, air);
  let solid = clamp(m.x * 1.5, 0.0, 1.0);

  if (U.view == 2.0) {
    // The way real shock waves are photographed: light and dark show where the air is squeezed.
    let edge = dot(b.xy, vec2f(0.6, -0.8));
    var c = vec3f(0.42, 0.44, 0.43) + vec3f(1.0, 0.97, 0.9) * (edge * 2.6 / (1.0 + 1.5 * abs(edge)));
    c += vec3f(0.16, 0.04, -0.07) * clamp(b.w * 0.5, -0.9, 1.6);
    let thing = read(shot, uv);
    let tone = dot(thing.rgb, vec3f(0.3, 0.5, 0.2));
    c = mix(c, vec3f(0.05) + 0.35 * thing.rgb, clamp(thing.a, 0.0, 0.92));
    return vec4f(film(c * (0.6 + 0.4 * U.calm), 1.0), 1.0);
  }

  // Heat haze shimmers with the temperature. Shocks bend light by how sharply the air thickens.
  let hot = b.z / (1.0 + 0.25 * b.z);
  let ripple = vec2f(noise(cell * 0.55 + vec2f(0.0, U.phase * 2.1)), noise(cell * 0.55 + vec2f(31.0, U.phase * 1.8))) - 0.5;
  let sharp = b.xy / (1.0 + 0.8 * length(b.xy));
  let off = (ripple * hot * 0.0045 - sharp * 0.03) * U.air;
  let to = uv + off;
  let wideSplit = (off * 0.35 + (uv - 0.5) * U.split) ;
  var c = read(shot, to);
  if (U.split + length(off) > 0.0006) {
    c.r = read(shot, to + wideSplit).r;
    c.b = read(shot, to - wideSplit).b;
  }

  // The plate is lit only by the shot and a dim lamp overhead.
  let far = 0.5 * smoothRead(wide, uv).rgb;
  let e = 0.03;
  let lean = vec2f(dot(read(wide, uv + vec2f(e, 0.0)).rgb - read(wide, uv - vec2f(e, 0.0)).rgb, vec3f(1.0)),
                   dot(read(wide, uv + vec2f(0.0, e)).rgb - read(wide, uv - vec2f(0.0, e)).rgb, vec3f(1.0)));
  let toward = lean / (length(lean) + 0.02);
  let steel = read(plate, (cell - ${N / 2}.0) / 256.0 + 0.5 + off);
  let slope = (steel.yz - 0.5) * 2.0;
  let lamp = 0.30 * (1.0 - 0.55 * length(in.uv - 0.5)) * (1.0 + 2.2 * dot(slope, vec2f(0.5, 0.7)));
  let lit = 6.0 * far * (1.0 + 5.0 * dot(slope, toward) + steel.w * 0.4);
  let scour = clamp(d.w, 0.0, 1.0);
  var ground = (vec3f(0.80, 0.90, 1.0) * lamp + lit * 0.8) * steel.x * (1.0 - 0.38 * scour * (0.6 + 0.4 * noise(cell * 0.8)));
  // Heat soaked into the plate glows red after the fire has gone.
  ground += vec3f(0.95, 0.20, 0.04) * smoothstep(0.35, 5.0, d.z) * (0.45 + 0.55 * steel.x) * U.calm;
  ground *= 1.0 - 0.55 * solid;

  // A light from the upper left picks out the edges of the layers.
  let g = 1.0 / ${AIR}.0;
  let rise = vec2f(read(body, air + vec2f(g, 0.0)).x - read(body, air - vec2f(g, 0.0)).x, read(body, air + vec2f(0.0, g)).x - read(body, air - vec2f(0.0, g)).x);
  let shape = clamp(dot(rise / (1.0 + length(rise)), vec2f(0.55, 0.75)), -0.6, 0.6);
  let grain = 0.94 + 0.12 * hash(floor(cell * 3.0));
  let cold = clamp(1.0 - hot * 0.4, 0.0, 1.0) * c.a;
  c = vec4f(c.rgb * mix(1.0, 0.84 * (1.0 + 0.6 * shape) * grain, cold) + far * c.a * 0.22, c.a);

  var out = ground * (1.0 - clamp(c.a, 0.0, 1.0)) + c.rgb;
  // Smoke and dust hide what is under them and catch the light.
  let curl = 0.5 + 0.75 * noise(cell * 0.11 + b.xy * 2.0) + 0.4 * noise(cell * 0.31 + 17.0) * noise(cell * 0.8) ;
  let fog = 1.0 - exp(-(d.x * 0.5 + d.y * 0.75) * curl);
  let tint = mix(vec3f(0.62, 0.60, 0.58), vec3f(0.34, 0.30, 0.28), d.x / (d.x + d.y + 0.01));
  out = mix(out, tint * (0.34 + far * 4.0), fog * (1.0 - 0.55 * clamp(c.a, 0.0, 1.0)));
  // Shock fronts catch the light as well.
  let edge = length(b.xy);
  let ridge = edge * edge / (0.004 + edge * edge) * (0.22 + min(edge, 1.0));
  out += (vec3f(0.55, 0.66, 0.78) * 0.42 + far * 3.0) * ridge * (0.55 + 0.45 * dot(sharp / (length(sharp) + 1e-3), vec2f(0.6, -0.8))) * U.air * (1.0 - 0.7 * solid);

  out += read(glow, to).rgb * U.bloom;
  out *= U.exposure;
  let edgeDark = 1.0 - 0.42 * pow(length(in.uv - 0.5) * 1.35, 3.0);
  out = film(out * edgeDark, 0.55 + 0.45 * U.calm);
  out += (hash(in.at.xy + U.phase * 61.0) - 0.5) * 0.016;
  return vec4f(out, 1.0);
}
`;
