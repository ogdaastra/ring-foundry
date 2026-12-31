import { fromFile } from '../design';
import { VIEW_START, thumbnail } from '../draw/paint';
import type { Game } from '../game';
import { VIEW_CELLS, type Design } from '../sim/board';
import { MAT } from '../sim/materials';
import { Chart, INK, OTHER_INK } from './chart';
import { $, asWindow, button, make } from './dom';
import type { LogShot, ShotLog } from './log';
import { reportSheet } from './sheet';
import { channelsFor, highest } from './trace';

const when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Cells that are not the same in two designs. */
export function changedCells(a: Uint8Array, b: Uint8Array): number[] {
  const out: number[] = [];
  a.forEach((id, i) => { if (id !== b[i]) out.push(i); });
  return out;
}

function differencePicture(a: Design, b: Design, changed: number[]): HTMLCanvasElement {
  const canvas = make('canvas', { width: VIEW_CELLS, height: VIEW_CELLS });
  const g = canvas.getContext('2d')!;
  const side = Math.sqrt(a.cells.length);
  const dot = (i: number) => g.fillRect((i % side) - VIEW_START, Math.floor(i / side) - VIEW_START, 1, 1);
  g.fillStyle = '#3d4843';
  b.cells.forEach((id, i) => { if (id || a.cells[i]) dot(i); });
  g.fillStyle = '#ffb547';
  changed.forEach(dot);
  const has = (d: Design, [x, y]: Design['sparks'][number]) => d.sparks.some(([u, v]) => u === x && v === y);
  for (const [one, other] of [[a, b], [b, a]]) {
    for (const s of one.sparks) if (!has(other, s)) g.fillRect(s[0] - VIEW_START - 1.5, s[1] - VIEW_START - 1.5, 3, 3);
  }
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Where the two designs differ');
  return canvas;
}

/** The shot log window, which also sets two shots side by side, and the full report window. */
export class LogWindow {
  private box = asWindow($<HTMLDialogElement>('log'));
  private paper = asWindow($<HTMLDialogElement>('test-report'));
  private shots: LogShot[] = [];
  private left = 0;
  private right = 0;

  constructor(private log: ShotLog, private game: Game) {
    const button = this.paper.querySelector<HTMLElement>('.print')!;
    // Browsers ignore printing from a page inside another page.
    button.hidden = window.top !== window;
    button.onclick = () => print();
  }

  report(shot: LogShot) {
    this.paper.querySelector('.sheet-place')!.replaceChildren(reportSheet(shot));
    this.paper.showModal();
    this.paper.scrollTop = 0;
  }

  /** Opens with the newest shot on the right, against the one before it. */
  async show() {
    this.shots = await this.log.all();
    this.right = this.shots[0]?.number ?? 0;
    this.left = this.shots[1]?.number ?? 0;
    this.fill();
    if (!this.box.open) this.box.showModal();
  }

  private fill() {
    const list = this.box.querySelector('.log-list')!;
    const top = list.scrollTop;
    list.replaceChildren(...this.shots.map((s) => this.entry(s)));
    list.scrollTop = top;
    const by = (n: number) => this.shots.find((s) => s.number === n);
    const [a, b] = [by(this.left), by(this.right)];
    const words = this.shots.length ? 'Fire one more shot, then compare the two here.' : 'Every shot you finish is kept here. Fire one to begin.';
    const place = this.box.querySelector('.log-compare')!;
    if (a && b) this.compare(place, a, b);
    else place.replaceChildren(make('p', { className: 'note', textContent: words }));
  }

  private entry(s: LogShot): HTMLElement {
    const pick = (side: 'left' | 'right', text: string) => {
      const b = button(text, () => {
        // Picking the shot already on the other side swaps the two.
        const other = side === 'left' ? 'right' : 'left';
        if (this[other] === s.number) this[other] = this[side];
        this[side] = s.number;
        this.fill();
        this.box.querySelector<HTMLElement>(`[data-pick='${side}${s.number}']`)?.focus();
      });
      b.dataset.pick = `${side}${s.number}`;
      b.setAttribute('aria-pressed', String(this[side] === s.number));
      b.setAttribute('aria-label', `Put shot ${s.number} on the ${side}`);
      return b;
    };
    const picture = thumbnail(fromFile(s.file).cells, '');
    picture.setAttribute('aria-hidden', 'true');
    return make('li', {}, picture,
      make('div', {}, make('strong', { textContent: `${s.number}. ${s.name}` }), make('span', { textContent: `Score ${s.score.toFixed(1)}` }), make('span', { textContent: when.format(s.fired) })),
      make('div', { className: 'pair' }, pick('left', 'Left'), pick('right', 'Right')));
  }

