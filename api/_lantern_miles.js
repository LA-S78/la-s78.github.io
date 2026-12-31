// api/_lantern_miles.js
// Keep the Lantern Lit's streak milestones (owner, 2026-12-30): a reward for everyone who kept
// the fire lit for 1, 2, 3 and 5 days, then at every further 5 days. Levels stop at 30 (29
// hours), and nothing marked a longer streak.
//
//   - The rewards: PRIZES (the Shiny sticker once a streak, at 5 days).
//   - Who: whoever stoked MILE_STOKES times or more since the milestone before it (or since the
//     fire was lit, for the first). Every stoke counts, also one that earns no rewards.
//   - Claimed by hand, so nobody is given a sticker they never heard of: from the card posted in
//     Discord, from their private album or profile there, or on the page's Fire tab.
//   - One waits at a time, until the next milestone is reached (this streak's or a later one's).
//     Milestones are a day apart at least, so everyone has a day to claim, wherever they live.
//   - The game's own message and the private answer to a stoke say nothing of it: anything that
//     makes them taller moves the sticker's Claim button (owner, 2026-12-30).
//
// In the store:
//   beacon     `sid`: the streak's own number (when it was lit; a rescued one keeps its own),
//              `mile`: the last milestone of the streaks before it ({ sid, day, at })
//   p:<uid>    `mile`: "<sid>:<day>=<stokes>,…", their stokes towards each milestone (the last
//              few), `mileGot`: the last few milestones claimed ("<sid>:<day>,…")
//   mile-card  hash { id, channel, message, n }: the card in Discord, and how many have claimed
//
// Helpers, not an endpoint.

import { noteEarned } from './_lantern_coins.js';
import { store } from './_map_session.js';
import { countCmds } from './_lantern_stats.js';
import {
  actOf,
  announceAct,
  currentStickers,
  fuelAt,
  lanternPrefix,
  playerKey,
  readBeacon,
  rollSticker,
  stickerXp,
  tellAchievements,
  whenCold,
} from './_lantern.js';

const DAY = 24 * 3600 * 1000;
/** The stokes a milestone asks for since the one before it. */
export const MILE_STOKES = 5;
const FIRST = [1, 2, 3, 5];
const EVERY = 5; // (days, after those)
const PRIZES = {
  1: { coins: 25 },
  2: { coins: 50 },
  3: { coins: 75, sticker: true },
  5: { coins: 100, sticker: true, shiny: true },
};
const LATER = { coins: 250, sticker: true };

/** A milestone's reward: { day, coins, sticker?, shiny? }. */
export const prizeOf = (day) => ({ day, ...(PRIZES[day] || LATER) });
/** The milestone after so many days. */
export const nextDay = (days) =>
  FIRST.find((d) => d > days) || (Math.floor(days / EVERY) + 1) * EVERY;
/** The last milestone in so many days, or 0. */
export const lastDay = (days) =>
  days >= EVERY ? Math.floor(days / EVERY) * EVERY : FIRST.findLast((d) => d <= days) || 0;

/** The four milestones the page shows: the first ones, then those from the last one reached. */
export const ladder = (day) =>
  (day >= EVERY ? [0, 1, 2, 3].map((i) => day + i * EVERY) : FIRST).map(prizeOf);

/** The streak's own number. (A fire lit before milestones has only when it was lit.) */
export const streakId = (b) => b?.sid || b?.litSince || 0;
const idOf = (m) => `${m.sid}:${m.day}`;

/**
 * The last milestone reached (pure): { id, sid, day, at }, this streak's, up to now or to when
 * the fire went cold, else the one kept from the streaks before; or null.
 */
export function mileReached(b, now) {
  const end = whenCold(b);
  if (b?.litSince && end) {
    const day = lastDay((Math.min(now, end) - b.litSince) / DAY);
    if (day) {
      const m = { sid: streakId(b), day, at: b.litSince + day * DAY };
      return { id: idOf(m), ...m };
    }
  }
  return b?.mile ? { id: idOf(b.mile), ...b.mile } : null;
}

/** What a new streak's beacon takes over (pure): its own number, and the last milestone. */
export function newStreak(b, now) {
  const last = mileReached(b, now);
  return { sid: now, mile: last ? { sid: last.sid, day: last.day, at: last.at } : null };
}

