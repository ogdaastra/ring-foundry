/** How shots look and sound. Other scenes should read these too, so one switch covers the whole page. */
export interface Effects {
  /** 0 to 1. */
  volume: number;
  muted: boolean;
  /** Holds back bright, sudden changes. */
  calmLight: boolean;
  /** No camera shake, no replays that start by themselves. */
  calmMotion: boolean;
  /** `auto` lowers the picture detail when frames come too slowly. `off` draws the bare simulation. */
  detail: 'auto' | 'full' | 'light' | 'off';
  /** Clicks that follow the chain reading while drawing. */
  ticks: boolean;
  /** Plays the best moment again when a shot ends. */
  autoReplay: boolean;
}

const KEY = 'ring-foundry-effects';
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const DEFAULTS: Readonly<Effects> = {
  volume: 0.7, muted: false, calmLight: calm, calmMotion: calm, detail: 'auto', ticks: true, autoReplay: true,
};

/** Keeps only values this version understands, so an old or damaged save cannot break the page. */
export function readEffects(text: string | null): Effects {
  const out: Effects = { ...DEFAULTS };
  let saved: Record<string, unknown>;
  try { saved = JSON.parse(text ?? '{}') ?? {}; } catch { return out; }
  if (typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1) out.volume = saved.volume;
  for (const key of ['muted', 'calmLight', 'calmMotion', 'ticks', 'autoReplay'] as const) {
    if (typeof saved[key] === 'boolean') out[key] = saved[key];
  }
  if (['auto', 'full', 'light', 'off'].includes(saved.detail as string)) out.detail = saved.detail as Effects['detail'];
  return out;
}

const load = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let now = readEffects(load());
const listeners = new Set<(effects: Readonly<Effects>) => void>();

export const effects = (): Readonly<Effects> => now;
/** The loudness to use, with mute counted in. */
export const loudness = () => (now.muted ? 0 : now.volume);

export function changeEffects(change: Partial<Effects>) {
  now = { ...now, ...change };
  try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* The choice then lasts until the page closes. */ }
  for (const listener of listeners) listener(now);
}

/** Returns a function that stops listening. */
export function onEffects(listener: (effects: Readonly<Effects>) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
