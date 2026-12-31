# The deep rules

Everything here is invented and unitless. The rules were made up so that things on the board act on each other in ways you can work out and use. Nothing in them describes a real material or device.

A design uses these rules when it has any material numbered 16 or higher, or when its **Deep rules** box is ticked. Starters and new boards have it ticked. Missions, orders, and older saves and links do not, so they give exactly the same shots as before. The deep rules come on top of the ones in [hum.md](hum.md).

| File | What it holds |
|---|---|
| `src/sim/deep.ts` | One row for each material: what it feels, how it changes, what it gives off |
| `src/sim/deep-shaders.ts` | The passes that run those rows |

## Five things that spread

| What | How it moves | Who gives it | Who stops or takes it |
|---|---|---|---|
| Fumes: damp, sour and spores | Drift, spread out slowly, and get dragged by whatever moves | Ice, water, moss, puffballs, vinegar, chalk, fires | Salt drinks damp, chalk drinks sour, yeast drinks spores |
| Current | Runs from a jar to a stake through anything that carries it | Jar, lit suncloth | Gaps, dry salt, rust, a blown fuse |
| Pull | Fades with distance | Magnet, live coil | Heat stops a magnet |
| Light | Fades with distance | Glowing filament, fires, lit lanterns | Most solid things. Glass, ice and water let it through |
| Heat | Passes between neighbours | Fires, current, bending, bursts | Brick. Damp air cools things a little |

They live on the same 128 by 128 grid as the hum. Current, pull and light settle toward balance over a few steps, so a long wire takes a moment to come alive.

## Bodies

With these rules a layer can hold its shape. It has a stiffness, a grip against being pulled apart, and a limit. Squeezed hard, it flows much sooner. Past its limit it stays bent, which warms it, or it cracks for good. Cracked pieces lose their strength and carry less current. Heat softens iron, copper, shell, tar and others.

## Pieces

Every separate patch of one material is a piece. `src/sim/pieces.ts` puts pieces that touch or nearly touch on different layers of the grid, so each keeps its own motion. Pieces press on each other, slide past each other and come apart, and never pass through each other. There are four layers. When a board needs more, the pieces that share the least edge share a layer, and those stick together a little where they touch.

Charge that has burned becomes gas. While it is shut in it keeps making more push, up to a limit, and it cools only once it has room to spread. So a charge behind a loose piece in a channel throws it, and a charge in the open does not. A thin wall round a charge bursts, and then the push is gone.

A shot goes on while something solid is still on its way or while the chain is growing, for up to eight times the usual limit. Older rules always stop at 90. Shots in the sandbox run until Stop is pressed, unless Settings says otherwise. Replay and graphs then cover the first 30,000 steps.

## A chain for each piece

With the old rules one chain number covers the whole board, so once any core took off, every bit of core burned with it. With the deep rules each separate piece of core has its own chain and its own reaction level. Small bits lose too many chain particles to grow, so they stay quiet. Pieces close together lend each other a little. Pieces that touch become one, at the level of the livelier one, and pieces that break apart go their own ways.

The dial and the `chain` reading show the highest. When there is more than one piece, the design board lists each piece's resting chain.

## Cores and fuels that sleep

Core and fuel have twelve relatives. Each is awake or asleep, and something different on the board decides which. `role` in `src/sim/materials.ts` says how much a sleeping one can still do, and `wakes` in `src/sim/deep.ts` says what wakes it. The hum wakes choir and hymn, so theirs is in `turns`.

| Core | Awake when | What it costs you |
|---|---|---|
| Ember | Warm | Takes a long time to warm through |
| Frost | Cold | Its own heat sends it to sleep, so bursts stay small |
| Dawn | Lit | Light only reaches so far in, and solid things block it |
| Storm | Carrying current | Needs a whole circuit through it. Less energy in each cell |
| Choir | In a loud hum | Needs bells, and time for them to be heard |
| Crystal | Whole | Cracks are for good, so an uneven push ruins it |
| Bloom | In spores | Spores sink in slowly. Light, and low on energy |

| Fuel | Lights when | What it costs you |
|---|---|---|
| Fog | Damp and warm | Damp needs heat to make, and also cools things |
| Gleam | Lit and a little warm | Harder to light than fuel in the dark |
| Thunder | Current rushes through it | Goes off as soon as a jar reaches it, so it cannot wait |
| Hymn | The hum has been loud for a while | Soaks up the hum that others may need |
| Smoulder | Any flame touches it | Weak and slow, so use it for heat |

A sleeping core still makes a few chain particles, so a big piece can wait at a resting chain near 0.5 and pass 1 once it wakes. Nothing has to squeeze it. Readings of core and fuel used count every kind by the energy it holds, and the score adds them up the same way.

A shot with fuel and no core ends once the fuel has nearly stopped burning.

## One rule for changing

Every changing material adds up what it feels, each sense with its own weight, and turns once the total passes `at`. The senses are heat, damp, sour, spore, flow (current), chain, crack and light. A weight below zero holds it back, which is how damp keeps tinder from catching.

- `back` follows both ways: salt, filament, magnet, suncloth.
- `once` is used up: ice, water, iron, coal, tar, tinder, vinegar, chalk, copper, puffball, jar, fuse, witness.
- `grow` spreads and dies back when hot: moss, yeast.

Turning can give or take heat, swell the piece, and let fumes go. Those are felt by the neighbours, and that is where long chains of events come from. Nothing is scripted.

## Limits to keep

- What the core gives off never pushes on anything. The witness only notices that a chain went by.
- Charge still burns at one speed, from sparks only. Current does not light it.
- Cores and fuels wake from things on the board that this game made up rules for. None of them stands for a real material, and fuel never gives off chain particles.
- Numbers are chosen for play. Do not replace them with real ones.

## Readings

Shots with the deep rules add these to each step. Other shots leave them out.

| Field | Meaning |
|---|---|
| a material's own name, such as `ice` | Share of it that has turned, or that is awake for the newer cores and fuels, from 0 to 1 |
| `cracked` | Average crack in everything breakable |
| `light`, `flow` | Brightest light and strongest current anywhere |
| `damp`, `sour`, `spore` | Average fumes over the board |

## Checking

`npm run test:deep` plays a small set-up for each promise, and `npm run test:wake` does the same for the cores and fuels that sleep. Add names to run only some. After any change in `src/sim`, also compare the fingerprints of the six original starters, which must not move.
