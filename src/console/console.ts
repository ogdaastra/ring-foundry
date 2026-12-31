import type { Game } from '../game';
import type { Reading } from '../sim/sim';

export interface ConsoleHooks { score: (r: Reading) => number }

/** Wires the instruments to the game. They listen to its events and never change anything. */
export function startConsole(game: Game, { score }: ConsoleHooks) {
  const dials = document.getElementById('dials')!;
  const out = Object.fromEntries((['chain', 'squeeze', 'score'] as const).map((id) => {
    const o = Object.assign(document.createElement('output'), { id });
    const row = document.createElement('div');
    row.append({ chain: 'Chain', squeeze: 'Core squeeze', score: 'Score' }[id], ' ', o);
    dials.append(row);
    return [id, o];
  })) as Record<'chain' | 'squeeze' | 'score', HTMLOutputElement>;
  game.on('rest', ({ chain }) => { out.chain.textContent = chain.toFixed(2); out.squeeze.textContent = '1.00'; out.score.textContent = '0.0'; });
  game.on('readings', (rows) => {
    const r = rows[rows.length - 1];
    out.chain.textContent = r.chain.toFixed(2);
    out.squeeze.textContent = r.squeeze.toFixed(2);
    out.score.textContent = score(r).toFixed(1);
  });
}
