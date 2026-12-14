// api/_map_session.js
// Planning the map together in the Discord Activity (owner, 2026-12-14; step 5 of Season 2's
// map). A Steward starts a session in an Activity; everyone in that Activity sees the same
// board, which the map page checks every few seconds (no live connection: Vercel can't hold one).
//
// Reached through /api/dashboard (no function of its own: 12-function limit), before it reads the
// Gist, so a check costs one store command and no Gist read:
//   GET  ?map-session=poll&instance=…&rev=…[&here=1&polls=n&avatar=…][&usage=1 (Stewards)]
//   POST { action: 'map-session-start', instance, season, settings }  Stewards
//   POST { action: 'map-session-pick', instance, square }   the R4/R5 of the alliance whose turn
//   POST { action: 'map-session-set', instance, square, to }  Stewards: any square, any time
//   POST { action: 'map-session-settings' | 'map-session-give' | 'map-session-skip', … } Stewards
//   POST { action: 'map-session-sent', instance, n }  Stewards: the board was sent as a proposal
//   POST { action: 'map-session-undo' | 'map-session-pause' | 'map-session-resume', instance }
//        Stewards: take back the latest change (again for the one before); stop and restart
//        picks and the turn timer
//   POST { action: 'map-session-tick', instance }   anyone: a turn whose time is up passes on
//   POST { action: 'map-session-end', instance }    Stewards
// Whose turn it is: api/_map_session_turns.js.
//
// The store is Upstash Redis (Vercel's Marketplace; KV_REST_API_URL and KV_REST_API_TOKEN),
// spoken to over its REST API with fetch (no package). Its free plan has 500,000 commands a
// month, so a check is one command (MGET of the board's revision and this person's "in the
// Activity" mark); who's here is sent every 20 seconds (`here=1`), and the board only when its
// revision has changed. Live and the test site share the store: every key starts with the
// deployment (`ms:live:`, `ms:dev:`), set here, never by the page.
//
// Keys, per Activity instance (all expire a day after the last change):
//   b:<instance>   the session: { season, by, at, order, live } (JSON): the alliances in NAP
//                  rank order and the live map's owners, as they were when it started
//   t:<instance>   whose turn it is (JSON, api/_map_session_turns.js); a pick or a turn change
//                  saves it only if nobody changed it meanwhile (TURN_SCRIPT), so two picks at
//                  once can't both win
//   l:<instance>   what happened, newest first (the last 50)
//   c:<instance>   its changes, one field per square: { to, by, at } (JSON), so two people
//                  changing different squares at once can't overwrite each other
//   x:<instance>   what Undo can take back, newest first (the last 20 picks and changes):
//                  { kind, square, tag, prev (the square's change before, or null), before
//                  (the turn before a pick), after (turnKey after it) } (JSON)
//   r:<instance>   the revision, raised by every change
//   h:<instance>   who's here, one field per person: { name, avatar, tag, steward, seen }
//   m:<instance>:<uid>  Discord said this person is in the Activity (30 minutes)
//   u:<YYYY-MM>    this month's use, so sessions stop before the free plan's limit

import { SEASON2_SQUARE } from './_map_seasons.js';
import s1Cities from './_cities_data.js';
import { say } from './_messages.js';
import { gistJson, readGist } from './_gist.js';
import {
  advance,
  afterPick,
  boardFacts,
  changeSettings,
  cleanSettings,
  firstTurn,
  giveTurn,
  keepPause,
  pauseTurn,
  pickProblem,
  resumeTurn,
  turnBack,
  turnKey,
} from './_map_session_turns.js';

const DAY = 24 * 3600;
const MEMBER_SECONDS = 30 * 60;
const HERE_FRESH_MS = 45 * 1000; // not heard from for longer: gone
/** The month's use (store commands, roughly) past which no session starts. */
export const MONTHLY_CAP = 420000;
// …and running sessions stop at this, before the free plan's 500,000 (the pages stop asking;
// a check is about one command, so this also keeps sessions well inside Vercel's monthly calls)
export const HARD_CAP = 470000;
const INSTANCE = /^[\w.:-]{1,100}$/;

