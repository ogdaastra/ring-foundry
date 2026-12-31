import { BALL, NR, NZ } from './plume';

/** Cloud seen through its slice. The slice is spun round the axis, then ruffled so it does not look turned on a lathe. */
export const cloudVertex = /* glsl */`
out vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const cloudFragment = /* glsl */`
precision highp float;
precision highp sampler3D;
in vec3 vWorld;
out vec4 result;
uniform sampler2D uSlice;
uniform sampler3D uNoise;
uniform sampler2D uDepth;
uniform vec2 uPixels;
uniform vec2 uNearFar;
uniform vec3 uEye;
uniform vec3 uAhead;
uniform vec3 uSun;
uniform vec3 uSunColour;
uniform vec3 uSky;
uniform vec2 uLean;
uniform float uCell;
uniform float uTime;
uniform float uRagged;
uniform float uBlue;
uniform float uViolet;
uniform float uGlow;

const vec2 GRID = vec2(${NR}.0, ${NZ}.0);
const int STEPS = 46;

vec3 slice(vec3 q) {
  vec3 s = texture(uSlice, vec2(length(q.xz) / GRID.x, q.y / GRID.y)).rgb;
  s *= s;
  s.g *= 2.0;
  return s;
}

vec3 upright(vec3 q) {
  q.xz -= uLean * q.y * (0.5 + q.y * 0.006);
  return q;
}

/** Colour of something this hot. Invented, like the rest: orange fire, or blue-white where fuel lit. */
vec3 fire(float h) {
  vec3 warm = vec3(1.0, 0.16, 0.02) * smoothstep(0.04, 0.35, h) + vec3(1.0, 0.62, 0.16) * smoothstep(0.25, 0.8, h) + vec3(0.9, 1.0, 0.85) * smoothstep(0.75, 1.5, h);
  vec3 cold = vec3(0.35, 0.12, 0.7) * smoothstep(0.04, 0.3, h) + vec3(0.25, 0.7, 1.0) * smoothstep(0.2, 0.8, h) + vec3(1.0, 1.0, 1.1) * smoothstep(0.7, 1.5, h);
  return mix(warm, cold, uBlue * smoothstep(0.15, 0.7, h));
}

