// api/_blacklist.js
// IDs on the NAP blacklist (owner requests, 2026-12-05). A blacklisted player can be given
// their in-game player ID, and a blacklisted alliance the game's number for it, so a rename
// doesn't hide them: the site looks them up once a day and the Alliance page shows, beside
// the name or tag they were listed under, their picture (an alliance's emblem) and current
// name (alliance and tag). Helpers, not an endpoint.
//
// IDs stay private (as everywhere on the site):
//   - A proposal with an ID is resolved before it reaches Discord, which shows "X, known as Y
//     in-game", never the ID. The proposal's attached file (anyone in the channel can open
//     it) carries the ID sealed (AES-GCM, a key only the server has), opened on approval.
//     An alliance added without an ID is looked up by its tag on our server, and its number
//     kept if found (leaders rarely know it).
//   - Kept in the private Blob store, blacklist/players.json and blacklist/alliances.json:
//       { rows: [{ name, id, p, err, at, addedAt }] }
//     name the name (or tag) it was listed under; p what the tracker said (a player cut down
//     as the migration tool keeps it; an alliance's tag, name, emblem, members, power); err
//     'not_found' | 'unavailable'; at when the tracker was last asked.
//   - What everyone may see goes in the Gist, blacklist-live.json:
//       { players:   { <listed name, lower case>: { name, tag, avatar, frame, at, missing } },
//         alliances: { <listed tag, lower case>:  { tag, name, badge, members, at, missing } } }
//     (no ID, position or online times), and reaches the page with the blacklist
//     (/api/state).
//
// Tracker requests: one per ID when a proposal is sent (at most MAX_IDS a proposal), and
// once a day for each listed ID, in the 5-minute check (api/calendar.js), sharing the
// migration tool's daily cap and its spare-requests rule (lookUpRows).

import crypto from 'node:crypto';
import { put, get } from './_blob.js';
import { gistJson, updateGist, isTestDeployment } from './_gist.js';
import {
  fetchAlliance,
  fetchPlayer,
  lookUpAllianceById,
  pictureUrl,
  trackerConfigured,
} from './_tracker.js';
import {
  FRESH_FOR_MIN,
  REFRESH_PER_DAY,
  lookUpRows,
  migrationDue,
  gameDay,
  migrationStore,
  refreshState,
} from './_migration.js';
import { isSteward } from './_stewards.js';
import { SERVER_NUMBER } from './_server.js';
import { say } from './_messages.js';
import { doneToday, fingerprint, markDone } from './_daily_done.js';

export const LIVE_FILE = 'blacklist-live.json';
export const MAX_IDS = 10;
/** Listed players and alliances looked up a check (the migration tool asks up to 40). */
const PER_RUN = 20;
export const ID_PATTERN = /^\d{5,15}$/;
/** The game's alliance numbers are shorter (60959 today). */
export const AID_PATTERN = /^\d{3,10}$/;
export const CATEGORIES = ['players', 'alliances'];
export const idPatternFor = (category) => (category === 'alliances' ? AID_PATTERN : ID_PATTERN);

const lower = (name) =>
  String(name ?? '')
    .trim()
    .toLowerCase();
const emptyLive = () => ({ players: {}, alliances: {} });

// ---- Sealed IDs (in the Discord proposal's file) ----

const SECRET = () => process.env.STATS_ID_SECRET || process.env.DISCORD_BOT_TOKEN || '';
const sealKey = () => crypto.createHash('sha256').update(`blacklist-id-v1:${SECRET()}`).digest();

export const canSeal = () => Boolean(SECRET());

