# Ring Foundry

A browser puzzle game about layered rings. You draw materials around a core, set off the charge, and see whether the squeeze arrives evenly enough to start a chain reaction.

It has 27 missions in six chapters, with a story, letters and citations. A new order comes every day, made without a server. There is a sandbox with a free drawing board, undo, autosave and links that share a design. There is also a 3D test range that replays each shot in the desert, and a museum to walk through.

It has 51 materials. Twelve are cores and fuels that sleep until light, current, sound, warmth, damp or spores wake them. Another 24 bend, crack, burn, grow, rust, carry current, pull and shine, and act on each other through invented rules described in [docs/deep.md](docs/deep.md).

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
| `npm test` | Drawing tools, undo over 1,000 random edits, stored designs, mission goals, burn timing and shot reports |
| `npm run build` | Types, then one self-contained page in `dist/` |
| `npm run test:drawing` | Drawing, saving and firing on the real page in Chrome. Build first. Set `SHOTS` to a folder for screenshots |
| `npm run test:shapes` | Free shapes on the real page in Chrome: drawing by hand and corner by corner, wrapping, moving, spark trails, keys, firing and sharing. Build first |
| `npm run test:share` | Making and opening share links in Chrome, including broken and hostile ones. Build first |
| `npm run test:missions` | The missions in Chrome with the mouse: every solution of the first chapter is drawn exactly as `test:campaign` fires it, one mission is played from failing to its extra goal, and then the letters, case file, citations, orders and sandbox. Build first. Add part names to run only those, such as `-- drawing playing` |
| `npm run test:campaign` | Fires a solution for every mission that needs a shot, and for some orders, and judges them with the real goals. No browser or build needed. Add mission ids or order numbers to fire only those, or `1/3` for a third of them |
| `npm run test:hum` | The wax, clay, bell, echo, lens, hush, lantern and lodestone rules. No browser or build needed. Add check names to run only those |
| `npm run test:deep` | A promise for each of the 24 deep materials, such as glass shattering and salt carrying current once wet. No browser or build needed. Add check names to run only those |
| `npm run test:console` | The countdown, dials, lamps, chart, typed report and shot log in Chrome. Build first |
| `npm run test:wake` | What wakes each of the newer cores and fuels, and that they stay asleep without it. No browser or build needed. Add names to run only those |
| `npm run test:effects` | Replays land on exactly the same particles, sounds follow the shot, and the replay bar and settings work. Build first. Add `even`, `bells`, `page` or `deep` to run only those parts |
| `npm run test:rooms` | Visits the test range and the museum in Chrome after a real shot, with mouse and keyboard, and once without 3D. Build first. Add `range`, `views`, `museum`, `visits` or `glide` to run only those parts |
| `npm run test:whole` | What only shows when the parts meet: the first visit, a small laptop screen, advice that fits the mission, the 3D rooms over a running shot, and the end of the story. Build first. Add `firstVisit`, `rooms` or `lastLetter` to run only those parts |
| `npm run test:gpu` | Physics promises on real shots, such as repeats that match exactly. No browser or build needed |

The shot tests, `campaign`, `hum`, `deep`, `wake` and `gpu`, run on Mesa's software graphics device on Linux (`sudo apt install mesa-vulkan-drivers`) and on the graphics card elsewhere. They remember each result in `test/_shots`, and only fire a design again when the simulation, the design or the driver has changed. Set `FRESH=1` to fire everything again.

On GitHub the tests are spread over about 20 machines, and take a little over a minute in all. A change to the simulation or the missions takes a few minutes, because every design is fired again.

The page also has a **Speed check**. It fires the current design ten times on your own graphics card, then shows the timing and whether all ten matched.

## How it works

Materials become particles that move through a 256 by 256 grid (a method called MLS-MPM). A 128 by 128 grid carries the chain reaction. All of it runs on the graphics card.

- [docs/hum.md](docs/hum.md) explains the hum and the materials that change state.
- `src/sim/materials.ts` holds the invented constants. Start here to change how the game feels.
- `src/sim/tips.ts` holds a how-to tip for each material. The numbers in them came from firing shots, so check them again after changing the constants.
- `src/design.ts` defines a design and how it is stored. [docs/design-format.md](docs/design-format.md) describes the format.
- `src/draw/` is the drawing board. `strokes.ts` holds the tools as plain functions, `shapes.ts` the geometry behind free shapes and the stamps, `piece.ts` what the Move tool picks up, `history.ts` is undo, and `editor.ts` handles the mouse, keyboard and canvas.
- `src/session.ts` and `src/store.ts` save the open design, in the browser's own database.
- `src/share/` makes share links and opens them. The whole design sits after the `#`, so no server ever receives it.
- `src/missions/` holds the campaign. [docs/missions.md](docs/missions.md) explains it and how to add a mission. After changing a material, run `npm run test:campaign` and `npm run test:missions`, because the targets may need to move.
- `src/game.ts` is what missions, the sandbox and share links use to show designs and hear about changes and shots.
- `src/sim/board.ts` turns a design into burn times and particles.
- `src/sim/shaders.ts` is the simulation itself.
- `src/sim/sim.ts` runs it and reads the results back.
- `src/console/` is the control room: countdown, dials, lamps, chart recorder, typed report and shot log. It listens to `src/game.ts` and never changes a shot. [docs/layout.md](docs/layout.md) says where things go on the page.
- `src/fx/` is how a shot looks and sounds. `air.ts` adds an invented gas that the materials push and heat, for shock waves, smoke and haze. `recorder.ts` keeps copies of the simulation, and replays by running the real steps again. `looks.ts` and `screen.ts` draw the light. `timeline.ts` turns readings into camera shake and sound, which `sound.ts` makes from noise and tones. `show.ts` ties them together. All of it only watches: it cannot change a score.
- `src/welcome.ts` is the first thing a new player sees.
- `src/report.ts` explains each shot in plain words.
- `src/rooms/` holds the two 3D rooms, drawn with three.js and WebGL. Their code only runs when a room is opened. `log.ts` remembers the newest shots and the best designs in this browser.
  - `range/` is the test range. `burst.ts` turns the measured shot into an invented burst, `plume.ts` works out the smoke, `shaders.ts` draws it and `land.ts` is the desert. Every picture depends only on the time, so a shot can be played slowly or backwards.
  - `museum/` is the museum. Unlike the rest of the game, the words in `exhibits.ts` are real history, and each exhibit names its sources. Keep them to history, with nothing on how weapons work. `models.ts` builds every object from simple shapes, so no 3D files need a licence.

Every shot uses the same steps whatever the playback speed. Sums over particles use whole numbers, so repeats on one device match exactly. Different graphics cards can still differ slightly.
