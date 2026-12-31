import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Euler, Group, InstancedMesh,
  LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { Kit, matt, painted, seeded } from '../kit';
import { STOCKPILES, TESTS } from './exhibits';

/** Materials that many exhibits share, so that they can be drawn together. */
export function sharedMaterials() {
  return {
    stone: matt(0x2e3331, { roughness: 0.45 }),
    pale: matt(0xd9d4c6, { roughness: 0.7 }),
    wood: matt(0x7a4f2e, { roughness: 0.55 }),
    darkWood: matt(0x3f291b, { roughness: 0.5 }),
    brass: matt(0xc89b4a, { roughness: 0.28, metalness: 0.95 }),
    steel: matt(0xc9ced0, { roughness: 0.22, metalness: 0.95 }),
    grey: matt(0x7e8784, { roughness: 0.5, metalness: 0.35 }),
    black: matt(0x17191a, { roughness: 0.6 }),
    red: matt(0xa63322, { roughness: 0.5 }),
    paper: matt(0xf0e8d4, { roughness: 0.95 }),
    earth: matt(0x9c4a26, { roughness: 1 }),
    sand: matt(0xe6d3a4, { roughness: 1 }),
    leaf: matt(0x5f7d49, { roughness: 1 }),
    concrete: matt(0xa7a59d, { roughness: 0.95 }),
    glass: new MeshStandardMaterial({ color: 0xcfe4e2, transparent: true, opacity: 0.13, roughness: 0.05, metalness: 0.1, depthWrite: false }),
    water: matt(0x05080b, { roughness: 0.06, metalness: 0.55 }),
  };
}
export type Shared = ReturnType<typeof sharedMaterials>;

export interface Model {
  object: Group;
  /** Radius that visitors cannot walk into. */
  solid: number;
  /** Called while the visitor is near, with the seconds the museum has been open. */
  move?: (time: number) => void;
}

type Build = (m: Shared) => Model;

const plinth = (k: Kit, m: Shared, w: number, h: number, d: number, top = m.stone) => {
  k.box(top, w, h, d, 0, h / 2, 0);
  k.box(m.black, w + 0.08, 0.08, d + 0.08, 0, 0.04, 0);
};

const glassCase = (k: Kit, m: Shared, w: number, h: number, d: number, y: number) => {
  k.box(m.glass, w, h, d, 0, y + h / 2, 0);
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) k.box(m.brass, 0.018, h, 0.018, x, y + h / 2, z);
  for (const x of [-w / 2, w / 2]) k.box(m.brass, 0.018, 0.018, d, x, y + h, 0);
  for (const z of [-d / 2, d / 2]) k.box(m.brass, w, 0.018, 0.018, 0, y + h, z);
};

const lathe = (points: [number, number][], sides = 32) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), sides);

const done = (k: Kit, solid: number, move?: Model['move'], ...extra: Group[]): Model => {
  const object = k.build();
  if (extra.length) object.add(...extra);
  return { object, solid, move };
};

