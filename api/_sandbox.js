// api/_sandbox.js
// The test player's sandbox (owner, 2026-12-28): a game and a Gist of its own on the test site,
// holding invented data only. The test site's normal data won't do for it: /devupdate fills
// that with real alliances' dashboards, and the owner's own test album is in its game.
//
// Work done inside runInSandbox() uses the sandbox's store keys (`ln:play:`, lanternPrefix),
// its Ably channel (boardChannel) and its Gist (gistConfig) instead of the test site's. Only
// the test site can be in it: on the live site `inSandbox()` is always false, whatever called
// it. Imports nothing, so any module may ask. Helpers, not an endpoint.

import { AsyncLocalStorage } from 'node:async_hooks';

const here = new AsyncLocalStorage();

/** The sandbox's store keys all start with this. */
export const SANDBOX_PREFIX = 'ln:play:';
/** The file that marks a Gist as the sandbox's: no other Gist is ever filled or read as it. */
export const SANDBOX_FILE = 'sandbox.json';

/** Whether this work is the test player's, on the test site. */
export const inSandbox = (env = process.env) =>
  env.VERCEL_ENV === 'preview' && here.getStore() === true;

/** Runs `fn` in the sandbox (refused anywhere but the test site). */
export function runInSandbox(fn) {
  if (process.env.VERCEL_ENV !== 'preview') throw new Error('The sandbox is on the test site only');
  return here.run(true, fn);
}
