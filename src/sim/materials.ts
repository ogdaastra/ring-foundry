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
  ember: 40, frost: 41, dawn: 42, storm: 43, choir: 44, crystal: 45, bloom: 46,
  fog: 47, gleam: 48, thunder: 49, hymn: 50, smoulder: 51,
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
  /** Which of the two jobs that let energy go it does. Core and fuel themselves have theirs written into the shaders. */
  role?: Role;
}

/** Each of the newer cores and fuels is awake or asleep, and something different wakes each one. What does is in deep.ts, or in `turns` for the hum. */
export type Role =
  /** `asleep` is the share of `make` that is left while it sleeps. */
  | { as: 'core'; asleep: number }
  /** How much heat it needs to light, asleep and awake, compared with fuel. `speed` is how fast it burns, and `grip` how much a squeeze speeds it up. */
  | { as: 'fuel'; needs: [asleep: number, awake: number]; speed: number; grip: number };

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
  /** back: returns when it settles. once: never returns. struck: a bell. fills: a lantern. wakes: a core or fuel that loudness wakes. */
  how: 'back' | 'once' | 'struck' | 'fills' | 'wakes';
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
  ember: m({
    label: 'Ember core', hint: 'A core that sleeps while it is cold. Warm it, and its chain wakes. Coal, tar or a hot filament will do.',
    colour: [0.5, 0.24, 0.3], after: [1, 0.46, 0.3], density: 3.2, stiffness: 0.6, hardening: 2.2, push: 0.6, energy: 400,
    make: 0.052, lose: 0.0172, bounce: 0.055,
    conduct: 1.2, hum: { slow: 0.15, muffle: 0.1 }, role: { as: 'core', asleep: 0.45 },
  }),
  frost: m({
    label: 'Frost core', hint: 'The liveliest core there is while it stays cold. Heat puts it to sleep, even its own, so squeeze it gently.',
    colour: [0.42, 0.44, 0.62], after: [0.62, 0.72, 1], density: 4, stiffness: 0.6, hardening: 2.2, push: 0.4, energy: 560,
    make: 0.04, lose: 0.0172, bounce: 0.055,
    conduct: 0.1, hum: { slow: 0.15, muffle: 0.1 }, role: { as: 'core', asleep: 0.5 },
  }),
  dawn: m({
    label: 'Dawn core', hint: 'A core that sleeps in the dark. Light wakes it, so shine a filament on it. It needs no squeeze if there is enough of it.',
    colour: [0.48, 0.34, 0.5], after: [1, 0.72, 0.62], density: 3.4, stiffness: 0.6, hardening: 2.2, push: 0.6, energy: 420,
    make: 0.041, lose: 0.0172, bounce: 0.055,
    conduct: 0.01, hum: { slow: 0.15, muffle: 0.1 }, role: { as: 'core', asleep: 0.4 },
  }),
  storm: m({
    label: 'Storm core', hint: 'A core that wakes only while current runs through it. Put it in a circuit. When the circuit breaks, it drops off again.',
    colour: [0.34, 0.32, 0.58], after: [0.66, 0.6, 1], density: 4, stiffness: 0.6, hardening: 2.2, push: 0.6, energy: 240,
    make: 0.038, lose: 0.0172, bounce: 0.055,
    conduct: 0.01, hum: { slow: 0.15, muffle: 0.1 }, role: { as: 'core', asleep: 0.4 },
  }),
  choir: m({
    label: 'Choir core', hint: 'A core that sleeps in silence. A loud hum wakes it, so ring some bells near it.',
    colour: [0.52, 0.32, 0.52], after: [0.98, 0.62, 0.94], density: 4, stiffness: 0.6, hardening: 2.2, push: 0.6, energy: 260,
    make: 0.038, lose: 0.0172, bounce: 0.055,
    conduct: 0.01, hum: { slow: 0.1, muffle: 0.02 }, role: { as: 'core', asleep: 0.4 },
    turns: { how: 'wakes', at: 0.15, blur: 0.1, rate: 0.6, heat: 0, loud: 1, thick: [0, 0], colour: [0.98, 0.62, 0.94] },
  }),
  crystal: m({
    label: 'Crystal core', hint: 'Holds twice the energy of core, but only while it is whole. Every crack puts part of it to sleep for good, so press it evenly.',
    colour: [0.46, 0.4, 0.5], after: [0.84, 0.66, 0.96], density: 4, stiffness: 0.6, hardening: 2.2, push: 0.6, energy: 840,
    make: 0.033, lose: 0.0172, bounce: 0.055,
    conduct: 0.01, hum: { slow: 0.3, muffle: 0.02 }, role: { as: 'core', asleep: 0.1 },
  }),
  bloom: m({
    label: 'Bloom core', hint: 'A light core that wakes in spores. Burst a puffball beside it, or grow moss, and give it time.',
    colour: [0.4, 0.42, 0.34], after: [0.8, 0.94, 0.5], density: 2.8, stiffness: 0.5, hardening: 2.2, push: 0.6, energy: 280,
    make: 0.055, lose: 0.0172, bounce: 0.06,
    conduct: 0.01, hum: { slow: 0.1, muffle: 0.1 }, role: { as: 'core', asleep: 0.35 },
  }),
  fog: m({
    label: 'Fog fuel', hint: 'Lights from an ordinary fire, but only in damp air. Put steam or melting ice on one side and something burning on the other.',
    colour: [0.36, 0.5, 0.56], after: [0.66, 0.9, 0.94], density: 0.6, stiffness: 0.06, hardening: 1.5, push: 0.6, energy: 600,
    make: 0, lose: 0.002, bounce: 0.05,
    conduct: 1, hum: { slow: 0, muffle: 0.05 }, role: { as: 'fuel', needs: [3, 0.04], speed: 2.5, grip: 0.8 },
  }),
  gleam: m({
    label: 'Gleam fuel', hint: 'Bright light does half the work of lighting it. A little warmth does the rest. In the dark it is harder to light than fuel.',
    colour: [0.52, 0.5, 0.3], after: [1, 0.94, 0.56], density: 0.5, stiffness: 0.04, hardening: 1.4, push: 0.6, energy: 700,
    make: 0, lose: 0.002, bounce: 0.05,
    conduct: 0.25, hum: { slow: 0, muffle: 0.03 }, role: { as: 'fuel', needs: [2, 0.08], speed: 2.5, grip: 0.8 },
  }),
  thunder: m({
    label: 'Thunder fuel', hint: 'Carries current, and the first rush of it is enough to light it. A jar and some copper will do, with no charge and no squeeze.',
    colour: [0.26, 0.44, 0.6], after: [0.5, 0.86, 1], density: 0.8, stiffness: 0.1, hardening: 1.6, push: 0.6, energy: 500,
    make: 0, lose: 0.002, bounce: 0.05,
    conduct: 0.05, hum: { slow: 0, muffle: 0.03 }, role: { as: 'fuel', needs: [2, 0.015], speed: 2.5, grip: 0.8 },
  }),
  hymn: m({
    label: 'Hymn fuel', hint: 'Drinks the hum and warms as it does. Keep the hum loud for long enough and it lights by itself, with no squeeze.',
    colour: [0.46, 0.36, 0.6], after: [0.8, 0.68, 1], density: 0.6, stiffness: 0.06, hardening: 1.5, push: 0.6, energy: 700,
    make: 0, lose: 0.002, bounce: 0.05,
    conduct: 0.02, hum: { slow: 0.1, muffle: 0.8 }, role: { as: 'fuel', needs: [2, 0.08], speed: 2.5, grip: 0.8 },
    turns: { how: 'wakes', at: 0.15, blur: 0.1, rate: 0.6, heat: 0, loud: 1, thick: [0, 0], colour: [0.8, 0.68, 1] },
  }),
  smoulder: m({
    label: 'Smoulder fuel', hint: 'Lights from any flame and burns slowly for a long time, squeezed or not. Weak, but a steady source of heat.',
    colour: [0.6, 0.4, 0.28], density: 0.9, stiffness: 0.3, hardening: 2, push: 0.12, energy: 24,
    make: 0, lose: 0.002, bounce: 0.05,
    conduct: 0.3, hum: { slow: 0.05, muffle: 0.1 }, role: { as: 'fuel', needs: [0.05, 0.05], speed: 0.06, grip: 0 },
  }),
};

