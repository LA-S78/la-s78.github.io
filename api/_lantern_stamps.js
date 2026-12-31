// api/_lantern_stamps.js
// Keep the Lantern Lit's stamp book (owner, 2026-12-31): a stamp for being at the fire on a
// certain day. Stickers are luck and can come at any time; a stamp is earned by one stoke on its
// day, and never comes back. Helpers, not an endpoint.
//
//   - The year's stamps: KINDS, each on its own date, a new one each year (so First Stoke 2027 and
//     First Stoke 2028 are two stamps). From FIRST_YEAR on.
//   - The day: it's a stamp's date somewhere in the world for 50 hours (stampWindow). A page also
//     says what day it is for its player, and both must agree; a stoke in Discord counts all
//     through the window, as Discord doesn't say where its players are (owner, 2026-12-31).
//   - For keeping only: no coins, XP, ranking or trading. A missed one stays an empty space.
//   - The private answer to a stoke in Discord says nothing of it: anything that makes it taller
//     moves the sticker's Claim button (owner, 2026-12-30). Their album and profile there do.
//   - A player is told of a new stamp once (owner, 2026-12-31): with the stoke on the page that
//     earned it, else by the page when they next look at it, or privately in Discord after a press
//     of theirs while nothing is up for grabs (tellStamps, api/_bot_lantern.js).
//   - A stamp is given on its day even if its picture isn't made yet (PICTURES): it can't be
//     earned later, and the picture can come later.
//
// In the store:
//   p:<uid>      `st:<stamp>`: when they earned it (ms). Never taken away but by a wipe of everything
//                `stt:<stamp>`: '1' once they've been told of it (takeStamps)
//   stamps       hash { stamp: how many players have it }
//   stamps-past  set once the stokes made before the stamp book was there have been read (givePast)

import { store } from './_map_session.js';
import { lanternPrefix, playerKey } from './_lantern.js';
import { readStokes } from './_lantern_timing.js';

const HOUR = 3600 * 1000;
const FIRST_YEAR = 2027;
/** The stamps of a year, in order (month and day). `birthday`: the game's, begun 14 Dec 2026. */
export const KINDS = [
  { kind: 'first', on: '01-01' },
  { kind: 'spring', on: '03-20' },
  { kind: 'midsummer', on: '06-21' },
  { kind: 'halloween', on: '10-31' },
  { kind: 'birthday', on: '12-14' },
  { kind: 'christmas', on: '12-25' },
];
/** Those with a picture: images/lantern/stamps/<id>.webp (the book's), <id>-edge.webp (elsewhere). */
const PICTURES = new Set(['first-2027']);

/** A year's stamps: [{ id, kind, year, date: 'YYYY-MM-DD' }]. */
export const stampsOf = (year) =>
  year < FIRST_YEAR
    ? []
    : KINDS.map(({ kind, on }) => ({ id: `${kind}-${year}`, kind, year, date: `${year}-${on}` }));

/** While it's this date anywhere: from its start at UTC+14 to its end at UTC-12. */
export function stampWindow(date) {
  const start = Date.parse(`${date}T00:00:00Z`);
  return { from: start - 14 * HOUR, to: start + 36 * HOUR };
}

/**
 * The stamps a stoke earns now (pure). `day`: the date where the player is, from their page; ''
 * when it isn't known (Discord, or a page opened before the stamp book), which passes.
 */
export function stampsNow(now, day = '') {
  const year = new Date(now).getUTCFullYear();
  return [...stampsOf(year), ...stampsOf(year + 1)].filter(({ date }) => {
    const { from, to } = stampWindow(date);
    return now >= from && now < to && (!day || day === date);
  });
}

/** A day as a page sends it, or ''. */
export const readDay = (v) => (/^\d{4}-\d\d-\d\d$/.test(String(v || '')) ? String(v) : '');

// Given once, and counted (KEYS[1] the player, KEYS[2] the counts; ARGV the stamp, when). Only to
// a player there is. 1 when it's new to them.
const GIVE = `
if redis.call('EXISTS', KEYS[1]) == 0 then return 0 end
if redis.call('HSETNX', KEYS[1], 'st:' .. ARGV[1], ARGV[2]) == 0 then return 0 end
redis.call('HINCRBY', KEYS[2], ARGV[1], 1)
return 1`;
const giveCmd = (uid, id, at, env) => [
  'EVAL',
  GIVE,
  2,
  playerKey(uid, env),
  `${lanternPrefix(env)}stamps`,
  id,
  String(Math.round(at)),
];

/**
 * A stoke just made: its stamps given. Returns those new to the player (ids). Outside a stamp's
 * window the store is asked nothing. Never fails the stoke.
 */
export async function earnStamps(uid, { now = Date.now(), day = '', env = process.env } = {}) {
  const due = stampsNow(now, day);
  if (!due.length) return [];
  try {
    const got = await store(
      due.map(({ id }) => giveCmd(uid, id, now, env)),
      { env },
    );
    return due.filter((_, i) => Number(got[i]) === 1).map(({ id }) => id);
  } catch (err) {
    console.error('Lantern: a stamp was not given:', err.message);
    return [];
  }
}

// First Stoke 2027's window opened before the stamp book did (owner, 2026-12-31: handed out to
// everyone who stoked in it). The stokes come from the record of when players were playing
// (api/_lantern_timing.js, kept 14 days), which has no player's own date, so the whole window
// counts for them. Once; after PAST_UNTIL the record is gone, and nothing is asked.
const PAST = 'first-2027';
const PAST_UNTIL = Date.parse('2027-01-13T00:00:00Z');
let pastDone = false; // (this server's memory)

