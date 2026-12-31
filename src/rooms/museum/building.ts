import {
  BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, Scene, SpotLight, Vector3,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Kit, matt, painted, seeded, wrap } from '../kit';
import type { Shared } from './models';
import { DOOR, ROOMS, TALL, WIDE, type RoomId } from './plan';

/** Light in each room: sky colour, ground colour, how much, and how much the surroundings shine. */
export const MOODS: Record<RoomId, { sky: number; ground: number; level: number; shine: number; sun: number; lamp: number; beam: number }> = {
  lobby: { sky: 0xffe6c4, ground: 0x5a4634, level: 1.1, shine: 0.42, sun: 1.3, lamp: 0xffdfb0, beam: 55 },
  archive: { sky: 0xffe2ba, ground: 0x4a3a2c, level: 0.85, shine: 0.38, sun: 0.9, lamp: 0xffe0b4, beam: 58 },
  standoff: { sky: 0xd7e4ea, ground: 0x484c4c, level: 0.95, shine: 0.36, sun: 0.8, lamp: 0xf3f6ff, beam: 34 },
  cost: { sky: 0x7d88a0, ground: 0x1c1a1c, level: 0.32, shine: 0.1, sun: 0.1, lamp: 0xffd9a8, beam: 72 },
  back: { sky: 0xffffff, ground: 0x9a8a70, level: 1.12, shine: 0.45, sun: 1.35, lamp: 0xfff2dc, beam: 30 },
};

const SIGNS: Record<RoomId, [string, string]> = {
  lobby: ['Museum of the Ring Foundry', ''],
  archive: ['Your drawings', 'The Foundry’s best work, all of it made up'],
  standoff: ['The long standoff', 'From here on, everything is real'],
  cost: ['What it cost', ''],
  back: ['Turning back', ''],
};

function floors() {
  const parquet = painted(512, 512, (g) => {
    const random = seeded(5);
    g.fillStyle = '#4a2f1d';
    g.fillRect(0, 0, 512, 512);
    const [l, w] = [128, 32];
    // Herringbone, one plank at a time.
    for (let row = -8; row < 20; row++) for (let i = -8; i < 12; i++) {
      for (const flip of [0, 1]) {
        const [x, y] = [i * w * 2 + row * w, row * w];
        const v = 0.82 + random() * 0.32;
        g.fillStyle = `rgb(${126 * v},${80 * v},${46 * v})`;
        g.save();
        if (flip) { g.translate(x + w, y); g.fillRect(1, 1, w - 2, l - 2); } else { g.translate(x - l + w, y); g.fillRect(1, 1, l - 2, w - 2); }
        g.restore();
      }
    }
  }, [1, 1]);
  const terrazzo = (base: string, chips: string[]) => painted(512, 512, (g) => {
    const random = seeded(6);
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = chips[Math.floor(random() * chips.length)];
      g.globalAlpha = 0.25 + random() * 0.5;
      g.beginPath();
      g.ellipse(random() * 512, random() * 512, 1 + random() * 4, 1 + random() * 2.5, random() * 3, 0, 7);
      g.fill();
    }
  }, [1, 1]);
  return {
    parquet: matt(0xffffff, { map: parquet, roughness: 0.42 }),
    cool: matt(0xffffff, { map: terrazzo('#7d8584', ['#a5adab', '#59605f', '#c9cfcc', '#3f4645']), roughness: 0.32 }),
    dark: matt(0xffffff, { map: terrazzo('#17191b', ['#24282b', '#0e1011', '#2e3236']), roughness: 0.22 }),
    light: matt(0xffffff, { map: terrazzo('#b9ab8e', ['#d8ccb0', '#94866a', '#c97a55', '#8a9a8c']), roughness: 0.36 }),
  };
}

