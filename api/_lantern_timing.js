// api/_lantern_timing.js
// How quickly each player presses Claim, to spot auto-clickers and macros (owner, 2026-12-31: "Is
// there a way to detect auto-clickers and/or macros?"). Helpers, not an endpoint. Stewards read it
// on Steward Tools (?lantern=timing, js/press-timing.js). A sign to look closer, never proof: the
// game itself does nothing with it.
//
// Kept while recording is on (it is unless a Steward pauses it), for KEEP_DAYS days:
//   <prefix>pt:<day>      list, a press each: "<uid>|<p, d or s>|<when, ms, base 36>|<ms>"
//                         and for a page's, what the page said of it (readHow): "|<how long the
//                         button was on their screen, ms>|<presses in the 2 s before>|<the usual
//                         time between those, ms>|<how much that varies, ms>|<by>"
//                         p: Claim on a page (the website or the Activity), d: Claim in Discord,
//                         s: a stoke (no ms: only to tell when they were playing)
//   <prefix>pt-shown:<at> JSON { page, discord, by }: when a sticker (named by when it fell)
//                         showed on the pages and in Discord, and who stoked it; 5 minutes
//   <prefix>pt-on         '0' while paused
// The uids stay in the store: Stewards get names, and a number to tell two of the same name apart.
//
// ms: from the sticker showing to the press, both by the servers' clocks (api/_press_stamp.js).
// Whoever lost the race is timed too. Not timed: the stoker's own sticker (they see it first), and
// presses over LONGEST_MS (not a race for it). Discord doesn't say when its message reached the
// player, so its times start when it took the message's edit, and are longer and less even.
// What the page says is the page's word: someone determined could make it up.

import { store } from './_map_session.js';
import { getWaitUntil } from './_after_response.js';

export const KEEP_DAYS = 14;
export const LONGEST_MS = 10 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const HOUR_MS = 3600 * 1000;
const SHOWN_S = 300;

const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
const listKey = (prefix, day) => `${prefix}pt:${day}`;
const BYS = ['pointer', 'key', 'script', 'none'];
const shownKey = (prefix, at) => `${prefix}pt-shown:${at}`;
const switchKey = (prefix) => `${prefix}pt-on`;

/** Whether presses are being recorded (from the store's one-minute memory, api/_map_session.js). */
export async function isRecording(prefix, { env = process.env } = {}) {
  const [on] = await store([['GET', switchKey(prefix)]], { env });
  return on !== '0';
}

/** Resumes (true) or pauses (false) it. */
export async function setRecording(prefix, on, { env = process.env } = {}) {
  await store([['SET', switchKey(prefix), on ? '1' : '0']], { env });
}

/** Finished after the answer where Vercel allows; a failure is only logged. */
async function later(job) {
  const safe = job.catch((err) => console.warn('Press timing:', err.message));
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(safe);
  else await safe;
}

const EXPIRE_EVERY_MS = 60 * 60 * 1000;
const expiresSet = new Map(); // a day's list -> when this server last set its expiry
function add(prefix, at, entry) {
  const key = listKey(prefix, dayOf(at));
  const cmds = [['RPUSH', key, entry]];
  if (at - (expiresSet.get(key) || -Infinity) >= EXPIRE_EVERY_MS) {
    expiresSet.set(key, at);
    cmds.push(['EXPIRE', key, ((KEEP_DAYS + 1) * DAY_MS) / 1000]);
  }
  return cmds;
}

/**
 * When a sticker showed: `edit`, Discord's message being updated (or null), and `told`, when the
 * pages show it (null: as it fell). Called as it falls (api/_lantern.js followDrop).
 */
export async function noteShown(prefix, { drop, edit, told, by }, { env = process.env } = {}) {
  try {
    if (!drop?.at || !(await isRecording(prefix, { env }))) return;
    const [discord, page] = await Promise.all([
      edit
        ? Promise.resolve(edit).then(
            () => Date.now(),
            () => null,
          )
        : null,
      told ? Promise.resolve(told).catch(() => null) : drop.at,
    ]);
    const shown = JSON.stringify({ page, discord, by: String(by || '') });
    await store([['SET', shownKey(prefix, drop.at), shown, 'EX', SHOWN_S]], { env });
  } catch (err) {
    console.warn('Press timing:', err.message);
  }
}

/** What the page said of a press, as kept ('' when it said nothing usable: an old page, or no page). */
export function howOf(press) {
  const seen = Number(press?.seen);
  if (!BYS.includes(press?.by) || !Number.isFinite(seen) || seen < 0) return '';
  const gaps = (Array.isArray(press.gaps) ? press.gaps : [])
    .slice(0, 60)
    .map(Number)
    .filter((ms) => ms >= 0 && ms <= 3000);
  const up = sortUp(gaps);
  // (how much they vary needs a few of them)
  const each = up.length ? quantile(up, 0.5).toFixed(1) : '';
  const varies = up.length >= 4 ? spread(up).toFixed(1) : '';
  return `|${Math.min(Math.round(seen), 600000)}|${gaps.length}|${each}|${varies}|${press.by}`;
}

