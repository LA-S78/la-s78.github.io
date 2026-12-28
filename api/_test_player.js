// api/_test_player.js
// The test player (owner, 2026-12-28): lets Claude try signed-in features on the test site
// (dev.la-s78.app) with invented data, in a sandbox of its own (api/_sandbox.js). It is NOT a
// sign-in: no login pass is made (one made on the test site might be good on the live one),
// and only api/dashboard.js knows of it. A request is the test player's only when ALL hold:
//
//   1. the deployment is a Vercel preview (VERCEL_ENV, set by Vercel, never by a person): the
//      live site refuses it even if TEST_PLAYER_KEY were set there by mistake;
//   2. TEST_PLAYER_KEY is set (Vercel, Preview only; 24 characters or more) and the request's
//      X-Test-Player-Key header matches it (compared in constant time);
//   3. it asks for one of the things below; anything else is refused.
//
//   GET  ?player=status                      what the sandbox holds, and for which build
//   POST { action: 'player-refill', event }  the invented data put back as new; `event`: the
//                                            event running at the fire ('none': no event)
//
// The data refills itself: the first request after each update of the test site finds a new
// build (api/_build_stamp.js) and fills the sandbox before anything else. An update whose
// commit message has "[keep test data]" in it leaves the data as it was.
//
// A fill clears and writes ONLY the sandbox: store keys that start with `ln:play:`, and the
// Gist SANDBOX_GIST_ID names, once that Gist is known to be the sandbox's (its sandbox.json, or
// brand new: one map-state.json holding {}). Helpers, not an endpoint.

import crypto from 'crypto';
import { store } from './_map_session.js';
import { isGistConfigured, readGist, writeGist } from './_gist.js';
import { lanternPrefix } from './_lantern.js';
import { EVENT_POOL, testEvent } from './_lantern_events.js';
import { SANDBOX_FILE, SANDBOX_PREFIX, runInSandbox } from './_sandbox.js';
import { PLAYERS, gistSeed, lanternSeed } from './_sandbox_seed.js';
import BUILD from './_build_stamp.js';

const HEADER = 'x-test-player-key';
const MIN_KEY = 24;
const LOCK_S = 30;
const WAIT_MS = 8000;
const EVENT = 'gale'; // the event a fill starts, unless asked for another

/** Whether this request has the test player's key, on the test site. */
export function isTestPlayer(req, env = process.env) {
  if (env.VERCEL_ENV !== 'preview') return false;
  const key = String(env.TEST_PLAYER_KEY || '').trim();
  if (key.length < MIN_KEY) return false;
  const sent = String(req?.headers?.[HEADER] || '').trim();
  const a = crypto.createHash('sha256').update(sent).digest();
  const b = crypto.createHash('sha256').update(key).digest();
  return Boolean(sent) && crypto.timingSafeEqual(a, b);
}

/** Whether a request asks for the test player's own actions. */
export const isPlayerRequest = (req) =>
  (req.method === 'GET' && req.query?.player === 'status') ||
  (req.method === 'POST' && req.body?.action === 'player-refill');

// These run inside the sandbox only: outside it they would name the test site's own game
const key = (name) => {
  const prefix = lanternPrefix();
  if (prefix !== SANDBOX_PREFIX) throw new Error('Not in the sandbox');
  return `${prefix}${name}`;
};

/** What the last fill left: { build, at, event, gist } or null. */
async function filled() {
  const [raw] = await store([['GET', key('filled')]]);
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Every key of the sandbox's game removed, and nothing else (the fill's own lock stays). */
async function clearGame() {
  const prefix = key('');
  let cursor = '0';
  do {
    const [[next, found]] = await store([['SCAN', cursor, 'MATCH', `${prefix}*`, 'COUNT', 1000]]);
    cursor = String(next);
    const mine = (found || []).filter((k) => k.startsWith(prefix) && k !== key('filling'));
    if (mine.length) await store([['DEL', ...mine]]);
  } while (cursor !== '0');
}

/** Whether a Gist is the sandbox's: marked so, or new (map-state.json alone, holding {}). */
export function isSandboxGist(gist) {
  const files = gist?.files || {};
  const read = (name) => {
    try {
      return JSON.parse(files[name]?.content || 'null');
    } catch {
      return null;
    }
  };
  if (read(SANDBOX_FILE)?.sandbox === true) return true;
  const start = read('map-state.json');
  return (
    Object.keys(files).length === 1 &&
    start !== null &&
    typeof start === 'object' &&
    Object.keys(start).length === 0
  );
}

/** The sandbox's Gist filled: 'filled', 'not set', or 'refused' (not the sandbox's). */
async function fillGist(now) {
  if (!isGistConfigured()) return 'not set';
  const gist = await readGist({ timeoutMs: 5000 });
  if (!isSandboxGist(gist)) return 'refused';
  const files = gistSeed(now, { build: BUILD.id });
  // (files a test left behind go)
  for (const name of Object.keys(gist.files)) if (!(name in files)) files[name] = null;
  await writeGist(files, { description: 'Test player: invented data', timeoutMs: 8000 });
  return 'filled';
}

/** The invented data put back as new. */
async function fill({ event = EVENT, now = Date.now() } = {}) {
  // Not finished until the last step: a fill cut short is done again by the next request
  await store([['DEL', key('filled')]]);
  await clearGame();
  await store(lanternSeed(key(''), now));
  const running = event === 'none' ? null : await testEvent(event, { now });
  const gist = await fillGist(now).catch((err) => {
    console.warn('Sandbox Gist not filled:', err.message);
    return 'failed';
  });
  const done = { build: BUILD.id, at: now, event: running?.beacon?.event?.kind || 'none', gist };
  await store([['SET', key('filled'), JSON.stringify(done)]]);
  return done;
}

/**
 * The sandbox as this build needs it: filled if this build hasn't yet (or `force`), by one
 * request at a time; the others wait for it. An update that keeps the data only takes note of
 * the new build.
 */
async function ready({ force = false, event } = {}) {
  const until = Date.now() + WAIT_MS;
  for (;;) {
    const was = await filled();
    if (!force && was?.build === BUILD.id) return was;
    const [got] = await store([['SET', key('filling'), '1', 'NX', 'EX', LOCK_S]]);
    if (got === 'OK') {
      try {
        if (!force && was && BUILD.keep) {
          const kept = { ...was, build: BUILD.id, kept: true };
          await store([['SET', key('filled'), JSON.stringify(kept)]]);
          return kept;
        }
        return await fill({ event });
      } finally {
        await store([['DEL', key('filling')]]).catch(() => {});
      }
    }
    if (Date.now() > until) throw new Error('The sandbox is being filled; try again');
    await new Promise((r) => setTimeout(r, 400));
  }
}

/** The test player's requests (api/dashboard.js, once isTestPlayer has said yes). */
export async function testPlayerPage(req, res) {
  if (!isPlayerRequest(req))
    return res.status(403).json({ error: 'Not for the test player.', code: 'player_only' });
  const refill = req.method === 'POST';
  const event = String(req.body?.event || EVENT);
  if (refill && event !== 'none' && !EVENT_POOL.includes(event))
    return res.status(400).json({ error: 'Unknown event.' });
  try {
    const sandbox = await runInSandbox(() => ready(refill ? { force: true, event } : {}));
    return res.status(200).json({ sandbox, build: BUILD.id, players: Object.keys(PLAYERS) });
  } catch (err) {
    console.error('Test player:', err.message);
    return res.status(503).json({ error: 'The sandbox is not ready.', code: 'not_ready' });
  }
}