/** The milestone the fire burns towards (pure): { id, day, at }, or null while it's cold. */
export function mileNext(b, now) {
  if (!b?.litSince || fuelAt(b, now) <= 0) return null;
  const day = nextDay((now - b.litSince) / DAY);
  return { id: `${streakId(b)}:${day}`, day, at: b.litSince + day * DAY };
}

const KEEP = 5;
const readCounts = (text) =>
  new Map(
    String(text || '')
      .split(',')
      .filter(Boolean)
      .map((x) => x.split('='))
      .map(([id, n]) => [id, Number(n) || 0]),
  );

/**
 * A player's stokes with one more, towards the milestone the beacon burns towards after it
 * (pure): the text for their record. The one that can be claimed is never let go for newer ones.
 */
export function countStoke(text, b, now) {
  const next = mileNext(b, now);
  if (!next) return String(text || '');
  const counts = readCounts(text);
  const n = (counts.get(next.id) || 0) + 1;
  counts.delete(next.id); // (put last: the newest)
  counts.set(next.id, n);
  const due = mileReached(b, now)?.id;
  for (const id of [...counts.keys()]) {
    if (counts.size <= KEEP) break;
    if (id !== due && id !== next.id) counts.delete(id);
  }
  return [...counts].map(([id, c]) => `${id}=${c}`).join(',');
}

/**
 * Where a player (readPlayer) stands (pure): { stokes: theirs towards the next milestone, ready:
 * the reward they can claim ({ id, day, coins, sticker?, shiny? }) or null }.
 */
export function mileFor(b, player, now) {
  const counts = readCounts(player?.mile);
  const next = mileNext(b, now);
  const last = mileReached(b, now);
  const ready =
    last &&
    (counts.get(last.id) || 0) >= MILE_STOKES &&
    !String(player?.mileGot || '')
      .split(',')
      .includes(last.id);
  return {
    stokes: next ? counts.get(next.id) || 0 : 0,
    ready: ready ? { id: last.id, ...prizeOf(last.day) } : null,
  };
}

/** The Fire tab's milestones for a player: no IDs of anyone's, only the streak's days. */
export function milesView(b, player, now) {
  const next = mileNext(b, now);
  // (a cold fire starts again: none of its days are ticked)
  const day = next ? lastDay((now - b.litSince) / DAY) : 0;
  return {
    need: MILE_STOKES,
    day,
    next: next ? { day: next.day, at: next.at } : null,
    from: next ? b.litSince + day * DAY : 0,
    ladder: ladder(day),
    ...mileFor(b, player, now),
  };
}

// A claim, all in one: only once a milestone, and the coins and the sticker with it, so two
// presses at once can't both be paid. KEYS: the player, the card. ARGV: the milestone, the coins,
// the sticker ('' for none), '1' if Shiny, their name, how many claims to remember. { 1, coins
// now, copies now, how many have claimed it (counted before its card is posted, too) }, or { 0 }: claimed already.
const CLAIM_MILE = `
local got = redis.call('HGET', KEYS[1], 'mileGot') or ''
if string.find(',' .. got .. ',', ',' .. ARGV[1] .. ',', 1, true) then return { 0 } end
local list = { ARGV[1] }
for id in string.gmatch(got, '[^,]+') do
  if #list < tonumber(ARGV[6]) then list[#list + 1] = id end
end
redis.call('HSET', KEYS[1], 'mileGot', table.concat(list, ','), 'name', ARGV[5])
local coins = redis.call('HINCRBY', KEYS[1], 'coins', ARGV[2])
local copies = 0
if ARGV[3] ~= '' then
  copies = redis.call('HINCRBY', KEYS[1], 'c:' .. ARGV[3], 1)
  if ARGV[4] == '1' then redis.call('HINCRBY', KEYS[1], 's:' .. ARGV[3], 1) end
end
if redis.call('HGET', KEYS[2], 'id') ~= ARGV[1] then
  redis.call('DEL', KEYS[2])
  redis.call('HSET', KEYS[2], 'id', ARGV[1])
end
return { 1, coins, copies, redis.call('HINCRBY', KEYS[2], 'n', 1) }`;

