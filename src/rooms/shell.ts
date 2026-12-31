import { WebGLRenderer } from 'three';
import { effects } from '../fx/settings';

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  Object.assign(el, props);
  el.append(...children);
  return el;
}
export const button = (textContent: string, onclick: () => void, className = '') =>
  make('button', { type: 'button', textContent, onclick, className });

export interface Shell {
  dialog: HTMLDialogElement;
  canvas: HTMLCanvasElement;
  top: HTMLElement;
  renderer: WebGLRenderer | null;
  /** Runs once a frame with the seconds since the last one, until the room closes. */
  run: (frame: (dt: number, width: number, height: number) => void) => void;
  /** Runs when the room closes. */
  onClose: (work: () => void) => void;
  /** Pixels drawn for each pixel of the page. It drops when frames come too slowly. */
  ratio: () => number;
  close: () => void;
}

/** A full-window room over the page: canvas, title, way out, and the frame loop. */
export function openShell(title: string, about: string): Shell {
  const canvas = make('canvas', { tabIndex: 0 });
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', about);
  const heading = make('h2', { textContent: title, id: 'room-title' });
  const top = make('div', { className: 'room-top' }, heading);
  const leave = button('Back to the board', () => dialog.close(), 'leave');
  top.append(leave);
  const dialog = make('dialog', { className: 'room3d dark' }, canvas, top);
  dialog.setAttribute('aria-labelledby', 'room-title');
  document.body.append(dialog);
  // The page behind has single-key shortcuts for drawing.
  dialog.addEventListener('keydown', (e) => e.stopPropagation());

  const closers: (() => void)[] = [];
  let renderer: WebGLRenderer | null = null;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (error) { console.warn(error); }

  let open = true;
  let ratio = Math.min(devicePixelRatio || 1, 1.5);
  dialog.addEventListener('close', () => {
    open = false;
    for (const work of closers) {
      try { work(); } catch (error) { console.error(error); }
    }
    renderer?.dispose();
    renderer?.forceContextLoss();
    dialog.remove();
  }, { once: true });

  const run: Shell['run'] = (frame) => {
    let last = 0;
    let slow = 0;
    let quick = 0;
    const tick = (now: number) => {
      if (!open) return;
      requestAnimationFrame(tick);
      const gap = last ? now - last : 16;
      last = now;
      if (document.hidden) return;
      // Two seconds of slow frames lower the detail one step. Going back up takes far longer, so it does not flicker.
      if (effects().detail !== 'full') {
        slow = gap > 24 && gap < 250 ? slow + gap : Math.max(0, slow - gap);
        quick = gap < 18 ? quick + gap : 0;
        if (slow > 2000 && ratio > 0.6) { ratio = Math.max(0.6, ratio * 0.8); slow = 0; quick = 0; }
        else if (quick > 20_000 && ratio < Math.min(devicePixelRatio || 1, 1.5)) { ratio = Math.min(ratio * 1.15, devicePixelRatio || 1, 1.5); quick = 0; }
      }
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w && h) frame(Math.min(gap, 100) / 1000, w, h);
    };
    requestAnimationFrame(tick);
  };

  dialog.showModal();
  canvas.focus();
  return { dialog, canvas, top, renderer, run, onClose: (work) => { closers.push(work); }, ratio: () => ratio, close: () => dialog.close() };
}
