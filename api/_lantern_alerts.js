// api/_lantern_alerts.js
// Phone alerts for Keep the Lantern Lit (owner, 2026-12-20: "the phone notifications"): Web
// Push to devices that asked for it on the game's page, even with the page closed. Helpers,
// not an endpoint; the page saves a device through /api/dashboard (`lantern-device`).
//
// What is sent: a spark round starting, an event starting, the fire nearly out (all on by
// default), and a sticker falling (only for devices that ask: owner's choice, as most are
// claimed before a phone buzzes). Each with a short life (TTL), so a phone that was off isn't
// told old news, and a topic, so a newer one replaces one still waiting.
//
// Devices: one hash, <prefix>push:subs, a field per device (a hash of its address) holding
// { endpoint, p256dh, auth, uid, lang, path, drops, quiet, at }. At most MAX_DEVICES a player (the
// oldest goes) and MAX_ALL in all; a device not seen for DEVICE_DAYS days is dropped, and one
// its push service says has ended (404/410) at once. The page saves its device again on every
// visit, which keeps it fresh. Off without the VAPID keys (api/_web_push.js).

import crypto from 'node:crypto';
import { getWaitUntil } from './_after_response.js';
import { store } from './_map_session.js';
import { LANGUAGES, inLocale, say } from './_messages.js';
import { cleanSubscription, sendPush, vapidConfig } from './_web_push.js';

export const MAX_DEVICES = 3;
export const MAX_ALL = 500;
export const DEVICE_DAYS = 30;
const DAY_MS = 24 * 3600 * 1000;
export const KINDS = ['round', 'event', 'low', 'drop'];
/**
 * The fire is "nearly out" with this long left (and told once each time), but only once it
 * smolders (under 40% oil, STEADY in api/_lantern.js): from level 27 a full fire lasts less than
 * 15 minutes, so by time alone it was "nearly out" while full (owner, 2026-12-27). Up to level 20
 * 15 minutes is under 40% anyway (but in a gale), so nothing changes there.
 */
export const LOW_MS = 15 * 60 * 1000;
export const LOW_OIL = 40;

const subsKey = (prefix) => `${prefix}push:subs`;
const lowKey = (prefix) => `${prefix}push:low`;
const idOf = (endpoint) => crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 24);
/** The game's page, in a language (only this page: the alert opens it). */
const PATH = /^\/(?:[a-z]{2}\/)?lantern\.html$/;

function parse(raw) {
  const out = [];
  const list = Array.isArray(raw) ? raw : [];
  for (let i = 0; i + 1 < list.length; i += 2) {
    try {
      out.push([list[i], JSON.parse(list[i + 1])]);
    } catch {
      out.push([list[i], null]);
    }
  }
  return out;
}

/** The hour (0 to 23) it is in a time zone, or null for a zone this server doesn't know. */
function hourIn(tz, now) {
  try {
    return Number(
      new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(
        now,
      ),
    );
  } catch {
    return null;
  }
}

/**
 * A device's quiet hours as the page sends them, { from, to, tz } (whole hours of the player's
 * own day; from 23 to 7 goes over midnight), or null for none (or nonsense).
 */
export function cleanQuiet(q) {
  if (!q || typeof q !== 'object') return null;
  const { from, to } = q;
  const tz = String(q.tz || '').slice(0, 60);
  const hour = (h) => Number.isInteger(h) && h >= 0 && h <= 23;
  if (!hour(from) || !hour(to) || from === to || !tz || hourIn(tz, 0) == null) return null;
  return { from, to, tz };
}

/** Whether it's within those quiet hours now. */
export function isQuiet(quiet, now = Date.now()) {
  if (!quiet) return false;
  const h = hourIn(quiet.tz, now);
  if (h == null) return false;
  const { from, to } = quiet;
  return from < to ? h >= from && h < to : h >= from || h < to;
}

/**
 * Saves (or refreshes) a player's device. Returns { ok: true, drops } or { error } (a bad
 * subscription, or too many devices in all).
 */
export async function saveDevice(
  prefix,
  uid,
  raw,
  { drops = false, quiet = null, lang = 'en', path = '', env = process.env, now = Date.now() } = {},
) {
  const sub = cleanSubscription(raw);
  if (!sub || !/^\d{1,25}$/.test(String(uid || ''))) return { error: 'bad' };
  const id = idOf(sub.endpoint);
  const [all] = await store([['HGETALL', subsKey(prefix)]], { env });
  const devices = parse(all);
  const old = (d) => !d || now - Number(d.at || 0) > DEVICE_DAYS * DAY_MS;
  const drop = devices.filter(([k, d]) => k !== id && old(d)).map(([k]) => k);
  const mine = devices
    .filter(([k, d]) => k !== id && !old(d) && d.uid === String(uid))
    .sort((a, b) => b[1].at - a[1].at);
  drop.push(...mine.slice(MAX_DEVICES - 1).map(([k]) => k));
  const known = devices.some(([k]) => k === id);
  if (!known && devices.length - drop.length >= MAX_ALL) return { error: 'full' };
  const device = {
    ...sub,
    uid: String(uid),
    lang: LANGUAGES.includes(lang) ? lang : 'en',
    path: PATH.test(path) ? path : '/lantern.html',
    drops: drops === true,
    quiet: cleanQuiet(quiet),
    at: now,
  };
  await store(
    [
      ['HSET', subsKey(prefix), id, JSON.stringify(device)],
      ...(drop.length ? [['HDEL', subsKey(prefix), ...drop]] : []),
    ],
    { env },
  );
  return { ok: true, drops: device.drops };
}

