import { MAT, MATERIALS, MATERIAL_NAMES, MAT_SLOTS, type MaterialName } from './materials';

/**
 * The deep rules: bodies that bend and crack, air that carries fumes, current,
 * pull and light, and pieces that change because of any of them. docs/deep.md
 * describes them. All of it is invented and unitless, like everything else here.
 */

/** What a piece can feel where it stands. */
export const SENSES = ['heat', 'damp', 'sour', 'spore', 'flow', 'chain', 'crack', 'light'] as const;
export type Sense = (typeof SENSES)[number];
/** Damp, sour fume and spores, in that order. */
type Fumes = [damp: number, sour: number, spore: number];

export interface Deep {
  /** How strongly each sense stirs it. Below zero, a sense holds it back. */
  feels?: Partial<Record<Sense, number>>;
  /** back: follows the stirring both ways. once: is used up and never returns. grow: spreads while stirred, and dies back when hot.
   * wakes: a core or fuel that is awake while stirred, and asleep otherwise. */
  how?: 'back' | 'once' | 'grow' | 'wakes';
  /** It turns once stirred past `at`, more or less suddenly by `blur`, at `rate`. */
  at?: number;
  blur?: number;
  rate?: number;
  /** Heat let go as it turns. Below zero it takes heat in. */
  gives?: number;
  /** How many times its own size it gains once turned. */
  swells?: number;
  /** Fumes let go as it turns, and fumes it keeps breathing out: once turned, or until it is used up. */
  emits?: Fumes;
  breathes?: Fumes;
  /** How quickly it takes fumes out of the air. */
  drinks?: Fumes;
  /** A body that holds its shape. Without one, material flows. */
  body?: {
    /** Resistance to bending. */
    stiff: number;
    /** Bend it keeps for good past this. Leave out for a body that always springs back. */
    yields?: number;
    /** Bend or stretch at which it starts to crack. Leave out for one that never does. */
    cracks?: number;
    /** Resistance to being pulled apart. */
    grip: number;
    /** Share of all this that is left once turned, and the heat at which half is gone. */
    after?: number;
    softens?: number;
  };
  /** How readily current crosses it, before and after turning. */
  carries?: [number, number];
  /** Current it pours in, before and after turning. */
  pours?: [number, number];
  /** How much current it swallows. */
  sinks?: number;
  /** Heat from the current inside it. */
  resists?: number;
  /** Pull it gives off by itself, and for each unit of current. A magnet loses it as it turns. */
  magnet?: number;
  coil?: number;
  /** How strongly pull moves it. */
  drawn?: number;
  /** Light it gives once turned, and how much light it stops. */
  shines?: number;
  blocks?: number;
}

