// Plays the missions on the real page with the mouse. Name some parts to run only those:
//   first    the first visit, and the first mission, which is passed without firing
//   drawing  every other solution of the first chapter comes out exactly as test/solutions.mjs has it, so
//            test/campaign.mjs can fire them all without a browser
//   playing  one mission from failing, through its hint, to its extra goal
//   letters  finishing the chapter, the letters, the case file and the citations
//   orders   the order of the day, and filling an order
//   sandbox  leaving, starting over, and links that arrive during a mission
import { serve } from './serve.mjs';
import { loadGame } from './shots.mjs';
import { SOLUTIONS, build } from './solutions.mjs';

const { browser, url, check, watch, parts } = await serve();
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.

/** Opens the game on the missions, with some already finished. */
async function open(best) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const problems = watch(page);
  // #blind runs everything except showing the shot, which headless Chrome cannot do.
  await page.goto(`${url}#blind`);
  const look = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const button = (name) => page.getByRole('button', { name, exact: true });
  const goals = () => page.locator('.goals').first().locator('li').evaluateAll((all) => all.map((li) => li.className));
  const extra = () => page.locator('.goals').nth(1).locator('li').getAttribute('class');
  const values = () => page.locator('.goals li').evaluateAll((all) => all.map((li) => li.querySelector('output')?.textContent ?? '').join(' '));
  const passed = async () => (await goals()).every((c) => c === 'met') && await page.getByText('Mission done').isVisible();
  /** The first visit to a chapter opens its letter. */
  const fileLetter = async () => { const b = button('Put it in the file'); if (await b.isVisible()) await b.click(); };
  /** Waits until the simulation has read the drawing at rest. */
  const settled = () => page.waitForFunction(() => /grows above|start early/.test(document.getElementById('rest-note').textContent));
  const drag = async (material, tool, from, to) => {
    await page.locator('#palette').getByRole('button', { name: material, exact: true }).click();
    await page.locator('#tools').getByRole('button', { name: tool, exact: true }).click();
    const box = await page.locator('#draft').boundingBox();
    const at = ([x, y]) => [box.x + ((x + 100) / 200) * box.width, box.y + ((y + 100) / 200) * box.height];
    await page.mouse.move(...at(from));
    await page.mouse.down();
    await page.mouse.move(...at(to), { steps: 4 });
    await page.mouse.up();
  };
  const ring = (material, from, to) => drag(material, 'Ring', [from, 0], [to, 0]);
  const sparks = async (n) => {
    await page.locator('#tools').getByRole('button', { name: 'Spark', exact: true }).click();
    await page.selectOption('#spread-count', String(n));
    await button('Space evenly').click();
  };
  const fire = async () => {
    await page.waitForFunction(() => !document.getElementById('fire').disabled);
    await page.click('#fire');
    await page.waitForFunction(() => document.body.dataset.mode === 'done', null, { timeout: 120_000 });
  };
  const back = async () => { await page.click('#fire'); await settled(); };
  const go = async (n) => { await page.locator('.picks button').nth(n - 1).click(); await settled(); };
  const swatches = () => page.locator('#palette button:visible').allInnerTexts();
  const fits = () => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth);

  const done = () => check('no page errors', problems.length === 0, problems.join('; '));
  const board = () => page.evaluate(() => window.ringFoundry.toFile(window.ringFoundry.game.design()));
  if (best) {
    await page.waitForFunction(() => document.getElementById('name').value);
    await page.evaluate((best) => {
      localStorage.setItem('ring-foundry-missions', JSON.stringify({ version: 1, open: 'chain', best }));
      localStorage.setItem('ring-foundry-file', JSON.stringify({ version: 1, citations: {}, read: ['welcome'], everyChapter: false }));
    }, best);
    await page.reload();
    await settled();
    await page.selectOption('#speed', '6');
  }
  return { page, look, button, goals, extra, values, passed, fileLetter, settled, drag, ring, sparks, fire, back, go, swatches, fits, done, board };
}

/** The first four missions finished with their extra goals. */
const FOUR = { chain: 1100, together: 0.8, mirror: 256, squeeze: 2.4 };
/** How the mouse draws each mission's hint, and then its extra goal. */
const MOUSE = {
  together: [async ({ page, drag }) => {
    await page.locator('#tools').getByRole('button', { name: 'Box', exact: true }).click();
    await page.selectOption('#mirror', '2');
    await drag('Core', 'Box', [4, -15], [8, 15]);
    await page.selectOption('#mirror', '1');
  }, async ({ ring, drag }) => {
    await ring('Shell', 22, 27);
    await ring('Core', 0, 22);
    await drag('Erase', 'Box', [-8, -22], [8, 22]);
  }],
  mirror: [async ({ ring }) => {
    await ring('Mirror', 12, 10);
    await ring('Mirror', 12, 15);
  }, async ({ ring, sparks }) => {
    await ring('Charge', 23, 68);
    await ring('Shell', 15, 23);
    await ring('Mirror', 10, 9);
    await sparks(16);
  }],
  squeeze: [({ sparks }) => sparks(8), async ({ ring, sparks }) => {
    await ring('Foam', 12, 20);
    await ring('Shell', 20, 24);
    await ring('Charge', 24, 52);
    await sparks(16);
  }],
  crate: [async ({ ring }) => {
    await ring('Core', 12, 13);
    await ring('Shell', 13, 19);
  }, async ({ page, drag, sparks }) => {
    await page.locator('#only').check();
    await drag('Charge', 'Box', [-36, -36], [36, 36]);
    await page.locator('#only').uncheck();
    await sparks(32);
  }],
};

