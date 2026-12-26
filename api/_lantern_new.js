// api/_lantern_new.js
// New stickers from Steward Tools (owner, 2026-12-18: "the sticker-creator tool"; Stewards
// only, the raw picture only, and approved stickers wait for the next update). A Steward sends
// a player's raw picture with the sticker's name and who it is; the page makes the sticker
// from it (cut-out, outline, trimmed, about 480 px) and this keeps both, re-saved as webp. A
// Steward approves or rejects it. Approved ones wait in a queue with everything the update
// needs; `_scripts/add_stickers.py` reads that queue and adds them to the game
// (api/_lantern_stickers.js and images/lantern/stickers/), and the card marks them added.
//
// Reached through api/proposal.js (the free plan's 12 functions):
//   POST type 'lantern_sticker'          a Steward sends one     { meta…, raw, sticker }
//   POST type 'lantern_sticker_review'   approve or reject       { id, approve }
//   POST type 'lantern_sticker_remove'   take one off the list   { id }
//   POST type 'lantern_sticker' + edit    a new picture for a sticker in the game  { edit, sticker }
//   POST type 'lantern_sticker_undo'     its last edit taken back                 { id }
//   POST type 'lantern_sticker' + alt     alt art for a sticker in the game        { alt, raw, sticker }
//   POST type 'lantern_sticker' + altEdit a new picture for a sticker's alt art    { altEdit, sticker, raw? }
//   POST type 'lantern_sticker' + shinyBase a Shiny's own picture for a sticker   { shinyBase, raw, sticker }
//   POST type 'lantern_sticker_meta'     a sent one's details changed (not its id)  { id, meta… }
//   POST type 'lantern_sticker_check'    Claude's look before sending (api/_sticker_review.js)
//   POST type 'lantern_sticker_hero'     which hero a picture shows (api/_sticker_hero.js)
//   GET  ?new_sticker=list               the list (Stewards)
//   GET  ?new_sticker=<id>&file=raw|sticker   a picture (Stewards)
//   GET  ?new_sticker=approved           the approved queue, for the update (Stewards: the
//                                        card's "Download approved" file; never a player ID)
//
// Store (the lantern's prefix, api/_lantern.js): `new` a set of ids; `new:<id>` a hash:
// `meta` (JSON), `pid` (the player's in-game ID, optional, private: written to `uids` on
// approval, never sent anywhere), `raw` and `sticker` (base64 webp).
//
// Edits (owner, 2026-12-19: "an edit button with an undo for existing stickers"): a Steward
// remakes a sticker in the game from its raw picture; the new picture waits for approval as a
// new one does, under `edit-<id>` (`meta.mode` 'edit'), and the update puts it in, keeping the
// old picture (images/lantern/stickers/old/<id>-<at>.webp) and marking the sticker `edited:
// <at>` and `tool: true`. An undo (`undo-<id>`, no pictures) brings the picture before the
// last edit back, with the next update too. `id` in the list is always the sticker's; `key`
// is the request's (the sticker's id for a new one).
//
// Alt art (owner, 2026-12-23: "an add button for alt art" on Sticker art): a second picture
// for a sticker in the game that has none, made from its own raw like a new sticker; it waits
// under `alt-<id>` (`meta.mode` 'alt', both pictures kept) and the update writes it to
// images/lantern/stickers/alt/ (its raw to raw/alt/) and marks the sticker `alt: true`. Its
// name, who it is and rarity are the sticker's own: nothing but the pictures is sent.
// An alt's picture is replaced the same way (owner, same day: "replacing/editing an existing
// alt's picture too"): remade from its raw, or from a new raw sent with it, it waits under
// `altedit-<id>` (`meta.mode` 'altedit'); the update keeps the old alt
// (old/<id>-alt-<at>.webp) and marks the sticker `altEdited: <at>`. No undo: ask for the kept
// picture back.
//
// A Shiny base (owner, 2026-12-25: "a way for my artist to upload shiny bases for sticker
// variants that have a unique scene, such as Kek's shiny base having flames"): a picture of its
// own for a sticker's Shiny copies, made from a raw like a new sticker. It waits under
// `shiny-<id>` (`meta.mode` 'shiny', both pictures kept); the update writes it to
// images/lantern/stickers/shiny/<id>-base.webp (its raw to raw/shiny/) and marks the sticker
// `shinyBase: <at>`. Sent again, it replaces the one before (kept as old/<id>-shiny-<at>.webp).
// Not for a sticker whose Shiny is animated already ('animated'): its effects were drawn to
// fit the base it has.

