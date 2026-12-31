import {
  BackSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, DataTexture, type Data3DTexture, DirectionalLight, DoubleSide, Fog,
  GLSL3, Group, HemisphereLight, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, Quaternion, RGBAFormat,
  RingGeometry, Scene, ShaderMaterial, SphereGeometry, Vector3, type Object3D,
} from 'three';
import { arrivalAt, shoveAt, type Burst } from './burst';
import { Kit, matt, painted, seeded } from '../kit';
import { cloudVertex, skyFragment } from './shaders';

export const SUN = new Vector3(-0.62, 0.33, 0.52).normalize();
export const TOWER = 30;
/** Where the three gauges stand, in paces from the middle. */
export const GAUGES = [100, 200, 350] as const;
/** The watchers' camp was laid out around z = 700, then moved closer. */
export const CAMP = -290;

/** Something that the front may knock over. */
interface Standing { mesh: InstancedMesh; index: number; at: Vector3; turn: number; size: number; needs: number }

const UP = new Vector3(0, 1, 0);

/** The Pan: a dry salt lake with a shot tower in the middle and everything needed to watch it go. */
export class Land {
  readonly scene = new Scene();
  readonly flash = new PointLight(0xffc890, 0, 0, 1);
  readonly sky: ShaderMaterial;
  private tower: Object3D;
  private scorch: Mesh<CircleGeometry, MeshBasicMaterial>;
  private standing: Standing[] = [];
  private cloth: { mesh: Mesh<PlaneGeometry>; rest: Float32Array; at: Vector3 }[] = [];
  private shadow: Mesh<CircleGeometry, MeshBasicMaterial>;

