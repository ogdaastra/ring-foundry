// Checks what only shows when the parts meet: the first visit, a small laptop screen, advice that
// fits the mission, the 3D rooms over a running shot, and the end of the story.
import { serve } from './serve.mjs';

const { browser, url, check, watch, end } = await serve();
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.
/** What an 800 pixel high laptop screen has left inside the browser at 150%. */
const viewport = { width: 1280, height: 680 };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const settled = (page) => page.waitForFunction(() => /grows above|start early/.test(document.getElementById('rest-note').textContent), null, { timeout: 60_000 });
const mode = (page, m) => page.waitForFunction((x) => document.body.dataset.mode === x, m, { timeout: 120_000 });
/** Chrome grumbles about reading a WebGL picture back on the software graphics device. It means nothing here. */
const real = (problems) => problems.filter((p) => !/GPU stall/.test(p));
const steady = (page) => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth && document.querySelector('header').offsetHeight < 60);
const seen = (page, name) => button(page, name).evaluate((b) => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; });

async function firstVisit() {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  const look = async (name) => { if (shots) await page.screenshot({ path: `${shots}/whole-${name}.png` }); };
  await page.goto(`${url}#blind`);
  await page.locator('.welcome').waitFor();
  check('a first visit starts with a welcome', await page.locator('dialog[open]').count() === 1);
  await look('welcome');
  await page.keyboard.press('Escape');
  await settled(page);
  check('closing it leaves the sandbox', await page.locator('.mission').isHidden() && await steady(page));
  await page.reload();
  await settled(page);
  check('it does not come back', await page.locator('.welcome').count() === 0);

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator('.welcome').getByRole('button', { name: /^Start the missions/ }).click();
  await button(page, 'Put it in the file').click();
  await settled(page);
  check('it leads into the first mission', await page.locator('.mission h2').innerText() === '1. Chain');
  check('nothing complains about what the mission asks for', await page.locator('#checks li').count() === 0);
  check('the hint is in sight on a small laptop', await steady(page) && await seen(page, 'Hint'));
  await page.selectOption('#count', 'off');
  await page.selectOption('#speed', '6');
  await page.click('#fire');
  await mode(page, 'done');
  check('advice keeps to the rules of the mission', /Press Hint/.test(await page.locator('#report').innerText()));
  await look('mission');
  await page.locator('.picks button').nth(1).click();
  await settled(page);
  check('other missions keep their warnings', !await page.locator('#checks').getByText('no charge').isVisible());
  check('no page errors on a first visit', problems.length === 0, problems.join('; '));
  await context.close();
}

async function rooms() {
  const page = await (await browser.newContext({ viewport: { width: 700, height: 480 } })).newPage();
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  await settled(page);
  await page.evaluate(() => { window.rows = 0; window.ringFoundry.game.on('readings', (r) => { window.rows += r.length; }); });
  const door = (which) => page.evaluate((w) => document.querySelector(`#rooms [data-room=${w}]`).click(), which);
  await page.click('#fire');
  await mode(page, 'counting');
  await door('museum');
  await page.locator('.room3d').waitFor();
  check('leaving during a countdown calls it off', await page.evaluate(() => document.body.dataset.mode) === 'design');
  await button(page, 'Back to the board').click();
  await settled(page);
  await page.selectOption('#count', 'off');
  await page.click('#fire');
  await page.waitForFunction(() => window.rows > 20, null, { timeout: 60_000 });
  await door('museum');
  await page.locator('.room3d').waitFor();
  await page.waitForTimeout(1000); // Steps already sent to the graphics card still land.
  const before = await page.evaluate(() => window.rows);
  await page.waitForTimeout(1500);
  check('a shot waits while the player is in the museum', await page.evaluate(() => window.rows) === before && await page.evaluate(() => document.body.dataset.mode) === 'shot', `${before} readings`);
  await button(page, 'Back to the board').click();
  await page.selectOption('#speed', '6');
  await mode(page, 'done');
  check('and carries on afterwards', await page.evaluate(() => window.rows) > before);
  check('no page errors around the rooms', !real(problems).length, real(problems).join('; '));
}

async function lastLetter() {
  const page = await (await browser.newContext({ viewport })).newPage();
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  await settled(page);
  await page.evaluate(() => {
    const best = Object.fromEntries(window.ringFoundry.MISSIONS.map((m) => [m.id, 1]));
    localStorage.setItem('ring-foundry-missions', JSON.stringify({ version: 1, open: null, best }));
  });
  await page.reload();
  await settled(page);
  await button(page, 'Case file').click();
  check('a finished campaign shows as finished', /Chief designer/.test(await page.locator('.standing').innerText()));
  await page.locator('.tabs button').nth(1).click();
  await page.locator('.letters button', { hasText: 'Your last day' }).click();
  if (shots) await page.screenshot({ path: `${shots}/whole-last-letter.png` });
  await button(page, 'Walk round the museum').click();
  await page.locator('.room3d').waitFor();
  check('the last letter opens the museum', await page.locator('dialog[open]').count() === 1);
  await button(page, 'Back to the board').click();
  check('and the board is there afterwards', await page.locator('dialog[open]').count() === 0);
  check('no page errors at the end of the story', !real(problems).length, real(problems).join('; '));
}

await Promise.all([firstVisit, rooms, lastLetter].map((part) => part().catch((error) => check(`${part.name} ran to the end`, false, error.stack))));
await end();
