// api/_board_push.js
// Live updates for the planning board (owner, 2026-12-14; Season 2's map, step 6b,
// docs/STANDING-BOARD-PLAN.md), through Ably (a realtime service; free plan). Without it the
// open pages ask the server every few seconds; with it, the server tells them:
//
// - After every change, api/_map_session.js reads the board once and publishes it to the
//   board's channel here (Ably's REST API with the key: one plain HTTP call, no package). The
//   message carries the board itself, so pages don't read the store back.
// - A page gets a token for that channel from /api/dashboard (?map-session=token): R4s, R5s and
//   Stewards only, as the board itself. It may listen and say it's here (Ably's presence), not
//   publish: only the server does. The token is a JWT signed with the key's secret here, so
//   no call to Ably is needed to make one.
// - Who's here comes from Ably's presence. People are known to Ably by a code made from their
//   Discord ID with the key's secret (not the ID itself).
//
// ABLY_API_KEY (Vercel, Sensitive; "appId.keyId:secret"): a separate Ably app for the test site
// keeps its boards apart (the channel names start with the deployment too). Not set: no push,
// and the pages keep checking (api/_map_session.js).

import { inSandbox } from './_sandbox.js';
import { createHmac } from 'node:crypto';

/** Ably's address (its default endpoint); the Activity reaches it through a URL mapping. */
export const ABLY_HOST = 'main.realtime.ably.net';
const TOKEN_SECONDS = 60 * 60;

/** The key's name and secret, or null when push isn't set up. */
export function pushConfig(env = process.env) {
  const m = /^([\w-]+\.[\w-]+):(.+)$/.exec(String(env.ABLY_API_KEY || '').trim());
  return m ? { keyName: m[1], secret: m[2], key: m[0] } : null;
}

/**
 * What Stewards may see of the key (2026-12-20: Ably refused it with a 401 and the owner was
 * sure of the key): its name (the public part before the colon, which Ably's dashboard shows),
 * and whether the secret holds characters an Ably secret never has (quotes, spaces), a sign
 * of a paste gone wrong. Never the secret itself. Null without a key.
 */
export function pushKeyInfo(env = process.env) {
  const cfg = pushConfig(env);
  if (!cfg) return null;
  return { keyName: cfg.keyName, odd: /["'`\s]/.test(cfg.secret) };
}

/** Ably's error, as its code and message ("40160 …"), from a refused request's answer. */
async function ablyError(res) {
  try {
    const { error } = await res.json();
    if (error && typeof error === 'object')
      return [error.code, String(error.message || '').slice(0, 200)].filter(Boolean).join(' ');
  } catch {
    // not Ably's JSON
  }
  return '';
}

/** The board's channel: the deployment (live, dev, local) and the board (s1, s2). */
export function boardChannel(env, id) {
  const site =
    env.VERCEL_ENV === 'production' ? 'live' : env.VERCEL_ENV === 'preview' ? 'dev' : 'local';
  const where = inSandbox(env) ? 'play' : site; // the test player's own game (api/_sandbox.js)
  return `board:${where}:${id}`;
}

/** The Lantern's channel (spark rounds on the page, step S4b): one per deployment. */
export function lanternChannel(env) {
  return boardChannel(env, 'x').replace(/^board:(\w+):x$/, 'lantern:$1');
}

/** A person's code in Ably: from their Discord ID and the key's secret, so the ID isn't shown. */
export function pushClientId(cfg, uid, scope = 'board') {
  return createHmac('sha256', cfg.secret).update(`${scope}:${uid}`).digest('hex').slice(0, 20);
}

const b64url = (v) =>
  Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

/**
 * A token (Ably JWT) for one channel: listen and presence only (`listen`: listen only), an hour
 * long (the page asks for a new one when it runs out).
 */
export function boardToken(cfg, { channel, clientId, now = Date.now(), listen = false }) {
  const iat = Math.floor(now / 1000);
  const header = { typ: 'JWT', alg: 'HS256', kid: cfg.keyName };
  const claims = {
    iat,
    exp: iat + TOKEN_SECONDS,
    'x-ably-capability': JSON.stringify({
      [channel]: listen ? ['subscribe'] : ['subscribe', 'presence'],
    }),
    'x-ably-clientId': clientId,
  };
  const body = `${b64url(header)}.${b64url(claims)}`;
  const sig = createHmac('sha256', cfg.secret).update(body).digest('base64url');
  return { token: `${body}.${sig}`, expires: (iat + TOKEN_SECONDS) * 1000 };
}

/** The server's name in Ably when it publishes. */
export const SERVER_CLIENT_ID = 'la-s78-server';

/** Sends the board to everyone listening (errors are logged: the pages' checks catch up). */
export async function publishBoard(cfg, channel, data, name = 'board') {
  try {
    const res = await fetch(
      `https://${ABLY_HOST}/channels/${encodeURIComponent(channel)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(cfg.key).toString('base64')}`,
          // The server names itself: a channel rule may refuse unnamed senders (40161)
          'X-Ably-ClientId': Buffer.from(SERVER_CLIENT_ID).toString('base64'),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name,
          clientId: SERVER_CLIENT_ID,
          data: JSON.stringify(data),
          encoding: 'json',
        }),
        signal: AbortSignal.timeout(4000),
      },
    );
    // With Ably's own code: 40160 no permission on the channel, 40101/40400 a bad key,
    // 40161 a channel rule wants a named sender
    if (!res.ok) console.error(`Push (${name}):`, res.status, await ablyError(res));
    return res.ok;
  } catch (err) {
    console.error(`Push (${name}):`, err.message);
    return false;
  }
}
