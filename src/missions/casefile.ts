import { CHAPTERS, MISSIONS, finished, rank, starred, type Best } from './campaign';
import { CITATIONS, type Orders } from './citations';
import { button, make } from './dom';
import type { Mission } from './kit';
import { arrived, type Letter } from './letters';
import { MAX_ORDER, order, orderOfDay } from './orders';
import { PEOPLE } from './people';
import type { Progress } from './progress';

interface Hooks {
  open: (mission: Mission) => void;
  current: () => Mission | null;
  isOpen: (chapter: number) => boolean;
  orders: () => Orders;
  /** A letter was read, or a choice was made that the card shows. */
  changed: () => void;
}
export type Tab = 'missions' | 'letters' | 'citations' | 'orders';
const TABS: [Tab, string][] = [['missions', 'Missions'], ['letters', 'Letters'], ['citations', 'Citations'], ['orders', 'Orders']];

/** The case file: every mission, letter and citation, and the order desk. */
export class CaseFile {
  private box = make('dialog', { className: 'casefile' });
  private letterBox = make('dialog', { className: 'letter' });
  private body = make('div', { className: 'casefile-body' });
  private standing = make('p', { className: 'standing' });
  private tabs = new Map<Tab, HTMLButtonElement>();
  private best: Best;

  constructor(private progress: Progress, private hooks: Hooks) {
    this.best = (id) => progress.best(id);
    const title = make('h2', { id: 'casefile-title', textContent: 'Case file' });
    const row = make('div', { className: 'tabs' }, ...TABS.map(([id, label]) => {
      const b = button(label, () => this.fill(id));
      this.tabs.set(id, b);
      return b;
    }));
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Parts of the case file');
    this.box.setAttribute('aria-labelledby', 'casefile-title');
    this.box.append(make('div', { className: 'library-head' }, title, button('Close', () => this.box.close(), 'close')), this.standing, row, this.body);
    this.letterBox.setAttribute('aria-label', 'Letter');
    for (const box of [this.box, this.letterBox]) box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    document.body.append(this.box, this.letterBox);
  }

  /** Letters that have come and have not been opened. */
  get unread(): Letter[] { return arrived(this.best, this.hooks.isOpen).filter((l) => !this.progress.hasRead(l.id)); }

  show(tab: Tab = 'missions') {
    if (!this.box.open) this.box.showModal();
    this.fill(tab);
  }

  read(letter: Letter) {
    const from = PEOPLE[letter.from];
    this.letterBox.replaceChildren(
      make('p', { className: 'letter-head' }, make('span', { textContent: letter.from === 'kane' ? 'Merrow Institute' : 'Piston Ring Works No. 6, Sollen' }), make('span', { textContent: letter.date })),
      make('h2', { textContent: letter.subject }),
      ...letter.text.map((textContent) => make('p', { textContent })),
      make('p', { className: 'signed', textContent: from.name }),
      make('div', { className: 'row' }, button('Put it in the file', () => this.letterBox.close(), 'next'), ...(letter.id === 'museum' ? [this.museumDoor()] : [])),
    );
    this.letterBox.showModal();
    this.letterBox.scrollTop = 0;
    this.progress.markRead(letter.id);
    this.hooks.changed();
    if (this.box.open && this.tabs.get('letters')!.getAttribute('aria-pressed') === 'true') this.fill('letters');
  }

  /** The story ends with the Foundry becoming the museum, so its last letter opens the door. */
  private museumDoor() {
    const door = button('Walk round the museum', () => { this.letterBox.close(); this.box.close(); });
    door.dataset.room = 'museum';
    return door;
  }

  private fill(tab: Tab) {
    for (const [id, b] of this.tabs) b.setAttribute('aria-pressed', String(id === tab));
    const unread = this.unread.length;
    this.tabs.get('letters')!.textContent = unread ? `Letters (${unread} new)` : 'Letters';
    const done = finished(MISSIONS, this.best);
    const stars = MISSIONS.filter((m) => starred(m, this.best)).length;
    this.standing.textContent = `${rank(done)}. ${done} of ${MISSIONS.length} missions done, ${stars} with the extra goal.`;
    this.body.replaceChildren(...{ missions: () => this.missions(), letters: () => this.letters(), citations: () => this.citations(), orders: () => this.orders() }[tab]());
    this.body.scrollTop = 0;
  }

  private take(mission: Mission) {
    this.box.close();
    this.hooks.open(mission);
  }

