import type { Outcome } from '../log';

export type Kind = 'nothing' | 'dud' | 'early' | 'leaning' | 'twin' | 'clean';

/**
 * How a shot looks out on the Pan. Every number is made up to look good and to
 * follow the game's own score. None of it describes a real explosion.
 */
export interface Burst {
  kind: Kind;
  title: string;
  /** What Petra Lund, the range chief, writes in the log. */
  remark: string;
  /** Size of the first fireball, in scene units. */
  size: number;
  /** Heat at the start. 1 is a good shot. */
  heat: number;
  /** Smoke at the start, from a shot that did not burn cleanly. */
  smoke: number;
  /** 0 is orange fire, 1 is the blue-white of lit fuel. */
  blue: number;
  /** Violet in the smoke, from core that never reacted. */
  violet: number;
  /** Strength of a second pulse a moment after the first, from the fuel. */
  second: number;
  /** How far the column leans, in cells across for each cell up. */
  lean: [number, number];
  /** How ragged the cloud is, 0 to 1. */
  ragged: number;
  /** How much slower than a small one a big cloud moves. */
  slow: number;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

export function burstOf(o: Outcome): Burst {
  const { score } = o;
  const size = score < 0.05 ? 3.5 : 6 + 9 * Math.cbrt(Math.min(score, 2000));
  const thrown = Math.hypot(...o.drift);
  // The push arriving late on one side, or not at all, both tip the column over.
  const uneven = clamp((o.gap - 4) / 24 + (0.92 - o.cover) * 1.4);
  const push = clamp(Math.max(uneven, thrown / 20)) * 0.5;
  const lean: [number, number] = thrown > 0.5 ? [(o.drift[0] / thrown) * push, (o.drift[1] / thrown) * push] : [push, 0];
  const early = o.rest >= 1;
  const kind: Kind = score < 0.05 ? 'nothing'
    : early && score < 20 ? 'early'
    : score < 1 ? 'dud'
    : o.fuelShare >= 0.05 ? 'twin'
    : push > 0.12 ? 'leaning' : 'clean';
  const words: Record<Kind, [string, string]> = {
    nothing: ['Nothing to see', 'Charge went bang, core did not. I have had louder lunches.'],
    dud: ['A damp squib', 'Brief glow, a lot of smoke. The tower is annoyed but standing somewhere.'],
    early: ['Went off early', 'It started before we did. Low, dirty and sulking along the ground.'],
    leaning: ['A leaning column', 'Pushed from one side, so it left by the other. My hat is in Merrow now.'],
    twin: ['A double flash', 'Two flashes. The second one was the fuel, and the second one was the good one.'],
    clean: score >= 60 ? ['A tall clean column', 'Straight up, round on top. Frame that one.'] : ['A clean round burst', 'Tidy. Rose straight and kept its shape.'],
  };
  const [title, remark] = words[kind];
  return {
    kind, title, remark, size,
    heat: clamp(0.25 + 0.75 * Math.min(1, score / 12), 0.12, 1) * (kind === 'early' ? 0.6 : 1) * (score < 0.05 ? 0.35 : 1),
    smoke: kind === 'early' ? 0.95 : kind === 'dud' || kind === 'nothing' ? 0.8 : 0.25 + 0.3 * push,
    blue: clamp(o.fuelShare * 1.6),
    violet: clamp((1 - o.coreShare) * 0.75) * (score < 0.05 ? 0.4 : 1),
    second: clamp(o.fuelShare * 1.4) * (o.fuelShare >= 0.05 ? 1 : 0),
    lean,
    ragged: clamp(0.25 + uneven * 0.6 + (early ? 0.3 : 0)),
    slow: Math.sqrt(size / 30),
  };
}

/** Speed of the front, in paces a second. The specks in shaders.ts run at the same speed. */
export const FRONT = 130;

/** Seconds until the front reaches a place this far away. */
export const arrivalAt = (distance: number, b: Burst) => Math.max(0, distance - b.size * 0.7) / FRONT;

/** How hard the front shoves there, in shoves. One shove tips a crate, four fell a pole. */
export const shoveAt = (distance: number, b: Burst) => (b.heat * 1.15 * b.size ** 1.5) / Math.max(20, distance - b.size) ** 0.85;

/** The needle of a gauge, `t` seconds after the shot: a sharp kick, then a softer pull back. */
export function gauge(t: number, distance: number, b: Burst): number {
  const since = t - arrivalAt(distance, b);
  if (since < 0) return 0;
  const width = 0.35 + distance / 900;
  const x = since / width;
  return shoveAt(distance, b) * (x < 0.08 ? x / 0.08 : (1 - (x - 0.08) * 0.9) * Math.exp(-(x - 0.08) * 1.5));
}
