import type { Game } from '../game';
import { changeEffects, effects, onEffects, type Effects } from './settings';
import { Ticker, cue } from './sound';

/** Adds the sound, light and motion choices to the settings window, and wires the header's sound button. */
export function startEffects(game: Game) {
  const slot = document.getElementById('settings-slot')!;
  const fields = Object.assign(document.createElement('div'), { className: 'fields' });
  const label = (text: string, ...parts: (Node | string)[]) => {
    const l = document.createElement('label');
    l.append(text, ...parts);
    return l;
  };
  const volume = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: '100', step: '5', id: 'volume' });
  const loud = document.createElement('output');
  const volumeRow = label('Volume ', volume, loud);
  volumeRow.className = 'loud';
  volume.oninput = () => changeEffects({ volume: +volume.value / 100, muted: false });
  volume.onchange = () => cue('switch');

  const detail = Object.assign(document.createElement('select'), { id: 'fx-detail' });
  for (const [value, text] of [['auto', 'Automatic'], ['full', 'Full'], ['light', 'Light'], ['off', 'Off']]) detail.add(new Option(text, value));
  detail.onchange = () => changeEffects({ detail: detail.value as Effects['detail'] });

  const tick = (id: string, key: 'calmMotion' | 'ticks' | 'autoReplay', text: string) => {
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', id });
    box.onchange = () => changeEffects({ [key]: box.checked });
    const l = label('', box, ` ${text}`);
    l.className = 'tick';
    return { box, key, label: l };
  };
  const ticks = [
    tick('calm-motion', 'calmMotion', 'Keep the camera still'), tick('auto-replay', 'autoReplay', 'Replay each burst in slow motion'),
    tick('ticks', 'ticks', 'Click with the chain reading while drawing'),
  ];
  fields.append(volumeRow, label('Effects ', detail), ...ticks.map((t) => t.label));
  slot.append(fields);

  const soft = document.getElementById('soft') as HTMLInputElement;
  soft.onchange = () => changeEffects({ calmLight: soft.checked });
  const button = document.getElementById('sound') as HTMLButtonElement;
  button.hidden = false;
  button.onclick = () => { changeEffects({ muted: !effects().muted, ...(effects().volume ? {} : { volume: 0.7 }) }); cue('switch'); };

  const show = (now: Readonly<Effects>) => {
    volume.value = String(Math.round(now.volume * 100));
    volume.setAttribute('aria-valuetext', `${volume.value}%`);
    loud.textContent = now.muted ? 'Off' : `${volume.value}%`;
    detail.value = now.detail;
    soft.checked = now.calmLight;
    for (const t of ticks) t.box.checked = now[t.key];
    const on = !now.muted && now.volume > 0;
    button.setAttribute('aria-pressed', String(on));
    button.title = on ? 'Turn sound off' : 'Turn sound on';
  };
  show(effects());
  onEffects(show);

  const ticker = new Ticker();
  game.on('rest', ({ chain }) => ticker.read(chain));
  game.on('count', ({ left }) => { ticker.stop(); cue(left <= 1 ? 'go' : 'beep'); });
  game.on('fired', () => ticker.stop());
}