void main() {
  vec3 ray = normalize(vWorld - uEye);
  vec3 lo = vec3(-GRID.x, 0.0, -GRID.x) * uCell;
  vec3 hi = vec3(GRID.x, GRID.y, GRID.x) * uCell;
  float slack = GRID.y * uCell * 0.6;
  lo.xz -= slack * abs(uLean) * 1.2;
  hi.xz += slack * abs(uLean) * 1.2;
  vec3 a = (lo - uEye) / ray;
  vec3 b = (hi - uEye) / ray;
  vec3 near = min(a, b);
  vec3 far = max(a, b);
  float from = max(0.0, max(near.x, max(near.y, near.z)));
  float to = min(far.x, min(far.y, far.z));
  float d = texture(uDepth, gl_FragCoord.xy / uPixels).r * 2.0 - 1.0;
  float solid = 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - d * (uNearFar.y - uNearFar.x));
  to = min(to, solid / max(0.05, dot(ray, uAhead)));
  if (to <= from) { result = vec4(0.0, 0.0, 0.0, 1.0); return; }

  float stride = (to - from) / float(STEPS);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = from + stride * grain;
  float clear = 1.0;
  vec3 light = vec3(0.0);
  float along = max(0.0, dot(ray, uSun));
  float rim = 0.75 + 0.9 * pow(along, 6.0);
  for (int i = 0; i < STEPS; i++, t += stride) {
    vec3 q = upright((uEye + ray * t) / uCell);
    if (q.y < 0.0) continue;
    // Skip empty air before paying for the ruffling.
    float reach = length(q.xz);
    if (reach > GRID.x - 1.0) continue;
    float up = smoothstep(2.0, 22.0, q.y);
    vec3 big = texture(uNoise, q * 0.017 - vec3(0.0, uTime * 0.012, 0.0)).rgb - 0.5;
    vec3 small = texture(uNoise, q * 0.062 - vec3(0.0, uTime * 0.03, 0.0)).rgb;
    vec3 p = q + big * (3.0 + 11.0 * uRagged) * (0.25 + 0.75 * up) * 2.0 + (small - 0.5) * 3.2;
    p.y = max(p.y, 0.3);
    vec3 s = slice(p);
    float thick = s.r * 1.5 + s.b * 0.8;
    // Bites taken out of thin edges make billows. The middle stays solid.
    thick = max(0.0, thick - small.r * 0.55 * (0.1 + thick * 0.55)) * 1.9;
    if (thick < 0.004 && s.g < 0.03) continue;
    vec3 s1 = slice(p + uSun * 2.5);
    vec3 s2 = slice(p + uSun * 7.0);
    vec3 s3 = slice(p + uSun * 15.0);
    float shade = exp(-(s1.r + s1.b * 0.5) * 2.2 - (s2.r + s2.b * 0.5) * 3.2 - (s3.r + s3.b * 0.5) * 4.0);
    // Folds between the billows get less light from the sky.
    float fold = 0.35 + 0.65 * smoothstep(0.25, 0.75, 1.0 - small.r * 0.6 - big.g * 0.7);
    vec3 soot = mix(vec3(0.86, 0.82, 0.79), vec3(0.62, 0.42, 0.86), uViolet * 0.75 * small.g * 1.6);
    vec3 body = mix(soot, vec3(0.74, 0.58, 0.42), clamp(s.b * 1.2 / (thick + 0.05), 0.0, 1.0));
    float ground = 0.55 + 0.45 * clamp(q.y / 30.0, 0.0, 1.0);
    vec3 seen = body * (uSunColour * shade * rim * (0.55 + 0.45 * fold) + uSky * ground * fold);
    float opaque = 1.0 - exp(-thick * 1.5 * stride / uCell);
    float hot = s.g * (0.72 + 0.56 * small.b);
    vec3 glow = fire(hot) * (hot * hot + hot * 0.12) * uGlow;
    seen += body * vec3(1.0, 0.34, 0.09) * mix(1.0, 0.4, uBlue) * (s1.g + s2.g * 0.6) * uGlow * 0.42;
    float gas = 1.0 - exp(-hot * 0.5 * stride / uCell);
    float cover = max(opaque, gas * 0.85);
    light += clear * (seen * opaque + glow * gas);
    clear *= 1.0 - cover;
    if (clear < 0.012) { clear = 0.0; break; }
  }
  result = vec4(light, clear);
}`;

export const screenVertex = /* glsl */`
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Lays the cloud over the scene, small, and keeps what is bright, for the glow. */
export const brightFragment = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 result;
uniform sampler2D uScene;
uniform sampler2D uCloud;
void main() {
  vec4 cloud = texture(uCloud, vUv);
  vec3 c = texture(uScene, vUv).rgb * cloud.a + cloud.rgb;
  float peak = max(c.r, max(c.g, c.b));
  result = vec4(min(c, vec3(40.0)) * smoothstep(1.1, 3.0, peak), 1.0);
}`;

export const blurFragment = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 result;
uniform sampler2D uFrom;
uniform vec2 uStep;
void main() {
  vec3 sum = texture(uFrom, vUv).rgb * 0.227;
  sum += (texture(uFrom, vUv + uStep * 1.385).rgb + texture(uFrom, vUv - uStep * 1.385).rgb) * 0.316;
  sum += (texture(uFrom, vUv + uStep * 3.231).rgb + texture(uFrom, vUv - uStep * 3.231).rgb) * 0.0703;
  result = vec4(sum, 1.0);
}`;

export const finalFragment = /* glsl */`
precision highp float;
in vec2 vUv;
out vec4 result;
uniform sampler2D uScene;
uniform sampler2D uCloud;
uniform sampler2D uNear;
uniform sampler2D uWide;
uniform vec2 uCentre;
uniform float uAspect;
/** Radius and strength of the front, as seen on the screen. */
uniform vec2 uFront;
uniform float uExposure;
uniform float uGlowing;
uniform float uGrain;

vec3 film(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main() {
  vec2 away = (vUv - uCentre) * vec2(uAspect, 1.0);
  float d = length(away);
  float band = (d - uFront.x) / (0.012 + uFront.x * 0.05);
  vec2 bend = (away / max(d, 1e-4)) * -band * exp(-band * band) * uFront.y / vec2(uAspect, 1.0);
  vec2 at = vUv + bend;
  vec4 cloud = texture(uCloud, at);
  vec3 c = texture(uScene, at).rgb * cloud.a + cloud.rgb;
  c += (texture(uNear, vUv).rgb * 0.35 + texture(uWide, vUv).rgb * 0.5) * uGlowing;
  c *= 1.0 + uFront.y * 6.0 * exp(-band * band) ;
  c = film(c * uExposure);
  vec2 v = vUv - 0.5;
  c *= 1.0 - dot(v, v) * 0.55;
  c = pow(c, vec3(1.0 / 2.2));
  float grain = fract(sin(dot(gl_FragCoord.xy + uGrain, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  result = vec4(c + grain * 0.018, 1.0);
}`;

