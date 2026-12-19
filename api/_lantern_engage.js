// api/_lantern_engage.js
// Keep the Lantern Lit's engagement tracker (owner, 2026-12-17: "temporary user tracker to
// measure engagement"; players said stickers are harder to catch on the website, and the
// owner wanted to see how the website, the Activity and Discord are actually used). Helpers,
// not an endpoint. Stewards read it on Steward Tools (?lantern=engagement, js/lantern-engage.js).
//
// What's kept, per UTC day, for 31 days (then the store drops it):
//   <prefix>eng:<day>         hash: `<via>:<event>` counts; `<via>:claim_ms` the summed time
//                             from a sticker dropping to its claim (with `<via>:claim`, an
//                             average); `h:<via>:<hour>` events by hour (UTC)
//   <prefix>engu:<day>:<via>  HyperLogLog of the players seen there: how many different
//                             players, as an estimate (all three together give everyone, read
//                             as one count); the IDs themselves can't be read back out (only a
//                             hash of each goes in)
// via: web (the website), activity (the Discord Activity), discord (the bot's commands and
// buttons). Only what a player does is counted: the page's first look ("open"), not its
// 30-second checks, and not Stewards' tools.
//
// Cost (owner, 2026-12-17: the free store's 500,000 commands a month): 3 store commands an
// event (4 for a claim); each key's expiry is set once an hour per server, not every time.
//
// Paused unless a Steward resumes it (owner, 2026-12-19: "add a pause/resume button … make the
// default state paused"): it counts only while <prefix>eng-on is "1" (Steward Tools' card).
// Each event reads that switch first, from the store's one-minute memory (api/_map_session.js),
// so a paused tracker costs almost nothing; a pause or resume reaches other servers within a
// minute. What was counted stays readable while paused.

import { createHash } from 'node:crypto';
import { store } from './_map_session.js';
import { getWaitUntil } from './_after_response.js';

export const VIAS = ['web', 'activity', 'discord'];
export const EVENTS = [
  'open',
  'stoke',
  'claim',
  'late',
  'catch',
  'album',
  'reroll',
  'burn',
  'merge',
  'alt',
  'shop',
  'give',
  'buy',
  'share',
  'stats',
  'refresh',
  'event',
];
/** Days kept (and the most a Steward can ask for). */
export const KEEP_DAYS = 31;
const KEEP_S = (KEEP_DAYS + 1) * 24 * 3600;
const DAY_MS = 24 * 3600 * 1000;