  private compare(place: Element, a: LogShot, b: LogShot) {
    const [da, db] = [fromFile(a.file), fromFile(b.file)];
    const changed = changedCells(da.cells, db.cells);
    const side = (s: LogShot, d: Design, ink: string) => {
      const key = make('i', { className: 'ink' });
      key.style.background = ink;
      return make('div', { className: 'side' },
        make('h3', {}, key, `${s.number}. ${s.name}`), thumbnail(d.cells, `The design of shot ${s.number}`),
        make('p', { textContent: `${s.verdict}.` }),
        make('div', { className: 'pair' }, button('Report', () => this.report(s)),
          button('Open a copy', () => { this.box.close(); this.game.show({ ...d, name: s.name }).catch(console.error); })));
    };
    const sparks = JSON.stringify(da.sparks) !== JSON.stringify(db.sparks);
    const words = [changed.length ? `${changed.length.toLocaleString('en')} cells differ` : 'Same drawing', sparks && 'sparks differ', da.seed !== db.seed && 'scatter differs', a.detail !== b.detail && 'detail differs'].filter(Boolean).join(', ');
    const middle = make('div', { className: 'side' }, make('h3', { textContent: 'What changed' }), differencePicture(da, db, changed), make('p', { textContent: `${words}.` }));

    const rows: [string, number, number, number, boolean?][] = [
      ['Score', a.score, b.score, 1, true],
      ['Chain at rest', a.rest, b.rest, 2],
      ['Highest chain', highest(a.trace.chain), highest(b.trace.chain), 2, true],
      ['Highest squeeze', highest(a.trace.squeeze), highest(b.trace.squeeze), 2, true],
      ['Core used, %', a.coreShare * 100, b.coreShare * 100, 1, true],
      ['Fuel burned, %', a.fuelShare * 100, b.fuelShare * 100, 1, true],
      ['Brightest glow, %', highest(a.trace.glow) * 100, highest(b.trace.glow) * 100, 0, true],
      ['Burn uneven by', a.gap ?? NaN, b.gap ?? NaN, 1, false],
      ['Furthest drift', highest(a.trace.drift), highest(b.trace.drift), 1, false],
      ['Shot length', a.time, b.time, 1],
    ];
    const table = make('table', {},
      make('thead', {}, make('tr', {}, ...['', `Shot ${a.number}`, `Shot ${b.number}`, 'Change'].map((t) => make('th', { scope: 'col' }, t)))),
      make('tbody', {}, ...rows.filter(([, x, y]) => x || y).map(([label, x, y, places, up]) => {
        const by = +(y - x).toFixed(places);
        const cell = make('td', { textContent: Number.isNaN(by) ? '–' : by ? `${by > 0 ? '+' : '−'}${Math.abs(by).toFixed(places)}` : 'same' });
        if (up !== undefined && by) cell.className = by > 0 === up ? 'better' : 'worse';
        return make('tr', {}, make('th', { scope: 'row' }, label), ...[x, y].map((v) => make('td', { textContent: Number.isNaN(v) ? '–' : v.toFixed(places) })), cell);
      })));
    const chart = make('div', { className: 'compare-chart' });
    place.replaceChildren(make('div', { className: 'sides' }, side(a, da, OTHER_INK), middle, side(b, db, INK)), make('div', { className: 'compare-numbers' }, table, chart));
    new Chart(chart, { channels: channelsFor(da.cells.includes(MAT.lantern) ? da.cells : db.cells), label: `Readings of shots ${a.number} and ${b.number} on one time scale. The table has the main values.` })
      .show([{ trace: b.trace, colour: INK, name: `Shot ${b.number}` }, { trace: a.trace, colour: OTHER_INK, name: `Shot ${a.number}` }]);
  }
}
