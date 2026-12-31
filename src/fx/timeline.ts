import type { Moment } from './air';

/** What the camera and the speakers do at one step. All of it is worked out from the shot's own readings. */
export interface Cue {
  /** Energy let go in this step, in points of score. */
  power: number;
  /** All the heat on the board, near 1 for a good burst. */
  heat: number;
  exposure: number;
  shake: { x: number; y: number; roll: number; punch: number };
  /** Air pressure on the left and right, above rest. */
  left: number;
  right: number;
  /** How suddenly the pressure rose in this step. */
  jolt: number;
  /** Charge burned in this step. */
  roar: number;
  level: number;
  chain: number;
  squeeze: number;
  /** How fast the core is being squeezed or let go. */
  strain: number;
  /** Bells, lanterns and the hum, for designs that have them. */
  ringing: number;
  glow: number;
  hum: number;
  /** Colours split at the edge of the picture when the camera is hit. */
  split: number;
}

export interface Mark { step: number; name: string }

const HEAT_UNIT = 60_000;
/** Playback runs 60 steps a second at normal speed, so the camera swings in steps too and slows down with the rest. */
const TICK = 1 / 60;
const ROLL = 0.35;

/** The camera sits on three springs. The air pressure at the microphones pushes them. */
const SPRINGS = [
  { rate: 7.5 * 2 * Math.PI, damp: 0.13 },
  { rate: 9.5 * 2 * Math.PI, damp: 0.15 },
  { rate: 5 * 2 * Math.PI, damp: 0.12 },
  { rate: 4 * 2 * Math.PI, damp: 0.35 },
];

export class Timeline {
  readonly moments: Moment[] = [];
  readonly cues: Cue[] = [];
  /** Steps at which something worth jumping to happened. */
  marks: Mark[] = [];
  private springs = SPRINGS.map(() => ({ at: 0, speed: 0 }));
  private eye = 0;

  constructor(private score: (m: Moment) => number) {}

  add(m: Moment) {
    const before = this.moments[this.moments.length - 1];
    this.moments.push(m);
    const last = this.cues[this.cues.length - 1];
    const heat = m.heat / HEAT_UNIT;
    // The camera's iris closes quickly and opens slowly, so a burst is blinding at first.
    this.eye += (heat - this.eye) * (heat > this.eye ? 0.07 : 0.04);
    const left = m.west;
    const right = m.east;
    const mean = (m.east + m.west + m.north + m.south) / 4;
    const was = before ? (before.east + before.west + before.north + before.south) / 4 : 0;
    const across = m.west - m.east - (before ? before.west - before.east : 0);
    const down = m.north - m.south - (before ? before.north - before.south : 0);
    const jump = Math.max(-1.5, Math.min(3, mean - was));
    // The burst also kicks the plate straight away, long before the blast gets there through the air.
    const power = before ? Math.max(0, this.score(m) - this.score(before)) : 0;
    const kick = Math.max(-0.4, Math.min(0.4, 0.35 * (power - (last?.power ?? 0))));
    const push = [across + 0.55 * jump + kick, down - 0.45 * jump + 0.7 * kick, 0.5 * across - 0.4 * down + 0.5 * jump - 0.5 * kick, jump + 0.6 * kick];
    this.springs.forEach((s, i) => {
      const { rate, damp } = SPRINGS[i];
      s.speed += push[i] * 2.4;
      // Two half steps keep the stiff springs steady.
      for (let k = 0; k < 2; k++) {
        s.speed += (-rate * rate * s.at - 2 * damp * rate * s.speed) * (TICK / 2);
        s.at += s.speed * (TICK / 2);
      }
    });
    const [x, y, roll, punch] = this.springs.map((s) => Math.max(-0.035, Math.min(0.035, s.at)));
    this.cues.push({
      power,
      heat,
      exposure: 1.25 / (1 + 0.45 * this.eye),
      shake: { x, y, roll: roll * ROLL, punch: Math.max(0, punch) },
      left, right, jolt: Math.max(0, mean - was),
      roar: before ? Math.max(0, m.charge - before.charge) : m.charge,
      level: m.level, chain: m.chain, squeeze: m.squeeze,
      strain: before && m.dt ? (m.squeeze - before.squeeze) / m.dt : 0,
      ringing: m.ringing ?? 0, glow: m.glow ?? 0, hum: m.hum ?? 0,
      split: Math.max((last?.split ?? 0) * 0.93, Math.min(0.006, Math.abs(jump) * 0.03 + power * 0.0016)),
    });
  }

  get steps() { return this.moments.length; }

  /** The step where the most energy was let go, or the tightest squeeze if none was. */
  get peak(): number {
    const { cues } = this;
    let best = 0;
    cues.forEach((c, i) => { if (c.power > cues[best].power) best = i; });
    if (cues.length && cues[best].power > 0.02) return best;
    cues.forEach((c, i) => { if (c.squeeze > cues[best].squeeze) best = i; });
    return best;
  }

  /** Finds the moments worth a mark, once a shot has ended. */
  findMarks(): Mark[] {
    const { cues, moments } = this;
    const out: Mark[] = [];
    const put = (step: number, name: string) => { if (step > 0) out.push({ step, name }); };
    put(cues.findIndex((c) => c.squeeze > 1.08), 'Push arrives');
    if (moments[0]?.chain < 1) put(cues.findIndex((c) => c.chain >= 1), 'Chain passes 1');
    let tight = 0;
    cues.forEach((c, i) => { if (c.squeeze > cues[tight].squeeze) tight = i; });
    if (cues[tight]?.squeeze > 1.08) put(tight, 'Tightest squeeze');
    const peak = this.peak;
    if (cues[peak]?.power > 0.02) {
      put(peak, 'Burst');
      // The blast needs time to cross the board, so look for it after the burst.
      let hit = peak;
      cues.forEach((c, i) => { if (i > peak && c.jolt > (hit === peak ? 0.05 : cues[hit].jolt)) hit = i; });
      if (hit > peak) put(hit, 'Blast hits the wall');
    }
    return this.marks = out.sort((a, b) => a.step - b.step);
  }
}
