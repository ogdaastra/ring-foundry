/**
 * Every number here is invented and unitless. They are tuned so that layered
 * designs make good puzzles. None of them describes a real material.
 */
export const MAT = {
  void: 0, core: 1, shell: 2, mirror: 3, charge: 4, fuel: 5, sponge: 6, foam: 7,
  wax: 8, clay: 9, bell: 10, echo: 11, lens: 12, hush: 13, lantern: 14, lode: 15,
  glass: 16, iron: 17, rubber: 18, brick: 19,
  ice: 20, water: 21, salt: 22, moss: 23, puffball: 24, yeast: 25,
  coal: 26, tar: 27, tinder: 28, vinegar: 29, chalk: 30,
  copper: 31, jar: 32, filament: 33, stake: 34, coil: 35, magnet: 36, fuse: 37, suncloth: 38, witness: 39,
} as const;
export type MaterialName = Exclude<keyof typeof MAT, 'void'>;

export interface Material {
  label: string;
  hint: string;
  colour: [number, number, number];
  /** Weight per cell at rest. */
  density: number;
  /** Resistance to being squeezed. */
  stiffness: number;
  /** How sharply that resistance rises. */
  hardening: number;
  /** How strongly heat turns into push. */
  push: number;
  /** Energy per unit weight released when fully used. */
  energy: number;
  /** Chain particles: made, lost, and bounced, per unit weight. */
  make: number;
  lose: number;
  bounce: number;
  /** How quickly heat passes in and out of it. Heat only travels in designs with a material from the hum set. */
  conduct: number;
  /** What this material does to the hum. Only designs with a material from the hum set have any hum. */
  hum?: Hum;
  /** How this material changes state during a shot. */
  turns?: Turns;
  /** Colour once turned, for the materials whose changes are in deep.ts. */
  after?: [number, number, number];
}

/**
 * The hum is an invented wave that only bells give off. It spreads out at a
 * steady speed, bounces, bends and overlaps like ripples on a pond.
 */
export interface Hum {
  /** How much it slows the hum. A little bends it, and a lot turns it back. */
  slow: number;
  /** How quickly it soaks the hum up. */
  muffle: number;
  /** How loudly it sings once struck. */
  sing?: number;
}

/**
 * One rule covers every change of state. A piece is stirred by heat and by
 * loudness, and it starts to turn once it is stirred past `at`.
 */
export interface Turns {
  /** back: returns when it settles. once: never returns. struck: a bell. fills: a lantern. */
  how: 'back' | 'once' | 'struck' | 'fills';
  at: number;
  /** How gradual the change is on either side of `at`. */
  blur: number;
  /** How quickly it follows. */
  rate: number;
  /** How much heat and loudness each stir it. */
  heat: number;
  loud: number;
  /** Resistance to being stirred about, before and after turning. */
  thick: [number, number];
  /** What `slow` becomes after turning. */
  slowAfter?: number;
  /** Share of `lose` that is left after turning. */
  loseAfter?: number;
  /** Colour after turning. */
  colour: [number, number, number];
}

const m = (x: Material) => x;