  constructor(noise: Data3DTexture) {
    const { scene } = this;
    scene.fog = new Fog(0xd0a182, 500, 5200);
    const sun = new DirectionalLight(0xffd9ae, 3.1);
    sun.position.copy(SUN).multiplyScalar(260).add(new Vector3(0, 0, 640 + CAMP));
    sun.target.position.set(0, 0, 640 + CAMP);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -110, right: 110, top: 90, bottom: -90, near: 10, far: 620 });
    sun.shadow.normalBias = 0.06;
    this.flash.position.set(0, 20, 0);
    scene.add(sun, sun.target, new HemisphereLight(0x93a9c8, 0x9a7a5c, 1.15), this.flash);

    this.sky = new ShaderMaterial({
      glslVersion: GLSL3, side: BackSide, depthWrite: false, fog: false, vertexShader: cloudVertex, fragmentShader: skyFragment,
      uniforms: { uEye: { value: new Vector3() }, uSun: { value: SUN }, uNoise: { value: noise }, uDrift: { value: 0 } },
    });
    const dome = new Mesh(new SphereGeometry(7000, 32, 16), this.sky);
    dome.frustumCulled = false;
    dome.renderOrder = -1;
    scene.add(dome);

    this.ground();
    this.hills();
    this.camp();
    this.posts();
    this.tower = this.buildTower();
    scene.add(this.tower);

    const burnt = painted(256, 256, (g) => {
      const fade = g.createRadialGradient(128, 128, 4, 128, 128, 126);
      fade.addColorStop(0, 'rgba(24,18,16,0.96)');
      fade.addColorStop(0.45, 'rgba(38,28,22,0.8)');
      fade.addColorStop(1, 'rgba(60,44,32,0)');
      g.fillStyle = fade;
      g.fillRect(0, 0, 256, 256);
      const random = seeded(9);
      for (let i = 0; i < 90; i++) {
        const a = random() * 6.283;
        const r = 20 + random() * 100;
        g.strokeStyle = `rgba(20,14,12,${0.25 * random()})`;
        g.lineWidth = 1 + random() * 5;
        g.beginPath();
        g.moveTo(128 + Math.cos(a) * 15, 128 + Math.sin(a) * 15);
        g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
        g.stroke();
      }
    });
    const flat = (map: MeshBasicMaterial['map'], lift: number) => {
      const m = new Mesh(new CircleGeometry(1, 64), new MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -lift * 4, polygonOffsetUnits: -lift * 4 }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.05 * lift;
      scene.add(m);
      return m;
    };
    this.scorch = flat(burnt, 1);
    this.shadow = flat(painted(128, 128, (g) => {
      const fade = g.createRadialGradient(64, 64, 2, 64, 64, 63);
      fade.addColorStop(0, 'rgba(30,24,40,1)');
      fade.addColorStop(0.5, 'rgba(30,24,40,0.7)');
      fade.addColorStop(1, 'rgba(30,24,40,0)');
      g.fillStyle = fade;
      g.fillRect(0, 0, 128, 128);
    }), 2);
  }

  private ground() {
    const random = seeded(4);
    // Salt dries into plates. Each pixel looks for its two nearest plate middles, and cracks run where they tie.
    const size = 512;
    const plates = Array.from({ length: 70 }, () => [random() * size, random() * size, random()]);
    const crackle = painted(size, size, (g) => {
      const image = g.createImageData(size, size);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let [one, two, tone] = [1e9, 1e9, 0];
        for (const [px, py, pt] of plates) {
          let dx = Math.abs(x - px);
          let dy = Math.abs(y - py);
          if (dx > size / 2) dx = size - dx;
          if (dy > size / 2) dy = size - dy;
          const d = Math.hypot(dx, dy);
          if (d < one) { two = one; one = d; tone = pt; } else if (d < two) two = d;
        }
        const edge = Math.min(1, (two - one) / 5);
        const lip = Math.max(0, 1 - Math.abs(two - one - 8) / 6) * 14;
        const v = (0.66 + 0.34 * edge) * (222 + tone * 16 + lip + (random() - 0.5) * 14);
        const o = (y * size + x) * 4;
        image.data[o] = v; image.data[o + 1] = v * 0.925; image.data[o + 2] = v * 0.82; image.data[o + 3] = 255;
      }
      g.putImageData(image, 0, 0);
    }, [420, 420]);
    const land = new Mesh(new CircleGeometry(6800, 96), matt(0xe6d5bd, { map: crackle, roughness: 0.92 }));
    land.rotation.x = -Math.PI / 2;
    land.receiveShadow = true;
    this.scene.add(land);

    // Painted rings every 100 paces, and the track to the tower.
    const paint = matt(0xfff6e6, { transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let r = 100; r <= 400; r += 100) {
      const ring = new Mesh(new RingGeometry(r - 0.8, r + 0.8, 128), paint);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      this.scene.add(ring);
    }
    const track = new Mesh(new PlaneGeometry(6, 380), matt(0x8f7358, { transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    track.rotation.x = -Math.PI / 2;
    track.position.set(0, 0.03, 200);
    this.scene.add(track);
  }

  private hills() {
    const wave = (a: number, seed: number) => {
      let h = 0;
      for (let o = 1; o <= 6; o++) h += Math.abs(Math.sin(a * (3 * o + seed) + seed * o * 1.7)) / o;
      return h / 2.45;
    };
    [[5600, 520, 0x9a8396, 2], [4700, 330, 0x8a6d70, 5], [3900, 170, 0x7b5a50, 9]].forEach(([r, high, tint, seed]) => {
      const n = 360;
      const position = new Float32Array((n + 1) * 6);
      const tone = new Float32Array((n + 1) * 6);
      const index: number[] = [];
      const top = new Color(tint);
      const foot = new Color(0xd0a182);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const h = high * (0.25 + 0.75 * wave(a, seed)) + Math.sin(i * 12.9) * high * 0.02;
        position.set([Math.cos(a) * r, h, Math.sin(a) * r, Math.cos(a) * r, -10, Math.sin(a) * r], i * 6);
        // One side of the lake faces the sun.
        const lit = 0.85 + 0.3 * Math.max(0, -(Math.cos(a) * SUN.x + Math.sin(a) * SUN.z));
        tone.set([top.r * lit, top.g * lit, top.b * lit, foot.r, foot.g, foot.b], i * 6);
        if (i < n) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(position, 3));
      g.setAttribute('color', new BufferAttribute(tone, 3));
      g.setIndex(index);
      this.scene.add(new Mesh(g, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false })));
    });
  }

  private buildTower(): Object3D {
    const kit = new Kit();
    const steel = matt(0x6e3a2c, { roughness: 0.6, metalness: 0.4 });
    const board = matt(0x6f5b45);
    const legs: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const at = (x: number, z: number, y: number): [number, number, number] => {
      const w = 4.4 - (y / TOWER) * 2.2;
      return [x * w, y, z * w];
    };
    legs.forEach(([x, z], i) => {
      const [nx, nz] = legs[(i + 1) % 4];
      kit.bar(steel, 0.2, at(x, z, 0), at(x, z, TOWER));
      for (let y = 0; y < TOWER; y += 5) {
        kit.bar(steel, 0.09, at(x, z, y), at(nx, nz, y + 5));
        kit.bar(steel, 0.09, at(nx, nz, y), at(x, z, y + 5));
        kit.bar(steel, 0.1, at(x, z, y + 5), at(nx, nz, y + 5));
      }
    });
    kit.box(board, 6.4, 0.3, 6.4, 0, TOWER, 0);
    kit.box(matt(0xb9c4bd, { roughness: 0.5, metalness: 0.3 }), 4, 3, 4, 0, TOWER + 1.7, 0);
    kit.box(matt(0x8c2f22), 4.6, 0.25, 4.6, 0, TOWER + 3.3, 0);
    kit.bar(steel, 0.06, [0, TOWER + 3.3, 0], [0, TOWER + 8, 0]);
    return kit.build();
  }

  /** The watchers' end: a bunker, a lorry, sandbags, a table and flags. */
  private camp() {
    const kit = new Kit();
    const camp = new Group();
    camp.position.z = CAMP;
    this.scene.add(camp);
    const concrete = matt(0x9d978a, { roughness: 0.95 });
    const sack = matt(0xa38d68, { roughness: 1 });
    const green = matt(0x4c5f4c, { roughness: 0.55, metalness: 0.2 });
    const black = matt(0x191b1a, { roughness: 0.7 });
    const wood = matt(0x7a5a3c);
    const glass = matt(0x26353a, { roughness: 0.15, metalness: 0.4 });
    const steel = matt(0x8f9693, { roughness: 0.4, metalness: 0.7 });
    const random = seeded(21);

    // Bunker, left of the seat, with its slit towards the tower.
    kit.box(concrete, 13, 1.7, 7, -19, 0.85, 694);
    kit.box(concrete, 13, 0.9, 7, -19, 3.05, 694);
    kit.box(black, 12.4, 0.95, 6.2, -19, 2.15, 694.3);
    for (const x of [-25.2, -19, -12.8]) kit.box(concrete, 0.6, 1, 7, x, 2.1, 694);
    kit.box(concrete, 15, 0.45, 8.6, -19, 3.7, 694);
    kit.rod(steel, 0.06, 6, -23, 6.8, 695);
    kit.rod(steel, 0.04, 3, -23, 9, 695, [0, 0, Math.PI / 2]);
    kit.rod(steel, 0.04, 2, -23, 8.2, 695, [0, 0, Math.PI / 2]);

    // Two rows of sandbags in front.
    for (let row = 0; row < 3; row++) for (let i = 0; i < 24 - row; i++) {
      const x = -8.6 + i * 0.78 + row * 0.39 + (random() - 0.5) * 0.08;
      kit.ball(sack, 0.42, x, 0.17 + row * 0.27, 699.4 + (random() - 0.5) * 0.1, [1, 0.42, 0.62]);
    }

    // The lorry.
    const lorry = (x: number, z: number) => {
      kit.box(green, 2.3, 0.35, 6.6, x, 0.95, z);
      kit.box(green, 2.2, 1.5, 1.7, x, 1.85, z - 1.9);
      kit.box(green, 2, 0.95, 1.4, x, 1.5, z - 3.3);
      kit.box(glass, 1.9, 0.6, 0.05, x, 2.2, z - 2.77);
      kit.box(glass, 2.24, 0.55, 0.9, x, 2.2, z - 1.95);
      kit.box(matt(0x6f7355, { roughness: 1 }), 2.35, 1.7, 3.8, x, 2.05, z + 1.4);
      kit.add(matt(0x6f7355, { roughness: 1 }), new SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), { at: [x, 2.88, z + 1.4], size: [1.17, 0.45, 1.9] });
      for (const [dx, dz] of [[-1.05, -3], [1.05, -3], [-1.05, 0.6], [1.05, 0.6], [-1.05, 2.2], [1.05, 2.2]]) {
        kit.rod(black, 0.52, 0.34, x + dx, 0.52, z + dz, [0, 0, Math.PI / 2], 18);
        kit.rod(steel, 0.2, 0.37, x + dx, 0.52, z + dz, [0, 0, Math.PI / 2], 12);
      }
      for (const dx of [-0.75, 0.75]) kit.ball(matt(0xffe9b8, { roughness: 0.2 }), 0.17, x + dx, 1.5, z - 4.02);
    };
    lorry(17.5, 690);

    // Petra's table: a flask, a mug, the log and a typewriter.
    kit.box(wood, 1.9, 0.06, 0.9, 6.7, 0.78, 700.6);
    for (const [x, z] of [[5.9, 700.3], [7.5, 700.3], [5.9, 700.9], [7.5, 700.9]]) kit.box(wood, 0.06, 0.78, 0.06, x, 0.39, z);
    kit.rod(steel, 0.055, 0.32, 6.1, 0.97, 700.5);
    kit.rod(matt(0xb52c1a), 0.045, 0.1, 6.35, 0.86, 700.7);
    kit.box(black, 0.42, 0.14, 0.36, 7, 0.88, 700.6);
    kit.rod(black, 0.04, 0.5, 7, 1, 700.5, [0, 0, Math.PI / 2]);
    kit.box(matt(0xefe6cf), 0.22, 0.3, 0.01, 7, 1.12, 700.48, [-0.25, 0, 0]);
    const chair = (x: number, z: number, a: number) => {
      const c = new Kit();
      c.box(wood, 0.5, 0.04, 0.5, 0, 0.45, 0);
      c.box(matt(0x7d8f5a, { roughness: 1 }), 0.5, 0.5, 0.03, 0, 0.85, 0.25, [0.18, 0, 0]);
      for (const [dx, dz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) c.box(wood, 0.04, 0.45, 0.04, dx, 0.22, dz);
      const g = c.build();
      g.position.set(x, 0, z);
      g.rotation.y = a;
      camp.add(g);
    };
    chair(6, 701.6, 0.2);
    chair(7.6, 701.5, -0.35);

    // A camera on its legs.
    kit.box(black, 0.3, 0.32, 0.5, 2.2, 1.55, 699.9);
    kit.rod(black, 0.1, 0.3, 2.2, 1.56, 699.55, [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * 6.283 + 0.5;
      kit.bar(wood, 0.025, [2.2, 1.4, 699.9], [2.2 + Math.cos(a) * 0.6, 0, 699.9 + Math.sin(a) * 0.6]);
    }
    camp.add(kit.build());

    // Flags and a windsock.
    const flags: [number, number, number, string, string][] = [[-10, 698, 7, '#b52c1a', '#f1ead6'], [-4.9, 650, 9, '#e8772e', '#e8772e'], [11.5, 697, 7, '#4d7f6a', '#f1ead6']];
    const poles = new Kit();
    for (const [x, z, high, a, b] of flags) {
      poles.rod(steel, 0.05, high, x, high / 2, z);
      const map = painted(96, 64, (g) => {
        g.fillStyle = a; g.fillRect(0, 0, 96, 64);
        g.strokeStyle = b; g.lineWidth = 7;
        g.beginPath(); g.arc(48, 32, 17, 0, 7); g.stroke();
        g.fillStyle = b; g.beginPath(); g.arc(48, 32, 6, 0, 7); g.fill();
      });
      const shape = new PlaneGeometry(2.4, 1.5, 16, 6);
      shape.translate(1.2, 0, 0);
      const mesh = new Mesh(shape, matt(0xffffff, { map, side: DoubleSide }));
      mesh.position.set(x, high - 0.8, z);
      mesh.castShadow = true;
      camp.add(mesh);
      this.cloth.push({ mesh, rest: new Float32Array(shape.getAttribute('position').array), at: new Vector3(x, 0, z + CAMP) });
    }
    camp.add(poles.build());
  }

  /** Rows of things for the front to push over. */
  private posts() {
    const random = seeded(77);
    const wood = matt(0x6b4f38, { roughness: 0.95 });
    const crateWood = matt(0xffffff, {
      map: painted(128, 128, (g) => {
        g.fillStyle = '#a67c4d'; g.fillRect(0, 0, 128, 128);
        g.fillStyle = '#7d5a35';
        for (let i = 0; i < 128; i += 21) g.fillRect(0, i, 128, 2);
        g.strokeStyle = '#8a6339'; g.lineWidth = 14; g.strokeRect(7, 7, 114, 114);
        g.beginPath(); g.moveTo(10, 10); g.lineTo(118, 118); g.stroke();
      }),
    });
    const group = (kit: Kit, needs: number, places: [number, number, number, number][]) => {
      for (const part of kit.build().children as Mesh[]) {
        const mesh = new InstancedMesh(part.geometry, part.material, places.length);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        places.forEach(([x, z, turn, size], index) => this.standing.push({ mesh, index, at: new Vector3(x, 0, z), turn, size, needs }));
        this.scene.add(mesh);
      }
    };

    const pole = new Kit();
    pole.rod(wood, 0.16, 9, 0, 4.5, 0, undefined, 8, 0.11);
    pole.box(wood, 2.6, 0.16, 0.16, 0, 8.2, 0);
    for (const x of [-1.1, -0.5, 0.5, 1.1]) pole.rod(matt(0xd8dcd2), 0.05, 0.2, x, 8.38, 0);
    group(pole, 4, Array.from({ length: 9 }, (_, i) => [12, 50 + i * 40, 0, 1]));

    const crate = new Kit().box(crateWood, 1.6, 1.6, 1.6, 0, 0.8, 0);
    const crates: [number, number, number, number][] = [];
    for (const r of [90, 140, 200, 270, 340]) for (let i = 0; i < 7; i++) {
      const a = Math.PI / 2 + (i - 3) * 0.13 + 0.5 * (random() - 0.5) * 0.1 - 0.28;
      crates.push([Math.cos(a) * r, Math.sin(a) * r, random() * 3, 1.2 + random() * 1.3]);
    }
    group(crate, 1, crates);

    // Bare thorn trees at the edge of the salt.
    const tree = new Kit();
    const twig = (from: [number, number, number], lean: number, spin: number, length: number, r: number, depth: number) => {
      const to: [number, number, number] = [from[0] + Math.sin(lean) * Math.cos(spin) * length, from[1] + Math.cos(lean) * length, from[2] + Math.sin(lean) * Math.sin(spin) * length];
      tree.bar(wood, r, from, to, 5);
      if (depth) for (let i = 0; i < 3; i++) twig(to, lean + 0.35 + random() * 0.4, spin + (i * 2.1) + random(), length * 0.68, r * 0.6, depth - 1);
    };
    twig([0, 0, 0], 0.08, 1, 2.1, 0.17, 3);
    group(tree, 2.4, Array.from({ length: 34 }, () => {
      const a = random() * 6.283;
      const r = 150 + random() * 520;
      return [Math.cos(a) * r + (Math.abs(Math.cos(a) * r) < 30 ? 50 : 0), Math.sin(a) * r, random() * 6, 0.9 + random()];
    }));

    // Gauge stands: a dish on a post, with a painted number.
    GAUGES.forEach((r, i) => {
      const stand = new Kit();
      const steel = matt(0xb0b7b2, { roughness: 0.35, metalness: 0.7 });
      stand.rod(steel, 0.12, 4.4, 0, 2.2, 0);
      stand.rod(steel, 1.05, 0.16, 0, 4.4, -0.1, [Math.PI / 2, 0, 0], 28);
      stand.rod(matt(0xf1ead6), 0.92, 0.18, 0, 4.4, -0.1, [Math.PI / 2, 0, 0], 28);
      stand.box(matt(0xffffff, {
        map: painted(128, 128, (g) => {
          g.fillStyle = '#1c211f'; g.fillRect(0, 0, 128, 128);
          g.fillStyle = '#ffb547'; g.font = '700 84px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText('ABC'[i], 64, 70);
        }),
      }), 2.2, 2.2, 0.12, 0, 1.6, 0.2);
      group(stand, 7, [[-16, r, 0, 1.3]]);
    });
  }

  /** Puts everything where it is `t` seconds after the shot. Before it, `t` is negative. `wind` keeps running. */
  pose(t: number, wind: number, burst: Burst, light: number, cloudSize: number, still: boolean) {
    this.tower.visible = t < 0.12;
    this.flash.intensity = light * 260 * burst.size;
    this.flash.position.y = burst.size * (0.8 + Math.max(0, t) * 0.8);
    this.flash.color.setRGB(1, 0.72 + 0.2 * burst.blue, 0.42 + 0.58 * burst.blue);
    const scale = burst.size * (1.6 + burst.smoke);
    this.scorch.scale.setScalar(scale);
    this.scorch.material.opacity = t > 0 ? Math.min(1, t * 2) * (0.45 + 0.55 * burst.heat) : 0;
    this.shadow.scale.setScalar(Math.max(1, cloudSize * 1.6));
    this.shadow.position.set(-SUN.x * cloudSize * 1.6, 0.1, -SUN.z * cloudSize * 1.6);
    this.shadow.material.opacity = t > 3 ? Math.min(0.42, (t - 3) * 0.05) : 0;

    const matrix = new Matrix4();
    const turn = new Quaternion();
    const tip = new Quaternion();
    const axis = new Vector3();
    const scaleBy = new Vector3();
    for (const s of this.standing) {
      const distance = Math.hypot(s.at.x, s.at.z);
      const since = t - arrivalAt(distance, burst);
      let angle = 0;
      if (t > 0 && since > 0) {
        const push = shoveAt(distance, burst) / s.needs;
        if (push > 1) {
          const fall = Math.min(1, (since * Math.min(3, 0.6 + push * 0.35)) / Math.sqrt(s.size));
          angle = 1.53 * (fall < 1 ? fall * fall : 1) + 0.05 * Math.exp(-since) * Math.sin(since * 14);
        } else angle = 0.35 * push * Math.exp(-since * 1.4) * Math.sin(since * 6 + 0.6);
      }
      axis.set(s.at.z, 0, -s.at.x).normalize();
      tip.setFromAxisAngle(axis, angle);
      turn.setFromAxisAngle(UP, s.turn).premultiply(tip);
      s.mesh.setMatrixAt(s.index, matrix.compose(s.at, turn, scaleBy.setScalar(s.size)));
      s.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const { mesh, rest, at } of this.cloth) {
      const distance = Math.hypot(at.x, at.z);
      const since = t - arrivalAt(distance, burst);
      const gust = since > 0 && t > 0 ? Math.min(2.4, shoveAt(distance, burst)) * Math.exp(-since * 0.7) : 0;
      // Hanging flags swing away from the shot while the front goes by.
      mesh.rotation.y = still ? -0.35 : -0.35 + Math.sin(wind * 0.5) * 0.12 - gust * 0.55;
      const p = mesh.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const x = rest[i * 3];
        const w = still ? 0 : wind;
        p.setZ(i, Math.sin(x * 2.6 - w * (5 + gust * 6) + rest[i * 3 + 1]) * 0.09 * x * (1 + gust));
        p.setY(i, rest[i * 3 + 1] - 0.045 * x * x * (1 - Math.min(1, gust)));
      }
      p.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
  }
}

/** One slice of the cloud, on its way to the graphics card. */
export function sliceTexture(width: number, height: number): DataTexture {
  const t = new DataTexture(new Uint8Array(width * height * 4), width, height, RGBAFormat);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

