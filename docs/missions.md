# The campaign

Everybody and everything in it is invented. The missions teach this game's own rules, and nothing in them describes a real device.

| File | What it holds |
|---|---|
| `campaign.ts` | The chapters in order, what opens when, what the stores have issued, and ranks |
| `chapter1.ts` to `chapter6.ts` | The missions |
| `kit.ts` | What a mission is made of, common goals, and helpers for starting boards |
| `facts.ts` | Everything a goal can measure, and the price list |
| `letters.ts`, `people.ts` | The story |
| `citations.ts` | Achievements |
| `orders.ts`, `orders-data.ts` | Orders made from a number, and the fired designs behind them |
| `start.ts`, `casefile.ts` | The mission card, and the case file window |
| `progress.ts` | What is kept in the browser |

## Rules worth keeping

- A goal looks only at the drawing and at what the simulation measured.
- A mission must fail as it starts. `test/solutions.mjs` needs a design that passes and one that meets the extra goal, and `npm run test:campaign` fires all three.
- Leave a little room between a target and the solution, because graphics cards differ slightly.
- Never change the `id` of a mission, because players' progress is kept under it. The order may change.
- A mission issues a new material with `issues`. The sandbox always has everything.

## What opens when

A chapter opens when all but two missions in the one before it are done. A tick in the case file opens every chapter. Finished missions never close again.

## Orders

`order(number)` builds a mission from a number between 0 and 9999. It picks a design from `orders-data.ts`, which the simulation really fired, and sets limits that this design meets. So every order can be filled. The order of the day turns the date into a number, so everybody gets the same one and no server is needed.

If a material changes, fire the designs again with `node test/orders.mjs`, which rewrites `orders-data.ts`. Graphics devices differ by a few percent, and the extra goal of an order asks for 98% of the score measured here, so on another device the archive's design may need a cell or three more of one ring.

## What the browser keeps

| Key | Contents |
|---|---|
| `ring-foundry-missions` | `best`: the best number for each finished mission or order. `open`: the one on the board |
| `ring-foundry-missions-board-<id>` | The player's board for a mission. All orders share the id `order` |
| `ring-foundry-file` | Citations with the time they were earned, letters that were read, and the tick that opens every chapter |
