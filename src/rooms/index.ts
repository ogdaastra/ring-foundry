import './rooms.css';
import type { Game } from '../game';
import { ShotLog } from './log';

/** `away` hears when the player leaves the board for a room, and when they come back.
 * Only the wiring loads with the page. The scenes and three.js run when a door is first opened. */
export function setUpRooms(game: Game, away: (gone: boolean) => void) {
  let storage: Storage | null = null;
  try { storage = window.localStorage; } catch { /* Blocked: the shots then last until the page closes. */ }
  const log = new ShotLog(storage);
  game.on('shot', (shot) => { log.add(shot); });

  let busy = false;
  async function enter(which: 'range' | 'museum') {
    if (busy || document.querySelector('.room3d')) return;
    busy = true;
    try {
      if (which === 'range') (await import('./range/range')).openRange(log);
      else (await import('./museum/museum')).openMuseum(log, game);
      // The board is out of sight now, so it must not go on moving or making noise.
      away(true);
      document.querySelector('.room3d')?.addEventListener('close', () => away(false));
    } finally { busy = false; }
  }
  const openRange = () => enter('range');
  const openMuseum = () => enter('museum');

  // Listening on the page lets other parts add doors at any time.
  document.addEventListener('click', (e) => {
    const door = (e.target as Element).closest?.<HTMLElement>('[data-room]');
    if (door?.dataset.room === 'range' || door?.dataset.room === 'museum') enter(door.dataset.room).catch(console.error);
  });
  const doors = document.getElementById('rooms');
  if (doors) doors.hidden = false;
  return { openRange, openMuseum };
}
