# The control room

`index.html` is one console. Only the side bays scroll, never the page, and it must fit 1366 by 768.

| Place | What goes there |
|---|---|
| `header .places` | Missions / Sandbox, added by `src/missions/start.ts` |
| `#rooms` | Doors to other rooms (`data-room="range"`, `data-room="museum"`). Hidden until something wires them and clears `hidden` |
| `.files`, `.utilities` | Buttons for designs, and for the shot log, sound and settings. `#sound` is hidden until something wires it |
| `.mission` | The mission card, a 250 pixel bay left of the board |
| `.screen` | The board. `.marks`, `#countdown` and `#replay` lie over it. `#replay` sits on the bottom edge, and is hidden while empty |
| `.desk` | Fire, Pause and the switches. Extra buttons go in `#desk-slot`, which has room for about 90 pixels |
| `.bench` | The right bay while drawing: palette, tool options, bench meters |
| `.readings` | The right bay from the countdown on: dials, chart recorder, event lamps, short report |
| `#settings` | Settings. Other parts add their fields to `#settings-slot`, using `.fields` for a two-column grid |

## Modes

`body[data-mode]` is `design`, `counting`, `shot`, `done` or `checking`. A press of Fire goes through `counting` unless the countdown is off. `body[data-lights]` is `on` or `off`, and by default the room dims from the countdown to the end of the shot.

## Colours

Use the names in `src/style.css`, not fixed colours: `--ground`, `--panel`, `--wall`, `--edge`, `--ink`, `--quiet`, `--accent` for words that stand out, `--good`, `--bad`, and `--lamp` for something lit. They change when the lights dim. Anything on a dark surface, such as a screen or a full-window scene, takes the class `dark`, which sets the same names for dark.

`--paper` with `--paper-ink` and `font-family: var(--type)` make typed paper.

## Events

`src/game.ts` lists them. A shot sends `count` (each beat), `fired`, `readings` (in batches), then `shot`. `cleared` comes when a count is held, a shot is stopped, or the player goes back to the board.

## Rooms and first visits

While a 3D room is open the board stands still and is quiet, and a countdown is called off. `setUpRooms` tells `src/main.ts` when the player leaves and comes back.

`src/welcome.ts` greets somebody who has no progress, no design and no shared link. Everything else that opens by itself should wait for a press.

A mission's goals can name words in `avoid`. Reports and warnings that use one of them, or a material the mission has not issued, are left out.