export const MATERIALS: Record<MaterialName, Material> = {
  core: m({
    label: 'Core', hint: 'Feeds the chain reaction. Works better when squeezed.',
    colour: [0.72, 0.42, 0.86], density: 4, stiffness: 0.6, hardening: 2.2, push: 0.6, energy: 420,
    make: 0.033, lose: 0.0172, bounce: 0.055,
    conduct: 0.01, hum: { slow: 0.15, muffle: 0.1 },
  }),
  shell: m({
    label: 'Shell', hint: 'Heavy. Carries the push inward and holds things together longer.',
    colour: [0.55, 0.5, 0.46], density: 4, stiffness: 0.8, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.006, bounce: 0.09,
    conduct: 0.1, hum: { slow: 0.25, muffle: 0.12 },
  }),
  mirror: m({
    label: 'Mirror', hint: 'Bounces chain particles back into the core.',
    colour: [0.42, 0.85, 0.68], density: 1.2, stiffness: 0.6, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.001, bounce: 0.45,
    conduct: 0.03, hum: { slow: 0.1, muffle: 0.04 },
  }),
  charge: m({
    label: 'Charge', hint: 'Burns from each spark and shoves its neighbours.',
    colour: [0.95, 0.49, 0.2], density: 1, stiffness: 0.25, hardening: 2, push: 1.8, energy: 0.45,
    make: 0, lose: 0.004, bounce: 0.05,
    conduct: 0.2, hum: { slow: 0.05, muffle: 0.03 },
  }),
  fuel: m({
    label: 'Fuel', hint: 'Lights only when it is very hot and very squeezed.',
    colour: [0.38, 0.7, 0.95], density: 0.5, stiffness: 0.03, hardening: 1.4, push: 0.67, energy: 1500,
    make: 0, lose: 0.002, bounce: 0.05,
    conduct: 0.01, hum: { slow: 0, muffle: 0.03 },
  }),
  sponge: m({
    label: 'Sponge', hint: 'Soaks up chain particles and calms a design.',
    colour: [0.3, 0.38, 0.56], density: 1.2, stiffness: 0.6, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.25, bounce: 0.1,
    conduct: 0.05, hum: { slow: 0.1, muffle: 0.2 },
  }),
  foam: m({
    label: 'Foam', hint: 'Light and soft. Gives the layers room to build up speed.',
    colour: [0.82, 0.82, 0.76], density: 0.12, stiffness: 0.004, hardening: 1.3, push: 0.5, energy: 0,
    make: 0, lose: 0.002, bounce: 0.02,
    conduct: 0.002, hum: { slow: 0, muffle: 0.12 },
  }),
  wax: m({
    label: 'Wax', hint: 'Cold wax turns the hum back. Heat or a loud hum melts it, and runny wax lets the hum through. It sets again as it cools.',
    colour: [0.9, 0.8, 0.56], density: 1, stiffness: 0.4, hardening: 2.2, push: 0.5, energy: -0.08,
    make: 0, lose: 0.003, bounce: 0.03,
    conduct: 0.6, hum: { slow: 10, muffle: 0.03 },
    turns: { how: 'back', at: 0.12, blur: 0.06, rate: 0.8, slowAfter: 0.1, heat: 1, loud: 0.4, thick: [1.6, 0.01], colour: [0.98, 0.6, 0.2] },
  }),
  clay: m({
    label: 'Clay', hint: 'Soft clay lets the hum through, but the hum slowly sets it hard, and set clay is a wall. It never softens again.',
    colour: [0.66, 0.4, 0.32], density: 1.6, stiffness: 0.35, hardening: 2.2, push: 0.5, energy: 0,
    make: 0, lose: 0.004, bounce: 0.06,
    conduct: 0.1, hum: { slow: 0.1, muffle: 0.03 },
    turns: { how: 'once', at: 0.2, blur: 0.1, rate: 0.08, slowAfter: 12, heat: 0, loud: 1, thick: [0.02, 2.2], colour: [0.86, 0.84, 0.8] },
  }),
  bell: m({
    label: 'Bell', hint: 'Hums when it is squeezed suddenly. All bells keep the same beat. Heat dulls them.',
    colour: [0.86, 0.72, 0.28], density: 2.4, stiffness: 0.8, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.004, bounce: 0.06,
    conduct: 0.3, hum: { slow: 0.1, muffle: 0.01, sing: 1 },
    turns: { how: 'struck', at: 0.4, blur: 0.2, rate: 8, heat: 1, loud: 0, thick: [0, 0], colour: [1, 0.95, 0.6] },
  }),
  echo: m({
    label: 'Echo', hint: 'Bounces the hum like a wall. Chain particles slip straight through it.',
    colour: [0.62, 0.72, 0.8], density: 2, stiffness: 0.8, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.001, bounce: 0.01,
    conduct: 0.05, hum: { slow: 30, muffle: 0 },
  }),
  lens: m({
    label: 'Lens', hint: 'The hum slows down inside it, so a round piece bends the hum toward a spot behind it.',
    colour: [0.72, 0.56, 0.9], density: 1.4, stiffness: 0.7, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.002, bounce: 0.03,
    conduct: 0.02, hum: { slow: 0.5, muffle: 0 },
  }),
  hush: m({
    label: 'Hush', hint: 'Soaks up the hum and warms a little as it does. Use it to keep a corner quiet.',
    colour: [0.44, 0.5, 0.42], density: 0.4, stiffness: 0.03, hardening: 1.6, push: 0.5, energy: 0,
    make: 0, lose: 0.01, bounce: 0.03,
    conduct: 0.02, hum: { slow: 0, muffle: 1.5 },
  }),
  lantern: m({
    label: 'Lantern', hint: 'Fills with light while the hum around it is loud. Dark, it soaks up chain particles. Lit, it lets them by. Heat puts it out.',
    colour: [0.26, 0.24, 0.42], density: 1.2, stiffness: 0.6, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.4, bounce: 0.06,
    conduct: 0.1, hum: { slow: 0.1, muffle: 0.04 },
    turns: { how: 'fills', at: 0.35, blur: 0.15, rate: 0.12, heat: 0, loud: 1, thick: [0, 0], loseAfter: 0.02, colour: [0.86, 1, 0.72] },
  }),
  lode: m({
    label: 'Lodestone', hint: 'Every piece is drawn to the balance point of all the lodestone on the board. It lets go while hot or shaken.',
    colour: [0.8, 0.26, 0.3], density: 2, stiffness: 0.8, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.005, bounce: 0.07,
    conduct: 0.3, hum: { slow: 0.2, muffle: 0.05 },
    turns: { how: 'back', at: 0.5, blur: 0.2, rate: 1.5, heat: 1, loud: 1, thick: [0.3, 0.3], colour: [0.42, 0.34, 0.36] },
  }),
  glass: m({
    label: 'Glass', hint: 'Stiff and clear. It holds its shape until it is bent too far, and then it shatters. Light goes straight through.',
    colour: [0.66, 0.82, 0.86], density: 1.5, stiffness: 0.9, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.002, bounce: 0.04,
    conduct: 0.04, hum: { slow: 0.3, muffle: 0 },
  }),
  iron: m({
    label: 'Iron', hint: 'Bends and stays bent. Magnets and coils pull it, and it carries current. Sour fumes and damp rust it to crumbs.',
    colour: [0.5, 0.54, 0.6], after: [0.62, 0.3, 0.14], density: 3, stiffness: 0.9, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.006, bounce: 0.07,
    conduct: 0.4, hum: { slow: 0.2, muffle: 0.03 },
  }),
  rubber: m({
    label: 'Rubber', hint: 'Stretches a long way and always springs back. Dulls the hum and stops current.',
    colour: [0.34, 0.3, 0.36], density: 0.9, stiffness: 0.25, hardening: 2, push: 0.5, energy: 0,
    make: 0, lose: 0.004, bounce: 0.03,
    conduct: 0.01, hum: { slow: 0.1, muffle: 0.5 },
  }),
  brick: m({
    label: 'Brick', hint: 'Keeps heat where it is. Strong under a push, but it cracks when it is bent.',
    colour: [0.72, 0.36, 0.26], density: 2.2, stiffness: 0.8, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.004, bounce: 0.06,
    conduct: 0.002, hum: { slow: 0.4, muffle: 0.05 },
  }),
  ice: m({
    label: 'Ice', hint: 'Holds firm until it warms, then melts. Melting soaks up heat and lets out a little damp.',
    colour: [0.74, 0.9, 0.96], after: [0.32, 0.56, 0.82], density: 0.95, stiffness: 0.5, hardening: 2.2, push: 0.5, energy: 0,
    make: 0, lose: 0.01, bounce: 0.12,
    conduct: 0.7, hum: { slow: 0.4, muffle: 0.01 },
  }),
  water: m({
    label: 'Water', hint: 'Flows, and soaks up heat until it boils. Then it swells into steam and fills the air with damp.',
    colour: [0.26, 0.5, 0.82], after: [0.78, 0.84, 0.88], density: 1, stiffness: 0.4, hardening: 2.2, push: 0.5, energy: 0,
    make: 0, lose: 0.015, bounce: 0.14,
    conduct: 0.8, hum: { slow: 0.1, muffle: 0.02 },
  }),
  salt: m({
    label: 'Salt', hint: 'Drinks damp out of the air. Dry salt stops current, and wet salt carries it.',
    colour: [0.9, 0.87, 0.84], after: [0.6, 0.72, 0.78], density: 1.3, stiffness: 0.5, hardening: 2.2, push: 0.5, energy: 0,
    make: 0, lose: 0.006, bounce: 0.05,
    conduct: 0.1, hum: { slow: 0.1, muffle: 0.05 },
  }),
  moss: m({
    label: 'Moss', hint: 'Grows where there is both damp and light, pushing its neighbours aside. Grown moss breathes out spores. Heat kills it.',
    colour: [0.36, 0.48, 0.22], after: [0.44, 0.76, 0.24], density: 0.6, stiffness: 0.12, hardening: 1.8, push: 0.5, energy: 0,
    make: 0, lose: 0.01, bounce: 0.06,
    conduct: 0.03, hum: { slow: 0.05, muffle: 0.3 },
  }),
  puffball: m({
    label: 'Puffball', hint: 'Bursts when it is cracked or warmed, and fills the air with spores.',
    colour: [0.84, 0.76, 0.6], after: [0.5, 0.42, 0.3], density: 0.35, stiffness: 0.05, hardening: 1.6, push: 0.5, energy: 0,
    make: 0, lose: 0.004, bounce: 0.03,
    conduct: 0.03, hum: { slow: 0, muffle: 0.2 },
  }),
  yeast: m({
    label: 'Yeast', hint: 'Swells to three times its size where the air is damp, warm or full of spores.',
    colour: [0.88, 0.72, 0.46], after: [0.96, 0.86, 0.66], density: 0.7, stiffness: 0.12, hardening: 1.8, push: 0.5, energy: 0,
    make: 0, lose: 0.006, bounce: 0.05,
    conduct: 0.05, hum: { slow: 0.05, muffle: 0.2 },
  }),
  coal: m({
    label: 'Coal', hint: 'Slow to catch and slow to burn. Gives off steady heat, some light and a little sour smoke. Damp puts it out.',
    colour: [0.17, 0.17, 0.2], after: [0.46, 0.4, 0.38], density: 1.4, stiffness: 0.5, hardening: 2.2, push: 0.15, energy: 0,
    make: 0, lose: 0.003, bounce: 0.05,
    conduct: 0.3, hum: { slow: 0.1, muffle: 0.1 },
  }),
  tar: m({
    label: 'Tar', hint: 'Sticky. Burns hot and quickly once it is lit, with thick sour smoke.',
    colour: [0.24, 0.16, 0.12], after: [0.4, 0.34, 0.32], density: 1.1, stiffness: 0.35, hardening: 2.2, push: 0.25, energy: 0,
    make: 0, lose: 0.004, bounce: 0.06,
    conduct: 0.35, hum: { slow: 0.1, muffle: 0.2 },
  }),
  tinder: m({
    label: 'Tinder', hint: 'Catches from heat, bright light or current, and passes the fire on. Damp tinder does nothing.',
    colour: [0.8, 0.62, 0.36], after: [0.3, 0.24, 0.22], density: 0.4, stiffness: 0.04, hardening: 1.6, push: 0.12, energy: 0,
    make: 0, lose: 0.002, bounce: 0.02,
    conduct: 0.2, hum: { slow: 0, muffle: 0.15 },
  }),
  vinegar: m({
    label: 'Vinegar', hint: 'Fills the air around it with sour fumes, which rust iron, dull copper and eat chalk.',
    colour: [0.72, 0.74, 0.3], after: [0.5, 0.56, 0.42], density: 1, stiffness: 0.4, hardening: 2.2, push: 0.5, energy: 0,
    make: 0, lose: 0.01, bounce: 0.12,
    conduct: 0.3, hum: { slow: 0.1, muffle: 0.02 },
  }),
  chalk: m({
    label: 'Chalk', hint: 'Fizzes in sour air. It drinks the fumes, swells and lets out damp.',
    colour: [0.93, 0.93, 0.89], after: [0.74, 0.8, 0.76], density: 1.2, stiffness: 0.4, hardening: 2.2, push: 0.5, energy: 0,
    make: 0, lose: 0.004, bounce: 0.05,
    conduct: 0.08, hum: { slow: 0.1, muffle: 0.08 },
  }),
  copper: m({
    label: 'Copper', hint: 'The best path for current, and for heat. Very sour air turns it green and spoils it.',
    colour: [0.84, 0.46, 0.28], after: [0.34, 0.66, 0.54], density: 3, stiffness: 0.8, hardening: 2.4, push: 0.15, energy: 0,
    make: 0, lose: 0.005, bounce: 0.07,
    conduct: 0.8, hum: { slow: 0.2, muffle: 0.02 },
  }),
  jar: m({
    label: 'Jar', hint: 'Pours out current until it runs down. The current needs somewhere to go, so add a stake.',
    colour: [0.3, 0.4, 0.62], after: [0.32, 0.33, 0.38], density: 1.6, stiffness: 0.7, hardening: 2.4, push: 0.15, energy: 0,
    make: 0, lose: 0.004, bounce: 0.05,
    conduct: 0.05, hum: { slow: 0.2, muffle: 0.05 },
  }),
  filament: m({
    label: 'Filament', hint: 'Glows while current runs through it, and gets hot. Its light wakes suncloth and feeds moss.',
    colour: [0.5, 0.44, 0.4], after: [1, 0.86, 0.46], density: 2, stiffness: 0.7, hardening: 2.4, push: 0.15, energy: 0,
    make: 0, lose: 0.004, bounce: 0.05,
    conduct: 0.1, hum: { slow: 0.1, muffle: 0.02 },
  }),
  stake: m({
    label: 'Stake', hint: 'Swallows current. Without one, current has nowhere to go and hardly moves.',
    colour: [0.36, 0.3, 0.26], density: 2.6, stiffness: 0.8, hardening: 2.4, push: 0.15, energy: 0,
    make: 0, lose: 0.005, bounce: 0.06,
    conduct: 0.3, hum: { slow: 0.2, muffle: 0.05 },
  }),
  coil: m({
    label: 'Coil', hint: 'Pulls iron, but only while current runs through it.',
    colour: [0.88, 0.58, 0.2], density: 2.6, stiffness: 0.8, hardening: 2.4, push: 0.15, energy: 0,
    make: 0, lose: 0.005, bounce: 0.06,
    conduct: 0.3, hum: { slow: 0.2, muffle: 0.03 },
  }),
  magnet: m({
    label: 'Magnet', hint: 'Always pulls iron and other magnets. It stops while it is hot.',
    colour: [0.78, 0.2, 0.22], after: [0.46, 0.34, 0.34], density: 2.6, stiffness: 0.9, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.005, bounce: 0.07,
    conduct: 0.3, hum: { slow: 0.2, muffle: 0.03 },
  }),
  fuse: m({
    label: 'Fuse', hint: 'Carries current until there is too much of it or it gets too hot. Then it breaks for good.',
    colour: [0.74, 0.76, 0.8], after: [0.26, 0.26, 0.28], density: 1.8, stiffness: 0.5, hardening: 2.2, push: 0.15, energy: 0,
    make: 0, lose: 0.004, bounce: 0.05,
    conduct: 0.3, hum: { slow: 0.1, muffle: 0.02 },
  }),
  suncloth: m({
    label: 'Suncloth', hint: 'Pours out current while light falls on it.',
    colour: [0.2, 0.22, 0.44], after: [0.42, 0.5, 0.94], density: 0.8, stiffness: 0.3, hardening: 2, push: 0.15, energy: 0,
    make: 0, lose: 0.003, bounce: 0.03,
    conduct: 0.05, hum: { slow: 0.05, muffle: 0.1 },
  }),
  witness: m({
    label: 'Witness', hint: 'Changes for good when enough chain particles cross it, and carries current from then on.',
    colour: [0.62, 0.56, 0.72], after: [0.94, 0.54, 0.86], density: 1.6, stiffness: 0.7, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.003, bounce: 0.04,
    conduct: 0.05, hum: { slow: 0.2, muffle: 0.02 },
  }),
};

