export function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Pick<HTMLElementTagNameMap[K], keyof HTMLElement & keyof HTMLElementTagNameMap[K]>> & Record<string, unknown> = {}, ...children: (Node | string)[]) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}
export const button = (textContent: string, onclick: () => void, className = '') => make('button', { type: 'button', textContent, onclick, className });