const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (now) => {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
/** Only a hash of the player goes into the count (not reversible from what's stored). */
const who = (uid) =>
  createHash('sha256').update(`lantern-engage:${uid}`).digest('hex').slice(0, 16);

const EXPIRE_EVERY_MS = 60 * 60 * 1000;
const expiresSet = new Map(); // key -> when this server last set its expiry
/** Forgets which expiries were set (tests). */
export const forgetExpiries = () => expiresSet.clear();

/** Whether an event is one the tracker counts, there. */
const countable = (via, event) => VIAS.includes(via) && EVENTS.includes(event);

/** The store commands for one event (none for an unknown one). */
export function engageCmds(prefix, { uid, via, event, ms, now = Date.now() }) {
  if (!countable(via, event)) return [];
  const day = dayOf(now);
  const k = `${prefix}eng:${day}`;
  const hour = pad(new Date(now).getUTCHours());
  const cmds = [
    ['HINCRBY', k, `${via}:${event}`, 1],
    ['HINCRBY', k, `h:${via}:${hour}`, 1],
  ];
  if (event === 'claim' && Number.isFinite(ms) && ms >= 0)
    cmds.push(['HINCRBY', k, `${via}:claim_ms`, Math.min(Math.round(ms), 24 * 3600 * 1000)]);
  const keep = (key) => {
    if (now - (expiresSet.get(key) || -Infinity) < EXPIRE_EVERY_MS) return;
    expiresSet.set(key, now);
    cmds.push(['EXPIRE', key, KEEP_S]);
  };
  keep(k);
  if (/^\d{1,25}$/.test(String(uid ?? ''))) {
    const u = `${prefix}engu:${day}:${via}`;
    cmds.push(['PFADD', u, who(uid)]);
    keep(u);
  }
  return cmds;
}

/** The tracker's switch: counting only while it's "1" (paused when missing). */
export const switchKey = (prefix) => `${prefix}eng-on`;

/** Whether the tracker is counting. */
export async function isTracking(prefix, { env = process.env } = {}) {
  const [on] = await store([['GET', switchKey(prefix)]], { env });
  return on === '1';
}

/** Resumes (true) or pauses (false) the tracker. */
export async function setTracking(prefix, on, { env = process.env } = {}) {
  await store([on ? ['SET', switchKey(prefix), '1'] : ['DEL', switchKey(prefix)]], { env });
  return Boolean(on);
}

/**
 * Counts an event while the tracker runs, without holding up the answer (finished after it
 * where Vercel allows); a failure is only logged: the game never waits on, or fails for, it.
 */
export async function track(prefix, event, { env = process.env, ...rest } = {}) {
  if (!countable(rest.via, event)) return;
  // Built only once it's known to be counting, so the expiries it sends are really sent
  const job = isTracking(prefix, { env })
    .then((on) => {
      const cmds = on ? engageCmds(prefix, { event, ...rest }) : [];
      return cmds.length ? store(cmds, { env }) : null;
    })
    .catch((err) => console.warn('Engagement:', err.message));
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job;
}

/** The page's surface, from what it says (anything else is the website). */
export const viaOf = (v) => (v === 'activity' ? 'activity' : 'web');

/**
 * The last `days` days (today first), for Stewards: { days: [{ day, players: { all, web,
 * activity, discord }, counts: { '<via>:<event>': n, … }, hours: { '<via>': [24 counts] } }],
 * players: { all, web, activity, discord } (different players over the whole range), keep }.
 */
export async function engagement({ prefix, days = 7, now = Date.now(), env = process.env }) {
  const n = Math.max(1, Math.min(KEEP_DAYS, Math.trunc(Number(days)) || 7));
  const list = Array.from({ length: n }, (_, i) => dayOf(now - i * DAY_MS));
  const wheres = ['all', ...VIAS];
  const cmds = [];
  for (const day of list) {
    cmds.push(['HGETALL', `${prefix}eng:${day}`]);
    const vias = VIAS.map((v) => `${prefix}engu:${day}:${v}`);
    cmds.push(['PFCOUNT', ...vias], ...vias.map((u) => ['PFCOUNT', u]));
  }
  for (const w of wheres) {
    const vias = w === 'all' ? VIAS : [w];
    cmds.push(['PFCOUNT', ...list.flatMap((d) => vias.map((v) => `${prefix}engu:${d}:${v}`))]);
  }
  const out = await store(cmds, { env });
  let i = 0;
  const flat = (h) => {
    if (!h) return {};
    if (!Array.isArray(h)) return h;
    const o = {};
    for (let j = 0; j + 1 < h.length; j += 2) o[h[j]] = h[j + 1];
    return o;
  };
  const result = list.map((day) => {
    const raw = flat(out[i++]);
    const players = {};
    for (const w of wheres) players[w] = Number(out[i++]) || 0;
    const counts = {};
    const hours = Object.fromEntries(VIAS.map((v) => [v, Array(24).fill(0)]));
    for (const [f, v] of Object.entries(raw)) {
      const m = /^h:(\w+):(\d\d)$/.exec(f);
      if (m) {
        if (hours[m[1]]) hours[m[1]][Number(m[2])] = Number(v) || 0;
      } else counts[f] = Number(v) || 0;
    }
    return { day, players, counts, hours };
  });
  const players = {};
  for (const w of wheres) players[w] = Number(out[i++]) || 0;
  return { days: result, players, keep: KEEP_DAYS, on: await isTracking(prefix, { env }) };
}
