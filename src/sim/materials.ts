/**
 * Every number here is invented and unitless. They are tuned so that layered
 * designs make good puzzles. None of them describes a real material.
 */
export const MAT = { void: 0, core: 1, shell: 2, mirror: 3, charge: 4, fuel: 5, sponge: 6, foam: 7 } as const;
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
}

const m = (x: Material) => x;

export const MATERIALS: Record<MaterialName, Material> = {
  core: m({
    label: 'Core', hint: 'Feeds the chain reaction. Works better when squeezed.',
    colour: [0.72, 0.42, 0.86], density: 4, stiffness: 0.6, hardening: 2.2, push: 0.6, energy: 420,
    make: 0.033, lose: 0.0172, bounce: 0.055,
  }),
  shell: m({
    label: 'Shell', hint: 'Heavy. Carries the push inward and holds things together longer.',
    colour: [0.55, 0.5, 0.46], density: 4, stiffness: 0.8, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.006, bounce: 0.09,
  }),
  mirror: m({
    label: 'Mirror', hint: 'Bounces chain particles back into the core.',
    colour: [0.42, 0.85, 0.68], density: 1.2, stiffness: 0.6, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.001, bounce: 0.45,
  }),
  charge: m({
    label: 'Charge', hint: 'Burns from each spark and shoves its neighbours.',
    colour: [0.95, 0.49, 0.2], density: 1, stiffness: 0.25, hardening: 2, push: 1.8, energy: 0.45,
    make: 0, lose: 0.004, bounce: 0.05,
  }),
  fuel: m({
    label: 'Fuel', hint: 'Lights only when it is very hot and very squeezed.',
    colour: [0.38, 0.7, 0.95], density: 0.5, stiffness: 0.03, hardening: 1.4, push: 0.67, energy: 1500,
    make: 0, lose: 0.002, bounce: 0.05,
  }),
  sponge: m({
    label: 'Sponge', hint: 'Soaks up chain particles and calms a design.',
    colour: [0.3, 0.38, 0.56], density: 1.2, stiffness: 0.6, hardening: 2.4, push: 0.6, energy: 0,
    make: 0, lose: 0.25, bounce: 0.1,
  }),
  foam: m({
    label: 'Foam', hint: 'Light and soft. Gives the layers room to build up speed.',
    colour: [0.82, 0.82, 0.76], density: 0.12, stiffness: 0.004, hardening: 1.3, push: 0.5, energy: 0,
    make: 0, lose: 0.002, bounce: 0.02,
  }),
};

export const MATERIAL_NAMES = Object.keys(MATERIALS) as MaterialName[];

/** Packed as three vec4f per material id, matching `Mat` in the shader. */
export function packMaterials(): Float32Array<ArrayBuffer> {
  const out = new Float32Array(8 * 12);
  for (const name of MATERIAL_NAMES) {
    const x = MATERIALS[name];
    out.set(
      [x.density, x.stiffness, x.hardening, x.push, x.energy, x.make, x.lose, x.bounce, ...x.colour, 0],
      MAT[name] * 12,
    );
  }
  return out;
}