export const MATERIAL_NAMES = Object.keys(MATERIALS) as MaterialName[];

/** The materials that run a chain, and the ones that burn. */
export const CORES = MATERIAL_NAMES.filter((n) => n === 'core' || MATERIALS[n].role?.as === 'core');
export const FUELS = MATERIAL_NAMES.filter((n) => n === 'fuel' || MATERIALS[n].role?.as === 'fuel');
const CORE_IDS = new Set<number>(CORES.map((n) => MAT[n]));
export const isCore = (id: number): boolean => CORE_IDS.has(id);
export const hasCore = (cells: Uint8Array): boolean => cells.some(isCore);

/** Energy in one cell, compared with a cell of plain core or fuel. Readings of what has reacted count every kind in those. */
export function worth(name: MaterialName): number {
  const x = MATERIALS[name];
  const plain = MATERIALS[CORES.includes(name) ? 'core' : 'fuel'];
  return (x.density * x.energy) / (plain.density * plain.energy);
}
/** How much core, or fuel, a design holds, counted in cells of the plain kind. */
export function amountOf(kinds: MaterialName[], cells: Uint8Array): number {
  const each = new Map<number, number>(kinds.map((n) => [MAT[n], worth(n)]));
  return cells.reduce((sum, id) => sum + (each.get(id) ?? 0), 0);
}

