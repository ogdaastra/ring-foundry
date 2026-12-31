// Draws free shapes on the real page with mouse and keyboard, then fires and shares one.
import { serve } from './serve.mjs';

const { browser, url, check, watch, end } = await serve();
const context = await browser.newContext({ viewport: { width: 1280, height: 680 } });
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.
try {
  const page = await context.newPage();
  const problems = watch(page);
  await page.goto(`${url}#blind`);
  await page.waitForFunction(() => !document.getElementById('fire').disabled);
  const look = async (name) => { if (shots) await page.screenshot({ path: `${shots}/shapes-${name}.png` }); };
  const at = async ([x, y]) => { const b = await page.locator('#draft').boundingBox(); return [b.x + ((x + 100) / 200) * b.width, b.y + ((y + 100) / 200) * b.height]; };
  const drag = async (points, { drop = true, button = 'left' } = {}) => {
    await page.mouse.move(...await at(points[0]));
    await page.mouse.down({ button });
    for (const q of points.slice(1)) await page.mouse.move(...await at(q), { steps: 3 });
    if (drop) await page.mouse.up({ button });
  };
  const click = async (p) => drag([p]);
  /** Presses a button. A material on another shelf needs its shelf opened first. */
  const pick = async (name) => {
    const button = page.getByRole('button', { name, exact: true, includeHidden: true });
    for (const shelf of await button.isVisible() ? [] : await page.locator('#shelves button').all()) {
      await shelf.click();
      if (await button.isVisible()) break;
    }
    await button.click();
  };
  const file = () => page.evaluate(() => JSON.stringify(window.ringFoundry.toFile({ name: '', seed: 1, ...window.ringFoundry.editor.drawing })));
  const count = (id) => page.evaluate((m) => window.ringFoundry.editor.drawing.cells.reduce((n, c) => n + (c === m ? 1 : 0), 0), id);
  const sparks = () => page.evaluate(() => window.ringFoundry.editor.drawing.sparks.length);
  const undo = () => page.keyboard.press('Control+z');

  await pick('New');
  check('a new board starts with the Shape tool', await page.locator('#tools [aria-pressed=true]').innerText() === 'Shape');
  // Nothing about the board is round: a box can fill it to the corners.
  await pick('Box');
  await pick('Foam');
  await drag([[-99.5, -99.5], [99.5, 99.5]]);
  check('the whole board can be drawn on', await count(7) === 40_000, String(await count(7)));
  await page.selectOption('#count', 'off');
  await look('full');
  await undo();
  await pick('Core');
  await pick('Shape');
  const bean = Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; const r = 16 + 4 * Math.sin(2 * a); return [Math.cos(a) * r, Math.sin(a) * r]; });
  await drag(bean);
  const core = await count(1);
  check('a loop drawn by hand fills in', core > 600 && core < 1100, String(core));

  await pick('Wrap');
  await pick('Shell');
  await drag([[15, 8], [22, 12]]);
  const shell = await count(2);
  await pick('Charge');
  await drag([[22, 12], [36, 20], [44, 24]]);
  check('layers follow its shape', shell > 300 && await count(4) > 2000 && await count(1) === core, `${shell} ${await count(4)}`);
  await pick('Spark');
  await pick('Follow edge');
  check('sparks follow the edge', await sparks() === 16 && await page.locator('#checks').innerText() === '');
  await look('wrapped');
  const bob = await file();

  // Corner by corner, with a corner taken back.
  await pick('Shape');
  await pick('Foam');
  await click([60, -20]);
  await click([80, -20]);
  await click([85, 30]);
  await undo();
  await click([80, 0]);
  await click([60, 0]);
  check('nothing is final until the shape closes', await file() === bob);
  await look('corners');
  await click([60, -20]);
  const foam = await count(7);
  check('clicked corners make a straight-edged shape', Math.abs(foam - 400) < 45, String(foam));
  await undo();
  check('and it is one step to undo', await file() === bob);

  // Move, turn, resize and copy.
  await pick('Stamp');
  await page.selectOption('#stamp', 'heart');
  await pick('Wax');
  await drag([[-72, 0], [-72, -12]]);
  const heart = await count(8);
  await pick('Move');
  await drag([[-72, 0], [-60, 55]]);
  check('a piece can be dragged somewhere else', await count(8) === heart && await file() !== bob, String(heart));
  await look('move');
  await pick('Turn right');
  await pick('Bigger');
  check('it can be turned and resized', await count(8) > heart * 1.1);
  const before = await count(8);
  await pick('Duplicate');
  check('and copied', await count(8) > before * 1.2);
  await page.keyboard.press('Delete');
  check('and the copy removed', await count(8) === before);
  await drag([[-40, 75], [-85, 75], [-85, 30], [-40, 30], [-40, 75]].map(([x, y]) => [x - 2, y]), {});
  check('a loop picks up what is inside it', await page.locator('[data-piece=copy]').isEnabled());
  await pick('Remove');
  check('which can then be removed', await count(8) === 0);

  // Cut part of a shape away.
  /** The picture between the crosshair at 70 left and the edge of a disc there. Read from a copy, so Chrome does not grumble. */
  const ghost = () => page.evaluate(() => {
    const from = document.getElementById('draft');
    const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const k = from.width / 200;
    g.drawImage(from, -Math.round(26.3 * k), -Math.round(103.3 * k));
    return [...g.getImageData(0, 0, 1, 1).data];
  });
  await pick('Disc');
  await page.mouse.move(...await at([-70, 0]));
  await page.waitForTimeout(80);
  check('a disc shows before it is drawn', (await ghost())[3] > 100 && await file() === bob);
  await look('ghost');
  for (const tool of ['Box', 'Stamp']) {
    await pick(tool);
    await page.mouse.move(...await at([-70, 0]));
    await page.waitForTimeout(80);
    check(`a ${tool.toLowerCase()} does not`, (await ghost())[3] < 100);
  }
  await pick('Disc');
  const none = await count(1);
  await pick('Core');
  await click([-72, 0]);
  const disc = await count(1) - none;
  check('a click puts it down', disc > 280 && disc < 340, String(disc));
  await pick('Select');
  await page.selectOption('#area', 'box');
  await drag([[-72, -14], [-55, 14]]);
  const whole = await count(1);
  await drag([[-68, 0], [-58, 60]]);
  await look('select');
  check('part of a shape can be dragged away', await count(1) === whole && await page.evaluate(() => window.ringFoundry.editor.drawing.cells[128 * 256 + 60]) === 0);
  await undo(); await undo();
  check('and undone', await file() === bob);

  // Hollow, line and spark trails.
  await pick('Stamp');
  await pick('Hush');
  await page.locator('#hollow').check();
  check('a hollow shape asks how thick its wall is', await page.locator('#size-row').isVisible());
  for (let i = 0; i < 4; i++) await page.keyboard.press('[');
  await drag([[-72, 0], [-72, -14]]);
  const wall = await count(13);
  await undo();
  await page.locator('#hollow').uncheck();
  await drag([[-72, 0], [-72, -14]]);
  check('hollow leaves only the wall', wall > 0 && wall < await count(13) * 0.7, `${wall} of ${await count(13)}`);
  await undo();
  await pick('Line');
  await drag([[-80, -30], [-60, -55]]);
  check('a line is drawn', await count(13) > 50);
  await undo();
  await pick('Spark');
  await drag([[-25, 60], [25, 60]]);
  check('dragging draws a trail of sparks', await sparks() > 18);
  await undo();
  check('undo has unwound to the wrapped shape', await file() === bob);

  // Keyboard alone.
  await pick('Shape');
  await pick('Mirror');
  await page.locator('#draft').focus();
  const press = async (key, n) => { for (let i = 0; i < n; i++) await page.keyboard.press(key); };
  await press('Shift+ArrowDown', 7);
  await press('Space', 1);
  await press('ArrowRight', 9);
  await press('Space', 1);
  await press('ArrowDown', 9);
  await press('Space', 1);
  await press('Enter', 1);
  const typed = await count(3);
  check('the keyboard can draw a shape', typed > 25 && typed < 60, String(typed));
  await undo();

  const steady = await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth);
  const reach = await page.evaluate(() => { const t = document.querySelector('.tools'); return t.scrollHeight <= t.clientHeight && t.scrollWidth <= t.clientWidth; });
  check('every tool fits a small laptop screen', steady && reach);

  await pick('New');
  await pick('Box');
  await pick('Shell');
  await drag([[-97.5, -97.5], [98.5, -39.5]]);
  await pick('Charge');
  await drag([[-90, -90], [-60, -48]]);
  await pick('Core');
  await drag([[40, -90], [90, -48]]);
  await pick('Spark');
  await click([-85, -70]);
  await look('corner');
  check('a design can sit in a corner with nothing cut off', await count(2) + await count(4) + await count(1) === 197 * 59, String(await count(2)));
  // Fire it half way through another shape, which must be finished first.
  await pick('Shape');
  await pick('Foam');
  await click([70, 40]); await click([78, 40]); await click([78, 48]);
  await page.selectOption('#count', 'off');
  await page.selectOption('#speed', '6');
  await page.click('#fire');
  await page.waitForFunction(() => document.body.dataset.mode === 'done', null, { timeout: 120_000 });
  const report = await page.locator('#report').innerText();
  check('a free shape fires', +/Score ([\d.]+)/.exec(report)?.[1] >= 0, report.replaceAll('\n', ' '));
  check('a half-drawn shape is closed before firing', await count(7) > 20);
  await page.click('#fire');

  await pick('Share');
  const link = await page.locator('#share-link').inputValue();
  const other = await context.newPage();
  await other.goto(`${url}?x#${link.split('#')[1]}`);
  await other.waitForFunction(() => window.ringFoundry?.editor.drawing.cells.some((c) => c));
  const got = await other.evaluate(() => JSON.stringify(window.ringFoundry.toFile({ name: '', seed: 1, ...window.ringFoundry.editor.drawing })));
  check('a share link carries it exactly', got === await file(), `${link.length} characters`);
  check('no page errors', problems.length === 0, problems.join('; '));
} catch (error) {
  check('the test ran to the end', false, error.stack);
}
await end();
