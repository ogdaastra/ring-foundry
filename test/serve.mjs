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
  return {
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
    async end() { await browser.close(); server.close(); process.exit(failed ? 1 : 0); },
  };
}
