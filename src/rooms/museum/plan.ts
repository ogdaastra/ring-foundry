import type { HallId } from './exhibits';

/** The building is one straight walk. Sizes are in metres, and visitors walk towards smaller z. */
export const WIDE = 18;
export const TALL = 5;
export const DOOR = { wide: 4.2, tall: 3.3 };

export type RoomId = 'lobby' | 'archive' | HallId;
export interface Room { id: RoomId; from: number; to: number }

export const ROOMS: Room[] = [
  { id: 'lobby', from: 9, to: -2 },
  { id: 'archive', from: -2, to: -24 },
  { id: 'standoff', from: -24, to: -54 },
  { id: 'cost', from: -54, to: -88 },
  { id: 'back', from: -88, to: -122 },
];

export interface Spot { id: string; x: number; z: number; turn: number; /** Where a visitor stands to look at it. */ stand: [number, number] }

const LEFT = Math.PI / 2;
const against = (id: string, side: -1 | 1, z: number): Spot => ({ id, x: side * 7.4, z, turn: side < 0 ? LEFT : -LEFT, stand: [side * (id === 'wall' || id === 'fence' || id === 'cranes' ? 3.1 : 3.8), z] });

export const DESIGN_SPOTS: Spot[] = [0, 1, 2, 3, 4, 5].map((i) => {
  const side = i % 2 ? 1 : -1;
  const z = -6.5 - Math.floor(i / 2) * 6.5;
  return { id: `design-${i}`, x: side * 5.6, z, turn: side < 0 ? LEFT * 0.8 : -LEFT * 0.8, stand: [side * 2.6, z + 0.6] };
});

export const SPOTS: Spot[] = [
  against('sputnik', -1, -29),
  against('desk', 1, -29),
  against('columns', -1, -35.5),
  against('wall', 1, -36),
  against('submarine', -1, -42.5),
  against('alarm', 1, -43),
  { id: 'clock', x: -7.4, z: -49.5, turn: LEFT, stand: [-2.4, -49.5] },

  { id: 'lanterns', x: 0, z: -69, turn: 0, stand: [0, -62.6] },
  against('cranes', 1, -58.5),
  against('atoll', -1, -58.5),
  against('boat', 1, -65.5),
  against('steppe', -1, -65.5),
  against('maralinga', 1, -73),
  against('downwind', -1, -73),
  against('witness', 1, -81.5),

  against('teeth', -1, -93),
  against('hotline', 1, -93),
  against('testban', -1, -99.5),
  against('npt', 1, -99.5),
  against('fence', -1, -106.5),
  against('cut', 1, -106.5),
  against('six', -1, -114),
  against('listening', 1, -114),
  { id: 'today', x: 0, z: -118.6, turn: 0, stand: [0, -115] },
];

/** The pool in the middle of the third hall, which nobody can walk into. */
export const POOL = { x: 2.95, z: 5.35, at: -69 };

export const roomAt = (z: number): Room => ROOMS.find((r) => z <= r.from && z > r.to) ?? (z > 0 ? ROOMS[0] : ROOMS[ROOMS.length - 1]);

export interface Post { x: number; z: number; r: number }

/** Moves a visitor and keeps them out of walls, stands and water. */
export function walkTo(from: { x: number; z: number }, dx: number, dz: number, posts: readonly Post[]): { x: number; z: number } {
  const body = 0.35;
  let x = from.x + dx;
  let z = from.z + dz;
  for (const p of posts) {
    const d = Math.hypot(x - p.x, z - p.z);
    const least = p.r + body;
    if (d < least && d > 1e-6) { x = p.x + ((x - p.x) / d) * least; z = p.z + ((z - p.z) / d) * least; }
  }
  const [px, pz] = [POOL.x + body, POOL.z + body];
  if (Math.abs(x) < px && Math.abs(z - POOL.at) < pz) {
    if (px - Math.abs(x) < pz - Math.abs(z - POOL.at)) x = Math.sign(x || 1) * px;
    else z = POOL.at + Math.sign(z - POOL.at || 1) * pz;
  }
  x = Math.min(WIDE / 2 - body, Math.max(-WIDE / 2 + body, x));
  z = Math.min(ROOMS[0].from - body, Math.max(ROOMS[ROOMS.length - 1].to + body, z));
  // Walls between rooms can only be crossed through their doorway.
  for (const { to } of ROOMS.slice(0, -1)) {
    const thick = 0.25 + body;
    if (Math.abs(z - to) >= thick) continue;
    const gap = DOOR.wide / 2 - body;
    if (Math.abs(x) <= gap) continue;
    if (Math.abs(from.x) <= gap + 0.01 && Math.abs(from.z - to) < thick) x = Math.sign(x) * gap;
    else z = to + (from.z >= to ? thick : -thick);
  }
  return { x, z };
}
