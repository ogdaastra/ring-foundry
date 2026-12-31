// Visits the test range and the museum with mouse and keyboard, both after a real shot. Name some parts to run only those:
//   range    the test range, before and after a shot
//   views    its cameras, and keys that must not reach the board
//   museum   walking, the list of exhibits, and opening a design from the wall
//   visits   the Next button goes round every exhibit
//   glide    choosing an exhibit walks there, across a doorway, and both rooms without 3D
import { serve } from './serve.mjs';

const { browser, url, check, watch, quicker, parts } = await serve();
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.
// Software graphics is slow, so the window is small and nothing glides.
const small = async (width = 720, height = 480) => {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  context.setDefaultTimeout(60_000);
  return context.newPage();
};
const look = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const rangeNow = (page) => page.evaluate(() => document.querySelector('.room3d').range.state());
const museumNow = (page) => page.evaluate(() => document.querySelector('.room3d').museum.state());
const inRange = (page) => page.waitForFunction(() => document.querySelector('.room3d')?.range);
const inMuseum = (page) => page.waitForFunction(() => document.querySelector('.room3d')?.museum?.state().calls);
const door = (page, name) => page.locator(`#rooms [data-room=${name}]`);
/** Fires the first starter, and returns what the rooms remember of it. */
const fire = async (page) => {
  await page.waitForFunction(() => !document.getElementById('fire').disabled);
  await quicker(page);
  await page.selectOption('#speed', '6');
  await page.click('#fire');
  await page.waitForFunction(() => document.body.dataset.mode === 'done', null, { timeout: 120_000 });
  return page.evaluate(() => JSON.parse(localStorage.getItem('ring-foundry-rooms')));
};
/** The screenshots themselves cause the one that is left out. */
const quiet = (problems) => {
  const real = problems.filter((p) => !/GPU stall due to ReadPixels/.test(p));
  check('no errors', !real.length, real.join(' | '));
};

async function range() {
  const page = await small();
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  check('no 3D before a room is opened', await page.evaluate(() => !window.__THREE__));

  await door(page, 'range').click();
  await inRange(page);
  check('the range opens before any shot', await page.locator('.room3d').isVisible());
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.room3d'));
  check('Escape goes back, to the same button', await door(page, 'range').evaluate((b) => b === document.activeElement));

  const stored = await fire(page);
  check('the shot is remembered', stored.length === 1 && stored[0].outcome.score > 0, `score ${stored[0]?.outcome.score}`);

  await door(page, 'range').click();
  await inRange(page);
  const burst = await page.evaluate(() => document.querySelector('.room3d').range.burst());
  check('the range shows that shot', burst.size > 3.5 && burst.kind !== 'nothing', `${burst.kind}, size ${burst.size.toFixed(1)}`);
  await page.evaluate(() => document.querySelector('.room3d').range.jump(8));
  await page.waitForTimeout(1500);
  const at8 = await rangeNow(page);
  check('the cloud has risen after 8 seconds', at8.top > 20, JSON.stringify(at8));
  await look(page, 'range');
  quiet(problems);
}

async function views() {
  const page = await small(480, 360);
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  await page.waitForFunction(() => !document.getElementById('fire').disabled);
  const before = await page.evaluate(() => document.getElementById('name').value + document.body.dataset.mode);
  await door(page, 'range').click();
  await inRange(page);
  for (const view of ['hill', 'kite', 'close', 'bunker']) {
    await page.click(`[data-view=${view}]`);
    check(`view ${view}`, (await rangeNow(page)).view === view);
    await page.waitForTimeout(600);
    await look(page, `range-${view}`);
  }
  await page.locator('.room3d canvas').first().focus();
  for (const key of ['b', 'z', 'Delete', '3']) await page.keyboard.press(key);
  check('keys stay in the room', await page.evaluate(() => document.getElementById('name').value + document.body.dataset.mode) === before);
  await page.click('.leave');
  await page.waitForFunction(() => !document.querySelector('.room3d'));
  quiet(problems);
}