/** A Claim pressed at `at` for the sticker that fell at `dropAt`, won or lost. `via`: as the tracker's. */
export function noteClaim(prefix, { uid, via, at, dropAt, press, env = process.env }) {
  if (!dropAt || at - dropAt > LONGEST_MS * 2) return Promise.resolve();
  return later(
    (async () => {
      if (!(await isRecording(prefix, { env }))) return;
      const [raw] = await store([['GET', shownKey(prefix, dropAt)]], { env });
      const shown = raw ? JSON.parse(raw) : null;
      const from = via === 'discord' ? shown?.discord : shown?.page;
      if (!from || shown.by === String(uid)) return;
      const ms = Math.max(0, Math.round(at - from)); // (0: sent before it showed)
      if (ms > LONGEST_MS) return;
      const kind = via === 'discord' ? 'd' : 'p';
      const how = kind === 'p' ? howOf(press) : '';
      const entry = `${uid}|${kind}|${Math.round(at).toString(36)}|${ms}${how}`;
      await store(add(prefix, at, entry), { env });
    })(),
  );
}

/** The stokes noted between two times: [{ uid, at }] (for the stamp book, api/_lantern_stamps.js). */
export async function readStokes(prefix, { from, to, env = process.env }) {
  const days = [];
  for (let at = from; dayOf(at) <= dayOf(to); at += DAY_MS) days.push(dayOf(at));
  const lists = await store(
    days.map((day) => ['LRANGE', listKey(prefix, day), 0, -1]),
    { env },
  );
  return lists
    .flat()
    .map(readPress)
    .filter((x) => x?.kind === 's' && x.at >= from && x.at < to)
    .map(({ uid, at }) => ({ uid, at }));
}

/** A stoke, for when a player was playing. */
export function noteStoke(prefix, { uid, at = Date.now(), env = process.env }) {
  return later(
    (async () => {
      if (await isRecording(prefix, { env }))
        await store(add(prefix, at, `${uid}|s|${Math.round(at).toString(36)}|`), { env });
    })(),
  );
}

// --- What the Stewards see (pure) ---

/** Fewer timed presses than this say nothing. */
export const ENOUGH = 20;
/** More than this long between two presses: another session. */
const SESSION_GAP_MS = 30 * 60 * 1000;
/**
 * The signs, set carefully before there was any real data (2026-12-31): to be looked at again once
 * there is. Two together mark a player "Worth a look", or 'script' alone: no hand makes those. Clicks
 * 'steady' to a few thousandths of a second are a machine's: a hand's vary by 10 or more.
 */
export const SIGNS = { evenMs: 50, fastMs: 250, breakH: 4, breakDays: 3, steadyMs: 3, scripts: 3 };

const quantile = (sorted, q) => {
  const i = (sorted.length - 1) * q;
  const low = Math.floor(i);
  return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (i - low);
};
const sortUp = (list) => [...list].sort((a, b) => a - b);
/** How much sorted times vary: half of them are about this near the middle one. */
const spread = (sorted) => (quantile(sorted, 0.75) - quantile(sorted, 0.25)) / 2;
const usual = (list) => (list.length ? Math.round(quantile(sortUp(list), 0.5)) : null);

/** A press as kept, read back (null for anything else). */
export function readPress(line) {
  const [uid, kind, at, ms, seen, before, each, evenly, by] = String(line).split('|');
  const when = parseInt(at, 36);
  if (!uid || !['p', 'd', 's'].includes(kind) || !Number.isFinite(when)) return null;
  const num = (v) => (v ? Number(v) : null);
  const how = BYS.includes(by)
    ? { seen: Number(seen), before: Number(before), each: num(each), evenly: num(evenly), by }
    : null;
  return { uid, kind, at: when, ms: kind === 's' ? null : Number(ms), how };
}

/** What the pages said of a player's presses, added up (null when they said nothing). */
function howTheyPress(presses) {
  const told = presses.map((p) => p.how).filter(Boolean);
  if (!told.length) return null;
  // Pressing before the button showed: two presses or more in the 2 seconds up to the claim's
  const rapid = told.filter((h) => h.before >= 2);
  const evenly = rapid.map((h) => h.evenly).filter((v) => v != null);
  const one = (list) => (list.length ? Math.round(quantile(sortUp(list), 0.5) * 10) / 10 : null);
  return {
    n: told.length,
    untold: presses.length - told.length,
    seen: usual(told.map((h) => h.seen)),
    rapid: rapid.length,
    each: one(rapid.map((h) => h.each)),
    evenly: evenly.length >= 5 ? one(evenly) : null,
    script: told.filter((h) => h.by === 'script' || h.by === 'none').length,
    key: told.filter((h) => h.by === 'key').length,
  };
}

