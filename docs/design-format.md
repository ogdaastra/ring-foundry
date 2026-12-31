# How a design is stored

Saves use this format now. Missions, sandbox and share links should use it too. `toFile` and `fromFile` in `src/design.ts` write and read it.

```json
{
  "format": "ring-foundry-design",
  "version": 1,
  "name": "Even squeeze",
  "seed": 1,
  "cells": "AICBAgEDAGUHAQCX_gE",
  "sparks": [[2048, 1272]]
}
```

| Field | Meaning |
|---|---|
| `format`, `version` | Always check both. `fromFile` refuses anything it does not know |
| `name` | Up to 60 characters |
| `seed` | Whole number that sets the tiny scatter of particles. The same drawing and seed always build the same particles |
| `cells` | The 256 by 256 board, packed as described below |
| `sparks` | Up to 64 positions as `[x, y]`, in sixteenths of a cell from the top left corner. Divide by 16 to get cells |
| `deep` | Only there, as `true`, when the design asks for the deep rules in `docs/deep.md`. Pages from before it existed ignore it |

## Cells

The board is read row by row from the top left. Each run of equal cells becomes:

1. one byte for the material id
2. the length of the run, seven bits a byte with the lowest bits first. Every byte except the last has its top bit set

The bytes are then written as base64url with no padding. The runs must add up to exactly 65,536 cells.

| Id | Material | Id | Material |
|---|---|---|---|
| 0 | Empty | 4 | Charge |
| 1 | Core | 5 | Fuel |
| 2 | Shell | 6 | Sponge |
| 3 | Mirror | 7 | Foam |
| 8 | Wax | 12 | Lens |
| 9 | Clay | 13 | Hush |
| 10 | Bell | 14 | Lantern |
| 11 | Echo | 15 | Lodestone |
| 16 | Glass | 28 | Tinder |
| 17 | Iron | 29 | Vinegar |
| 18 | Rubber | 30 | Chalk |
| 19 | Brick | 31 | Copper |
| 20 | Ice | 32 | Jar |
| 21 | Water | 33 | Filament |
| 22 | Salt | 34 | Stake |
| 23 | Moss | 35 | Coil |
| 24 | Puffball | 36 | Magnet |
| 25 | Yeast | 37 | Fuse |
| 26 | Coal | 38 | Suncloth |
| 27 | Tar | 39 | Witness |
| 40 | Ember core | 46 | Bloom core |
| 41 | Frost core | 47 | Fog fuel |
| 42 | Dawn core | 48 | Gleam fuel |
| 43 | Storm core | 49 | Thunder fuel |
| 44 | Choir core | 50 | Hymn fuel |
| 45 | Crystal core | 51 | Smoulder fuel |

Material may sit anywhere in the middle 200 by 200 cells, which is the part of the board that shows. `fromFile` empties any cell outside that. Until December 2026 the limit was a circle 92 cells from the centre, so an older copy of the game trims the corners of a newer design.

## Rules for changing it

- Never renumber a material. Add new ones at the end.
- Any other change needs a new `version`, and `fromFile` must keep reading version 1. A test in `test/drawing.test.ts` fails if the packing changes by accident.
- Always read designs through `fromFile`. It checks everything, which matters once designs arrive in links.

## Notes for later work

- **Share links** are the page's address, then `#d=`, then this JSON compressed with raw deflate and written as base64url. `src/share/link.ts` reads and writes them, and limits how far a link may unpack before `fromFile` checks it. The starters come to about 750 to 1,080 characters.
- **Missions:** a mission can keep its starting board as one of these files. `ringDesign` in `src/design.ts` builds one from a list of rings, as the starters do.
- **In memory** a design is a `Design`: a `Uint8Array` of cells, spark positions in cells, a name and a seed. Treat it as read-only. Every edit makes a new one, and undo depends on that.

## Where saves live

The browser's IndexedDB, in a database called `ring-foundry`:

| Store | Holds |
|---|---|
| `designs` | `{ id, rev, updated, file }`. `rev` goes up with each save. If two tabs edit one design, the later one is saved as a separate design |
| `shots` | `{ key, design, fired, score, file }`, the last 20 versions fired of each saved design |
| `settings` | `current`, the id of the open design |
