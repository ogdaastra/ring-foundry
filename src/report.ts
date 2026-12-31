import { BOARD, litBy, type Board } from './sim/board';
import { DEEP_FROM, WAKE_FROM, awakeAtRest, type DeepName } from './sim/deep';
import { FUELS, MAT, MATERIALS, MATERIAL_NAMES, hasCore, isCore, usesHum, type MaterialName } from './sim/materials';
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
    if (!isCore(id)) return;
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

type Shown = 'flow' | 'light' | 'cracked' | 'damp' | 'sour' | 'spore' | 'ringing' | 'glow' | 'ice' | 'water' | 'salt' | 'iron' | 'moss' | 'puffball' | 'yeast' | 'coal' | 'tar' | 'tinder' | 'chalk' | 'copper' | 'jar' | 'filament' | 'fuse' | 'suncloth' | 'witness' | 'magnet';

/** What each deep material did, best story first. `if` names the material it takes, and `past` how far it must have turned. */
const DEEDS: { of: Shown; if: MaterialName; past: number; verdict: string; says: (share: string) => string }[] = [
  { of: 'witness', if: 'witness', past: 0.3, verdict: 'The witness saw it', says: () => 'Enough chain crossed the witness to change it, so it carries current now.' },
  { of: 'glow', if: 'lantern', past: 0.3, verdict: 'The lanterns lit', says: (x) => `The lanterns filled to ${x}.` },
  { of: 'yeast', if: 'yeast', past: 0.2, verdict: 'It rose', says: (x) => `${x} of the yeast swelled up.` },
  { of: 'moss', if: 'moss', past: 0.2, verdict: 'It grew', says: (x) => `${x} of the moss found the damp and light it needs.` },
  { of: 'tar', if: 'tar', past: 0.2, verdict: 'The tar caught fire', says: (x) => `${x} of the tar burned.` },
  { of: 'coal', if: 'coal', past: 0.2, verdict: 'The coal caught', says: (x) => `${x} of the coal burned.` },
  { of: 'water', if: 'water', past: 0.1, verdict: 'It boiled', says: (x) => `${x} of the water turned to steam.` },
  { of: 'ice', if: 'ice', past: 0.2, verdict: 'The ice melted', says: (x) => `${x} of the ice melted.` },
  { of: 'suncloth', if: 'suncloth', past: 0.2, verdict: 'Light made current', says: (x) => `Light woke ${x} of the suncloth, which then poured out current.` },
  { of: 'fuse', if: 'fuse', past: 0.3, verdict: 'The fuse went', says: (x) => `${x} of the fuse burned out and cut the current off.` },
  { of: 'filament', if: 'filament', past: 0.3, verdict: 'The light came on', says: (x) => `The filament glowed at ${x} of its best.` },
  { of: 'iron', if: 'iron', past: 0.15, verdict: 'The iron rusted', says: (x) => `${x} of the iron rusted away.` },
  { of: 'chalk', if: 'chalk', past: 0.15, verdict: 'The chalk fizzed', says: (x) => `${x} of the chalk fizzed away in the sour air.` },
  { of: 'ringing', if: 'bell', past: 0.1, verdict: 'The bells rang', says: (x) => `The bells reached ${x} of full voice.` },
  { of: 'puffball', if: 'puffball', past: 0.2, verdict: 'The puffballs burst', says: (x) => `${x} of the puffballs burst and let their spores out.` },
  { of: 'tinder', if: 'tinder', past: 0.2, verdict: 'The tinder flared', says: (x) => `${x} of the tinder burned.` },
  { of: 'salt', if: 'salt', past: 0.2, verdict: 'The salt got wet', says: (x) => `${x} of the salt drank enough damp to carry current.` },
];

