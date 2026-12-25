// api/_web_push.js
// Web Push from the server, for phone alerts (owner, 2026-12-20: Keep the Lantern Lit's spark
// rounds, events, a fire nearly out and, if a player asks, stickers). Helpers, not an endpoint.
// No library: the message is encrypted as RFC 8291 says (aes128gcm, RFC 8188) and signed for the
// push service as RFC 8292 says (VAPID), with Node's own crypto. Tested against RFC 8291's
// example.
//
// Vercel: VAPID_PUBLIC_KEY (the browser subscribes with it; not a secret) and
// VAPID_PRIVATE_KEY (Sensitive; never in the repository), both base64url (docs/HOWTO.md).

import crypto from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s || ''), 'base64url');
const hkdf = (salt, ikm, info, length) =>
  Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, length));

/** Only real push services (the address comes from a browser, so from anyone). */
// The push services' own hosts (2026-12-23: any *.googleapis.com or *.mozilla.com passed):
// Chrome and Android (FCM), Safari and iOS, Firefox, Edge and Windows.
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|([a-z0-9-]+\.)?push\.apple\.com|([a-z0-9-]+\.)?push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export function pushEndpointOk(endpoint) {
  try {
    const u = new URL(String(endpoint));
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

/** A subscription as the browser gives it, checked: { endpoint, p256dh, auth } or null. */
export function cleanSubscription(sub) {
  const endpoint = String(sub?.endpoint || '');
  const p256dh = String(sub?.keys?.p256dh || sub?.p256dh || '');
  const auth = String(sub?.keys?.auth || sub?.auth || '');
  if (endpoint.length > 600 || !pushEndpointOk(endpoint)) return null;
  const pub = fromB64u(p256dh);
  if (pub.length !== 65 || pub[0] !== 4 || fromB64u(auth).length !== 16) return null;
  return { endpoint, p256dh: b64u(pub), auth: b64u(fromB64u(auth)) };
}

/**
 * The encrypted body for one subscription (RFC 8291). `local` and `salt` only for the test:
 * otherwise a new key pair and salt for every message, as the RFC requires.
 */
export function encryptPush(sub, payload, { local = null, salt = crypto.randomBytes(16) } = {}) {
  const uaPublic = fromB64u(sub.p256dh);
  const authSecret = fromB64u(sub.auth);
  const ecdh = crypto.createECDH('prime256v1');
  if (local) ecdh.setPrivateKey(local);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const ikm = hkdf(
    authSecret,
    shared,
    Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]),
    32,
  );
  const key = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const cipher = crypto.createCipheriv('aes-128-gcm', key, nonce);
  // One record: the text, then 0x02 (the last record's mark)
  const text = Buffer.concat([Buffer.from(payload), Buffer.from([2])]);
  const body = Buffer.concat([cipher.update(text), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, body]);
}

/** The site's VAPID keys, or null when they aren't set (push is then off). */
export function vapidConfig(env = process.env) {
  const publicKey = String(env.VAPID_PUBLIC_KEY || '').trim();
  // (a key with leading zero bytes can come out shorter: padded back to 32)
  const raw = fromB64u(String(env.VAPID_PRIVATE_KEY || '').trim());
  const d =
    raw.length >= 30 && raw.length < 32 ? Buffer.concat([Buffer.alloc(32 - raw.length), raw]) : raw;
  const pub = fromB64u(publicKey);
  if (pub.length !== 65 || pub[0] !== 4 || d.length !== 32) return null;
  return { publicKey: b64u(pub), d, pub };
}

/** The Authorization header for a push service (RFC 8292): signed for that service, 12 hours. */
export function vapidHeader(
  endpoint,
  cfg,
  { now = Date.now(), subject = 'https://la-s78.app' } = {},
) {
  const part = (o) => b64u(JSON.stringify(o));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(now / 1000) + 12 * 3600,
    sub: subject,
  })}`;
  const key = crypto.createPrivateKey({
    format: 'jwk',
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: b64u(cfg.d),
      x: b64u(cfg.pub.subarray(1, 33)),
      y: b64u(cfg.pub.subarray(33)),
    },
  });
  const sig = crypto.sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${unsigned}.${b64u(sig)}, k=${cfg.publicKey}`;
}

/**
 * Sends one message. ttl: seconds the push service keeps it for a phone that's off (old news
 * is dropped). topic: a newer message with the same topic replaces one still waiting.
 * Returns { ok, status, gone } (gone: the subscription has ended; forget it). Never throws.
 */
export async function sendPush(
  sub,
  payload,
  { ttl = 60, topic = '', urgency = 'normal', env = process.env, fetchImpl = fetch, now } = {},
) {
  const cfg = vapidConfig(env);
  if (!cfg) return { ok: false, status: 0, gone: false };
  if (!pushEndpointOk(sub?.endpoint)) return { ok: false, status: 0, gone: true };
  try {
    const res = await fetchImpl(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: vapidHeader(sub.endpoint, cfg, { now }),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(Math.max(0, Math.round(ttl))),
        Urgency: urgency,
        ...(topic
          ? {
              Topic: String(topic)
                .replace(/[^A-Za-z0-9_-]/g, '')
                .slice(0, 32),
            }
          : {}),
      },
      body: encryptPush(sub, typeof payload === 'string' ? payload : JSON.stringify(payload)),
      // (a push service never sends us elsewhere; an address that does isn't one)
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 };
  } catch {
    return { ok: false, status: 0, gone: false };
  }
}