function plaster(colour: string, seed: number) {
  return matt(0xffffff, {
    roughness: 0.95,
    map: painted(256, 256, (g) => {
      const random = seeded(seed);
      g.fillStyle = colour;
      g.fillRect(0, 0, 256, 256);
      // Fine speckle and faint trowel marks. Anything larger reads as a stain.
      for (let i = 0; i < 5200; i++) {
        g.fillStyle = random() < 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
        g.fillRect(random() * 256, random() * 256, 1 + random() * 2, 1);
      }
      for (let i = 0; i < 90; i++) {
        g.fillStyle = random() < 0.5 ? 'rgba(255,255,255,0.012)' : 'rgba(0,0,0,0.014)';
        g.fillRect(random() * 256 - 30, random() * 256, 40 + random() * 70, 2 + random() * 6);
      }
    }, [1, 1]),
  });
}

/** The view from the last window: hills, a field and an early sky. */
const morning = () => painted(920, 600, (g) => {
  const sky = g.createLinearGradient(0, 0, 0, 430);
  sky.addColorStop(0, '#7fb0d8');
  sky.addColorStop(0.65, '#d8e4e2');
  sky.addColorStop(1, '#ffe3b0');
  g.fillStyle = sky;
  g.fillRect(0, 0, 920, 600);
  const hill = (base: number, high: number, long: number, off: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(0, 600);
    for (let x = 0; x <= 920; x += 8) g.lineTo(x, base - high * (Math.sin(x / long + off) * 0.6 + Math.sin(x / (long * 0.43) + off * 2) * 0.4));
    g.lineTo(920, 600);
    g.fill();
  };
  hill(400, 26, 130, 1, '#a9bcc0');
  hill(430, 24, 95, 2.4, '#86a39a');
  hill(470, 18, 150, 0.4, '#7c9a5e');
  hill(520, 10, 220, 3, '#a9a657');
  const random = seeded(12);
  for (let i = 0; i < 26; i++) {
    const [x, r] = [random() * 920, 9 + random() * 15];
    g.fillStyle = i % 2 ? '#4d7049' : '#5c7f4e';
    g.beginPath();
    g.arc(x, 478 - r * 0.4 + Math.sin(x / 150) * -8, r, 0, 7);
    g.fill();
  }
});

/** Dark board with brass letters, over each doorway. */
function sign(title: string, under: string, width: number): Mesh {
  const map = painted(1536, 256, (g) => {
    g.fillStyle = '#15110d';
    g.fillRect(0, 0, 1536, 256);
    g.strokeStyle = '#a07c3c';
    g.lineWidth = 6;
    g.strokeRect(12, 12, 1512, 232);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#e7bd6a';
    g.font = `700 ${title.length > 22 ? 96 : 118}px "National Park", sans-serif`;
    g.fillText(title, 768, under ? 104 : 134);
    g.font = '500 44px "National Park", sans-serif';
    g.fillStyle = '#cbb68c';
    if (under) g.fillText(under, 768, 196);
  });
  return new Mesh(new PlaneGeometry(width, width / 6), matt(0xffffff, { map, roughness: 0.5, metalness: 0.2 }));
}

/** A small card on a slanted stand, so an exhibit can be told apart before opening its text. */
export function label(title: string, when: string): Mesh {
  const map = painted(512, 224, (g) => {
    g.fillStyle = '#efe6cf';
    g.fillRect(0, 0, 512, 224);
    g.fillStyle = '#2c2620';
    const fit = (size: number, text: string, most: number): string[] => {
      g.font = `700 ${size}px "National Park", sans-serif`;
      const lines = wrap(g, text, 464);
      return lines.length > most && size > 24 ? fit(size - 3, text, most) : lines;
    };
    fit(58, title, 2).forEach((l, i) => g.fillText(l, 24, 66 + i * 58));
    g.fillStyle = '#6d1f0d';
    g.fillText(fit(40, when, 1)[0], 24, 200);
  });
  return new Mesh(new PlaneGeometry(0.6, 0.2625), new MeshBasicMaterial({ map, color: 0xd6d6d6, toneMapped: false }));
}

