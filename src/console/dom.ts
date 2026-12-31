export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}

export const button = (textContent: string, onclick: () => void, className = '') =>
  make('button', { type: 'button', textContent, onclick, className });

/** Opens as a window, and closes with Escape, its Close button or a click outside. */
export function asWindow(box: HTMLDialogElement) {
  box.addEventListener('click', (e) => { if (e.target === box || (e.target as Element).closest('.close')) box.close(); });
  return box;
}
