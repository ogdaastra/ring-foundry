import './welcome.css';
import { thumbnail } from './draw/paint';
import { button, make } from './missions/dom';
import { PRESETS } from './presets';

const KEY = 'ring-foundry-welcome';

/** True until somebody has closed the welcome or played a mission in this browser. */
export function isNew(): boolean {
  try { return !localStorage.getItem(KEY) && !localStorage.getItem('ring-foundry-missions'); } catch { return true; }
}

/**
 * The first thing a new player sees. The page behind has every material and every
 * room on it, so this offers one clear way in. Closing it leaves the sandbox open.
 */
export function welcome(missions: () => void) {
  const box = make('dialog', { className: 'welcome' });
  const choice = (title: string, text: string, go: () => void, className = '') => {
    const b = button('', () => { box.close(); go(); }, className);
    b.append(make('strong', { textContent: title }), make('span', { textContent: text }));
    return b;
  };
  const museum = button('walk round the museum', () => box.close(), 'plain');
  museum.dataset.room = 'museum';
  box.setAttribute('aria-labelledby', 'welcome-title');
  box.append(
    thumbnail(PRESETS[0].design.cells, 'A round core inside a shell and a thick ring of charge'),
    make('div', {},
      make('h2', { id: 'welcome-title', textContent: 'Ring Foundry' }),
      make('p', { textContent: 'Draw rings of strange materials round a core, set off the charge, and see whether the squeeze arrives evenly enough to start a chain reaction.' }),
      make('div', { className: 'choices' },
        choice('Start the missions', 'Short puzzles that hand you the materials a few at a time.', missions, 'next'),
        choice('Open the sandbox', 'Every material, and a design that is ready to fire.', () => document.getElementById('fire')!.focus())),
      make('p', {}, 'You can also ', museum, '. Sound is on, and the switch is at the top right.'),
      make('p', { className: 'invented', textContent: 'Every material and number in the game is invented.' })),
  );
  box.onclick = (e) => { if (e.target === box) box.close(); };
  box.onclose = () => {
    try { localStorage.setItem(KEY, '1'); } catch { /* It will be offered again next time. */ }
    box.remove();
  };
  document.body.append(box);
  box.showModal();
}
