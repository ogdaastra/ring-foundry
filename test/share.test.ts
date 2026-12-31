import { describe, expect, it } from 'vitest';
import { MAX_NAME, emptyDesign, toFile } from '../src/design';
import { PRESETS } from '../src/presets';
import { BOARD } from '../src/sim/board';
import { MAX_LINK, hasSharedDesign, linkTo, readLink } from '../src/share/link';

const PAGE = 'https://example.test/game/';
const hashOf = (link: string) => new URL(link).hash;
/** A link holding any text at all, as someone unkind might make one. */
async function forged(text: string | Uint8Array<ArrayBuffer>) {
  const packed = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  let bytes = '';
  for (const b of new Uint8Array(await new Response(packed).arrayBuffer())) bytes += String.fromCharCode(b);
  return `#d=${btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}
const file = (over: object) => forged(JSON.stringify({ ...toFile(PRESETS[0].design), ...over }));

describe('share links', () => {
  it('carries every starter across unchanged', async () => {
    for (const { design } of PRESETS) expect(await readLink(hashOf(await linkTo(design, PAGE)))).toEqual(design);
  });

  it('keeps starters short enough for a chat message', async () => {
    for (const { design } of PRESETS) expect((await linkTo(design, PAGE)).length).toBeLessThan(1500);
  });

  it('keeps the design after the #, so no server is sent it', async () => {
    const url = new URL(await linkTo(PRESETS[0].design, `${PAGE}?from=chat#d=old`));
    expect(url.origin + url.pathname + url.search).toBe(PAGE);
    expect(url.hash).toMatch(/^#d=[\w-]+$/);
  });

  it('carries the busiest board there can be', async () => {
    const busy = emptyDesign('Busy');
    for (let i = 0; i < busy.cells.length; i++) {
      const x = i % BOARD - 127.5, y = Math.floor(i / BOARD) - 127.5;
      if (Math.max(Math.abs(x), Math.abs(y)) < 100) busy.cells[i] = 1 + (Math.imul(i, 2654435761) >>> 13) % 7;
    }
    expect(await readLink(hashOf(await linkTo(busy, PAGE)))).toEqual(busy);
  });

  it('tells a shared design from any other address', () => {
    expect(hasSharedDesign('#d=abc')).toBe(true);
    for (const hash of ['', '#', '#lab', '#blind', '#d', '#design=abc']) expect(hasSharedDesign(hash)).toBe(false);
  });
});

describe('links from strangers', () => {
  it('says so when a link was cut short', async () => {
    const hash = hashOf(await linkTo(PRESETS[0].design, PAGE));
    for (const cut of [3, 4, 40, hash.length - 1, hash.length - 5]) {
      await expect(readLink(hash.slice(0, cut))).rejects.toThrow(/damaged or cut short/);
    }
  });

  it('refuses text that is not a packed design', async () => {
    for (const hash of ['#d=%%%', '#d=hello', '#d=💥', await forged('not json'), await forged('null'), await forged('[]'), await forged('"x"'), await forged(new Uint8Array([0xff, 0xfe]))]) {
      await expect(readLink(hash)).rejects.toThrow(/^(This link is damaged or cut short\.|This is not a Ring Foundry design\.)$/);
    }
  });

  it('stops unpacking a link that swells to a huge size', async () => {
    const bomb = await forged(new Uint8Array(10_000_000));
    expect(bomb.length).toBeLessThan(MAX_LINK);
    await expect(readLink(bomb)).rejects.toThrow(/too big/);
  });

  it('refuses an overlong link before unpacking it', async () => {
    await expect(readLink(`#d=${'A'.repeat(MAX_LINK)}`)).rejects.toThrow(/too big/);
  });

  it('refuses bad contents in plain words', async () => {
    const bad = [{ cells: '!!!' }, { cells: 'CP8D' }, { cells: 5 }, { sparks: [[1e9, 0]] }, { sparks: [['1', 2]] }, { sparks: Array(65).fill([1, 1]) }, { version: 2 }, { format: 'x' }];
    for (const over of bad) await expect(readLink(await file(over))).rejects.toThrow(/^This (link|design|is) .*\.$/);
  });

  it('cleans up names that would garble the page', async () => {
    const named = async (name: unknown) => (await readLink(await file({ name }))).name;
    expect(await named('a\u202Eevil\u0000\nb\u200B')).toBe('aevil b');
    expect(await named('\u202E\u2066')).toBe('Untitled');
    expect(await named({ toString: 1 })).toBe('Untitled');
    expect((await named('x'.repeat(5000))).length).toBeLessThanOrEqual(MAX_NAME);
    expect(await named('Même café 💥')).toBe('Même café 💥');
  });
});
