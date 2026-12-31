import { fromFile } from '../design';
import { thumbnail } from '../draw/paint';
import { percent } from '../report';
import { MAT, MATERIALS, MATERIAL_NAMES } from '../sim/materials';
import { Chart, INK } from './chart';
import { make } from './dom';
import type { LogShot } from './log';
import { CHANNELS, EVENTS, channelsFor, highest } from './trace';

const when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const letter = (i: number) => String.fromCharCode(97 + i);

/** The range chief says one dry thing about how it went. The same shot always gets the same words. */
export function remark({ number, verdict, score, events }: Pick<LogShot, 'number' | 'verdict' | 'score' | 'events'>): string {
  const seen = (name: string) => events.some((e) => e.name === name);
  const from = /early/.test(verdict) ? ['Went before I had sat down.', 'I was still reading out the count.']
    : verdict === 'Nothing happened' ? ['We all stood very still for a while.', 'Quietest day on the Pan since the strike.']
    : score >= 60 ? ['We have lost a hut. Nobody liked that hut.', 'The windows in Sollen rattled. I have blamed a lorry.', 'I felt that one in my fillings.']
    : score >= 1 ? ['Went off when told to, which is more than I can say for the kettle.', 'A proper bang. The gulls have left again.', 'Good. Now do it with less.']
    : seen('drifting') ? ['It went sideways. So did my hat.', 'The core left by the side door.']
    : /close/.test(verdict) ? ['I had my pencil ready and everything.', 'It thought about it.']
    : ['Loud. Otherwise nothing.', 'A great deal of smoke and no news.', 'I have swept up. Try again.'];
  return from[number % from.length];
}

const row = (...cells: (string | Node)[]) => make('tr', {}, ...cells.map((c, i) => make(i ? 'td' : 'th', i ? {} : { scope: 'row' }, c)));
const head = (...cells: string[]) => make('thead', {}, make('tr', {}, ...cells.map((c) => make('th', { scope: 'col' }, c))));

/** A whole typed report on one shot. Every number in it was measured by the simulation or counted off the drawing. */
export function reportSheet(shot: LogShot): HTMLElement {
  const design = fromFile(shot.file);
  const { trace } = shot;
  const channels = channelsFor(design.cells);

  const facts = make('table', { className: 'facts' }, make('tbody', {},
    row('Design', shot.name), row('Fired', when.format(shot.fired)), row('Detail', shot.detail), row('Scatter', String(design.seed))));

  const counts = MATERIAL_NAMES.map((name) => [MATERIALS[name].label, design.cells.reduce((n, id) => n + +(id === MAT[name]), 0)] as const).filter(([, n]) => n);
  const all = counts.reduce((n, [, c]) => n + c, 0);
  const picture = thumbnail(design.cells, 'The design');
  const contents = make('table', {}, head('Material', 'Cells', 'Share'), make('tbody', {},
    ...counts.map(([label, n]) => row(label, n.toLocaleString('en'), percent(n / all))), row('Sparks', String(design.sparks.length), '')));

  const readings = make('table', {}, head('Reading', 'Start', 'Highest', 'At time', 'End'), make('tbody', {}, ...channels.map((c) => {
    const { label, places } = CHANNELS[c];
    const values = trace[c];
    const top = highest(values);
    return row(label, ...(values.length ? [values[0].toFixed(places), top.toFixed(places), top ? trace.time[Math.max(0, values.indexOf(top))].toFixed(1) : '–', values.at(-1)!.toFixed(places)] : ['–', '–', '–', '–']));
  })));

  const order = make('ol', { className: 'events' }, ...shot.events.map((e) =>
    make('li', {}, make('span', { textContent: e.time.toFixed(1) }), make('span', { textContent: EVENTS[e.name].says }))));

  const sheet = make('article', { className: 'sheet' },
    make('header', { className: 'sheet-head' },
      make('div', {}, make('p', { textContent: 'Piston Ring Works No. 6' }), make('h2', { textContent: `Report on shot ${shot.number}` })), facts),
    make('p', { className: `stamp${shot.score >= 1 ? ' good' : ''}`, textContent: shot.score >= 1 ? 'Fired' : 'Dud' }),
    make('section', {}, make('h3', { textContent: `${shot.verdict}. Score ${shot.score.toFixed(1)}` }), make('p', { textContent: shot.why }),
      make('p', { textContent: `Chain at rest ${shot.rest.toFixed(2)}. Core used ${percent(shot.coreShare)}.${counts.some(([l]) => l === 'Fuel') ? ` Fuel burned ${percent(shot.fuelShare)}.` : ''} ${shot.gap === null ? 'The burn never reached the inside of the charge.' : `The burn arrived over ${shot.gap.toFixed(1)}, from ${percent(shot.cover)} of the way round.`}` })),
    make('section', { className: 'sheet-pair' },
      make('div', {}, make('h3', { textContent: 'On the board' }), make('div', { className: 'sheet-board' }, picture, contents)),
      make('div', {}, make('h3', { textContent: 'Order of events' }), shot.events.length ? order : make('p', { textContent: 'Nothing to list.' }))),
    make('section', {}, make('h3', { textContent: 'Chart' })),
    make('section', {}, make('h3', { textContent: 'Readings' }), readings),
    make('section', { className: 'sheet-end' },
      make('div', {}, make('h3', { textContent: 'Try next' }), make('p', { textContent: shot.tip })),
      make('div', {}, make('p', { textContent: remark(shot) }), make('p', { className: 'signed', textContent: 'P. Lund, range chief' }))),
    make('p', { className: 'small-print', textContent: 'Every material and number here is invented. None of them describes a real material or device.' }));
  const box = make('div', { className: 'sheet-chart' });
  sheet.querySelectorAll('section')[2].append(box);
  new Chart(box, { channels, label: 'Every reading through the shot, with letters for the events above. The table below has the highest values.' })
    .show([{ trace, colour: INK, name: 'This shot' }], shot.events.map((e, i) => ({ time: e.time, key: letter(i) })));
  return sheet;
}
