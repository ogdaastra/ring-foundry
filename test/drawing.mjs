// Draws, saves, reloads and fires on the real page, with real mouse and keyboard input.
import { serve } from './serve.mjs';

const { browser, url, check, watch, quicker, end } = await serve();
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.
try {
  let page = await context.newPage();
  const problems = watch(page);
  // #blind runs everything except showing the shot, which headless Chrome cannot do.
  await page.goto(`${url}#blind`);
  const file = (p = page) => p.evaluate(() => JSON.stringify({ ...window.ringFoundry.toFile({ name: '', seed: 1, ...window.ringFoundry.editor.drawing }) }));
  const text = (id, p = page) => p.locator(id).innerText();
  const look = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  /** Drags between points given in cells from the centre of the board. */
  const drag = async (points, { button = 'left', p = page } = {}) => {
    const box = await p.locator('#draft').boundingBox();
    const at = ([x, y]) => [box.x + ((x + 100) / 200) * box.width, box.y + ((y + 100) / 200) * box.height];
    await p.mouse.move(...at(points[0]));
    await p.mouse.down({ button });
    for (const q of points.slice(1)) await p.mouse.move(...at(q), { steps: 5 });
    await p.mouse.up({ button });
  };
  const pick = (name, p = page) => p.getByRole('button', { name, exact: true }).click();
  const saved = (p = page) => p.waitForFunction(() => document.getElementById('saved').textContent === 'Saved');

  await page.waitForFunction(() => !document.getElementById('fire').disabled);
  check('opens on the first starter, unsaved', await page.locator('#name').inputValue() === 'Even squeeze' && await text('#saved') === '');
  const fits = () => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth);
  check('nothing scrolls on a 1366 by 768 screen', await fits());
  await look('starter');

  // Redraw the first starter by hand.
  const starter = await file();
  await pick('New');
  await pick('Ring');
  check('an empty board says how to begin', await page.locator('#start').isVisible());
  check('an empty board cannot be fired', await page.locator('#fire').isDisabled());
  const blank = await file();
  await drag([[1, 1], [12, 0]]);
  await pick('Shell');
  await drag([[13, 0], [18, 0]]);
  await pick('Charge');
  await drag([[0, 19], [0, 50]]);
  await page.keyboard.press('s');
  check('it warns when the charge has no spark', /No spark/.test(await text('#checks')));
  await pick('Space evenly');
  check('three drags and some sparks rebuild the starter', JSON.parse(await file()).cells === JSON.parse(starter).cells);
  check('the warning clears', await text('#checks') === '');

  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
  check('undo goes back to the empty board', await file() === blank);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+y');
  check('redo brings it all back', JSON.parse(await file()).cells === JSON.parse(starter).cells && JSON.parse(await file()).sparks.length === 16);

  // Fire the drawing. Low detail is enough here, and takes half the time.
  await quicker(page);
  await page.selectOption('#speed', '6');
  await page.click('#fire');
  await page.waitForFunction(() => document.body.dataset.mode === 'done', null, { timeout: 120_000 });
  const report = await text('#report');
  const score = +/Score ([\d.]+)/.exec(report)?.[1];
  check('a hand-drawn design fires and works', score > 20, report.replaceAll('\n', ' '));
  check('nothing scrolls after a shot', await fits());
  await look('done');
  const fired = await file();
  await page.click('#fire');
  check('the design is intact after the shot', await file() === fired && await page.locator('#draft').isVisible());

  // Freehand marks, mirrored, with the other tools.
  await page.keyboard.press('b');
  await page.keyboard.press('7');
  await page.selectOption('#mirror', '4');
  await drag([[55, -10], [62, -30], [40, -55]]);
  await page.keyboard.press('x');
  await page.keyboard.press('3');
  await drag([[58, 4], [66, 12]]);
  await look('mirrored');
  const drawn = await file();
  await drag([[0, 30], [10, 40]], { button: 'right' });
  check('the right button erases', await file() !== drawn);
  await page.keyboard.press('Control+z');
  check('and one undo restores it', await file() === drawn);

  // Keyboard alone.
  await page.selectOption('#mirror', '1');
  await page.locator('#draft').focus();
  await page.keyboard.press('d');
  await page.keyboard.press('1');
  for (let i = 0; i < 7; i++) await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Space');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  const typed = await file();
  check('the keyboard alone can draw', typed !== drawn);

  // Autosave.
  await page.fill('#name', 'Four corners');
  await page.keyboard.press('Enter');
  await saved();
  await page.close();
  page = await context.newPage();
  problems.push(...watch(page));
  await page.goto(`${url}#blind`);
  await page.waitForFunction(() => document.getElementById('name').value);
  check('the drawing and name survive closing the page', await file() === typed && await page.locator('#name').inputValue() === 'Four corners',
    await page.locator('#name').inputValue());

  await page.fill('#name', 'Corners');
  await page.keyboard.press('Enter');
  await saved();
  await page.reload();
  await page.waitForFunction(() => document.getElementById('name').value);
  check('a new name alone is saved', await page.locator('#name').inputValue() === 'Corners');

  // Two tabs on one design.
  const other = await context.newPage();
  await other.goto(`${url}#blind`);
  await other.waitForFunction(() => document.getElementById('name').value);
  await pick('Ring');
  await pick('Ring', other);
  await drag([[-70, 0], [-60, 0]]);
  await saved();
  await drag([[0, 70], [6, 70]], { p: other });
  await other.waitForFunction(() => document.getElementById('name').value === 'Corners (other tab)');
  await other.close();

  // The Designs window.
  await pick('Designs');
  await page.waitForSelector('[data-list=mine] li');
  check('a clash between tabs keeps both designs', await page.locator('[data-list=mine] li').count() === 2);
  check('the shot was kept', /Score/.test(await text('[data-list=shots]')));
  await look('designs');
  await page.locator('[data-list=shots] .card').first().click();
  await page.waitForSelector('#library', { state: 'hidden' });
  check('a fired version can be put back', await file() === fired);
  await page.keyboard.press('Control+z');
  check('and that can be undone', await file() !== fired);
  await pick('Designs');
  await page.locator('[data-list=mine] .remove').first().click();
  check('deleting asks once more', await page.locator('[data-list=mine] li').count() === 2);
  await page.locator('[data-list=mine] .remove').first().click();
  await page.waitForFunction(() => document.querySelectorAll('[data-list=mine] li').length === 1);
  await page.locator('[data-list=starters] .card').nth(3).click();
  await page.waitForFunction(() => document.getElementById('name').value === 'Fuel heart');
  await look('heart');

  // What missions and share links build on.
  await quicker(page);
  const kept = await page.evaluate(async () => {
    const { game, PRESETS } = window.ringFoundry;
    window.heard = { files: [] };
    for (const e of ['opened', 'changed', 'rest', 'shot']) game.on(e, (d) => { window.heard[e] = d; });
    await game.show({ ...PRESETS[4].design, name: 'Mission board' }, (f) => { window.heard.files.push(f.name); });
    return window.heard.opened.name;
  });
  await drag([[80, 0], [86, 0]]);
  await page.waitForFunction(() => window.heard.rest?.chain > 1 && window.heard.changed && !document.getElementById('fire').disabled);
  await page.click('#fire');
  await page.waitForFunction(() => window.heard.shot, null, { timeout: 60_000 });
  const heard = await page.evaluate(() => ({ files: window.heard.files, score: window.heard.shot.result.score }));
  check('a mission board keeps its own changes and reports its shot', kept === 'Mission board' && heard.files.join() === 'Mission board' && heard.score > 1, JSON.stringify(heard));
  await pick('Designs');
  await page.waitForSelector('[data-list=mine] li');
  check('and stays out of the saved designs', !/Mission board/.test(await text('[data-list=mine]')));
  await pick('Close');
  await page.evaluate(() => window.ringFoundry.game.save());
  await pick('Designs');
  await page.waitForFunction(() => /Mission board/.test(document.querySelector('[data-list=mine]').innerText));
  check('until the player keeps it', true);

  // No graphics device: drawing still works.
  const bare = await context.newPage();
  await bare.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
  await bare.goto(url);
  await bare.waitForSelector('#problem:not([hidden])');
  check('the message about it fits on the screen', await bare.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
  await pick('Ring', bare);
  const before = await file(bare);
  await drag([[60, 0], [70, 0]], { p: bare });
  check('drawing works without a graphics device', await file(bare) !== before && await bare.locator('#fire').isDisabled());
  if (shots) await bare.screenshot({ path: `${shots}/bare.png` });
  // No storage: drawing still works and says so.
  const locked = await context.newPage();
  await locked.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: { open() { throw new Error('blocked'); } } }));
  await locked.goto(`${url}#blind`);
  await locked.waitForFunction(() => document.getElementById('name').value);
  await pick('Ring', locked);
  await drag([[60, 0], [70, 0]], { p: locked });
  await locked.waitForFunction(() => /Not saved/.test(document.getElementById('saved').textContent));
  check('no page errors', problems.length === 0, problems.join('; '));
} catch (error) {
  check('the test ran to the end', false, error.stack);
}
await end();
