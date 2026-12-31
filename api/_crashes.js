// api/_crashes.js
// Page crashes: what broke in the site's own scripts on people's screens (owner, 2026-12-31: which
// data would be "most useful to collect for debugging … while maintaining a reasonable degree of
// player privacy"). Helpers, not an endpoint; through /api/dashboard:
//   POST { action: 'crash', … }   from any page, signed in or not (js/crash-report.js)
//   GET  ?crashes=1[&days=7|31][&set=on|off][&fixed=<id>]   Stewards: the card (js/crash-card.js)
//
// Kept (keyPrefix, api/_map_session.js), never who: no ID, name, address (IP) or sign-in:
//   <prefix>crash:<day>      hash of counts for that UTC day: `n:<id>` times, `p:<id>:<page>`,
//                            `w:<id>:<browser>:<device>`, `l:<id>:<lang>`, `all` and `new`
//   <prefix>crash-of:<id>    hash: `what` JSON { name, message, at }, first, last (ms), v (the
//                            script's fingerprint when last seen), fixed (ms), fixedV
//   <prefix>crash-on         '0' while paused
// for KEEP_DAYS days. A crash is known by its kind and where in the script it broke (browsers word
// the same one differently). As anyone can send one, a day takes at most MOST_A_DAY reports and
// NEW_A_DAY crashes not seen before.

import { createHash } from 'node:crypto';
import { keyPrefix, store } from './_map_session.js';
import { say } from './_messages.js';

export const KEEP_DAYS = 31;
export const MOST_A_DAY = 1000;
export const NEW_A_DAY = 50;
const DAY_MS = 24 * 3600 * 1000;
const KEEP_S = (KEEP_DAYS + 1) * 24 * 3600;
/** Marked fixed, the same copy of the script may go on breaking in pages left open, this long. */
const OLD_COPY_MS = DAY_MS;

const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
const dayKey = (env, day) => `${keyPrefix(env)}crash:${day}`;
const ofKey = (env, id) => `${keyPrefix(env)}crash-of:${id}`;
const onKey = (env) => `${keyPrefix(env)}crash-on`;

const LANGS = ['en', 'de', 'es', 'fr', 'it', 'ru', 'tr', 'uk'];
const NATIVE = /^(Type|Reference|Range|Syntax|URI|Eval|Internal)Error$/;

/**
 * A browser's own message without anything a player may have typed: no addresses or long numbers,
 * and quoted words only where they are the script's own (a property it read, or its source); none
 * from a SyntaxError, which quotes the data it couldn't read.
 */