export const skyFragment = /* glsl */`
precision highp float;
precision highp sampler3D;
in vec3 vWorld;
out vec4 result;
uniform vec3 uEye;
uniform vec3 uSun;
uniform sampler3D uNoise;
uniform float uDrift;
void main() {
  vec3 ray = normalize(vWorld - uEye);
  float h = max(0.0, ray.y);
  float toSun = max(0.0, dot(ray, uSun));
  vec3 c = mix(vec3(0.95, 0.62, 0.4), vec3(0.42, 0.55, 0.68), smoothstep(0.0, 0.22, h));
  c = mix(c, vec3(0.1, 0.2, 0.4), smoothstep(0.12, 0.85, h));
  c += vec3(1.0, 0.55, 0.22) * pow(toSun, 7.0) * 0.45 + vec3(1.0, 0.85, 0.6) * pow(toSun, 900.0) * 30.0;
  if (ray.y > 0.02) {
    vec2 p = ray.xz / (ray.y + 0.12);
    float n = texture(uNoise, vec3(p * vec2(0.09, 0.22) + uDrift, 0.2)).r * 0.6 + texture(uNoise, vec3(p * vec2(0.3, 0.7) + uDrift * 2.0, 0.6)).g * 0.4;
    float streak = smoothstep(0.52, 0.78, n) * smoothstep(0.02, 0.2, h) * (1.0 - h * 0.6);
    c = mix(c, vec3(1.0, 0.8, 0.66) * (0.75 + 0.5 * pow(toSun, 3.0)), streak * 0.65);
  }
  result = vec4(c, 1.0);
}`;

/** Dust and sparks that need no memory: where each one is depends only on the time. */
export const speckVertex = /* glsl */`
uniform float uT;
uniform float uSize;
uniform float uHeight;
uniform float uDusty;
uniform float uSparky;
in vec4 seed;
out vec4 vTint;
void main() {
  vec3 p;
  float width;
  if (seed.w < 0.5) {
    // The front running out along the ground.
    float r = uSize * 0.7 + 130.0 * uT * (0.93 + 0.07 * seed.y);
    float fade = exp(-r / (uSize * 13.0)) * smoothstep(0.0, 0.25, uT);
    float a = seed.x * 6.2832;
    float behind = seed.y * min(r * 0.22, 40.0);
    p = vec3(cos(a) * (r - behind), (2.0 + seed.z * 9.0) * (0.5 + uT * 0.5) * min(1.0, uSize / 22.0), sin(a) * (r - behind));
    width = (7.0 + 13.0 * seed.z) * (0.6 + uT * 0.45);
    vTint = vec4(0.72, 0.56, 0.42, 0.30 * fade * uDusty * exp(-uT * 0.22));
  } else {
    float a = seed.x * 6.2832;
    float speed = uSize * (1.3 + 2.4 * seed.y);
    float up = uSize * (1.4 + 3.2 * seed.z);
    float drag = (1.0 - exp(-uT * 0.55)) / 0.55;
    p = vec3(cos(a) * speed * drag, uSize * 0.4 + up * drag - 6.0 * uT * uT, sin(a) * speed * drag);
    if (p.y < 0.3) p.y = 0.3;
    width = 0.5 + uSize * 0.03;
    vTint = vec4(vec3(5.0, 1.9, 0.5) * exp(-uT * 0.9), uSparky * exp(-uT * 0.6));
  }
  vec4 view = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = min(900.0, width * uHeight * projectionMatrix[1][1] / max(1.0, -view.z));
  if (uT <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

export const speckFragment = /* glsl */`
precision highp float;
in vec4 vTint;
out vec4 result;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vTint.a * (1.0 - smoothstep(0.1, 1.0, d));
  if (a < 0.003) discard;
  result = vec4(vTint.rgb * a, a);
}`;

export const CLOUD_BALL = BALL;
