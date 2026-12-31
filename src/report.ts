import { BOARD, type Board, type Design } from './sim/board';
import { MAT } from './sim/materials';
import type { ShotResult } from './sim/sim';

export interface Report { verdict: string; why: string; tip: string }

/** Gap between the first and last arrival of the burn at the inside of the charge. */
export function arrivalGap(board: Board): number {
  const c = BOARD / 2;
  let first = Infinity;
  let last = 0;
  for (let a = 0; a < 180; a++) {
    const dx = Math.cos((a / 90) * Math.PI);
    const dy = Math.sin((a / 90) * Math.PI);
    for (let r = 0; r < BOARD / 2 - 1; r++) {
      const i = Math.floor(c + dy * r) * BOARD + Math.floor(c + dx * r);
      if (board.cells[i] !== MAT.charge) continue;
      first = Math.min(first, board.burnTime[i]);
      last = Math.max(last, board.burnTime[i]);
      break;
    }
  }
  return first === Infinity ? Infinity : last - first;
}

/** Says in plain words what happened and one thing to try. */
export function explain(design: Design, board: Board, rest: number, shot: ShotResult): Report {
  const has = (name: string) => design.layers.some((l) => l.material === name && l.thickness > 0);
  const chain = Math.max(0, ...shot.readings.map((r) => r.chain));
  const squeeze = Math.max(0, ...shot.readings.map((r) => r.squeeze));
  const gap = arrivalGap(board);
  const good = shot.score >= 1;

  if (!has('core')) return { verdict: 'Nothing happened', why: 'This design has no core, so there is nothing to react.', tip: 'Add a core ring near the centre.' };
  if (!has('charge')) return { verdict: 'Nothing happened', why: 'Without any charge, nothing squeezes the core.', tip: 'Add a charge ring on the outside.' };
  if (rest >= 1 && squeeze < 1.3) {
    return {
      verdict: good ? 'It went early' : 'It fizzled early',
      why: `The chain was already growing at rest (${rest.toFixed(2)}), so the core blew itself apart before the squeeze arrived.`,
      tip: 'Make the core thinner until the resting chain drops below 1.',
    };
  }
  if (good) {
    if (has('fuel') && shot.fuelShare < 0.05) {
      return { verdict: 'The core worked, the fuel did not', why: 'The fuel never got hot and squeezed enough to light.', tip: 'Move the fuel inside the core, or give the core a harder squeeze.' };
    }
    const fuel = shot.fuelShare >= 0.05 ? ` The fuel lit too, and ${percent(shot.fuelShare)} of it burned.` : '';
    return {
      verdict: shot.score >= 60 ? 'A strong burst' : 'It worked',
      why: `The core was squeezed to ${squeeze.toFixed(1)} times its normal density, and ${percent(shot.coreShare)} of it reacted.${fuel}`,
      tip: rest >= 1
        ? 'It started a little early. A thinner core would hold together for longer.'
        : has('mirror') ? 'Use a heavier shell to hold the core together for longer.' : 'Add a mirror ring next to the core.',
    };
  }
  if (gap > 6) {
    return { verdict: 'The push was uneven', why: 'The burn reached one side of the shell well before the other, so the core was shoved about and not squeezed.', tip: 'Use more sparks, so the burn arrives from every side together.' };
  }
  if (chain < 1) {
    return {
      verdict: 'The chain never caught',
      why: `Its best chain reading was ${chain.toFixed(2)}, and it only grows above 1.`,
      tip: has('sponge') ? 'Take the sponge away from the core.' : squeeze < 1.5 ? 'Use more charge to squeeze the core harder.' : 'Use a thicker core, or add a mirror ring.',
    };
  }
  return {
    verdict: 'So close',
    why: `The chain did grow, up to ${chain.toFixed(2)}, but the core sprang back before the reaction got strong.`,
    tip: has('sponge') ? 'Take the sponge away from the core.' : 'A slightly thicker core or a heavier shell buys more time.',
  };
}

export const percent = (x: number) => `${x < 0.1 ? (x * 100).toFixed(1) : Math.round(x * 100)}%`;