import { store } from './_map_session.js';
import { lanternPrefix, RARITIES } from './_lantern.js';
import { matchHero } from '../js/lantern-heroes.js';
import { STICKERS } from './_lantern_stickers.js';

// 'hero': one of the game's heroes (owner, 2026-12-23); like 'extra', not a player
// 'era1', 'era2': a thing from that era of the game; 'fire': from this game itself (owner,
// 2026-12-26); not players either
const KINDS = ['member', 'guest', 'extra', 'hero', 'era1', 'era2', 'fire'];
export const noPlayer = (kind) => ['extra', 'hero', 'era1', 'era2', 'fire'].includes(kind);
const RANKS = ['R1', 'R2', 'R3', 'R4', 'R5'];
// The largest upload (a data: URL's picture) and what's kept after re-saving
export const MAX_UPLOAD = 3_000_000;
const RAW_SIDE = 1600; // the raw's longest side, at most
const STICKER_SIDE = 480; // the sticker fits in 480 × 480, like the others

/** An id from a name: lower case letters and digits ("Mama Kajmanova" → "mamakajmanova"). */
export const stickerIdOf = (name) =>
  String(name || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 24);

const clean = (v, max) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, max);

/**
 * The sticker's details, checked: { meta } or { error: code }. A player needs their in-game
 * name or their ID (owner, 2026-12-20: "requiring a player name when a player ID is entered");
 * `hasPid`: an ID is kept already (editing the details).
 */
export function checkMeta(body, { hasPid = false } = {}) {
  const kind = KINDS.includes(body?.kind) ? body.kind : 'member';
  const name = clean(body?.name, 40);
  const id = String(body?.id || stickerIdOf(name));
  if (!name) return { error: 'name' };
  if (!/^[a-z0-9]{2,24}$/.test(id)) return { error: 'id' };
  // ('list' and 'approved' are this address's own words: such a sticker's pictures were never
  // served, the list was)
  if (STICKERS.some((s) => s.id === id) || ['list', 'approved'].includes(id))
    return { error: 'taken' };
  // (a hero is its in-game tier's rarity by name, js/lantern-heroes.js, else Epic, unless
  // chosen otherwise: owner, 2026-12-23 and 2026-12-24)
  // (the eras start Rare and the fire game's own Epic: owner, 2026-12-26)
  const startRarity =
    kind === 'hero'
      ? matchHero(name)?.rarity || 'epic'
      : kind === 'fire'
        ? 'epic'
        : kind === 'era1' || kind === 'era2'
          ? 'rare'
          : 'common';
  const meta = {
    id,
    name,
    kind,
    rarity: RARITIES.includes(body?.rarity) ? body.rarity : startRarity,
  };
  if (!noPlayer(kind)) {
    meta.player = clean(body?.player, 40);
    if (!meta.player && !hasPid && !String(body?.pid || '').trim()) return { error: 'player' };
    if (!meta.player) delete meta.player;
    meta.rank = RANKS.includes(body?.rank) ? body.rank : 'R1';
  }
  if (kind === 'guest') {
    meta.alliance = clean(body?.alliance, 8);
    if (!meta.alliance) return { error: 'alliance' };
    const server = Number(body?.server);
    if (body?.server && !(Number.isInteger(server) && server > 0 && server < 10000))
      return { error: 'server' };
    if (server) meta.server = server;
  }
  const pid = String(body?.pid || '').trim();
  if (pid && !/^\d{5,20}$/.test(pid)) return { error: 'pid' };
  return { meta, pid };
}

