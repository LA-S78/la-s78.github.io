// api/_blacklist.js
// Player IDs on the NAP blacklist (owner request, 2026-12-05). A blacklisted player can be
// given their in-game player ID, so a rename doesn't hide them: the site looks them up once a
// day and the Alliance page shows their picture, current name and alliance beside the name
// they were listed under. Helpers, not an endpoint.
//
// IDs stay private (as everywhere on the site):
//   - A proposal with an ID is resolved before it reaches Discord, which shows "X, known as Y
//     in-game", never the ID. The proposal's attached file (anyone in the channel can open
//     it) carries the ID sealed (AES-GCM, a key only the server has), opened on approval.
//   - Kept in the private Blob store, blacklist/players.json:
//       { rows: [{ name, id, p, err, at, addedAt }] }
//     name the name it was listed under; p the tracker's player (cut down, as the migration
//     tool keeps it); err 'not_found' | 'unavailable'; at when the tracker was last asked.
//   - What everyone may see goes in the Gist, blacklist-live.json:
//       { players: { <listed name, lower case>: { name, tag, avatar, frame, at, missing } } }
//     (current name and alliance, picture; no ID, position or online times), and reaches the
//     page with the blacklist (/api/state).
//
// Tracker requests: one per ID when a proposal is sent (at most MAX_IDS a proposal), and
// once a day for each listed ID, in the 5-minute check (api/calendar.js), sharing the
// migration tool's daily cap and its spare-requests rule (lookUpRows).

import crypto from 'node:crypto';
import { put, get } from '@vercel/blob';
import { gistJson, updateGist, isTestDeployment } from './_gist.js';
import { fetchPlayer, pictureUrl, trackerConfigured } from './_tracker.js';
import { lookUpRows, migrationDue, gameDay, migrationStore } from './_migration.js';

export const LIVE_FILE = 'blacklist-live.json';
export const MAX_IDS = 10;
/** Listed players looked up a check (the migration tool asks up to 40 a check too). */
const PER_RUN = 20;
export const ID_PATTERN = /^\d{5,15}$/;

const lower = (name) =>
  String(name ?? '')
    .trim()
    .toLowerCase();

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
export function openId(sealed) {
  try {
    const [iv, tag, data] = String(sealed || '')
      .split('.')
      .map((s) => Buffer.from(s, 'base64url'));
    const d = crypto.createDecipheriv('aes-256-gcm', sealKey(), iv);
    d.setAuthTag(tag);
    const id = Buffer.concat([d.update(data), d.final()]).toString('utf8');
    return ID_PATTERN.test(id) ? id : null;
  } catch {
    return null;
  }
}

// ---- The private rows (Blob) ----

const blobToken = () =>
  process.env.ALLIANCE_CARD_IMAGES_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';
export const ROWS_PATH = () => `${isTestDeployment() ? 'test/' : ''}blacklist/players.json`;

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

/** What everyone may see of a looked-up player. */
export function publicSeen(row) {
  const p = row.p;
  if (!p) return row.err === 'not_found' ? { missing: true, at: row.at || null } : null;
  return {
    name: p.name || '',
    tag: p.tag || '',
    avatar: p.avatar || null,
    frame: p.frame || null,
    at: row.at || null,
    ...(row.err === 'not_found' ? { missing: true } : {}),
  };
}

/** A picture address as the tracker helper gives it (the game's image server or our own
 *  /game-art/ copy), checked again since it comes back from the proposal's file. */
const safePicture = (v) =>
  /^\/game-art\/(avatars\/head|frames\/frame)_\d{1,7}\.png$/.test(String(v || ''))
    ? String(v)
    : pictureUrl(v);

// ---- Proposals ----

/**
 * The IDs in a blacklist proposal, looked up before it goes to Discord. Returns the diff for
 * the proposal's file (each ID sealed, with what the game says about them) and, by index, a
 * short "known as" for the Discord message. An ID that can't be looked up is still sent (the
 * daily check tries again); one the game doesn't know is left off (the name is still
 * proposed, or for 'id' nothing is), with a warning.
 */
