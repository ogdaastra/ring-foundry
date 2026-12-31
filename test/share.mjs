// Makes, sends and opens share links on the real page, including broken and hostile ones.
import { serve } from './serve.mjs';

const { browser, url, check, watch, quicker, end } = await serve();
const shots = process.env.SHOTS; // Folder for screenshots, if you want to look.
const size = { viewport: { width: 1366, height: 768 } };
try {
  const context = await browser.newContext({ ...size, permissions: ['clipboard-read', 'clipboard-write'] });
  const file = (p) => p.evaluate(() => JSON.stringify(window.ringFoundry.toFile(window.ringFoundry.game.design())));
  const name = (p) => p.locator('#name').inputValue();
  const ready = (p) => p.waitForFunction(() => document.getElementById('name').value);
  const saved = (p) => p.waitForFunction(() => document.getElementById('saved').textContent === 'Saved');
  const strip = (p) => p.locator('#shared');
  const fits = (p) => p.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth);
  const look = async (p, as) => { if (shots) await p.screenshot({ path: `${shots}/${as}.png` }); };
  const press = (p, label) => p.getByRole('button', { name: label, exact: true }).click();
  /** Draws a box with the mouse, between points in cells from the centre. */
  const draw = async (p, from, to) => {
    const box = await p.locator('#draft').boundingBox();
    const at = ([x, y]) => [box.x + ((x + 100) / 200) * box.width, box.y + ((y + 100) / 200) * box.height];
    await p.keyboard.press('x');
    await p.mouse.move(...at(from));
    await p.mouse.down();
    await p.mouse.move(...at(to), { steps: 4 });
    await p.mouse.up();
  };
  /** Opens an address in a new tab. Drawing works without a graphics device, so these tabs go without one. */
  const visit = async (from, address) => {
    const p = await from.newPage();
    const problems = watch(p);
    await p.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined }));
    await p.goto(address);
    await ready(p);
    return { p, problems };
  };

  // The sender. #blind runs everything except showing the shot, which headless Chrome cannot do.
  const sender = await context.newPage();
  const problems = watch(sender);
  const asked = [];
  context.on('request', (r) => asked.push(r.url()));
  await sender.goto(`${url}#blind`);
  await sender.waitForFunction(() => !document.getElementById('fire').disabled);
  await sender.keyboard.press('7');
  await draw(sender, [55, -8], [70, 6]);
  await sender.fill('#name', 'For Sam');
  await sender.keyboard.press('Enter');
  await saved(sender);
  const sent = await file(sender);
  await press(sender, 'Share');
  await press(sender, 'Copy link');
  await sender.waitForFunction(() => document.getElementById('share-said').textContent === 'Copied.');
  const link = await sender.evaluate(() => navigator.clipboard.readText());
  check('the copied link leads to this page', link.startsWith(`${url}#d=`), `${link.length} characters`);
  await look(sender, 'share');
  await press(sender, 'Close');

  // Someone who has never played.
  const stranger = await browser.newContext(size);
  stranger.on('request', (r) => asked.push(r.url()));
  const { p: fresh, problems: freshProblems } = await visit(stranger, link);
  check('a link opens the same design', await file(fresh) === sent);
  check('and says it is not saved yet', /not saved/.test(await strip(fresh).innerText()));
  check('no request carries the design', asked.every((u) => !u.includes('d=')), `${asked.length} requests`);
  check('nothing scrolls while it shows', await fits(fresh));
  await look(fresh, 'opened');
  await fresh.reload();
  await ready(fresh);
  check('reloading shows it again', await file(fresh) === sent);
  await press(fresh, 'Keep a copy');
  await saved(fresh);
  check('keeping it clears the strip and the address', await strip(fresh).isHidden() && !fresh.url().includes('#'));
  await fresh.reload();
  await ready(fresh);
  check('a kept copy reopens as their own', await file(fresh) === sent && await strip(fresh).isHidden());
  check('no page errors for the stranger', freshProblems.filter((x) => !/WebGPU/.test(x)).length === 0, freshProblems.join('; '));

  // Someone with work of their own, in a tab that is already open.
  const theirs = await browser.newContext(size);
  const { p: own } = await visit(theirs, url);
  await draw(own, [-70, -5], [-60, 5]);
  await own.fill('#name', 'My best');
  await own.keyboard.press('Enter');
  await saved(own);
  const mine = await file(own);
  const paste = (hash) => own.evaluate((h) => { location.hash = h; }, hash);
  const shown = () => own.waitForFunction(() => !document.getElementById('shared').hidden);
  await paste(new URL(link).hash);
  await shown();
  check('a link pasted into an open game opens', await file(own) === sent);
  await press(own, 'Back to my design');
  await own.waitForFunction(() => document.getElementById('name').value === 'My best');
  check('going back returns their own work', await file(own) === mine && await strip(own).isHidden() && !own.url().includes('#'));
  await paste(new URL(link).hash);
  await shown();
  await draw(own, [0, 60], [10, 70]);
  await saved(own);
  const edited = await file(own);
  check('changing a shared design keeps it as a separate one', edited !== sent && await strip(own).isHidden() && !own.url().includes('#'));
  await press(own, 'Designs');
  await own.waitForFunction(() => document.querySelectorAll('[data-list=mine] .card').length === 2);
  await own.locator('[data-list=mine] .card', { hasText: 'My best' }).click();
  await own.waitForFunction(() => document.getElementById('name').value === 'My best');
  check('their own work is untouched after that', await file(own) === mine);
  await paste(new URL(link).hash);
  await shown();
  await own.fill('#name', 'Renamed');
  await own.keyboard.press('Enter');
  await saved(own);
  check('a new name alone keeps it too', await strip(own).isHidden() && !own.url().includes('#'));
  await press(own, 'Designs');
  await own.locator('[data-list=mine] .card', { hasText: 'My best' }).click();
  await own.waitForFunction(() => document.getElementById('name').value === 'My best');

  // Broken and hostile links.
  const pack = (text) => own.evaluate(async (t) => {
    const b = await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return `#d=${btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
  }, text);
  const bad = {
    'a link cut short': new URL(link).hash.slice(0, -20),
    'a link of nonsense': '#d=%3Cscript%3E',
    'an empty link': '#d=',
    'a link that swells to 20 million characters': await pack(' '.repeat(20_000_000)),
    'a made-up material': await pack(JSON.stringify({ ...JSON.parse(sent), cells: 'yICABA' })),
  };
  for (const [what, hash] of Object.entries(bad)) {
    await paste(hash);
    await shown();
    const said = await strip(own).innerText();
    check(`${what} is refused and changes nothing`, /Your own design is here/.test(said) && await file(own) === mine && !own.url().includes('#'), said.split('\n')[0]);
    if (what === 'a link cut short') await look(own, 'refused');
    await press(own, 'Close');
  }
  const { p: cold } = await visit(theirs, `${url}${bad['a link cut short']}`);
  check('a broken link in a new tab opens their own work and says why', await file(cold) === mine && /cut short/.test(await strip(cold).innerText()));

  const { p: hostile } = await visit(theirs, url + await pack(JSON.stringify({ ...JSON.parse(sent), name: '<img src=x onerror=alert(1)>' })));
  await press(hostile, 'Keep a copy');
  await saved(hostile);
  await press(hostile, 'Designs');
  await hostile.waitForFunction(() => /onerror/.test(document.querySelector('[data-list=mine]').innerText));
  check('markup in a name stays plain text', await hostile.locator('#library img').count() === 0);

  // A shared design fires, and the scatter number changes the shot but not the drawing.
  await sender.evaluate((h) => { location.hash = h; }, new URL(link).hash);
  await sender.waitForFunction(() => !document.getElementById('shared').hidden && !document.getElementById('fire').disabled);
  await quicker(sender);
  await sender.selectOption('#speed', '6');
  const shoot = async () => {
    await sender.evaluate(() => { window.shot = null; window.stop = window.ringFoundry.game.on('shot', (s) => { window.shot = s.result.score; }); });
    await sender.click('#fire');
    await sender.waitForFunction(() => window.shot !== null, null, { timeout: 120_000 });
    const score = await sender.evaluate(() => { window.stop(); return window.shot; });
    await sender.click('#fire');
    await sender.waitForFunction(() => document.body.dataset.mode === 'design' && !document.getElementById('fire').disabled);
    return score;
  };
  const first = await shoot();
  check('a shared design fires without being saved', first > 0 && await strip(sender).isVisible(), first.toFixed(3));
  await sender.locator('#scatter summary').click();
  await look(sender, 'scatter');
  await sender.fill('#seed', '77');
  await sender.keyboard.press('Enter');
  await saved(sender);
  const second = await shoot();
  const now = JSON.parse(await file(sender));
  check('another scatter number gives another shot from the same drawing', second !== first && now.seed === 77 && now.cells === JSON.parse(sent).cells, second.toFixed(3));

  await press(sender, 'New');
  check('an empty board has nothing to share', await sender.locator('#share').isDisabled());
  check('no page errors', problems.length === 0, problems.join('; '));
} catch (error) {
  check('the test ran to the end', false, error.stack);
}
await end();