/** A data: URL's picture, or null. */
function readPicture(dataUrl) {
  const m = /^data:image\/(png|webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length && buf.length <= MAX_UPLOAD ? buf : null;
}

/**
 * The raw and the sticker re-saved as webp (sharp, loaded only here): the raw as sent, no
 * larger than RAW_SIDE; the sticker trimmed of see-through edges and fitted in STICKER_SIDE.
 */
async function resave(raw, sticker) {
  const sharp = (await import('sharp')).default;
  const rawOut = raw
    ? await sharp(raw)
        .rotate()
        .resize(RAW_SIDE, RAW_SIDE, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 90, alphaQuality: 100 })
        .toBuffer()
    : null;
  const trimmed = await sharp(sticker).trim({ threshold: 1 }).toBuffer();
  const stickerOut = await sharp(trimmed)
    .resize(STICKER_SIDE, STICKER_SIDE, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 90, alphaQuality: 100 })
    .toBuffer();
  const info = await sharp(stickerOut).metadata();
  return { rawOut, stickerOut, width: info.width, height: info.height, alpha: info.hasAlpha };
}

const keyOf = (p, key) => `${p}new:${key}`;

// A request's place on the list and its details, in one step (2026-12-23). They were two
// requests: when the second failed, the key stayed on the list with nothing behind it, shown
// nowhere and "taken" for good. A key left like that from before is taken over here.
// KEYS: the list, the request. ARGV: key, meta, pid. 1: taken now; 0: someone else's.
const TAKE_SCRIPT = `
if redis.call('SADD', KEYS[1], ARGV[1]) == 0 and redis.call('HEXISTS', KEYS[2], 'meta') == 1 then
  return 0
end
redis.call('DEL', KEYS[2])
redis.call('HSET', KEYS[2], 'meta', ARGV[2], 'pid', ARGV[3])
return 1`;
async function take(p, meta, pid, env) {
  const [took] = await store(
    [['EVAL', TAKE_SCRIPT, 2, `${p}new`, keyOf(p, meta.key), meta.key, JSON.stringify(meta), pid]],
    { env },
  );
  return Number(took) === 1;
}

// A request's details changed only if they're still what was read (two Stewards acting at
// once: the second wrote over the first's change, or wrote a rejected request back).
// KEYS: the request, uids. ARGV: meta as read, new meta, the sticker's id,
// pid ('' = as kept; '-' = none), 'approve' | 'update', whether uids follows ('1').
// 1: saved; 0: changed meanwhile (read again); -1: it has no picture.
const SAVE_SCRIPT = `
if redis.call('HGET', KEYS[1], 'meta') ~= ARGV[1] then return 0 end
if ARGV[5] == 'approve' and redis.call('HEXISTS', KEYS[1], 'sticker') == 0 then return -1 end
redis.call('HSET', KEYS[1], 'meta', ARGV[2])
if ARGV[5] == 'update' then
  redis.call('HSET', KEYS[1], 'pid', ARGV[4] == '-' and '' or ARGV[4])
end
if ARGV[6] == '1' then
  local pid = redis.call('HGET', KEYS[1], 'pid')
  if pid and pid ~= '' then redis.call('HSET', KEYS[2], ARGV[3], pid)
  elseif ARGV[5] == 'update' then redis.call('HDEL', KEYS[2], ARGV[3]) end
end
return 1`;
const TRIES = 4;
/** A request's key: a new sticker's id, or edit-<id> / undo-<id> / alt-<id> / altedit-<id> / shiny-<id>. */
export const KEY_RE = /^(?:(?:edit|undo|alt|altedit|shiny)-)?[a-z0-9]{2,24}$/;
const inGame = (id) => STICKERS.find((s) => s.id === id) || null;

