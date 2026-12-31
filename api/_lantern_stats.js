// api/_lantern_stats.js
// Keep the Lantern Lit's leaderboards (/fire-stats, owner 2026-12-16: "keep track of best
// performances, like most stickers, most shinies, most stokes, and most stickers stolen", with
// "the stat type, and the leaderboard time range (today, this week, this month, all time)").
// Helpers, not an endpoint.
//
// Each stat is counted as it happens into one sorted set per day
// (<prefix>top:<stat>:day:<day>, member: Discord user ID, score: the count), kept a little over
// a month. A week's or month's board is added up from its days when someone looks (one ZUNION:
// boards are read far less often than counts are made; owner, 2026-12-18: two store commands
// fewer per count, for the free store's monthly limit). Weeks and months that began before
// DAYS_FROM still have their own set, which each count went into as well. Days,
// weeks (from Monday) and months follow UTC.
// All time: stokes come from the players' records (stokes and relights); the others have an
// all-time set of their own. Stickers and Shiny were the copies held until 2026-12-31, so burns
// and merges put All time below the month (owner: "Count every sticker ever found"); their sets
// are started once from what was already counted (START).
//
// - stickers: stickers found (a claimed drop, or a Shiny caught in a spark round)
// - shiny: Shiny stickers found (the same, Shiny ones)
// - stokes: stokes, relights included
// - stolen: "stickers stolen": a sticker someone else pressed Claim for just after (within a
//   minute of) its claim. Counted once per sticker, for whoever claimed it.

import { memoOn, store } from './_map_session.js';
import { STICKERS } from './_lantern_stickers.js';

export const STATS = ['stickers', 'shiny', 'stokes', 'stolen'];
export const RANGES = ['day', 'week', 'month', 'all'];
/** The page's: also the week that ended last Sunday (Discord has it as Monday's card). */
export const PAGE_RANGES = [...RANGES, 'last'];
export const TOP = 10;
/** A late Claim counts as a snatch this long after the claim. */
export const SNATCH_MS = 60 * 1000;