/** How the toolbox sorts them. */
export const GROUPS: { title: string; names: MaterialName[] }[] = [
  { title: 'Basic', names: ['core', 'shell', 'mirror', 'charge', 'fuel', 'sponge', 'foam'] },
  { title: 'Hum', names: ['wax', 'clay', 'bell', 'echo', 'lens', 'hush', 'lantern', 'lode'] },
  { title: 'Solid', names: ['glass', 'iron', 'rubber', 'brick'] },
  { title: 'Wet', names: ['ice', 'water', 'salt', 'moss', 'puffball', 'yeast'] },
  { title: 'Fire', names: ['coal', 'tar', 'tinder', 'vinegar', 'chalk'] },
  { title: 'Current', names: ['copper', 'jar', 'filament', 'stake', 'coil', 'magnet', 'fuse', 'suncloth', 'witness'] },
  { title: 'Cores', names: CORES.filter((n) => n !== 'core') },
  { title: 'Fuels', names: FUELS.filter((n) => n !== 'fuel') },
];

/** The materials that hum or change state. A design without any of them runs exactly as it did before they existed. */
export const HUM_SET: MaterialName[] = ['wax', 'clay', 'bell', 'echo', 'lens', 'hush', 'lantern', 'lode'];
export const usesHum = (cells: Uint8Array): boolean => cells.some((id) => id >= MAT.wax);

export const MAT_SLOTS = 52;
export const MAT_FLOATS = 36;
const HOW = { back: 1, once: 2, struck: 3, fills: 4, wakes: 5 };

/** Packed as nine vec4f per material id, matching `Mat` in the shader. */
export function packMaterials(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(MAT_SLOTS * MAT_FLOATS);
  for (const name of MATERIAL_NAMES) {
    const x = MATERIALS[name];
    const t = x.turns;
    const r = x.role;
    out.set([
      x.density, x.stiffness, x.hardening, x.push,
      x.energy, x.make, x.lose, x.bounce,
      ...x.colour, t ? HOW[t.how] : 0,
      t?.at ?? 0, t?.blur ?? 1, t?.rate ?? 0, t?.loseAfter ?? 1,
      t?.heat ?? 0, t?.loud ?? 0, ...(t?.thick ?? [0, 0]),
      x.hum?.slow ?? 0, x.hum?.muffle ?? 0, x.hum?.sing ?? 0, t?.slowAfter ?? x.hum?.slow ?? 0,
      ...(t?.colour ?? x.after ?? x.colour), x.conduct,
      ...(r?.as === 'core' ? [1, r.asleep, 1] : r?.as === 'fuel' ? [2, ...r.needs] : [0, 1, 1]), CORES.includes(name) || FUELS.includes(name) ? worth(name) : 0,
      ...(r?.as === 'fuel' ? [r.speed, r.grip] : [0, 0]), 0, 0,
    ], MAT[name] * MAT_FLOATS);
  }
  return out;
}