export const MATERIAL_NAMES = Object.keys(MATERIALS) as MaterialName[];

/** How the toolbox sorts them. */
export const GROUPS: { title: string; names: MaterialName[] }[] = [
  { title: 'Basic', names: ['core', 'shell', 'mirror', 'charge', 'fuel', 'sponge', 'foam'] },
  { title: 'Hum', names: ['wax', 'clay', 'bell', 'echo', 'lens', 'hush', 'lantern', 'lode'] },
  { title: 'Solid', names: ['glass', 'iron', 'rubber', 'brick'] },
  { title: 'Wet', names: ['ice', 'water', 'salt', 'moss', 'puffball', 'yeast'] },
  { title: 'Fire', names: ['coal', 'tar', 'tinder', 'vinegar', 'chalk'] },
  { title: 'Current', names: ['copper', 'jar', 'filament', 'stake', 'coil', 'magnet', 'fuse', 'suncloth', 'witness'] },
];

/** The materials that hum or change state. A design without any of them runs exactly as it did before they existed. */
export const HUM_SET: MaterialName[] = ['wax', 'clay', 'bell', 'echo', 'lens', 'hush', 'lantern', 'lode'];
export const usesHum = (cells: Uint8Array): boolean => cells.some((id) => id >= MAT.wax);

export const MAT_SLOTS = 40;
export const MAT_FLOATS = 28;
const HOW = { back: 1, once: 2, struck: 3, fills: 4 };

/** Packed as seven vec4f per material id, matching `Mat` in the shader. */
export function packMaterials(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(MAT_SLOTS * MAT_FLOATS);
  for (const name of MATERIAL_NAMES) {
    const x = MATERIALS[name];
    const t = x.turns;
    out.set([
      x.density, x.stiffness, x.hardening, x.push,
      x.energy, x.make, x.lose, x.bounce,
      ...x.colour, t ? HOW[t.how] : 0,
      t?.at ?? 0, t?.blur ?? 1, t?.rate ?? 0, t?.loseAfter ?? 1,
      t?.heat ?? 0, t?.loud ?? 0, ...(t?.thick ?? [0, 0]),
      x.hum?.slow ?? 0, x.hum?.muffle ?? 0, x.hum?.sing ?? 0, t?.slowAfter ?? x.hum?.slow ?? 0,
      ...(t?.colour ?? x.after ?? x.colour), x.conduct,
    ], MAT[name] * MAT_FLOATS);
  }
  return out;
}