/** The stamps owed for stokes made before the stamp book: how many were given, or null. */
export async function givePast({ now = Date.now(), env = process.env } = {}) {
  const { from, to } = stampWindow('2027-01-01');
  if (pastDone || now < from || now >= PAST_UNTIL) return null;
  const prefix = lanternPrefix(env);
  const [done] = await store([['GET', `${prefix}stamps-past`]], { env });
  if (done) {
    pastDone = true;
    return null;
  }
  const first = new Map();
  for (const { uid, at } of await readStokes(prefix, { from, to: Math.min(to, now), env }))
    if (!first.has(uid) || at < first.get(uid)) first.set(uid, at);
  const all = [...first];
  let given = 0;
  // (marked done only at the end: run again after a failure, it gives nobody a second one)
  for (let i = 0; i < all.length; i += 50) {
    const got = await store(
      all.slice(i, i + 50).map(([uid, at]) => giveCmd(uid, PAST, at, env)),
      { env },
    );
    given += got.filter((x) => Number(x) === 1).length;
  }
  await store([['SET', `${prefix}stamps-past`, '1']], { env });
  pastDone = true;
  console.log(`Lantern: ${given} stamps given for the stokes before the stamp book`);
  return given;
}

// The stamps a player has but hasn't been told of (KEYS[1] the player).
const UNTOLD = `
local out = {}
local h = redis.call('HGETALL', KEYS[1])
local told = {}
for i = 1, #h, 2 do if string.sub(h[i], 1, 4) == 'stt:' then told[string.sub(h[i], 5)] = true end end
for i = 1, #h, 2 do
  if string.sub(h[i], 1, 3) == 'st:' and not told[string.sub(h[i], 4)] then
    out[#out + 1] = string.sub(h[i], 4)
  end
end
return out`;
export async function untoldStamps(uid, { env = process.env } = {}) {
  const [ids] = await store([['EVAL', UNTOLD, 1, playerKey(uid, env)]], { env });
  return ids || [];
}

// Told now, by whoever asks first (ARGV the stamps): only those they have. Returns those taken.
const TAKE = `
local out = {}
for _, id in ipairs(ARGV) do
  if redis.call('HEXISTS', KEYS[1], 'st:' .. id) == 1
    and redis.call('HSETNX', KEYS[1], 'stt:' .. id, '1') == 1 then out[#out + 1] = id end
end
return out`;
export async function takeStamps(uid, ids, { env = process.env } = {}) {
  const asked = (Array.isArray(ids) ? ids : [])
    .filter((id) => typeof id === 'string' && /^[a-z]+-\d{4}$/.test(id))
    .slice(0, 20);
  if (!asked.length) return [];
  const [got] = await store([['EVAL', TAKE, 1, playerKey(uid, env), ...asked]], { env });
  return got || [];
}
/** Not told after all (Discord didn't take it): they'll be told another time. */
export const giveBackStamps = (uid, ids, { env = process.env } = {}) =>
  store([['HDEL', playerKey(uid, env), ...ids.map((id) => `stt:${id}`)]], { env });

/** How many players have each stamp: { stamp: n }. */
export async function stampCounts({ env = process.env } = {}) {
  const [flat] = await store([['HGETALL', `${lanternPrefix(env)}stamps`]], { env });
  const out = {};
  for (let i = 0; i + 1 < (flat || []).length; i += 2) out[flat[i]] = Number(flat[i + 1]) || 0;
  return out;
}

/**
 * The stamp book for the page (pure): the years, this one first, next year's from December, then
 * those before. [{ year, stamps: [{ id, kind, date, to, at?, pic? }] }]; `to`: when it can no longer
 * be earned anywhere, `at`: when this player earned it, `fresh`: not told of it yet (`told`: those
 * they were). (The page knows the player's own date.)
 */
export function stampBook(mine, now, told = null) {
  // (New Year's stamp opens on 31 December for the first places to reach it)
  const year = new Date(now + 14 * HOUR).getUTCFullYear();
  const december = new Date(now).getUTCMonth() === 11 && new Date(now).getUTCFullYear() === year;
  const years = [year, ...(december ? [year + 1] : [])];
  for (let y = year - 1; y >= FIRST_YEAR; y -= 1) years.push(y);
  return years
    .map((y) => ({
      year: y,
      stamps: stampsOf(y).map(({ id, kind, date }) => ({
        id,
        kind,
        date,
        to: stampWindow(date).to,
        ...(mine?.[id] ? { at: mine[id] } : {}),
        ...(mine?.[id] && told && !told.includes(id) ? { fresh: true } : {}),
        // (its picture isn't given away before it's earned)
        ...(mine?.[id] && PICTURES.has(id) ? { pic: true } : {}),
      })),
    }))
    .filter((y) => y.stamps.length);
}

/** A stamp in Discord (its kind, year and picture's path, if it has one), or null. */
export function stampOf(id) {
  const [, kind, year] = /^([a-z]+)-(\d{4})$/.exec(id) || [];
  if (!KINDS.some((k) => k.kind === kind)) return null;
  return { id, kind, year, pic: PICTURES.has(id) ? `/images/lantern/stamps/${id}-edge.webp` : '' };
}

/** A player's stamps for the private and shared albums, newest first: [{ id, kind, year }]. */
export const heldStamps = (mine) =>
  Object.keys(mine || {})
    .map((id) => ({ id, at: mine[id], kind: id.replace(/-\d+$/, ''), year: id.match(/\d+$/)?.[0] }))
    .filter(({ kind, year }) => year && KINDS.some((k) => k.kind === kind))
    .sort((a, b) => b.at - a.at);
