// api/_map_session.js
// The planning board (owner, 2026-12-14; Season 2's map, steps 5 and 6, docs/STANDING-BOARD-PLAN.md).
// One board per season's map for the whole server (step 6a: it replaced the Activity's
// sessions), open until a Steward closes it (Season 2's always), so alliances in other time zones drop in, take
// their turn and leave. R4s, R5s and Stewards only: the server refuses everyone else, who see
// the regular maps. The page checks it every few seconds, slowing to a minute while nothing
// changes (no live connection yet: Vercel can't hold one; step 6b adds push).
//
// Reached through /api/dashboard (no function of its own: 12-function limit), before it reads the
// Gist, so a check costs one store command and no Gist read:
//   GET  ?map-session=poll&season=2&rev=…[&here=1&polls=n&avatar=…][&usage=1 (Stewards)]
//   POST { action: 'map-session-start', season, settings, from }  Stewards ('copy': carry on
//        from the last closed board's copy in the Gist)
//   POST { action: 'map-session-pick', season, square }   the R4/R5 of the alliance whose turn
//   POST { action: 'map-session-unpick', season, square }  the same officers: their own
//        alliance's pick taken back (a Steward's change isn't theirs to take back)
//   POST { action: 'map-session-set', season, square, to }  Stewards: any square, any time
//   POST { action: 'map-session-settings' | 'map-session-give' | 'map-session-skip', … } Stewards
//   POST { action: 'map-session-sent', season, n }  Stewards: the board was sent as a proposal
//        (it stays open: a rejected proposal mustn't wipe the work)
//   POST { action: 'map-session-undo' | 'map-session-pause' | 'map-session-resume', season }
//        Stewards: take back the latest change (again for the one before); stop and restart
//        picks and the turn timer
//   POST { action: 'map-session-end', season }    Stewards: close the board (copied first)
//   POST { action: 'map-session-restart', season, settings, from }  Stewards: close it and open
//        a new one at once ('copy': from the board closed before it)
// Season 2's board is always open (owner, 2026-12-31): when there is none, the first check by
// someone who may see it opens one, on Free pick (openStanding).
// Whose turn it is: api/_map_session_turns.js. A turn whose time ran out moves on when anyone
// next touches the board (a check, a pick): nobody needs to be watching.
//
// The store is Upstash Redis (Vercel's Marketplace; KV_REST_API_URL and KV_REST_API_TOKEN),
// spoken to over its REST API with fetch (no package). Every command counts (a free plan's limit,
// or $0.20 per 100,000: boardCaps), so a check is one command (MGET of the board's revision, its turn and its copy mark);
// who's here is sent every 2 minutes (`here=1`), and the board only when its revision has
// changed. Live and the test site share the store: every key starts with the deployment
// (`ms:live:`, `ms:dev:`), set here, never by the page.
//
// Keys, per board (<id>: s1 or s2, the season's map; kept a year after the last change or copy):
//   b:<id>   the board: { season, by, at, order, live, followed } (JSON): the alliances in
//            NAP rank order and the live map's owners, kept up with the live map
//            (followLiveMap, api/_board_follow.js; followed: when its owners last changed)
//   t:<id>   whose turn it is (JSON, api/_map_session_turns.js); a pick or a turn change
//            saves it only if nobody changed it meanwhile (TURN_SCRIPT), so two picks at
//            once can't both win
//   l:<id>   what happened, newest first (the last 50)
//   c:<id>   its changes, one field per square: { to, by, at } (JSON; pick: 1 when an
//            officer picked it, which is what they may take back), so two people
//            changing different squares at once can't overwrite each other
//   x:<id>   what Undo can take back, newest first (the last 20 picks and changes):
//            { kind (pick, set or unpick), square, tag, prev (the square's change before, or
//            null), before (the turn before a pick), after (turnKey after it) } (JSON)
//   r:<id>   the revision, raised by every change
//   h:<id>   who's here, one field per person: { name, avatar, tag, steward, seen }
//   f:<id>   compared with the live map lately (an hour; followLiveMap)
//   k:<id>   copied to the Gist today (a day; an hour after a failed copy)
//   o:<id>   a board is being opened (a minute at most), so one check at a time opens one
//   u:<YYYY-MM>  this month's use, so boards stop at a limit (boardCaps)
//
// The Gist keeps a copy of each board (map-boards.json, by <id>), made once a day while it's
// open and when it closes, so nothing is lost if the store forgets it (Season 2's then opens from
// it again by itself); a Steward can open a new board from the last one closed (`closed`, by <id>). No other endpoint sends that file, and the test site's copy of the
// live data leaves it out (api/_gist.js NOT_COPIED).

import { CAL_KEY, countCommands } from './_usage.js';
import { SEASON2_SQUARE } from './_map_seasons.js';
import s1Cities from './_cities_data.js';
import { say } from './_messages.js';
import { gistJson, readGist, updateGist } from './_gist.js';
import { getWaitUntil } from './_after_response.js';
import { cleanChannel, pingTurn } from './_board_pings.js';
import { followMap } from './_board_follow.js';
import { readRegister } from './_alliance_register.js';
import { currentTagFor } from './_rename.js';
import { boardChannel, boardToken, publishBoard, pushClientId, pushConfig } from './_board_push.js';
import {
  advance,
  afterPick,
  boardFacts,
  changeSettings,
  cleanSettings,
  firstTurn,
  reopen,
  giveTurn,
  keepPause,
  pauseTurn,
  pickProblem,
  resumeTurn,
  runOut,
  turnBack,
  turnKey,
  turnToPing,
} from './_map_session_turns.js';

const DAY = 24 * 3600;
/** How often a board in use is compared with the live map (changes the site makes itself tell it
 *  at once; this catches the rest, and a change read back too early: FOLLOW_AGAIN). */
const FOLLOW_EVERY = 3600;
const FOLLOW_AGAIN = 60;
/** How long a board's keys are kept after its last change or daily copy (30 days until
 *  2026-12-31: a standing board nobody opened for a month lost its last day's picks). */
const KEEP = 365 * DAY;
/** How long one check may take to open Season 2's board; after a failure, when it's tried again. */
const OPENING = 60;
const HERE_FRESH_MS = 150 * 1000; // not heard from for longer: gone (pages say so every 2 min)
/**
 * The month's use (store commands, roughly) past which no board opens, and at which open boards
 * stop (the pages stop asking), by Upstash's plan: before the free plan's 500,000, or at about $5
 * on pay as you go (owner, 2026-12-31; $0.20 per 100,000).
 */
export const CAPS = {
  free: { open: 420000, stop: 470000 },
  payg: { open: 2400000, stop: 2500000 },
};
/** A pick or a Steward's change, in commands (measured: 22 to 26). */
const CHANGE_USE = 25;
const CAPS_MS = 10 * 60 * 1000;
let capsRead = null; // { at, caps }: the plan hardly ever changes
/** The limits for the plan a Steward chose on the costs card (api/_usage.js); free until then. */
async function boardCaps(run, now) {
  if (capsRead && Math.abs(now - capsRead.at) < CAPS_MS) return capsRead.caps;
  const [cal] = await run([['GET', CAL_KEY]]);
  capsRead = { at: now, caps: parse(cal)?.upstashPlan === 'payg' ? CAPS.payg : CAPS.free };
  return capsRead.caps;
}
/** Forgets the plan as read (tests). */
export const forgetCaps = () => {
  capsRead = null;
};
/** The Gist file with the boards' copies. */
export const BOARDS_FILE = 'map-boards.json';
// Problems whose words name the board (the rest are the turn rules' own)
const PROBLEM_KEYS = { not_listed: 'board_not_listed', max_reached: 'board_max_reached' };