/** What to try when something on the board did nothing. */
const WANTS: { of: Shown; if: MaterialName; under: number; tip: string }[] = [
  { of: 'witness', if: 'witness', under: 0.3, tip: 'Witness needs a growing chain. Put it closer to the core, or make the core work harder.' },
  { of: 'filament', if: 'filament', under: 0.3, tip: 'The filament needs more current. Make one unbroken path from jar to filament to stake, as short and thick as you can.' },
  { of: 'coal', if: 'coal', under: 0.05, tip: 'Coal is slow to catch. Pack tinder or tar against it, and keep it dry.' },
  { of: 'tar', if: 'tar', under: 0.05, tip: 'Tar needs a flame. Put tinder against it.' },
  { of: 'tinder', if: 'tinder', under: 0.2, tip: 'Tinder catches from current, bright light or heat. Put it in a circuit, or beside a filament.' },
  { of: 'moss', if: 'moss', under: 0.2, tip: 'Moss wants damp and light together. Put water on one side of it and a glowing filament on the other.' },
  { of: 'yeast', if: 'yeast', under: 0.2, tip: 'Yeast wants spores, damp or gentle warmth. A burst puffball close by does it best.' },
  { of: 'suncloth', if: 'suncloth', under: 0.2, tip: 'Suncloth needs a light close by, such as a filament.' },
  { of: 'ice', if: 'ice', under: 0.2, tip: 'Ice needs something warm against it to melt.' },
  { of: 'water', if: 'water', under: 0.1, tip: 'To make steam, put burning coal or tar right against the water.' },
  { of: 'iron', if: 'iron', under: 0.15, tip: 'Magnets and coils pull iron, and vinegar rusts it. Bring one of them closer.' },
  { of: 'chalk', if: 'chalk', under: 0.15, tip: 'Chalk needs vinegar near it.' },
  { of: 'puffball', if: 'puffball', under: 0.2, tip: 'Set off a little charge beside the puffball to burst it.' },
];

/** The story of a design without core: what turned, what broke, and what never got going. */
function explainDeep({ cells }: Board, { readings }: ShotResult): Report {
  const has = (name: MaterialName) => cells.includes(MAT[name]);
  const most = (key: Shown) => readings.reduce((n, r) => Math.max(n, r[key] ?? 0), 0);
  const done = DEEDS.filter((d) => has(d.if) && most(d.of) >= d.past);
  const cracked = most('cracked');
  const says = done.slice(0, 3).map((d) => d.says(percent(most(d.of))));
  if (cracked >= 0.15 && says.length < 3) says.push(`The breakable pieces ended up ${percent(cracked)} cracked.`);
  const want = WANTS.find((w) => has(w.if) && most(w.of) < w.under);
  return {
    verdict: done[0]?.verdict ?? (cracked >= 0.15 ? 'Something broke' : 'Not much happened'),
    why: says.join(' ') || (most('flow') > 0.1 ? 'Current ran, but nothing on the board used it.' : 'Nothing on the board was hot, live, sour or shaken enough to change.'),
    tip: want?.tip ?? 'Try the Fumes, Current, Light and Pull views to see what is spreading, and put something in its way.',
  };
}

/** What wakes each core and fuel that starts out asleep. */
const WAKERS: Partial<Record<MaterialName, string>> = {
  ember: 'It wakes when it is warm. Light some tar or coal against it.',
  dawn: 'It wakes in the light. Put a glowing filament close to it, with nothing solid between.',
  storm: 'It wakes while current runs through it. Make it part of an unbroken path from a jar to a stake.',
  choir: 'It wakes in a loud hum. Ring some bells near it.',
  bloom: 'It wakes in spores. Burst a puffball right beside it, and give it time.',
  fog: 'It needs damp air as well as fire. Put water or ice against it, and something hot behind that.',
  gleam: 'It needs bright light as well as a little warmth. A glowing filament right against it gives both.',
  thunder: 'It needs a rush of current. Join it to a jar with copper, with no gaps.',
  hymn: 'It needs a loud hum that lasts. Ring more bells near it, and keep echo behind it.',
};

