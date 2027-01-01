// api/_stats.js
// The Alliance page's Stats tab (owner request, 2026-11-19): a daily snapshot of every NAP
// alliance's roster from the Last Asylum Tracker, kept for growth charts and achievements.
// Helpers, not an endpoint: the snapshot is taken by the every-5-minutes reminder check
// (POST /api/calendar, as the Top 4 race), and /api/state?scope=stats gives the pages the
// summary.
//
// When: once a day, in the last minutes before the game's daily reset (00:00 GT), so each
// day's numbers are that day's final ones. About 10 tracker requests a day.
//
// Where: the private Vercel Blob store (not the Gist, which every page reads):
//   stats/days/<GT date>.json  the day's full rosters (for player views and achievements):
//     { day, at, alliances: { TAG: { power, members, level, players:
//       [[uid, name, power, kills, sanctuaryLevel, x, y], …] } } }
//   stats/summary.json         what the NAP growth view needs, small:
//     { days: [dates], alliances: { TAG: { <date>: power } }, updatedAt }
//   stats/player-series.json   each NAP player's numbers per day for 31 days (server only):
//     { days: [dates], p: { uid: { <date>: Might in millions } }, k: kills, l: Sanctuary
//       level, a: 1 when away from their alliance's hive that day }
//   stats/player-index.json    today's NAP players, for the Player lookup view:
//     { day, players: { uid: [name, tag, Might, kills, Sanctuary level, picture, frame] } }
//   stats/top.json             the Top players view, worked out at each snapshot (small):
//     { day, days, players: { uid: { name, tag, power, avatar, frame, series } },
//       lists: { all: { strongest: [uid…100], week: [[uid, gain]…50], month: […50] },
//                TAG: { strongest: […15], week: […15], month: […15] } } }
//     Each player is kept once; every alliance has its own lists, so the filter shows them.
// Research donations and help are not kept (owner: they stay off the public stats).

import { get, put, list, del } from './_blob.js';
import { createHmac } from 'node:crypto';
import { gistJson, isTestDeployment } from './_gist.js';
import { getCycleState, DEFAULT_CALENDAR_CONFIG } from './_cycle_clock.js';
import { foldName, trackerConfigured } from './_tracker.js';
import { measureAlliances } from './_alliance_ids.js';
import { lastKnown, measureNew, numbersBefore, withoutRepeats } from './_old_might.js';
import { ASCENSION_FILE, napTags } from './_ascension.js';
import {
  afterRead,
  beforeWrite,
  statsKind,
  statsContext,
  setStatsContext,
  statsView,
  statsByIdForm,
  statsOriginal,
  isById as isStatsById,
  MOVES_FILE,
} from './_stats_ids.js';

/** Snapshots are taken between 12 and 2 minutes before reset: the 5-minute check lands twice. */
const WINDOW = { from: 12, to: 2 };
const GT_OFFSET_MS = -2 * 3600000;
/** How long the growth chart keeps points (about a year). */
const KEEP_DAYS = 400;

const blobToken = () =>
  process.env.ALLIANCE_CARD_IMAGES_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';
const prefix = () => (isTestDeployment() ? 'test/stats' : 'stats');
const SUMMARY = () => `${prefix()}/summary.json`;
const PLAYER_SERIES = () => `${prefix()}/player-series.json`;
const TOP = () => `${prefix()}/top.json`;
const PLAYER_INDEX = () => `${prefix()}/player-index.json`;
/** Where every NAP player's Sanctuary is (the map's "All NAP players", Stewards only). */
const POSITIONS = () => `${prefix()}/positions.json`;
/** R4 titles from live lookups (owner request, 2026-11-23): { uid: "R4 · Diplomat" }. The
 *  tracker's cached member lists say only "R4", so the standings cards' leaders read them here. */
const TITLES = () => `${prefix()}/titles.json`;
/** Days of each player's Might kept for the Top players view (its month and growth lines). */
const PLAYER_DAYS = 31;
const TOP_SIZES = { strongest: 100, week: 50, month: 50 };
/** Each alliance's own lists (the view's alliance filter). */
const TOP_PER_ALLIANCE = 15;
const dayFile = (day) => `${prefix()}/days/${day}.json`;

/** How long a day's snapshot keeps its players' positions (X/Y). */
const KEEP_POSITIONS_DAYS = 7;

/**
 * Removes the positions from day files KEEP_POSITIONS_DAYS to +7 days old (a missed night or
 * two is caught up); a file with none left isn't written again.
 */
export async function forgetOldPositions(day, store) {
  for (let n = KEEP_POSITIONS_DAYS; n < KEEP_POSITIONS_DAYS + 7; n++) {
    const old = daysBefore(day, n);
    const file = await store.read(dayFile(old));
    if (!file?.alliances) continue;
    let changed = false;
    for (const a of Object.values(file.alliances)) {
      for (const p of a.players || []) {
        // [uid, name, Might, kills, Sanctuary level, x, y, picture, frame]
        if (p[5] !== null || p[6] !== null) {
          p[5] = null;
          p[6] = null;
          changed = true;
        }
      }
    }
    if (changed) await store.write(dayFile(old), file);
  }
}

