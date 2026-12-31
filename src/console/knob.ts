import { make } from './dom';

/**
 * Turns a list into a rotary switch. The list itself stays on top, unseen, so the
 * keyboard, screen readers and other code keep using it.
 */
export function makeKnob(select: HTMLSelectElement, turned?: () => void) {
  const label = select.closest('label')!;
  const cap = make('i', { className: 'knob-cap' });
  const ticks = make('span', { className: 'knob-ticks' });
  const value = make('span', { className: 'knob-value' });
  const dial = make('span', { className: 'knob-dial' }, ticks, cap, select);
  for (const x of [ticks, value]) x.setAttribute('aria-hidden', 'true');
  label.append(dial, value);

  const angle = (i: number, n: number) => (n < 2 ? 0 : -60 + (120 * i) / (n - 1));
  const show = () => {
    const n = select.options.length;
    if (ticks.childElementCount !== n) {
      ticks.replaceChildren(...[...select.options].map((_, i) => {
        const t = make('i');
        t.style.transform = `rotate(${angle(i, n)}deg)`;
        return t;
      }));
    }
    cap.style.transform = `rotate(${angle(select.selectedIndex, n)}deg)`;
    value.textContent = select.options[select.selectedIndex]?.text ?? '';
    label.title = `${[...select.options].map((o) => o.text).join(', ')}. Click to turn, or right-click to turn back.`;
  };

  const turn = (by: number) => {
    const n = select.options.length;
    if (select.disabled || n < 2) return;
    select.selectedIndex = (select.selectedIndex + by + n) % n;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  };
  // Pressing turns the switch in place of opening the list.
  select.addEventListener('mousedown', (e) => { e.preventDefault(); select.focus({ preventScroll: true }); if (e.button === 0) turn(e.shiftKey ? -1 : 1); });
  dial.addEventListener('contextmenu', (e) => { e.preventDefault(); turn(-1); });
  // Clicking the words around the switch should not turn it by surprise.
  select.addEventListener('change', () => { show(); turned?.(); });
  new MutationObserver(show).observe(select, { childList: true });
  show();
  return show;
}