/**
 * Puts a request on the list (one at a time for each key): { key } or { error: 'taken' }. An
 * edit and an undo of the same sticker don't wait together ('pending'): the undo would take
 * back the edit before.
 */
async function queue(meta, fields, env) {
  const p = lanternPrefix(env);
  const other = `${meta.mode === 'edit' ? 'undo' : 'edit'}-${meta.id}`;
  const [otherMeta] = (await store([['HMGET', keyOf(p, other), 'meta']], { env }))[0] || [];
  if (otherMeta) {
    try {
      if (!isAdded(JSON.parse(otherMeta))) return { error: 'pending' };
    } catch {
      /* unreadable: ignored */
    }
  }
  if (!(await take(p, meta, '', env))) return { error: 'taken' };
  // One picture a request: the store takes about 1 MB a request
  for (const [field, value] of fields)
    await store([['HSET', keyOf(p, meta.key), field, value]], { env });
  return { id: meta.id, key: meta.key };
}

/** A new picture for a sticker in the game, made from its raw: { id, key } or { error }. */
async function submitEdit(body, { by, now, env }) {
  const s = inGame(String(body.edit));
  if (!s) return { error: 'gone' };
  const sticker = readPicture(body.sticker);
  if (!sticker) return { error: 'picture' };
  let pics;
  try {
    pics = await resave(null, sticker);
  } catch {
    return { error: 'picture' };
  }
  if (!pics.alpha) return { error: 'opaque' };
  const meta = {
    mode: 'edit',
    key: `edit-${s.id}`,
    id: s.id,
    name: s.name,
    rarity: s.rarity,
    by: clean(by, 40),
    at: now,
    status: 'waiting',
    size: [pics.width, pics.height],
    of: s.edited || 0,
  };
  return queue(meta, [['sticker', pics.stickerOut.toString('base64')]], env);
}

/** Alt art for a sticker in the game that has none yet: { id, key } or { error }. */
async function submitAlt(body, { by, now, env }) {
  const s = inGame(String(body.alt));
  if (!s || s.image === false) return { error: 'gone' };
  if (s.alt) return { error: 'has_alt' };
  const raw = readPicture(body.raw);
  const sticker = readPicture(body.sticker);
  if (!raw || !sticker) return { error: 'picture' };
  let pics;
  try {
    pics = await resave(raw, sticker);
  } catch {
    return { error: 'picture' };
  }
  if (!pics.alpha) return { error: 'opaque' };
  const meta = {
    mode: 'alt',
    key: `alt-${s.id}`,
    id: s.id,
    name: s.name,
    rarity: s.rarity,
    by: clean(by, 40),
    at: now,
    status: 'waiting',
    size: [pics.width, pics.height],
  };
  const p = lanternPrefix(env);
  if (!(await take(p, meta, '', env))) return { error: 'taken' };
  // One picture a request: the store takes about 1 MB a request
  await store([['HSET', keyOf(p, meta.key), 'raw', pics.rawOut.toString('base64')]], { env });
  await store([['HSET', keyOf(p, meta.key), 'sticker', pics.stickerOut.toString('base64')]], {
    env,
  });
  return { id: s.id, key: meta.key };
}

/**
 * A new picture for a sticker's alt art, remade from the alt's raw or from a new raw sent with
 * it (then that raw is kept too): { id, key } or { error }.
 */