/** The GT date (YYYY-MM-DD) of a moment. */
export const gameDay = (ms) => new Date(ms + GT_OFFSET_MS).toISOString().slice(0, 10);

/** Is a snapshot due now? The GT day ending in the next few minutes, else null. */
export function statsSnapshotDue(now, calendarConfig = {}) {
  const state = getCycleState(new Date(now), { ...DEFAULT_CALENDAR_CONFIG, ...calendarConfig });
  const minutesLeft = (Date.parse(state.nextResetUtc) - now) / 60000;
  if (minutesLeft > WINDOW.from || minutesLeft < WINDOW.to) return null;
  return { day: gameDay(now), minutesLeft };
}

async function readRaw(path) {
  try {
    // The latest copy, not the cache's (owner's step 6 rehearsal, 2026-11-22): just after a
    // file is overwritten, the cache can give the old one for about a minute, and a change
    // worked out from that old copy would drop what was written in between
    const blob = await get(path, { access: 'private', token: blobToken(), useCache: false });
    if (!blob) return null;
    return JSON.parse(await new Response(blob.stream).text());
  } catch {
    return null;
  }
}

/**
 * A Blob file, in the tag form (alliance IDs step 6, api/_stats_ids.js): a file stored by ID
 * is turned back into tags. Throws (never null) when that can't be done, so a failed read is
 * never taken for an empty file and written over.
 */
async function readJson(path) {
  return afterRead(path, await readRaw(path));
}

/** Saves a Blob file, by ID once a Steward has moved the Stats files. */
async function writeJson(path, data) {
  await writeRaw(path, await beforeWrite(path, data));
}

