import './missions.css';
import { toFile } from '../design';
import type { Game } from '../game';
import { VIEW_CELLS } from '../sim/board';
import { hasSharedDesign } from '../share/link';
import { passes, rounded, type Facts, type Goal } from './facts';
import { MISSIONS, type Mark, type Mission } from './missions';
import { Progress, browserStorage } from './progress';

const HALF = VIEW_CELLS / 2;
/** Detail nudges scores a little, so every mission shot runs at the same one. */
const DETAIL = 'medium';

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}
const button = (textContent: string, onclick: () => void, className = '') => make('button', { type: 'button', textContent, onclick, className });

const shown = (goal: Goal, value: number) => value.toLocaleString('en', { minimumFractionDigits: goal.places ?? 0, maximumFractionDigits: goal.places ?? 0 });

function drawMark(mark: Mark, className: string): SVGElement {
  const tag = mark.shape === 'box' ? 'rect' : 'circle';
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  const at = mark.shape === 'box' ? { x: mark.x, y: mark.y, width: mark.w, height: mark.h }
    : mark.shape === 'dot' ? { cx: mark.x, cy: mark.y, r: 1.8 } : { cx: 0, cy: 0, r: mark.r };
  for (const [k, v] of Object.entries(at)) el.setAttribute(k, String(v));
  el.setAttribute('class', className);
  return el;
}

