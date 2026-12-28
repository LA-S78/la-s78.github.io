// api/_test_steward.js
// The test Steward (owner, 2026-12-13): lets Claude try Steward features on the test site
// (dev.la-s78.app) end to end, without a Discord sign-in. It is NOT a sign-in: no login pass
// is made, and every endpoint but the Steward tools page ignores it. A request counts as the
// test Steward only when ALL of these hold:
//
//   1. the deployment is a Vercel preview (VERCEL_ENV, set by Vercel, never by a person): the
//      live site refuses it even if TEST_STEWARD_KEY were set there by mistake. A preview only
//      ever uses the test Gist (api/_gist.js), so live data is out of reach;
//   2. TEST_STEWARD_KEY is set (Vercel, Preview only; 24 characters or more) and the request's
//      X-Test-Steward-Key header matches it (compared in constant time);
//   3. it asks for one of the actions in TEST_STEWARD_ACTIONS: GET ?steward=<action> only.
//
// Keep the allowlist small. Many Steward actions reach outside the test Gist (Discord roles
// and messages through the live bot, the game tracker's daily lookups, alliance pictures):
// one is added only after checking it touches nothing but the test Gist, and with a line in
// docs/DECISIONS.md. Helpers, not an endpoint.

import crypto from 'crypto';

/** The Steward tools actions (?steward=…) the test Steward may use; nothing else. */
export const TEST_STEWARD_ACTIONS = new Set([
  'overview', // the page itself (a reduced overview: see _steward_tools.js)
  'pauses', // season pauses and the rotation card
  'pause-save',
  'pause-end',
  'rotation-preview',
  'fix-save',
  'fix-undo',
  'map-seasons', // which servers are on Season 2's map: map-seasons.json in this Gist only
  'map-seasons-save',
  'settings', // which settings this deployment has, by name (api/_settings_check.js): no values
]);

const HEADER = 'x-test-steward-key';
const MIN_KEY = 24;

/** The session stood in for the test Steward (never a login pass; never isSteward). */
const SESSION = Object.freeze({
  uid: 'test-steward',
  name: 'Test Steward',
  role: 'Steward',
  alliance: '',
  testSteward: true,
});

/**
 * The test Steward's stand-in session for this request, or null when it isn't one (see the
 * conditions above). Every caller asks again: nothing about it is remembered.
 */
export function testSteward(req, env = process.env) {
  if (env.VERCEL_ENV !== 'preview') return null;
  const key = String(env.TEST_STEWARD_KEY || '').trim();
  if (key.length < MIN_KEY) return null;
  if (req?.method !== 'GET') return null;
  if (!TEST_STEWARD_ACTIONS.has(String(req.query?.steward || ''))) return null;
  const sent = String(req.headers?.[HEADER] || '').trim();
  const a = crypto.createHash('sha256').update(sent).digest();
  const b = crypto.createHash('sha256').update(key).digest();
  if (!sent || !crypto.timingSafeEqual(a, b)) return null;
  return SESSION;
}