async function submitAltEdit(body, { by, now, env }) {
  const s = inGame(String(body.altEdit));
  if (!s) return { error: 'gone' };
  if (!s.alt) return { error: 'no_alt' };
  const sticker = readPicture(body.sticker);
  const raw = body.raw ? readPicture(body.raw) : null;
  if (!sticker || (body.raw && !raw)) return { error: 'picture' };
  let pics;
  try {
    pics = await resave(raw, sticker);
  } catch {
    return { error: 'picture' };
  }
  if (!pics.alpha) return { error: 'opaque' };
  const meta = {
    mode: 'altedit',
    key: `altedit-${s.id}`,
    id: s.id,
    name: s.name,
    rarity: s.rarity,
    by: clean(by, 40),
    at: now,
    status: 'waiting',
    size: [pics.width, pics.height],
    of: s.altEdited || 0,
    ...(pics.rawOut ? { newRaw: true } : {}),
  };
  const p = lanternPrefix(env);
  if (!(await take(p, meta, '', env))) return { error: 'taken' };
  // One picture a request: the store takes about 1 MB a request
  if (pics.rawOut)
    await store([['HSET', keyOf(p, meta.key), 'raw', pics.rawOut.toString('base64')]], { env });
  await store([['HSET', keyOf(p, meta.key), 'sticker', pics.stickerOut.toString('base64')]], {
    env,
  });
  return { id: s.id, key: meta.key };
}

/** A Shiny's own picture for a sticker in the game (a first one, or a new one): { id, key } or { error }. */
async function submitShiny(body, { by, now, env }) {
  const s = inGame(String(body.shinyBase));
  if (!s || s.image === false) return { error: 'gone' };
  if (s.shinyFx) return { error: 'animated' };
  const raw = readPicture(body.raw);
  const sticker = readPicture(body.sticker);
  if (!raw || !sticker) return { error: 'picture' };
  let pics;
  try {
    pics = await resave(raw, sticker);
  } catch {
    return { error: 'picture' };
  }
  if (!pics.alpha) return { error: 'opaque' };
  const meta = {
    mode: 'shiny',
    key: `shiny-${s.id}`,
    id: s.id,
    name: s.name,
    rarity: s.rarity,
    by: clean(by, 40),
    at: now,
    status: 'waiting',
    size: [pics.width, pics.height],
    of: s.shinyBase || 0,
  };
  const p = lanternPrefix(env);
  if (!(await take(p, meta, '', env))) return { error: 'taken' };
  // One picture a request: the store takes about 1 MB a request
  await store([['HSET', keyOf(p, meta.key), 'raw', pics.rawOut.toString('base64')]], { env });
  await store([['HSET', keyOf(p, meta.key), 'sticker', pics.stickerOut.toString('base64')]], {
    env,
  });
  return { id: s.id, key: meta.key };
}

/** The last edit of a sticker taken back with the next update: { id, key } or { error }. */
export async function submitUndo(id, { by, now = Date.now(), env = process.env } = {}) {
  const s = inGame(String(id));
  if (!s) return { error: 'gone' };
  if (!s.edited) return { error: 'not_edited' };
  const meta = {
    mode: 'undo',
    key: `undo-${s.id}`,
    id: s.id,
    name: s.name,
    rarity: s.rarity,
    by: clean(by, 40),
    at: now,
    status: 'waiting',
    of: s.edited,
  };
  return queue(meta, [], env);
}

/** A Steward sends a new sticker: { id } or { error: code }. */
export async function submitSticker(body, { by, now = Date.now(), env = process.env } = {}) {
  if (body?.edit) return submitEdit(body, { by, now, env });
  if (body?.altEdit) return submitAltEdit(body, { by, now, env });
  if (body?.alt) return submitAlt(body, { by, now, env });
  if (body?.shinyBase) return submitShiny(body, { by, now, env });
  const { meta, pid, error } = checkMeta(body);
  if (error) return { error };
  const raw = readPicture(body.raw);
  const sticker = readPicture(body.sticker);
  if (!raw || !sticker) return { error: 'picture' };
  let pics;
  try {
    pics = await resave(raw, sticker);
  } catch {
    return { error: 'picture' };
  }
  if (!pics.alpha) return { error: 'opaque' };
  const p = lanternPrefix(env);
  const full = {
    ...meta,
    key: meta.id,
    by: clean(by, 40),
    at: now,
    status: 'waiting',
    size: [pics.width, pics.height],
  };
  if (!(await take(p, full, pid, env))) return { error: 'taken' };
  // One picture a request: the store takes about 1 MB a request
  await store([['HSET', keyOf(p, meta.id), 'raw', pics.rawOut.toString('base64')]], { env });
  await store([['HSET', keyOf(p, meta.id), 'sticker', pics.stickerOut.toString('base64')]], {
    env,
  });
  return { id: meta.id };
}