/** Forgets a device (only its own player's). */
export async function forgetDevice(prefix, uid, endpoint, { env = process.env } = {}) {
  const id = idOf(String(endpoint || ''));
  const [raw] = await store([['HGET', subsKey(prefix), id]], { env });
  let d = null;
  try {
    d = raw ? JSON.parse(raw) : null;
  } catch {
    d = null;
  }
  if (d && d.uid !== String(uid)) return false;
  await store([['HDEL', subsKey(prefix), id]], { env });
  return true;
}

/** An alert's words, in a language. */
function words(kind, vars) {
  const key = kind === 'event' ? `api_lantern.push_${vars.event}` : `api_lantern.push_${kind}`;
  return { title: say('api_lantern.push_title'), body: say(key, vars) };
}

/**
 * Sends an alert to every device that wants it (`except`: the player who caused it). `ttl` in
 * seconds. Returns { sent, gone }. Never throws.
 */
export async function sendAlert(
  kind,
  {
    prefix,
    vars = {},
    ttl = 60,
    except = '',
    env = process.env,
    now = Date.now(),
    fetchImpl = fetch,
  } = {},
) {
  try {
    if (!vapidConfig(env) || !KINDS.includes(kind) || ttl <= 0) return { sent: 0, gone: 0 };
    const [all] = await store([['HGETALL', subsKey(prefix)]], { env });
    const devices = parse(all);
    const stale = devices
      .filter(([, d]) => !d || now - Number(d.at || 0) > DEVICE_DAYS * DAY_MS)
      .map(([k]) => k);
    const to = devices.filter(
      ([k, d]) =>
        !stale.includes(k) &&
        (kind !== 'drop' || d.drops) &&
        !isQuiet(d.quiet, now) &&
        d.uid !== String(except || ''),
    );
    const results = await Promise.all(
      to.map(([k, d]) => {
        const said = inLocale(d.lang, () => words(kind, vars));
        const payload = { ...said, url: d.path, tag: `ln-${kind}`, at: now };
        return sendPush(d, payload, {
          ttl,
          topic: `ln${kind}`,
          urgency: 'high',
          env,
          fetchImpl,
          now,
        }).then((r) => [k, r]);
      }),
    );
    const gone = [...stale, ...results.filter(([, r]) => r.gone).map(([k]) => k)];
    if (gone.length) await store([['HDEL', subsKey(prefix), ...gone]], { env });
    return { sent: results.filter(([, r]) => r.ok).length, gone: gone.length };
  } catch (err) {
    console.error(`Lantern alert (${kind}) not sent:`, err.message);
    return { sent: 0, gone: 0 };
  }
}

/** sendAlert after the answer where Vercel allows it (else before); never fails the caller. */
export async function alertLater(kind, opts) {
  const job = sendAlert(kind, opts);
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job;
}

/**
 * The fire nearly out (the 1- and 5-minute checks; `oil`: % left): told once while it lasts. The
 * store's key is set only if missing, and lives until just after the fire would go cold, so the
 * two checks never both tell it, and a later low fire (after more stokes) is told again (no
 * longer wait than that: owner, 2026-12-27, "no 16 minute delay").
 */
export async function alertIfLow(
  prefix,
  coldAt,
  { oil = 0, env = process.env, now = Date.now() } = {},
) {
  if (!coldAt || coldAt <= now || coldAt - now > LOW_MS || oil >= LOW_OIL || !vapidConfig(env))
    return false;
  const [set] = await store(
    [['SET', lowKey(prefix), String(coldAt), 'NX', 'PX', Math.ceil(coldAt - now) + 60000]],
    { env },
  );
  if (set !== 'OK') return false;
  await alertLater('low', {
    prefix,
    env,
    now,
    ttl: Math.floor((coldAt - now) / 1000),
    vars: { n: Math.max(1, Math.round((coldAt - now) / 60000)) },
  });
  return true;
}

/** An event that just started (a gale, an oil thief, a caravan, damp wood): told while it runs. */
export async function alertEvent(prefix, ev, { env = process.env, now = Date.now() } = {}) {
  if (!ev?.kind || !(ev.until > now)) return;
  await alertLater('event', {
    prefix,
    env,
    now,
    ttl: Math.floor((ev.until - now) / 1000),
    vars: { event: ev.rescue ? 'rescue' : ev.kind },
  });
}

/** For Steward Tools: whether alerts are on (the public key's last characters) and devices. */
export async function deviceStatus(prefix, { env = process.env } = {}) {
  const cfg = vapidConfig(env);
  if (!cfg) return { on: false };
  const [n] = await store([['HLEN', subsKey(prefix)]], { env });
  return { on: true, key: cfg.publicKey.slice(-6), devices: Number(n) || 0 };
}
