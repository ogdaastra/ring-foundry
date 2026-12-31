import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, Color, CustomBlending, Data3DTexture, DepthTexture, GLSL3, HalfFloatType,
  LinearFilter, LinearSRGBColorSpace, Mesh, NoBlending, NoToneMapping, OneFactor, OneMinusSrcAlphaFactor, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  Points, RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type IUniform,
} from 'three';
import { effects } from '../../fx/settings';
import { PRESETS } from '../../presets';
import { toFile } from '../../design';
import { release, seeded } from '../kit';
import type { ShotLog, ShotRecord } from '../log';
import { button, make, openShell } from '../shell';
import { RoomSound } from '../sound';
import { FRONT, arrivalAt, burstOf, gauge, shoveAt, type Burst } from './burst';
import { CAMP, GAUGES, Land, SUN, TOWER, sliceTexture } from './land';
import { BALL, CHANNELS, FRAMES, FRAME_RATE, NR, NZ, Plume } from './plume';
import {
  blurFragment, brightFragment, cloudFragment, cloudVertex, finalFragment, screenVertex, speckFragment, speckVertex,
} from './shaders';

const VIEWS = [
  { id: 'bunker', label: 'Bunker' },
  { id: 'hill', label: 'Hill' },
  { id: 'kite', label: 'Kite' },
  { id: 'close', label: 'Too close' },
] as const;
type View = (typeof VIEWS)[number]['id'];

const COUNT = 3.6;
const LONGEST = 40;

/** What the range fires when the player has not fired anything yet. */
const PRACTICE: ShotRecord = {
  fired: 0,
  name: 'Practice charge',
  file: toFile(PRESETS[0].design),
  outcome: { score: 24, coreShare: 0.4, fuelShare: 0, rest: 0.8, chain: 1.3, squeeze: 2, gap: 2, cover: 1, drift: [0, 0] },
};

/** Four different clouds of random numbers that repeat at the edges, smoothed over three sizes. */
function noiseTexture(): Data3DTexture {
  const n = 32;
  const random = seeded(12);
  const out = new Uint8Array(n * n * n * 4);
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(n * n * n);
    for (const [cells, weight] of [[4, 0.55], [8, 0.3], [16, 0.15]]) {
      const grid = Float32Array.from({ length: cells ** 3 }, random);
      const at = (x: number, y: number, z: number) => grid[(x % cells) + (y % cells) * cells + (z % cells) * cells * cells];
      for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const [px, py, pz] = [x, y, z].map((v) => (v * cells) / n);
        const [i, j, k] = [px | 0, py | 0, pz | 0];
        const [fx, fy, fz] = [px - i, py - j, pz - k].map((f) => f * f * (3 - 2 * f));
        const mix = (a: number, b: number, f: number) => a + (b - a) * f;
        const layer = (kk: number) => mix(mix(at(i, j, kk), at(i + 1, j, kk), fx), mix(at(i, j + 1, kk), at(i + 1, j + 1, kk), fx), fy);
        sum[x + y * n + z * n * n] += weight * mix(layer(k), layer(k + 1), fz);
      }
    }
    // Stretched, because sums of random numbers huddle round the middle.
    for (let i = 0; i < sum.length; i++) out[i * 4 + c] = Math.min(255, Math.max(0, (0.5 + (sum[i] - 0.5) * 1.7) * 255));
  }
  const t = new Data3DTexture(out, n, n, n);
  t.format = RGBAFormat;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const uniform = <T>(value: T): IUniform<T> => ({ value });

