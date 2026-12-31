import {
  BoxGeometry, BufferAttribute, type BufferGeometry, CanvasTexture, Color, CylinderGeometry, Euler, Group, type Material, Matrix4, Mesh,
  MeshStandardMaterial, type MeshStandardMaterialParameters, type Object3D, Quaternion, RepeatWrapping, SRGBColorSpace, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The same numbers every time for the same seed. */
export function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Place = { at?: [number, number, number]; turn?: [number, number, number]; size?: [number, number, number] | number };

/**
 * Collects simple shapes and joins all that share a material into one mesh, so a
 * whole room costs a handful of draw calls.
 */
export class Kit {
  private parts = new Map<Material, BufferGeometry[]>();

  add(material: Material, geometry: BufferGeometry, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 }: Place = {}) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g === geometry) g = geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    const scale = typeof size === 'number' ? new Vector3(size, size, size) : new Vector3(...size);
    g.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), scale));
    const list = this.parts.get(material) ?? [];
    list.push(g);
    this.parts.set(material, list);
    return this;
  }

  box(material: Material, w: number, h: number, d: number, x: number, y: number, z: number, turn?: [number, number, number]) {
    return this.add(material, new BoxGeometry(w, h, d), { at: [x, y, z], turn });
  }

  /** A box whose texture keeps the same scale on every side, `tile` across. */
  slab(material: Material, w: number, h: number, d: number, x: number, y: number, z: number, tile: number) {
    const g = new BoxGeometry(w, h, d).toNonIndexed();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      const [px, py, pz] = [p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z];
      if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, px / tile, pz / tile);
      else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, pz / tile, py / tile);
      else uv.setXY(i, px / tile, py / tile);
    }
    return this.add(material, g, { at: [x, y, z] });
  }

  rod(material: Material, r: number, length: number, x: number, y: number, z: number, turn?: [number, number, number], sides = 12, top = r) {
    return this.add(material, new CylinderGeometry(top, r, length, sides), { at: [x, y, z], turn });
  }

  ball(material: Material, r: number, x: number, y: number, z: number, size?: [number, number, number]) {
    return this.add(material, new SphereGeometry(r, 24, 16), { at: [x, y, z], size });
  }

  /** A thin bar from one point to another. */
  bar(material: Material, r: number, a: [number, number, number], b: [number, number, number], sides = 6) {
    const from = new Vector3(...a);
    const way = new Vector3(...b).sub(from);
    const g = new CylinderGeometry(r, r, way.length(), sides);
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.clone().normalize());
    g.applyQuaternion(q);
    const mid = from.addScaledVector(way, 0.5);
    return this.add(material, g, { at: [mid.x, mid.y, mid.z] });
  }

  build({ shadows = true } = {}): Group {
    const group = new Group();
    for (const [material, list] of this.parts) {
      const coloured = list.some((g) => g.getAttribute('color'));
      if (coloured) for (const g of list) if (!g.getAttribute('color')) g.setAttribute('color', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).fill(1), 3));
      const mesh = new Mesh(mergeGeometries(list), material);
      mesh.castShadow = mesh.receiveShadow = shadows;
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    this.parts.clear();
    return group;
  }
}

export const matt = (colour: number, more: MeshStandardMaterialParameters = {}) => new MeshStandardMaterial({ color: colour, roughness: 0.8, ...more });

/** A texture painted on a canvas. */
export function painted(width: number, height: number, paint: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
}

/** Splits text into lines that fit. */
export function wrap(g: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** Gives back all graphics memory below an object. */
export function release(root: Object3D) {
  const seen = new Set<{ dispose: () => void }>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.geometry) seen.add(mesh.geometry);
    for (const m of [mesh.material].flat()) {
      if (!m) continue;
      seen.add(m);
      for (const v of Object.values(m)) if ((v as CanvasTexture | null)?.isTexture) seen.add(v as CanvasTexture);
    }
  });
  for (const thing of seen) thing.dispose();
}

export const colour = (hex: number) => new Color(hex);
