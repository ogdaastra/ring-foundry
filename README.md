# Ring Foundry

A browser puzzle game about layered rings. You draw materials around a core, set off the charge, and see whether the squeeze arrives evenly enough to start a chain reaction.

So far it has the simulation, a free drawing board with undo and autosave, and links that share a design. Missions come later.

**The materials and physics are invented.** Every number is unitless and tuned to make good puzzles. Nothing here describes a real material or device.

## Run it

```
npm install
npm run dev
```

Firing needs a browser with WebGPU, such as a current Chrome, Edge or Safari on a computer. Drawing works without it.

## Check it

| Command | What it checks |
|---|---|
| `npm test` | Drawing tools, undo over 1,000 random edits, stored designs, burn timing and shot reports |
| `npm run build` | Types, then one self-contained page in `dist/` |
| `npm run test:drawing` | Drawing, saving and firing on the real page in Chrome. Build first. Set `SHOTS` to a folder for screenshots |
| `npm run test:share` | Making and opening share links in Chrome, including broken and hostile ones. Build first |
| `npm run test:gpu` | Real shots in Chrome on the software graphics device. Build first |

The page also has a **Speed check**. It fires the current design ten times on your own graphics card, then shows the timing and whether all ten matched.

## How it works

Materials become particles that move through a 256 by 256 grid (a method called MLS-MPM). A 128 by 128 grid carries the chain reaction. All of it runs on the graphics card.

- `src/sim/materials.ts` holds the invented constants. Start here to change how the game feels.
- `src/design.ts` defines a design and how it is stored. [docs/design-format.md](docs/design-format.md) describes the format.
- `src/draw/` is the drawing board. `strokes.ts` holds the tools as plain functions, `history.ts` is undo, and `editor.ts` handles the mouse, keyboard and canvas.
- `src/session.ts` and `src/store.ts` save the open design, in the browser's own database.
- `src/share/` makes share links and opens them. The whole design sits after the `#`, so no server ever receives it.
- `src/game.ts` is what missions, the sandbox and share links use to show designs and hear about changes and shots.
- `src/sim/board.ts` turns a design into burn times and particles.
- `src/sim/shaders.ts` is the simulation itself.
- `src/sim/sim.ts` runs it and reads the results back.
- `src/report.ts` explains each shot in plain words.

Every shot uses the same steps whatever the playback speed. Sums over particles use whole numbers, so repeats on one device match exactly. Different graphics cards can still differ slightly.
