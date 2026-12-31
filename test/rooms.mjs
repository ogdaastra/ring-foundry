// Fires a real shot, then visits the test range and the museum with mouse and keyboard.
import { serve } from './serve.mjs';

const { browser, url, check, watch, end } = await serve();
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.
// Software graphics is slow, so the window is small and nothing glides.
const context = await browser.newContext({ viewport: { width: 900, height: 560 }, reducedMotion: 'reduce' });
context.setDefaultTimeout(60_000);
const look = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const range = (page) => page.evaluate(() => document.querySelector('.room3d').range.state());
const museum = (page) => page.evaluate(() => document.querySelector('.room3d').museum.state());
const inRange = (page) => page.waitForFunction(() => document.querySelector('.room3d')?.range);
const inMuseum = (page) => page.waitForFunction(() => document.querySelector('.room3d')?.museum?.state().calls);
const door = (page, name) => page.locator(`#rooms [data-room=${name}]`);

try {
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  check('no 3D before a room is opened', await page.evaluate(() => !window.__THREE__));

  await door(page, 'range').click();
  await inRange(page);
  check('the range opens before any shot', await page.locator('.room3d').isVisible());
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.room3d'));
  check('Escape goes back, to the same button', await door(page, 'range').evaluate((b) => b === document.activeElement));

  await page.waitForFunction(() => !document.getElementById('fire').disabled);
  await page.selectOption('#speed', '6');
  await page.click('#fire');
  await page.waitForFunction(() => document.body.dataset.mode === 'done', null, { timeout: 120_000 });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ring-foundry-rooms')));
  check('the shot is remembered', stored.length === 1 && stored[0].outcome.score > 0, `score ${stored[0]?.outcome.score}`);

  const before = await page.evaluate(() => document.getElementById('name').value + document.body.dataset.mode);
  await door(page, 'range').click();
  await inRange(page);
  const burst = await page.evaluate(() => document.querySelector('.room3d').range.burst());
  check('the range shows that shot', burst.size > 3.5 && burst.kind !== 'nothing', `${burst.kind}, size ${burst.size.toFixed(1)}`);
  await page.evaluate(() => document.querySelector('.room3d').range.jump(8));
  await page.waitForTimeout(1500);
  const at8 = await range(page);
  check('the cloud has risen after 8 seconds', at8.top > 20, JSON.stringify(at8));
  await look(page, 'range');
  for (const view of ['hill', 'kite', 'close', 'bunker']) {
    await page.click(`[data-view=${view}]`);
    check(`view ${view}`, (await range(page)).view === view);
    await page.waitForTimeout(600);
    await look(page, `range-${view}`);
  }
  await page.locator('.room3d canvas').first().focus();
  for (const key of ['b', 'z', 'Delete', '3']) await page.keyboard.press(key);
  check('keys stay in the room', await page.evaluate(() => document.getElementById('name').value + document.body.dataset.mode) === before);
  await page.click('.leave');
  await page.waitForFunction(() => !document.querySelector('.room3d'));

  await door(page, 'museum').click();
  await inMuseum(page);
  const hall = await museum(page);
  check('the museum opens in the lobby with the design inside', hall.room === 'lobby' && hall.designs === 1, JSON.stringify(hall));
  check('it stays light to draw', hall.calls < 320 && hall.triangles < 450_000);
  const blocked = await page.evaluate(() => document.querySelector('.room3d').museum.blocked());
  check('every exhibit can be reached', !blocked.length, blocked.join(' '));

  await page.locator('.room3d canvas').focus();
  await page.keyboard.down('w');
  await page.waitForFunction((z) => document.querySelector('.room3d').museum.state().z < z - 1, hall.z);
  await page.keyboard.up('w');
  check('W walks forward', true);
  const count = await page.locator('.museum-desk option').count() - 1;
  const seen = new Set();
  for (let i = 0; i < count; i++) {
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    seen.add((await museum(page)).reading);
    if (!await page.locator('.plaque .words h3').isVisible()) check('the plaque opens', false, String(i));
  }
  check('Next visits everything once', seen.size === count && !seen.has(null), `${seen.size} of ${count}`);
  check('Next keeps the focus', await page.evaluate(() => document.activeElement.textContent) === 'Next');
  await page.waitForTimeout(800);
  await look(page, 'museum-end');

  await page.keyboard.press('Escape');
  check('Escape closes the text first', (await museum(page)).reading === null && await page.locator('.plaque').isHidden());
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
  // The screenshots themselves cause this one.
  const real = problems.filter((p) => !/GPU stall due to ReadPixels/.test(p));
  check('no errors', !real.length, real.join(' | '));
  await page.close();

  // A walk with the glide on, across a doorway.
  const moving = await browser.newContext({ viewport: { width: 420, height: 420 } });
  const other = await moving.newPage();
  const trouble = watch(other);
  await other.goto(`${url}#blind`);
  await door(other, 'museum').click();
  await inMuseum(other);
  await other.selectOption('.museum-desk select', { index: 2 });
  await other.waitForFunction(() => document.querySelector('.room3d').museum.state().reading, null, { timeout: 90_000 });
  const there = await museum(other);
  check('choosing an exhibit walks there and opens it', there.room === 'standoff' && !there.walking, JSON.stringify(there));
  check('no errors on the walk', !trouble.length, trouble.join(' | '));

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
  check('without 3D the museum is a list', await flat.locator('.catalogue h4').count() === count - 1);
  await flat.click('.leave');
  await door(flat, 'range').click();
  check('without 3D the range says so', await flat.locator('.room3d p').first().isVisible(), (await flat.locator('.room3d').innerText()).replace(/\s+/g, ' ').slice(0, 160));
} catch (error) {
  check('the test ran to the end', false, error.stack);
}
await end();