  private missions(): Node[] {
    const parts = CHAPTERS.flatMap((c, i): Node[] => {
      const open = this.hooks.isOpen(i);
      const count = make('span', { textContent: `${c.when}, ${finished(c.missions, this.best)} of ${c.missions.length} done` });
      const head = make('h3', { textContent: `${i + 1}. ${c.title}` });
      head.append(count);
      if (!open) return [head, make('p', { className: 'locked', textContent: `Opens after ${CHAPTERS[i - 1].missions.length - 2} missions in “${CHAPTERS[i - 1].title}”.` })];
      return [head, make('ol', { className: 'missions' }, ...c.missions.map((m) => {
        const done = this.best(m.id) !== undefined;
        const star = starred(m, this.best);
        const b = button('', () => this.take(m));
        b.append(make('span', { className: 'number', textContent: String(MISSIONS.indexOf(m) + 1) }), make('strong', { textContent: m.title }),
          make('span', { className: 'state', textContent: star ? 'Extra met' : done ? 'Done' : '' }));
        b.classList.toggle('done', done);
        b.classList.toggle('star', star);
        if (m === this.hooks.current()) b.setAttribute('aria-current', 'true');
        return make('li', {}, b);
      }))];
    });
    const every = make('input', { type: 'checkbox', checked: this.progress.everyChapter });
    every.onchange = () => { this.progress.everyChapter = every.checked; this.hooks.changed(); this.fill('missions'); };
    return [...parts, make('label', { className: 'every' }, every, 'Open every chapter now')];
  }

  private letters(): Node[] {
    const all = arrived(this.best, this.hooks.isOpen);
    return [make('ul', { className: 'letters' }, ...all.map((l) => {
      const b = button('', () => this.read(l));
      b.append(make('strong', { textContent: l.subject }), make('span', { textContent: `${PEOPLE[l.from].name}, ${l.date}` }));
      if (!this.progress.hasRead(l.id)) b.append(make('span', { className: 'new', textContent: 'New' }));
      return make('li', {}, b);
    }))];
  }

  private citations(): Node[] {
    const { citations } = this.progress;
    const got = CITATIONS.filter((c) => citations[c.id] !== undefined).length;
    return [
      make('p', { textContent: `${got} of ${CITATIONS.length} earned. Shots in the sandbox count too.` }),
      make('ul', { className: 'citations' }, ...CITATIONS.map((c) => {
        const when = citations[c.id];
        const li = make('li', { className: when === undefined ? '' : 'got' }, make('strong', { textContent: c.title }), make('span', { textContent: c.text }));
        li.append(make('span', { className: 'when', textContent: when === undefined ? '' : `Earned ${new Date(when).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}` }));
        return li;
      })),
    ];
  }

  private orders(): Node[] {
    const today = orderOfDay(new Date());
    const done = this.best(today.id) !== undefined;
    const { filled, streak } = this.hooks.orders();
    const number = make('input', { type: 'number', min: '0', max: String(MAX_ORDER), step: '1', placeholder: 'Number' });
    number.setAttribute('aria-label', `Order number, 0 to ${MAX_ORDER}`);
    const form = make('form', { className: 'row' }, number, make('button', { type: 'submit', textContent: 'Open this order' }), button('Any order', () => this.take(order(Math.floor(Math.random() * (MAX_ORDER + 1))))));
    form.onsubmit = (e) => {
      e.preventDefault();
      const n = number.valueAsNumber;
      if (Number.isInteger(n) && n >= 0 && n <= MAX_ORDER) this.take(order(n));
      else number.focus();
    };
    const run = streak ? ` ${streak} ${streak === 1 ? 'day' : 'days'} in a row.` : '';
    return [
      make('article', { className: 'today' },
        make('h3', { textContent: today.title }), make('p', { textContent: today.says }),
        make('ul', {}, ...today.goals.map((g) => make('li', { textContent: g.text }))),
        make('p', { textContent: `${today.level}.${done ? ' You have filled it.' : ''}` }),
        make('div', { className: 'row' }, button(done ? 'Open it again' : 'Take this order', () => this.take(today), 'next'))),
      make('p', { textContent: `A new order comes every day, and it is the same for everybody. ${filled ? `You have filled ${filled}.` : ''}${run}` }),
      make('h3', { textContent: 'By number' }),
      make('p', { textContent: 'Every number is an order. Give a friend the number and they get the same one.' }), form,
    ];
  }
}