const DAY_MS = 24 * 3600 * 1000;
// Kept a little longer than shown, then dropped by the store
const KEEP_S = { day: 33 * 24 * 3600, week: 15 * 24 * 3600, month: 70 * 24 * 3600 };
// The first week (its Monday) and month added up from days; earlier ones have their own sets.
// Whole periods, so nothing is counted twice while the change goes live.
export const DAYS_FROM = { week: '2026-12-21', month: '2027-01' };
const fromDays = (range, period) => DAYS_FROM[range] != null && period >= DAYS_FROM[range];

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** The day, week (its Monday) and month a moment falls in, in UTC. */
export function periods(now = Date.now()) {
  const d = new Date(now);
  const monday = new Date(now - ((d.getUTCDay() + 6) % 7) * DAY_MS);
  return {
    day: ymd(d),
    week: ymd(monday),
    month: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`,
  };
}

/** The days of this week or month so far (UTC), oldest first. */
export function daysOf(range, now = Date.now()) {
  const today = new Date(now);
  const first =
    range === 'week'
      ? new Date(now - ((today.getUTCDay() + 6) % 7) * DAY_MS)
      : new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const out = [];
  for (
    let t = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate());
    t <= now;
    t += DAY_MS
  )
    out.push(ymd(new Date(t)));
  return out;
}

/** The seven days of the week that ended last Sunday (UTC), Monday first. */
export function lastWeekDays(now = Date.now()) {
  const monday = Date.parse(`${periods(now).week}T00:00:00Z`);
  return Array.from({ length: 7 }, (_, i) => ymd(new Date(monday - (7 - i) * DAY_MS)));
}

const key = (prefix, stat, range, period) =>
  range === 'all' ? `${prefix}top:${stat}:all` : `${prefix}top:${stat}:${range}:${period}`;

const EXPIRE_EVERY_MS = 60 * 60 * 1000;
const expiresSet = new Map(); // board key -> when this server last set its expiry
/** Forgets which expiries were set (tests). */
export const forgetExpiries = () => expiresSet.clear();

/**
 * Store commands adding `n` to a player's `stat` for today, this week and this month (and, for
 * all but stokes, all time). Sent with the action's own commands, so it costs no extra trip.
 */
export function countCmds(prefix, uid, stat, n = 1, now = Date.now()) {
  if (!STATS.includes(stat) || !/^\d{1,25}$/.test(String(uid)) || !n) return [];
  const at = periods(now);
  const cmds = [];
  for (const range of ['day', 'week', 'month']) {
    if (fromDays(range, at[range])) continue;
    const k = key(prefix, stat, range, at[range]);
    cmds.push(['ZINCRBY', k, n, String(uid)]);
    // Each board's expiry is set once an hour per server, not with every count (owner,
    // 2026-12-17: the free store's monthly commands); a board wiped and begun again in that
    // hour gets its expiry at the next one
    if (!(now - (expiresSet.get(k) || -Infinity) < EXPIRE_EVERY_MS)) {
      cmds.push(['EXPIRE', k, KEEP_S[range]]);
      expiresSet.set(k, now);
    }
  }
  if (stat !== 'stokes') cmds.push(['ZINCRBY', key(prefix, stat, 'all'), n, String(uid)]);
  return cmds;
}

/**
 * Someone pressed Claim too late. If another player claimed that sticker under a minute ago,
 * it counts as snatched, once per sticker (the first late press). Returns whether it counted.
 */
export async function countSnatch(prefix, { uid, lastClaim, now = Date.now(), env }) {
  const by = lastClaim?.uid;
  if (!by || String(by) === String(uid) || !lastClaim.at) return false;
  if (now - lastClaim.at > SNATCH_MS || now < lastClaim.at) return false;
  const [first] = await store(
    [['SET', `${prefix}snatched:${lastClaim.at}`, '1', 'NX', 'PX', 2 * SNATCH_MS]],
    { env },
  );
  if (first !== 'OK') return false;
  await store(countCmds(prefix, by, 'stolen', 1, now), { env });
  return true;
}

/** The keys of everyone's record. */
export const scanPlayers = async (prefix, env) => {
  const found = [];
  let cursor = '0';
  do {
    const [[next, keys]] = await store([['SCAN', cursor, 'MATCH', `${prefix}p:*`, 'COUNT', 500]], {
      env,
    });
    cursor = String(next);
    found.push(...(keys || []));
  } while (cursor !== '0');
  return found;
};

/** Everyone who has played, for the page's search: [{ uid, name, title, xp }], by name. */
export async function everyone(prefix, { now = Date.now(), env = process.env } = {}) {
  const seen = memoOn(env) ? allSeen.get(`${prefix}everyone`) : null;
  if (seen && now - seen.at < ALL_MS) return seen.all;
  const found = [...new Set(await scanPlayers(prefix, env))];
  const rows = found.length
    ? await store(
        found.map((k) => ['HMGET', k, 'name', 'title', 'xp']),
        { env },
      )
    : [];
  const all = found
    .map((k, i) => {
      const [name, title, xp] = rows[i] || [];
      return {
        uid: k.slice(`${prefix}p:`.length),
        name: name || '',
        title: title || '',
        xp: Number(xp) || 0,
      };
    })
    .filter((p) => p.name && /^\d{1,25}$/.test(p.uid))
    .sort((a, b) => a.name.localeCompare(b.name) || a.uid.localeCompare(b.uid));
  if (memoOn(env)) allSeen.set(`${prefix}everyone`, { at: now, all });
  return all;
}

/** Stokes of all time, from the players' records: [{ uid, n }]. */
async function stokesEver(prefix, env) {
  const found = await scanPlayers(prefix, env);
  if (!found.length) return [];
  const rows = await store(
    found.map((k) => ['HMGET', k, 'stokes', 'relights']),
    { env },
  );
  return found.map((k, i) => ({
    uid: k.slice(`${prefix}p:`.length),
    n: (rows[i] || []).reduce((sum, v) => sum + (Number(v) || 0), 0),
  }));
}

/**
 * Starts an all-time set of stickers or Shiny found, once: for each player the most of the
 * copies they hold, what was counted since the leaderboards began (December's set and the days
 * after it) and what the set has already. In one script, so a find meanwhile is counted once.
 * It only reads the players' records. KEYS: the mark that it's done, the set, December's set;
 * then ARGV[1] days' sets, then the players. ARGV: that number, the length of `<prefix>p:`, the
 * fields that hold the copies.
 */
const START = `
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
local days = tonumber(ARGV[1])
local fields = {}
for i = 3, #ARGV do fields[#fields + 1] = ARGV[i] end
for i = 4 + days, #KEYS do
  local uid = string.sub(KEYS[i], tonumber(ARGV[2]) + 1)
  local held = 0
  for _, v in ipairs(redis.call('HMGET', KEYS[i], unpack(fields))) do
    held = held + (tonumber(v or '0') or 0)
  end
  local counted = 0
  for j = 3, 3 + days do
    counted = counted + tonumber(redis.call('ZSCORE', KEYS[j], uid) or '0')
  end
  local n = math.max(held, counted, tonumber(redis.call('ZSCORE', KEYS[2], uid) or '0'))
  if n > 0 then redis.call('ZADD', KEYS[2], n, uid) end
end
redis.call('SET', KEYS[1], '1')
return 1`;
async function startAllTime(prefix, stat, now, env) {
  const players = [...new Set(await scanPlayers(prefix, env))];
  const days = [];
  const first = Date.parse(`${DAYS_FROM.month}-01T00:00:00Z`);
  for (let t = Math.max(first, now - KEEP_S.day * 1000); t <= now; t += DAY_MS)
    days.push(key(prefix, stat, 'day', ymd(new Date(t))));
  const today = key(prefix, stat, 'day', periods(now).day);
  if (now >= first && !days.includes(today)) days.push(today);
  const keys = [startedKey(prefix, stat), key(prefix, stat, 'all'), DEC(prefix, stat)];
  const fields = STICKERS.map((s) => `${stat === 'shiny' ? 's' : 'c'}:${s.id}`);
  const all = [...keys, ...days, ...players];
  await store([['EVAL', START, all.length, ...all, days.length, `${prefix}p:`.length, ...fields]], {
    env,
  });
}
// (named as the set, so a wipe of the stickers takes both)
const startedKey = (prefix, stat) => `${prefix}top:${stat}:started`;
const DEC = (prefix, stat) => key(prefix, stat, 'month', '2026-12');

// All time reads every player, so the page's looks share one reading for a minute (per server;
// on Vercel only, as the store's own memory)
const ALL_MS = 60 * 1000;
const allSeen = new Map(); // `<prefix><stat>` -> { at, all }

/**
 * A leaderboard: { rows: [{ uid, name, title, xp, n, place }] } with the top ten (ties share
 * a place), names, chosen titles ('' = their level's) and XP from the players' records. With
 * `uid` (the page): also `mine`, that player's own row when they're outside the ten, or null.
 * Last week's also has its `week`: { from, to (its Monday and Sunday), total (everyone's) }.
 */
export async function leaderboard(
  prefix,
  { stat, range, uid = '', now = Date.now(), env = process.env } = {},
) {
  if (!STATS.includes(stat) || !PAGE_RANGES.includes(range)) throw new Error('Unknown leaderboard');
  let all;
  if (range === 'all' && stat === 'stokes') {
    const seen = uid && memoOn(env) ? allSeen.get(prefix + stat) : null;
    all = seen && now - seen.at < ALL_MS ? seen.all : await stokesEver(prefix, env);
    if (all !== seen?.all && memoOn(env)) allSeen.set(prefix + stat, { at: now, all });
  } else {
    if (range === 'all' && stat !== 'stolen') {
      const [started] = await store([['EXISTS', startedKey(prefix, stat)]], { env });
      if (!started) await startAllTime(prefix, stat, now, env);
    }
    const period = periods(now)[range];
    const last = uid ? -1 : TOP * 3; // (their own place needs the whole board)
    let cmd = ['ZREVRANGE', key(prefix, stat, range, period), 0, last, 'WITHSCORES'];
    if (range === 'last' || fromDays(range, period)) {
      const its = range === 'last' ? lastWeekDays(now) : daysOf(range, now);
      const days = its.map((d) => key(prefix, stat, 'day', d));
      cmd = ['ZUNION', days.length, ...days, 'WITHSCORES'];
    }
    const [flat] = await store([cmd], { env });
    all = [];
    for (let i = 0; i + 1 < (flat || []).length; i += 2)
      all.push({ uid: flat[i], n: Number(flat[i + 1]) || 0 });
  }
  const ranked = all.filter((r) => r.n > 0).sort((a, b) => b.n - a.n || a.uid.localeCompare(b.uid));
  const top = ranked.slice(0, TOP);
  const own = uid ? ranked.slice(TOP).find((r) => r.uid === String(uid)) : null;
  const listed = own ? [...top, own] : top;
  const names = listed.length
    ? await store(
        listed.map((r) => ['HMGET', `${prefix}p:${r.uid}`, 'name', 'title', 'xp']),
        { env },
      )
    : [];
  const rows = listed.map((r, i) => {
    const [name, title, xp] = names[i] || [];
    // Ties share the place of the first of them
    const place = ranked.findIndex((x) => x.n === r.n) + 1;
    return { ...r, name: name || '?', title: title || '', xp: Number(xp) || 0, place };
  });
  const board = { rows: rows.slice(0, top.length), mine: own ? rows.at(-1) : null };
  if (range !== 'last') return board;
  const days = lastWeekDays(now);
  const total = ranked.reduce((sum, r) => sum + r.n, 0);
  return { ...board, week: { from: days[0], to: days[6], total } };
}

/**
 * The week that ended last Sunday (UTC), for Monday's recap: { from, to (its Monday and Sunday),
 * boards: { <stat>: { rows: [{ name, n, place }], more } }, totals: { <stat>: n } }. Each board
 * has places 1 to 3 (ties share a place, so there can be more than three: `most` at most, and
 * `more` counts the rest). Null when nothing was counted that week.
 */
export async function lastWeek(prefix, { now = Date.now(), most = 5, env = process.env } = {}) {
  const days = lastWeekDays(now);
  const flat = await store(
    STATS.map((stat) => {
      const from = days.map((d) => key(prefix, stat, 'day', d));
      return ['ZUNION', from.length, ...from, 'WITHSCORES'];
    }),
    { env },
  );
  const boards = {};
  const totals = {};
  STATS.forEach((stat, s) => {
    const all = [];
    for (let i = 0; i + 1 < (flat[s] || []).length; i += 2)
      all.push({ uid: flat[s][i], n: Number(flat[s][i + 1]) || 0 });
    const ranked = all
      .filter((r) => r.n > 0)
      .sort((a, b) => b.n - a.n || a.uid.localeCompare(b.uid));
    totals[stat] = ranked.reduce((sum, r) => sum + r.n, 0);
    const placed = ranked
      .map((r) => ({ ...r, place: ranked.findIndex((x) => x.n === r.n) + 1 }))
      .filter((r) => r.place <= 3);
    boards[stat] = { rows: placed.slice(0, most), more: Math.max(0, placed.length - most) };
  });
  const uids = [...new Set(STATS.flatMap((stat) => boards[stat].rows.map((r) => r.uid)))];
  if (!uids.length) return null;
  const found = await store(
    uids.map((uid) => ['HGET', `${prefix}p:${uid}`, 'name']),
    { env },
  );
  for (const stat of STATS)
    boards[stat].rows = boards[stat].rows.map(({ uid, n, place }) => ({
      name: found[uids.indexOf(uid)] || '?',
      n,
      place,
    }));
  return { from: days[0], to: days[6], boards, totals };
}

/** The leaderboards' keys (wipes clear them with what they count). */
export const statKeyPattern = (prefix) => `${prefix}top:`;
export const statOfKey = (prefix, k) =>
  k.startsWith(`${prefix}top:`) ? k.slice(`${prefix}top:`.length).split(':')[0] : null;