/** The ID sealed for the proposal's file: "<iv>.<tag>.<data>", base64url. */
export function sealId(id) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', sealKey(), iv);
  const data = Buffer.concat([c.update(String(id), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

/** The ID back from sealId, or null if it was altered or sealed with another key. */
export function openId(sealed, pattern = ID_PATTERN) {
  try {
    const [iv, tag, data] = String(sealed || '')
      .split('.')
      .map((s) => Buffer.from(s, 'base64url'));
    const d = crypto.createDecipheriv('aes-256-gcm', sealKey(), iv);
    d.setAuthTag(tag);
    const id = Buffer.concat([d.update(data), d.final()]).toString('utf8');
    return pattern.test(id) ? id : null;
  } catch {
    return null;
  }
}

// ---- The private rows (Blob) ----

const blobToken = () =>
  process.env.ALLIANCE_CARD_IMAGES_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';
export const ROWS_PATH = (category = 'players') =>
  `${isTestDeployment() ? 'test/' : ''}blacklist/${category === 'alliances' ? 'alliances' : 'players'}.json`;

export const blacklistStore = {
  async read(path) {
    try {
      const blob = await get(path, { access: 'private', token: blobToken(), useCache: false });
      if (!blob) return null;
      return JSON.parse(await new Response(blob.stream).text());
    } catch {
      return null;
    }
  },
  async write(path, data) {
    await put(path, JSON.stringify(data), {
      access: 'private',
      token: blobToken(),
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true,
    });
  },
  ready: () => Boolean(blobToken()),
};

/** A picture address as the tracker helper gives it (the game's image server or our own
 *  /game-art/ copy), checked again since it may come back from the proposal's file. */
const safePicture = (v) =>
  /^\/game-art\/(avatars\/head|frames\/frame|alliance\/badge)_\d{1,7}\.png$/.test(String(v || ''))
    ? String(v)
    : pictureUrl(v);

/** What's kept privately of an alliance answer. */
export const keptAlliance = (a) =>
  a
    ? {
        tag: String(a.tag || '').slice(0, 20),
        name: String(a.name || '').slice(0, 64),
        badge: safePicture(a.badge),
        members: Number(a.memberCount) || 0,
        power: Number(a.power) || 0,
      }
    : null;

/** What everyone may see of what the tracker said ("seen"), cut to safe sizes. */
function seenFrom(category, v) {
  if (category === 'alliances') {
    return {
      tag: String(v.tag || '').slice(0, 20),
      name: String(v.name || '').slice(0, 64),
      badge: safePicture(v.badge),
      members: Math.max(0, Math.min(1000, Number(v.members) || 0)),
    };
  }
  return {
    name: String(v.name || '').slice(0, 64),
    tag: String(v.tag || '').slice(0, 20),
    avatar: safePicture(v.avatar),
    frame: safePicture(v.frame),
  };
}

/** What everyone may see of a looked-up row. */
export function publicSeen(row, category = 'players') {
  const p = row.p;
  if (!p) return row.err === 'not_found' ? { missing: true, at: row.at || null } : null;
  return {
    ...seenFrom(category, p),
    at: row.at || null,
    ...(row.err === 'not_found' ? { missing: true } : {}),
  };
}

// ---- Proposals ----

/** One ID asked about: { found } (what everyone may see), { error }. */
async function askOne(category, id, { fetchOne, fetchAllianceOne }) {
  if (category === 'alliances') {
    const f = await fetchAllianceOne(id, { use: 'blacklist', fresh: true }).catch(() => ({
      error: 'unavailable',
    }));
    return f?.alliance ? { found: seenFrom('alliances', keptAlliance(f.alliance)) } : f;
  }
  const f = await fetchOne(id, { use: 'blacklist', fresh: true }).catch(() => ({
    error: 'unavailable',
  }));
  return f?.player ? { found: seenFrom('players', f.player) } : f;
}

/**
 * The IDs in a blacklist proposal, looked up before it goes to Discord. Returns the diff for
 * the proposal's file (each ID sealed, with what the game says about them) and, by index, a
 * short "known as" for the Discord message. An ID that can't be looked up is still sent (the
 * daily check tries again); one the game doesn't know is left off (the name is still
 * proposed, or for 'id' nothing is), with a warning. An alliance added without an ID is
 * looked up by its tag on our server; found, its number goes along sealed, as if typed.
 * At most MAX_IDS lookups a proposal.
 */
export async function resolveProposalIds(
  diff,
  {
    fetchOne = fetchPlayer,
    fetchAllianceOne = lookUpAllianceById,
    fetchByTag = (tag) => fetchAlliance(tag, { fresh: true, use: 'blacklist' }),
  } = {},
) {
  const notes = [];
  const out = [];
  let asks = 0;
  for (const [i, d] of diff.entries()) {
    const base = { action: d.action, category: d.category, target: d.target };
    const pattern = idPatternFor(d.category);
    let id = d.id && pattern.test(String(d.id)) ? String(d.id) : null;
    if (d.action === 'remove') {
      out.push(base);
      continue;
    }
    // An alliance without an ID: its tag on our server (one request)
    if (!id && d.category === 'alliances' && asks < MAX_IDS) {
      asks += 1;
      const a = await Promise.resolve(fetchByTag(d.target)).catch(() => null);
      if (a?.aid && AID_PATTERN.test(String(a.aid))) {
        const seen = seenFrom('alliances', keptAlliance(a));
        notes[i] = { state: 'found', byTag: true, ...seen };
        out.push({ ...base, sid: sealId(a.aid), seen: { ...seen, at: new Date().toISOString() } });
        continue;
      }
    }
    if (!id || asks >= MAX_IDS) {
      out.push(d.action === 'id' ? null : base);
      continue;
    }
    asks += 1;
    const f = await askOne(d.category, id, { fetchOne, fetchAllianceOne });
    if (f?.found) {
      notes[i] = { state: 'found', ...f.found };
      // Only what everyone may see: the file can be opened by anyone in the channel
      out.push({ ...base, sid: sealId(id), seen: { ...f.found, at: new Date().toISOString() } });
    } else if (f?.error === 'not_found') {
      notes[i] = { state: 'not_found' };
      out.push(d.action === 'id' ? null : base);
    } else {
      notes[i] = { state: 'unchecked' };
      out.push({ ...base, sid: sealId(id) });
    }
  }
  return { diff: out.filter(Boolean), notes };
}

/** The Discord line's "known as" part. */
export function knownAsText(note, category = 'players') {
  if (!note) return '';
  if (note.state === 'found') {
    if (category === 'alliances') {
      const name = note.name ? ` ${note.name}` : '';
      return ` — known as **[${note.tag}]${name}** in-game`;
    }
    const tag = note.tag ? ` [${note.tag}]` : '';
    return ` — known as **${note.name}**${tag} in-game`;
  }
  if (note.state === 'not_found')
    return ' — ⚠️ the ID given isn’t in the game: proposed without it';
  return ' — ID given (it couldn’t be checked just now)';
}

/** The lists after an approval, as { players, alliances } (a bare array is the players). */
const listedSets = (listed) => {
  const l = Array.isArray(listed) ? { players: listed } : listed || {};
  return Object.fromEntries(CATEGORIES.map((c) => [c, new Set((l[c] || []).map(lower))]));
};

/**
 * A proposal's target as it is listed: without @ and square brackets (an alliance typed as
 * "[WLO]" is listed as "WLO"). The ID rows and the public file use the same form (2026-12-24:
 * they looked the typed form up among the listed ones, so an ID given with a bracketed
 * target was dropped on approval).
 */
export const listedTarget = (target) =>
  String(target ?? '')
    .trim()
    .replace(/[@[\]]/g, '');

/**
 * The public file after an approved proposal (pure: it runs inside the Gist save, which may
 * run it again). `listed` is the blacklist after the approval ({ players, alliances }).
 */
export function liveAfter(diff, listed, live, now = new Date().toISOString()) {
  const keep = listedSets(listed);
  const out = Object.fromEntries(CATEGORIES.map((c) => [c, { ...(live?.[c] || {}) }]));
  for (const d of diff) {
    if (!CATEGORIES.includes(d?.category)) continue;
    const list = out[d.category];
    const key = lower(listedTarget(d.target));
    if (d.action === 'remove') delete list[key];
    else if (d.sid && keep[d.category].has(key)) {
      if (d.seen && (d.seen.name || d.seen.tag)) {
        list[key] = { ...seenFrom(d.category, d.seen), at: d.seen.at || now };
      } else delete list[key]; // a new ID not checked yet: the daily check fills it in
    }
  }
  for (const c of CATEGORIES)
    for (const key of Object.keys(out[c])) if (!keep[c].has(key)) delete out[c][key];
  return out;
}

/**
 * An approved proposal's IDs into the private rows (after the Gist save). The full lookup
 * comes with the next 5-minute check. Returns false when the Blob store isn't there.
 */
export async function saveApprovedIds(diff, listed, { store = blacklistStore } = {}) {
  if (!diff.some((d) => CATEGORIES.includes(d?.category))) return true;
  if (!store.ready()) return false;
  const keep = listedSets(listed);
  const now = new Date().toISOString();
  for (const category of CATEGORIES) {
    const mine = diff.filter((d) => d?.category === category);
    if (!mine.length) continue;
    const file = (await store.read(ROWS_PATH(category))) || { rows: [] };
    const rows = new Map((file.rows || []).map((r) => [lower(r.name), r]));
    for (const d of mine) {
      const key = lower(listedTarget(d.target));
      if (d.action === 'remove') {
        rows.delete(key);
        continue;
      }
      const id = d.sid ? openId(d.sid, idPatternFor(category)) : null;
      if (!id || !keep[category].has(key)) continue;
      rows.set(key, {
        name: listedTarget(d.target),
        id,
        p: null,
        err: null,
        at: null,
        addedAt: now,
      });
    }
    for (const key of [...rows.keys()]) if (!keep[category].has(key)) rows.delete(key);
    await store.write(ROWS_PATH(category), { ...file, rows: [...rows.values()] });
  }
  return true;
}

// ---- The daily lookups (the 5-minute check, api/calendar.js) ----

/**
 * Looks up each listed player and alliance with an ID once a game day (PER_RUN a check,
 * players first), then saves what everyone may see to the Gist when it changed. Returns a
 * short report.
 */
export async function checkBlacklist({
  gist,
  now = Date.now(),
  dryRun = false,
  store = blacklistStore,
  usageStore = migrationStore,
  fetchOne,
  fetchAllianceOne = lookUpAllianceById,
  save = updateGist,
} = {}) {
  if (!migrationDue(now)) return { due: false };
  if (!trackerConfigured()) return { due: true, error: 'LAT_API_KEY is not set' };
  if (!store.ready()) return { due: true, error: 'No Blob store on this deployment' };
  // Done for today (api/_daily_done.js): no Blob reads until tomorrow, or until the blacklist
  // changes (a new entry or ID)
  const today = gameDay(now);
  const key = fingerprint(gistJson(gist, 'map-state.json').blacklist || {});
  if (doneToday(gist, 'blacklist', today, key)) return { due: true, note: 'done for today' };
  const done = async (out) => {
    if (!dryRun) {
      await markDone(gist, 'blacklist', today, key, { save }).catch((err) =>
        console.warn('Blacklist: done-for-today note not saved:', err.message),
      );
    }
    return out;
  };
  const files = {};
  for (const c of CATEGORIES) files[c] = await store.read(ROWS_PATH(c));
  // Nothing read at all may be Blob being unavailable: tried again on the next check
  if (!CATEGORIES.some((c) => files[c])) return { due: true, rows: 0 };
  if (!CATEGORIES.some((c) => files[c]?.rows?.length)) return done({ due: true, rows: 0 });
  const want = (r) => !(r.at && gameDay(Date.parse(r.at)) === today);
  const leftOf = (c) => (files[c]?.rows || []).filter((r) => r.id && want(r)).length;
  const left = CATEGORIES.reduce((n, c) => n + leftOf(c), 0);
  if (dryRun) return { due: true, left, note: 'dry run' };
  if (!left) return done({ due: true, left });
  // lookUpRows counts against the migration tool's daily cap (its usage file)
  const deadline = Date.now() + 12000; // the 5-minute check has other work after this
  let asked = 0;
  for (const c of CATEGORIES) {
    if (!files[c]?.rows?.length || asked >= PER_RUN) continue;
    const n = await lookUpRows(files[c].rows, want, {
      limit: PER_RUN - asked,
      deadline,
      store: usageStore,
      now,
      use: 'blacklist',
      ...(c === 'alliances'
        ? { fetchOne: fetchAllianceOne, pick: (f) => keptAlliance(f?.alliance) }
        : fetchOne
          ? { fetchOne }
          : {}),
    });
    if (n) await store.write(ROWS_PATH(c), files[c]);
    asked += n;
  }
  const saved = await publishLive({ gist, files, save, now });
  // None could be asked (the day's allowance used): nothing more today
  if (!asked) return done({ due: true, asked, left, saved });
  return { due: true, asked, left: left - asked, saved };
}

/** Saves what everyone may see (the Gist's LIVE_FILE) from the rows, only when something in
 *  it changed; true when saved. */
async function publishLive({ gist, files, save, now }) {
  const listed = listedSets(gistJson(gist, 'map-state.json').blacklist || {});
  const next = emptyLive();
  for (const c of CATEGORIES) {
    for (const r of files[c]?.rows || []) {
      const key = lower(r.name);
      const seen = listed[c].has(key) && publicSeen(r, c);
      if (seen) next[c][key] = seen;
    }
  }
  const before = gistJson(gist, LIVE_FILE, emptyLive());
  const same = CATEGORIES.every(
    (c) => JSON.stringify(stripAt(before[c] || {})) === JSON.stringify(stripAt(next[c])),
  );
  if (same) return false;
  await save(() => ({
    files: { [LIVE_FILE]: next },
    description: `Blacklist looked up at ${new Date(now).toISOString()}`,
  }));
  return true;
}

// ---- Stewards (owner request, 2026-12-05): where listed players are, when they were last
// online, and a Refresh. Through /api/dashboard (?steward=blacklist, action
// 'blacklist-refresh'); positions and online times never leave this view. ----

/** A refresh asks only those not read in the last hour (the migration tool's rule). */
const readRecently = (r, now) => r.at && now - Date.parse(r.at) < FRESH_FOR_MIN * 60000;

/** What a Steward sees of the listed players with an ID. */
async function stewardView(gist, store, now = Date.now()) {
  const listed = listedSets(gistJson(gist, 'map-state.json').blacklist || {});
  const file = (await store.read(ROWS_PATH('players'))) || { rows: [] };
  const players = {};
  for (const r of file.rows || []) {
    const key = lower(r.name);
    if (!listed.players.has(key) || !r.p) continue;
    const p = r.p;
    const pos = Number.isFinite(p.x) && Number.isFinite(p.y);
    players[key] = {
      x: pos ? p.x : null,
      y: pos ? p.y : null,
      server: p.server ?? null,
      online: p.online === true,
      lastSeen: p.lastSeen || null,
      power: Number(p.power) || null,
      level: Number(p.level) || null,
      kills: Number(p.kills) || null,
      skin: p.skin || null,
      at: r.at || null,
      missing: r.err === 'not_found',
    };
  }
  let ids = 0;
  for (const c of CATEGORIES) {
    const f = c === 'players' ? file : await store.read(ROWS_PATH(c));
    ids += (f?.rows || []).filter((r) => r.id && listed[c].has(lower(r.name))).length;
  }
  return {
    players,
    ids,
    server: SERVER_NUMBER,
    refresh: refreshState(file, now),
    max: REFRESH_PER_DAY,
  };
}

/**
 * GET ?steward=blacklist and POST { action: 'blacklist-refresh' } (api/dashboard.js).
 * Stewards only. A refresh asks the game again about every listed player and alliance with
 * an ID not read in the last hour, REFRESH_PER_DAY a day between all Stewards, half an hour
 * apart (counted in the players' file), within the migration tool's daily cap.
 */
export async function blacklistSteward(
  req,
  res,
  {
    gist,
    session,
    store = blacklistStore,
    usageStore = migrationStore,
    fetchOne,
    fetchAllianceOne = lookUpAllianceById,
    save = updateGist,
    now = Date.now(),
  },
) {
  if (!isSteward(session?.uid)) {
    return res.status(403).json({ error: say('api_dashboard.stewards_only') });
  }
  if (!store.ready()) return res.status(503).json({ error: say('api_blacklist.no_store') });
  if (req.method === 'GET') return res.status(200).json(await stewardView(gist, store, now));

  if (!trackerConfigured()) return res.status(503).json({ error: say('api_migration.no_tracker') });
  const files = {};
  for (const c of CATEGORIES) files[c] = (await store.read(ROWS_PATH(c))) || { rows: [] };
  const state = refreshState(files.players, now);
  if (!state.left)
    return res
      .status(429)
      .json({ error: say('api_blacklist.refresh_used', { count: REFRESH_PER_DAY }) });
  if (state.nextAt)
    return res.status(429).json({
      error: say('api_migration.refresh_wait', {
        minutes: Math.ceil((Date.parse(state.nextAt) - now) / 60000),
      }),
    });
  const listed = listedSets(gistJson(gist, 'map-state.json').blacklist || {});
  let asked = 0;
  const deadline = Date.now() + 15000;
  for (const c of CATEGORIES) {
    const want = (r) => listed[c].has(lower(r.name)) && !readRecently(r, now);
    const n = await lookUpRows(files[c].rows, want, {
      deadline,
      store: usageStore,
      now,
      use: 'blacklist',
      ...(c === 'alliances'
        ? { fetchOne: fetchAllianceOne, pick: (f) => keptAlliance(f?.alliance) }
        : fetchOne
          ? { fetchOne }
          : {}),
    });
    if (n && c !== 'players') await store.write(ROWS_PATH(c), files[c]); // players: below
    asked += n;
  }
  // Counted only when something was asked (all read in the last hour: nothing to do)
  if (asked) {
    const r = files.players.refresh || {};
    const used = r.day === gameDay(now) ? r.used || 0 : 0;
    files.players.refresh = {
      day: gameDay(now),
      used: used + 1,
      last: new Date(now).toISOString(),
    };
  }
  if (asked) {
    await store.write(ROWS_PATH('players'), files.players);
    await publishLive({ gist, files, save, now });
  }
  const left = CATEGORIES.reduce(
    (n, c) => n + files[c].rows.filter((r) => r.id && listed[c].has(lower(r.name)) && !r.at).length,
    0,
  );
  return res.status(200).json({
    ok: true,
    asked,
    notAsked: left,
    ...(await stewardView(gist, store, now)),
  });
}

/** The public file without its "when" times, so a day's lookups that changed nothing don't
 *  write the Gist. */
const stripAt = (list) =>
  Object.fromEntries(
    Object.entries(list)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => {
        const { at, ...rest } = v || {};
        return [k, rest];
      }),
  );