export async function resolveProposalIds(diff, { fetchOne = fetchPlayer } = {}) {
  const notes = [];
  const out = [];
  for (const [i, d] of diff.entries()) {
    const base = { action: d.action, category: d.category, target: d.target };
    const id = d.category === 'players' && d.id && ID_PATTERN.test(d.id) ? d.id : null;
    if (!id || d.action === 'remove') {
      out.push(base);
      continue;
    }
    const f = await fetchOne(id, { use: 'blacklist', fresh: true }).catch(() => ({
      error: 'unavailable',
    }));
    if (f?.player) {
      const seen = {
        name: f.player.name,
        tag: f.player.tag,
        avatar: f.player.avatar,
        frame: f.player.frame,
      };
      notes[i] = { state: 'found', ...seen };
      // Only what everyone may see: the file can be opened by anyone in the channel
      out.push({ ...base, sid: sealId(id), seen: { ...seen, at: new Date().toISOString() } });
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
export function knownAsText(note) {
  if (!note) return '';
  if (note.state === 'found') {
    const tag = note.tag ? ` [${note.tag}]` : '';
    return ` — known as **${note.name}**${tag} in-game`;
  }
  if (note.state === 'not_found')
    return ' — ⚠️ the ID given isn’t in the game: proposed without it';
  return ' — ID given (it couldn’t be checked just now)';
}

/**
 * The public file after an approved proposal (pure: it runs inside the Gist save, which may
 * run it again). `listed` is the blacklist's players after the approval.
 */
export function liveAfter(diff, listed, live, now = new Date().toISOString()) {
  const keep = new Set(listed.map(lower));
  const players = { ...(live?.players || {}) };
  for (const d of diff) {
    if (d?.category !== 'players') continue;
    const key = lower(d.target);
    if (d.action === 'remove') delete players[key];
    else if (d.sid && keep.has(key)) {
      if (d.seen?.name) {
        const { name, tag, avatar, frame, at } = d.seen;
        players[key] = {
          name: String(name).slice(0, 64),
          tag: String(tag || '').slice(0, 20),
          avatar: safePicture(avatar),
          frame: safePicture(frame),
          at: at || now,
        };
      } else delete players[key]; // a new ID not checked yet: the daily check fills it in
    }
  }
  for (const key of Object.keys(players)) if (!keep.has(key)) delete players[key];
  return { players };
}

/**
 * An approved proposal's IDs into the private rows (after the Gist save). The full lookup
 * (position, online times) comes with the next 5-minute check. Returns false when the
 * Blob store isn't there.
 */
export async function saveApprovedIds(diff, listed, { store = blacklistStore } = {}) {
  if (!diff.some((d) => d?.category === 'players')) return true;
  if (!store.ready()) return false;
  const keep = new Set(listed.map(lower));
  const file = (await store.read(ROWS_PATH())) || { rows: [] };
  const rows = new Map((file.rows || []).map((r) => [lower(r.name), r]));
  const now = new Date().toISOString();
  for (const d of diff) {
    if (d?.category !== 'players') continue;
    const key = lower(d.target);
    if (d.action === 'remove') {
      rows.delete(key);
      continue;
    }
    const id = d.sid ? openId(d.sid) : null;
    if (!id || !keep.has(key)) continue;
    rows.set(key, {
      name: String(d.target).trim(),
      id,
      p: null,
      err: null,
      at: null,
      addedAt: now,
    });
  }
  for (const key of [...rows.keys()]) if (!keep.has(key)) rows.delete(key);
  await store.write(ROWS_PATH(), { ...file, rows: [...rows.values()] });
  return true;
}

// ---- The daily lookups (the 5-minute check, api/calendar.js) ----

/**
 * Looks up each listed player with an ID once a day (PER_RUN a check), then saves what
 * everyone may see to the Gist when it changed. Returns a short report.
 */
export async function checkBlacklist({
  gist,
  now = Date.now(),
  dryRun = false,
  store = blacklistStore,
  usageStore = migrationStore,
  fetchOne,
  save = updateGist,
} = {}) {
  if (!migrationDue(now)) return { due: false };
  if (!trackerConfigured()) return { due: true, error: 'LAT_API_KEY is not set' };
  if (!store.ready()) return { due: true, error: 'No Blob store on this deployment' };
  const file = await store.read(ROWS_PATH());
  if (!file?.rows?.length) return { due: true, rows: 0 };
  const today = gameDay(now);
  const want = (r) => !(r.at && gameDay(Date.parse(r.at)) === today);
  const left = file.rows.filter((r) => r.id && want(r)).length;
  if (dryRun || !left) return { due: true, left, ...(dryRun ? { note: 'dry run' } : {}) };
  // lookUpRows counts against the migration tool's daily cap (its usage file)
  const asked = await lookUpRows(file.rows, want, {
    limit: PER_RUN,
    deadline: Date.now() + 12000, // the 5-minute check has other work after this
    store: usageStore,
    now,
    use: 'blacklist',
    ...(fetchOne ? { fetchOne } : {}),
  });
  if (asked) await store.write(ROWS_PATH(), file);
  // The public file, from the rows (only when something in it changed)
  const listed = new Set((gistJson(gist, 'map-state.json').blacklist?.players || []).map(lower));
  const players = {};
  for (const r of file.rows) {
    const key = lower(r.name);
    const seen = listed.has(key) && publicSeen(r);
    if (seen) players[key] = seen;
  }
  const before = gistJson(gist, LIVE_FILE, { players: {} });
  const same = (a, b) => JSON.stringify(stripAt(a)) === JSON.stringify(stripAt(b));
  let saved = false;
  if (!same(before.players || {}, players)) {
    await save(() => ({
      files: { [LIVE_FILE]: { players } },
      description: `Blacklist players looked up at ${new Date(now).toISOString()}`,
    }));
    saved = true;
  }
  return { due: true, asked, left: left - asked, saved };
}

/** The public file without its "when" times, so a day's lookups that changed nothing don't
 *  write the Gist. */
const stripAt = (players) =>
  Object.fromEntries(
    Object.entries(players)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => {
        const { at, ...rest } = v || {};
        return [k, rest];
      }),
  );