export const DEEP: Partial<Record<MaterialName, Deep>> = {
  // The first fifteen. These only count in designs that use the deep rules.
  core: { body: { stiff: 2, yields: 0.05, grip: 4, softens: 4 } },
  shell: { body: { stiff: 10, yields: 0.05, grip: 30, softens: 10 }, carries: [0.8, 0.8], drawn: 0.3 },
  mirror: { body: { stiff: 0.3, cracks: 0.08, grip: 0.25 }, carries: [0.4, 0.4] },
  charge: { blocks: 0.6 },
  fuel: { blocks: 0.1 },
  sponge: { body: { stiff: 0.05, yields: 0.1, grip: 0.04 }, drinks: [0.4, 0.1, 0.1] },
  foam: { body: { stiff: 0.004, yields: 0.05, grip: 0.002 }, blocks: 0.2 },
  wax: { body: { stiff: 0.1, yields: 0.03, grip: 0.1, after: 0 }, blocks: 0.4 },
  clay: { body: { stiff: 0.02, yields: 0.02, grip: 0.03, after: 12 }, drinks: [0.1, 0, 0] },
  bell: { body: { stiff: 0.4, yields: 0.06, grip: 0.5, softens: 2 }, carries: [1, 1] },
  echo: { body: { stiff: 0.6, cracks: 0.08, grip: 0.5 } },
  lens: { body: { stiff: 0.5, cracks: 0.07, grip: 0.4 }, blocks: 0.02 },
  hush: { body: { stiff: 0.01, yields: 0.1, grip: 0.01 }, drinks: [0.2, 0.1, 0.1] },
  lantern: { body: { stiff: 0.3, cracks: 0.08, grip: 0.3 }, shines: 0.5, blocks: 0.05 },
  lode: { body: { stiff: 0.4, cracks: 0.12, grip: 0.4 }, carries: [0.4, 0.4], drawn: 0.6 },

  // Things that hold their shape.
  glass: { body: { stiff: 0.9, cracks: 0.05, grip: 0.8 }, blocks: 0.01 },
  iron: {
    feels: { sour: 0.7, damp: 0.25 }, how: 'once', at: 0.35, blur: 0.15, rate: 0.12, gives: 0.04,
    body: { stiff: 0.9, yields: 0.05, grip: 0.9, after: 0.08, softens: 1.5 }, carries: [1.4, 0.02], drawn: 1,
  },
  rubber: { body: { stiff: 0.12, grip: 0.3, softens: 0.8 } },
  brick: { body: { stiff: 0.7, cracks: 0.06, grip: 0.4 } },

  // Water in all its moods, and what lives on it.
  ice: {
    feels: { heat: 1 }, how: 'once', at: 0.1, blur: 0.06, rate: 0.6, gives: -0.1, emits: [0.5, 0, 0],
    body: { stiff: 0.5, cracks: 0.04, grip: 0.3, after: 0 }, carries: [0, 0.4], blocks: 0.02,
  },
  water: { feels: { heat: 1 }, how: 'once', at: 0.14, blur: 0.06, rate: 0.3, gives: -0.2, swells: 2.5, emits: [3, 0, 0], breathes: [0.05, 0, 0], carries: [0.4, 0], blocks: 0.02 },
  salt: { feels: { damp: 1 }, how: 'back', at: 0.25, blur: 0.12, rate: 0.6, drinks: [0.5, 0, 0], body: { stiff: 0.3, cracks: 0.04, grip: 0.15, after: 0 }, carries: [0, 1.6] },
  moss: { feels: { damp: 0.6, light: 0.5 }, how: 'grow', at: 0.33, blur: 0.12, rate: 0.35, swells: 1.2, blocks: 0.15, drinks: [0.03, 0, 0], breathes: [0, 0, 0.03], body: { stiff: 0.03, yields: 0.1, grip: 0.05 } },
  puffball: { feels: { crack: 1, heat: 0.6 }, how: 'once', at: 0.3, blur: 0.15, rate: 1.5, emits: [0, 0, 4], body: { stiff: 0.06, cracks: 0.05, grip: 0.04, after: 0 } },
  yeast: { feels: { spore: 1, damp: 0.5, heat: 0.4 }, how: 'grow', at: 0.22, blur: 0.12, rate: 0.12, gives: 0.03, swells: 2, drinks: [0.04, 0, 0.1], body: { stiff: 0.03, yields: 0.05, grip: 0.04 } },

  // Things that burn, and things that eat.
  coal: { feels: { heat: 1, damp: -0.6 }, how: 'once', at: 0.22, blur: 0.1, rate: 0.05, gives: 3, emits: [0, 0.4, 0], shines: 0.5, body: { stiff: 0.3, cracks: 0.06, grip: 0.2, after: 0 } },
  tar: { feels: { heat: 1, damp: -0.4 }, how: 'once', at: 0.3, blur: 0.12, rate: 0.12, gives: 2.5, emits: [0, 1.6, 0], shines: 0.7, body: { stiff: 0.05, yields: 0.02, grip: 0.3, softens: 0.3 } },
  tinder: { feels: { heat: 1.4, light: 0.6, flow: 1.2, damp: -1 }, how: 'once', at: 0.4, blur: 0.15, rate: 0.5, gives: 1.6, shines: 0.8, carries: [0.8, 0], body: { stiff: 0.01, yields: 0.05, grip: 0.01, after: 0 } },
  vinegar: { how: 'once', at: -1, blur: 0.1, rate: 0.02, emits: [0, 14, 0], carries: [0.5, 0.5], blocks: 0.02 },
  chalk: { feels: { sour: 1 }, how: 'once', at: 0.15, blur: 0.1, rate: 0.25, gives: 0.03, swells: 0.5, emits: [1.2, 0, 0], drinks: [0, 0.8, 0], body: { stiff: 0.25, cracks: 0.04, grip: 0.1, after: 0 } },

  // Current, pull and light.
  copper: { feels: { sour: 1 }, how: 'once', at: 0.7, blur: 0.2, rate: 0.05, body: { stiff: 0.4, yields: 0.03, grip: 0.7, softens: 1.5 }, carries: [5, 0.8], resists: 0.004 },
  jar: { feels: { flow: 1 }, how: 'once', at: 0.4, blur: 0.4, rate: 0.015, body: { stiff: 0.5, cracks: 0.08, grip: 0.5 }, carries: [1.5, 1], pours: [0.5, 0] },
  filament: { feels: { flow: 1 }, how: 'back', at: 0.3, blur: 0.2, rate: 1.5, body: { stiff: 0.3, yields: 0.05, grip: 0.4 }, carries: [0.8, 0.8], resists: 0.06, shines: 1.6, blocks: 0.05 },
  stake: { body: { stiff: 0.6, yields: 0.05, grip: 0.7 }, carries: [2, 2], sinks: 1.5 },
  coil: { body: { stiff: 0.7, yields: 0.08, grip: 0.9 }, carries: [2, 2], coil: 1.5, resists: 0.004 },
  magnet: { feels: { heat: 1 }, how: 'back', at: 0.6, blur: 0.2, rate: 1, body: { stiff: 0.8, cracks: 0.1, grip: 0.8 }, carries: [0.6, 0.6], magnet: 1, drawn: 1 },
  fuse: { feels: { flow: 1, heat: 1 }, how: 'once', at: 1.5, blur: 0.3, rate: 0.6, body: { stiff: 0.1, yields: 0.03, grip: 0.2, after: 0 }, carries: [3, 0], resists: 0.03 },
  suncloth: { feels: { light: 1 }, how: 'back', at: 0.25, blur: 0.15, rate: 1, body: { stiff: 0.05, grip: 0.2 }, carries: [1, 1], pours: [0, 0.4], blocks: 0.3 },
  witness: { feels: { chain: 1 }, how: 'once', at: 0.25, blur: 0.15, rate: 3, body: { stiff: 0.6, cracks: 0.1, grip: 0.5 }, carries: [0, 4], blocks: 0.05 },

  // More kinds of core and fuel, each woken by something else. The hum wakes choir and hymn, which is in materials.ts.
  ember: { feels: { heat: 1 }, how: 'wakes', at: 0.04, blur: 0.03, rate: 1, body: { stiff: 2, yields: 0.05, grip: 4, softens: 4 } },
  frost: { feels: { heat: -1 }, how: 'wakes', at: -6, blur: 2, rate: 2, body: { stiff: 2, yields: 0.05, grip: 4, softens: 4 } },
  dawn: { feels: { light: 1 }, how: 'wakes', at: 0.04, blur: 0.03, rate: 1, body: { stiff: 2, yields: 0.05, grip: 4, softens: 4 }, blocks: 0 },
  storm: { feels: { flow: 1 }, how: 'wakes', at: 0.2, blur: 0.12, rate: 1, body: { stiff: 2, yields: 0.05, grip: 4, softens: 4 }, carries: [1.4, 1.4] },
  choir: { body: { stiff: 2, yields: 0.05, grip: 4, softens: 4 } },
  crystal: { feels: { crack: -1 }, how: 'wakes', at: -0.3, blur: 0.25, rate: 4, body: { stiff: 2, cracks: 0.35, grip: 3 }, blocks: 0.05 },
  bloom: { feels: { spore: 1 }, how: 'wakes', at: 0.04, blur: 0.03, rate: 0.4, body: { stiff: 2, yields: 0.05, grip: 4, softens: 4 }, drinks: [0, 0, 0.02] },
  fog: { feels: { damp: 1 }, how: 'wakes', at: 0.03, blur: 0.02, rate: 0.6, blocks: 0.1 },
  gleam: { feels: { light: 1 }, how: 'wakes', at: 0.5, blur: 0.25, rate: 1, blocks: 0.02 },
  thunder: { feels: { flow: 1 }, how: 'wakes', at: 0.2, blur: 0.12, rate: 1, carries: [1.4, 1.4], resists: 0.3, blocks: 0.1 },
  hymn: { blocks: 0.1 },
  smoulder: { body: { stiff: 0.2, yields: 0.05, grip: 0.2 }, blocks: 0.5 },
};

