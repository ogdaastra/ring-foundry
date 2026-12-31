# Ring Foundry

A browser puzzle game about layered rings. You stack materials around a core, set off the charge, and see whether the squeeze arrives evenly enough to start a chain reaction.

This is the first stage: a simulation test. It proves the simulation is quick, repeatable and gives different designs different results. Missions, free drawing and saves come later.

**The materials and physics are invented.** Every number is unitless and tuned to make good puzzles. Nothing here describes a real material or device.

## Run it

```
npm install
npm run dev
```

You need a browser with WebGPU, such as a current Chrome, Edge or Safari on a computer.

## Check it

| Command | What it checks |
|---|---|
| `npm test` | Board layout, burn timing and shot reports |
| `npm run build` | Types, then one self-contained page in `dist/` |
| `npm run test:gpu` | Real shots in Chrome on the software graphics device. Build first |

The page also has a **Speed check**. It fires the current design ten times on your own graphics card, then shows the timing and whether all ten matched.

## How it works

Materials become particles that move through a 256 by 256 grid (a method called MLS-MPM). A 128 by 128 grid carries the chain reaction. All of it runs on the graphics card.

- `src/sim/materials.ts` holds the invented constants. Start here to change how the game feels.
- `src/sim/board.ts` turns a design into cells, burn times and particles.
- `src/sim/shaders.ts` is the simulation itself.
- `src/sim/sim.ts` runs it and reads the results back.
- `src/report.ts` explains each shot in plain words.

Every shot uses the same steps whatever the playback speed. Sums over particles use whole numbers, so repeats on one device match exactly. Different graphics cards can still differ slightly.
