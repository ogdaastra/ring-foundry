import type { Tool } from '../draw/strokes';
import { MATERIAL_NAMES, type MaterialName } from '../sim/materials';
import { CHAPTER1 } from './chapter1';
import { CHAPTER2 } from './chapter2';
import { CHAPTER3 } from './chapter3';
import { CHAPTER4 } from './chapter4';
import { CHAPTER5 } from './chapter5';
import { CHAPTER6 } from './chapter6';
import { passes } from './facts';
import type { Mission } from './kit';

export interface Chapter { title: string; when: string; missions: Mission[] }

export const CHAPTERS: Chapter[] = [
  { title: 'The drafting room', when: 'Winter 1958', missions: CHAPTER1 },
  { title: 'The audit', when: 'Spring 1959', missions: CHAPTER2 },
  { title: 'Merrow', when: 'Summer 1960', missions: CHAPTER3 },
  { title: 'The cold room', when: 'Autumn 1961', missions: CHAPTER4 },
  { title: 'Things that change', when: 'Winter 1962', missions: CHAPTER5 },
  { title: 'The Quiet Year', when: 'Spring 1963', missions: CHAPTER6 },
];

export const MISSIONS: Mission[] = CHAPTERS.flatMap((c) => c.missions);
export const chapterOf = (mission: Mission) => CHAPTERS.findIndex((c) => c.missions.includes(mission));
export const missionById = (id: string | null) => MISSIONS.find((m) => m.id === id);

/** Looks up the best number for a finished mission. */
export type Best = (id: string) => number | undefined;

export const finished = (missions: Mission[], best: Best) => missions.filter((m) => best(m.id) !== undefined).length;

/** Whether the best number kept for a mission also met its harder target. */
export function starred(m: Mission, best: Best): boolean {
  const value = best(m.id);
  return value !== undefined && passes({ ...m.extra, read: () => value }, { design: m.start }) === true;
}

/** Two missions may be left for later before the next chapter opens. */
export const SPARE = 2;
export function isOpen(chapter: number, best: Best): boolean {
  if (chapter === 0) return true;
  // Something finished here already counts, so an update can never lock a player out.
  if (finished(CHAPTERS[chapter].missions, best)) return true;
  const { missions } = CHAPTERS[chapter - 1];
  return finished(missions, best) >= missions.length - SPARE;
}

/** The mission to offer next: the first unfinished one that is open, from `after` onwards if there is one. */
export function nextMission(best: Best, open: (chapter: number) => boolean, after?: Mission): Mission | undefined {
  const free = (m: Mission) => best(m.id) === undefined && open(chapterOf(m));
  const from = after ? MISSIONS.indexOf(after) + 1 : 0;
  return MISSIONS.slice(from).find(free) ?? MISSIONS.find(free);
}

export interface Kit { materials: MaterialName[]; tools: Tool[] }

/** What the stores hand out for a mission: everything issued up to it, and with any finished mission. */
export function kitFor(mission: Mission, best: Best): Kit {
  const at = MISSIONS.indexOf(mission);
  const issues = MISSIONS.filter((m, i) => i <= at || best(m.id) !== undefined).flatMap((m) => m.issues ?? []);
  const materials = new Set(issues.flatMap((x) => x.materials ?? []));
  return { materials: MATERIAL_NAMES.filter((n) => materials.has(n)), tools: [...new Set(issues.flatMap((x) => x.tools ?? []))] };
}

export const RANKS = [
  { from: 0, title: 'Drafter on trial' },
  { from: 3, title: 'Drafter' },
  { from: 8, title: 'Senior drafter' },
  { from: 13, title: 'Designer' },
  { from: 18, title: 'Section head' },
  { from: 23, title: 'Deputy designer' },
  { from: MISSIONS.length, title: 'Chief designer' },
];
export const rank = (done: number) => RANKS.filter((r) => done >= r.from).at(-1)!.title;
