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
//
// The drop timing log (owner, 2026-12-20: to tune the sticker timing, api/_lantern.js
// revealDrop), kept while the tracker counts, for 7 days:
//   <prefix>drops            list of the last 50 stickers' fall times (ms), newest first
//   <prefix>drop:<at>        hash: from (web, activity, discord, wild), held ('1' or '0': the
//                            sticker timing switch), rarity, shiny, edit (ms after it fell that
//                            Discord's game message was updated; 'x' failed), told (ms after it
//                            fell that open pages heard of it), win (where it was claimed: a
//                            via), win_ms, late:<via> (claims pressed too late there)
// 4 store commands a sticker, once its timing is known; 2 a claim; 2 a late press.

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

export const DROP_LOG_N = 50;
const DROP_KEEP_S = 7 * 24 * 3600;
export const dropKey = (prefix, at) => `${prefix}drop:${at}`;
export const dropsKey = (prefix) => `${prefix}drops`;
const FROMS = [...VIAS, 'wild'];

/** A claim's or late press's line in the drop log (none without the sticker's fall time). */
function dropClaimCmds(prefix, { event, via, ms, dropAt }) {
  if (!/^\d{10,15}$/.test(String(dropAt ?? ''))) return [];
  const k = dropKey(prefix, dropAt);
  if (event === 'late')
    return [
      ['HINCRBY', k, `late:${via}`, 1],
      ['EXPIRE', k, DROP_KEEP_S],
    ];
  if (event !== 'claim') return [];
  const won = ['HSET', k, 'win', via];
  if (Number.isFinite(ms) && ms >= 0) won.push('win_ms', Math.round(ms));
  return [won, ['EXPIRE', k, DROP_KEEP_S]];
}

/**
 * A sticker that fell, in the drop log while the tracker counts: written once `edit` (Discord's
 * game message being updated, or null when there's none) and `told` (resolving to when the open
 * pages heard of it; null: with the stoke itself) have settled. Never fails the game.
 */
export async function logDrop(
  prefix,
  { drop, from, held, edit = null, told = null },
  { env = process.env } = {},
) {
  try {
    const at = Number(drop?.at);
    if (!Number.isFinite(at) || !FROMS.includes(from)) return;
    const [edited, toldAt] = await Promise.all([
      edit
        ? Promise.resolve(edit).then(
            () => Date.now(),
            () => 'x',
          )
        : null,
      told ? Promise.resolve(told).catch(() => null) : null,
    ]);
    if (!(await isTracking(prefix, { env }))) return;
    const k = dropKey(prefix, at);
    const fields = [
      'from',
      from,
      'held',
      held ? '1' : '0',
      'rarity',
      drop.rarity || '',
      'shiny',
      drop.shiny ? '1' : '0',
    ];
    if (edited != null) fields.push('edit', edited === 'x' ? 'x' : Math.max(0, edited - at));
    fields.push('told', held && Number.isFinite(toldAt) ? Math.max(0, toldAt - at) : 0);
    await store(
      [
        ['HSET', k, ...fields],
        ['EXPIRE', k, DROP_KEEP_S],
        ['LPUSH', dropsKey(prefix), String(at)],
        ['LTRIM', dropsKey(prefix), 0, DROP_LOG_N - 1],
      ],
      { env },
    );
  } catch (err) {
    console.warn('Drop log:', err.message);
  }
}

/** The last stickers, newest first: [{ at, from, held, rarity, shiny, edit, told, win, … }]. */
export async function readDropLog(prefix, { env = process.env } = {}) {
  const [ats] = await store([['LRANGE', dropsKey(prefix), 0, DROP_LOG_N - 1]], { env });
  const list = [...new Set((ats || []).map(String))];
  if (!list.length) return [];
  const rows = await store(
    list.map((at) => ['HGETALL', dropKey(prefix, at)]),
    { env },
  );
  const num = (v) => (v == null || v === '' || v === 'x' ? null : Number(v));
  return list.map((at, i) => {
    const raw = rows[i];
    const h = Array.isArray(raw)
      ? Object.fromEntries(raw.flatMap((v, j) => (j % 2 ? [] : [[v, raw[j + 1]]])))
      : raw || {};
    return {
      at: Number(at),
      from: h.from || '',
      held: h.held === '1',
      rarity: h.rarity || '',
      shiny: h.shiny === '1',
      edit: num(h.edit),
      editFailed: h.edit === 'x',
      told: num(h.told),
      win: h.win || '',
      winMs: num(h.win_ms),
      late: Object.fromEntries(VIAS.map((v) => [v, Number(h[`late:${v}`]) || 0])),
    };
  });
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
      const cmds = on
        ? [...engageCmds(prefix, { event, ...rest }), ...dropClaimCmds(prefix, { event, ...rest })]
        : [];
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
