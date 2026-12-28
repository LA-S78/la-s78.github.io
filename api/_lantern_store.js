// api/_lantern_store.js
// Keep the Lantern Lit: where the coloured flames' pictures are for Discord's messages and the
// pictures drawn from them (owner, 2026-12-27): the picture store outside the site, as for the
// page (js/lantern.js flamesBase). The build writes the folder's address from picture_host and
// picture_flames in _config.yml ('' : no store, the site's own copies).

import STORE from './_flame_store_data.js';
import { trialOf } from './_lantern_flames.js';
import { SCENES } from './_lantern.js';

const SITE_FLAMES = '/images/lantern/flames/';

/** A coloured flame's address in the store, or '' (any other picture, or no store). */
export const storedFlame = (path, store = STORE) =>
  store && String(path).startsWith(SITE_FLAMES) ? `${store}/${path.slice(SITE_FLAMES.length)}` : '';

/**
 * The Discord message's picture of a fire shape that isn't in the game yet, which a Steward
 * stoked in (`last.shape`, api/_lantern_flames.js trialOf): the brazier in the theme's scene,
 * Classic's alone. '' for a cold fire, no such shape, or no store (then the nearest flame's).
 */
export const storedShape = (theme, state, shape, store = STORE) => {
  const trial = trialOf(shape);
  if (!trial || !store || state === 'cold') return '';
  const file = SCENES[theme] ? `${theme}/post-${state}.webp` : `brazier-${state}.webp`;
  return `${new URL(store).origin}/lantern/${trial.folder}/${file}`;
};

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
