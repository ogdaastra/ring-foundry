/**
 * Draws a design from a short list of moves, on an empty board or on another design. Lengths are in cells from the centre.
 *   ['ring', material, from, to]          ['disc', material, x, y, radius]
 *   ['box', material, x, y, width, height]      ['into', ...move]  the same, on empty cells only
 *   ['oval', material]                   the wall of the whispering room
 *   ['sparks', count, distance]           ['spark', x, y]           ['spread', count]  as Space evenly does
 */
export function build({ MAT, BOARD, fromFile, toFile, emptyDesign, spreadSparks }, moves, from = emptyDesign('Solution')) {
  const design = { ...from, cells: from.cells.slice(), sparks: [...from.sparks] };
  const c = BOARD / 2;
  for (let move of moves) {
    const into = move[0] === 'into';
    if (into) move = move.slice(1);
    const [kind, ...a] = move;
    if (kind === 'spread') { design.sparks = spreadSparks(design, a[0]).sparks; continue; }
    if (kind === 'spark') { design.sparks.push([c + a[0], c + a[1]].map((v) => Math.round(v * 16) / 16)); continue; }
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
      const across = Math.hypot(x - 52, y) + Math.hypot(x + 52, y);
      const hit = kind === 'oval' ? across >= 162 && across < 172 : kind === 'ring' ? r >= a[1] && r < a[2]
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

/** Ring layers, then the same with one ring up to three cells thicker or thinner. */
export function* nudged(layers) {
  yield layers;
  for (const by of [1, -1, 2, -2, 3, -3]) {
    for (const ring of ['charge', 'mirror', 'shell', 'core']) {
      if (layers.some(([m, n]) => m === ring && n + by > 0)) yield layers.map(([m, n]) => (m === ring ? [m, n + by] : [m, n]));
    }
  }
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

/** A bell with a block of charge behind it, pointing right. */
const horn = (x, half = 6) => [['box', 'bell', x, -half, 6, 2 * half], ['box', 'charge', x - 12, -half, 12, 2 * half], ['spark', x - 10, 0]];
const corners = [[-26, -26], [26, -26], [-26, 26], [26, 26]].map(([x, y]) => ['disc', 'lantern', x, y, 4]);
const homes = (r) => [[-60, 0], [60, 0], [0, -36], [0, 36]].map(([x, y]) => ['disc', 'lode', x, y, r]);
const halves = (stone, gap) => [['ring', 'core', 0, 18], ['ring', 'lode', 18, 18 + stone], ['box', 'void', -gap / 2, -60, gap, 120]];
const room = (bell) => [['oval', 'echo'], ['disc', 'bell', -52, 0, bell], ['box', 'charge', -72, -8, 13, 16], ['disc', 'lantern', 52, 0, 5], ['spark', -70, 0]];

const kane = [['void', 7], ['core', 7], ['mirror', 5], ['shell', 6], ['charge', 45]];

const gapped = [['box', 'core', -8, -15, 4, 30], ['box', 'core', 4, -15, 4, 30]];
const mirrored = [['ring', 'mirror', 10, 15]];
const crated = [['ring', 'core', 12, 13], ['ring', 'shell', 13, 19]];

/**
 * For each mission that is fired, a design like the one its hint describes, and one that also meets
 * the extra goal. Those marked onStart are drawn over the mission's own board, and test/missions.mjs
 * checks that the mouse draws exactly these.
 */
export const SOLUTIONS = {
  together: {
    onStart: true,
    pass: gapped,
    extra: [...gapped, ['ring', 'shell', 22, 27], ['ring', 'core', 0, 22], ['box', 'void', -8, -22, 16, 44]],
  },
  mirror: {
    onStart: true,
    pass: mirrored,
    extra: [...mirrored, ['ring', 'charge', 23, 68], ['ring', 'shell', 15, 23], ['ring', 'mirror', 9, 10], ['spread', 16]],
  },
  squeeze: {
    onStart: true,
    pass: [['spread', 8]],
    extra: [['ring', 'foam', 12, 20], ['ring', 'shell', 20, 24], ['ring', 'charge', 24, 52], ['spread', 16]],
  },
  crate: {
    onStart: true,
    pass: crated,
    extra: [...crated, ['into', 'box', 'charge', -36, -36, 72, 72], ['spread', 32]],
  },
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
    pass: rings(16, ['fuel', 5], ['core', 8], ['mirror', 5], ['shell', 5], ['charge', 38]),
    extra: rings(16, ['fuel', 5], ['core', 8], ['mirror', 5], ['shell', 5], ['charge', 45]),
  },
  number: {
    pass: rings(16, ['core', 10], ['mirror', 5], ['shell', 5], ['charge', 25]),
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
  lamp: {
    pass: [['disc', 'lantern', 0, 0, 8], ...horn(-32)],
    extra: [['disc', 'lantern', 0, 0, 8], ...horn(-24)],
  },
  gallery: { pass: room(6), extra: room(5) },
  lens: {
    pass: [['disc', 'lantern', 0, 0, 8], ['disc', 'lens', -18, 0, 9], ...horn(-60)],
    extra: [['disc', 'lantern', 0, 0, 8], ['disc', 'lens', -24, 0, 14], ...horn(-60)],
  },
  hush: {
    pass: rings(16, ['lantern', 8], ['hush', 14], ['bell', 4], ['charge', 24]),
    extra: rings(16, ['lantern', 8], ['hush', 14], ['bell', 3], ['charge', 14]),
  },
  door: {
    pass: rings(16, ['lantern', 8], ['wax', 5], ['foam', 5], ['bell', 4], ['charge', 24]),
    extra: rings(16, ['lantern', 8], ['wax', 5], ['foam', 5], ['bell', 3], ['charge', 24]),
  },
  clay: {
    pass: rings(16, ['void', 12], ['clay', 7], ['bell', 3], ['charge', 24]),
    extra: rings(16, ['void', 12], ['clay', 7], ['bell', 2], ['charge', 24]),
  },
  home: {
    pass: [...homes(8), ['disc', 'bell', 0, 0, 7], ...corners],
    extra: [...homes(7), ['disc', 'bell', 0, 0, 7], ...corners],
  },
  pull: { pass: halves(10, 10), extra: halves(12, 10) },
  beacon: {
    pass: rings(16, ['core', 14], ['lantern', 3], ['shell', 6], ['bell', 2], ['charge', 38]),
    extra: rings(16, ['void', 6], ['core', 12], ['lantern', 3], ['mirror', 3], ['shell', 6], ['bell', 2], ['charge', 45]),
  },
  half: {
    pass: rings(16, ...kane),
    // Kane's seven sparks, and four on the left in place of nine.
    extra: rings(16, ...kane).slice(0, -1).concat([1, 2, 3, 4, 5, 6, 7, 9, 11, 13, 15].map((i) => {
      const a = (i / 16) * Math.PI * 2 - Math.PI / 2;
      return ['spark', Math.cos(a) * 68.5, Math.sin(a) * 68.5];
    })),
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

/** A shot that earns each citation that a shot can earn. */
export const CITED = {
  light: SOLUTIONS.bill.pass,
  hundred: SOLUTIONS.heart.extra,
  windows: SOLUTIONS.last.extra,
  match: rings(1, ['core', 10], ['mirror', 6], ['shell', 4], ['charge', 70]),
  vice: rings(24, ['core', 8], ['mirror', 6], ['shell', 4], ['charge', 66]),
  thrift: SOLUTIONS.bill.extra,
  plate: SOLUTIONS.hollow.extra,
  furnace: SOLUTIONS.race.extra,
  offcentre: SOLUTIONS.pipe.pass,
  sleeper: SOLUTIONS.open.pass,
  eager: rings(16, ['core', 16], ['shell', 8], ['charge', 40]),
  coreless: SOLUTIONS.hush.extra,
};