/** First of the materials that need the deep rules, and first of the cores and fuels that sleep and wake. */
export const DEEP_FROM = 16;
export const WAKE_FROM = 40;
export type DeepName = Exclude<MaterialName, 'core' | 'shell' | 'mirror' | 'charge' | 'fuel' | 'sponge' | 'foam' | 'wax' | 'clay' | 'bell' | 'echo' | 'lens' | 'hush' | 'lantern' | 'lode'>;
export const DEEP_NAMES = MATERIAL_NAMES.filter((n): n is DeepName => MAT[n] >= DEEP_FROM);
/** A design uses the deep rules when it asks for them, or holds a material that cannot work without them. */
export const usesDeep = ({ cells, deep }: { cells: Uint8Array; deep?: boolean }): boolean => !!deep || cells.some((id) => id >= DEEP_FROM);

export const DEEP_FLOATS = 40;
const HOW = { back: 1, once: 2, grow: 3, wakes: 4 };
/** How awake a core or fuel is before the shot, when it is cold, whole, dark and quiet. From 0 to 1. */
export function awakeAtRest(id: number): number {
  const name = MATERIAL_NAMES.find((n) => MAT[n] === id)!;
  const x = DEEP[name];
  if (x?.how !== 'wakes') return MATERIALS[name].turns?.how === 'wakes' ? 0 : 1;
  const t = Math.min(Math.max((0 - (x.at! - x.blur!)) / (2 * x.blur!), 0), 1);
  return t * t * (3 - 2 * t);
}