/** Everything that stays still: floors, walls, ceilings, doorways, signs, ropes and lamps. */
export function building(m: Shared, renderer: WebGLRenderer) {
  const scene = new Scene();
  const maker = new PMREMGenerator(renderer);
  const surroundings = new RoomEnvironment();
  const env = maker.fromScene(surroundings, 0.04);
  scene.environment = env.texture;
  surroundings.dispose();
  maker.dispose();

  const floor = floors();
  const panel = matt(0x5a3822, { roughness: 0.45 });
  const look: Record<RoomId, { floor: MeshStandardMaterial; wall: MeshStandardMaterial; ceiling: MeshStandardMaterial; panelled: boolean }> = {
    lobby: { floor: floor.parquet, wall: plaster('#3c5a4a', 1), ceiling: matt(0xd9d0bb), panelled: true },
    archive: { floor: floor.parquet, wall: plaster('#3c5a4a', 2), ceiling: matt(0xd9d0bb), panelled: true },
    standoff: { floor: floor.cool, wall: plaster('#8f9c9d', 3), ceiling: matt(0x646c6d), panelled: false },
    cost: { floor: floor.dark, wall: plaster('#22252a', 4), ceiling: matt(0x101214), panelled: false },
    back: { floor: floor.light, wall: plaster('#d6c8aa', 5), ceiling: matt(0xf1ece0), panelled: false },
  };

  const rooms = new Map<RoomId, Group>();
  const daylight = new MeshBasicMaterial({ color: 0xfff6e2 });
  const lamplight = new MeshBasicMaterial({ color: 0xffe9c2 });
  for (const { id, from, to } of ROOMS) {
    const kit = new Kit();
    const { floor: ground, wall, ceiling, panelled } = look[id];
    const long = from - to;
    const mid = (from + to) / 2;
    kit.slab(ground, WIDE, 0.2, long, 0, -0.1, mid, id === 'archive' || id === 'lobby' ? 2.2 : 3);
    kit.box(ceiling, WIDE, 0.2, long, 0, TALL + 0.1, mid);
    for (const s of [-1, 1]) {
      kit.slab(wall, 0.4, TALL, long, s * (WIDE / 2), TALL / 2, mid, 4);
      const x = s * (WIDE / 2 - 0.23);
      if (panelled) {
        kit.box(panel, 0.08, 1.25, long, x, 0.62, mid);
        kit.box(m.darkWood, 0.14, 0.07, long, x, 1.28, mid);
        for (let z = to + 0.6; z < from; z += 1.2) kit.box(m.darkWood, 0.1, 0.86, 0.06, s * (WIDE / 2 - 0.26), 0.7, z);
      }
      kit.box(id === 'back' ? m.pale : m.black, 0.12, 0.16, long, x, 0.08, mid);
      kit.box(ceiling, 0.24, 0.2, long, s * (WIDE / 2 - 0.3), TALL - 0.1, mid);
    }
    // The wall at the far end, with a doorway unless it is the last room.
    const last = id === 'back';
    if (last) {
      kit.slab(wall, WIDE, TALL, 0.4, 0, TALL / 2, to - 0.2, 4);
    } else {
      const side = (WIDE - DOOR.wide) / 2;
      for (const s of [-1, 1]) {
        kit.slab(wall, side, TALL, 0.4, s * (DOOR.wide / 2 + side / 2), TALL / 2, to, 4);
        kit.box(m.darkWood, 0.18, DOOR.tall, 0.56, s * (DOOR.wide / 2 + 0.02), DOOR.tall / 2, to);
        if (panelled) kit.box(panel, side, 1.25, 0.5, s * (DOOR.wide / 2 + side / 2), 0.62, to);
      }
      kit.slab(wall, DOOR.wide, TALL - DOOR.tall, 0.4, 0, (TALL + DOOR.tall) / 2, to, 4);
      kit.box(m.darkWood, DOOR.wide + 0.3, 0.2, 0.56, 0, DOOR.tall + 0.05, to);
    }
    if (id === 'lobby') kit.slab(wall, WIDE, TALL, 0.4, 0, TALL / 2, from + 0.2, 4);

    // Lamps over the walk, or a strip of daylight.
    const group = kit.build();
    if (id === 'back') {
      const glow = new Mesh(new BoxGeometry(3.4, 0.06, long - 5), daylight);
      glow.position.set(0, TALL - 0.02, mid);
      group.add(glow);
      const window = new Mesh(new PlaneGeometry(4.6, 3), new MeshBasicMaterial({ map: morning(), toneMapped: false }));
      window.position.set(0, 2.55, to + 0.03);
      const bars = new Kit();
      for (const x of [-2.3, -0.77, 0.77, 2.3]) bars.box(m.pale, 0.09, 3.1, 0.1, x, 2.55, to + 0.06);
      for (const y of [1.05, 2.55, 4.05]) bars.box(m.pale, 4.7, 0.09, 0.1, 0, y, to + 0.06);
      group.add(window, bars.build());
    } else if (id !== 'cost') {
      const shade = new Kit();
      for (let z = from - 3.2; z > to + 2; z -= 5.4) for (const x of [-3, 3]) {
        shade.rod(m.black, 0.012, 0.9, x, TALL - 0.45, z, undefined, 6);
        shade.rod(id === 'standoff' ? m.grey : m.brass, 0.34, 0.2, x, TALL - 1, z, undefined, 28, 0.1);
        shade.rod(lamplight as never, 0.26, 0.02, x, TALL - 1.105, z, undefined, 24);
      }
      const lamps = shade.build({ shadows: false });
      group.add(lamps);
    }
    if (!last) {
      const next = ROOMS[ROOMS.findIndex((r) => r.id === id) + 1];
      const over = sign(...SIGNS[next.id], 5.4);
      over.position.set(0, DOOR.tall + 0.85, to + 0.215);
      group.add(over);
    }
    group.traverse((o) => { if ((o as Mesh).isMesh && (o as Mesh).material === ceiling) o.castShadow = false; });
    scene.add(group);
    rooms.set(id, group);
  }

  // The lobby's back wall, seen on turning round, and its rug and benches.
  const lobby = rooms.get('lobby')!;
  const name = sign(...SIGNS.lobby, 8);
  name.position.set(0, 3.2, 8.98);
  name.rotation.y = Math.PI;
  lobby.add(name);
  const bits = new Kit();
  const rug = matt(0x7a2c22, { roughness: 1 });
  bits.box(rug, 3.4, 0.02, 10.4, 0, 0.012, 3.4);
  bits.box(m.brass, 0.05, 0.022, 10.4, 1.55, 0.014, 3.4);
  bits.box(m.brass, 0.05, 0.022, 10.4, -1.55, 0.014, 3.4);
  for (const s of [-1, 1]) {
    bits.box(m.wood, 0.55, 0.08, 2.4, s * 7.6, 0.46, 4);
    for (const z of [3.1, 4.9]) bits.box(m.darkWood, 0.45, 0.44, 0.1, s * 7.6, 0.22, z);
    bits.rod(m.red, 0.3, 0.5, s * 7.7, 0.25, 0, undefined, 24, 0.38);
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      bits.box(m.leaf, 0.1, 0.9, 0.012, s * 7.7 + Math.cos(a) * 0.18, 0.95, Math.sin(a) * 0.18, [Math.sin(a) * 0.4, -a, -Math.cos(a) * 0.4]);
    }
  }
  lobby.add(bits.build());

  const hemi = new HemisphereLight(0xffffff, 0x444444, 1);
  // One lamp far above casts every shadow. Nothing in the building moves enough to draw them twice.
  const sun = new DirectionalLight(0xfff0da, 1);
  sun.position.set(14, 60, -36);
  sun.target.position.set(0, 0, -56.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 4096);
  Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 70, bottom: -70, near: 10, far: 110 });
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  scene.add(hemi, sun, sun.target);

  // Four lamps follow the visitor from exhibit to exhibit, because each lamp in a scene costs time on every pixel.
  const spots = [0, 1, 2, 3].map(() => {
    const spot = new SpotLight(0xffffff, 0, 9, 0.62, 0.7, 1.2);
    scene.add(spot, spot.target);
    return { spot, on: null as Vector3 | null, level: 0 };
  });
  return { scene, rooms, hemi, sun, spots, dispose: () => env.dispose() };
}