/** Exactly as given (the move and its undo). */
export async function writeRaw(path, data) {
  await put(path, JSON.stringify(data), {
    access: 'private',
    token: blobToken(),
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}

/** The Top players view, as the Stats tab reads it (null when nothing is saved yet). */
export async function readTopPlayers() {
  if (!blobToken()) return null;
  return readJson(TOP());
}

/** Today's NAP players, for the Player lookup view. */
export function playerIndex(today, day) {
  const players = {};
  for (const [tag, a] of Object.entries(today.alliances)) {
    for (const [uid, name, power, kills, level, , , avatar, frame] of a.players) {
      if (uid)
        players[String(uid)] = [
          name,
          tag,
          power,
          kills ?? null,
          level ?? null,
          avatar || null,
          frame || null,
        ];
    }
  }
  return { day, players };
}

// The lookup reads two files; a server keeps them 10 minutes (they change once a day)
let lookupCache = null;
async function lookupFiles(store) {
  if (lookupCache && Date.now() - lookupCache.at < 10 * 60000 && store === blobStore) {
    return lookupCache;
  }
  const [index, series] = await Promise.all([
    store.read(PLAYER_INDEX()),
    store.read(PLAYER_SERIES()),
  ]);
  const files = { index, series, at: Date.now() };
  if (store === blobStore) lookupCache = files;
  return files;
}

/** The daily NAP player index ({ day, players: { uid: [...] } }) or null; the dashboard's
 * player IDs (api/_dashboard_ids.js) read it, never the tracker. */
export async function readPlayerIndex(store = blobStore) {
  if (store === blobStore && !blobToken()) return null;
  return (await lookupFiles(store)).index || null;
}

/**
 * The Player lookup view (owner request, 2026-11-20): NAP players only, from the daily
 * snapshot, so a search never asks the tracker (a public page can't use up its requests).
 *   { q }   → { matches: [{ uid, name, tag, power, avatar }] } (up to 8, strongest first):
 *             a player ID exactly, or names containing the letters typed (case, accents and
 *             decorations ignored, as the name checks)
 *   { uid } → { player: { uid, name, tag, power, kills, level, avatar, frame, place, of,
 *             days, might: [millions…], kills: […], week, month, killsWeek } } or null
 */
export async function lookupPlayer({ q, uid, pid }, { store = blobStore, steward = false } = {}) {
  if (store === blobStore && !blobToken()) return { day: null, matches: [], player: null };
  const { index, series } = await lookupFiles(store);
  const all = index?.players || {};
  const day = index?.day || null;
  // A public stand-in (publicId) picks a player; a real ID only for Stewards
  if (pid !== undefined && uid === undefined) {
    uid = Object.keys(all).find((id) => publicId(id) === String(pid)) ?? '';
  } else if (uid !== undefined && !steward) uid = '';
  if (uid !== undefined) {
    const id = String(uid);
    const row = all[id];
    if (!row) return { day, player: null };
    const [name, tag, power, kills, level, avatar, frame] = row;
    const days = series?.days || [];
    const line = (key) => days.map((d) => series?.[key]?.[id]?.[d] ?? null);
    const value = (key, target) => {
      const s = series?.[key]?.[id] || {};
      const d = days
        .filter((x) => x <= target && x >= daysBefore(target, 3) && Number.isFinite(s[x]))
        .pop();
      return d ? s[d] : null;
    };
    // Gains compare the stored numbers on both days (kept to 0.1M), so a player who didn't
    // grow shows no change rather than a rounding difference
    const nowP = day ? value('p', day) : null;
    const weekP = day ? value('p', lastWeekEnd(day)) : null;
    const monthP = day ? value('p', daysBefore(day, 30)) : null;
    const weekK = day ? value('k', lastWeekEnd(day)) : null;
    const place =
      Object.values(all).filter((r) => Number.isFinite(r[2]) && r[2] > power).length + 1;
    return {
      day,
      player: {
        ...(steward ? { uid: id } : {}),
        id: publicId(id),
        name,
        tag,
        power,
        kills,
        level,
        avatar,
        frame,
        place,
        of: Object.keys(all).length,
        days,
        might: line('p'),
        kills_line: line('k'),
        week: weekP === null || nowP === null ? null : Math.round((nowP - weekP) * 1e6),
        month: monthP === null || nowP === null ? null : Math.round((nowP - monthP) * 1e6),
        killsWeek: weekK === null || kills === null ? null : kills - weekK,
      },
    };
  }
  const typed = String(q || '').trim();
  const folded = foldName(typed);
  if (!typed || (folded.length < 2 && !/^\d+$/.test(typed))) return { day, matches: [] };
  const matches = Object.entries(all)
    // An exact player ID finds them for Stewards only (it isn't shown to others)
    .filter(
      ([id, [name]]) => (steward && id === typed) || (folded && foldName(name).includes(folded)),
    )
    .sort(([, a], [, b]) => (b[2] || 0) - (a[2] || 0))
    .slice(0, 8)
    // With their frame (owner, 2026-11-23: the search's pictures had none), so the alliance
    // frame can stand in for the plain one (api/_frames.js) as everywhere else
    .map(([id, [name, tag, power, , , avatar, frame]]) => ({
      ...(steward ? { uid: id } : {}),
      id: publicId(id),
      name,
      tag,
      power,
      avatar,
      frame: frame || null,
    }));
  return { day, matches };
}

// ---------------------------------------------------------------------------------------
// Players' IDs stay private (owner, 2026-11-20): the public Stats answers name players by a
// stand-in instead, the same every day (so a chosen player stays chosen) but not the ID and
// not reversible: a keyed hash with a server-only secret. Stewards get the real IDs.
// ---------------------------------------------------------------------------------------
// A server-only secret with plenty of randomness (player IDs are numbers, so a guessable key
// would let anyone work stand-ins back to IDs by trying them all): STATS_ID_SECRET, else the
// bot token. Without either, stand-ins are refused rather than made with a known key
// (maintainer review, 2026-11-20).
const ID_SECRET = () => {
  const secret = process.env.STATS_ID_SECRET || process.env.DISCORD_BOT_TOKEN || '';
  if (secret.length < 20) throw new Error('No secret for player stand-ins on this deployment');
  return secret;
};
const idCache = new Map();
export function publicId(uid) {
  const key = String(uid);
  let id = idCache.get(key);
  if (!id) {
    id = createHmac('sha256', ID_SECRET()).update(`stats-player:${key}`).digest('hex').slice(0, 14);
    if (idCache.size > 5000) idCache.clear();
    idCache.set(key, id);
  }
  return id;
}

/** The Top players view with every player ID swapped for its stand-in. */
export function withPublicIds(top) {
  if (!top?.players) return top;
  const ids = new Set(Object.keys(top.players));
  const swap = (v) => {
    if (typeof v === 'string' || typeof v === 'number') {
      return ids.has(String(v)) ? publicId(v) : v;
    }
    if (Array.isArray(v)) return v.map(swap);
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, x] of Object.entries(v)) {
        if (k === 'uid') continue;
        out[k] = swap(x);
      }
      return out;
    }
    return v;
  };
  const players = {};
  for (const [uid, p] of Object.entries(top.players)) {
    const { uid: _drop, ...rest } = p || {};
    players[publicId(uid)] = rest;
  }
  return { ...top, players, lists: swap(top.lists), achievements: swap(top.achievements) };
}

/**
 * The growth summary, as the Stats tab reads it (null when nothing is saved yet), without the
 * days that only repeat the one before; `old`: whose number is from an earlier day, and which
 * (api/_old_might.js).
 */
export async function readStatsSummary() {
  if (!blobToken()) return null;
  return withoutRepeats(await readJson(SUMMARY()));
}

/**
 * Adds the Top 4 race's measured days (ascension.json; same moment of the day) to an empty
 * summary: { days, alliances }. Changes `summary` in place.
 */
export function seedFromRace(summary, gist) {
  const runs = gistJson(gist, ASCENSION_FILE, { runs: {} }).runs || {};
  for (const run of Object.values(runs)) {
    for (const d of Object.values(run.days || {})) {
      if (!d?.at) continue;
      const day = gameDay(Date.parse(d.at));
      for (const [tag, power] of Object.entries(d.power || {})) {
        if (!Number.isFinite(power)) continue;
        if (!summary.days.includes(day)) summary.days.push(day);
        summary.alliances[tag] = { ...(summary.alliances[tag] || {}), [day]: power };
      }
    }
  }
}

