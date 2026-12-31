import { BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, SRGBColorSpace } from 'three';
import { CellPainter, VIEW_START } from '../../draw/paint';
import { BOARD, VIEW_CELLS } from '../../sim/board';
import { MATERIALS, MATERIAL_NAMES, MAT } from '../../sim/materials';
import { matt } from '../kit';

const AROUND = 160;
const DEEP = 22;

/** How far the drawing reaches in each direction from the middle, in cells, and what is outermost there. */
export function outline(cells: Uint8Array): { reach: Float32Array; skin: Uint8Array } {
  const reach = new Float32Array(AROUND);
  const skin = new Uint8Array(AROUND);
  for (let a = 0; a < AROUND; a++) {
    const [dx, dy] = [Math.cos((a / AROUND) * Math.PI * 2), Math.sin((a / AROUND) * Math.PI * 2)];
    for (let r = 95; r > 0; r -= 0.5) {
      const id = cells[Math.floor(BOARD / 2 + dy * r) * BOARD + Math.floor(BOARD / 2 + dx * r)];
      if (id) { reach[a] = r + 0.5; skin[a] = id; break; }
    }
  }
  // Single stray cells would make spikes, so each direction leans on its neighbours.
  const soft = reach.map((r, a) => Math.max(6, (r * 2 + reach[(a + 1) % AROUND] + reach[(a + AROUND - 1) % AROUND]) / 4));
  return { reach: soft, skin };
}

/**
 * A drawing as a rounded solid, cut open. The flat face is the drawing itself, and the back
 * is a dome that follows its outline. It is about 1.5 across.
 */
export function designModel(cells: Uint8Array): Group {
  const { reach, skin } = outline(cells);
  const most = Math.max(...reach);
  const scale = 0.75 / most;

  const painter = new CellPainter();
  painter.update(cells, 4);
  const face = document.createElement('canvas');
  face.width = face.height = 1024;
  const g = face.getContext('2d')!;
  g.fillStyle = '#141917';
  g.fillRect(0, 0, 1024, 1024);
  g.imageSmoothingEnabled = true;
  g.drawImage(painter.canvas, 0, 0, 1024, 1024);
  const map = new CanvasTexture(face);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;

  const front = { position: [0, 0, 0], uv: [0.5, 0.5], index: [] as number[] };
  const back = { position: [] as number[], colour: [] as number[], index: [] as number[] };
  const tint: Record<number, [number, number, number]> = {};
  for (const name of MATERIAL_NAMES) tint[MAT[name]] = MATERIALS[name].colour;
  for (let a = 0; a <= AROUND; a++) {
    const i = a % AROUND;
    const angle = (i / AROUND) * Math.PI * 2;
    const r = reach[i];
    // The board counts downward, and the room upward.
    const [x, y] = [Math.cos(angle) * r, -Math.sin(angle) * r];
    front.position.push(x * scale, y * scale, 0);
    front.uv.push((BOARD / 2 + x - VIEW_START) / VIEW_CELLS, 1 - (BOARD / 2 - y - VIEW_START) / VIEW_CELLS);
    if (a < AROUND) front.index.push(0, a + 2, a + 1);
    const c = tint[skin[i]] ?? [0.5, 0.5, 0.5];
    for (let d = 0; d <= DEEP; d++) {
      const t = (d / DEEP) * Math.PI / 2;
      back.position.push(x * scale * Math.cos(t), y * scale * Math.cos(t), -Math.sin(t) * scale * (most * 0.45 + r * 0.45) * (0.4 + 0.6 * Math.min(1, r / most)));
      back.colour.push(...c.map((v) => v ** 2.2));
      if (a < AROUND && d < DEEP) {
        const k = a * (DEEP + 1) + d;
        back.index.push(k, k + DEEP + 1, k + 1, k + 1, k + DEEP + 1, k + DEEP + 2);
      }
    }
  }
  const shape = (from: { position: number[]; index: number[] }) => {
    const s = new BufferGeometry();
    s.setAttribute('position', new BufferAttribute(new Float32Array(from.position), 3));
    s.setIndex(from.index);
    return s;
  };
  const flat = shape(front);
  flat.setAttribute('uv', new BufferAttribute(new Float32Array(front.uv), 2));
  flat.computeVertexNormals();
  const dome = shape(back);
  dome.setAttribute('color', new BufferAttribute(new Float32Array(back.colour), 3));
  dome.computeVertexNormals();
  const group = new Group();
  const cut = new Mesh(flat, matt(0xffffff, { map, roughness: 0.35, metalness: 0.15 }));
  const shell = new Mesh(dome, matt(0xffffff, { vertexColors: true, roughness: 0.32, metalness: 0.45, side: 2 }));
  cut.castShadow = shell.castShadow = true;
  group.add(cut, shell);
  return group;
}
