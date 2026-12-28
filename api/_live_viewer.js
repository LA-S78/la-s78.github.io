// api/_live_viewer.js
// The view-only player (owner, 2026-12-28): lets Claude open Keep the Lantern Lit on the live
// site after an update and see that it looks right, without a Discord sign-in. It is NOT a
// sign-in: no login pass is made, and only api/dashboard.js knows of it. A request counts as
// the view-only player only when ALL of these hold:
//
//   1. the deployment is the live site (VERCEL_ENV, set by Vercel, never by a person);
//   2. LIVE_VIEWER_KEY is set (Vercel, Production only; 24 characters or more) and the
//      request's X-Live-Viewer-Key header matches it (compared in constant time);
//   3. it is a GET for one of VIEWER_READS: the game, a leaderboard, or which settings are set.
//
// Its album, coins and level are made up here and never stored, so it can't be on a
// leaderboard, in a count or at the fire. It is in no alliance and never a Steward. An answer
// is added to the list only after checking that it writes nothing and shows only what every
// player sees, with a line in docs/DECISIONS.md. Separate from the test Steward
// (api/_test_steward.js), which the live site always refuses. Helpers, not an endpoint.

import crypto from 'crypto';
import { STICKERS } from './_lantern_stickers.js';

/** What it may ask for, as `<query name>=<value>`; nothing else. */
export const VIEWER_READS = new Set([
  'lantern=1', // the game's page
  'lantern=board', // a leaderboard's top ten
  'settings=1', // which settings the site has, by name (api/_settings_check.js)
]);

const HEADER = 'x-live-viewer-key';
const MIN_KEY = 24;

/**
 * Its made-up record, in the stored fields' form (playerOf, api/_lantern.js): a mix of missing,
 * single, spare, Shiny and alt art stickers, some of each kind of look, and coins to spend.
 */
function record() {
  const h = {
    name: 'Test Viewer',
    xp: '6000',
    coins: '640',
    stokes: '120',
    relights: '9',
    given: '150',
    titles: 'stoker,firebug',
    title: 'firebug',
    flames: 'blue,violet',
    flame: 'blue',
    embers: 'stars',
    ember: 'stars',
    frames: 'fire',
    frame: 'fire',
    covers: 'fire',
    cover: 'fire',
  };
  STICKERS.forEach((s, i) => {
    if (i % 4 === 3) return; // not found yet
    h[`c:${s.id}`] = String(i % 4 === 2 ? 6 : 1);
    if (i % 8 === 2) h[`s:${s.id}`] = '1';
    if (s.alt && i % 4 === 2) h[`a:${s.id}`] = '1';
  });
  return h;
}

/**
 * The view-only player for this request ({ uid, name, record }), or null when it isn't one (see
 * the conditions above). Nothing about it is remembered. `uid` is no Discord ID: it only fills
 * the place of one where the game asks "is this you?".
 */
export function liveViewer(req, env = process.env) {
  if (env.VERCEL_ENV !== 'production') return null;
  const key = String(env.LIVE_VIEWER_KEY || '').trim();
  if (key.length < MIN_KEY) return null;
  if (req?.method !== 'GET') return null;
  const { lantern, settings } = req.query || {};
  // (one question at a time, each asked once: a repeated name arrives as a list)
  if (lantern !== undefined && settings !== undefined) return null;
  const asked = lantern !== undefined ? ['lantern', lantern] : ['settings', settings];
  if (typeof asked[1] !== 'string' || !VIEWER_READS.has(asked.join('='))) return null;
  const sent = String(req.headers?.[HEADER] || '').trim();
  const a = crypto.createHash('sha256').update(sent).digest();
  const b = crypto.createHash('sha256').update(key).digest();
  if (!sent || !crypto.timingSafeEqual(a, b)) return null;
  return { uid: 'live-viewer', name: 'Test Viewer', record: record() };
}