async function first() {
  const t = await open();
  const { page, look, button, extra, values, passed, fileLetter, settled, ring, go, swatches, fits, board } = t;
  await page.waitForFunction(() => !document.getElementById('fire').disabled);
  check('a first visit opens the sandbox', await page.locator('.mission').isHidden() && await page.locator('#name').isVisible());
  await page.selectOption('#speed', '6');
  await button('Missions').click();
  check('the first mission comes with a letter', await page.locator('dialog.letter').isVisible());
  await fileLetter();
  await settled();
  check('missions begin with the first', await page.locator('.mission h2').innerText() === '1. Chain');

  check('the first mission only has the first materials', (await swatches()).join() === 'Core,Shell,Charge,Erase', (await swatches()).join());
  check('1 starts unfinished', !await passed(), await values());
  check('1 fits on a 1366 by 768 screen', await fits());
  await look('1');
  await button('Hint').click();
  check('the hint points at the board', await page.locator('.marks .ghost').count() === 1);
  check('1 fits with its hint', await fits());
  await ring('Core', 10, 21);
  await page.waitForFunction(() => document.querySelector('.result').childElementCount);
  check('1 passes at rest, without firing', await passed() && await extra() === 'unmet', await values());
  await look('1-done');
  await button('Undo').click();
  await ring('Core', 10, 19);
  await page.waitForFunction(() => document.querySelector('.result').childElementCount);
  check('1 has a reachable extra', await passed() && await extra() === 'met', await values());
  await page.reload();
  await settled();
  check('a reload comes back to the mission, its board and its best',
    await passed() && /Your best: [\d,]+/.test(await page.locator('.mission').innerText()) && await page.locator('.picks .done').count() === 1);
  await page.selectOption('#speed', '6');
  await button('Next: Together').click();
  await settled();
  check('next opens the second', await page.locator('.mission h2').innerText() === '2. Together');

  t.done();
}

async function drawing() {
  const { game } = await loadGame();
  const t = await open({ chain: 1100 });
  const { page, look, button, passed, settled, go, fits, board } = t;
  let n = 1;
  for (const [id, [solve, better]] of Object.entries(MOUSE)) {
    n++;
    await go(n);
    check(`${n} starts unfinished`, !await passed());
    await button('Hint').click();
    check(`${n} fits with its hint`, await fits());
    await look(`${n}-hint`);
    for (const [kind, draw] of [['pass', solve], ['extra', better]]) {
      await draw(t);
      const [drawn, wanted] = [await board(), game.toFile(build(game, SOLUTIONS[id][kind], game.MISSIONS.find((m) => m.id === id).start))];
      check(`${n} is drawn exactly as it is fired, ${kind}`, drawn.cells === wanted.cells && String(drawn.sparks) === String(wanted.sparks));
      await look(`${n}-${kind}`);
    }
    await settled();
    check(`${n} is not passed before firing`, !await passed());
  }
  t.done();
}

async function playing() {
  const t = await open(FOUR);
  const { look, button, extra, values, passed, settled, fire, back, go, fits } = t;
  await go(5);
  await fire();
  check('5 fails as it starts', !await passed(), await values());
  await look('5-failed');
  await back();
  await MOUSE.crate[0](t);
  await settled();
  check('5 is not passed before firing', !await passed());
  await fire();
  check('5 passes with its hint', await passed(), await values());
  check('5 fits when done', await fits());
  await look('5-done');
  await back();
  await MOUSE.crate[1](t);
  await fire();
  check('5 has a reachable extra', await passed() && await extra() === 'met', await values());
  t.done();
}

async function letters() {
  const t = await open(FOUR);
  const { page, look, button, fileLetter, settled, fire, go, swatches } = t;
  await go(5);
  await MOUSE.crate[0](t);
  await MOUSE.crate[1](t);
  await fire();
  check('finishing the chapter brings a letter and opens the next chapter', await page.getByRole('button', { name: /unread|Case file/ }).getAttribute('title') === '2 unread letters');
  await button('Read the letter from Tobias Wren').click();
  check('the letter opens', await page.locator('dialog.letter').getByText('The drawing cabinet').isVisible());
  await look('letter');
  await fileLetter();
  await button('Next: The bill').click();
  check('the next chapter starts with its own letter', await page.locator('dialog.letter').getByText('Regarding money').isVisible());
  await fileLetter();
  await settled();
  check('its missions have the next numbers', await page.locator('.mission h2').innerText() === '6. The bill' && (await page.locator('.picks button').allInnerTexts()).join() === '6,7,8,9,10');
  check('foam has been issued by now', (await swatches()).includes('Foam') && !(await swatches()).includes('Fuel'));
  await button('Case file').click();
  check('the case file counts five missions, all with the extra', /5 of \d+ missions done, 5 with the extra goal/.test(await page.locator('.standing').innerText()));
  check('a later chapter is still shut', await page.getByText('Opens after 3 missions in “The audit”.').isVisible());
  await look('casefile');
  await button('Citations').click();
  check('citations were earned on the way', await page.locator('.citations .got').count() >= 3, (await page.locator('.citations .got strong').allInnerTexts()).join(', '));
  await look('citations');
  t.done();
}