export function openRange(log: ShotLog) {
  const shell = openShell('The Pan, test range', 'The test range. Drag to look around. Space pauses, R fires again, and the number keys change the view.');
  const { dialog, renderer, canvas } = shell;
  if (!renderer) {
    dialog.append(make('div', { className: 'room-wait' }, make('p', { textContent: 'This browser cannot show 3D here, so the range is closed. Turning on graphics acceleration in the browser usually fixes it.' }), button('Back to the board', shell.close)));
    return;
  }

  const shots = log.all();
  const list = shots.length ? shots : [PRACTICE];
  let shot = list[0];
  let burst = burstOf(shot.outcome);
  let plume = new Plume(burst);
  const sound = new RoomSound();
  sound.air(320, 0.05);

  // ---- The page over the scene
  const picker: HTMLSelectElement = make('select', { ariaLabel: 'Shot to watch' }, ...list.map((s, i) => make('option', {
    value: String(i), textContent: s === PRACTICE ? s.name : `${s.name}, score ${s.outcome.score.toFixed(1)}`,
  })));
  picker.onchange = () => load(list[+picker.value]);
  dialog.querySelector('.room-top h2')!.after(picker);

  const card = make('article', { className: 'range-log' });
  card.setAttribute('aria-live', 'polite');
  const dials: HTMLCanvasElement = make('canvas', { role: 'img' });
  dials.setAttribute('aria-label', 'Gauge traces');
  const gauges = make('div', { className: 'room-panel range-gauges' }, dials);
  const count = make('div', { className: 'range-count', hidden: true });
  count.setAttribute('role', 'timer');
  const height = make('div', { className: 'range-height', hidden: true });
  height.setAttribute('aria-hidden', 'true');

  const again = button('Fire', () => fire(), 'again');
  const pause = button('Pause', () => { playing = !playing; if (!playing) sound.hush(); showDesk(); });
  const slider: HTMLInputElement = make('input', { type: 'range', min: '0', max: '1000', step: '1', ariaLabel: 'Moment in the shot' });
  slider.oninput = () => { t = (+slider.value / 1000) * length(); playing = false; sound.hush(); showDesk(); };
  const clock: HTMLOutputElement = make('output');
  const speed: HTMLSelectElement = make('select', {}, ...[['0.25', 'Quarter'], ['0.5', 'Half'], ['1', 'Normal'], ['3', 'Triple']].map(([value, textContent]) => make('option', { value, textContent, selected: value === '1' })));
  let view: View = 'bunker';
  const views = make('div', { className: 'range-views' }, ...VIEWS.map(({ id, label }) => {
    const b = button(label, () => look(id));
    b.dataset.view = id;
    return b;
  }));
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Where to watch from');
  const desk = make('div', { className: 'room-panel range-desk' }, again, pause,
    make('div', { className: 'time' }, slider, clock), make('label', {}, 'Speed ', speed), views);
  dialog.append(card, gauges, height, count, desk);

  // ---- The scene
  renderer.toneMapping = NoToneMapping;
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = true;
  const noise = noiseTexture();
  const land = new Land(noise);
  const camera = new PerspectiveCamera(50, 1, 0.3, 9000);
  const slice = sliceTexture(NR, NZ);

  const target = (depth: boolean, samples = 0) => {
    const r = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthBuffer: depth });
    if (depth) r.depthTexture = new DepthTexture(4, 4);
    return r;
  };
  const scene = target(true, 4);
  const cloud = target(false);
  const small = [target(false), target(false)];
  const tiny = [target(false), target(false)];

  const cu = {
    uSlice: uniform(slice), uNoise: uniform(noise), uDepth: uniform(scene.depthTexture), uPixels: uniform(new Vector2()),
    uNearFar: uniform(new Vector2(camera.near, camera.far)), uEye: uniform(new Vector3()), uAhead: uniform(new Vector3()),
    uSun: uniform(SUN), uSunColour: uniform(new Color(2.5, 1.72, 1.12)), uSky: uniform(new Color(0.26, 0.3, 0.44)),
    uLean: uniform(new Vector2()), uCell: uniform(1), uTime: uniform(0), uRagged: uniform(0), uBlue: uniform(0), uViolet: uniform(0), uGlow: uniform(1),
  };
  const cloudScene = new Scene();
  const cloudBox = new Mesh(new BoxGeometry(1, 1, 1), new ShaderMaterial({
    glslVersion: GLSL3, vertexShader: cloudVertex, fragmentShader: cloudFragment, uniforms: cu, side: BackSide, depthTest: false, depthWrite: false, blending: NoBlending,
  }));
  cloudBox.frustumCulled = false;
  cloudScene.add(cloudBox);

  const random = seeded(3);
  const seeds = new Float32Array(760 * 4);
  for (let i = 0; i < 760; i++) seeds.set([random(), random(), random(), i < 560 ? 0 : 1], i * 4);
  const speckShape = new BufferGeometry();
  speckShape.setAttribute('position', new BufferAttribute(new Float32Array(760 * 3), 3));
  speckShape.setAttribute('seed', new BufferAttribute(seeds, 4));
  const su = { uT: uniform(0), uSize: uniform(1), uHeight: uniform(1), uDusty: uniform(1), uSparky: uniform(1) };
  const specks = new Points(speckShape, new ShaderMaterial({
    glslVersion: GLSL3, vertexShader: speckVertex, fragmentShader: speckFragment, uniforms: su, transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  }));
  specks.frustumCulled = false;
  land.scene.add(specks);

  const flatScene = new Scene();
  const sheet = new Mesh(new PlaneGeometry(2, 2));
  sheet.frustumCulled = false;
  flatScene.add(sheet);
  const pass = (fragmentShader: string, uniforms: Record<string, IUniform>) =>
    new ShaderMaterial({ glslVersion: GLSL3, vertexShader: screenVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const bright = pass(brightFragment, { uScene: uniform(scene.texture), uCloud: uniform(cloud.texture) });
  const blur = pass(blurFragment, { uFrom: uniform(null), uStep: uniform(new Vector2()) });
  const fu = {
    uScene: uniform(scene.texture), uCloud: uniform(cloud.texture), uNear: uniform(small[0].texture), uWide: uniform(tiny[0].texture),
    uCentre: uniform(new Vector2()), uAspect: uniform(1), uFront: uniform(new Vector2()), uExposure: uniform(1), uGlowing: uniform(1), uGrain: uniform(0),
  };
  const last = pass(finalFragment, fu);
  const draw = (material: ShaderMaterial, to: WebGLRenderTarget | null) => {
    sheet.material = material as never;
    renderer.setRenderTarget(to);
    renderer.render(flatScene, camera);
  };

  // ---- Time and looking
  /** Seconds since the shot. Below zero it counts down. */
  let t = -COUNT;
  let playing = false;
  let wind = 0;
  let tick = 0;
  let turnX = 0;
  let turnY = 0;
  let zoom = 1;
  let orbit = 0.5;
  let topNow = 0;
  let drawnAt = -1;
  const length = () => Math.min(LONGEST, (FRAMES / FRAME_RATE - 0.2) * burst.slow);
  const cell = () => burst.size / BALL;

  function look(id: View) {
    view = id;
    turnX = turnY = 0;
    zoom = 1;
    for (const b of views.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.view === id));
  }

  function load(next: ShotRecord) {
    shot = next;
    burst = burstOf(shot.outcome);
    plume = new Plume(burst);
    sound.hush();
    showCard(false);
    fire();
  }

  function fire() {
    t = -COUNT;
    tick = 0;
    playing = true;
    sound.hush();
    showCard(false);
    showDesk();
  }

  function showDesk() {
    pause.textContent = playing ? 'Pause' : 'Play';
    pause.disabled = !playing && t >= length();
    again.textContent = t > -COUNT ? 'Fire again' : 'Fire';
  }

  const lines = (rows: [string, string][]) => {
    const dl = make('dl');
    for (const [name, value] of rows) dl.append(make('dt', { textContent: name }), make('dd', { textContent: value }));
    return dl;
  };
  /** The range chief's log. It fills in once there is something to write about. */
  let cardFor: ShotRecord | null = null;
  function showCard(done: boolean) {
    if (done && cardFor === shot) return;
    cardFor = done ? shot : null;
    const o = shot.outcome;
    if (!done) {
      card.replaceChildren(make('h3', { textContent: shot.name }), make('p', { textContent: shot === PRACTICE
        ? 'You have not fired anything yet, so Petra is setting off a practice charge. Fire a design on the board and it goes up here.'
        : 'On the tower. Everybody behind the sandbags, please.' }));
      return;
    }
    const place = [...list].sort((a, b) => b.outcome.score - a.outcome.score).indexOf(shot) + 1;
    card.replaceChildren(
      make('h3', { textContent: burst.title }),
      make('p', { textContent: `“${burst.remark}”` }),
      make('p', { textContent: 'P. Lund, range chief' }),
      lines([
        ['Score', o.score.toFixed(1)],
        ['Core used', `${Math.round(o.coreShare * 100)}%`],
        ...(o.fuelShare > 0 ? [['Fuel used', `${Math.round(o.fuelShare * 100)}%`] as [string, string]] : []),
        ['Cloud height', `${(Math.max(...plume.tops) * cell() / TOWER).toFixed(1)} towers`],
        ...(list.length > 1 ? [['Among your shots', `${place} of ${list.length}`] as [string, string]] : []),
      ]),
    );
  }

  const g = dials.getContext('2d')!;
  function drawGauges() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(dials.clientWidth * ratio);
    const h = Math.round(dials.clientHeight * ratio);
    if (!w || !h) return;
    if (dials.width !== w || dials.height !== h) { dials.width = w; dials.height = h; }
    g.clearRect(0, 0, w, h);
    const span = 6;
    const row = h / 3;
    g.font = `500 ${13 * ratio}px 'National Park', sans-serif`;
    g.lineWidth = 1.6 * ratio;
    GAUGES.forEach((r, i) => {
      const mid = row * (i + 0.68);
      const tall = row * 0.52;
      g.strokeStyle = '#46554d';
      g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();
      const peak = shoveAt(r, burst);
      const here = t >= arrivalAt(r, burst) + 0.05;
      g.fillStyle = '#b3c0b6';
      g.textAlign = 'left';
      g.fillText(`${'ABC'[i]}, ${r} paces`, 0, row * i + 13 * ratio);
      g.textAlign = 'right';
      g.fillStyle = here ? '#ffb547' : '#b3c0b6';
      g.fillText(here ? `${peak.toFixed(1)} shoves` : 'waiting', w, row * i + 13 * ratio);
      if (t <= 0) return;
      g.strokeStyle = ['#ff8d5c', '#ffb547', '#7fd6c2'][i];
      g.beginPath();
      const upTo = Math.min(t, span);
      // All three share one scale, up to a shove that bends the needle.
      const scale = tall / Math.max(shoveAt(GAUGES[0], burst), 0.5);
      for (let x = 0; x <= (upTo / span) * w; x += ratio) {
        const y = mid - gauge((x / w) * span, r, burst) * scale;
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    });
  }

  /** Uploads the cloud as it is at this moment, mixed from the two nearest pictures. */
  function showCloud(at: number) {
    const f = Math.min(Math.max(0, at * FRAME_RATE), plume.ready - 1.001);
    if (f === drawnAt) return;
    drawnAt = f;
    const i = Math.max(0, Math.floor(f));
    const j = Math.min(i + 1, plume.ready - 1);
    const k = f - i;
    const size = NR * NZ * CHANNELS;
    const out = slice.image.data as unknown as Uint8Array;
    const { frames } = plume;
    for (let n = 0, a = i * size, b = j * size; n < size; n++) out[n] = frames[a + n] * (1 - k) + frames[b + n] * k;
    slice.needsUpdate = true;
    topNow = plume.tops[i] * (1 - k) + plume.tops[j] * k;
  }

  /** Brightness of the burst over time: a flash, a long red glow, and a second flash when the fuel lights. */
  function glow(at: number): number {
    if (at < 0) return 0;
    const calm = effects().calmLight;
    const rise = calm ? Math.min(1, at / 0.8) : Math.min(1, at / 0.05);
    const flash = Math.exp(-at / 0.28) * (calm ? 0.8 : 5.5) + Math.exp(-at / 1.6) * 1.1;
    const second = burst.second && at > 0.55 ? (Math.exp(-(at - 0.55) / 0.4) * (calm ? 0.7 : 5) + Math.exp(-(at - 0.55) / 2) * 0.9) * burst.second * (calm ? Math.min(1, (at - 0.55) / 0.8) : 1) : 0;
    return (flash * burst.heat + second) * rise;
  }

  let tall = 60;
  const eye = new Vector3();
  const aim = new Vector3();
  const seen = new Vector3();
  const right = new Vector3();
  function aimCamera(dt: number, aspect: number) {
    const still = effects().calmMotion;
    const now = Math.max(60, topNow * cell());
    // The view opens up smoothly while the cloud grows, and at once after a jump.
    tall = Math.abs(now - tall) > 90 ? now : tall + (now - tall) * Math.min(1, dt * 3);
    let fov = 46;
    /** Points the camera so that the ground and the top of the cloud are both in the picture. */
    const fit = (least: number) => {
      const away = Math.hypot(eye.x, eye.z);
      const low = Math.atan((-2 - eye.y) / away) - 0.13;
      const high = Math.max(low + (least * Math.PI) / 180, Math.atan((tall * 1.17 - eye.y) / away) + 0.05);
      fov = Math.min(84, ((high - low) * 180) / Math.PI);
      aim.set(0, eye.y + Math.tan((low + high) / 2) * away, 0);
    };
    if (view === 'bunker') { eye.set(3.4, 2.6, 706 + CAMP); fit(40); }
    else if (view === 'hill') { eye.set(-560, 120, 640); fit(34); }
    else if (view === 'close') { eye.set(20, 2.2, 135); fit(60); }
    else {
      if (!still && playing) orbit += dt * 0.05;
      const r = Math.max(210, burst.size * 9.5);
      eye.set(Math.sin(orbit) * r, 50 + burst.size * 3, Math.cos(orbit) * r);
      fit(44);
    }
    // Narrow windows need a wider lens to fit the same things in.
    camera.fov = Math.min(100, (fov * (aspect < 1 ? 1.45 : 1)) / zoom);
    camera.aspect = aspect;
    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.rotateOnWorldAxis(seen.set(0, 1, 0), turnX);
    camera.rotateX(turnY);
    const since = t - arrivalAt(eye.length(), burst);
    if (!still && since > 0 && t > 0) {
      const shake = Math.min(1, shoveAt(eye.length(), burst) * 0.5) * Math.exp(-since * 1.5) * 0.022;
      camera.rotateX(Math.sin(since * 47) * shake);
      camera.rotateZ(Math.sin(since * 39 + 1) * shake * 0.8);
      camera.rotateY(Math.sin(since * 53 + 2) * shake * 0.6);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  let size = '';
  function resize(w: number, h: number) {
    const ratio = shell.ratio();
    const key = `${w} ${h} ${ratio}`;
    if (key === size) return;
    size = key;
    renderer!.setPixelRatio(ratio);
    renderer!.setSize(w, h, false);
    const [x, y] = [Math.round(w * ratio), Math.round(h * ratio)];
    scene.setSize(x, y);
    // Smoke is soft, so half the pixels each way are plenty.
    const half = effects().detail === 'light' ? 0.36 : 0.5;
    cloud.setSize(Math.ceil(x * half), Math.ceil(y * half));
    small.forEach((r) => r.setSize(x >> 2, y >> 2));
    tiny.forEach((r) => r.setSize(x >> 4, y >> 4));
  }

  const gaze = new Vector3();
  shell.run((dt, w, h) => {
    // The cloud is worked out ahead of time, a little every frame.
    if (!plume.done) plume.work(t < -0.2 ? 11 : 5);
    const rate = t < 0 ? 1 : +speed.value;
    const before = t;
    if (playing) t += dt * rate;
    if (!effects().calmMotion) wind += dt * (t < 0 || !playing ? 1 : rate);
    const known = ((plume.ready - 1) / FRAME_RATE) * burst.slow;
    if (t > known) t = Math.max(before, Math.min(t, known));
    if (t >= length()) { t = length(); if (playing) { playing = false; showDesk(); } }

    if (playing && t < 0) {
      const left = Math.ceil(-t);
      if (left !== tick && left <= 3) { tick = left; sound.beep(left === 1 ? 990 : 660); }
      count.textContent = left <= 3 ? String(left) : '';
    }
    count.hidden = !(playing && t < 0);
    const heard = arrivalAt(eye.length(), burst);
    if (playing && before < heard && t >= heard && t > 0) sound.boom(Math.min(1, 0.2 + shoveAt(eye.length(), burst) * 0.22 + burst.size / 120));
    // The log only comes back once the first minute of fuss is over, so it never hides the flash.
    if (t < 0) showCard(false); else if (t > Math.min(9, length() * 0.6)) showCard(true);
    card.toggleAttribute('data-off', t >= 0 && t <= Math.min(9, length() * 0.6));

    const shown = Math.max(0, t) / burst.slow;
    showCloud(shown);
    resize(w, h);
    aimCamera(dt, w / h);
    const light = glow(t / Math.sqrt(burst.slow));
    land.pose(t, wind, burst, light, Math.min(1, topNow / 40) * burst.size * 3, effects().calmMotion);
    land.sky.uniforms.uEye.value.copy(camera.position);
    land.sky.uniforms.uDrift.value = wind * 0.0012;

    const c = cell();
    cloudBox.visible = t >= 0;
    const spread = 1 + 1.4 * Math.max(Math.abs(burst.lean[0]), Math.abs(burst.lean[1]));
    cloudBox.scale.set(NR * 2 * c * spread, NZ * c, NR * 2 * c * spread);
    cloudBox.position.y = (NZ * c) / 2;
    cu.uEye.value.copy(camera.position);
    cu.uAhead.value.copy(camera.getWorldDirection(gaze));
    cu.uLean.value.set(...burst.lean);
    cu.uCell.value = c;
    cu.uTime.value = shown;
    cu.uRagged.value = burst.ragged;
    cu.uBlue.value = burst.blue;
    cu.uViolet.value = burst.violet;
    cu.uGlow.value = (3.4 + light * 1.6) * (1 - 0.72 * burst.blue);
    cu.uPixels.value.set(cloud.width, cloud.height);
    su.uT.value = Math.max(0, t);
    su.uSize.value = burst.size;
    su.uHeight.value = scene.height * 0.5;
    su.uDusty.value = 0.35 + 0.65 * burst.heat;
    su.uSparky.value = burst.heat;

    renderer.setRenderTarget(scene);
    renderer.render(land.scene, camera);
    renderer.setRenderTarget(cloud);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    if (cloudBox.visible) renderer.render(cloudScene, camera);
    draw(bright, small[0]);
    for (const [from, to, step] of [[small[0], small[1], [1, 0]], [small[1], small[0], [0, 1]], [small[0], tiny[1], [2, 0]], [tiny[1], tiny[0], [0, 1]], [tiny[0], tiny[1], [1, 0]], [tiny[1], tiny[0], [0, 1.6]]] as const) {
      blur.uniforms.uFrom.value = from.texture;
      blur.uniforms.uStep.value.set(step[0] / from.width, step[1] / from.height);
      draw(blur, to);
    }

    // The front bends light where its edge is seen from the side.
    seen.set(0, burst.size * 0.6, 0).project(camera);
    fu.uCentre.value.set(seen.x * 0.5 + 0.5, seen.y * 0.5 + 0.5);
    fu.uAspect.value = w / h;
    const front = burst.size * 0.7 + FRONT * t;
    const away = camera.position.length();
    const strength = t > 0 && front < away * 0.95 && seen.z < 1 ? 0.012 * Math.min(1, shoveAt(front, burst) / 5) : 0;
    right.set(front, 0, 0);
    fu.uFront.value.set((front / Math.sqrt(Math.max(1, away * away - front * front))) / (2 * Math.tan((camera.fov * Math.PI) / 360)), strength);
    fu.uExposure.value = 0.62 / (1 + light * (effects().calmLight ? 0.5 : 0.22));
    fu.uGlowing.value = effects().calmLight ? 0.4 : 1;
    fu.uGrain.value = effects().calmMotion ? 0 : (wind * 60) % 97;
    draw(last, null);

    // A mark at the top of the cloud.
    seen.set(0, topNow * c, 0).addScaledVector(right.set(burst.lean[0], 0, burst.lean[1]), topNow * c).project(camera);
    const inView = t > 2 && seen.z < 1 && Math.abs(seen.x) < 0.95 && Math.abs(seen.y) < 0.98 && topNow > 0;
    height.hidden = !inView;
    if (inView) {
      height.style.transform = `translate(${(seen.x * 0.5 + 0.5) * w + 14}px, ${(0.5 - seen.y * 0.5) * h}px)`;
      height.textContent = `${((topNow * c) / TOWER).toFixed(1)} towers high`;
    }
    drawGauges();
    slider.value = String(Math.max(0, (t / length()) * 1000));
    clock.textContent = t < 0 ? 'Ready' : `${t.toFixed(1)} s`;
  });

  // ---- Hands
  let held: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => { held = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!held) return;
    const k = 0.0022 * (camera.fov / 46);
    const dx = (e.clientX - held.x) * k;
    held.x = e.clientX;
    if (view === 'kite') orbit -= dx * 1.6;
    else turnX += dx;
    turnY = Math.min(1.1, Math.max(-0.7, turnY + (e.clientY - held.y) * k));
    held.y = e.clientY;
  });
  for (const name of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(name, () => { held = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom = Math.min(4, Math.max(0.6, zoom * Math.exp(-e.deltaY * 0.001))); }, { passive: false });
  dialog.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || (tag === 'INPUT' && e.key.startsWith('Arrow'))) return;
    const n = +e.key;
    if (e.key === ' ' && tag !== 'BUTTON') pause.click();
    else if (e.key.toLowerCase() === 'r') fire();
    else if (n >= 1 && n <= VIEWS.length) look(VIEWS[n - 1].id);
    else if (e.key === 'ArrowLeft') turnX += 0.05;
    else if (e.key === 'ArrowRight') turnX -= 0.05;
    else if (e.key === 'ArrowUp') turnY = Math.min(1.1, turnY + 0.04);
    else if (e.key === 'ArrowDown') turnY = Math.max(-0.7, turnY - 0.04);
    else return;
    e.preventDefault();
  });

  shell.onClose(() => {
    sound.end();
    release(land.scene);
    release(cloudScene);
    release(flatScene);
    for (const r of [scene, cloud, ...small, ...tiny]) r.dispose();
    for (const m of [bright, blur, last]) m.dispose();
    noise.dispose();
    slice.dispose();
  });

  renderer.shadowMap.needsUpdate = true;
  look('bunker');
  showCard(false);
  showDesk();
  fire();
  // test/rooms.mjs reads and sets these, because a test cannot watch a cloud.
  Object.assign(dialog, { range: { state: () => ({ t, playing, view, kind: burst.kind, ready: plume.ready, top: topNow, calls: renderer.info.render.calls }), jump: (to: number) => {
    while (!plume.done && (plume.ready - 2) / FRAME_RATE < to / burst.slow) plume.advance();
    playing = false;
    t = to;
    showDesk();
  }, burst: (): Burst => burst } });
}

