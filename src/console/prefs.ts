/** Choices about the console itself, kept in this browser. Nothing here can change a shot. */
export interface Prefs { lights: 'auto' | 'on' | 'off'; count: 'off' | 'short' | 'full'; ends: 'hand' | 'self' }

const KEY = 'ring-foundry-console';
const START: Prefs = { lights: 'auto', count: 'short', ends: 'hand' };

export const prefs: Prefs = (() => {
  try { return { ...START, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs> }; } catch { return { ...START }; }
})();

/** Ties a list on the page to one of the choices. */
export function bind<K extends keyof Prefs>(key: K, select: HTMLSelectElement, changed?: () => void) {
  if ([...select.options].some((o) => o.value === prefs[key])) select.value = prefs[key];
  prefs[key] = select.value as Prefs[K];
  select.addEventListener('change', () => {
    prefs[key] = select.value as Prefs[K];
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* The choice still holds until the page closes. */ }
    changed?.();
  });
}
