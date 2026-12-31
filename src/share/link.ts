import { fromFile, toFile } from '../design';
import type { Design } from '../sim/board';

/**
 * A share link carries the whole design after the #, which browsers never send
 * to a server. It holds the stored form from docs/design-format.md, packed with
 * raw deflate and written as base64url.
 */
const KEY = '#d=';
/** Longest link worth reading, in characters. A board where every cell differs comes to about 22,000. */
export const MAX_LINK = 40_000;
/** Most text a link may unpack to. A tiny link can otherwise swell until the page runs out of memory. */
const MAX_TEXT = 180_000;

const DAMAGED = 'This link is damaged or cut short.';
const TOO_BIG = 'This link holds a design that is too big to open.';

export const hasSharedDesign = (hash = location.hash): boolean => hash.startsWith(KEY);

/** The address that opens `design`, on the page at `page`. */
export async function linkTo(design: Design, page: string): Promise<string> {
  const packed = new Blob([JSON.stringify(toFile(design))]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  let text = '';
  for (const b of new Uint8Array(await new Response(packed).arrayBuffer())) text += String.fromCharCode(b);
  const { origin, pathname } = new URL(page);
  return `${origin}${pathname}${KEY}${btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

/** Reads the design out of a link's hash. Links can come from anyone, so every failure ends in a plain message. */
export async function readLink(hash: string): Promise<Design> {
  if (hash.length > MAX_LINK) throw new Error(TOO_BIG);
  let data: unknown;
  try {
    data = JSON.parse(await unpack(hash.slice(KEY.length)));
  } catch (error) {
    throw error instanceof TooBig ? new Error(TOO_BIG) : new Error(DAMAGED);
  }
  let design: Design;
  try {
    design = fromFile(data);
  } catch (error) {
    // Browser errors, such as the one for bad base64, are not written for players.
    throw error instanceof DOMException ? new Error(DAMAGED) : error;
  }
  return { ...design, name: cleanName(design.name) };
}

class TooBig extends Error {}

async function unpack(packed: string): Promise<string> {
  const bytes = Uint8Array.from(atob(packed.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > MAX_TEXT) {
      reader.cancel().catch(() => {});
      throw new TooBig();
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Drops invisible characters, including the ones that make text run backwards. */
const cleanName = (name: string) =>
  name.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '').trim() || 'Untitled';