/** The store's address and key (Vercel's Upstash integration), or null when not set up. */
export function storeConfig(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

/** The start of every key: the deployment, so the test site never touches live's boards. */
export function keyPrefix(env = process.env) {
  if (env.VERCEL_ENV === 'production') return 'ms:live:';
  if (env.VERCEL_ENV === 'preview') return 'ms:dev:';
  return 'ms:local:';
}

// A short memory for a few keys that hardly ever change (owner, 2026-12-17: the free store's
// 500,000 commands a month were running out in days). Keep the Lantern Lit read them on every
// stoke, claim and page check: today's rarities, the theme, the Hearth and the game's message. A read of one is answered from this server's memory for up to MEMO_MS;
// any write to it through store() here forgets it at once, so this server never reads back
// stale data after its own change. Other servers may for up to MEMO_MS (a theme change or a
// Hearth level showing a minute late). On Vercel only (or STORE_MEMO=1), so tests that write
// the store directly read it back as before.
const MEMO = /^ln:[a-z]+:(rarity|theme|hearth|post|eng-on|pt-on|access)$/;
const MEMO_MS = 60 * 1000;
const MEMO_READS = new Set(['GET', 'HGETALL']);
const memo = new Map(); // `${command} ${key}` -> { at, value }
export const memoOn = (env) =>
  env.STORE_MEMO === '1' || (env.STORE_MEMO !== '0' && Boolean(env.VERCEL));
/** The keys a command writes (any command but a read; EVAL's are named in its arguments). */
function writtenKeys([name, ...args]) {
  const cmd = String(name).toUpperCase();
  if (
    MEMO_READS.has(cmd) ||
    [
      'HGET',
      'HMGET',
      'MGET',
      'TTL',
      'PTTL',
      'EXISTS',
      'SCAN',
      'PFCOUNT',
      'ZSCORE',
      'ZRANGE',
      'ZREVRANGE',
    ].includes(cmd)
  )
    return [];
  if (cmd === 'EVAL' || cmd === 'EVALSHA')
    return args.slice(2, 2 + (Number(args[1]) || 0)).map(String);
  if (cmd === 'DEL' || cmd === 'UNLINK') return args.map(String);
  return [String(args[0])];
}
/** Forgets one key, so its next read asks the store; without one, everything (tests). */
export const forgetMemo = (key = null) => {
  if (key === null) memo.clear();
  else for (const r of MEMO_READS) memo.delete(`${r} ${key}`);
};

/** Runs store commands in one request; returns their results in order (throws on any error). */
export async function store(commands, { env = process.env, now = Date.now() } = {}) {
  const cfg = storeConfig(env);
  if (!cfg) throw Object.assign(new Error('no store'), { code: 'no_store' });
  const on = memoOn(env);
  const results = new Array(commands.length);
  let send = commands.map((c, i) => i);
  if (on) {
    // Written here: forgotten, and not answered from memory in this same request
    const written = new Set(commands.flatMap(writtenKeys).filter((k) => MEMO.test(k)));
    for (const k of written) for (const r of MEMO_READS) memo.delete(`${r} ${k}`);
    send = [];
    commands.forEach((c, i) => {
      const key = String(c[1]);
      const hit =
        MEMO_READS.has(String(c[0]).toUpperCase()) && MEMO.test(key) && !written.has(key)
          ? memo.get(`${String(c[0]).toUpperCase()} ${key}`)
          : null;
      if (hit && now - hit.at < MEMO_MS)
        results[i] = Array.isArray(hit.value) ? [...hit.value] : hit.value;
      else send.push(i);
    });
    if (!send.length) return results;
  }
  const res = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(send.map((i) => commands[i])),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`store ${res.status}`);
  countCommands(send.length); // the Steward usage card (api/_usage.js)
  const out = await res.json();
  out.forEach((r, j) => {
    if (r && r.error) throw new Error(`store: ${r.error}`);
    const i = send[j];
    results[i] = r ? r.result : null;
    if (!on) return;
    const [name, key] = commands[i];
    const cmd = String(name).toUpperCase();
    if (
      MEMO_READS.has(cmd) &&
      MEMO.test(String(key)) &&
      !commands.some((c) => writtenKeys(c).includes(String(key)))
    )
      memo.set(`${cmd} ${key}`, {
        at: now,
        value: Array.isArray(results[i]) ? [...results[i]] : results[i],
      });
  });
  return results;
}