/** The story of the cores and fuels that sleep and wake, unless an ordinary squeeze tells it better. */
function explainWoken(board: Board, rest: number, shot: ShotResult): Report | null {
  const has = (name: MaterialName) => board.cells.includes(MAT[name]);
  const names = MATERIAL_NAMES.filter((n) => MAT[n] >= WAKE_FROM && has(n));
  const most = (name: DeepName | 'cracked' | MaterialName) => shot.readings.reduce((n, r) => Math.max(n, r[name as DeepName | 'cracked'] ?? 0), 0);
  const label = (name: MaterialName) => MATERIALS[name].label.toLowerCase();
  const core = hasCore(board.cells);
  const slept = names.find((n) => !awakeAtRest(MAT[n]) && most(n) < 0.5);
  const lit = shot.fuelShare >= 0.05;
  const good = shot.score >= 1;
  if (slept && !(core && good)) {
    const far = most(slept);
    return { verdict: far < 0.05 ? 'It slept through it' : 'It only half woke', why: `${far < 0.05 ? 'None' : `Only ${percent(far)}`} of the ${label(slept)} woke.`, tip: WAKERS[slept]! };
  }
  if (!core) {
    if (!lit) return { verdict: 'The fuel never lit', why: `The ${label(names[0])} was ready, but it never got warm enough to burn.`, tip: 'Bring something hot right up against it. Tar burns hottest.' };
    return { verdict: 'The fuel lit', why: `${percent(shot.fuelShare)} of the fuel burned, with no core at all.`, tip: shot.fuelShare < 0.6 ? 'Wrap it in shell or brick, so it stays together while it burns.' : 'Try to light a second fuel from the first.' };
  }
  // With charge on the board, the squeeze is still the main story.
  if (has('charge')) {
    const dozed = has('frost') && !good && shot.readings.some((r) => (r.frost ?? 1) < 0.5);
    if (dozed) return { verdict: 'It dozed off', why: 'The squeeze warmed the frost core, and warm frost core falls asleep.', tip: 'Press it more gently, with less charge or with foam in between.' };
    if (has('crystal') && !good && most('cracked') > 0.2) return { verdict: 'The crystal cracked', why: 'Cracked crystal core sleeps for good, and too much of it broke before the chain got going.', tip: 'Press it from every side at once. More sparks and a heavier shell help.' };
    return null;
  }
  const chain = shot.readings.reduce((n, r) => Math.max(n, r.chain), 0);
  if (good) return { verdict: shot.score >= 60 ? 'A strong burst' : 'It woke and went', why: `Nothing squeezed the core. Waking it took the chain from ${rest.toFixed(2)} to ${chain.toFixed(2)}, and ${percent(shot.coreShare)} of it reacted.`, tip: 'Put shell round the core to hold it together for longer.' };
  return { verdict: 'Awake, but quiet', why: `The core woke, and its best chain reading was ${chain.toFixed(2)}. It only grows above 1.`, tip: 'Use a bigger piece of core, or put mirror round it.' };
}

/** Says in plain words what happened and one thing to try. */
export function explain(board: Board, rest: number, shot: ShotResult): Report {
  const has = (name: MaterialName) => board.cells.includes(MAT[name]);
  const core = hasCore(board.cells);
  const woken = board.cells.some((id) => id >= WAKE_FROM) && explainWoken(board, rest, shot);
  if (woken) return woken;
  if (!core && board.cells.some((id) => id >= DEEP_FROM)) return explainDeep(board, shot);
  if (usesHum(board.cells)) {
    if (!core) return explainHum(board, shot);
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
  const chain = shot.readings.reduce((n, r) => Math.max(n, r.chain), 0);
  const squeeze = shot.readings.reduce((n, r) => Math.max(n, r.squeeze), 0);
  const { gap, cover } = arrival(board);
  const good = shot.score >= 1;

  if (!hasCore(board.cells)) return { verdict: 'Nothing happened', why: 'This design has no core, so there is nothing to react.', tip: 'Draw some core near the centre.' };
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
    if (FUELS.some(has) && shot.fuelShare < 0.05) {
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