async function museum() {
  const page = await small();
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  const stored = await fire(page);
  await door(page, 'museum').click();
  await inMuseum(page);
  const hall = await museumNow(page);
  check('the museum opens in the lobby with the design inside', hall.room === 'lobby' && hall.designs === 1, JSON.stringify(hall));
  check('it stays light to draw', hall.calls < 320 && hall.triangles < 450_000);
  const blocked = await page.evaluate(() => document.querySelector('.room3d').museum.blocked());
  check('every exhibit can be reached', !blocked.length, blocked.join(' '));

  await page.locator('.room3d canvas').focus();
  await page.keyboard.down('w');
  await page.waitForFunction((z) => document.querySelector('.room3d').museum.state().z < z - 1, hall.z);
  await page.keyboard.up('w');
  check('W walks forward', true);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.locator('.plaque .words h3').waitFor();
  const count = await page.locator('.museum-desk option').count() - 1;

  await page.keyboard.press('Escape');
  check('Escape closes the text first', (await museumNow(page)).reading === null && await page.locator('.plaque').isHidden());
  await page.getByRole('button', { name: 'Read as a list' }).click();
  check('the list has every exhibit', await page.locator('.catalogue h4').count() === count - 1);
  const unsafe = await page.locator('.catalogue a').evaluateAll((all) => all.filter((a) => a.target !== '_blank' || !/noopener/.test(a.rel) || !a.href.startsWith('https:')).length);
  check('sources open safely in a new tab', unsafe === 0);
  await page.keyboard.press('Escape');
  check('Escape closes the list next', await page.locator('.catalogue').count() === 0 && await page.locator('.room3d').isVisible());

  await page.selectOption('.museum-desk select', { index: 1 });
  await page.getByRole('button', { name: 'Open on the board' }).click();
  await page.waitForFunction(() => !document.querySelector('.room3d'));
  check('a design opens on the board', (await page.locator('#name').inputValue()) === stored[0].name);
  quiet(problems);
}

async function visits() {
  const page = await small(320, 240);
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  await door(page, 'museum').click();
  await inMuseum(page);
  const count = await page.locator('.museum-desk option').count() - 1;
  const seen = new Set();
  for (let i = 0; i < count; i++) {
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    seen.add((await museumNow(page)).reading);
    if (!await page.locator('.plaque .words h3').isVisible()) check('the plaque opens', false, String(i));
  }
  check('Next visits everything once', seen.size === count && !seen.has(null), `${seen.size} of ${count}`);
  check('Next keeps the focus', await page.evaluate(() => document.activeElement.textContent) === 'Next');
  await page.waitForTimeout(800);
  await look(page, 'museum-end');
  quiet(problems);
}

async function glide() {
  const moving = await browser.newContext({ viewport: { width: 420, height: 420 } });
  const other = await moving.newPage();
  const trouble = watch(other);
  await other.goto(`${url}#blind`);
  await door(other, 'museum').click();
  await inMuseum(other);
  await other.selectOption('.museum-desk select', { index: 2 });
  await other.waitForFunction(() => document.querySelector('.room3d').museum.state().reading, null, { timeout: 90_000 });
  const there = await museumNow(other);
  check('choosing an exhibit walks there and opens it', there.room === 'standoff' && !there.walking, JSON.stringify(there));
  quiet(trouble);
  const count = await other.locator('.museum-desk option').count() - 1;
  await moving.close();

  // Without WebGL the history can still be read.
  const flat = await (await browser.newContext()).newPage();
  watch(flat);
  await flat.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : real.call(this, kind, ...rest); };
  });
  await flat.goto(`${url}#blind`);
  await door(flat, 'museum').click();
  await flat.locator('.catalogue h4').first().waitFor();
  check('without 3D the museum is a list', await flat.locator('.catalogue h4').count() === count);
  await flat.click('.leave');
  await door(flat, 'range').click();
  check('without 3D the range says so', await flat.locator('.room3d p').first().isVisible(), (await flat.locator('.room3d').innerText()).replace(/\s+/g, ' ').slice(0, 160));
}

await parts({ range, views, museum, visits, glide });
