import './missions.css';
import { toFile } from '../design';
import type { Game } from '../game';
import { hasSharedDesign } from '../share/link';
import { VIEW_CELLS } from '../sim/board';
import { MATERIALS, MATERIAL_NAMES } from '../sim/materials';
import { CHAPTERS, MISSIONS, chapterOf, isOpen, kitFor, missionById, nextMission } from './campaign';
import { CaseFile } from './casefile';
import { CITATIONS, type Citation } from './citations';
import { button, make } from './dom';
import { PRICES, SPARK_PRICE, cost, passes, rounded, type Facts, type Goal } from './facts';
import type { Mark, Mission } from './kit';
import { LETTERS } from './letters';
import { isOrder, orderById, orderRecord } from './orders';
import { PEOPLE } from './people';
import { Progress, browserStorage } from './progress';

const HALF = VIEW_CELLS / 2;
/** Detail nudges scores a little, so every mission shot runs at the same one. */
const DETAIL = 'medium';
/** Orders share one place for the board, so a year of them does not fill the browser. */
const slot = (m: Mission) => isOrder(m) ? 'order' : m.id;

const shown = (goal: Goal, value: number) => value.toLocaleString('en', { minimumFractionDigits: goal.places ?? 0, maximumFractionDigits: goal.places ?? 0 });

function drawMark(mark: Mark, className: string): SVGElement {
  const tag = mark.shape === 'box' ? 'rect' : 'circle';
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  const at = mark.shape === 'box' ? { x: mark.x, y: mark.y, width: mark.w, height: mark.h }
    : mark.shape === 'dot' ? { cx: mark.x, cy: mark.y, r: 1.8 } : { cx: mark.x ?? 0, cy: mark.y ?? 0, r: mark.r };
  for (const [k, v] of Object.entries(at)) el.setAttribute(k, String(v));
  el.setAttribute('class', className);
  return el;
}

