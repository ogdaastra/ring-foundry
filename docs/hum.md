# The hum, and materials that change

Everything here is invented. The wave, the pull and the numbers were chosen because they make puzzles you can form a theory about and test.

A design with any material numbered 8 or higher runs a few more passes per step. Designs without them never do, so they behave exactly as they did before.

## The hum

Bells give off a wave called the hum. It is a plain ripple on a 128 by 128 grid.

- It travels at 4 cells per unit of time, and gets weaker as it spreads.
- All bells share one beat, so their ripples add up in some places and cancel in others. One full ripple is about 12.6 cells long.
- What it does next depends on what it meets. `slow` in `src/sim/materials.ts` bends it, or turns it back if it is large. `muffle` soaks it up, and what is soaked up becomes heat.
- The rim of the board swallows it.

## One rule for changing

A piece is stirred by its own heat and by the loudness around it. Once it is stirred past `at`, it starts to turn, and `rate` sets how fast.

| Material | Before | After | Turns when | Turns back |
|---|---|---|---|---|
| Wax | Thick, and turns the hum back | Runny, and lets it through | Warm or shaken. Melting takes in heat | As it cools |
| Clay | Soft, and lets the hum through | Hard, and turns the hum back | Shaken | Never |
| Bell | Silent | Humming | Squeezed suddenly | Fades slowly, or quickly when warm |
| Lantern | Dark, and soaks up chain particles | Lit, and lets them by | It fills while the hum is loud | Heat puts it out |
| Lodestone | Drawn to the balance point | Lets go | Warm or shaken | As it settles |

Echo, lens and hush never change. Echo turns the hum back but lets chain particles through. The hum crosses lens at two thirds of its speed. Hush soaks it up.

## Lodestone

Every piece is drawn to the balance point of all the lodestone that has not let go. Twice as far away means twice the pull, so pieces at different distances arrive together, after about 50 units of time.

## Heat

In these designs heat also passes between neighbours. `conduct` sets how readily each material takes part. Foam, lens and hush keep heat out, and wax, bell and lodestone carry it.

## Readings

Each step logs these next to the older ones, and they are 0 when the material is absent.

| Field | Meaning |
|---|---|
| `melted`, `set`, `released`, `ringing` | Share of the wax, clay, lodestone and bell that has turned, from 0 to 1 |
| `glow` | How full of light the lanterns are, from 0 to 1 |
| `heard` | Average loudness at the lanterns. They start to fill at about 0.3, and close to bells it can pass 5 |
| `hum` | Average loudness over the whole board, usually under 0.5 |

`ShotResult` adds `glow`, the value at the end, and `bestGlow`, the highest during the shot. A burst puts lanterns out, so goals should usually read `bestGlow`.
