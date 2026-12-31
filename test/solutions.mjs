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
    const id = MAT[a[0]]; // 'void' clears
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

/** Rings from the centre outward as [material, thickness], with sparks just inside the edge of the charge. */
export function rings(sparks, ...layers) {
  const moves = [];
  let edge = 0;
  let charge = 0;
  for (const [material, thickness] of layers) {
    if (material !== 'void') moves.push(['ring', material, edge, edge + thickness]);
    edge += thickness;
    if (material === 'charge') charge = Math.min(edge, 92);
  }
  return [...moves, ['sparks', sparks, charge - 1.5]];
}

/** The same, drawn as discs around another point. */
function discs(x, sparks, ...layers) {
  let edge = layers.reduce((n, [, thickness]) => n + thickness, 0);
  const at = edge - 1.5;
  const moves = [];
  for (const [material, thickness] of [...layers].reverse()) { moves.push(['disc', material, x, 0, edge]); edge -= thickness; }
  for (let i = 0; i < sparks; i++) {
    const a = (i / sparks) * Math.PI * 2 - Math.PI / 2;
    moves.push(['spark', x + Math.cos(a) * at, Math.sin(a) * at]);
  }
  return moves;
}

const kane = [['void', 7], ['core', 7], ['mirror', 5], ['shell', 6], ['charge', 45]];

/**
 * For each mission after the first chapter, a design like the one its hint describes, and one that
 * also meets the extra goal. test/missions.mjs plays the first chapter with the mouse.
 */
export const SOLUTIONS = {
  bill: {
    pass: rings(8, ['core', 10], ['mirror', 5], ['shell', 4], ['charge', 25]),
    extra: rings(8, ['core', 10], ['mirror', 6], ['shell', 4], ['charge', 18]),
  },
  sparks: {
    pass: rings(3, ['core', 10], ['mirror', 5], ['shell', 5], ['charge', 32]),
    extra: rings(2, ['core', 10], ['mirror', 5], ['shell', 6], ['charge', 68]),
  },
  pipe: {
    pass: discs(-40, 16, ['core', 12], ['shell', 6], ['charge', 30]),
    extra: discs(-40, 16, ['core', 10], ['mirror', 5], ['shell', 5], ['charge', 30]),
  },
  light: {
    pass: rings(16, ['core', 11], ['mirror', 5], ['foam', 4], ['charge', 24]),
    extra: rings(16, ['core', 11], ['mirror', 6], ['foam', 5], ['charge', 22]),
  },
  hollow: {
    pass: rings(16, ['void', 5], ['core', 8], ['mirror', 5], ['shell', 5], ['charge', 42]),
    extra: rings(16, ['void', 7], ['core', 7], ['mirror', 5], ['shell', 5], ['charge', 42]),
  },
  asleep: {
    pass: rings(24, ['void', 4], ['core', 6], ['mirror', 5], ['shell', 5], ['charge', 60]),
    extra: rings(24, ['void', 8], ['core', 5], ['mirror', 5], ['shell', 6], ['charge', 60]),
  },
  heart: {
    pass: rings(16, ['fuel', 5], ['core', 7], ['mirror', 5], ['shell', 5], ['charge', 34]),
    extra: rings(16, ['fuel', 5], ['core', 8], ['mirror', 5], ['shell', 5], ['charge', 45]),
  },
  number: {
    pass: rings(16, ['core', 10], ['mirror', 5], ['shell', 5], ['charge', 24]),
    extra: rings(16, ['core', 10], ['mirror', 5], ['shell', 5], ['charge', 25]),
  },
  sponge: {
    pass: rings(16, ['core', 12], ['shell', 6], ['sponge', 5], ['charge', 32]),
    extra: rings(16, ['core', 12], ['shell', 6], ['sponge', 5], ['charge', 36]),
  },
  race: {
    pass: rings(24, ['core', 10], ['mirror', 5], ['fuel', 6], ['shell', 6], ['charge', 50]),
    extra: rings(24, ['core', 10], ['mirror', 5], ['fuel', 8], ['shell', 6], ['charge', 50]),
  },
  half: {
    pass: rings(16, ...kane),
    extra: rings(16, ...kane),
  },
  last: {
    pass: rings(24, ['core', 10], ['mirror', 5], ['fuel', 8], ['shell', 6], ['charge', 50]),
    extra: rings(24, ['void', 5], ['core', 9], ['fuel', 10], ['mirror', 5], ['shell', 6], ['charge', 50]),
  },
  open: {
    pass: rings(16, ['sponge', 3], ['core', 10], ['sponge', 3], ['shell', 5], ['charge', 50]),
    extra: rings(16, ['sponge', 3], ['core', 10], ['sponge', 3], ['shell', 5], ['charge', 45]),
  },
};