/** Adds the missions to the page: the switch in the header, the mission card, the case file and the lines over the board. */
export async function startMissions(game: Game) {
  const progress = new Progress(browserStorage());
  const best = (id: string) => progress.best(id);
  const chapterOpen = (i: number) => progress.everyChapter || isOpen(i, best);
  const orders = () => orderRecord(progress.done, new Date());
  let mission: Mission | null = null;
  let facts: Facts = { design: game.design() };
  /** Set while this file is putting a board up, to tell its own boards from the player opening something else. */
  let opening = false;
  const detail = document.getElementById('quality') as HTMLSelectElement;
  let sandboxDetail = detail.value;

  const file = new CaseFile(progress, {
    open: (m) => { enter(m).catch(console.error); }, current: () => mission, isOpen: chapterOpen, orders,
    changed: () => { showBadge(); if (mission) showPicks(); },
  });

  const toMissions = button('Missions', () => { if (!mission) enter(nextMission(best, chapterOpen) ?? MISSIONS[0]).catch(console.error); });
  const toSandbox = button('Sandbox', () => { if (mission && ready()) game.leave().catch(console.error); });
  const places = make('div', { className: 'places' }, toMissions, toSandbox);
  places.setAttribute('role', 'group');
  places.setAttribute('aria-label', 'Where to play');
  const toFileButton = button('Case file', () => file.show(), 'to-file');
  document.querySelector('header h1')!.after(places, toFileButton);

  const card = make('section', { className: 'mission', hidden: true });
  card.setAttribute('aria-label', 'Mission');
  document.querySelector('main .stage')!.before(card);

  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  lines.setAttribute('viewBox', `${-HALF} ${-HALF} ${VIEW_CELLS} ${VIEW_CELLS}`);
  lines.setAttribute('class', 'marks');
  lines.setAttribute('aria-hidden', 'true');
  document.getElementById('draft')!.after(lines);

  const slips = make('div', { className: 'slips' });
  slips.setAttribute('role', 'status');
  document.querySelector('.screen')!.append(slips);

  const chapter = button('', () => file.show(mission && isOrder(mission) ? 'orders' : 'missions'), 'chapter');
  const pickRow = make('div', { className: 'picks' });
  pickRow.setAttribute('role', 'group');
  pickRow.setAttribute('aria-label', 'Pick a mission');
  const title = make('h2');
  const says = make('blockquote');
  const brief = make('p', { className: 'brief' });
  const issued = make('p', { className: 'issued' });
  const goals = make('ul', { className: 'goals' });
  const prices = make('details', { className: 'prices' });
  const extra = make('ul', { className: 'goals' });
  const bestLine = make('p', { className: 'best' });
  const result = make('div', { className: 'result' });
  result.setAttribute('role', 'status');
  const hint = make('p', { className: 'hint', hidden: true });
  const hintButton = button('Hint', () => showHint(hint.hidden !== false));
  const again = button('Start over', startOver);
  card.append(chapter, pickRow, title, result, says, brief, issued, make('h3', { textContent: 'Goals' }), goals, prices,
    make('h3', { textContent: 'Extra' }), extra, bestLine, make('div', { className: 'row help' }, hintButton, again), hint);

  /** The speed check fires whatever is on the board, so nothing may replace it until it ends. */
  const ready = () => document.body.dataset.mode !== 'checking';

  /** Opens a mission because the player asked to. The first visit to a chapter starts with its letter. */
  async function enter(next: Mission) {
    if (!ready()) return;
    if (next !== mission) await open(next);
    const letter = LETTERS.find((l) => l.chapter !== undefined && l.chapter === chapterOf(next));
    if (letter && !progress.hasRead(letter.id)) file.read(letter);
  }

  async function open(next: Mission, fresh = false) {
    if (!ready()) return;
    if (!mission) sandboxDetail = detail.value;
    detail.value = DETAIL;
    mission = next;
    progress.open = next.id;
    const kept = fresh ? undefined : progress.board(slot(next));
    opening = true;
    try {
      // The orders' shared place may still hold the board of an earlier one.
      await game.show(kept && (!isOrder(next) || kept.name === next.start.name) ? kept : next.start, (f) => progress.keep(slot(next), f));
    } finally { opening = false; }
    showPlace();
    showHint(false);
    card.scrollTop = 0;
  }

  function startOver() {
    if (!mission) return;
    if (again.dataset.sure === undefined) {
      again.dataset.sure = '';
      again.textContent = 'Lose my changes?';
      return;
    }
    // Saved over straight away, or reopening the mission would bring the old board back.
    try { progress.keep(slot(mission), toFile(mission.start)); } catch (error) { console.warn(error); }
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
    if (on) hint.scrollIntoView({ block: 'nearest' });
  }

  function showBadge() {
    const unread = file.unread.length;
    toFileButton.classList.toggle('unread', unread > 0);
    toFileButton.title = unread ? `${unread} unread ${unread === 1 ? 'letter' : 'letters'}` : '';
  }

  /** Everything that depends on which mission is open, or none. */
  function showPlace() {
    document.body.dataset.place = mission ? 'missions' : 'sandbox';
    toMissions.setAttribute('aria-pressed', String(!!mission));
    toSandbox.setAttribute('aria-pressed', String(!mission));
    card.hidden = !mission;
    calmDown();
    showBadge();
    const kit = mission && !isOrder(mission) ? kitFor(mission, best) : null;
    game.limit(kit, [
      ...(kit ? MATERIAL_NAMES.filter((n) => !kit.materials.includes(n)).map((n) => MATERIALS[n].label.toLowerCase()) : []),
      ...(mission?.goals ?? []).flatMap((g) => g.avoid ?? []),
    ]);
    if (!mission) return showHint(false);
    title.textContent = isOrder(mission) ? mission.title : `${MISSIONS.indexOf(mission) + 1}. ${mission.title}`;
    const from = PEOPLE[mission.from];
    says.replaceChildren(make('p', { textContent: mission.says }), make('footer', { textContent: `${from.name}, ${from.job}` }));
    brief.textContent = mission.brief;
    const fresh = mission.issues?.materials ?? [];
    issued.textContent = fresh.length && mission !== MISSIONS[0] ? `New from the stores: ${fresh.map((n) => MATERIALS[n].label).join(', ')}.` : '';
    hint.textContent = mission.hint;
    result.replaceChildren();
    showPicks();
    showGoals();
  }

  function showPicks() {
    const now = mission!;
    if (isOrder(now)) {
      chapter.textContent = 'The order desk';
      return pickRow.replaceChildren();
    }
    const at = chapterOf(now);
    chapter.textContent = `${at + 1}. ${CHAPTERS[at].title}`;
    pickRow.replaceChildren(...CHAPTERS[at].missions.map((m) => {
      const n = MISSIONS.indexOf(m) + 1;
      const done = best(m.id) !== undefined;
      const b = button(String(n), () => { if (m !== mission) enter(m).catch(console.error); }, done ? 'done' : '');
      b.setAttribute('aria-pressed', String(m === now));
      b.title = m.title;
      b.setAttribute('aria-label', `${n}. ${m.title}${done ? ', done' : ''}`);
      return b;
    }));
  }

  function row(goal: Goal) {
    const pass = passes(goal, facts);
    const value = goal.read(facts);
    const li = make('li', { className: pass === undefined ? 'waiting' : pass ? 'met' : 'unmet' }, make('span', { textContent: goal.text }));
    li.append(make('span', { className: 'hidden', textContent: pass === undefined ? ', not known yet' : pass ? ', met' : ', not met' }));
    if (!goal.quiet) li.append(make('output', { textContent: value === undefined ? '–' : shown(goal, value) }));
    return li;
  }

  /** The bill, for missions that look at it. */
  function showPrices(now: Mission) {
    prices.hidden = ![...now.goals, now.extra].some((g) => /crowns/.test(g.text));
    if (prices.hidden) return;
    const { materials } = kitFor(isOrder(now) ? MISSIONS.at(-1)! : now, best);
    const item = (label: string, each: number) => make('li', {}, label, make('output', { textContent: String(each) }));
    const open = prices.open;
    prices.replaceChildren(make('summary', { textContent: `Bill: ${cost(facts.design).toLocaleString('en')} crowns` }),
      make('ul', {}, ...materials.map((n) => item(MATERIALS[n].label, PRICES[n])), item('Spark', SPARK_PRICE)));
    prices.open = open;
  }

  function showGoals() {
    if (!mission) return;
    const now = mission;
    const all = now.goals.every((g) => passes(g, facts));
    const value = now.extra.read(facts);
    const before = best(now.id);
    if (all && value !== undefined) progress.finish(now.id, rounded(now.extra, value), now.extra.most !== undefined);
    goals.replaceChildren(...now.goals.map(row));
    showPrices(now);
    // The extra only counts together with the goals, so it stays open until they are met.
    const more = row(now.extra);
    if (!all) more.className = 'waiting';
    extra.replaceChildren(more);
    const top = best(now.id);
    bestLine.textContent = top === undefined ? '' : `Your best: ${shown(now.extra, top)}`;
    if (all !== !!result.childElementCount) {
      result.replaceChildren(...(all ? done(now) : []));
      if (all) card.scrollTop = 0;
    }
    if (top !== before) {
      if (before === undefined) { showPicks(); showBadge(); }
      for (const c of CITATIONS) if (c.record?.(best, orders())) award(c);
    }
  }

  function done(m: Mission): Node[] {
    const out: Node[] = [make('strong', { textContent: isOrder(m) ? 'Order filled' : 'Mission done' }),
      make('p', { textContent: m.after.text }), make('p', { className: 'signed', textContent: PEOPLE[m.after.from].name })];
    const letter = LETTERS.find((l) => l.after === m.id);
    if (letter && !progress.hasRead(letter.id)) {
      const b = button(`Read the letter from ${PEOPLE[letter.from].name}`, () => { file.read(letter); b.remove(); });
      out.push(b);
    }
    if (isOrder(m)) return [...out, button('Back to the order desk', () => file.show('orders'), 'next')];
    const next = nextMission(best, chapterOpen, m);
    if (next) return [...out, button(`Next: ${next.title}`, () => { enter(next).catch(console.error); }, 'next')];
    return [...out, make('p', { textContent: 'That was the last of the missions.' }), button('Take today’s order', () => file.show('orders'), 'next')];
  }

  function award(c: Citation) {
    if (progress.citations[c.id] !== undefined) return;
    progress.award(c.id, Date.now());
    const slip = button('', () => { slip.remove(); file.show('citations'); }, 'slip');
    slip.append(make('span', { textContent: 'Citation' }), make('strong', { textContent: c.title }), make('span', { textContent: c.text }));
    slips.append(slip);
    setTimeout(() => slip.remove(), 9000);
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
  game.on('shot', ({ design, rest, result: shot }) => {
    facts = { design, rest, shot };
    showGoals();
    for (const c of CITATIONS) if (c.shot?.({ design, rest, shot })) award(c);
  });

  const last = missionById(progress.open) ?? orderById(progress.open);
  if (last && !hasSharedDesign()) await open(last);
  else showPlace();
  return { begin: () => toMissions.click() };
}
