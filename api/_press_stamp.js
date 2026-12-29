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

/**
 * When a request reached Vercel near the player (ms): the time in the ID Vercel gives every
 * request ("lhr1::abcde-1798567247042-6c6118d76ec1"), so a middleware that had to wake up first,
 * as it does where few people play, doesn't cost its player that time. The ID's form isn't
 * promised by Vercel's documentation, so anything unexpected gives the time now. (A page that
 * sends an ID of its own changes only the part before the last "::": tried on dev, 2026-12-29.)
 */
export function arrivedAt(vercelId, now = Date.now()) {
  const at = Number(/::[a-z0-9]+-(\d{13})-[0-9a-f]+$/.exec(String(vercelId || ''))?.[1]);
  return at <= now && now - at <= STAMP_MAX_MS ? at : now;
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
