import { fromFile, type DesignFile } from '../design';
import { thumbnail } from '../draw/paint';
import { PRESETS } from '../presets';
import { starter, type Session } from '../session';
import type { Design } from '../sim/board';
import type { Saved } from '../store';

interface Hooks {
  open: (from: { starter: Design } | { saved: Saved }) => Promise<void>;
  /** Puts a fired version back on the board as an ordinary change. */
  restore: (file: DesignFile) => void;
  /** The open design has just been deleted. */
  gone: () => Promise<void>;
}

const when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The Designs window: starters, saved designs, and earlier shots from the open one. */
export class Library {
  constructor(private box: HTMLDialogElement, private session: Session, private hooks: Hooks) {
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.querySelector('.close')!.addEventListener('click', () => box.close());
  }

  async show() {
    this.box.showModal();
    await this.fill();
  }

  private async fill() {
    const { store, id } = this.session;
    await this.session.idle();
    const [saved, shots] = store ? await Promise.all([store.list(), id ? store.shots(id) : []]) : [[], []];
    this.section('starters', PRESETS.map(({ design, note }) =>
      this.card(design, design.name, note, () => this.hooks.open({ starter: starter(design) }))));
    this.section('mine', saved.map((s) => {
      const card = this.card(s.file, s.file.name, `${s.id === this.session.id ? 'Open now' : `Changed ${when.format(s.updated)}`}`,
        () => this.hooks.open({ saved: s }));
      card.append(this.removeButton(s));
      return card;
    }), store ? 'Anything you draw is saved here by itself.' : 'This browser is blocking storage, so designs cannot be kept.');
    this.section('shots', shots.map((s) =>
      this.card(s.file, `Score ${s.score.toFixed(1)}`, `Fired ${when.format(s.fired)}`, () => this.hooks.restore(s.file))),
    'Each time you fire a saved design, that version is kept here.');
  }

  private section(name: string, cards: HTMLElement[], empty = '') {
    const list = this.box.querySelector(`[data-list=${name}]`)!;
    if (cards.length) return list.replaceChildren(...cards);
    const p = document.createElement('p');
    p.textContent = empty;
    list.replaceChildren(p);
  }

  private card(from: Design | DesignFile, title: string, detail: string, use: () => void | Promise<void>): HTMLElement {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'card';
    const words = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = title;
    words.append(strong, detail);
    try {
      const design = 'format' in from ? fromFile(from) : from;
      const picture = thumbnail(design.cells, '');
      picture.setAttribute('aria-hidden', 'true');
      button.append(picture, words);
    } catch (error) {
      button.disabled = true;
      words.append(` ${(error as Error).message}`);
      button.append(words);
    }
    button.onclick = async () => { await use(); this.box.close(); };
    li.append(button);
    return li;
  }

  /** Asks once more on the button itself before deleting. */
  private removeButton(saved: Saved): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'remove';
    b.textContent = 'Delete';
    b.setAttribute('aria-label', `Delete ${saved.file.name}`);
    b.onblur = () => { b.textContent = 'Delete'; delete b.dataset.sure; };
    b.onclick = async () => {
      if (!b.dataset.sure) {
        b.dataset.sure = 'yes';
        b.textContent = 'Delete for good?';
        b.setAttribute('aria-label', `Delete ${saved.file.name} for good?`);
        return;
      }
      await this.session.idle();
      await this.session.store!.remove(saved.id);
      if (saved.id === this.session.id) await this.hooks.gone();
      await this.fill();
      this.box.querySelector<HTMLElement>('.close')!.focus();
    };
    return b;
  }
}
