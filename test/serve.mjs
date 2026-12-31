// Opens the built page in Chrome with the software graphics device, for the browser tests.
// Needs `npm run build` first. Set CHROME to use a specific browser.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

export async function serve() {
  const html = await readFile(new URL('../dist/index.html', import.meta.url));
  const server = createServer((_, res) => res.setHeader('content-type', 'text/html').end(html)).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'],
  });
  let failed = 0;
  const kit = {
    browser,
    url: `http://127.0.0.1:${server.address().port}/`,
    check(name, ok, detail = '') { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${detail}`); },
    /** Collects page errors, which every test expects to be none. Also skips the welcome, which test/whole.mjs looks at. */
    watch(page) {
      page.addInitScript(() => { try { localStorage.setItem('ring-foundry-welcome', '1'); if (!localStorage.getItem('ring-foundry-console')) localStorage.setItem('ring-foundry-console', '{"ends":"self"}'); } catch { /* Blocked. */ } });
      const problems = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
      return problems;
    },
    /** Turns the detail down, for shots where only the page around them matters. The switch is in a closed window. */
    async quicker(page) {
      await page.evaluate(() => { const list = document.getElementById('quality'); list.value = 'low'; list.dispatchEvent(new Event('change')); });
      await page.waitForFunction(() => !document.getElementById('fire').disabled);
    },
    /** Runs the parts named on the command line, or all of them, side by side. Each opens its own pages. */
    async parts(all) {
      const names = process.argv.slice(2);
      const odd = names.filter((n) => !all[n]);
      if (odd.length) kit.check(`there is a part called ${odd.join(' and ')}`, false, `Pick from ${Object.keys(all).join(', ')}.`);
      await Promise.all(Object.entries(all).filter(([n]) => !names.length || names.includes(n)).map(async ([name, run]) => {
        try { await run(); } catch (error) { kit.check(`${name} ran to the end`, false, error.stack); }
      }));
      await kit.end();
    },
    async end() { await browser.close(); server.close(); process.exit(failed ? 1 : 0); },
  };
  return kit;
}