const cardKey = (env) => `${lanternPrefix(env)}mile-card`;

/**
 * A player claims a milestone (`id`: the one their button was for; '' : whichever waits).
 * { result: 'over' } (another has been reached since, or there's none), { result: 'already' },
 * { result: 'few', day, n, need } (too few stokes), or { result: 'ok', day, coins, coinsTotal,
 * sticker, rarity, shiny, duplicate, xp, xpTotal, achieved, claims }.
 */
export async function claimMile({
  uid,
  name,
  avatar = '',
  tab = '',
  id = '',
  now = Date.now(),
  rand = Math.random,
  env = process.env,
}) {
  const key = playerKey(uid, env);
  const [{ beacon }, [mine], stickers] = await Promise.all([
    readBeacon({ env }),
    store([['HMGET', key, 'mile', 'mileGot']], { env }),
    currentStickers({ env }),
  ]);
  const last = mileReached(beacon, now);
  if (!last || (id && id !== last.id)) return { result: 'over' };
  const player = { mile: mine?.[0], mileGot: mine?.[1] };
  const { ready } = mileFor(beacon, player, now);
  if (!ready) {
    if (
      String(player.mileGot || '')
        .split(',')
        .includes(last.id)
    )
      return { result: 'already' };
    const n = readCounts(player.mile).get(last.id) || 0;
    return { result: 'few', day: last.day, n, need: MILE_STOKES };
  }
  const sticker = ready.sticker ? rollSticker(rand, stickers) : null;
  const shiny = Boolean(sticker && ready.shiny);
  const [[ok, coinsTotal, copies, claims]] = await store(
    [
      [
        'EVAL',
        CLAIM_MILE,
        2,
        key,
        cardKey(env),
        last.id,
        ready.coins,
        sticker?.id || '',
        shiny ? '1' : '0',
        String(name).slice(0, 60),
        KEEP,
      ],
    ],
    { env },
  );
  if (Number(ok) !== 1) return { result: 'already' };
  await noteEarned('mile', ready.coins, { now, env });
  await announceAct(actOf('mile', { uid, name, avatar, tab }), { env });
  const out = {
    result: 'ok',
    day: ready.day,
    coins: ready.coins,
    coinsTotal: Number(coinsTotal),
    claims: Number(claims) || 0,
    achieved: [],
  };
  if (!sticker) return out;
  const duplicate = Number(copies) > 1;
  const xp = stickerXp(sticker.rarity, { shiny, duplicate });
  const p = lanternPrefix(env);
  const [xpTotal] = await store(
    [
      ['HINCRBY', key, 'xp', xp],
      ...countCmds(p, uid, 'stickers', 1, now),
      ...(shiny ? countCmds(p, uid, 'shiny', 1, now) : []),
    ],
    { env },
  );
  const achieved = await tellAchievements(uid, { check: !duplicate || shiny, env });
  return {
    ...out,
    sticker,
    rarity: sticker.rarity,
    shiny,
    duplicate,
    xp,
    xpTotal: Number(xpTotal),
    achieved,
  };
}

/** The card in Discord: { id, channel, message, n }, or null. */
export async function readMileCard({ env = process.env } = {}) {
  const [v] = await store([['HMGET', cardKey(env), 'id', 'channel', 'message', 'n']], { env });
  return v?.[0] ? { id: v[0], channel: v[1], message: v[2], n: Number(v[3]) || 0 } : null;
}

// The card's place, its count kept if it's this milestone's (ARGV: the milestone, the channel,
// the message). Answers how many have claimed.
const PLACE_CARD = `
if redis.call('HGET', KEYS[1], 'id') ~= ARGV[1] then redis.call('DEL', KEYS[1]) end
redis.call('HSET', KEYS[1], 'id', ARGV[1], 'channel', ARGV[2], 'message', ARGV[3])
return tonumber(redis.call('HGET', KEYS[1], 'n') or '0')`;

/** Where a milestone's card went, for its count of claims. Returns that count. */
export async function placeMileCard({ id, channel, message }, { env = process.env } = {}) {
  const [n] = await store([['EVAL', PLACE_CARD, 1, cardKey(env), id, channel, message]], { env });
  return Number(n) || 0;
}
