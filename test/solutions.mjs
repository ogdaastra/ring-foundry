/**
 * Draws a design from a short list of moves, inside the page. Lengths are in cells from the centre.
 *   ['ring', material, from, to]          ['disc', material, x, y, radius]
 *   ['box', material, x, y, width, height]      ['into', ...move]  the same, on empty cells only
 *   ['sparks', count, distance]           ['spark', x, y]
 */
export function build(moves) {
  const { MAT, BOARD, fromFile, toFile, emptyDesign } = window.ringFoundry;
  const design = emptyDesign('Solution');
  const c = BOARD / 2;
  for (let move of moves) {
    const into = move[0] === 'into';
    if (into) move = move.slice(1);
    const [kind, ...a] = move;
    if (kind === 'spark') { design.sparks.push([c + a[0], c + a[1]]); continue; }
    if (kind === 'sparks') {
      for (let i = 0; i < a[0]; i++) {
        const angle = (i / a[0]) * Math.PI * 2 - Math.PI / 2;
        design.sparks.push([c + Math.cos(angle) * a[1], c + Math.sin(angle) * a[1]].map((v) => Math.round(v * 16) / 16));
      }
      continue;
    }
    const id = MAT[a[0]];
    design.cells.forEach((old, i) => {
      if (into && old) return;
      const x = (i % BOARD) + 0.5 - c;
      const y = Math.floor(i / BOARD) + 0.5 - c;
      const r = Math.hypot(x, y);
      const hit = kind === 'ring' ? r >= a[1] && r < a[2]
        : kind === 'disc' ? Math.hypot(x - a[1], y - a[2]) < a[3]
          : x >= a[1] && x < a[1] + a[3] && y >= a[2] && y < a[2] + a[4];
      if (hit) design.cells[i] = id;
    });
  }
  // The same round trip as saving, which also clears anything outside the board's circle.
  return fromFile(toFile(design));
}
