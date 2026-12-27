// api/_lantern_store.js
// Keep the Lantern Lit: where the coloured flames' pictures are for Discord's messages and the
// pictures drawn from them (owner, 2026-12-27): the picture store outside the site, as for the
// page (js/lantern.js flamesBase). The build writes the folder's address from picture_host and
// picture_flames in _config.yml ('' : no store, the site's own copies).

import STORE from './_flame_store_data.js';

const SITE_FLAMES = '/images/lantern/flames/';

/** A coloured flame's address in the store, or '' (any other picture, or no store). */
export const storedFlame = (path, store = STORE) =>
  store && String(path).startsWith(SITE_FLAMES) ? `${store}/${path.slice(SITE_FLAMES.length)}` : '';

/** A coloured flame's bytes from the store, or null (then the caller asks the site, which has
 * its own copy or passes the request on to the store). */
export async function fetchStored(
  path,
  { fetchImpl = fetch, store = STORE, timeoutMs = 4000 } = {},
) {
  const url = storedFlame(path, store);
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