export function cleanMessage(name, message) {
  if (!NATIVE.test(name)) return '';
  return String(message || '')
    .slice(0, 400)
    .replace(/[a-z][a-z-]*:\/\/\S+/gi, '…')
    .replace(/\S+@\S+/g, '…')
    .replace(name === 'SyntaxError' ? /["'“`].*["'”`]/g : /$^/, '"…"')
    .replace(/(evaluating )?(?<!\w)(["'`])(.*?)\2(?=\W|$)/g, (all, source, quote, word) => {
      const code = source ? /^[\x20-\x7e]*$/.test(word) : /^[a-z_$][\w$]{0,40}$/.test(word);
      return `${source || ''}${quote}${code ? word : '…'}${quote}`;
    })
    .replace(/\d{4,}/g, '#')
    .replace(/[^\P{C}]/gu, ' ')
    .slice(0, 200)
    .trim();
}

/** The browser and device from the User-Agent, as words of our own (the rest of it isn't kept). */
export function browserOf(agent, activity) {
  const ua = String(agent || '');
  const device = /iPhone|iPod/.test(ua)
    ? 'iphone'
    : /iPad/.test(ua)
      ? 'ipad'
      : /Android/.test(ua)
        ? 'android'
        : /Windows/.test(ua)
          ? 'windows'
          : /Macintosh/.test(ua)
            ? 'mac'
            : 'other';
  const browser = activity
    ? 'activity'
    : /Edg(A|iOS)?\//.test(ua)
      ? 'edge'
      : /SamsungBrowser\//.test(ua)
        ? 'samsung'
        : /OPR\//.test(ua)
          ? 'opera'
          : /Firefox\/|FxiOS\//.test(ua)
            ? 'firefox'
            : /; wv\)/.test(ua)
              ? 'inapp'
              : /Chrome\/|CriOS\//.test(ua)
                ? 'chrome'
                : /Safari\//.test(ua)
                  ? 'safari'
                  : /iPhone|iPad/.test(ua)
                    ? 'inapp'
                    : 'other';
  return `${browser}:${device}`;
}

/** A page's address without its language, or '' for one the site can't have. */
export function pageOf(path) {
  const p = String(path || '').replace(/^\/([a-z]{2})(?=\/|$)/, (all, l) =>
    LANGS.includes(l) ? '' : all,
  );
  const page = !p || p.endsWith('/') ? `${p || '/'}index.html` : p;
  return /^\/[a-z0-9/_-]{1,80}(\.html)?$/i.test(page) ? page : '';
}

/** A report as kept, or null for anything that isn't one. */
export function readReport(body, agent) {
  const name = String(body?.name || '');
  const at = (Array.isArray(body?.at) ? body.at : [])
    .slice(0, 4)
    .map((x) => ({
      file: String(x?.file || ''),
      line: Number(x?.line),
      fn: /^[\w$.<> ]{1,60}$/.test(x?.fn) ? x.fn : '',
      v: /^[\w-]{1,20}$/.test(x?.v) ? x.v : '',
    }))
    .filter(
      (x) =>
        /^([\w.-]{1,60}\.m?js|page)$/.test(x.file) &&
        Number.isInteger(x.line) &&
        x.line >= 0 &&
        x.line < 1e6,
    );
  const page = pageOf(body?.page);
  if (!/^[A-Za-z]{1,40}$/.test(name) || !at.length || !page) return null;
  const [{ file, line, v }] = at;
  // (a script inside a page: line 40 of one page isn't line 40 of another)
  const place = file === 'page' ? page : file;
  return {
    id: createHash('sha256').update(`${name}|${place}|${line}`).digest('hex').slice(0, 12),
    what: JSON.stringify({ name, message: cleanMessage(name, body.message), at }),
    v,
    page,
    where: browserOf(agent, body.activity === true),
    lang: LANGS.includes(body.lang) ? body.lang : 'en',
  };
}

// Paused, or full for the day: nothing kept. KEYS: the day, the crash, the switch.
const NOTE_SCRIPT = `
if redis.call('GET', KEYS[3]) == '0' then return 0 end
if tonumber(redis.call('HGET', KEYS[1], 'all') or '0') >= tonumber(ARGV[1]) then return 0 end
if redis.call('EXISTS', KEYS[2]) == 0 then
  if tonumber(redis.call('HGET', KEYS[1], 'new') or '0') >= tonumber(ARGV[2]) then return 0 end
  redis.call('HINCRBY', KEYS[1], 'new', 1)
  redis.call('HSET', KEYS[2], 'first', ARGV[4])
end
redis.call('HSET', KEYS[2], 'what', ARGV[5], 'last', ARGV[4], 'v', ARGV[6])
redis.call('HINCRBY', KEYS[1], 'all', 1)
for i = 7, #ARGV do redis.call('HINCRBY', KEYS[1], ARGV[i], 1) end
redis.call('EXPIRE', KEYS[1], ARGV[3])
redis.call('EXPIRE', KEYS[2], ARGV[3])
return 1`;

/** Keeps a report. Returns whether it was kept. */
export async function noteCrash(report, { now = Date.now(), env = process.env } = {}) {
  const { id, what, v, page, where, lang } = report;
  const fields = [`n:${id}`, `p:${id}:${page}`, `w:${id}:${where}`, `l:${id}:${lang}`];
  const keys = [dayKey(env, dayOf(now)), ofKey(env, id), onKey(env)];
  const args = [MOST_A_DAY, NEW_A_DAY, KEEP_S, now, what, v, ...fields];
  const [kept] = await store([['EVAL', NOTE_SCRIPT, keys.length, ...keys, ...args]], { env });
  return kept === 1;
}

const flat = (h) => {
  const list = Array.isArray(h) ? h : Object.entries(h || {}).flat();
  return Object.fromEntries(list.flatMap((k, i) => (i % 2 ? [] : [[k, list[i + 1]]])));
};
const most = (counts) => Object.entries(counts || {}).sort((a, b) => b[1] - a[1]);

/**
 * For the Stewards' card: { on, keep, days, list: [{ id, name, message, at, n, isNew, first, last,
 * each: [a day's times, oldest first], pages, where, langs: [[which, times]] }] }, the newest
 * first. One marked fixed is left out until it happens again.
 */
export async function readCrashes({ days = 7, now = Date.now(), env = process.env } = {}) {
  const span = Number(days) === KEEP_DAYS ? KEEP_DAYS : 7;
  const keys = Array.from({ length: span }, (_, i) => dayOf(now - (span - 1 - i) * DAY_MS));
  const [on, ...hashes] = await store(
    [['GET', onKey(env)], ...keys.map((d) => ['HGETALL', dayKey(env, d)])],
    { env },
  );
  const by = new Map();
  hashes.forEach((h, i) => {
    for (const [field, value] of Object.entries(flat(h))) {
      const m = /^([npwl]):([0-9a-f]{12})(?::(.+))?$/.exec(field);
      if (!m) continue;
      const [, kind, id, which] = m;
      if (!by.has(id)) by.set(id, { n: 0, each: Array(span).fill(0), p: {}, w: {}, l: {} });
      const c = by.get(id);
      const n = Number(value) || 0;
      if (kind === 'n') {
        c.n += n;
        c.each[i] += n;
      } else c[kind][which] = (c[kind][which] || 0) + n;
    }
  });
  const ids = [...by.keys()];
  const infos = ids.length
    ? await store(
        ids.map((id) => ['HGETALL', ofKey(env, id)]),
        { env },
      )
    : [];
  const list = [];
  ids.forEach((id, i) => {
    const info = flat(infos[i]);
    if (!info.what) return;
    const [first, last, fixed] = [info.first, info.last, info.fixed].map((x) => Number(x) || 0);
    const wait = fixed && info.v && info.v === info.fixedV ? OLD_COPY_MS : 0;
    if (fixed && last <= fixed + wait) return;
    const { n, each, p, w, l } = by.get(id);
    const isNew = Boolean(fixed) || now - first < DAY_MS;
    list.push({
      id,
      ...JSON.parse(info.what),
      ...{ n, isNew, first, last, each },
      ...{ pages: most(p), where: most(w), langs: most(l) },
    });
  });
  list.sort((a, b) => b.isNew - a.isNew || b.last - a.last);
  return { now, on: on !== '0', keep: KEEP_DAYS, days: keys, list };
}

const FIX_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
redis.call('HSET', KEYS[1], 'fixed', ARGV[1], 'fixedV', redis.call('HGET', KEYS[1], 'v') or '')
return 1`;

export const isCrashReport = (req) => req.method === 'POST' && req.body?.action === 'crash';
export const isCrashRequest = (req) => req.method === 'GET' && Boolean(req.query?.crashes);

/** Whether a report came from a page of this site (or of its Discord Activity). */
function fromHere(req) {
  try {
    const { host } = new URL(req.headers.origin);
    return host === req.headers.host || /^\d+\.discordsays\.com$/.test(host);
  } catch {
    return false;
  }
}

/** A page's report: always the same empty answer, kept or not. */
export async function takeCrash(req, res) {
  try {
    const report = fromHere(req) && readReport(req.body, req.headers['user-agent']);
    if (report) await noteCrash(report);
  } catch (err) {
    console.warn('Page crash not kept:', err.message);
  }
  return res.status(200).json({ ok: true });
}

/** The card, Stewards only. */
export async function crashSteward(req, res, { steward, env = process.env, now = Date.now() }) {
  if (!steward) return res.status(403).json({ error: say('api_dashboard.stewards_only') });
  try {
    const { set, fixed, days } = req.query;
    if (['on', 'off'].includes(set)) await store([['SET', onKey(env), set === 'on' ? '1' : '0']]);
    if (/^[0-9a-f]{12}$/.test(fixed || ''))
      await store([['EVAL', FIX_SCRIPT, 1, ofKey(env, fixed), now]], { env });
    return res.status(200).json(await readCrashes({ days, now, env }));
  } catch (err) {
    console.error('Page crashes:', err);
    return res.status(503).json({ error: err.message });
  }
}