/** Many copies of one shape, each with its own place and colour. */
function copies(geometry: BufferGeometry, material: MeshStandardMaterial, places: { at: Vector3; turn?: Euler; size?: number; colour?: number }[]) {
  const mesh = new InstancedMesh(geometry, material, places.length);
  const q = new Quaternion();
  const s = new Vector3();
  const c = new Color();
  const matrix = new Matrix4();
  places.forEach(({ at, turn, size = 1, colour }, i) => {
    q.setFromEuler(turn ?? new Euler());
    mesh.setMatrixAt(i, matrix.compose(at, q, s.setScalar(size)));
    if (colour !== undefined) mesh.setColorAt(i, c.setHex(colour));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** A hull seen from the side as `side` and from above as `width`, both from bow to stern. */
function hull(length: number, width: number, depth: number): BufferGeometry {
  const n = 24;
  const ribs = 10;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const beam = (width / 2) * Math.min(1, Math.sin(Math.min(1, u * 1.7 + 0.02) * Math.PI / 2) ** 0.8) * (u > 0.85 ? 1 - (u - 0.85) * 1.6 : 1);
    const sheer = 0.14 * depth * ((1 - u) ** 3 * 5 + u ** 4 * 1.4);
    for (let j = 0; j <= ribs; j++) {
      const a = (j / ribs - 0.5) * Math.PI;
      const flat = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.75;
      position.push((u - 0.5) * length + (1 - Math.cos(a)) * (u < 0.1 ? -0.05 : 0) * length, sheer - Math.cos(a) ** 0.8 * depth * (0.55 + 0.45 * Math.min(1, u * 4)), flat * beam);
      if (i < n && j < ribs) {
        const k = i * (ribs + 1) + j;
        index.push(k, k + 1, k + ribs + 1, k + 1, k + ribs + 2, k + ribs + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const sputnik: Build = (m) => {
  const k = new Kit();
  k.ball(m.steel, 0.29, 0, 0, 0);
  k.add(m.steel, new TorusGeometry(0.291, 0.008, 6, 48), { turn: [Math.PI / 2, 0, 0] });
  for (const [a, tilt] of [[0.5, 0.62], [-0.5, 0.62], [Math.PI - 0.5, 0.62], [Math.PI + 0.5, 0.62]]) {
    const way = new Vector3(-Math.cos(tilt), Math.sin(a) * Math.sin(tilt), Math.cos(a) * Math.sin(tilt)).normalize();
    const from = way.clone().multiplyScalar(0.24);
    const to = way.clone().multiplyScalar(2.1);
    k.bar(m.steel, 0.008, [from.x, from.y, from.z], [to.x, to.y, to.z]);
  }
  const ball = k.build();
  ball.rotation.set(0.1, 0.8, 0.35);
  const hang = new Group();
  hang.add(ball);
  hang.position.y = 2.35;
  const rest = new Kit();
  rest.bar(m.black, 0.004, [0, 2.6, 0], [0, 4.6, 0]);
  rest.rod(m.stone, 1.1, 0.12, 0, 0.06, 0, undefined, 48);
  rest.add(m.brass, new TorusGeometry(1.1, 0.015, 6, 64), { at: [0, 0.12, 0], turn: [Math.PI / 2, 0, 0] });
  return done(rest, 1.15, (t) => { hang.rotation.y = t * 0.12; }, hang);
};

const desk: Build = (m) => {
  const k = new Kit();
  k.box(m.stone, 2.4, 0.1, 1.9, 0, 0.05, 0);
  k.box(m.wood, 0.75, 0.04, 0.48, 0, 0.82, 0, [0.09, 0, 0]);
  k.box(m.wood, 0.72, 0.03, 0.44, 0, 0.68, 0);
  for (const x of [-0.34, 0.34]) {
    k.box(m.wood, 0.02, 0.14, 0.44, x, 0.75, 0);
    k.bar(m.grey, 0.016, [x, 0.68, 0.18], [x, 0.1, 0.26]);
    k.bar(m.grey, 0.016, [x, 0.68, -0.18], [x, 0.1, -0.26]);
    k.bar(m.grey, 0.014, [x, 0.12, -0.26], [x, 0.12, 0.26]);
  }
  k.rod(m.black, 0.025, 0.03, 0.28, 0.86, -0.17);
  k.box(m.paper, 0.2, 0.004, 0.28, -0.05, 0.85, 0.02, [0.09, 0.15, 0]);
  // The chair, pushed back in a hurry.
  k.box(m.wood, 0.38, 0.03, 0.36, 0.12, 0.54, 0.62, [0, 0.3, 0]);
  k.box(m.wood, 0.36, 0.18, 0.02, 0.18, 0.86, 0.79, [0.12, 0.3, 0]);
  for (const [x, z] of [[-0.04, 0.5], [0.27, 0.43], [0, 0.82], [0.31, 0.74]]) k.bar(m.grey, 0.012, [x, 0.53, z], [x, 0.1, z]);
  for (const x of [0.03, 0.33]) k.bar(m.grey, 0.012, [x, 0.53, 0.76], [x, 0.9, 0.81]);
  const poster = painted(512, 720, (g) => {
    g.fillStyle = '#e8c65a'; g.fillRect(0, 0, 512, 720);
    g.fillStyle = '#2d2a26'; g.font = '700 86px "National Park", sans-serif'; g.textAlign = 'center';
    g.fillText('DUCK', 256, 110); g.font = '700 50px "National Park", sans-serif'; g.fillText('and', 256, 165);
    g.font = '700 86px "National Park", sans-serif'; g.fillText('COVER', 256, 245);
    g.fillStyle = '#3e6b45'; g.beginPath(); g.ellipse(256, 500, 170, 120, 0, Math.PI, 0); g.fill();
    g.fillStyle = '#2f5235'; for (const x of [150, 220, 290, 360]) { g.beginPath(); g.ellipse(x, 455, 26, 20, 0, 0, 7); g.fill(); }
    g.fillStyle = '#8fae62'; g.beginPath(); g.ellipse(110, 500, 34, 26, 0, 0, 7); g.fill();
    g.fillRect(150, 500, 46, 40); g.fillRect(320, 500, 46, 40);
    g.fillStyle = '#2d2a26'; g.beginPath(); g.arc(100, 494, 5, 0, 7); g.fill();
    g.font = '500 30px "National Park", sans-serif'; g.fillText('Drawn for this museum', 256, 640);
  });
  const sheet = new Mesh(new PlaneGeometry(0.9, 1.27), matt(0xffffff, { map: poster, roughness: 0.9 }));
  sheet.position.set(0, 2.05, -1.28);
  const g = new Group();
  g.add(sheet);
  return done(k, 1.3, undefined, g);
};

const columns: Build = (m) => {
  const k = new Kit();
  k.box(m.stone, 4.6, 0.3, 1.1, 0, 0.15, 0);
  const most = Math.max(...STOCKPILES.map(([, n]) => n));
  STOCKPILES.forEach(([, n], i) => {
    const h = Math.max(0.006, (n / most) * 2.5);
    k.box(m.red, 0.3, h, 0.3, -2 + i * 0.5, 0.3 + h / 2, -0.1);
  });
  const words = painted(2048, 128, (g) => {
    g.fillStyle = '#2e3331'; g.fillRect(0, 0, 2048, 128);
    g.fillStyle = '#ece4d0'; g.font = '700 54px "National Park", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    STOCKPILES.forEach(([year], i) => g.fillText(String(year), ((0.3 + i * 0.5) / 4.6) * 2048, 66));
  });
  const strip = new Mesh(new PlaneGeometry(4.6, 0.29), matt(0xffffff, { map: words }));
  strip.position.set(0, 0.15, 0.552);
  const g = new Group();
  g.add(strip);
  return done(k, 2.4, undefined, g);
};

const wall: Build = (m) => {
  const k = new Kit();
  const paint = (seed: number) => painted(512, 1024, (g) => {
    g.fillStyle = '#a9a79f'; g.fillRect(0, 0, 512, 1024);
    const random = seeded(seed);
    const tints = ['#d8432b', '#f2b134', '#2f7fb8', '#3f9d63', '#e9e4d4', '#7a4fa0', '#1c211f'];
    for (let i = 0; i < 44; i++) {
      g.strokeStyle = tints[Math.floor(random() * tints.length)];
      g.lineWidth = 8 + random() * 30;
      g.lineCap = 'round';
      g.beginPath();
      const [x, y] = [random() * 512, 190 + random() * 800];
      g.moveTo(x, y);
      g.bezierCurveTo(x + (random() - 0.5) * 300, y + (random() - 0.5) * 300, x + (random() - 0.5) * 300, y + (random() - 0.5) * 300, x + (random() - 0.5) * 260, y + (random() - 0.5) * 260);
      g.stroke();
    }
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(90,88,80,${random() * 0.35})`; g.fillRect(random() * 512, random() * 1024, 2 + random() * 4, 2 + random() * 4); }
  });
  const g = new Group();
  [[-0.95, 0.12], [0.95, -0.16]].forEach(([x, turn], i) => {
    const part = new Kit();
    part.box(m.concrete, 1.2, 3.4, 0.16, 0, 1.75, 0);
    part.box(m.concrete, 1.2, 0.2, 1.3, 0, 0.1, -0.5);
    part.rod(m.concrete, 0.2, 1.2, 0, 3.5, 0, [0, 0, Math.PI / 2], 20);
    // Steel shows where the edge has been chipped away.
    for (let n = 0; n < 5; n++) part.bar(m.earth, 0.012, [(i ? -1 : 1) * 0.6, 0.6 + n * 0.6, 0], [(i ? -1 : 1) * (0.68 + (n % 2) * 0.06), 0.62 + n * 0.6, 0.02]);
    const slab = part.build();
    const face = new Mesh(new PlaneGeometry(1.2, 3.3), matt(0xffffff, { map: paint(31 + i * 6), roughness: 0.95 }));
    face.position.set(0, 1.75, 0.082);
    slab.add(face);
    slab.position.x = x;
    slab.rotation.y = turn;
    g.add(slab);
  });
  k.box(m.stone, 3.6, 0.06, 2.4, 0, 0.03, 0);
  return done(k, 1.7, undefined, g);
};

const submarine: Build = (m) => {
  const k = new Kit();
  plinth(k, m, 2.7, 0.95, 0.8);
  glassCase(k, m, 2.6, 0.75, 0.7, 0.95);
  const body = matt(0x33403f, { roughness: 0.45, metalness: 0.3 });
  k.add(body, lathe([[0, -1.05], [0.05, -1.02], [0.1, -0.85], [0.125, -0.55], [0.13, 0.4], [0.11, 0.75], [0.07, 0.95], [0, 1.03]]), { at: [0, 1.32, 0], turn: [0, 0, Math.PI / 2] });
  k.box(body, 1.75, 0.06, 0.1, -0.05, 1.45, 0);
  k.add(body, new CylinderGeometry(0.075, 0.09, 0.22, 20), { at: [-0.12, 1.57, 0], size: [2.1, 1, 0.8] });
  k.rod(m.steel, 0.008, 0.2, -0.05, 1.76, 0);
  k.rod(m.steel, 0.006, 0.14, -0.16, 1.73, 0.02);
  k.box(body, 0.16, 0.01, 0.5, 0.86, 1.3, 0);
  k.box(body, 0.14, 0.3, 0.01, 0.92, 1.32, 0);
  k.box(body, 0.12, 0.008, 0.42, -0.72, 1.4, 0);
  for (const z of [-0.07, 0, 0.07]) for (let b = 0; b < 3; b++) k.box(m.brass, 0.008, 0.075, 0.02, 1.03, 1.3, z, [b * 1.047, 0, 0]);
  for (const x of [-0.55, 0.45]) k.box(m.brass, 0.05, 0.24, 0.2, x, 1.08, 0);
  return done(k, 1.45);
};

const alarm: Build = (m) => {
  const k = new Kit();
  k.box(m.stone, 2.6, 0.08, 1.7, 0, 0.04, 0);
  k.box(m.grey, 2, 0.75, 0.75, 0, 0.45, 0);
  k.box(m.grey, 2, 0.1, 0.95, 0, 0.86, 0.08, [0.12, 0, 0]);
  k.box(m.grey, 2, 0.95, 0.35, 0, 1.35, -0.25, [-0.14, 0, 0]);
  const random = seeded(8);
  for (let i = 0; i < 34; i++) k.rod([m.red, m.pale, m.black, m.brass][i % 4], 0.016, 0.03, -0.9 + (i % 17) * 0.112, 0.935 - Math.floor(i / 17) * 0.014, 0.18 + Math.floor(i / 17) * 0.12 + random() * 0.01, undefined, 10);
  k.box(m.black, 0.5, 0.02, 0.2, 0.55, 0.93, 0.36, [0.12, 0, 0]);
  // The telephone he had to answer.
  k.box(m.black, 0.2, 0.1, 0.16, -0.72, 0.96, 0.32);
  k.rod(m.black, 0.022, 0.2, -0.72, 1.04, 0.32, [0, 0, Math.PI / 2]);
  k.add(m.steel, new TorusGeometry(0.33, 0.03, 10, 40), { at: [0, 1.38, -0.05], turn: [-0.14, 0, 0] });
  for (const x of [-0.75, 0.75]) for (const y of [1.2, 1.5]) k.rod(m.pale, 0.1, 0.03, x, y, -0.06 + (1.35 - y) * 0.14, [Math.PI / 2 - 0.14, 0, 0], 20);
  const face = painted(256, 256, (g) => {
    g.fillStyle = '#06160d'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#1f6b40'; g.lineWidth = 2;
    for (const r of [35, 70, 105]) { g.beginPath(); g.arc(128, 128, r, 0, 7); g.stroke(); }
    g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.moveTo(0, 128); g.lineTo(256, 128); g.stroke();
  });
  const screen = new Mesh(new CircleGeometry(0.32, 40), new MeshBasicMaterial({ map: face }));
  screen.position.set(0, 1.38, -0.045);
  screen.rotation.x = -0.14;
  const dots = [[-0.12, 0.17], [-0.03, 0.2], [0.06, 0.18], [0.13, 0.12], [-0.17, 0.09]].map(([x, y]) => {
    const dot = new Mesh(new CircleGeometry(0.014, 12), new MeshBasicMaterial({ color: 0xb8ffce, transparent: true }));
    dot.position.set(x, y, 0.004);
    screen.add(dot);
    return dot;
  });
  const g = new Group();
  g.add(screen);
  return done(k, 1.4, (t) => dots.forEach((d, i) => { (d.material as MeshBasicMaterial).opacity = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 1.8 - i * 0.7)); }), g);
};

const clock: Build = (m) => {
  const k = new Kit();
  const y = 2.25;
  k.rod(m.black, 1.12, 0.1, 0, y, -1.2, [Math.PI / 2, 0, 0], 64);
  k.rod(m.pale, 1.05, 0.12, 0, y, -1.19, [Math.PI / 2, 0, 0], 64);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.box(m.black, i % 3 ? 0.035 : 0.06, i % 3 ? 0.13 : 0.22, 0.02, Math.sin(a) * 0.88, y + Math.cos(a) * 0.88, -1.12, [0, 0, -a]);
  }
  // 85 seconds before twelve.
  const hand = (turn: number, length: number, width: number, z: number) => k.box(m.red, width, length, 0.02, -Math.sin(turn) * length * 0.42, y + Math.cos(turn) * length * 0.42, z, [0, 0, turn]);
  hand((85 / 3600) * Math.PI * 2, 0.92, 0.035, -1.09);
  hand((85 / 43200) * Math.PI * 2, 0.6, 0.06, -1.1);
  k.rod(m.red, 0.06, 0.05, 0, y, -1.09, [Math.PI / 2, 0, 0], 20);
  return done(k, 0.3);
};

const lanterns: Build = (m) => {
  const k = new Kit();
  const [w, d] = [5.2, 10];
  k.box(m.water, w, 0.1, d, 0, 0.2, 0);
  for (const x of [-w / 2 - 0.12, w / 2 + 0.12]) k.box(m.stone, 0.24, 0.34, d + 0.48, x, 0.17, 0);
  for (const z of [-d / 2 - 0.12, d / 2 + 0.12]) k.box(m.stone, w, 0.34, 0.24, 0, 0.17, z);
  const random = seeded(1945);
  const glow = painted(64, 64, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 64);
    fade.addColorStop(0, '#d98a3e'); fade.addColorStop(0.65, '#ffd58a'); fade.addColorStop(1, '#f7a94f');
    g.fillStyle = fade; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(70,35,10,0.8)'; g.fillRect(0, 0, 3, 64); g.fillRect(61, 0, 3, 64); g.fillRect(0, 0, 64, 3);
  });
  const lamp = new BoxGeometry(0.13, 0.18, 0.13);
  const light = new MeshStandardMaterial({ map: glow, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 1.05, roughness: 1 });
  const places: { at: Vector3; turn: Euler; colour: number }[] = [];
  while (places.length < 210) {
    const at = new Vector3((random() - 0.5) * (w - 0.35), 0.345, (random() - 0.5) * (d - 0.35));
    if (places.every((p) => p.at.distanceTo(at) > 0.2)) places.push({ at, turn: new Euler(0, random() * 3, 0), colour: random() < 0.3 ? 0xffe2c0 : 0xffffff });
  }
  const mesh = copies(lamp, light, places);
  mesh.castShadow = false;
  // A soft pool of light under each one, as if the water held it.
  const shine = new MeshBasicMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    map: painted(64, 64, (g) => {
      const f = g.createRadialGradient(32, 32, 1, 32, 32, 32);
      f.addColorStop(0, 'rgba(255,170,80,0.55)'); f.addColorStop(1, 'rgba(255,140,50,0)');
      g.fillStyle = f; g.fillRect(0, 0, 64, 64);
    }),
  });
  const pool = new InstancedMesh(new PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2), shine, places.length);
  const matrix = new Matrix4();
  places.forEach((p, i) => pool.setMatrixAt(i, matrix.makeTranslation(p.at.x, 0.256, p.at.z)));
  pool.frustumCulled = false;
  const g = new Group();
  g.add(mesh, pool);
  const q = new Quaternion();
  const e = new Euler();
  const at = new Vector3();
  const one = new Vector3(1, 1, 1);
  const move = (t: number) => {
    places.forEach((p, i) => {
      at.set(p.at.x + Math.sin(t * 0.11 + i) * 0.03, p.at.y + Math.sin(t * 0.8 + i * 1.3) * 0.006, p.at.z + Math.cos(t * 0.09 + i * 2) * 0.03);
      q.setFromEuler(e.set(Math.sin(t * 0.7 + i) * 0.03, p.turn.y + Math.sin(t * 0.05 + i) * 0.4, Math.cos(t * 0.6 + i * 2) * 0.03));
      mesh.setMatrixAt(i, matrix.compose(at, q, one));
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return done(k, 0, move, g);
};

/** One folded paper crane: a body, two wings, a neck and a tail. */
function crane(): BufferGeometry {
  const v: Record<string, [number, number, number]> = {
    bow: [0.02, 0, 0], stern: [-0.02, 0, 0], left: [0, 0.012, 0.014], right: [0, 0.012, -0.014], keel: [0, -0.012, 0],
    wingL: [0.004, 0.022, 0.058], wingR: [0.004, 0.022, -0.058], wingLb: [-0.018, 0.012, 0.01], wingRb: [-0.018, 0.012, -0.01], wingLf: [0.018, 0.012, 0.01], wingRf: [0.018, 0.012, -0.01],
    head: [0.045, 0.045, 0], beak: [0.056, 0.034, 0], neck: [0.016, 0.004, 0.005], neck2: [0.016, 0.004, -0.005], tail: [-0.05, 0.042, 0], root: [-0.016, 0.004, 0.005], root2: [-0.016, 0.004, -0.005],
  };
  const faces = ['wingLf wingL wingLb', 'wingRf wingRb wingR', 'bow left keel', 'bow keel right', 'stern keel left', 'stern right keel', 'bow right left', 'stern left right',
    'neck head neck2', 'neck2 head bow', 'neck bow head', 'head beak neck', 'root tail root2', 'root2 tail stern', 'root stern tail'];
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(faces.flatMap((f) => f.split(' ').flatMap((n) => v[n]))), 3));
  g.computeVertexNormals();
  return g;
}

const cranes: Build = (m) => {
  const k = new Kit();
  k.rod(m.stone, 1, 0.1, 0, 0.05, 0, undefined, 48);
  k.add(m.brass, new TorusGeometry(0.78, 0.012, 6, 64), { at: [0, 3.3, 0], turn: [Math.PI / 2, 0, 0] });
  k.add(m.brass, new TorusGeometry(0.42, 0.012, 6, 48), { at: [0, 3.3, 0], turn: [Math.PI / 2, 0, 0] });
  for (const a of [0, 1.57, 3.14, 4.71]) k.bar(m.black, 0.004, [Math.cos(a) * 0.78, 3.3, Math.sin(a) * 0.78], [0, 4.6, 0]);
  const tints = [0xd94f3a, 0xe98a3a, 0xf1c84b, 0x7fb069, 0x3f8fa3, 0x4c63a8, 0x8a5aa5, 0xd9789a, 0xf2ead8];
  const places: { at: Vector3; turn: Euler; size: number; colour: number }[] = [];
  const random = seeded(1000);
  const string = (r: number, a: number, n: number, tint: number) => {
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    k.bar(m.pale, 0.0015, [x, 3.3, z], [x, 3.25 - n * 0.075, z], 3);
    for (let i = 0; i < n; i++) places.push({ at: new Vector3(x, 3.2 - i * 0.075, z), turn: new Euler(0, a + i * 0.35 + random(), 0), size: 1.15, colour: tints[(tint + Math.floor(i / 6)) % tints.length] });
  };
  for (let i = 0; i < 27; i++) string(0.78, (i / 27) * 6.283, 26 + Math.round(Math.sin(i * 1.4) * 5), i % 9);
  for (let i = 0; i < 14; i++) string(0.42, (i / 14) * 6.283, 32, (i * 2) % 9);
  const mesh = copies(crane(), matt(0xffffff, { side: DoubleSide, roughness: 0.9 }), places);
  const g = new Group();
  g.add(mesh);
  return done(k, 1.05, (t) => { g.rotation.y = Math.sin(t * 0.13) * 0.09; }, g);
};

const atoll: Build = (m) => {
  const k = new Kit();
  k.rod(m.stone, 1.35, 0.8, 0, 0.4, 0, undefined, 56, 1.25);
  k.rod(matt(0x1d5c7a, { roughness: 0.12, metalness: 0.2 }), 1.28, 0.03, 0, 0.815, 0, undefined, 56);
  k.add(matt(0x55b7b4, { roughness: 0.15 }), new CircleGeometry(0.7, 48), { at: [0, 0.833, 0], turn: [-Math.PI / 2, 0, 0], size: [1.12, 0.86, 1] });
  const random = seeded(67);
  const palms = new Kit();
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * 6.283;
    if (i === 7 || i === 8 || i === 19) continue;
    const wobble = 1 + Math.sin(a * 3) * 0.07;
    const [x, z] = [Math.cos(a) * 0.8 * wobble * 1.1, Math.sin(a) * 0.66 * wobble];
    const long = 0.06 + random() * 0.05;
    k.ball(m.sand, 1, x, 0.832, z, [long, 0.016, long * 0.8]);
    k.ball(m.leaf, 1, x, 0.842, z, [long * 0.65, 0.018, long * 0.5]);
    if (i % 2) {
      const h = 0.07 + random() * 0.04;
      palms.bar(m.wood, 0.003, [x, 0.84, z], [x + 0.012, 0.84 + h, z], 4);
      for (let f = 0; f < 6; f++) palms.box(m.leaf, 0.055, 0.002, 0.011, x + 0.012 + Math.cos(f * 1.047) * 0.024, 0.835 + h, z + Math.sin(f * 1.047) * 0.024, [0, -f * 1.047, -0.35]);
    }
  }
  // An outrigger canoe on the lagoon.
  const canoe = new Kit();
  canoe.add(m.darkWood, hull(0.34, 0.045, 0.04), { at: [0, 0.022, 0] });
  canoe.rod(m.wood, 0.007, 0.24, 0, 0.01, 0.13, [0, 0, Math.PI / 2], 8);
  for (const x of [-0.06, 0.06]) canoe.bar(m.wood, 0.003, [x, 0.03, 0], [x, 0.014, 0.13], 5);
  canoe.bar(m.wood, 0.003, [0.02, 0.02, 0], [0.02, 0.3, 0], 5);
  const sail = new BufferGeometry();
  sail.setAttribute('position', new BufferAttribute(new Float32Array([0.13, 0.05, 0, 0.02, 0.32, 0.01, -0.14, 0.2, 0.02]), 3));
  sail.computeVertexNormals();
  canoe.add(matt(0xe9d9b0, { side: DoubleSide, roughness: 1 }), sail);
  const boat = canoe.build();
  boat.position.set(0.1, 0.835, 0.1);
  boat.scale.setScalar(1.15);
  return done(k, 1.4, (t) => { boat.rotation.set(Math.sin(t * 0.9) * 0.03, 0.5 + Math.sin(t * 0.1) * 0.1, 0); }, palms.build(), boat);
};

const boat: Build = (m) => {
  const k = new Kit();
  plinth(k, m, 2.5, 0.9, 0.85);
  glassCase(k, m, 2.4, 1.15, 0.75, 0.9);
  const white = matt(0xe9e4d6, { roughness: 0.6, side: DoubleSide });
  k.add(white, hull(1.8, 0.4, 0.24), { at: [0, 1.28, 0] });
  k.add(m.wood, new PlaneGeometry(1.4, 0.32), { at: [0.08, 1.265, 0], turn: [-Math.PI / 2, 0, 0] });
  k.box(white, 0.42, 0.2, 0.24, 0.42, 1.37, 0);
  k.box(m.wood, 0.46, 0.02, 0.28, 0.42, 1.48, 0);
  k.box(white, 0.2, 0.12, 0.2, 0.36, 1.55, 0);
  for (const z of [-0.06, 0, 0.06]) k.box(m.black, 0.004, 0.05, 0.04, 0.257, 1.56, z);
  k.rod(m.red, 0.035, 0.18, 0.56, 1.57, 0);
  for (const x of [-0.42, 0.1]) { k.rod(m.wood, 0.01, 0.62, x, 1.57, 0, undefined, 8); k.bar(m.wood, 0.007, [x, 1.4, 0], [x + 0.3, 1.66, 0]); }
  k.bar(m.black, 0.002, [-0.86, 1.4, 0], [-0.42, 1.87, 0], 4);
  k.bar(m.black, 0.002, [-0.42, 1.87, 0], [0.1, 1.87, 0], 4);
  k.bar(m.black, 0.002, [0.1, 1.87, 0], [0.85, 1.33, 0], 4);
  for (const x of [-0.5, 0.5]) k.box(m.brass, 0.04, 0.16, 0.24, x, 0.98, 0);
  return done(k, 1.35);
};

const steppe: Build = (m) => {
  const k = new Kit();
  k.rod(m.stone, 1.3, 0.6, 0, 0.3, 0, undefined, 56, 1.2);
  k.add(matt(0xa08d52, { roughness: 1 }), new SphereGeometry(1.2, 48, 12, 0, 6.283, 0, 0.6), { at: [0, -0.36, 0], size: [1.7, 0.84, 1.7] });
  const random = seeded(456);
  const blade = new ConeGeometry(0.006, 0.12, 3).translate(0, 0.06, 0);
  const places = Array.from({ length: 1500 }, () => {
    const a = random() * 6.283;
    const r = Math.sqrt(random()) * 1.13;
    return { at: new Vector3(Math.cos(a) * r, 0.6 + 0.045 * (1 - r * r), Math.sin(a) * r), turn: new Euler((random() - 0.5) * 0.6, random() * 6, (random() - 0.5) * 0.6 + 0.2), size: 0.5 + random() * 0.8, colour: [0xc9b56e, 0xb39a52, 0xd8c98a, 0x94894a][Math.floor(random() * 4)] };
  }).filter((p) => Math.hypot(p.at.x + 0.2, p.at.z) > 0.36);
  const grass = copies(blade, matt(0xffffff, { roughness: 1 }), places);
  grass.castShadow = false;
  const felt = matt(0xeee5d2, { roughness: 1 });
  k.rod(felt, 0.3, 0.2, -0.2, 0.72, 0, undefined, 28);
  k.add(felt, lathe([[0.32, 0], [0.24, 0.1], [0.1, 0.16], [0.05, 0.165]], 28), { at: [-0.2, 0.82, 0] });
  k.add(m.red, new TorusGeometry(0.303, 0.008, 6, 40), { at: [-0.2, 0.8, 0], turn: [Math.PI / 2, 0, 0] });
  k.box(m.red, 0.1, 0.15, 0.02, -0.2, 0.71, 0.298);
  const g = new Group();
  g.add(grass);
  return done(k, 1.35, undefined, g);
};

/** Wire mesh with see-through holes. */
const mesh = (hole?: [number, number, number]) => painted(512, 512, (g) => {
  g.clearRect(0, 0, 512, 512);
  g.strokeStyle = '#c3c9c8';
  g.lineWidth = 3;
  for (let i = -512; i < 1024; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 512, 512); g.moveTo(i + 512, 0); g.lineTo(i, 512); g.stroke(); }
  if (hole) { g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.ellipse(hole[0], hole[1], hole[2], hole[2] * 1.25, 0.2, 0, 7); g.fill(); }
});

const maralinga: Build = (m) => {
  const k = new Kit();
  k.box(m.stone, 3.2, 0.34, 1.9, 0, 0.17, 0);
  const land = new PlaneGeometry(3.05, 1.75, 60, 34);
  const p = land.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 5 + Math.sin(p.getY(i) * 3) * 1.2) * 0.022 + 0.03 + Math.sin(p.getX(i) * 40 + p.getY(i) * 9) * 0.003);
  land.computeVertexNormals();
  k.add(m.earth, land, { at: [0, 0.33, 0], turn: [-Math.PI / 2, 0, 0] });
  const random = seeded(12);
  for (let i = 0; i < 26; i++) k.ball(i % 4 ? m.leaf : m.sand, 1, (random() - 0.5) * 2.8, 0.38, -0.1 - random() * 0.6, [0.03 + random() * 0.05, 0.03 + random() * 0.03, 0.03 + random() * 0.05]);
  for (const x of [-1.4, -0.7, 0, 0.7, 1.4]) k.rod(m.grey, 0.014, 1, x, 0.85, 0.25, undefined, 8);
  for (const y of [0.55, 0.8, 1.05, 1.3]) k.bar(m.grey, 0.003, [-1.4, y, 0.25], [1.4, y, 0.25], 4);
  const sign = new Mesh(new PlaneGeometry(0.62, 0.42), matt(0xffffff, { map: painted(310, 210, (g) => {
    g.fillStyle = '#ece4d0'; g.fillRect(0, 0, 310, 210); g.strokeStyle = '#a63322'; g.lineWidth = 12; g.strokeRect(6, 6, 298, 198);
    g.fillStyle = '#a63322'; g.font = '700 52px "National Park", sans-serif'; g.textAlign = 'center'; g.fillText('KEEP OUT', 155, 122);
  }) }));
  sign.position.set(0.35, 1, 0.262);
  const g = new Group();
  g.add(sign);
  return done(k, 1.6, undefined, g);
};

const downwind: Build = (m) => {
  const k = new Kit();
  k.rod(m.stone, 1.15, 0.12, 0, 0.06, 0, undefined, 48);
  const legs: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  legs.forEach(([x, z], i) => {
    const [a, b] = legs[(i + 1) % 4];
    k.bar(m.grey, 0.018, [x * 0.42, 0.1, z * 0.42], [x * 0.07, 2.5, z * 0.07]);
    for (let n = 0; n < 4; n++) {
      const [s, t] = [0.42 - n * 0.09, 0.42 - (n + 1) * 0.09];
      k.bar(m.grey, 0.008, [x * s, 0.1 + n * 0.6, z * s], [a * t, 0.7 + n * 0.6, b * t], 5);
      k.bar(m.grey, 0.008, [x * t, 0.7 + n * 0.6, z * t], [a * t, 0.7 + n * 0.6, b * t], 5);
    }
  });
  k.box(m.red, 0.5, 0.24, 0.012, 0, 2.6, -0.5, [0, Math.PI / 2, 0]);
  k.bar(m.grey, 0.014, [0, 2.6, 0.15], [0, 2.6, -0.5]);
  k.rod(m.wood, 0.035, 0.95, 0.85, 0.55, 0.3, undefined, 8);
  k.box(m.grey, 0.17, 0.14, 0.36, 0.85, 1.08, 0.3);
  k.rod(m.grey, 0.085, 0.36, 0.85, 1.15, 0.3, [Math.PI / 2, 0, 0], 20);
  k.box(m.red, 0.01, 0.13, 0.05, 0.945, 1.22, 0.25);
  const fan = new Kit();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * 6.283;
    fan.box(m.steel, 0.1, 0.36, 0.006, Math.sin(a) * 0.4, Math.cos(a) * 0.4, 0, [0, 0.5, -a]);
  }
  fan.add(m.grey, new TorusGeometry(0.44, 0.008, 5, 40));
  fan.add(m.grey, new TorusGeometry(0.24, 0.008, 5, 32));
  fan.rod(m.grey, 0.05, 0.1, 0, 0, 0, [Math.PI / 2, 0, 0]);
  const wheel = fan.build();
  wheel.position.set(0, 2.6, 0.18);
  return done(k, 1.2, (t) => { wheel.rotation.z = -t * 0.5; }, wheel);
};

const witness: Build = (m) => {
  const k = new Kit();
  k.rod(m.stone, 1.4, 0.12, 0, 0.06, 0, undefined, 56);
  const chair = (x: number, turn: number) => {
    const c = new Kit();
    c.box(m.wood, 0.46, 0.04, 0.44, 0, 0.46, 0);
    c.box(m.wood, 0.46, 0.1, 0.025, 0, 0.92, -0.21);
    for (const s of [-0.14, 0, 0.14]) c.box(m.wood, 0.035, 0.42, 0.018, s, 0.68, -0.21);
    for (const s of [-0.21, 0.21]) { c.box(m.wood, 0.035, 0.97, 0.035, s, 0.485, -0.21); c.box(m.wood, 0.035, 0.46, 0.035, s, 0.23, 0.2); }
    const g = c.build();
    g.position.set(x, 0.12, -0.15);
    g.rotation.y = turn;
    return g;
  };
  k.rod(m.black, 0.16, 0.02, 0, 0.13, 0.5, undefined, 28);
  k.rod(m.steel, 0.011, 1.05, 0, 0.66, 0.5);
  k.bar(m.steel, 0.008, [0, 1.18, 0.5], [0, 1.3, 0.38]);
  k.add(m.steel, new CylinderGeometry(0.032, 0.026, 0.13, 16), { at: [0, 1.34, 0.34], turn: [-0.8, 0, 0] });
  return done(k, 1.45, undefined, chair(-0.52, 0.2), chair(0.52, -0.2));
};

const teeth: Build = (m) => {
  const k = new Kit();
  for (const x of [-1, 1]) for (const z of [-0.36, 0.36]) k.box(m.wood, 0.07, z > 0 ? 0.72 : 1.02, 0.07, x, z > 0 ? 0.36 : 0.51, z);
  // The top leans towards the visitor, since the teeth are as small as real ones.
  const top = new Kit();
  top.box(m.wood, 2.2, 0.14, 0.9, 0, -0.08, 0);
  top.box(matt(0x27364a, { roughness: 1 }), 2.08, 0.01, 0.78, 0, -0.004, 0);
  top.box(m.glass, 2.14, 0.08, 0.84, 0, 0.04, 0);
  for (const z of [-0.435, 0.435]) top.box(m.brass, 2.2, 0.02, 0.03, 0, 0.08, z);
  const tooth = lathe([[0.0001, 0], [0.006, 0.001], [0.0075, 0.007], [0.0055, 0.012], [0.003, 0.0125], [0.0001, 0.0105]], 10);
  const random = seeded(300);
  const places: { at: Vector3; turn: Euler; size: number }[] = [];
  const cards: { at: Vector3 }[] = [];
  for (let i = 0; i < 26; i++) for (let j = 0; j < 9; j++) {
    const [x, z] = [-0.97 + i * 0.0776, -0.33 + j * 0.0825];
    cards.push({ at: new Vector3(x, 0.002, z) });
    places.push({ at: new Vector3(x, 0.006, z - 0.008), turn: new Euler((random() - 0.5) * 0.5, random() * 6, (random() - 0.5) * 0.5), size: 2 + random() * 0.8 });
  }
  const g = top.build();
  g.position.y = 0.96;
  g.rotation.x = 0.4;
  g.add(copies(new BoxGeometry(0.066, 0.002, 0.07), matt(0xb9cfc6, { roughness: 1 }), cards), copies(tooth, matt(0xfffaf0, { roughness: 0.3 }), places));
  return done(k, 1.3, undefined, g);
};

const hotline: Build = (m) => {
  const k = new Kit();
  k.box(m.darkWood, 1.6, 0.05, 0.8, 0, 0.75, 0);
  for (const x of [-0.72, 0.72]) k.box(m.darkWood, 0.08, 0.75, 0.7, x, 0.375, 0);
  const shell = matt(0x59685f, { roughness: 0.4, metalness: 0.3 });
  k.box(shell, 0.62, 0.24, 0.5, 0, 0.9, -0.08);
  k.box(shell, 0.62, 0.1, 0.24, 0, 0.84, 0.25, [0.16, 0, 0]);
  k.add(shell, new CylinderGeometry(0.16, 0.16, 0.62, 24, 1, false, 0, Math.PI), { at: [0, 1, -0.08], turn: [0, 0, Math.PI / 2] });
  for (let r = 0; r < 4; r++) for (let i = 0; i < 10; i++) k.rod(m.black, 0.017, 0.03, -0.24 + i * 0.05 + r * 0.012, 0.915 - r * 0.009, 0.17 + r * 0.047, undefined, 10);
  k.rod(m.black, 0.03, 0.66, 0, 1.13, -0.05, [0, 0, Math.PI / 2]);
  const words = painted(512, 768, (g) => {
    g.fillStyle = '#f0e8d4'; g.fillRect(0, 0, 512, 768);
    g.fillStyle = '#2c2620'; g.font = '700 26px "Courier Prime", monospace';
    ['THE QUICK BROWN FOX', 'JUMPED OVER THE LAZY', "DOG'S BACK 1234567890"].forEach((l, i) => g.fillText(l, 60, 560 + i * 44));
  });
  const sheet = new PlaneGeometry(0.42, 0.62, 1, 16);
  const p = sheet.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, -0.35 * (p.getY(i) + 0.31) ** 2);
  sheet.computeVertexNormals();
  const paper = new Mesh(sheet, matt(0xffffff, { map: words, side: DoubleSide, roughness: 1 }));
  paper.position.set(0, 1.45, -0.03);
  const g = new Group();
  g.add(paper);
  return done(k, 1.1, undefined, g);
};

const testban: Build = (m) => {
  const k = new Kit();
  k.box(matt(0x2c5a45, { roughness: 1 }), 2.5, 0.04, 1.05, 0, 0.78, 0);
  k.box(matt(0x2c5a45, { roughness: 1 }), 2.52, 0.4, 1.07, 0, 0.6, 0);
  for (const x of [-1.1, 1.1]) for (const z of [-0.4, 0.4]) k.rod(m.darkWood, 0.04, 0.6, x, 0.3, z);
  [m.red, matt(0x23406b), m.darkWood].forEach((c, i) => {
    const x = -0.75 + i * 0.75;
    k.box(c, 0.36, 0.02, 0.46, x, 0.81, 0.18);
    k.box(m.paper, 0.32, 0.01, 0.42, x, 0.824, 0.18);
    for (let l = 0; l < 7; l++) k.box(m.grey, 0.22, 0.001, 0.006, x, 0.83, 0.04 + l * 0.035);
    k.bar(m.brass, 0.007, [x + 0.2, 0.83, 0.32], [x + 0.26, 0.835, 0.14]);
    k.rod(m.brass, 0.05, 0.02, x, 0.81, -0.12);
  });
  const map = painted(1024, 512, (g) => {
    g.fillStyle = '#2f6d8a'; g.fillRect(0, 0, 1024, 512);
    g.fillStyle = '#c9b77e';
    // Rough outlines of the continents, in degrees.
    const lands: [number, number][][] = [
      [[-165, 65], [-125, 70], [-85, 72], [-60, 55], [-68, 45], [-82, 28], [-97, 27], [-95, 17], [-82, 8], [-108, 24], [-122, 36], [-126, 50], [-150, 60]],
      [[-78, 8], [-60, 9], [-36, -7], [-42, -22], [-56, -36], [-68, -54], [-74, -48], [-71, -20], [-81, -5]],
      [[-10, 36], [-8, 44], [0, 49], [8, 56], [12, 65], [28, 71], [60, 69], [105, 77], [175, 69], [160, 60], [140, 52], [128, 38], [121, 28], [108, 18], [104, 2], [96, 17], [88, 22], [78, 8], [70, 22], [56, 26], [52, 14], [43, 14], [35, 31], [27, 38], [14, 40], [3, 42]],
      [[-16, 15], [-6, 35], [10, 37], [32, 31], [43, 12], [51, 11], [40, -10], [34, -25], [20, -35], [12, -17], [9, 4], [-8, 5]],
      [[114, -22], [131, -12], [142, -11], [153, -27], [146, -39], [131, -32], [116, -34]],
      [[-50, 60], [-22, 70], [-30, 83], [-60, 80]],
    ];
    for (const l of lands) { g.beginPath(); l.forEach(([lon, lat], i) => { const at: [number, number] = [((lon + 180) / 360) * 1024, ((90 - lat) / 180) * 512]; i ? g.lineTo(...at) : g.moveTo(...at); }); g.fill(); }
    g.fillStyle = '#e8ecea'; g.fillRect(0, 474, 1024, 38);
  });
  const ball = new Mesh(new SphereGeometry(0.24, 40, 24), matt(0xffffff, { map, roughness: 0.4 }));
  ball.position.set(0, 1.16, -0.28);
  ball.rotation.z = -0.4;
  k.add(m.brass, new TorusGeometry(0.27, 0.01, 8, 48, Math.PI * 1.15), { at: [0, 1.16, -0.28], turn: [0, 0, -2] });
  k.rod(m.brass, 0.1, 0.03, 0, 0.815, -0.28, undefined, 28);
  k.rod(m.brass, 0.014, 0.1, 0, 0.86, -0.28);
  const g = new Group();
  g.add(ball);
  return done(k, 1.4, (t) => { ball.rotation.y = t * 0.08; }, g);
};

const npt: Build = (m) => {
  const k = new Kit();
  k.rod(m.black, 1.15, 0.7, 0, 0.35, 0, undefined, 56, 1.1);
  const places: { at: Vector3; size?: number }[] = [];
  // Rings of 7, 14, 21 and so on, until every country has one.
  for (let ring = 1; places.length < 191; ring++) {
    const n = Math.min(ring * 7, 191 - places.length);
    for (let i = 0; i < n; i++) places.push({ at: new Vector3(Math.cos((i / n) * 6.283 + ring) * ring * 0.145, 0.7, Math.sin((i / n) * 6.283 + ring) * ring * 0.145) });
  }
  const rod = new CylinderGeometry(0.007, 0.007, 1, 8).translate(0, 0.5, 0);
  const mesh = copies(rod, m.brass, places);
  const tips = copies(new SphereGeometry(0.018, 12, 8).translate(0, 1, 0), m.brass, places);
  const g = new Group();
  g.add(mesh, tips);
  return done(k, 1.2, undefined, g);
};

const fence: Build = (m) => {
  const k = new Kit();
  k.box(m.stone, 3.4, 0.08, 1, 0, 0.04, 0);
  for (const x of [-1.6, 0, 1.6]) { k.rod(m.concrete, 0.05, 2.5, x, 1.3, 0, undefined, 8); k.bar(m.concrete, 0.04, [x, 2.5, 0], [x, 2.8, 0.3]); }
  for (const s of [0.05, 0.16, 0.28]) k.bar(m.grey, 0.004, [-1.6, 2.5 + s, s], [1.6, 2.5 + s, s], 4);
  const g = new Group();
  [[-0.8, undefined], [0.8, [270, 330, 105]]].forEach(([x, hole]) => {
    const wire = matt(0xffffff, { map: mesh(hole as [number, number, number] | undefined), transparent: true, alphaTest: 0.35, side: DoubleSide, metalness: 0.5, roughness: 0.4 });
    const panel = new Mesh(new PlaneGeometry(1.6, 2.4), wire);
    panel.position.set(x as number, 1.3, 0);
    g.add(panel);
  });
  const random = seeded(30);
  const tints = [0xd94f3a, 0xf1c84b, 0x6f4aa0, 0x3f9d63, 0xf2ead8, 0xd9789a];
  const ribbons = Array.from({ length: 70 }, () => ({ at: new Vector3((random() - 0.5) * 3.1, 0.5 + random() * 1.8, 0.02), turn: new Euler((random() - 0.5) * 0.5, (random() - 0.5) * 0.8, (random() - 0.5) * 0.9), size: 0.7 + random() * 0.8, colour: tints[Math.floor(random() * tints.length)] }))
    .filter((r) => Math.hypot((r.at.x - 0.84) / 0.4, (r.at.y - 0.95) / 0.65) > 1);
  g.add(copies(new PlaneGeometry(0.03, 0.26).translate(0, -0.13, 0), matt(0xffffff, { side: DoubleSide, roughness: 1 }), ribbons));
  const petals = lathe([[0.001, 0], [0.03, 0.01], [0.055, 0.03]], 7);
  g.add(copies(petals, matt(0xffffff, { side: DoubleSide, roughness: 1 }), ribbons.slice(0, 24).map((r) => ({ ...r, at: r.at.clone().add(new Vector3(0.1, 0.08, 0.02)), turn: new Euler(Math.PI / 2, 0, 0) }))));
  return done(k, 1.7, undefined, g);
};

const cut: Build = (m) => {
  const k = new Kit();
  k.box(m.stone, 4.2, 0.12, 1.4, 0, 0.06, 0);
  const skin = matt(0x7f8b78, { roughness: 0.5, metalness: 0.3, side: DoubleSide });
  const inside = matt(0x4a3b32, { roughness: 1 });
  const half = (x: number, dir: number, tilt: number) => {
    const p = new Kit();
    p.add(skin, new CylinderGeometry(0.36, 0.36, 1.35, 36, 1, true), { turn: [0, 0, Math.PI / 2] });
    p.add(inside, new CircleGeometry(0.34, 36), { at: [-dir * 0.45, 0, 0], turn: [0, -dir * Math.PI / 2, 0] });
    p.add(inside, new CircleGeometry(0.34, 36), { at: [-dir * 0.45, 0, 0], turn: [0, dir * Math.PI / 2, 0] });
    p.add(m.steel, new TorusGeometry(0.36, 0.012, 6, 40), { at: [-dir * 0.675, 0, 0], turn: [0, Math.PI / 2, 0] });
    if (dir > 0) p.add(skin, new CylinderGeometry(0.02, 0.36, 0.75, 36), { at: [1.05, 0, 0], turn: [0, 0, -Math.PI / 2] });
    else for (let i = 0; i < 4; i++) p.box(skin, 0.4, 0.3, 0.02, -0.5, Math.cos(i * 1.571 + 0.785) * 0.48, Math.sin(i * 1.571 + 0.785) * 0.48, [i * 1.571 + 0.785, 0, 0]);
    const g = p.build();
    g.position.set(x, 0.68, 0);
    g.rotation.z = tilt;
    return g;
  };
  for (const x of [-1.3, -0.75, 0.75, 1.4]) k.box(m.darkWood, 0.12, 0.26, 0.8, x, 0.22, 0);
  return done(k, 2.1, undefined, half(-1.05, -1, 0.02), half(0.95, 1, -0.03));
};

const six: Build = (m) => {
  const k = new Kit();
  plinth(k, m, 3.6, 0.85, 0.7, m.pale);
  for (let i = 0; i < 6; i++) {
    const x = -1.4 + i * 0.56;
    k.box(m.black, 0.36, 0.04, 0.36, x, 0.87, 0);
    for (const s of [-0.12, 0.12]) { k.rod(m.brass, 0.01, 0.2, x + s, 0.99, 0); k.add(m.brass, new TorusGeometry(0.07, 0.009, 6, 20, Math.PI), { at: [x + s, 1.15, 0], turn: [Math.PI, Math.PI / 2, 0] }); }
  }
  return done(k, 1.85);
};

const listening: Build = (m) => {
  const k = new Kit();
  plinth(k, m, 1.3, 0.85, 0.7);
  const trace = painted(1024, 256, (g) => {
    g.fillStyle = '#f0e8d4'; g.fillRect(0, 0, 1024, 256);
    g.strokeStyle = '#24303a'; g.lineWidth = 1.6;
    const random = seeded(2017);
    for (let row = 0; row < 11; row++) {
      g.beginPath();
      for (let x = 0; x <= 1024; x += 2) {
        const event = row === 6 && x > 380 ? 26 * Math.exp(-(x - 380) / 110) : 0;
        const y = 16 + row * 22 + (random() - 0.5) * (2.5 + event);
        x ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
  });
  const drum = new Mesh(new CylinderGeometry(0.17, 0.17, 0.75, 40, 1, true), matt(0xffffff, { map: trace, roughness: 1 }));
  drum.rotation.z = Math.PI / 2;
  drum.position.set(0, 1.12, 0);
  const turning = new Group();
  turning.add(drum);
  for (const x of [-0.4, 0.4]) { k.rod(m.brass, 0.18, 0.03, x, 1.12, 0, [0, 0, Math.PI / 2], 40); k.box(m.black, 0.05, 0.3, 0.12, x * 1.12, 0.98, 0); }
  k.bar(m.steel, 0.005, [0.1, 1.26, 0.22], [0.1, 1.17, 0.165]);
  k.bar(m.steel, 0.008, [-0.45, 1.27, 0.23], [0.45, 1.27, 0.23]);

  const total = TESTS.reduce((n, [, t]) => n + t, 0);
  const wallOf = painted(2048, 1024, (g) => {
    g.fillStyle = '#1d2321'; g.fillRect(0, 0, 2048, 1024);
    const tints = ['#7fb2d9', '#e07a5f', '#f2cc6b', '#a5d6a7', '#d9a5d0', '#f1f1f1', '#ffa94d', '#8ee0d5'];
    const across = 68;
    const list = TESTS.flatMap(([, n], c) => Array(n).fill(c) as number[]);
    list.forEach((c, i) => {
      g.fillStyle = tints[c];
      g.beginPath();
      g.arc(34 + (i % across) * 29.55, 40 + Math.floor(i / across) * 27.5, 8.5, 0, 7);
      g.fill();
    });
    g.font = '500 30px "National Park", sans-serif'; g.textBaseline = 'middle';
    let x = 34;
    TESTS.forEach(([name, n], c) => {
      const words = `${name} ${n}`;
      g.fillStyle = tints[c]; g.fillRect(x, 938, 22, 22);
      g.fillStyle = '#ece4d0'; g.fillText(words, x + 30, 951);
      x += g.measureText(words).width + 58;
    });
    g.fillText(`${total.toLocaleString('en')} tests`, 34, 996);
  });
  const board = new Mesh(new PlaneGeometry(4.4, 2.2), matt(0xffffff, { map: wallOf, roughness: 0.8 }));
  board.position.set(0, 2.3, -1.28);
  const g = new Group();
  g.add(board);
  return done(k, 0.95, (t) => { drum.rotation.x = t * 0.05; }, turning, g);
};

const today: Build = (m) => {
  const k = new Kit();
  k.box(m.wood, 1.7, 0.06, 0.85, 0, 0.78, 0);
  for (const x of [-0.75, 0.75]) for (const z of [-0.34, 0.34]) k.box(m.wood, 0.07, 0.76, 0.07, x, 0.38, z);
  k.box(m.darkWood, 0.86, 0.03, 0.54, 0, 0.83, 0.05);
  const page = (words: boolean) => painted(384, 512, (g) => {
    g.fillStyle = '#f5eedd'; g.fillRect(0, 0, 384, 512);
    if (!words) return;
    g.strokeStyle = '#4b4a48'; g.lineWidth = 2;
    const random = seeded(77);
    for (let y = 50; y < 480; y += 24) { g.beginPath(); for (let x = 40; x < 330 - random() * 60; x += 5) g.lineTo(x, y + (random() - 0.5) * 9); g.stroke(); }
  });
  const g = new Group();
  [-1, 1].forEach((s) => {
    const leaf = new PlaneGeometry(0.39, 0.5, 14, 1);
    const p = leaf.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setZ(i, 0.03 * Math.sin(((p.getX(i) * s) / 0.39 + 0.5) * Math.PI));
    leaf.computeVertexNormals();
    const sheet = new Mesh(leaf, matt(0xffffff, { map: page(s < 0), roughness: 1 }));
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(s * 0.197, 0.85, 0.05);
    sheet.receiveShadow = true;
    g.add(sheet);
  });
  k.bar(m.brass, 0.006, [0.5, 0.82, 0.2], [0.58, 0.83, -0.02]);
  k.rod(matt(0x14202c), 0.03, 0.05, 0.62, 0.84, -0.2);
  k.box(m.wood, 0.45, 0.04, 0.42, 0, 0.47, 0.75);
  for (const x of [-0.19, 0.19]) for (const z of [0.58, 0.92]) k.box(m.wood, 0.04, 0.46, 0.04, x, 0.23, z);
  return done(k, 1.15, undefined, g);
};

export const MODELS: Record<string, Build> = {
  sputnik, desk, columns, wall, submarine, alarm, clock, lanterns, cranes, atoll, boat, steppe, maralinga, downwind, witness, teeth, hotline, testban, npt, fence, cut, six, listening, today,
};
