import { fromFile, toFile, type DesignFile } from '../design';
import type { GameEvents } from '../game';
import { arrival } from '../report';
import { BOARD, boardOf } from '../sim/board';

/** What the simulation measured in one shot, kept small so many shots can be stored. */
export interface Outcome {
  score: number;
  coreShare: number;
  fuelShare: number;
  /** Chain reading before the shot, and its highest during it. */
  rest: number;
  chain: number;
  squeeze: number;
  /** Time between the first and last arrival of the push at the core. */
  gap: number;
  /** Share of the way round the core that has charge. */
  cover: number;
  /** How far the core was thrown sideways, in cells. */
  drift: [number, number];
}

export interface ShotRecord { fired: number; name: string; outcome: Outcome; file: DesignFile }

const KEY = 'ring-foundry-rooms';
const NEWEST = 12;
const BEST = 8;
/** A board of pure noise packs into 87,000 characters. A few of those would fill the browser's storage. */
const MAX_FILE = 40_000;

export function outcomeOf({ design, rest, result }: GameEvents['shot']): Outcome {
  const { gap, cover } = arrival(boardOf(design));
  const last = result.readings.at(-1);
  const first = result.readings[0];
  return {
    score: result.score,
    coreShare: result.coreShare,
    fuelShare: result.fuelShare,
    rest,
    chain: result.readings.reduce((n, r) => Math.max(n, r.chain), 0),
    squeeze: result.readings.reduce((n, r) => Math.max(n, r.squeeze), 0),
    gap: Number.isFinite(gap) ? gap : 99,
    cover,
    drift: last && first ? [last.x - first.x, last.y - first.y] : [0, 0],
  };
}

const NUMBERS = ['score', 'coreShare', 'fuelShare', 'rest', 'chain', 'squeeze', 'gap', 'cover'] as const;
const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Storage can hold anything, so each record is checked and bad ones are dropped. */
export function readRecords(text: string | null): ShotRecord[] {
  let data: unknown;
  try { data = JSON.parse(text ?? '[]'); } catch { return []; }
  if (!Array.isArray(data)) return [];
  return data.filter((r): r is ShotRecord => {
    try {
      const o = r.outcome;
      if (!finite(r.fired) || typeof r.name !== 'string' || !NUMBERS.every((k) => finite(o[k]))) return false;
      if (!Array.isArray(o.drift) || o.drift.length !== 2 || !o.drift.every((d: unknown) => finite(d) && Math.abs(d) <= BOARD)) return false;
      fromFile(r.file);
      return true;
    } catch { return false; }
  });
}

/** Best shot of each different drawing, best first. */
export function bestDesigns(records: readonly ShotRecord[], count: number): ShotRecord[] {
  const seen = new Set<string>();
  const drawing = (r: ShotRecord) => `${r.file.cells} ${JSON.stringify(r.file.sparks)}`;
  return [...records]
    .sort((a, b) => b.outcome.score - a.outcome.score || b.fired - a.fired)
    .filter((r) => r.outcome.score >= 0.1 && !seen.has(drawing(r)) && seen.add(drawing(r)))
    .slice(0, count);
}

/** Keeps the newest shots for the range and the best designs for the museum. Newest first. */
export function trim(records: readonly ShotRecord[]): ShotRecord[] {
  const sorted = [...records].sort((a, b) => b.fired - a.fired);
  const keep = new Set([...sorted.slice(0, NEWEST), ...bestDesigns(sorted, BEST)]);
  return sorted.filter((r) => keep.has(r));
}

/** The shots the 3D rooms know about. They stay in this browser. */
export class ShotLog {
  private kept: ShotRecord[] = [];

  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> | null) {}

  /** Read afresh, because another tab may have fired since. */
  all(): ShotRecord[] {
    try {
      const stored = readRecords(this.storage?.getItem(KEY) ?? null);
      const known = new Set(stored.map((r) => r.fired));
      this.kept = trim([...stored, ...this.kept.filter((r) => !known.has(r.fired))]);
    } catch (error) { console.warn(error); }
    return this.kept;
  }

  add(shot: GameEvents['shot'], fired = Date.now()): ShotRecord {
    const record: ShotRecord = { fired, name: shot.design.name, outcome: outcomeOf(shot), file: toFile(shot.design) };
    this.kept = trim([record, ...this.all()]);
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.kept.filter((r) => r.file.cells.length <= MAX_FILE)));
    } catch (error) { console.warn(error); }
    return record;
  }
}