const month = (now = new Date()) => now.toISOString().slice(0, 7);
const parse = (s) => {
  try {
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
};
/** HGETALL's flat [field, value, …] as { field: parsed value }. */
function hashOf(flat) {
  const out = {};
  for (let i = 0; Array.isArray(flat) && i < flat.length; i += 2) {
    const v = parse(flat[i + 1]);
    if (v) out[flat[i]] = v;
  }
  return out;
}

/** A square of that season's map. */
export function validSquare(season, square) {
  if (typeof square !== 'string') return false;
  return season === 2
    ? SEASON2_SQUARE.test(square)
    : Object.prototype.hasOwnProperty.call(s1Cities, square);
}

/** An alliance tag as the map writes it ("Unclaimed" gives the square back). */
const validTag = (tag) =>
  typeof tag === 'string' && tag.length >= 1 && tag.length <= 12 && !/[\u0000-\u001f<>]/.test(tag);

/** A Discord profile picture's address, or '' (nothing else is kept). */
const cleanAvatar = (a) =>
  typeof a === 'string' &&
  /^https:\/\/cdn\.discordapp\.com\/(avatars\/\d+\/\w+|embed\/avatars\/\d)\.(png|webp|gif)(\?size=\d{2,4})?$/.test(
    a,
  )
    ? a
    : '';

/** True when the request is for the planning board (the dashboard hands it here first). */
export function isMapSessionRequest(req) {
  return (
    (req.method === 'GET' && Boolean(req.query?.['map-session'])) ||
    (req.method === 'POST' && String(req.body?.action || '').startsWith('map-session-'))
  );
}

/** The board as the page gets it: its opening, changes, whose turn and what happened. */
function boardOf(meta, changes, turn, log, undo = 0) {
  if (!meta) return null;
  const { live: _live, ...rest } = meta; // the page has the live map itself
  // Who opened it, by name only (2026-12-24: the Discord ID went to every officer's page,
  // through Ably and into the Gist copy, and nothing read it)
  const by = rest.by ? { name: rest.by.name } : rest.by;
  // undo: how many changes Undo can take back (a Steward's button)
  return { ...rest, by, changes, turn: turn || null, log: log || [], undo };
}

/** Who's here now (heard from in the last 150 seconds), Stewards first, then by name. */
function hereList(here, now = Date.now()) {
  return Object.entries(here)
    .filter(([, p]) => now - (p.seen || 0) < HERE_FRESH_MS)
    .map(([, p]) => ({
      // (no Discord ID: the page shows the name and the picture)
      name: p.name,
      avatar: p.avatar || '',
      tag: p.tag || '',
      steward: Boolean(p.steward),
    }))
    .sort((a, b) => Number(b.steward) - Number(a.steward) || a.name.localeCompare(b.name));
}

/**
 * Saves the turn only if it is still as read (`expect`), with the change and the log entries,
 * in one step: returns the new revision, or -1 when someone else changed the turn meanwhile.
 * KEYS: turn, changes, rev, log, undo list. ARGV: expect, turn, square ('' none), change (''
 * forgets the square's), log entries (one per line, '' none), ttl, undo entry ('' none), the
 * square's change as read ('' none yet; '*' any: 2026-12-23, a pick only lands on the square as
 * it was read, since in Free pick the turn never changes and two picks of one square both went
 * through).
 */
const TURN_SCRIPT = `
if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return -1 end
if ARGV[3] ~= '' and ARGV[8] ~= '*' and (redis.call('HGET', KEYS[2], ARGV[3]) or '') ~= ARGV[8] then
  return -1
end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[6])
if ARGV[3] ~= '' then
  if ARGV[4] ~= '' then
    redis.call('HSET', KEYS[2], ARGV[3], ARGV[4])
  else
    redis.call('HDEL', KEYS[2], ARGV[3])
  end
  redis.call('EXPIRE', KEYS[2], ARGV[6])
end
if ARGV[7] ~= '' then
  redis.call('LPUSH', KEYS[5], ARGV[7])
  redis.call('LTRIM', KEYS[5], 0, 19)
  redis.call('EXPIRE', KEYS[5], ARGV[6])
end
if ARGV[5] ~= '' then
  for line in string.gmatch(ARGV[5], '[^\\n]+') do redis.call('LPUSH', KEYS[4], line) end
  redis.call('LTRIM', KEYS[4], 0, 49)
  redis.call('EXPIRE', KEYS[4], ARGV[6])
end
local rev = redis.call('INCR', KEYS[3])
redis.call('EXPIRE', KEYS[3], ARGV[6])
return rev`;

// Opening, in one step, unless a board is open already (-1). KEYS: rev, board, changes, turn, log,
// undo list, copied, followed, ping channel. ARGV: board, turn, ttl, until the first copy, until
// compared with the live map, ping channel ('' none), log line ('' none); then square, change pairs.
const OPEN_SCRIPT = `
if redis.call('EXISTS', KEYS[2]) == 1 then return -1 end
redis.call('DEL', KEYS[3], KEYS[5], KEYS[6])
redis.call('SET', KEYS[2], ARGV[1], 'EX', ARGV[3])
redis.call('SET', KEYS[4], ARGV[2], 'EX', ARGV[3])
redis.call('SET', KEYS[7], '1', 'EX', ARGV[4])
redis.call('SET', KEYS[8], '1', 'EX', ARGV[5])
if ARGV[6] ~= '' then redis.call('SET', KEYS[9], ARGV[6]) else redis.call('DEL', KEYS[9]) end
if ARGV[7] ~= '' then
  redis.call('LPUSH', KEYS[5], ARGV[7])
  redis.call('EXPIRE', KEYS[5], ARGV[3])
end
if ARGV[8] then
  local pairs = {}
  for i = 8, #ARGV do pairs[#pairs + 1] = ARGV[i] end
  redis.call('HSET', KEYS[3], unpack(pairs))
  redis.call('EXPIRE', KEYS[3], ARGV[3])
end
local rev = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return rev`;

// Closing: the board's keys go only if its revision is still the one read before its last copy
// was made. KEYS: rev, board, changes, turn, log, undo, copied. ARGV: rev as read, ttl.
const END_SCRIPT = `
if tostring(redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return -1 end
redis.call('DEL', KEYS[2], KEYS[3], KEYS[4], KEYS[5], KEYS[6], KEYS[7])
local rev = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return rev`;

// The board brought up to date with the live map (followLiveMap), only if its revision is still
// the one read. KEYS: rev, board, turn, changes, log, undo list. ARGV: rev as read, board, turn
// ('' none), ttl, log lines ('' none), '1' to empty the undo list, how many squares are no longer
// changes, how many undo entries go; then those squares, those entries, and square, change pairs.
const FOLLOW_SCRIPT = `
if tostring(redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return -1 end
if redis.call('EXISTS', KEYS[2]) == 0 then return -1 end
redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[4])
if ARGV[3] ~= '' then redis.call('SET', KEYS[3], ARGV[3], 'EX', ARGV[4]) end
local at = 9
for i = 1, tonumber(ARGV[7]) do redis.call('HDEL', KEYS[4], ARGV[at]); at = at + 1 end
for i = 1, tonumber(ARGV[8]) do redis.call('LREM', KEYS[6], 0, ARGV[at]); at = at + 1 end
while ARGV[at] do redis.call('HSET', KEYS[4], ARGV[at], ARGV[at + 1]); at = at + 2 end
if ARGV[6] == '1' then redis.call('DEL', KEYS[6]) end
if ARGV[5] ~= '' then
  for line in string.gmatch(ARGV[5], '[^\\n]+') do redis.call('LPUSH', KEYS[5], line) end
  redis.call('LTRIM', KEYS[5], 0, 49)
  redis.call('EXPIRE', KEYS[5], ARGV[4])
end
local rev = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[4])
return rev`;

// Undo (Stewards): takes back the newest entry of x: if it's still the one read (UNDO_SCRIPT
// refuses otherwise, so two undos at once take back one change each), puts the square back
// as it was and, after a pick, the turn too when it's still where the pick left it.
// KEYS: turn, changes, rev, log, undo list. ARGV: the turn as read, the turn to save ('' to
// leave it), the entry as read, the square, its change before ('' for none), the log line, TTL.
const UNDO_SCRIPT = `
if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return -1 end
if (redis.call('LINDEX', KEYS[5], 0) or '') ~= ARGV[3] then return -1 end
redis.call('LPOP', KEYS[5])
if ARGV[2] ~= '' then redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[7]) end
if ARGV[5] ~= '' then
  redis.call('HSET', KEYS[2], ARGV[4], ARGV[5])
else
  redis.call('HDEL', KEYS[2], ARGV[4])
end
redis.call('LPUSH', KEYS[4], ARGV[6])
redis.call('LTRIM', KEYS[4], 0, 49)
redis.call('EXPIRE', KEYS[4], ARGV[7])
local rev = redis.call('INCR', KEYS[3])
redis.call('EXPIRE', KEYS[3], ARGV[7])
return rev`;

/** Officers who pick for their alliance: R4 and R5 (the alliances' own officer roles are R4). */
const isOfficer = (session) => ['R4', 'R5'].includes(session.role);

/**
 * The alliances in NAP rank order, the live map's owners (by tag) for that season, the board's
 * last copy, and the last board closed with something planned on it (each or null).
 */
export async function readMapForSession(season) {
  const gist = await readGist({ timeoutMs: 5000 });
  const state = gistJson(gist, 'map-state.json', {});
  const order = Object.entries(state.alliances || {})
    .filter(([, a]) => a && a.rank !== undefined && a.rank !== null && a.rank !== '')
    .sort(([, a], [, b]) => Number(a.rank) - Number(b.rank))
    .map(([tag]) => tag);
  const owners = (season === 2 ? state.season2_ownership : state.territory_ownership) || {};
  const live = {};
  for (const [square, o] of Object.entries(owners)) {
    const tag = typeof o === 'string' ? o : o?.owner;
    if (tag && tag !== 'Unclaimed') live[square] = tag;
  }
  const file = gistJson(gist, BOARDS_FILE, {});
  const copy = file.boards?.[`s${season}`] || null;
  const closed = file.closed?.[`s${season}`] || (copy?.closed ? copy : null);
  // The planning channel for turn pings (step 6c), copied to the store when a board opens
  const pingChannel = cleanChannel(file.pings?.channel);
  // A tag from before a rename, as it is now
  const register = readRegister(gist);
  return { order, live, copy, closed, pingChannel, tagNow: (tag) => currentTagFor(register, tag) };
}

/** A board's keys in the store (the deployment's own, by board). */
function boardKeys(env, id, now) {
  const p = keyPrefix(env);
  return {
    board: `${p}b:${id}`,
    changes: `${p}c:${id}`,
    rev: `${p}r:${id}`,
    turn: `${p}t:${id}`,
    log: `${p}l:${id}`,
    undo: `${p}x:${id}`,
    here: `${p}h:${id}`,
    copied: `${p}k:${id}`,
    follow: `${p}f:${id}`,
    opening: `${p}o:${id}`,
    ping: `${p}ping`, // the planning channel for turn pings (api/_board_pings.js)
    use: `${p}u:${month(new Date(now))}`,
  };
}

/** The board as a page's check would get it, sent to everyone listening (step 6b). */
async function pushBoard(id, { env, now, deps = {} }) {
  const cfg = pushConfig(env);
  if (!cfg) return;
  const k = boardKeys(env, id, now);
  const r = await store(
    [
      ['GET', k.rev],
      ['GET', k.board],
      ['HGETALL', k.changes],
      ['GET', k.turn],
      ['LRANGE', k.log, 0, 19],
      ['LLEN', k.undo],
    ],
    { env },
  );
  const board = boardOf(
    parse(r[1]),
    hashOf(r[2]),
    parse(r[3]),
    (r[4] || []).map(parse).filter(Boolean),
    Number(r[5]) || 0,
  );
  const message = { rev: Number(r[0]) || 0, board };
  await (deps.publish || publishBoard)(cfg, boardChannel(env, id), message);
}

/** A turn that has just started: its alliance pinged, if a planning channel is chosen. */
async function pingBoardTurn(season, after, turn, { env, now, deps = {} }) {
  const [channel] = await store([['GET', boardKeys(env, `s${season}`, now).ping]], { env });
  if (!channel) return;
  await pingTurn(
    { channel, tag: turn.tag, season, turn, round: after.round, mode: after.mode },
    { env, ...(deps.pings || {}) },
  );
}

/** One open board brought up to date with the live map (api/_board_follow.js); true if it was. */
async function followBoard(season, { env, now, deps, again }) {
  const id = `s${season}`;
  const k = boardKeys(env, id, now);
  const readMap = deps.readMap || readMapForSession;
  const map = await readMap(season);
  // A pick may land meanwhile: then the board is read again
  for (let round = 0; round < 5; round++) {
    const [rev, metaRaw, changesRaw, turnRaw, undoRaw] = await store(
      [
        ['GET', k.rev],
        ['GET', k.board],
        ['HGETALL', k.changes],
        ['GET', k.turn],
        ['LRANGE', k.undo, 0, 19],
        ['SET', k.follow, '1', 'EX', again ? FOLLOW_AGAIN : FOLLOW_EVERY],
      ],
      { env },
    );
    const meta = parse(metaRaw);
    if (!meta) return false;
    const before = parse(turnRaw);
    const next = followMap({ meta, changes: hashOf(changesRaw), turn: before }, map, now);
    if (!next) return false;
    const undo = (undoRaw || []).filter((e) => next.stale.includes(parse(e)?.square));
    const [saved] = await store(
      [
        [
          'EVAL',
          FOLLOW_SCRIPT,
          6,
          k.rev,
          k.board,
          k.turn,
          k.changes,
          k.log,
          k.undo,
          String(rev ?? ''),
          JSON.stringify(next.meta),
          next.turn ? JSON.stringify(next.turn) : '',
          KEEP,
          next.log.map((e) => JSON.stringify(e)).join('\n'),
          next.noUndo ? '1' : '',
          next.gone.length,
          undo.length,
          ...next.gone,
          ...undo,
          ...Object.entries(next.renamed).flatMap(([s, c]) => [s, JSON.stringify(c)]),
        ],
      ],
      { env },
    );
    if (Number(saved) < 0) continue;
    const jobs = [pushBoard(id, { env, now, deps })];
    const turn = turnToPing(before, next.turn);
    if (turn) jobs.push(pingBoardTurn(season, next.turn, turn, { env, now, deps }));
    await Promise.all(
      jobs.map((j) => j.catch((err) => console.error('Planning board:', err.message))),
    );
    return true;
  }
  throw new Error('kept changing while following the live map');
}

/**
 * The open boards brought up to date after the site changed the live map, the NAP ranks or a tag
 * (an accepted proposal, /rank, a rename). Never fails its caller: what was saved is saved, and
 * a board in use is compared again within the hour anyway.
 */
export async function followLiveMap(deps = {}) {
  const env = deps.env || process.env;
  const now = deps.now || Date.now();
  if (!storeConfig(env)) return;
  try {
    const open = await store(
      [1, 2].map((s) => ['EXISTS', boardKeys(env, `s${s}`, now).board]),
      { env },
    );
    for (const season of [1, 2])
      if (Number(open[season - 1])) await followBoard(season, { env, now, deps, again: true });
  } catch (err) {
    console.error('Planning board, live map:', err.message);
  }
}

/** Whether a board (or its copy) has anything planned on it. */
const planned = (board) => Object.keys(board?.changes || {}).length > 0;

/**
 * A copied board's changes, on today's live map: under the alliances' tags as they are now, and
 * without the squares that are on the live map by now (they aren't changes any more).
 */
function carriedOn(copy, season, { live, tagNow = (tag) => tag }) {
  const changes = {};
  for (const [square, c] of Object.entries(copy?.changes || {})) {
    if (!validSquare(season, square) || !c || !validTag(c.to)) continue;
    const to = c.to === 'Unclaimed' ? c.to : tagNow(c.to);
    if (to !== (live[square] || 'Unclaimed')) changes[square] = { ...c, to };
  }
  return changes;
}

/**
 * Saves a board's copy in the Gist (map-boards.json, by board), leaving the others as they are.
 * The last board closed with something on it is kept beside it: the new board's daily copies
 * would replace it, and a board closed empty says nothing.
 */
export async function saveBoardCopy(id, copy) {
  await updateGist((gist) => {
    const file = gistJson(gist, BOARDS_FILE, {});
    const was = file.boards?.[id];
    const last = [copy, file.closed?.[id], was].find((c) => c?.closed && planned(c));
    return {
      files: {
        [BOARDS_FILE]: {
          ...file,
          boards: { ...(file.boards || {}), [id]: copy },
          ...(last ? { closed: { ...(file.closed || {}), [id]: last } } : {}),
        },
      },
      description: `Planning board ${id} copied`,
    };
  });
}

/**
 * The handler. `deps` is for tests: { env, now, readMap, saveCopy, waitUntil, publish }.
 * After a change (any Steward's or officer's action that worked, or turns that ran out), the
 * board is read once and sent to everyone listening (api/_board_push.js, step 6b), after the
 * answer where Vercel allows it.
 * @param {{ uid: string, name: string, alliance?: string, role?: string }} session the login pass
 */
export async function mapSession(req, res, opts) {
  const deps = opts.deps || {};
  const env = deps.env || process.env;
  const cfg = pushConfig(env);
  // changed: turns ran out on a check; turns: { before, after, resumed } when a turn may have
  // started (a ping, step 6c); push/ping: what to do after the answer
  const track = { status: 200, changed: false, push: null, turns: null, ping: null };
  const out = {
    status(code) {
      track.status = code;
      res.status(code);
      return out;
    },
    json(body) {
      res.json(body);
      return out;
    },
  };
  await boardRequest(req, out, { ...opts, deps, track });
  const changed = track.changed || (req.method === 'POST' && track.status === 200);
  const jobs = [];
  if (cfg && changed && track.push) jobs.push(track.push());
  // A turn that has just started: the alliance is pinged in the planning channel (step 6c)
  const turn = track.turns && turnToPing(track.turns.before, track.turns.after, track.turns);
  if (turn && track.ping) jobs.push(track.ping(track.turns.after, turn));
  if (!jobs.length) return;
  const job = Promise.all(
    jobs.map((j) => j.catch((err) => console.error('Planning board:', err.message))),
  );
  const waitUntil = deps.waitUntil !== undefined ? deps.waitUntil : getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job;
}

async function boardRequest(req, res, { session, steward, deps, track }) {
  const env = deps.env || process.env;
  const now = deps.now || Date.now();
  const readMap = deps.readMap || readMapForSession;
  const saveCopy = deps.saveCopy || saveBoardCopy;
  const isGet = req.method === 'GET';
  const input = isGet ? req.query || {} : req.body || {};
  const season = Number(input.season);
  if (season !== 1 && season !== 2) return res.status(400).json({ error: say('map_session.bad') });
  if (!storeConfig(env)) {
    return res.status(503).json({ error: say('map_session.no_store'), code: 'no_store' });
  }
  // R4s, R5s and Stewards only (owner): members see the regular maps
  if (!steward && !isOfficer(session)) {
    return res.status(403).json({ error: say('map_session.board_officers'), code: 'officers' });
  }
  const id = `s${season}`;
  const k = boardKeys(env, id, now);
  const run = (cmds) => store(cmds, { env });
  const cfg = pushConfig(env);
  const channel = boardChannel(env, id);
  // After the answer: the board to everyone listening, and a turn that has just started pinged
  track.push = () => pushBoard(id, { env, now, deps });
  track.ping = (after, turn) => pingBoardTurn(season, after, turn, { env, now, deps });
  // A page's token for the board's channel (step 6b): listen and presence only
  if (isGet && input['map-session'] === 'token') {
    if (!cfg) return res.status(503).json({ code: 'no_push' });
    const clientId = pushClientId(cfg, session.uid);
    return res
      .status(200)
      .json({ ...boardToken(cfg, { channel, clientId, now }), channel, clientId });
  }
  const me = {
    tag: String(session.alliance || '').slice(0, 12),
    officer: isOfficer(session),
  };
  const entry = (kind, extra = {}) => JSON.stringify({ kind, by: session.name, at: now, ...extra });
  // What Undo needs to take a change back (the square's change before it, read below)
  let changesNow = {};
  const undoEntry = (kind, square, tag, extra = {}) =>
    JSON.stringify({ kind, square, tag, prev: changesNow[square] || null, ...extra });
  const evalTurn = (
    expect,
    next,
    { square = '', change = '', log = '', undo = '', was = '*' } = {},
  ) =>
    run([
      [
        'EVAL',
        TURN_SCRIPT,
        5,
        k.turn,
        k.changes,
        k.rev,
        k.log,
        k.undo,
        expect || '',
        JSON.stringify(next),
        square,
        change,
        log,
        KEEP,
        undo,
        was,
      ],
    ]).then((r) => Number(r[0]));

  /** The whole board, as copied to the Gist. */
  const readAll = async () => {
    const [metaRaw, changesRaw, turnRaw, logRaw] = await run([
      ['GET', k.board],
      ['HGETALL', k.changes],
      ['GET', k.turn],
      ['LRANGE', k.log, 0, 49],
    ]);
    const meta = parse(metaRaw);
    if (!meta) return null;
    const { live: _live, ...rest } = meta;
    return {
      ...rest,
      changes: hashOf(changesRaw),
      turn: parse(turnRaw),
      log: (logRaw || []).map(parse).filter(Boolean),
      copied: now,
    };
  };

  /** Today's copy in the Gist (once a day, whoever touches the board first), keys kept on. */
  const dailyCopy = async () => {
    try {
      const copy = await readAll();
      if (!copy) return;
      await saveCopy(id, copy);
      await run(
        [k.board, k.changes, k.turn, k.log, k.undo, k.rev].map((key) => ['EXPIRE', key, KEEP]),
      );
    } catch (err) {
      console.error('Planning board copy:', err.message);
      await run([['SET', k.copied, '1', 'EX', 3600]]).catch(() => {}); // again in an hour
    }
  };

  /**
   * Opens a board on the live map as read, with these changes (none: an empty one); null when one
   * is open already. note: its log line, from how many squares it starts with. paused: opened
   * with picking stopped.
   */
  const openBoard = async (map, { changes, settings, by, note, paused = false }) => {
    const { order, live, pingChannel = '' } = map;
    const meta = { season, by, at: now, order, live };
    let turn = firstTurn(cleanSettings(settings), order, boardFacts(season, live, changes), now);
    if (paused) turn = pauseTurn(turn, now);
    const squares = Object.entries(changes);
    const line = note ? note(squares.length) : '';
    const [r] = await run([
      [
        'EVAL',
        OPEN_SCRIPT,
        9,
        k.rev,
        k.board,
        k.changes,
        k.turn,
        k.log,
        k.undo,
        k.copied,
        k.follow,
        k.ping,
        JSON.stringify(meta),
        JSON.stringify(turn),
        KEEP,
        DAY, // the first copy a day from now
        FOLLOW_EVERY,
        pingChannel,
        line,
        ...squares.flatMap(([square, c]) => [square, JSON.stringify(c)]),
      ],
    ]);
    if (Number(r) < 0) return null;
    track.turns = { before: null, after: turn };
    return {
      rev: Number(r),
      turn,
      board: boardOf(meta, changes, turn, line ? [parse(line)] : []),
    };
  };

  /**
   * Season 2's board is always open (owner, 2026-12-31): the first check that finds none opens
   * one, on Free pick, from the live map; or, when the last one was never closed (the store
   * forgot it), from its copy, with the rules it had. One check at a time; one that fails is
   * tried again a minute later, and never fails the check.
   */
  const openStanding = async () => {
    try {
      const [mark] = await run([['SET', k.opening, '1', 'NX', 'EX', OPENING]]);
      if (mark !== 'OK') return null;
      const [used] = await run([['GET', k.use]]);
      if ((Number(used) || 0) >= (await boardCaps(run, now)).open) return null;
      const map = await readMap(season);
      // (a Gist read that came back without the alliances: not a board to start from)
      if (!map.order.length) throw new Error('no alliances in the NAP order');
      const lost = map.copy && !map.copy.closed ? map.copy : null;
      const opened = await openBoard(map, {
        changes: lost ? carriedOn(lost, season, map) : {},
        settings: lost?.turn || { mode: 'free' },
        by: null,
        note: lost ? (n) => JSON.stringify({ kind: 'restored', by: '', at: now, n }) : null,
        paused: Boolean(lost?.turn?.paused),
      });
      await run([['DEL', k.opening]]);
      return opened;
    } catch (err) {
      console.error('Planning board, opening:', err.message);
      return null;
    }
  };

  try {
    // One command: the revision, whose turn, whether today's copy is made, and whether it was
    // compared with the live map in the last hour. (A change is counted as the month's use here;
    // checks are counted below, with who's here.)
    let [revRaw, turnRaw, copied, compared] = await run([
      ['MGET', k.rev, k.turn, k.copied, k.follow],
      ...(isGet
        ? []
        : [
            ['INCRBY', k.use, CHANGE_USE],
            ['EXPIRE', k.use, 40 * DAY],
          ]),
    ]).then((r) => r[0]);
    let rev = Number(revRaw) || 0;

    if (isGet && season === 2 && !turnRaw) {
      const opened = await openStanding();
      if (opened) {
        rev = opened.rev;
        turnRaw = JSON.stringify(opened.turn);
        copied = '1';
        compared = '1';
        track.changed = true; // everyone listening hears of it
      }
    }

    // Turns whose time ran out since the board was last touched move on now (owner: nobody
    // needs to be watching). Only the first request to see it counts; the rest read its result.
    const t0 = parse(turnRaw);
    if (t0 && !t0.paused && t0.turn?.deadline && now >= t0.turn.deadline) {
      const [metaRaw, changesRaw] = await run([
        ['GET', k.board],
        ['HGETALL', k.changes],
      ]);
      const meta = parse(metaRaw);
      if (meta) {
        const facts = boardFacts(meta.season, meta.live, hashOf(changesRaw));
        const { state: next, ran } = runOut(t0, meta.order || [], facts, now);
        const log = ran
          .slice(-20)
          .map((r) => JSON.stringify({ kind: 'timeout', by: '', at: r.at, tag: r.tag }))
          .join('\n');
        const r = await evalTurn(turnRaw, next, { log });
        if (r >= 0) {
          rev = r;
          turnRaw = JSON.stringify(next);
          track.changed = true; // everyone listening hears of it
          track.turns = { before: t0, after: next };
        } else {
          [revRaw, turnRaw] = await run([['MGET', k.rev, k.turn]]).then((x) => x[0]);
          rev = Number(revRaw) || 0;
        }
      }
    }

    // Once a day while the board is open: a copy in the Gist (after the answer, where Vercel
    // allows it)
    if (turnRaw && !copied) {
      const [claimed] = await run([['SET', k.copied, '1', 'NX', 'EX', DAY]]);
      if (claimed === 'OK') {
        const waitUntil = deps.waitUntil !== undefined ? deps.waitUntil : getWaitUntil();
        if (waitUntil) waitUntil(dailyCopy());
        else await dailyCopy();
      }
    }

    // Once an hour while someone uses it: brought up to date with the live map (changes made
    // outside the site, or read back too early)
    if (turnRaw && !compared) {
      const [claimed] = await run([['SET', k.follow, '1', 'NX', 'EX', FOLLOW_AGAIN]]);
      if (claimed === 'OK') {
        const job = followBoard(season, { env, now, deps }).catch((err) =>
          console.error('Planning board, live map:', err.message),
        );
        const waitUntil = deps.waitUntil !== undefined ? deps.waitUntil : getWaitUntil();
        if (waitUntil) waitUntil(job);
        else await job;
      }
    }

    if (isGet) {
      const out = { rev, steward, me, now }; // now: the page's countdown follows the server's clock
      const cmds = [];
      // A page that hasn't joined the board only asks who's on it (its strip's count)
      const look = input.here === 'look';
      // This check and those since the last (the page says how many, at most 60), counted
      // as the month's use
      const polls = Math.min(60, Math.max(1, Number(input.polls) || 1));
      if (look) {
        cmds.push(['INCRBY', k.use, polls + 3], ['EXPIRE', k.use, 40 * DAY], ['HGETALL', k.here]);
      }
      if (input.here === '1') {
        const person = {
          name: String(session.name || '').slice(0, 64) || 'Someone',
          avatar: cleanAvatar(input.avatar),
          tag: me.tag,
          steward,
          seen: now,
        };
        // …with who's here
        cmds.push(
          ['HSET', k.here, session.uid, JSON.stringify(person)],
          ['EXPIRE', k.here, DAY],
          ['INCRBY', k.use, polls + 4],
          ['EXPIRE', k.use, 40 * DAY],
          ['HGETALL', k.here],
        );
      }
      const changed = Number(input.rev) !== rev;
      if (changed) {
        cmds.push(
          ['GET', k.board],
          ['HGETALL', k.changes],
          ['GET', k.turn],
          ['LRANGE', k.log, 0, 19],
          ['LLEN', k.undo],
        );
      }
      // A Steward about to open one: how much of the month is used (shown in the form)
      const usage = input.usage === '1' && steward;
      if (usage) cmds.push(['GET', k.use]);
      if (cmds.length) {
        const r = await run(cmds);
        let at = 0;
        if (look) {
          out.used = Number(r[0]) || 0;
          out.here = hereList(hashOf(r[2]), now);
          at = 3;
        }
        if (input.here === '1') {
          out.used = Number(r[2]) || 0;
          out.here = hereList(hashOf(r[4]), now);
          at = 5;
        }
        if (changed) {
          out.board = boardOf(
            parse(r[at]),
            hashOf(r[at + 1]),
            parse(r[at + 2]),
            (r[at + 3] || []).map(parse).filter(Boolean),
            Number(r[at + 4]) || 0,
          );
          at += 5;
        }
        if (usage) out.used = Number(r[at]) || 0;
        if (out.used !== undefined) {
          const caps = await boardCaps(run, now);
          out.cap = caps.stop;
          out.full = out.used >= caps.stop; // the pages stop asking until next month
        }
      }
      return res.status(200).json(out);
    }

    const action = String(input.action);
    const touch = [
      ['INCR', k.rev],
      ['EXPIRE', k.rev, KEEP],
      ['EXPIRE', k.board, KEEP],
      ['EXPIRE', k.changes, KEEP],
      ['EXPIRE', k.turn, KEEP],
    ];
    const stewardOnly = () => res.status(403).json({ error: say('map_session.stewards_only') });

    if (action === 'map-session-start') {
      if (!steward) return stewardOnly();
      const [existing, used] = await run([
        ['GET', k.board],
        ['GET', k.use],
      ]);
      if (parse(existing)) {
        return res.status(409).json({ error: say('map_session.board_already'), code: 'already' });
      }
      if ((Number(used) || 0) >= (await boardCaps(run, now)).open) {
        return res
          .status(429)
          .json({ error: say('map_session.board_month_reached'), code: 'month_full' });
      }
      // The alliances' order and the live owners, read once (the checks never read the Gist)
      const map = await readMap(season);
      // Carrying on from the last closed board: its squares, on today's order and live map
      const fromCopy = input.from === 'copy';
      const source = planned(map.copy) ? map.copy : map.closed || map.copy;
      if (fromCopy && !source?.changes) {
        return res.status(404).json({ error: say('map_session.board_no_copy'), code: 'no_copy' });
      }
      const opened = await openBoard(map, {
        changes: fromCopy ? carriedOn(source, season, map) : {},
        settings: input.settings,
        by: { uid: session.uid, name: session.name },
        note: fromCopy ? (n) => entry('copy', { n }) : null,
      });
      // Two Stewards opening at once: one board
      if (!opened) {
        return res.status(409).json({ error: say('map_session.board_already'), code: 'already' });
      }
      return res.status(200).json({ rev: opened.rev, board: opened.board });
    }

    // Everything else works on the open board: its opening, changes and turn, read together
    // A pick first takes its alliance's mark, in the same command as the read: with a cap in
    // Free pick, one pick at a time for an alliance (2026-12-24: two of its officers picking
    // different squares at the same moment were each within the cap as read, and both
    // landed, one over it). Taken before the read and let go once the pick is saved, so the
    // next pick reads this one (2026-12-25: it was taken after the read and kept 1.5 s, which
    // refused the same officer's next pick).
    const picking = action === 'map-session-pick' ? `${k.turn}:picking:${me.tag}` : '';
    const read = await run([
      ...(picking ? [['SET', picking, '1', 'NX', 'PX', '5000']] : []),
      ['GET', k.board],
      ['HGETALL', k.changes],
      ['GET', k.turn],
    ]);
    const gotPick = picking ? read.shift() : null;
    const [metaRaw, changesRaw, turnNow] = read;
    const letGo = () => (gotPick === 'OK' ? run([['DEL', picking]]).catch(() => {}) : null);
    turnRaw = turnNow;
    const meta = parse(metaRaw);
    if (!meta) return res.status(404).json({ error: say('map_session.board_none'), code: 'none' });
    const changes = hashOf(changesRaw);
    changesNow = changes;
    /** A square's change exactly as stored ('' none): what a pick must still find there. */
    const rawChange = (square) => {
      const at = Array.isArray(changesRaw) ? changesRaw.indexOf(square) : -1;
      return at >= 0 && at % 2 === 0 ? String(changesRaw[at + 1] ?? '') : '';
    };
    const state =
      parse(turnRaw) || firstTurn({}, meta.order, boardFacts(meta.season, meta.live, changes), now);
    const order = meta.order || [];
    const facts = boardFacts(meta.season, meta.live, changes);
    /** Saves a new turn (and a change and a log line) if nobody got there first. */
    const saveTurn = async (next, extra = {}) => {
      const r = await evalTurn(turnRaw, next, extra);
      if (r < 0) {
        return res.status(409).json({ error: say('map_session.changed'), code: 'changed' });
      }
      track.turns = { before: state, after: next, resumed: action === 'map-session-resume' };
      return res.status(200).json({ rev: r, turn: next });
    };

    /** Takes back the newest entry of the undo list (`top` as read), in one step. */
    async function takeBack(top, undo, log) {
      // After a pick: the turn comes back too, if it's still where that pick left it
      const back =
        undo.kind === 'pick' && undo.before && turnKey(state) === undo.after
          ? JSON.stringify(turnBack(undo.before, state, now))
          : '';
      const [r] = await run([
        [
          'EVAL',
          UNDO_SCRIPT,
          5,
          k.turn,
          k.changes,
          k.rev,
          k.log,
          k.undo,
          turnRaw || '',
          back,
          top,
          undo.square,
          undo.prev ? JSON.stringify(undo.prev) : '',
          log,
          KEEP,
        ],
      ]);
      if (Number(r) < 0) {
        return res.status(409).json({ error: say('map_session.changed'), code: 'changed' });
      }
      return res.status(200).json({ rev: Number(r) });
    }

    if (action === 'map-session-pick') {
      try {
        return await pickNow();
      } finally {
        await letGo(); // (a pick that failed lets go too)
      }
    }
    async function pickNow() {
      const square = String(input.square || '');
      if (!validSquare(meta.season, square)) {
        return res.status(400).json({ error: say('map_session.bad') });
      }
      if (!me.officer) {
        return res.status(403).json({ error: say('map_session.officers_only'), code: 'officers' });
      }
      const problem = pickProblem(state, me.tag, square, {
        order,
        live: meta.live,
        changes,
        facts,
      });
      if (problem) {
        return res.status(409).json({
          error: say(`map_session.${PROBLEM_KEYS[problem] || problem}`, {
            tag: state.turn?.tag || '',
          }),
          code: problem,
        });
      }
      // Free pick with a cap: another pick of this alliance is under way (see `picking`).
      // It is told the board changed, and reads it again.
      if (state.mode === 'free' && state.max && gotPick !== 'OK') {
        return res.status(409).json({ error: say('map_session.changed'), code: 'changed' });
      }
      const change = { to: me.tag, by: session.name, at: now, pick: 1 };
      const after = boardFacts(meta.season, meta.live, { ...changes, [square]: change });
      const next = afterPick(state, me.tag, order, after, now);
      return saveTurn(next, {
        square,
        change: JSON.stringify(change),
        log: entry('pick', { tag: me.tag, square }),
        undo: undoEntry('pick', square, me.tag, { before: state, after: turnKey(next) }),
        was: rawChange(square),
      });
    }

    // An officer takes back their own alliance's pick (owner, 2026-12-30: only a Steward could).
    // In Free pick, any of them, at any time. When alliances take turns, only the latest
    // change, while nobody has gone on since: the pick comes back too, as with Undo.
    if (action === 'map-session-unpick') {
      const square = String(input.square || '');
      if (!validSquare(meta.season, square)) {
        return res.status(400).json({ error: say('map_session.bad') });
      }
      if (!me.officer) {
        return res.status(403).json({ error: say('map_session.officers_only'), code: 'officers' });
      }
      const was = changes[square];
      if (!me.tag || !was?.pick || was.to !== me.tag) {
        return res
          .status(409)
          .json({ error: say('map_session.board_not_your_pick'), code: 'not_your_pick' });
      }
      if (state.paused) {
        return res.status(409).json({ error: say('map_session.paused'), code: 'paused' });
      }
      const log = entry('unpick', { tag: me.tag, square });
      if (state.mode === 'free') {
        // Back to the live map's owner; a square a Steward had freed first stays free
        const change = meta.live?.[square]
          ? JSON.stringify({ to: 'Unclaimed', by: session.name, at: now })
          : '';
        const left = { ...changes };
        if (change) left[square] = JSON.parse(change);
        else delete left[square];
        const next = reopen(state, order, boardFacts(meta.season, meta.live, left), now);
        return saveTurn(next, {
          square,
          change,
          log,
          undo: undoEntry('unpick', square, me.tag),
          was: rawChange(square),
        });
      }
      const [top] = await run([['LINDEX', k.undo, 0]]);
      const last = parse(top);
      if (last?.kind !== 'pick' || last.square !== square || turnKey(state) !== last.after) {
        return res.status(409).json({ error: say('map_session.board_moved_on'), code: 'moved_on' });
      }
      return takeBack(top, last, log);
    }

    if (!steward) return stewardOnly();

    if (action === 'map-session-set') {
      const square = String(input.square || '');
      const to = input.to;
      if (!validSquare(meta.season, square) || !validTag(to)) {
        return res.status(400).json({ error: say('map_session.bad') });
      }
      const change = { to, by: session.name, at: now };
      // A finished board with room again: picking goes on (the turn changes with the square)
      if (state.done) {
        const after = boardFacts(meta.season, meta.live, { ...changes, [square]: change });
        const next = reopen(state, order, after, now);
        if (next !== state && !next.done) {
          return saveTurn(next, {
            square,
            change: JSON.stringify(change),
            log: entry('set', { tag: to, square }),
            undo: undoEntry('set', square, to),
          });
        }
      }
      const r = await run([
        ['HSET', k.changes, square, JSON.stringify(change)],
        ['LPUSH', k.log, entry('set', { tag: to, square })],
        ['LTRIM', k.log, 0, 49],
        ['EXPIRE', k.log, KEEP],
        ['LPUSH', k.undo, undoEntry('set', square, to)],
        ['LTRIM', k.undo, 0, 19],
        ['EXPIRE', k.undo, KEEP],
        ...touch,
      ]);
      return res.status(200).json({ rev: Number(r[7]) });
    }

    if (action === 'map-session-settings') {
      const next = keepPause(
        state,
        reopen(changeSettings(state, input.settings, order, facts, now), order, facts, now),
        now,
      );
      return saveTurn(next, { log: entry('settings', { mode: next.mode }) });
    }

    if (action === 'map-session-give') {
      const given = giveTurn(state, String(input.tag || ''), order, now);
      if (!given) return res.status(400).json({ error: say('map_session.bad') });
      const next = keepPause(state, given, now);
      return saveTurn(next, { log: entry('give', { tag: next.turn.tag }) });
    }

    if (action === 'map-session-skip') {
      if (!state.turn) return res.status(200).json({ rev, turn: state });
      return saveTurn(keepPause(state, advance(state, order, facts, now), now), {
        log: entry('skip', { tag: state.turn.tag }),
      });
    }

    if (action === 'map-session-sent') {
      // The Steward sent the board as a proposal (through /api/proposal, as any plan): noted
      // in the log for everyone; the board stays open (owner: a rejected proposal mustn't
      // wipe the work)
      const n = Math.max(0, Math.min(1000, Math.round(Number(input.n) || 0)));
      const r = await run([
        ['LPUSH', k.log, entry('sent', { n })],
        ['LTRIM', k.log, 0, 49],
        ['EXPIRE', k.log, KEEP],
        ...touch,
      ]);
      return res.status(200).json({ rev: Number(r[3]) });
    }

    if (action === 'map-session-pause' || action === 'map-session-resume') {
      const pause = action === 'map-session-pause';
      if (Boolean(state.paused) === pause) return res.status(200).json({ rev, turn: state });
      const next = pause ? pauseTurn(state, now) : resumeTurn(state, now);
      return saveTurn(next, { log: entry(pause ? 'pause' : 'resume') });
    }

    if (action === 'map-session-undo') {
      const [top] = await run([['LINDEX', k.undo, 0]]);
      const undo = parse(top);
      if (!undo) {
        return res.status(409).json({ error: say('map_session.nothing_to_undo'), code: 'nothing' });
      }
      return takeBack(
        top,
        undo,
        entry('undo', { tag: undo.tag, square: undo.square, was: undo.kind }),
      );
    }

    /**
     * Closes the board; its last copy goes to the Gist first (a Steward can open a new board
     * from it), and if that fails the board stays open, so nothing is lost. Closed only if
     * nothing changed while the copy was being saved (2026-12-23: a pick made in those seconds
     * was answered "done" and was in neither the copy nor the store); otherwise the copy is made
     * again, three times at most. Returns the revision, or null once it has answered why not.
     */
    const closeBoard = async () => {
      for (let round = 0; round < 3; round++) {
        const [revNow] = await run([['GET', k.rev]]);
        const copy = await readAll();
        if (copy) {
          copy.closed = { by: session.name, at: now };
          try {
            await saveCopy(id, copy);
          } catch (err) {
            console.error('Planning board copy:', err.message);
            res
              .status(503)
              .json({ error: say('map_session.board_copy_failed'), code: 'copy_failed' });
            return null;
          }
        }
        const [done] = await run([
          [
            'EVAL',
            END_SCRIPT,
            7,
            k.rev,
            k.board,
            k.changes,
            k.turn,
            k.log,
            k.undo,
            k.copied,
            String(revNow ?? ''),
            KEEP,
          ],
        ]);
        if (Number(done) >= 0) return Number(done);
      }
      res.status(409).json({ error: say('map_session.changed'), code: 'changed' });
      return null;
    };

    if (action === 'map-session-end') {
      const closedRev = await closeBoard();
      if (closedRev === null) return res;
      return res.status(200).json({ rev: closedRev, board: null });
    }

    // Season 2's board is always open, so instead of closing it a Steward starts it again: the
    // board is copied and closed, and a new one opens at once (the mark keeps a check from
    // opening its own in between)
    if (action === 'map-session-restart') {
      const [mark] = await run([['SET', k.opening, '1', 'NX', 'EX', OPENING]]);
      if (mark !== 'OK') {
        return res.status(409).json({ error: say('map_session.changed'), code: 'changed' });
      }
      try {
        // Read before the board is closed: "the last closed board" is the one before this
        const map = await readMap(season);
        if (!map.order.length) throw new Error('no alliances in the NAP order');
        const fromCopy = input.from === 'copy';
        if (fromCopy && !map.closed?.changes) {
          return res.status(404).json({ error: say('map_session.board_no_copy'), code: 'no_copy' });
        }
        if ((await closeBoard()) === null) return res;
        const opened = await openBoard(map, {
          changes: fromCopy ? carriedOn(map.closed, season, map) : {},
          settings: input.settings,
          by: { uid: session.uid, name: session.name },
          note: (n) => (fromCopy ? entry('copy', { n }) : entry('restart')),
        });
        if (!opened) {
          return res.status(409).json({ error: say('map_session.changed'), code: 'changed' });
        }
        return res.status(200).json({ rev: opened.rev, board: opened.board });
      } finally {
        await run([['DEL', k.opening]]).catch(() => {}); // (it runs out by itself anyway)
      }
    }

    return res.status(400).json({ error: say('map_session.bad') });
  } catch (err) {
    if (err.code === 'no_store') {
      return res.status(503).json({ error: say('map_session.no_store'), code: 'no_store' });
    }
    console.error('Planning board:', err.message);
    return res.status(503).json({ error: say('map_session.board_failed') });
  }
}
