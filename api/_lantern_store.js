// api/_lantern_store.js
// Keep the Lantern Lit: where the coloured flames' pictures are for Discord's messages and the
// pictures drawn from them (owner, 2026-12-27): the picture store outside the site, as for the
// page (js/lantern.js flamesBase). The build writes the folder's address from picture_host and
// picture_flames in _config.yml ('' : no store, the site's own copies).

import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import STORE from './_flame_store_data.js';
import { pictureLook } from './_lantern_flames.js';
import { SCENES } from './_lantern.js';

const SITE_FLAMES = '/images/lantern/flames/';

/** A coloured flame's address in the store, or '' (any other picture, or no store). */
export const storedFlame = (path, store = STORE) =>
  store && String(path).startsWith(SITE_FLAMES) ? `${store}/${path.slice(SITE_FLAMES.length)}` : '';

/**
 * The Discord message's picture of the fire shape last stoked in (`last.shape`,
 * api/_lantern_flames.js shapeLook), or of the sign over it (shapeShown): the brazier in the theme's scene, Classic's alone. '' for a cold fire, no such shape, or no store (then the nearest flame's).
 */
export const storedShape = (theme, state, shape, store = STORE) => {
  const look = pictureLook(shape);
  if (!look || !store || state === 'cold') return '';
  const file = SCENES[theme] ? `${theme}/post-${state}.webp` : `brazier-${state}.webp`;
  return `${new URL(store).origin}/lantern/${look.folder}/${file}`;
};

/** A coloured flame's bytes from the store, or null (then the caller asks the site, which has
 * its own copies when there's no store). */
export const fetchStored = (path, { store = STORE, ...options } = {}) =>
  fetchFrom(storedFlame(path, store), path, options);

/** A fire shape's bytes (storedShape), or null: for the event pictures drawn from them. */
export const fetchShape = (theme, state, shape, { store = STORE, ...options } = {}) =>
  fetchFrom(storedShape(theme, state, shape, store), `${shape} ${state}`, options);

async function fetchFrom(url, path, { fetchImpl = fetch, timeoutMs = 4000 } = {}) {
  if (!url) return null;
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    console.warn(`Lantern: the picture store answered ${res.status} to ${path}`);
  } catch (err) {
    console.warn(`Lantern: the picture store gave no ${path}:`, err.message);
  }
  return null;
}

// '<folder>.<look>[.<theme>].brazier-<state>.webp': a brazier's address in the store with dots
// for slashes, so the site's address for it is one name (as /lantern-pic/*)
const FIRE_NAME =
  /^(?:flames\.[0-9a-f]{10}|[a-z]+\.v\d+)\.[a-z-]+\.(?:[a-z]+\.)?brazier-(?:roaring|steady|smoldering)\.webp$/;

/**
 * GET /lantern-fire/<name>: a coloured or shaped brazier from the store through the site, for a
 * network that blocks the store's own address (js/lantern.js siteCopy). Passed on as it comes:
 * some are 4 MB. Browsers and Vercel keep them, as a changed picture gets a new name.
 */
export async function passStoredFire(
  name,
  res,
  { fetchImpl = fetch, store = STORE, timeoutMs = 20000 } = {},
) {
  const fail = (status) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(status).json({ error: 'Picture unavailable' });
  };
  if (!store || !FIRE_NAME.test(name)) return fail(404);
  const path = name.replace(/\.(?!webp$)/g, '/');
  try {
    const got = await fetchImpl(`${new URL(store).origin}/lantern/${path}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!got.ok) {
      console.warn(`Lantern: the picture store answered ${got.status} to ${path}`);
      return fail(got.status === 404 ? 404 : 502);
    }
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=31536000');
    res.status(200);
    await pipeline(Readable.fromWeb(got.body), res);
  } catch (err) {
    console.warn(`Lantern: the picture store gave no ${path}:`, err.message);
    if (!res.headersSent) return fail(502);
  }
}