/** Stands in for "never", since shaders have no safe infinity. */
const NEVER = 1e6;

/** Ten vec4f per material id, matching `Deep` in the shader. */
export function packDeep(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(MAT_SLOTS * DEEP_FLOATS);
  const none: Fumes = [0, 0, 0];
  for (const name of MATERIAL_NAMES) {
    const x = DEEP[name] ?? {};
    const b = x.body;
    out.set([
      ...SENSES.map((s) => x.feels?.[s] ?? 0),
      x.at ?? NEVER, x.blur ?? 1, x.rate ?? 0, x.how ? HOW[x.how] : 0,
      x.gives ?? 0, x.swells ?? 0, b?.after ?? 1, b?.softens ?? NEVER,
      b?.stiff ?? 0, b?.yields ?? NEVER, b?.cracks ?? NEVER, b?.grip ?? 0,
      ...(x.emits ?? none), x.resists ?? 0,
      ...(x.breathes ?? none), x.shines ?? 0,
      ...(x.drinks ?? none), x.blocks ?? 1,
      ...(x.carries ?? [0, 0]), ...(x.pours ?? [0, 0]),
      x.sinks ?? 0, x.magnet ?? 0, x.coil ?? 0, x.drawn ?? 0,
    ], MAT[name] * DEEP_FLOATS);
  }
  return out;
}
