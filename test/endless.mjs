// Checks on the real page that a sandbox shot runs until Stop is pressed, and can be replayed after.
import { serve } from './serve.mjs';

const { browser, url, check, watch, end } = await serve();
const context = await browser.newContext({ viewport: { width: 1280, height: 680 } });
try {
  await context.addInitScript(() => localStorage.setItem('ring-foundry-console', '{"ends":"hand","count":"off"}'));
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(`${url}#photo`);
  const fire = page.locator('#fire');
  await page.waitForFunction(() => !document.getElementById('fire').disabled);
  await page.evaluate(() => {
    const { editor, MAT } = window.ringFoundry;
    const cells = new Uint8Array(256 * 256);
    for (let y = 120; y < 136; y++) cells.fill(MAT.charge, y * 256 + 120, y * 256 + 136);
    editor.apply({ cells, sparks: [[128, 128]] });
  });
  await page.selectOption('#speed', '6');
  await page.waitForTimeout(1500);
  await fire.click();
  const time = () => page.evaluate(() => window.ringFoundry.readings().at(-1)?.time ?? 0);
  await page.waitForFunction(() => (window.ringFoundry.readings().at(-1)?.time ?? 0) > 110, null, { timeout: 60_000 });
  check('a sandbox shot runs past the old limit of 90', await fire.innerText() === 'Stop', String(await time()));
  await fire.click();
  await page.locator('.replay-bar').waitFor({ timeout: 20_000 });
  check('Stop reads the shot out and offers the replay', /Score/.test(await page.locator('#report').innerText()) && await fire.innerText() === 'Back to board');
  await page.evaluate(() => { const r = document.querySelector('.replay-bar input[type=range]'); r.value = '40'; r.dispatchEvent(new Event('input')); });
  await page.waitForTimeout(500);
  await fire.click();
  check('and then the board comes back', await fire.innerText() === 'Fire');
  check('no page errors', problems.length === 0, problems.join('; '));
} catch (error) { check('the test ran to the end', false, error.stack); }
await end();
