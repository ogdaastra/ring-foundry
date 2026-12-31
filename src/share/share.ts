import type { Game } from '../game';
import { hasSharedDesign, linkTo, readLink } from './link';

/** Used when this copy of the page has no address of its own that others could open. */
const PUBLIC_PAGE = 'https://ogdaastra.github.io/ring-foundry/';
/** Some chat apps refuse or cut messages longer than this. */
const LONG_LINK = 2000;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const pageAddress = () => (window.top === window && /^https?:$/.test(location.protocol) ? location.href : PUBLIC_PAGE);

/** The Share window, which makes a link to the design on the board. */
export function setUpSharing(game: Game) {
  const box = $<HTMLDialogElement>('share-box');
  const field = $<HTMLInputElement>('share-link');
  const button = $<HTMLButtonElement>('share');
  const copy = $<HTMLButtonElement>('share-copy');
  const said = $('share-said');

  const check = () => {
    const { cells, sparks } = game.design();
    button.disabled = !sparks.length && !cells.some(Boolean);
  };
  game.on('opened', check);
  game.on('changed', check);

  button.onclick = async () => {
    const link = await linkTo(game.design(), pageAddress());
    field.value = link;
    said.textContent = '';
    $('share-long').hidden = link.length <= LONG_LINK;
    $('share-long').textContent = `This link is ${link.length.toLocaleString('en')} characters long. Some chat apps cut long links short, so try it after you send it.`;
    box.showModal();
    copy.focus();
  };
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      said.textContent = 'Copied.';
    } catch {
      field.select();
      said.textContent = 'This browser blocked copying. The link is selected, so press Ctrl+C or Cmd+C.';
    }
  };
  field.onfocus = () => field.select();
  box.onclick = (e) => { if (e.target === box) box.close(); };
  $('share-close').onclick = () => box.close();
}

/**
 * Opens designs that arrive in the page's address. They are only shown until the
 * player keeps or changes them, so the player's own work is never replaced.
 * The design stays in the address until then, so reloading shows it again.
 */
export function receiveLinks(game: Game) {
  const strip = $('shared');
  const words = $('shared-text');
  let opening = false;
  let latest = 0;

  const show = (text: string, isDesign: boolean) => {
    words.textContent = text;
    strip.classList.toggle('failed', !isDesign);
    $('shared-keep').hidden = $('shared-leave').hidden = !isDesign;
    $('shared-close').hidden = isDesign;
    strip.hidden = false;
    document.body.classList.add('has-shared');
  };
  const clear = () => {
    if (opening) return;
    strip.hidden = true;
    document.body.classList.remove('has-shared');
    if (hasSharedDesign()) history.replaceState(null, '', location.pathname + location.search);
  };

  /** Shows the design in the address, if there is one. Returns false when there is none, or it cannot be read. */
  const open = async (): Promise<boolean> => {
    if (!hasSharedDesign()) return false;
    const mine = ++latest;
    try {
      const design = await readLink(location.hash);
      await speedCheckOver();
      if (mine !== latest) return true;
      opening = true;
      try { await game.show(design); } finally { opening = false; }
      for (const d of document.querySelectorAll('dialog[open]')) (d as HTMLDialogElement).close();
      show('Shared design, not saved', true);
      return true;
    } catch (error) {
      if (mine !== latest) return true;
      clear();
      show(`${(error as Error).message} Your own design is here instead.`, false);
      return false;
    }
  };

  // A message about a bad link stays up while the player's own design opens behind it.
  game.on('opened', () => { if (!strip.classList.contains('failed')) clear(); });
  game.on('changed', clear);
  // A new name saves the design too, but is not a change to the drawing.
  $('name').addEventListener('change', clear);
  $('shared-keep').onclick = async () => { await game.save(); clear(); $('draft').focus(); };
  $('shared-leave').onclick = () => game.leave();
  $('shared-close').onclick = clear;
  // Pasting a link into a tab that already has the game open only changes the hash.
  addEventListener('hashchange', () => { open(); });
  return { open };
}

/** The speed check fires whatever is on the board ten times, so nothing may replace it until it ends. */
const speedCheckOver = () => new Promise<void>((yes) => {
  const over = () => document.body.dataset.mode !== 'checking';
  if (over()) return yes();
  const watch = new MutationObserver(() => { if (over()) { watch.disconnect(); yes(); } });
  watch.observe(document.body, { attributeFilter: ['data-mode'] });
});