/** The store's address and key (Vercel's Upstash integration), or null when not set up. */
export function storeConfig(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

/** The start of every key: the deployment, so the test site never touches live's sessions. */
export function keyPrefix(env = process.env) {
  if (env.VERCEL_ENV === 'production') return 'ms:live:';
  if (env.VERCEL_ENV === 'preview') return 'ms:dev:';
  return 'ms:local:';
}

/** Runs store commands in one request; returns their results in order (throws on any error). */
export async function store(commands, { env = process.env } = {}) {
  const cfg = storeConfig(env);
  if (!cfg) throw Object.assign(new Error('no store'), { code: 'no_store' });
  const res = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`store ${res.status}`);
  const out = await res.json();
  return out.map((r) => {
    if (r && r.error) throw new Error(`store: ${r.error}`);
    return r ? r.result : null;
  });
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

/**
 * Whether Discord says this person is in this Activity instance (Discord's "Get Activity
 * Instance", with the bot's token: the bot is the Activity's own app).
 */
export async function inInstance(instance, uid, { env = process.env } = {}) {
  const app = env.DISCORD_CLIENT_ID;
  const bot = env.DISCORD_BOT_TOKEN;
  if (!app || !bot) return false;
  const res = await fetch(
    `https://discord.com/api/v10/applications/${app}/activity-instances/${encodeURIComponent(instance)}`,
    { headers: { Authorization: `Bot ${bot}` }, signal: AbortSignal.timeout(4000) },
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`discord ${res.status}`);
  const data = await res.json();
  return Array.isArray(data.users) && data.users.map(String).includes(String(uid));
}

/** True when the request is for a planning session (the dashboard hands it here first). */
export function isMapSessionRequest(req) {
  return (
    (req.method === 'GET' && Boolean(req.query?.['map-session'])) ||
    (req.method === 'POST' && String(req.body?.action || '').startsWith('map-session-'))
  );
}

/** The session as the page gets it: its start, changes, whose turn and what happened. */
function boardOf(meta, changes, turn, log, undo = 0) {
  if (!meta) return null;
  const { live: _live, ...rest } = meta; // the page has the live map itself
  // undo: how many changes Undo can take back (a Steward's button)
  return { ...rest, changes, turn: turn || null, log: log || [], undo };
}

/** Who's here now (heard from in the last 45 seconds), Stewards first, then by name. */
function hereList(here, now = Date.now()) {
  return Object.entries(here)
    .filter(([, p]) => now - (p.seen || 0) < HERE_FRESH_MS)
    .map(([uid, p]) => ({
      uid,
      name: p.name,
      avatar: p.avatar || '',
      tag: p.tag || '',
      steward: Boolean(p.steward),
    }))
    .sort((a, b) => Number(b.steward) - Number(a.steward) || a.name.localeCompare(b.name));
}

/**
 * Saves the turn only if it is still as read (`expect`), with the change and the log entry, in
 * one step: returns the new revision, or -1 when someone else changed the turn meanwhile.
 * KEYS: turn, changes, rev, log. ARGV: expect, turn, square ('' none), change, log entry, ttl.
 */
const TURN_SCRIPT = `
if (redis.call('GET', KEYS[1]) or '') ~= ARGV[1] then return -1 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[6])
if ARGV[3] ~= '' then
  redis.call('HSET', KEYS[2], ARGV[3], ARGV[4])
  redis.call('EXPIRE', KEYS[2], ARGV[6])
end
if ARGV[7] ~= '' then
  redis.call('LPUSH', KEYS[5], ARGV[7])
  redis.call('LTRIM', KEYS[5], 0, 19)
  redis.call('EXPIRE', KEYS[5], ARGV[6])
end
if ARGV[5] ~= '' then
  redis.call('LPUSH', KEYS[4], ARGV[5])
  redis.call('LTRIM', KEYS[4], 0, 49)
  redis.call('EXPIRE', KEYS[4], ARGV[6])
end
local rev = redis.call('INCR', KEYS[3])
redis.call('EXPIRE', KEYS[3], ARGV[6])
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

/** The alliances in NAP rank order, and the live map's owners (by tag) for that season. */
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
  return { order, live };
}

/**
 * The handler. `deps` is for tests: { env, now, inInstance, readMap }.
 * @param {{ uid: string, name: string, alliance?: string, role?: string }} session the login pass
 */
export async function mapSession(req, res, { session, steward, deps = {} }) {
  const env = deps.env || process.env;
  const now = deps.now || Date.now();
  const checkMember = deps.inInstance || ((i, u) => inInstance(i, u, { env }));
  const readMap = deps.readMap || readMapForSession;
  const isGet = req.method === 'GET';
  const input = isGet ? req.query || {} : req.body || {};
  const instance = String(input.instance || '');
  if (!INSTANCE.test(instance)) return res.status(400).json({ error: say('map_session.bad') });
  if (!storeConfig(env)) {
    return res.status(503).json({ error: say('map_session.no_store'), code: 'no_store' });
  }
  const p = keyPrefix(env);
  const k = {
    board: `${p}b:${instance}`,
    changes: `${p}c:${instance}`,
    rev: `${p}r:${instance}`,
    turn: `${p}t:${instance}`,
    log: `${p}l:${instance}`,
    undo: `${p}x:${instance}`,
    here: `${p}h:${instance}`,
    member: `${p}m:${instance}:${session.uid}`,
    use: `${p}u:${month(new Date(now))}`,
  };
  const run = (cmds) => store(cmds, { env });
  const me = {
    tag: String(session.alliance || '').slice(0, 12),
    officer: isOfficer(session),
  };
  const entry = (kind, extra = {}) => JSON.stringify({ kind, by: session.name, at: now, ...extra });
  // What Undo needs to take a change back (the square's change before it, read below)
  let changesNow = {};
  const undoEntry = (kind, square, tag, extra = {}) =>
    JSON.stringify({ kind, square, tag, prev: changesNow[square] || null, ...extra });

  try {
    // One command: the revision, and whether Discord already said this person is here
    const [revRaw, member] = await run([['MGET', k.rev, k.member]]).then((r) => r[0]);
    if (!member) {
      if (!(await checkMember(instance, session.uid))) {
        return res
          .status(403)
          .json({ error: say('map_session.not_in_activity'), code: 'not_here' });
      }
      await run([['SET', k.member, '1', 'EX', MEMBER_SECONDS]]);
    }
    const rev = Number(revRaw) || 0;

    if (isGet) {
      const out = { rev, steward, me, now }; // now: the page's countdown follows the server's clock
      const cmds = [];
      if (input.here === '1') {
        const person = {
          name: String(session.name || '').slice(0, 64) || 'Someone',
          avatar: cleanAvatar(input.avatar),
          tag: me.tag,
          steward,
          seen: now,
        };
        // This check and those since the last (the page says how many, at most 30), counted
        // as the month's use; then who's here
        const polls = Math.min(30, Math.max(1, Number(input.polls) || 1));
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
      // A Steward about to start: how much of the month is used (shown in the start form)
      const usage = input.usage === '1' && steward;
      if (usage) cmds.push(['GET', k.use]);
      if (cmds.length) {
        const r = await run(cmds);
        let at = 0;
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
          out.cap = MONTHLY_CAP;
          out.full = out.used >= HARD_CAP; // the pages stop asking until next month
        }
      }
      return res.status(200).json(out);
    }

    const action = String(input.action);
    const touch = [
      ['INCR', k.rev],
      ['EXPIRE', k.rev, DAY],
      ['EXPIRE', k.board, DAY],
      ['EXPIRE', k.changes, DAY],
      ['EXPIRE', k.turn, DAY],
    ];
    const stewardOnly = () => res.status(403).json({ error: say('map_session.stewards_only') });

    if (action === 'map-session-start') {
      if (!steward) return stewardOnly();
      const season = Number(input.season) === 2 ? 2 : 1;
      const [existing, used] = await run([
        ['GET', k.board],
        ['GET', k.use],
      ]);
      if (parse(existing)) {
        return res.status(409).json({ error: say('map_session.already'), code: 'already' });
      }
      if ((Number(used) || 0) >= MONTHLY_CAP) {
        return res.status(429).json({ error: say('map_session.month_full'), code: 'month_full' });
      }
      // The alliances' order and the live owners, read once (the checks never read the Gist)
      const { order, live } = await readMap(season);
      const meta = { season, by: { uid: session.uid, name: session.name }, at: now, order, live };
      const turn = firstTurn(cleanSettings(input.settings), order, boardFacts(season, live), now);
      const r = await run([
        ['DEL', k.changes, k.log, k.undo],
        ['SET', k.board, JSON.stringify(meta)],
        ['SET', k.turn, JSON.stringify(turn)],
        ...touch,
      ]);
      return res.status(200).json({ rev: Number(r[3]), board: boardOf(meta, {}, turn, []) });
    }

    // Everything else works on the running session: its start, changes and turn, read together
    const [metaRaw, changesRaw, turnRaw] = await run([
      ['GET', k.board],
      ['HGETALL', k.changes],
      ['GET', k.turn],
    ]);
    const meta = parse(metaRaw);
    if (!meta) return res.status(404).json({ error: say('map_session.none'), code: 'none' });
    const changes = hashOf(changesRaw);
    changesNow = changes;
    const state =
      parse(turnRaw) || firstTurn({}, meta.order, boardFacts(meta.season, meta.live, changes), now);
    const order = meta.order || [];
    const facts = boardFacts(meta.season, meta.live, changes);
    /** Saves a new turn (and a change and a log line) if nobody got there first. */
    const saveTurn = async (next, { square = '', change = '', log = '', undo = '' } = {}) => {
      const [r] = await run([
        [
          'EVAL',
          TURN_SCRIPT,
          5,
          k.turn,
          k.changes,
          k.rev,
          k.log,
          k.undo,
          turnRaw || '',
          JSON.stringify(next),
          square,
          change,
          log,
          DAY,
          undo,
        ],
      ]);
      if (Number(r) < 0) {
        return res.status(409).json({ error: say('map_session.changed'), code: 'changed' });
      }
      return res.status(200).json({ rev: Number(r), turn: next });
    };

    if (action === 'map-session-pick') {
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
          error: say(`map_session.${problem}`, { tag: state.turn?.tag || '' }),
          code: problem,
        });
      }
      const change = { to: me.tag, by: session.name, at: now };
      const after = boardFacts(meta.season, meta.live, { ...changes, [square]: change });
      const next = afterPick(state, me.tag, order, after, now);
      return saveTurn(next, {
        square,
        change: JSON.stringify(change),
        log: entry('pick', { tag: me.tag, square }),
        undo: undoEntry('pick', square, me.tag, { before: state, after: turnKey(next) }),
      });
    }

    if (action === 'map-session-tick') {
      // A turn whose time is up passes on (any page may say so; only the first counts)
      if (!state.turn?.deadline || now < state.turn.deadline) {
        return res.status(200).json({ rev, turn: state });
      }
      return saveTurn(advance(state, order, facts, now), {
        log: entry('timeout', { tag: state.turn.tag }),
      });
    }

    if (!steward) return stewardOnly();

    if (action === 'map-session-set') {
      const square = String(input.square || '');
      const to = input.to;
      if (!validSquare(meta.season, square) || !validTag(to)) {
        return res.status(400).json({ error: say('map_session.bad') });
      }
      const change = { to, by: session.name, at: now };
      const r = await run([
        ['HSET', k.changes, square, JSON.stringify(change)],
        ['LPUSH', k.log, entry('set', { tag: to, square })],
        ['LTRIM', k.log, 0, 49],
        ['EXPIRE', k.log, DAY],
        ['LPUSH', k.undo, undoEntry('set', square, to)],
        ['LTRIM', k.undo, 0, 19],
        ['EXPIRE', k.undo, DAY],
        ...touch,
      ]);
      return res.status(200).json({ rev: Number(r[7]) });
    }

    if (action === 'map-session-settings') {
      const next = keepPause(state, changeSettings(state, input.settings, order, facts, now), now);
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
      // in the log for everyone in the session
      const n = Math.max(0, Math.min(1000, Math.round(Number(input.n) || 0)));
      const r = await run([
        ['LPUSH', k.log, entry('sent', { n })],
        ['LTRIM', k.log, 0, 49],
        ['EXPIRE', k.log, DAY],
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
          entry('undo', { tag: undo.tag, square: undo.square, was: undo.kind }),
          DAY,
        ],
      ]);
      if (Number(r) < 0) {
        return res.status(409).json({ error: say('map_session.changed'), code: 'changed' });
      }
      return res.status(200).json({ rev: Number(r) });
    }

    if (action === 'map-session-end') {
      const r = await run([
        ['DEL', k.board, k.changes, k.turn, k.log, k.undo],
        ['INCR', k.rev],
        ['EXPIRE', k.rev, DAY],
      ]);
      return res.status(200).json({ rev: Number(r[1]), board: null });
    }

    return res.status(400).json({ error: say('map_session.bad') });
  } catch (err) {
    if (err.code === 'no_store') {
      return res.status(503).json({ error: say('map_session.no_store'), code: 'no_store' });
    }
    console.error('Map session:', err.message);
    return res.status(503).json({ error: say('map_session.failed') });
  }
}