/** Adds the missions to the page: the switch in the header, the mission card and the lines over the board. */
export async function startMissions(game: Game) {
  const progress = new Progress(browserStorage());
  let mission: Mission | null = null;
  let facts: Facts = { design: game.design() };
  /** Set while this file is putting a board up, to tell its own boards from the player opening something else. */
  let opening = false;
  const detail = document.getElementById('quality') as HTMLSelectElement;
  let sandboxDetail = detail.value;

  const toMissions = button('Missions', () => { if (!mission) open(MISSIONS.find((m) => progress.best(m.id) === undefined) ?? MISSIONS[0]); });
  const toSandbox = button('Sandbox', () => { if (mission && ready()) game.leave().catch(console.error); });
  const places = make('div', { className: 'places' }, toMissions, toSandbox);
  places.setAttribute('role', 'group');
  places.setAttribute('aria-label', 'Where to play');
  document.querySelector('header h1')!.after(places);

  const card = make('section', { className: 'mission', hidden: true });
  card.setAttribute('aria-label', 'Mission');
  document.querySelector('main .stage')!.before(card);

  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  lines.setAttribute('viewBox', `${-HALF} ${-HALF} ${VIEW_CELLS} ${VIEW_CELLS}`);
  lines.setAttribute('class', 'marks');
  lines.setAttribute('aria-hidden', 'true');
  document.getElementById('draft')!.after(lines);

  const picks = MISSIONS.map((m, i) => button(String(i + 1), () => { if (m !== mission) open(m); }));
  const title = make('h2');
  const brief = make('p');
  const goals = make('ul', { className: 'goals' });
  const extra = make('ul', { className: 'goals' });
  const best = make('p', { className: 'best' });
  const result = make('div', { className: 'result' });
  result.setAttribute('role', 'status');
  const hint = make('p', { className: 'hint', hidden: true });
  const hintButton = button('Hint', () => showHint(hint.hidden !== false));
  const again = button('Start over', startOver);
  const pickRow = make('div', { className: 'picks' }, ...picks);
  pickRow.setAttribute('role', 'group');
  pickRow.setAttribute('aria-label', 'Pick a mission');
  card.append(pickRow, title, brief, make('h3', { textContent: 'Goals' }), goals, result,
    make('h3', { textContent: 'Extra' }), extra, best, make('div', { className: 'row' }, hintButton, again), hint);

  /** The speed check fires whatever is on the board, so nothing may replace it until it ends. */
  const ready = () => document.body.dataset.mode !== 'checking';

  async function open(next: Mission, fresh = false) {
    if (!ready()) return;
    if (!mission) sandboxDetail = detail.value;
    detail.value = DETAIL;
    mission = next;
    progress.open = next.id;
    opening = true;
    try {
      await game.show((!fresh && progress.board(next.id)) || next.start, (file) => progress.keep(next.id, file));
    } finally { opening = false; }
    showPlace();
    showHint(false);
  }

  function startOver() {
    if (!mission) return;
    if (again.dataset.sure === undefined) {
      again.dataset.sure = '';
      again.textContent = 'Lose my changes?';
      return;
    }
    // Saved over straight away, or reopening the mission would bring the old board back.
    try { progress.keep(mission.id, toFile(mission.start)); } catch (error) { console.warn(error); }
    open(mission, true).catch(console.error);
  }
  const calmDown = () => { delete again.dataset.sure; again.textContent = 'Start over'; };
  again.onblur = calmDown;

  function showHint(on: boolean) {
    hint.hidden = !on;
    hintButton.setAttribute('aria-expanded', String(on));
    hintButton.textContent = on ? 'Hide hint' : 'Hint';
    lines.replaceChildren(
      ...(mission?.outline ? [drawMark(mission.outline, 'outline')] : []),
      ...(mission && on ? mission.marks.map((m) => drawMark(m, 'ghost')) : []),
    );
  }

  /** Everything that depends on which mission is open, or none. */
  function showPlace() {
    document.body.dataset.place = mission ? 'missions' : 'sandbox';
    toMissions.setAttribute('aria-pressed', String(!!mission));
    toSandbox.setAttribute('aria-pressed', String(!mission));
    card.hidden = !mission;
    calmDown();
    if (!mission) return showHint(false);
    title.textContent = `${MISSIONS.indexOf(mission) + 1}. ${mission.title}`;
    brief.textContent = mission.brief;
    hint.textContent = mission.hint;
    showGoals();
  }

  function row(goal: Goal) {
    const pass = passes(goal, facts);
    const value = goal.read(facts);
    const li = make('li', { className: pass === undefined ? 'waiting' : pass ? 'met' : 'unmet' }, make('span', { textContent: goal.text }));
    li.append(make('span', { className: 'hidden', textContent: pass === undefined ? ', not known yet' : pass ? ', met' : ', not met' }));
    if (!goal.quiet) li.append(make('output', { textContent: value === undefined ? '–' : shown(goal, value) }));
    return li;
  }

  function showGoals() {
    if (!mission) return;
    const now = mission;
    const all = now.goals.every((g) => passes(g, facts));
    const value = now.extra.read(facts);
    if (all && value !== undefined) progress.finish(now.id, rounded(now.extra, value), now.extra.most !== undefined);
    goals.replaceChildren(...now.goals.map(row));
    // The extra only counts together with the goals, so it stays open until they are met.
    const more = row(now.extra);
    if (!all) more.className = 'waiting';
    extra.replaceChildren(more);
    const top = progress.best(now.id);
    best.textContent = top === undefined ? '' : `Your best: ${shown(now.extra, top)}`;
    const wasDone = !!result.childElementCount;
    if (all !== wasDone) result.replaceChildren(...(all ? finished(now) : []));
    picks.forEach((b, i) => {
      const done = progress.best(MISSIONS[i].id) !== undefined;
      b.classList.toggle('done', done);
      b.setAttribute('aria-pressed', String(MISSIONS[i] === now));
      b.title = MISSIONS[i].title;
      b.setAttribute('aria-label', `${i + 1}. ${MISSIONS[i].title}${done ? ', done' : ''}`);
    });
  }

  function finished(m: Mission): Node[] {
    const next = MISSIONS[MISSIONS.indexOf(m) + 1];
    const left = MISSIONS.find((x) => progress.best(x.id) === undefined);
    if (next) return [make('strong', { textContent: 'Mission done' }), button(`Next: ${next.title}`, () => { open(next); }, 'next')];
    if (left) return [make('strong', { textContent: 'Mission done' }), button(`Go back to ${left.title}`, () => { open(left); }, 'next')];
    return [make('strong', { textContent: 'All five done' }), button('Try the sandbox', () => toSandbox.click(), 'next')];
  }

  game.on('opened', (design) => {
    facts = { design };
    result.replaceChildren();
    if (opening) return;
    // The player, a link or the sandbox put something else on the board.
    if (mission) {
      progress.open = null;
      detail.value = sandboxDetail;
      if (sandboxDetail !== DETAIL) detail.dispatchEvent(new Event('change'));
    }
    mission = null;
    showPlace();
  });
  game.on('changed', (design) => { facts = { design }; showGoals(); });
  game.on('rest', ({ chain }) => { facts = { ...facts, rest: chain }; showGoals(); });
  game.on('shot', ({ design, rest, result: shot }) => { facts = { design, rest, shot }; showGoals(); });

  const last = MISSIONS.find((m) => m.id === progress.open);
  if (last && !hasSharedDesign()) await open(last);
  else showPlace();
}