async function orders() {
  const t = await open(FOUR);
  const { page, look, button, ring, settled, fire, values, swatches } = t;
  await button('Case file').click();
  await button('Orders').click();
  await look('orders');
  await button('Take this order').click();
  await settled();
  check('the order of the day opens with every material', /^Order of/.test(await page.locator('.mission h2').innerText()) && (await swatches()).includes('Sponge'));
  await ring('Sponge', 60, 70);
  await settled();
  const mark = await page.evaluate(() => window.ringFoundry.toFile(window.ringFoundry.game.design()).cells);
  await look('order');
  await page.reload();
  await settled();
  check('a reload comes back to the order and its board', /^Order of/.test(await page.locator('.mission h2').innerText())
    && await page.evaluate(() => window.ringFoundry.toFile(window.ringFoundry.game.design()).cells) === mark);
  await page.selectOption('#speed', '6');
  await button('Case file').click();
  await button('Orders').click();
  await page.getByLabel(/^Order number/).fill('7');
  await button('Open this order').click();
  await settled();
  check('another order starts from its own board', await page.locator('.mission h2').innerText() === 'Order 7'
    && await page.evaluate(() => window.ringFoundry.toFile(window.ringFoundry.game.design()).cells) !== mark);
  // Fill it with the design it was built round.
  await page.evaluate(() => {
    const { ringDesign, editor, orderById } = window.ringFoundry;
    const { sparks, layers } = orderById('order-7').answer;
    const { cells, sparks: at } = ringDesign('x', sparks, layers);
    editor.apply({ cells, sparks: at });
  });
  await settled();
  await fire();
  check('an order can be filled', await page.getByText('Order filled').isVisible(), await values());
  await look('order-filled');
  t.done();
}

async function sandbox() {
  const t = await open(FOUR);
  const { page, look, button, fileLetter, settled, ring, go, swatches, board } = t;
  // Leaving, starting over and shared links.
  await go(3);
  await ring('Shell', 60, 70);
  await settled();
  const mine = await board();
  await button('Sandbox').click();
  await page.waitForFunction(() => document.querySelector('.mission').hidden);
  const found = new Set();
  for (const shelf of await page.locator('#shelves button').all()) { await shelf.click(); for (const name of await swatches()) found.add(name); }
  check('the sandbox has every material', found.size === await page.evaluate(() => Object.keys(window.ringFoundry.MATERIALS).length) + 1, `${found.size - 1} found`);
  check('the sandbox still has the player\'s own design', await page.locator('#name').inputValue() === 'Even squeeze' && (await board()).cells !== mine.cells);
  await button('Designs').click();
  await page.waitForSelector('[data-list=starters] li');
  check('mission boards stay out of the saved designs', !/Mission/.test(await page.locator('[data-list=mine]').innerText()));
  await button('Close').click();
  await page.reload();
  await page.waitForFunction(() => document.getElementById('name').value);
  check('a reload stays in the sandbox', await page.locator('.mission').isHidden());
  await button('Missions').click(); // Goes to the next one to do, which may be in another chapter.
  await fileLetter();
  await button('Case file').click();
  await page.locator('.missions button').nth(2).click();
  await settled();
  check('the mission kept its board', (await board()).cells === mine.cells);
  await button('Start over').click();
  check('starting over asks once more', (await board()).cells === mine.cells);
  await button('Lose my changes?').click();
  await page.waitForFunction((cells) => window.ringFoundry.toFile(window.ringFoundry.game.design()).cells !== cells, mine.cells);
  const fresh = await board();
  await page.reload();
  await settled();
  check('and then it stays that way', (await board()).cells === fresh.cells && await page.locator('.mission').isVisible());

  await button('Sandbox').click();
  await button('Share').click();
  await page.waitForFunction(() => document.getElementById('share-link').value);
  const link = await page.locator('#share-link').inputValue();
  await page.locator('#share-close').click();
  await button('Missions').click();
  await page.locator('.mission').waitFor();
  await page.evaluate((hash) => { location.hash = hash; }, new URL(link).hash);
  await page.waitForFunction(() => document.querySelector('.mission').hidden && !document.getElementById('shared').hidden);
  check('a link opened during a mission lands in the sandbox', true);

  await page.setViewportSize({ width: 800, height: 1000 });
  await button('Missions').click();
  check('a narrow screen does not scroll sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await look('narrow');
  t.done();
}

await parts({ first, drawing, playing, letters, orders, sandbox });
