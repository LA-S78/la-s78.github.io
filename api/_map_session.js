// api/_map_session.js
// Planning the map together in the Discord Activity (owner, 2026-12-14; step 5 of Season 2's
// map). A Steward starts a session in an Activity; everyone in that Activity sees the same
// board, which the map page checks every few seconds (no live connection: Vercel can't hold one).
//
// Reached through /api/dashboard (no function of its own: 12-function limit), before it reads the
// Gist, so a check costs one store command and no Gist read:
//   GET  ?map-session=poll&instance=…&rev=…[&here=1&polls=n&avatar=…]
//   POST { action: 'map-session-start', instance, season }   Stewards
//   POST { action: 'map-session-set', instance, square, to }  Stewards (5a; alliances in 5b)
//   POST { action: 'map-session-end', instance }              Stewards
//
// The store is Upstash Redis (Vercel's Marketplace; KV_REST_API_URL and KV_REST_API_TOKEN),
// spoken to over its REST API with fetch (no package). Its free plan has 500,000 commands a
// month, so a check is one command (MGET of the board's revision and this person's "in the
// Activity" mark); who's here is sent every 20 seconds (`here=1`), and the board only when its
// revision has changed. Live and the test site share the store: every key starts with the
// deployment (`ms:live:`, `ms:dev:`), set here, never by the page.
//
// Keys, per Activity instance (all expire a day after the last change):
//   b:<instance>   the session: { season, by, at } (JSON)
//   c:<instance>   its changes, one field per square: { to, by, at } (JSON), so two people
//                  changing different squares at once can't overwrite each other
//   r:<instance>   the revision, raised by every change
//   h:<instance>   who's here, one field per person: { name, avatar, tag, steward, seen }
//   m:<instance>:<uid>  Discord said this person is in the Activity (30 minutes)
//   u:<YYYY-MM>    this month's use, so sessions stop before the free plan's limit

import { SEASON2_SQUARE } from './_map_seasons.js';
import s1Cities from './_cities_data.js';
import { say } from './_messages.js';

const DAY = 24 * 3600;
const MEMBER_SECONDS = 30 * 60;
const HERE_FRESH_MS = 45 * 1000; // not heard from for longer: gone
/** The month's use (store commands, roughly) past which no session starts. */
export const MONTHLY_CAP = 420000;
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

/** The session as the page gets it: { season, by, at, changes: { square: { to, by, at } } }. */
function boardOf(meta, changes) {
  return meta ? { ...meta, changes } : null;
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
 * The handler. `deps` is for tests: { env, now, inInstance }.
 * @param {{ uid: string, name: string, alliance?: string, role?: string }} session the login pass
 */
export async function mapSession(req, res, { session, steward, deps = {} }) {
  const env = deps.env || process.env;
  const now = deps.now || Date.now();
  const checkMember = deps.inInstance || ((i, u) => inInstance(i, u, { env }));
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
    here: `${p}h:${instance}`,
    member: `${p}m:${instance}:${session.uid}`,
    use: `${p}u:${month(new Date(now))}`,
  };
  const run = (cmds) => store(cmds, { env });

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
      const out = { rev, steward };
      const cmds = [];
      if (input.here === '1') {
        const me = {
          name: String(session.name || '').slice(0, 64) || 'Someone',
          avatar: cleanAvatar(input.avatar),
          tag: String(session.alliance || '').slice(0, 12),
          steward,
          seen: now,
        };
        // This check and those since the last (the page says how many, at most 30), counted
        // as the month's use; then who's here
        const polls = Math.min(30, Math.max(1, Number(input.polls) || 1));
        cmds.push(
          ['HSET', k.here, session.uid, JSON.stringify(me)],
          ['EXPIRE', k.here, DAY],
          ['INCRBY', k.use, polls + 4],
          ['EXPIRE', k.use, 40 * DAY],
          ['HGETALL', k.here],
        );
      }
      const changed = Number(input.rev) !== rev;
      if (changed) cmds.push(['GET', k.board], ['HGETALL', k.changes]);
      if (cmds.length) {
        const r = await run(cmds);
        if (input.here === '1') {
          out.used = Number(r[2]) || 0;
          out.here = hereList(hashOf(r[4]), now);
        }
        if (changed) {
          const at = input.here === '1' ? 5 : 0;
          out.board = boardOf(parse(r[at]), hashOf(r[at + 1]));
        }
      }
      return res.status(200).json(out);
    }

    // Changes: Stewards only (the alliances' picks come with step 5b)
    if (!steward) return res.status(403).json({ error: say('map_session.stewards_only') });
    const action = String(input.action);
    const touch = [
      ['INCR', k.rev],
      ['EXPIRE', k.rev, DAY],
      ['EXPIRE', k.board, DAY],
      ['EXPIRE', k.changes, DAY],
    ];

    if (action === 'map-session-start') {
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
      const meta = { season, by: { uid: session.uid, name: session.name }, at: now };
      const r = await run([['DEL', k.changes], ['SET', k.board, JSON.stringify(meta)], ...touch]);
      return res.status(200).json({ rev: Number(r[2]), board: boardOf(meta, {}) });
    }

    const meta = parse((await run([['GET', k.board]]))[0]);
    if (!meta) return res.status(404).json({ error: say('map_session.none'), code: 'none' });

    if (action === 'map-session-set') {
      const square = String(input.square || '');
      const to = input.to;
      if (!validSquare(meta.season, square) || !validTag(to)) {
        return res.status(400).json({ error: say('map_session.bad') });
      }
      const change = { to, by: session.name, at: now };
      const r = await run([['HSET', k.changes, square, JSON.stringify(change)], ...touch]);
      return res.status(200).json({ rev: Number(r[1]) });
    }

    if (action === 'map-session-end') {
      const r = await run([
        ['DEL', k.board, k.changes],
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