/** One player's figures, from their presses. */
export function playerTiming(presses, now, days) {
  const all = [...presses].sort((a, b) => a.at - b.at);
  // Pressing again after losing isn't a reaction: only the first press for a sticker counts
  let shown = -Infinity;
  const timed = all.filter((p) => {
    if (p.ms == null) return false;
    const fresh = p.at - p.ms - shown > 1500;
    if (fresh) shown = p.at - p.ms;
    return fresh;
  });
  // The page's times and Discord's can't be mixed: the figures are for the one used most
  const page = timed.filter((p) => p.kind === 'p');
  const discord = timed.filter((p) => p.kind === 'd');
  const main = page.length >= discord.length ? page : discord;
  const list = sortUp(main.map((p) => p.ms));
  const n = list.length;

  // The longest time away, up to now; not known until they've been seen over a day or more
  let away = 0;
  let sessionFrom = all[0]?.at;
  const session = new Map(); // a press -> how long into its session
  all.forEach((p, i) => {
    const gap = i ? p.at - all[i - 1].at : 0;
    away = Math.max(away, gap);
    if (gap > SESSION_GAP_MS) sessionFrom = p.at;
    session.set(p, p.at - sessionFrom);
  });
  const seen = all.length ? now - all[0].at : 0;
  away = Math.max(away, all.length ? now - all.at(-1).at : 0);

  const firstHour = main.filter((p) => session.get(p) < HOUR_MS).map((p) => p.ms);
  const threeHours = main.filter((p) => session.get(p) >= 3 * HOUR_MS).map((p) => p.ms);
  const varies = n ? Math.round(spread(list)) : null;
  const how = howTheyPress(page);
  const out = {
    n,
    place: main === discord ? 'discord' : 'page',
    usual: usual(list),
    varies,
    away: seen >= DAY_MS ? away : null,
    fast: list.filter((ms) => ms < 200).length,
    slowest: n ? Math.round(list.at(-1)) : null,
    early: firstHour.length >= 5 && threeHours.length >= 5 ? usual(firstHour) : null,
    late: firstHour.length >= 5 && threeHours.length >= 5 ? usual(threeHours) : null,
    places: [
      { place: 'page', n: page.length, usual: usual(page.map((p) => p.ms)) },
      { place: 'discord', n: discord.length, usual: usual(discord.map((p) => p.ms)) },
    ].filter((x) => x.n),
    how,
    dots: main.slice(-80).map((p) => p.ms),
    // The last days' hours (UTC) with a press, today last: a 0 or 1 an hour
    hours: Array.from({ length: Math.min(7, days) }, (_, i, day = dayOf(now - i * DAY_MS)) => {
      const on = new Set(
        all.filter((p) => dayOf(p.at) === day).map((p) => new Date(p.at).getUTCHours()),
      );
      return { day, on: Array.from({ length: 24 }, (_x, h) => (on.has(h) ? 1 : 0)).join('') };
    }),
  };
  out.enough = n >= ENOUGH;
  out.signs = !out.enough
    ? []
    : [
        varies < SIGNS.evenMs && 'even',
        out.usual < SIGNS.fastMs && 'fast',
        seen >= SIGNS.breakDays * DAY_MS && away < SIGNS.breakH * HOUR_MS && 'nobreak',
        how?.evenly != null && how.evenly < SIGNS.steadyMs && 'steady',
        how?.script >= SIGNS.scripts && 'script',
      ].filter(Boolean);
  out.look = out.signs.length >= 2 || out.signs.includes('script');
  return out;
}

/**
 * For the Stewards' card: { on, keep, days, players: [{ name, twin, … playerTiming }] }, those worth
 * a look first, then by how many presses. Names only.
 */
export async function readTiming(prefix, { days = 7, now = Date.now(), env = process.env } = {}) {
  const span = Number(days) === KEEP_DAYS ? KEEP_DAYS : 7;
  // (one day more: the span starts part of the way through a day)
  const keys = Array.from({ length: span + 1 }, (_, i) => listKey(prefix, dayOf(now - i * DAY_MS)));
  const [on, lists] = await Promise.all([
    isRecording(prefix, { env }),
    store(
      keys.map((k) => ['LRANGE', k, 0, -1]),
      { env },
    ),
  ]);
  const by = new Map();
  for (const line of lists.flatMap((l) => l || [])) {
    const p = readPress(line);
    if (!p || p.at < now - span * DAY_MS) continue;
    if (!by.has(p.uid)) by.set(p.uid, []);
    by.get(p.uid).push(p);
  }
  // Only those with a timed press: someone who only stokes has nothing to show
  const ids = [...by.keys()].filter((uid) => by.get(uid).some((p) => p.ms != null)).sort();
  const names = ids.length
    ? await store(
        ids.map((uid) => ['HGET', `${prefix}p:${uid}`, 'name']),
        { env },
      )
    : [];
  const twins = new Map();
  const players = ids.map((uid, i) => {
    const name = String(names[i] || '?');
    const twin = (twins.get(name) || 0) + 1;
    twins.set(name, twin);
    return { name, twin, ...playerTiming(by.get(uid), now, span) };
  });
  players.sort((a, b) => b.look - a.look || b.enough - a.enough || b.n - a.n);
  return { on, keep: KEEP_DAYS, days: span, players };
}