async function readMetas(env) {
  const p = lanternPrefix(env);
  const [ids] = await store([['SMEMBERS', `${p}new`]], { env });
  if (!ids?.length) return [];
  const rows = await store(
    ids.map((id) => ['HMGET', keyOf(p, id), 'meta', 'pid']),
    { env },
  );
  return ids
    .map((id, i) => {
      try {
        const meta = JSON.parse(rows[i]?.[0] || 'null');
        return meta ? { key: id, ...meta, hasId: Boolean(rows[i]?.[1]) } : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.at - b.at);
}

/**
 * Whether a request is in the game: a new sticker once it's listed, an edit once the sticker
 * is marked with it, an undo once the sticker no longer is with the edit it took back, alt art
 * once the sticker has some.
 */
const isAdded = (m) => {
  const s = inGame(m.id);
  if (m.mode === 'edit') return Boolean(s) && s.edited === m.at;
  if (m.mode === 'undo') return Boolean(s) && s.edited !== m.of;
  if (m.mode === 'alt') return Boolean(s?.alt);
  if (m.mode === 'altedit') return Boolean(s) && s.altEdited === m.at;
  if (m.mode === 'shiny') return Boolean(s) && s.shinyBase === m.at;
  return Boolean(s);
};

/** Every sticker sent, oldest first; `added` once it's in the game (never the player's ID). */
export async function listNew({ env = process.env } = {}) {
  return (await readMetas(env)).map((m) => ({ ...m, added: isAdded(m) }));
}

/** One of its pictures, as a Buffer (webp), or null. */
export async function newPicture(id, which, { env = process.env } = {}) {
  if (!['raw', 'sticker'].includes(which) || !KEY_RE.test(String(id))) return null;
  const [b64] = await store([['HGET', keyOf(lanternPrefix(env), id), which]], { env });
  return b64 ? Buffer.from(b64, 'base64') : null;
}

/**
 * A Steward approves (it joins the queue for the next update; the player's ID, if given, goes
 * into `uids` so the rarity job follows them from the start) or rejects it (gone).
 */
export async function reviewSticker(id, approve, { by, now = Date.now(), env = process.env } = {}) {
  if (!KEY_RE.test(String(id))) return { error: 'gone' };
  const p = lanternPrefix(env);
  for (let i = 0; i < TRIES; i++) {
    const [metaJson] = (await store([['HMGET', keyOf(p, id), 'meta']], { env }))[0] || [];
    if (!metaJson) return { error: 'gone' };
    if (!approve) return removeSticker(id, { env });
    const meta = {
      ...JSON.parse(metaJson),
      status: 'approved',
      approvedBy: clean(by, 40),
      approvedAt: now,
    };
    const [saved] = await store(
      [
        [
          'EVAL',
          SAVE_SCRIPT,
          2,
          keyOf(p, id),
          `${p}uids`,
          metaJson,
          JSON.stringify(meta),
          id,
          '',
          // (an undo has no picture of its own: the sticker's kept original comes back)
          meta.mode === 'undo' ? 'approve-undo' : 'approve',
          '1',
        ],
      ],
      { env },
    );
    // (its pictures never arrived: not something the update could add)
    if (Number(saved) === -1) return { error: 'picture' };
    if (Number(saved) === 1) {
      // An undo approved: the edit it takes back leaves the list, or it would count as
      // "approved, not in the game" once the undo is in, and be applied again
      if (meta.mode === 'undo') {
        const edit = `edit-${meta.id}`;
        const [[was]] = await store([['HMGET', keyOf(p, edit), 'meta']], { env });
        try {
          if (was && JSON.parse(was).at === meta.of) await removeSticker(edit, { env });
        } catch {
          // (an unreadable row: left as it is)
        }
      }
      return { id, status: 'approved' };
    }
  }
  return { error: 'gone' };
}

/**
 * A Steward changes a sent sticker's details before it's in the game (owner, 2026-12-20: "can
 * the submitted stickers be editable, so I can alter rarities"): its name, who it is, rank,
 * rarity and player ID; the id and pictures stay. A player ID left blank keeps the one kept;
 * an approved one's ID is written to `uids` again. { id } or { error: code }.
 */
export async function updateMeta(key, body, { by, now = Date.now(), env = process.env } = {}) {
  if (!/^[a-z0-9]{2,24}$/.test(String(key))) return { error: 'gone' };
  const p = lanternPrefix(env);
  for (let i = 0; i < TRIES; i++) {
    const [metaJson, kept] =
      (await store([['HMGET', keyOf(p, key), 'meta', 'pid']], { env }))[0] || [];
    if (!metaJson) return { error: 'gone' };
    const old = JSON.parse(metaJson);
    if (old.mode || inGame(key)) return { error: 'gone' };
    const { meta, pid, error } = checkMeta({ ...body, id: key }, { hasPid: Boolean(kept) });
    if (error) return { error };
    const keep = ['key', 'by', 'at', 'status', 'size', 'approvedBy', 'approvedAt'];
    const full = {
      ...meta,
      ...Object.fromEntries(keep.filter((k) => k in old).map((k) => [k, old[k]])),
    };
    full.changedBy = clean(by, 40);
    full.changedAt = now;
    const newPid = pid || kept || '';
    // A player's details without an ID kept don't keep one; odds & ends and heroes never do
    const savePid = noPlayer(meta.kind) ? '' : newPid;
    const [saved] = await store(
      [
        [
          'EVAL',
          SAVE_SCRIPT,
          2,
          keyOf(p, key),
          `${p}uids`,
          metaJson,
          JSON.stringify(full),
          key,
          savePid || '-',
          'update',
          full.status === 'approved' ? '1' : '0',
        ],
      ],
      { env },
    );
    if (Number(saved) === 1) return { id: key };
  }
  return { error: 'gone' };
}

/** Takes one off the list; a player's ID written for a sticker never added is taken back. */
export async function removeSticker(id, { env = process.env } = {}) {
  if (!KEY_RE.test(String(id))) return { error: 'gone' };
  const p = lanternPrefix(env);
  // (An edit's or undo's key isn't a sticker's: no player ID to take back)
  const keep = inGame(id) || id.includes('-');
  await store(
    [['DEL', keyOf(p, id)], ['SREM', `${p}new`, id], ...(keep ? [] : [['HDEL', `${p}uids`, id]])],
    { env },
  );
  return { id, removed: true };
}

/**
 * The approved queue, for the update (`_scripts/add_stickers.py`): each sticker's details (no
 * player ID) and its two pictures (base64 webp). Ones already in the game are left out.
 */
export async function approvedQueue({ env = process.env } = {}) {
  const out = [];
  for (let from = 0; from !== null; ) {
    const part = await approvedPart(from, { env });
    out.push(...part.stickers);
    from = part.next;
  }
  return out;
}

/** The most one answer's pictures may weigh, as text (the host's answers stop at 4.5 MB). */
export const PART_CHARS = 3_000_000;

/**
 * A part of the approved queue, from its `from`th sticker: as many as fit in one answer (one at
 * least), and where the next part starts (`next`, null at the end). 2026-12-24: the whole queue
 * went in one answer, which passed the host's limit at about 14 stickers.
 */
export async function approvedPart(from = 0, { env = process.env, max = PART_CHARS } = {}) {
  const p = lanternPrefix(env);
  const all = await listNew({ env });
  // (not an edit that an undo in the list took back: once that undo is in the game the edit
  // no longer counts as added, and it used to be queued, and applied, again)
  const undone = (m) =>
    m.mode === 'edit' && all.some((u) => u.mode === 'undo' && u.id === m.id && u.of === m.at);
  const ready = all.filter((m) => m.status === 'approved' && !m.added && !undone(m));
  const start = Math.max(0, Math.floor(Number(from)) || 0);
  const stickers = [];
  let size = 0;
  let i = start;
  for (; i < ready.length; i++) {
    const m = ready[i];
    const [[raw, sticker]] = await store([['HMGET', keyOf(p, m.key), 'raw', 'sticker']], { env });
    const weight = (raw || '').length + (sticker || '').length;
    if (stickers.length && size + weight > max) break;
    size += weight;
    const { hasId, by, approvedBy, ...details } = m;
    stickers.push({ ...details, raw: raw || '', sticker: sticker || '' });
  }
  return { stickers, next: i < ready.length ? i : null };
}

/**
 * Handles it (Stewards only; owner, 2026-12-18: the approved queue too, downloaded from the
 * card as a file for the update, so nothing here is public): sends the answer.
 */
export async function handleNewSticker(req, res, { verify, isSteward, env = process.env }) {
  res.setHeader('Cache-Control', 'no-store');
  const what = String(req.query?.new_sticker || '');
  try {
    const auth = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
    const session = auth ? verify(auth) : null;
    if (!session) return res.status(401).json({ error: 'login', code: 'login_required' });
    if (!isSteward(session.uid)) return res.status(403).json({ error: 'stewards_only' });
    // (never the Discord ID in the name's place: it's kept on the sticker and shown)
    const by = session.name || 'Steward';
    if (req.method === 'GET') {
      if (what === 'approved') {
        // (`from`: in parts, as the card asks; without it the whole queue, as before)
        if (req.query.from !== undefined)
          return res.status(200).json(await approvedPart(req.query.from, { env }));
        return res.status(200).json({ stickers: await approvedQueue({ env }) });
      }
      if (what === 'list') return res.status(200).json({ stickers: await listNew({ env }) });
      const pic = await newPicture(what, String(req.query.file || 'sticker'), { env });
      if (!pic) return res.status(404).json({ error: 'gone' });
      res.setHeader('Content-Type', 'image/webp');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).send(pic);
    }
    const body = req.body || {};
    const id = String(body.id || '');
    if (body.type === 'lantern_sticker_check') {
      // Claude's look at a sticker before it's sent (api/_sticker_review.js); nothing kept
      const { checkSticker } = await import('./_sticker_review.js');
      const out = await checkSticker(body, { env });
      return res.status(out.error ? 400 : 200).json(out);
    }
    if (body.type === 'lantern_sticker_hero') {
      // Which hero a picture shows, when its name matched none (api/_sticker_hero.js)
      const { findHero } = await import('./_sticker_hero.js');
      const out = await findHero(body, { env });
      return res.status(out.error ? 400 : 200).json(out);
    }
    const out =
      body.type === 'lantern_sticker'
        ? await submitSticker(body, { by, env })
        : body.type === 'lantern_sticker_review'
          ? await reviewSticker(id, Boolean(body.approve), { by, env })
          : body.type === 'lantern_sticker_remove'
            ? await removeSticker(id, { env })
            : body.type === 'lantern_sticker_undo'
              ? await submitUndo(id, { by, env })
              : body.type === 'lantern_sticker_meta'
                ? await updateMeta(id, body, { by, env })
                : { error: 'unknown' };
    return res.status(out.error ? 400 : 200).json(out);
  } catch (err) {
    console.error('New stickers failed:', err?.message);
    return res.status(500).json({ error: 'failed' });
  }
}
