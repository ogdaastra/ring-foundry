import { BOARD, litBy, type Drawing } from '../sim/board';
import { usesDeep } from '../sim/deep';
import { MAT, type MaterialName } from '../sim/materials';

/** Cells that are not part of any two by two block of their own material. */
export function thinCells(cells: Uint8Array): number {
  const block = (x: number, y: number, id: number) =>
    cells[y * BOARD + x] === id && cells[y * BOARD + x + 1] === id && cells[(y + 1) * BOARD + x] === id && cells[(y + 1) * BOARD + x + 1] === id;
  let thin = 0;
  for (let y = 1; y < BOARD - 1; y++) {
    for (let x = 1; x < BOARD - 1; x++) {
      const id = cells[y * BOARD + x];
      if (id && !block(x, y, id) && !block(x - 1, y, id) && !block(x, y - 1, id) && !block(x - 1, y - 1, id)) thin++;
    }
  }
  return thin;
}

/** What is missing or likely to go wrong, most important first. */
export function checkDrawing({ cells, sparks }: Drawing): string[] {
  if (!cells.some((id) => id)) return [];
  const out: string[] = [];
  const lantern = cells.includes(MAT.lantern);
  const has = (...names: MaterialName[]) => names.some((n) => cells.includes(MAT[n]));
  // Plenty happens without core or charge once the deep materials are out.
  const deep = usesDeep({ cells });
  if (has('jar') && !has('stake')) out.push('There is no stake, so the current has nowhere to go.');
  if (has('coil', 'filament', 'fuse') && !has('jar', 'suncloth')) out.push('Nothing pours out current. Add a jar.');
  if (has('storm', 'thunder') && !has('jar', 'suncloth')) out.push('Storm core and thunder fuel need current. Add a jar.');
  if (has('dawn', 'gleam') && !has('filament', 'coal', 'tar', 'tinder', 'lantern')) out.push('It is dark, so dawn core and gleam fuel will sleep. Add a light, such as a filament.');
  if (has('choir', 'hymn') && !has('bell')) out.push('It is silent, so choir core and hymn fuel will sleep. Add a bell.');
  if (has('bloom') && !has('puffball', 'moss')) out.push('Nothing gives off spores to wake the bloom core. Add a puffball.');
  if (has('fog') && !has('water', 'ice', 'chalk')) out.push('The air is dry, so fog fuel will not light. Add water or ice.');
  // Bells and lanterns are worth firing on their own.
  if (!deep && !cells.includes(MAT.core) && !lantern && !cells.includes(MAT.bell)) out.push('There is no core, so nothing can react.');
  if (lantern && !cells.includes(MAT.bell)) out.push('There is no bell, so the lantern will stay dark.');
  if (!cells.includes(MAT.charge)) {
    if (!deep && !cells.includes(MAT.lode)) out.push('There is no charge, so nothing will push.');
  } else {
    const idle = sparks.filter((s) => !litBy(s, cells).length).length;
    if (idle === sparks.length) out.push('No spark touches the charge, so it will not burn. Use the Spark tool.');
    else if (idle) out.push(`${idle} ${idle === 1 ? 'spark is' : 'sparks are'} not touching charge.`);
  }
  if (thinCells(cells) > 12) out.push('Some layers are one cell thick, which may be too thin to do much.');
  return out;
}