/** One alliance as the day's file keeps it. */
function dayEntry(a) {
  return {
    power: a.power,
    members: a.memberCount,
    level: a.level,
    // [uid, name, Might, kills, Sanctuary level, x, y, picture, frame]
    players: a.members.map((m) => [
      m.uid,
      m.name,
      m.power,
      m.kills ?? null,
      m.level,
      m.x,
      m.y,
      m.avatar || null,
      m.frame || null,
    ]),
  };
}

const millions = (n) => Math.round(n / 1e5) / 10;

/** A member more than this many tiles from their alliance's hive counts as away. Measured on
 *  the real rosters (2026-11-19): members sit within a few tiles of the middle or far off. */
const HIVE_TILES = 50;

function median(values) {
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

/** The Sunday before the week (Monday to Sunday, GT) that `day` is in: the week's baseline. */
export function lastWeekEnd(day) {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 Sunday … 6 Saturday
  return daysBefore(day, ((dow + 6) % 7) + 1);
}

/** The day `n` days before `day` (YYYY-MM-DD). */
const daysBefore = (day, n) =>
  new Date(Date.parse(`${day}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

/**
 * Adds the day's players to `series` (changed in place: last PLAYER_DAYS days only) and
 * works out the Top players lists. A gain counts only players seen on both days (the latest
 * day on or before 7 / 30 days ago, up to 3 days earlier); a player keeps their ID when they
 * move alliance, and shows their current name and alliance.
 * `carried`: alliances with no new numbers today, as they were last ({ TAG: a day's entry }).
 * Their players stay in the lists with that Might, but nothing is recorded for the day, and
 * they're in no list or record of gains. `oldDays`: { TAG: [days] } kept before old numbers were
 * told apart: this week's gains don't start from one.
 */
export function topPlayers(series, today, day, { carried = {}, oldDays = {} } = {}) {
  const players = [];
  const now = new Set(
    Object.values(today.alliances).flatMap((a) => a.players.map(([u]) => `${u}`)),
  );
  const shown = { ...carried, ...today.alliances };
  for (const [tag, a] of Object.entries(shown)) {
    const old = !today.alliances[tag];
    // The alliance's hive: the middle of where its members are (half are on each side,
    // both ways); a member more than HIVE_TILES from it is away
    const xs = a.players.map((m) => m[5]).filter(Number.isFinite);
    const ys = a.players.map((m) => m[6]).filter(Number.isFinite);
    const hive = xs.length ? { x: median(xs), y: median(ys) } : null;
    for (const [uid, name, power, kills, level, x, y, avatar, frame] of a.players) {
      if (!uid || !Number.isFinite(power)) continue;
      // (moved to an alliance with new numbers: shown there)
      if (old && now.has(String(uid))) continue;
      const away =
        hive && Number.isFinite(x) && Number.isFinite(y)
          ? Math.max(Math.abs(x - hive.x), Math.abs(y - hive.y)) > HIVE_TILES
          : null;
      players.push({
        uid: String(uid),
        name,
        tag,
        power,
        kills: Number.isFinite(kills) ? kills : null,
        level: Number.isFinite(level) ? level : null,
        away,
        old,
        avatar: avatar || null,
        frame: frame || null,
      });
    }
  }
  if (!series.days.includes(day)) series.days.push(day);
  series.days.sort();
  series.days = series.days.slice(-PLAYER_DAYS);
  const keep = new Set(series.days);
  // Each player's Might (p, millions), kills (k), Sanctuary level (l) and away days (a)
  for (const key of ['p', 'k', 'l', 'a']) series[key] = series[key] || {};
  const record = (key, uid, value) => {
    if (value === null || value === undefined) return;
    series[key][uid] = { ...(series[key][uid] || {}), [day]: value };
  };
  for (const p of players) {
    if (p.old) continue;
    record('p', p.uid, millions(p.power));
    record('k', p.uid, p.kills);
    record('l', p.uid, p.level);
    record('a', p.uid, p.away === null ? null : p.away ? 1 : 0);
  }
  for (const key of ['p', 'k', 'l', 'a']) {
    for (const [uid, s] of Object.entries(series[key])) {
      for (const d of Object.keys(s)) if (!keep.has(d)) delete s[d];
      if (!Object.keys(s).length) delete series[key][uid];
    }
  }

  // A value on the latest kept day on or before `target` (up to 3 days earlier)
  const valueAt = (key, uid, target) => {
    const s = series[key][uid] || {};
    const d = series.days
      .filter((x) => x <= target && x >= daysBefore(target, 3) && Number.isFinite(s[x]))
      .pop();
    return d ? s[d] : null;
  };
  const at = (uid, target) => {
    const v = valueAt('p', uid, target);
    return v === null ? null : v * 1e6;
  };
  const line = (uid) => series.days.map((d) => series.p[uid]?.[d] ?? null);
  // "This week" runs from Monday 00:00 GT, as everywhere else on the site (owner,
  // 2026-11-20): it's measured from the last snapshot before Monday (Sunday's), so Monday
  // shows Monday's gains and Sunday the whole week, Saturday's Kingdom War included.
  // "This month" is the last 30 days.
  const weekBase = lastWeekEnd(day);
  const monthBase = daysBefore(day, 30);
  // Nobody gains in an alliance with no new numbers, and a week isn't measured from an old one
  const gone = (p, base) => p.old || (base === weekBase && oldDays[p.tag]?.includes(base));
  const gains = (list, base) =>
    list
      .map((p) => {
        const then = gone(p, base) ? null : at(p.uid, base);
        return then === null ? null : { ...p, change: Math.round(p.power - then) };
      })
      .filter(Boolean)
      .sort((a, b) => b.change - a.change);
  const used = new Map();
  const ids = (list, size, withGain) =>
    list.slice(0, size).map((p) => {
      used.set(p.uid, p);
      return withGain ? [p.uid, p.change] : p.uid;
    });
  const listsFor = (list, sizes) => ({
    strongest: ids(
      [...list].sort((a, b) => b.power - a.power),
      sizes.strongest,
      false,
    ),
    week: ids(gains(list, weekBase), sizes.week, true),
    month: ids(gains(list, monthBase), sizes.month, true),
  });
  const lists = { all: listsFor(players, TOP_SIZES) };
  const small = { strongest: TOP_PER_ALLIANCE, week: TOP_PER_ALLIANCE, month: TOP_PER_ALLIANCE };
  for (const tag of Object.keys(shown)) {
    lists[tag] = listsFor(
      players.filter((p) => p.tag === tag),
      small,
    );
  }
  // Achievements (owner request, 2026-11-19): a podium of three per record, NAP-wide and per
  // alliance. No donations (owner: they stay off the public stats).
  const ACHIEVEMENTS = {
    strongest: (p) => p.power,
    gain_week: (p) => {
      const then = gone(p, weekBase) ? null : at(p.uid, weekBase);
      return then === null ? null : Math.round(p.power - then);
    },
    kills: (p) => p.kills,
    kills_week: (p) => {
      const then = gone(p, weekBase) ? null : valueAt('k', p.uid, weekBase);
      return then === null || p.kills === null ? null : p.kills - then;
    },
    climb_month: (p) => {
      const then = p.old ? null : valueAt('l', p.uid, monthBase);
      return then === null || p.level === null ? null : p.level - then;
    },
    away: (p) => {
      const s = series.a[p.uid] || {};
      const n = Object.values(s).reduce((sum, v) => sum + v, 0);
      return n || null;
    },
  };
  const podium = (list) => {
    const out = {};
    for (const [key, value] of Object.entries(ACHIEVEMENTS)) {
      out[key] = list
        .map((p) => ({ p, v: value(p) }))
        .filter(({ v }) => Number.isFinite(v) && v > 0)
        .sort((a, b) => b.v - a.v || b.p.power - a.p.power)
        .slice(0, 3)
        .map(({ p, v }) => {
          used.set(p.uid, p);
          return [p.uid, v];
        });
    }
    return out;
  };
  const achievements = { all: podium(players) };
  for (const tag of Object.keys(shown)) {
    achievements[tag] = podium(players.filter((p) => p.tag === tag));
  }

  const out = {};
  for (const [uid, p] of used) {
    out[uid] = {
      name: p.name,
      tag: p.tag,
      power: p.power,
      avatar: p.avatar,
      frame: p.frame,
      series: line(uid),
    };
  }
  return { day, days: series.days, players: out, lists, achievements };
}

// ---------------------------------------------------------------------------------------
// The map's "All NAP players" (owner request, 2026-11-20; Stewards only)
// ---------------------------------------------------------------------------------------
// One file, positions.json: { alliances: { TAG: { at, members: [[uid, name, Might, x, y,
// picture, rank, kills, Sanctuary level, frame]] } } } (the last three for the map's game view). The daily snapshot updates it for free (it asks the tracker anyway);
// a Steward's Refresh asks again for every NAP alliance (one request each). Each alliance
// keeps its own time, so one that failed keeps its earlier positions.

function positionsEntry(a) {
  const at = Number.isFinite(a.at) ? a.at - (a.ageSeconds || 0) * 1000 : Date.now();
  return {
    at: new Date(at).toISOString(),
    members: (a.members || [])
      .filter((m) => Number.isFinite(m.x) && Number.isFinite(m.y))
      .map((m) => [
        m.uid,
        m.name,
        m.power,
        m.x,
        m.y,
        m.avatar || null,
        m.rank || null,
        m.kills ?? null,
        m.level ?? null,
        m.frame || null,
      ]),
  };
}

/** Adds alliances' lookups to the positions file (only ones newer than what it has). */
async function savePositions(found, store) {
  const file = (await store.read(POSITIONS())) || { alliances: {} };
  file.alliances = file.alliances || {};
  for (const [tag, a] of Object.entries(found)) {
    const entry = positionsEntry(a);
    const had = file.alliances[tag];
    if (!had || Date.parse(entry.at) >= Date.parse(had.at)) file.alliances[tag] = entry;
  }
  file.updatedAt = new Date().toISOString();
  await store.write(POSITIONS(), file);
  return file;
}

/** Collected skins, { uid: [skin, checkedAt, level, x, y] } (api/_skins.js keeps them). */
export async function readSkinMap(store = blobStore) {
  if (store === blobStore && !blobToken()) return {};
  return (await store.read(`${prefix()}/skins.json`))?.players || {};
}

/** Every NAP player's position file, as saved (api/_skins.js picks whom to check from it). */
export async function readPositionsFile(store = blobStore) {
  if (store === blobStore && !blobToken()) return null;
  return store.read(POSITIONS());
}

/** The map's view: NAP alliances only (one left the NAP is left out), members flattened. */
export function napPositionsView(file, tags, skins = null) {
  const alliances = [];
  const members = [];
  // A player who moved alliance between two alliances' lookups is in both: shown once, from
  // the newer lookup
  const seen = new Set();
  const newestFirst = tags
    .filter((tag) => file?.alliances?.[tag])
    .sort((a, b) => Date.parse(file.alliances[b].at) - Date.parse(file.alliances[a].at));
  for (const tag of newestFirst) {
    const a = file.alliances[tag];
    alliances.push({ tag, at: a.at, members: a.members.length });
    for (const [uid, name, power, x, y, avatar, rank, kills, level, frame] of a.members) {
      if (seen.has(String(uid))) continue;
      seen.add(String(uid));
      members.push({
        uid: String(uid),
        name,
        power,
        x,
        y,
        avatar,
        rank,
        tag,
        kills: kills ?? null,
        level: level ?? null,
        frame: frame || null,
        // Their Sanctuary's skin, once collected (api/_skins.js); null: the usual building
        skin: skins?.[String(uid)]?.[0] || null,
      });
    }
  }
  alliances.sort((a, b) => tags.indexOf(a.tag) - tags.indexOf(b.tag));
  const missing = tags.filter((tag) => !file?.alliances?.[tag]);
  return { alliances, members, missing };
}

export async function readNapPositions({ gist, store = blobStore } = {}) {
  const tags = napTags(gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {});
  if (store === blobStore && !blobToken()) return napPositionsView(null, tags);
  const [file, skins] = await Promise.all([store.read(POSITIONS()), readSkinMap(store)]);
  return napPositionsView(file, tags, skins);
}

/**
 * Keeps the R4 titles of alliances just looked up live: each one's members are written over
 * (a title given up is dropped); other alliances' entries stay. Never throws.
 */
export async function saveTitles(found, store = blobStore) {
  try {
    const titles = (await store.read(TITLES())) || {};
    let changed = false;
    for (const a of Object.values(found || {})) {
      for (const m of a?.members || []) {
        const titled = /^R4\s*·\s*\S/.test(m.rank || '');
        if (titled && titles[m.uid] !== m.rank) {
          titles[m.uid] = m.rank;
          changed = true;
        } else if (!titled && m.uid in titles) {
          delete titles[m.uid];
          changed = true;
        }
      }
    }
    if (changed) await store.write(TITLES(), titles);
  } catch (err) {
    console.warn('R4 titles not kept:', err.message);
  }
}

/** The R4 titles kept from live lookups ({ uid: "R4 · Diplomat" }), or {}. */
export async function readTitles(store = blobStore) {
  try {
    return (await store.read(TITLES())) || {};
  } catch {
    return {};
  }
}

/** A Steward's Refresh: every NAP alliance asked again, live from the game. */
export async function refreshNapPositions({ gist, store = blobStore, fetchImpl } = {}) {
  if (store === blobStore && !blobToken()) throw new Error('No Blob store on this deployment');
  const tags = napTags(gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {});
  // By tag, or by the game's number for an alliance renamed in the game (api/_alliance_ids.js)
  const todo = tags;
  const answers = await measureAlliances(
    todo,
    { fresh: true, timeoutMs: 7000, use: 'steward' },
    { store, batch: todo.length || 1, fetchImpl },
  );
  const found = {};
  const failed = [];
  todo.forEach((tag, i) => (answers[i] ? (found[tag] = answers[i]) : failed.push(tag)));
  await saveTitles(found, store);
  const file = Object.keys(found).length
    ? await savePositions(found, store)
    : await store.read(POSITIONS());
  // Answers that are the tracker's saved copy (api/_old_might.js)
  const notLive = Object.keys(found).filter((tag) => !found[tag].live);
  return {
    ...napPositionsView(file, tags, await readSkinMap(store)),
    failed,
    asked: todo.length,
    notLive,
  };
}

/**
 * Takes the day's snapshot when one is due (called by the reminder check). Alliances already
 * measured today are kept; a failed lookup is tried again on the next check in the window.
 * Returns a short report for the check's answer.
 */
/** The Stats tab's private Blob files (also used by api/_skins.js). */
export const blobStore = { read: readJson, write: writeJson };
/** The files exactly as stored (the alliance ID move and its undo). */
export const rawBlobStore = { read: readRaw, write: writeRaw };
export const statsPath = (name) => `${prefix()}/${name}`;
export const statsStoreReady = () => Boolean(blobToken());

export async function checkStatsSnapshot({
  gist,
  now = Date.now(),
  dryRun = false,
  store = blobStore,
  fetchImpl,
} = {}) {
  const due = statsSnapshotDue(now, gistJson(gist, 'calendar-state.json', {}));
  if (!due) return { due: false };
  if (!trackerConfigured()) return { due: true, error: 'LAT_API_KEY is not set' };
  if (store === blobStore && !blobToken()) {
    return { due: true, error: 'No Blob store on this deployment' };
  }

  const tags = napTags(gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {});
  const today = (await store.read(dayFile(due.day))) || {
    day: due.day,
    at: null,
    alliances: {},
  };
  // Not asked again: alliances done today, and ones the tracker just said it doesn't have
  const todo = tags.filter((t) => !today.alliances[t]);
  const report = { due: true, day: due.day, measured: [], failed: [], old: [] };
  if (!todo.length) return { ...report, note: 'already taken' };

  // A live game lookup (the tracker's own copy can be hours old). On Top 4 race days the
  // race has just asked for the same alliances: that answer is reused (freshWithinMs).
  // (By tag, or by the game's number for an alliance renamed in the game: api/_alliance_ids.js)
  // An earlier day's numbers sent again aren't today's: left out, as one that didn't answer
  const summary = (await store.read(SUMMARY())) || { days: [], alliances: {} };
  const known = lastKnown(summary, due.day);
  const { found, old } = await measureNew(
    todo,
    { fresh: true, timeoutMs: 6000, freshWithinMs: 10 * 60000, use: 'automation' },
    {
      store,
      fetchImpl,
      before: (tag) => numbersBefore(summary, tag, due.day),
      // The day's number is one the game sent on that day (GT)
      notBefore: Date.parse(`${due.day}T00:00:00Z`) - GT_OFFSET_MS,
      now,
    },
  );
  report.old = old;
  const answered = {};
  todo.forEach((tag, i) => {
    if (found[i]) {
      answered[tag] = found[i];
      today.alliances[tag] = dayEntry(found[i]);
      report.measured.push(tag);
    } else report.failed.push(tag);
  });
  if (dryRun) return { ...report, note: 'dry run: nothing saved' };
  if (!report.measured.length) return report;

  today.at = today.at || new Date(now).toISOString();
  await store.write(dayFile(due.day), today);
  await saveTitles(answered, store);
  // Older days keep no positions (maintainer review, 2026-11-20): the map only needs today's
  // (positions.json), and "away from the hive" is worked out on the day itself, so keeping
  // every day's X/Y would only build up a history of where everyone moved
  try {
    await forgetOldPositions(due.day, store);
  } catch (err) {
    console.warn('Old positions not removed:', err.message);
  }
  // The map's "All NAP players" gets the same positions, for free
  try {
    await savePositions(answered, store);
  } catch (err) {
    console.warn('NAP positions not saved:', err.message);
  }

  // The first time: earlier points from the Top 4 race's snapshots, so the chart has a start
  if (!summary.days.length) seedFromRace(summary, gist);
  if (!summary.days.includes(due.day)) summary.days.push(due.day);
  summary.days.sort();
  summary.members = summary.members || {};
  for (const [tag, a] of Object.entries(today.alliances)) {
    summary.alliances[tag] = { ...(summary.alliances[tag] || {}), [due.day]: a.power };
    // Member counts too (the dashboard's growth card)
    summary.members[tag] = { ...(summary.members[tag] || {}), [due.day]: a.members };
  }
  // Only about a year of points
  const keep = new Set(summary.days.slice(-KEEP_DAYS));
  summary.days = summary.days.filter((d) => keep.has(d));
  for (const series of [...Object.values(summary.alliances), ...Object.values(summary.members)]) {
    for (const d of Object.keys(series)) if (!keep.has(d)) delete series[d];
  }
  // From this day on an old number is told by its age, not by being the same as before
  summary.aged = summary.aged || due.day;
  summary.updatedAt = new Date(now).toISOString();
  await store.write(SUMMARY(), summary);

  // Each player's Might over the last month, and the Top players lists from it
  const series = (await store.read(PLAYER_SERIES())) || { days: [], p: {} };
  // Alliances with no new numbers stay in the lists and the lookup as they were last
  const carried = {};
  const files = new Map();
  for (const tag of tags) {
    const from = !today.alliances[tag] && known[tag]?.day;
    if (!from) continue;
    if (!files.has(from)) files.set(from, await store.read(dayFile(from)));
    const entry = files.get(from)?.alliances?.[tag];
    if (entry) carried[tag] = entry;
  }
  const real = withoutRepeats(summary).alliances;
  const oldDays = Object.fromEntries(
    Object.entries(summary.alliances).map(([tag, s]) => [
      tag,
      Object.keys(s).filter((d) => !(d in real[tag])),
    ]),
  );
  const top = topPlayers(series, today, due.day, { carried, oldDays });
  await store.write(PLAYER_SERIES(), series);
  await store.write(TOP(), top);
  await store.write(
    PLAYER_INDEX(),
    playerIndex({ alliances: { ...carried, ...today.alliances } }, due.day),
  );
  report.saved = true;
  return report;
}

// ---------------------------------------------------------------------------------------
// Alliance IDs step 6: the Steward's move of the Stats files (api/_stats_ids.js), and its undo
// ---------------------------------------------------------------------------------------

/** stats/days/x.json → stats/<folder>/days/x.json (test/stats/… alike). */
const backupPath = (path, folder) => path.replace(/(^|\/)stats\//, `$1stats/${folder}/`);

/** Every Stats file that holds alliances: [{ path, kind }]. */
async function statsFiles(listImpl = list) {
  const out = [];
  let cursor;
  do {
    const page = await listImpl({
      prefix: `${prefix()}/`,
      cursor,
      token: blobToken(),
      limit: 1000,
    });
    for (const b of page.blobs) {
      const kind = statsKind(b.pathname);
      if (kind) out.push({ path: b.pathname, kind });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/** The switch in the Gist (alliance-id-moves.json `stats`), saved with updateGist. */
async function setStatsSwitch(on, now) {
  const { updateGist } = await import('./_gist.js');
  await updateGist((gist) => {
    const moves = { ...gistJson(gist, MOVES_FILE, {}) };
    if (on) {
      moves.stats = true;
      moves.stats_at = now.toISOString();
    } else {
      delete moves.stats;
      delete moves.stats_at;
    }
    return {
      raw: true,
      files: { [MOVES_FILE]: moves },
      description: on ? 'Alliance IDs step 6: Stats files by ID' : 'Alliance IDs step 6 undone',
    };
  });
  setStatsContext(null);
}

const sameJson = (a, b) => {
  const c = (v) =>
    Array.isArray(v)
      ? v.map(c)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, c(v[k])]),
          )
        : v;
  return JSON.stringify(c(a)) === JSON.stringify(c(b));
};

/**
 * Moves the Stats files to IDs: every file is converted and checked first (turned back into
 * tags it must be the file it was), and nothing is written unless all pass; then each file's
 * old form is kept under <stats>/backup-before-ids/, the new one written, and the switch
 * turned on. Returns { moved, counts: { files, days }, backup } | { already: true }.
 */
export async function moveStatsToIds({ now = new Date(), store = rawBlobStore, files } = {}) {
  if (store === rawBlobStore && !blobToken()) throw new Error('No Blob store on this deployment');
  const ctx = await statsContext({ fresh: true });
  if (ctx.moved) return { already: true };
  const todo = [];
  for (const f of files || (await statsFiles())) {
    const data = await store.read(f.path);
    if (!data || isStatsById(data)) continue;
    const moved = statsByIdForm(f.kind, data, ctx.register);
    if (!sameJson(statsView(f.kind, moved, ctx.register), statsOriginal(f.kind, data))) {
      throw new Error(`${f.path} does not turn back into what it was: nothing was moved.`);
    }
    todo.push({ ...f, data, moved });
  }
  for (const f of todo) {
    await store.write(backupPath(f.path, 'backup-before-ids'), f.data);
    await store.write(f.path, f.moved);
  }
  await (store.setSwitch || setStatsSwitch)(true, now);
  return {
    moved: true,
    store: 'stats',
    counts: { files: todo.length, days: todo.filter((f) => f.kind === 'day').length },
    backup: `${prefix()}/backup-before-ids/`,
  };
}

/** Turns the Stats files back into tags (keeping what was added since), switch off first. */
export async function moveStatsToTags({ now = new Date(), store = rawBlobStore, files } = {}) {
  if (store === rawBlobStore && !blobToken()) throw new Error('No Blob store on this deployment');
  const ctx = await statsContext({ fresh: true });
  if (!ctx.moved) return { already: true };
  await (store.setSwitch || setStatsSwitch)(false, now);
  let count = 0;
  let days = 0;
  for (const f of files || (await statsFiles())) {
    const data = await store.read(f.path);
    if (!isStatsById(data)) continue;
    await store.write(backupPath(f.path, 'backup-by-id'), data);
    await store.write(f.path, statsView(f.kind, data, ctx.register));
    count += 1;
    if (f.kind === 'day') days += 1;
  }
  return {
    undone: true,
    store: 'stats',
    counts: { files: count, days },
    backup: `${prefix()}/backup-by-id/`,
  };
}

/** Is the site writing Stats files by ID? */
export const statsForm = (gist) => (gistJson(gist, MOVES_FILE, {}).stats ? 'id' : 'tag');

/** The Stats move's backup files (stats/backup-before-ids/, stats/backup-by-id/): their paths. */
export async function statsBackups(listImpl = list) {
  if (!blobToken()) return [];
  const out = [];
  for (const folder of ['backup-before-ids/', 'backup-by-id/']) {
    let cursor;
    do {
      const page = await listImpl({
        prefix: `${prefix()}/${folder}`,
        cursor,
        token: blobToken(),
        limit: 1000,
      });
      out.push(...page.blobs.map((b) => b.pathname));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  }
  return out;
}

/** Deletes them (the tidy-up, plan step 8). Only paths under a backup folder. */
export async function deleteStatsBackups(paths) {
  const ok = paths.filter((p) => /(^|\/)stats\/backup-(before-ids|by-id)\//.test(p));
  for (let i = 0; i < ok.length; i += 100) await del(ok.slice(i, i + 100), { token: blobToken() });
  return ok.length;
}
