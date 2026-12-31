import { BOARD, litBy, type Board } from './sim/board';
import { MAT, usesHum, type MaterialName } from './sim/materials';
import type { ShotResult } from './sim/sim';

export interface Report { verdict: string; why: string; tip: string }

/** Whether advice keeps clear of these words. Missions ban what their goals rule out and what has not been issued yet. */
export const suits = (advice: string, avoid: readonly string[]) => !avoid.some((word) => new RegExp(`\\b${word}s?\\b`, 'i').test(advice));

export interface Arrival {
  /** Time between the first and last arrival of the burn at the inside of the charge. */
  gap: number;
  /** Share of directions around the core that have charge in them. */
  cover: number;
  /** When the burn first and last arrives. Both are Infinity if it never does. */
  first: number;
  last: number;
  /** Arrival time by direction, clockwise from the right. Infinity where there is no charge, or it never burns. */
  times: number[];
}

/** Looks outward from the middle of the core, or of the board if there is none. */
export function arrival({ cells, burnTime }: Board): Arrival {
  let n = 0;
  let cx = 0;
  let cy = 0;
  cells.forEach((id, i) => {
    if (id !== MAT.core) return;
    n++;
    cx += (i % BOARD) + 0.5;
    cy += Math.floor(i / BOARD) + 0.5;
  });
  cx = n ? cx / n : BOARD / 2;
  cy = n ? cy / n : BOARD / 2;
  let first = Infinity;
  let last = 0;
  let hits = 0;
  const times: number[] = new Array(180).fill(Infinity);
  for (let a = 0; a < 180; a++) {
    const dx = Math.cos((a / 90) * Math.PI);
    const dy = Math.sin((a / 90) * Math.PI);
    for (let r = 0; ; r++) {
      const x = Math.floor(cx + dx * r);
      const y = Math.floor(cy + dy * r);
      if (x < 0 || y < 0 || x >= BOARD || y >= BOARD) break;
      const i = y * BOARD + x;
      if (cells[i] !== MAT.charge) continue;
      hits++;
      times[a] = burnTime[i];
      first = Math.min(first, burnTime[i]);
      last = Math.max(last, burnTime[i]);
      break;
    }
  }
  if (first === Infinity) last = Infinity;
  return { gap: first === Infinity ? Infinity : last - first, cover: hits / 180, first, last, times };
}

/** What became of the lanterns, bells and other pieces from the hum set. */
function explainHum({ cells }: Board, { readings, bestGlow, glow }: ShotResult): Report {
  const has = (name: MaterialName) => cells.includes(MAT[name]);
  const most = (read: (r: ShotResult['readings'][number]) => number) => readings.reduce((n, r) => Math.max(n, read(r)), 0);
  const rang = most((r) => r.ringing);
  const lantern = has('lantern');
  if (!has('bell')) {
    if (lantern) return { verdict: 'The lantern stayed dark', why: 'Lanterns drink the hum, and only bells give it off.', tip: 'Add a bell with some charge beside it.' };
    if (has('lode')) return { verdict: 'The stones settled', why: 'Every piece of lodestone fell toward the balance point of them all.', tip: 'Put a bell where they meet, and they will ring it.' };
    return { verdict: 'All quiet', why: 'Nothing here gives off a hum or reacts.', tip: 'Add a bell with some charge beside it, or some core.' };
  }
  if (rang < 0.1) return { verdict: 'The bells never rang', why: 'A bell only rings when something squeezes it suddenly.', tip: 'Set off some charge right beside the bell, or let lodestone fall onto it.' };
  if (!lantern) return { verdict: 'The bells rang', why: `They reached ${percent(rang)} of full voice, but there was no lantern to light.`, tip: 'Watch the Hum view to see where the ripples add up, and put a lantern there.' };
  const loudest = most((r) => r.heard);
  if (bestGlow >= 0.9) {
    return glow < 0.5
      ? { verdict: 'Lit, then blown out', why: 'The lanterns filled with light, and then heat put them out.', tip: 'Keep the lanterns away from anything hot.' }
      : { verdict: 'The lanterns lit', why: `The hum reached them at a loudness of ${loudest.toFixed(1)} and filled them with light.`, tip: 'Try it with less bell, or from farther away. Echo and lens carry the hum a long way.' };
  }
  if (bestGlow >= 0.1) return { verdict: 'The lanterns glimmered', why: `They filled to ${percent(bestGlow)} before the hum faded.`, tip: 'Make the hum louder there, or make it last. Smaller lanterns fill more evenly.' };
  const blocked = has('wax') || most((r) => r.set) > 0.3;
  return {
    verdict: 'The lanterns stayed dark',
    why: `The hum was only ${loudest.toFixed(2)} loud where they stand, and they need about 0.3.`,
    tip: blocked ? 'Cold wax and set clay turn the hum back. Melt the wax sooner, or leave a way round the clay.'
      : has('hush') ? 'Move the hush out of the way of the hum.'
      : 'Use an echo wall behind the lantern, or a round lens in front of it, to gather the hum.',
  };
}

/** Says in plain words what happened and one thing to try. */
export function explain(board: Board, rest: number, shot: ShotResult): Report {
  const has = (name: MaterialName) => board.cells.includes(MAT[name]);
  if (usesHum(board.cells)) {
    if (!has('core')) return explainHum(board, shot);
    // The core tells the main story, and the lanterns get a line of their own.
    if (has('lantern')) {
      const report = explainCore(board, rest, shot);
      const lit = shot.bestGlow >= 0.9 ? ' The lanterns lit and let the chain through.'
        : ` The lanterns only filled to ${percent(shot.bestGlow)}, and dark lantern soaks up the chain.`;
      return { ...report, why: report.why + lit, tip: shot.score < 1 && shot.bestGlow < 0.5 ? explainHum(board, shot).tip : report.tip };
    }
  }
  return explainCore(board, rest, shot);
}

function explainCore(board: Board, rest: number, shot: ShotResult): Report {
  const has = (name: MaterialName) => board.cells.includes(MAT[name]);
  const chain = Math.max(0, ...shot.readings.map((r) => r.chain));
  const squeeze = Math.max(0, ...shot.readings.map((r) => r.squeeze));
  const { gap, cover } = arrival(board);
  const good = shot.score >= 1;

  if (!has('core')) return { verdict: 'Nothing happened', why: 'This design has no core, so there is nothing to react.', tip: 'Draw some core near the centre.' };
  const pulled = !has('charge') && has('lode');
  if (pulled && !good) return { verdict: 'The stones were not enough', why: `Lodestone squeezed the core to ${squeeze.toFixed(1)} times its normal density, and the chain only got to ${chain.toFixed(2)}.`, tip: 'Use a thicker ring of lodestone, or add some charge.' };
  if (!pulled && !has('charge')) return { verdict: 'Nothing happened', why: 'Without any charge, nothing squeezes the core.', tip: 'Draw a ring of charge on the outside.' };
  if (!pulled && !board.sparks.some((s) => litBy(s, board.cells).length)) return { verdict: 'Nothing happened', why: 'No spark was touching the charge, so it never burned.', tip: 'Pick the Spark tool and put some on the outer edge of the charge.' };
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
        : gap > 6 && !pulled ? 'Use more sparks, so the burn arrives from every side together.'
        : has('mirror') ? 'Use a heavier shell to hold the core together for longer.' : 'Add a mirror ring next to the core.',
    };
  }
  if (cover < 0.9) {
    return { verdict: 'The push was lopsided', why: `Only ${percent(cover)} of the way round the core has charge, so the core could slip out through the gaps.`, tip: 'Close the ring of charge around the core.' };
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
