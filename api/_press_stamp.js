// api/_press_stamp.js
// When a press was made, for the Lantern's races (owner, 2026-12-29). Helpers, not an endpoint.
//   - The website and the Activity: stamped by middleware.js, which Vercel runs near the
//     player. Signed, so a page can't send a time of its own.
//   - Discord's buttons: Discord's own time for the press, which is in the interaction's ID.
//     Discord's servers are in the US, so the player's way to them isn't taken off.
// A press with no good stamp counts from when the server got it, as before.

import { createToken, verifyToken } from './_tokens.js';

export const STAMP_HEADER = 'x-press-stamp';
const ACTION = 'press-stamp';
/** The furthest back a stamp counts: longer than any honest way here. */
export const STAMP_MAX_MS = 1000;
const DISCORD_EPOCH = 1420070400000n;

const secret = (env) => env.DISCORD_BOT_TOKEN || '';

/** The signed time for the header, or '' without the key. */
export function makeStamp(at, env = process.env) {
  return secret(env) ? createToken({ at, action: ACTION }, secret(env)) : '';
}

/** A time from elsewhere, kept to the last STAMP_MAX_MS (another clock can be a little off). */
const within = (at, now) =>
  Number.isFinite(at) ? Math.min(now, Math.max(now - STAMP_MAX_MS, at)) : now;

/** When a page's press was made (ms). */
export function pagePressAt(req, { now = Date.now(), env = process.env } = {}) {
  const stamp = verifyToken(req?.headers?.[STAMP_HEADER], secret(env), { action: ACTION });
  return within(stamp ? Number(stamp.at) : NaN, now);
}

/** When Discord took a press (ms), from its interaction's ID. */
export function discordPressAt(id, { now = Date.now() } = {}) {
  if (!/^\d{17,20}$/.test(String(id || ''))) return now;
  return within(Number((BigInt(id) >> 22n) + DISCORD_EPOCH), now);
}
