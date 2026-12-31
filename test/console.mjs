// Works the console on the real page: countdown, dials, lamps, switches, chart, reports and the shot log.
import { serve } from './serve.mjs';

const { browser, url, check, watch, end } = await serve();
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  const text = (id) => page.locator(id).innerText();
  const look = async (name) => { if (shots) await page.screenshot({ path: `${shots}/console-${name}.png` }); };
  const mode = (m) => page.waitForFunction((x) => document.body.dataset.mode === x, m, { timeout: 120_000 });
  const lamp = (name) => page.locator('.lamp', { hasText: name }).getAttribute('data-state');
  const press = (name) => page.getByRole('button', { name, exact: true }).click();
  /** Every bay shows all of itself without scrolling. */
  const fits = () => page.evaluate(() => [...document.querySelectorAll('main > *')].every((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1)
    && document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth);

  await page.waitForFunction(() => document.querySelector('#interlocks .lamp:last-child')?.dataset.state === 'on', null, { timeout: 60_000 });
  check('a starter lights every ready lamp', await page.locator('#interlocks [data-state=on]').count() === 4);
  check('the resting chain shows on its meter', +await text('#rest-chain') > 0.8, await text('#rest-chain'));
  check('sixteen sparks push evenly', +await text('.scope output') < 2, await text('.scope output'));
  check('the drawing bays fit', await fits());
  const tight = [];
  for (const tool of await page.locator('#tools button').allInnerTexts()) {
    await page.locator('#tools').getByRole('button', { name: tool, exact: true }).click();
    if (!await fits()) tight.push(tool);
  }
  check('and with every other tool', tight.length === 0, tight.join());
  await page.locator('#tools').getByRole('button', { name: 'Shape', exact: true }).click();

  // Tips lie over the tool options, and go away when a tool is picked.
  await page.click('#tip-open');
  await press('Foam');
  check('a tip opens, follows the material and fits', /Where:.*Try it:/s.test(await text('#tip')) && await text('#tip-open') === 'How to use foam' && await fits());
  await page.locator('#tools').getByRole('button', { name: 'Shape', exact: true }).click();
  check('picking a tool puts it away', await page.locator('#tip').isHidden());

  await page.click('#speed');
  check('a click turns a switch on by one', await page.locator('#speed').inputValue() === '2' && await page.locator('.knob:has(#speed) .knob-value').innerText() === 'Double');
  await page.locator('#speed').click({ button: 'right' });
  check('a right click turns it back', await page.locator('#speed').inputValue() === '1');
  await page.selectOption('#speed', '6');

  await page.click('#fire');
  await mode('counting');
  check('the lights dim for the count', await page.evaluate(() => document.body.dataset.lights) === 'off' && await page.locator('#count-left').isVisible());
  await look('count');
  await page.click('#fire');
  await mode('design');
  check('holding the count goes back to drawing', await page.locator('#draft').isVisible() && await page.evaluate(() => document.body.dataset.lights) === 'on');

  await page.waitForFunction(() => !document.getElementById('fire').disabled);
  await page.evaluate(() => { window.rows = []; window.ringFoundry.game.on('readings', (r) => window.rows.push(...r)); });
  await page.click('#fire');
  await mode('counting');
  await press('Fire now');
  await mode('shot');
  await page.waitForFunction(() => window.rows.length > 60, null, { timeout: 60_000 });
  await look('shot');
  await mode('done');
  const last = await page.evaluate(() => window.rows.at(-1));
  check('the dials end on the last reading', await text('#dial-chain') === last.chain.toFixed(2) && await text('#dial-squeeze') === last.squeeze.toFixed(2) && await text('#dial-speed') === last.fastest.toFixed(1));
  check('lamps remember what happened', await lamp('Core squeezed') === 'was' && await lamp('Fuel lit') === 'off' && await lamp('Core apart') === 'on');
  check('the lights come back up', await page.evaluate(() => document.body.dataset.lights) === 'on');
  await page.waitForTimeout(1000);
  check('the readings bay fits when done', await fits());
  const chart = await page.locator('#recorder canvas').boundingBox();
  await page.mouse.move(chart.x + chart.width * 0.75, chart.y + 40);
  const earlier = +await text('#dial-squeeze');
  check('pointing at the chart turns the dials back to that moment', earlier !== +last.squeeze.toFixed(2) && earlier > 1, String(earlier));
  await look('done');
  await page.mouse.move(400, 300);
  check('and leaving returns them to the end', await text('#dial-squeeze') === last.squeeze.toFixed(2));

  await press('Full report');
  const report = await text('.sheet');
  check('the report has the score, the contents and the events', /Report on shot 1\b/.test(report) && /Score [\d.]+/.test(report) && /Core\s+448/.test(report) && /The chain passed 1/.test(report));
  await look('report');
  await page.keyboard.press('Escape');
  check('Escape closes the report', !await page.locator('.sheet').isVisible());

  // A second, different shot to compare.
  await page.click('#fire');
  await mode('design');
  await page.selectOption('#count', 'off');
  await page.keyboard.press('s');
  await page.selectOption('#spread-count', '1');
  await press('Space evenly');
  await page.waitForFunction(() => +document.querySelector('.scope output').textContent > 10);
  check('one spark shows as uneven before firing', true, await text('.scope output'));
  await page.waitForFunction(() => document.querySelector('#interlocks .lamp:last-child').dataset.state === 'on');
  await page.click('#fire');
  await mode('done');
  check('the core drifts when pushed from one side', await lamp('Core drifting') !== 'off');
  await press('Compare shots');
  await page.waitForSelector('.compare-numbers table');
  const compared = await text('#log');
  check('two shots stand side by side', /Shot 1\s+Shot 2/.test(compared) && /sparks differ/.test(compared) && await page.locator('.log-list li').count() === 2);
  check('the comparison fits', await page.evaluate(() => { const e = document.querySelector('.log-compare'); return e.scrollHeight <= e.clientHeight + 1; }));
  await look('compare');
  await page.locator('[data-pick=right1]').click();
  check('picking the other side swaps them', /Shot 2\s+Shot 1/.test(await text('#log')));
  await page.locator('.side').first().getByRole('button', { name: 'Open a copy' }).click();
  await mode('design');
  check('an old shot goes back on the board', !await page.locator('#log').isVisible() && await page.evaluate(() => window.ringFoundry.game.design().sparks.length) === 1);

  await page.reload();
  await page.waitForFunction(() => document.getElementById('name').value);
  check('switch settings survive a reload', await page.locator('#count').inputValue() === 'off');
  await press('Shot log');
  await page.waitForSelector('.log-list li');
  check('so does the shot log', await page.locator('.log-list li').count() === 2);
  check('no page errors', problems.length === 0, problems.join('; '));
} catch (error) {
  check('the test ran to the end', false, error.stack);
}
await end();
