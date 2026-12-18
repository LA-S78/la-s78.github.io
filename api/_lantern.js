// api/_lantern.js
// Keep the Lantern Lit (owner, 2026-12-14; docs/LANTERN-PLAN.md): WLO keeps a beacon lit
// together. Its rules, and its state in the store (Upstash Redis, as the planning board).
//
// The rules, as agreed with the owner (the shared cooldown: 2026-12-14, after L3):
//   - One cooldown for everyone: after a stoke, nobody can stoke until it's over (1 minute at
//     level 1, about ×1.1 a level, 15 minutes at level 30, the top; owner, 2026-12-16: it was
//     4 hours, which reached the tree game's 13 minutes in days), and then the first to press
//     gets it. Nobody stokes twice in a row: the next stoke must be someone else's. A cold
//     beacon can be
//     relit by anyone, at any time (else one player could leave it stuck).
//   - The beacon has a level, raised by stokes: level n → n+1 takes 3 × (2n + 3) stokes, up to
//     30 (×3 since 2026-12-16, so about a month to the top, as the tree's pace).
//   - Its oil goes from full to cold in 20 cooldowns, and never in less than 12 hours (so it
//     can last a night). A stoke adds 12% (a relight 40%), so a
//     stoke every other cooldown still gains a little, and every cooldown fills it in ~9.
//   - A sticker may also fall on its own: 30% at each 5-minute check while the fire burns
//     (owner, 2026-12-16), if none is waiting.
//   - A stoke may shake loose a sticker: 15%, rising with the cooldown (50% at a 4-hour one,
//     which no level has now: rewards keep their old scale, so the same wait pays the same). One drop
//     waits at a time; the first to claim it keeps it.
//   - Shiny: 5%, or 10% while the oil is at 90% or more.
//   - XP: stoking 5 to 40 (more as the cooldown grows), a relight 25 or a stoke's if more;
//     stickers by rarity (Common 10 … Relic 165), Shiny ×2, a duplicate half.
//   - Players' levels: level n → n+1 takes 100 + 50 × (n − 1) XP.
//   - Coins (step S3, owner, 2026-12-15): a stoke 2, a relight 3, a spark caught 3. Spent on
//     a reroll (owner, 2026-12-15): one spare copy of its kind (two plain copies to trade a
//     plain one, two Shiny to trade a Shiny: the last of each kind is kept, owner, 2026-12-17)
//     and REROLL_COST[its rarity] coins
//     for another sticker of the same rarity (today's), any but the one traded: it can be one
//     the player has already, so it's a gamble. A Shiny copy traded gives a Shiny sticker; a
//     plain one has a drop's 5% chance.
//   - Rarity follows might (owner): once a day the set is ranked by the players' might in
//     the tracker (matched by name): the top 10% Relic, then 15% Epic, 25% Rare, 25% Uncommon,
//     the rest Common (api/_lantern_rarity.js). A drop keeps the rarity it fell with, and a
//     claimed sticker keeps the XP it gave; albums show today's rarity.
// The oil isn't burned by a timer: it's worked out from when it was last measured, whenever
// someone looks (as the board's turns).
//
// Store keys (ln:<live|dev|local>:…, apart from the board's ms:…):
//   beacon     JSON { fuel, at, level, stokes, next, litSince, last: { uid, name, at }, drop:
//              { sticker, rarity, shiny, at }, lastClaim }; `next`: when the cooldown ends.
//              Changed only through a compare-and-set script, so two stokes or claims at once
//              can't both win
//   rarity     JSON { at, rarity: { sticker: rarity }, might: { sticker: might } }: today's
//   p:<uid>    a player's hash: xp, name, c:<sticker> (how many), s:<sticker> (how many Shiny),
//              stokes, relights (how many of each, since 2026-12-14: the profile card), coins
//   post       JSON { channel, message }: the game's message in Discord
//   rarity-job set while the rarities are being worked out (an hour at most)
//   uids       hash { sticker: player's in-game ID }, learnt by the rarity job (private: never
//              in the repo or sent to a page); kept by every wipe
//   copied     set for a day once today's copy of the albums is in the Gist (step L3)
//
// The albums are copied to the Gist once a day (lantern-albums.json: the latest copy and the
// one before it), by the first 5-minute check (api/calendar.js) of the day, so players'
// collections survive the store.

import SEASONS from './_seasons_data.js';
import { STICKERS } from './_lantern_stickers.js';
import { memoOn, store } from './_map_session.js';
import { countCmds, countSnatch, statOfKey } from './_lantern_stats.js';
import { getWaitUntil } from './_after_response.js';
import { lanternChannel, publishBoard, pushConfig } from './_board_push.js';
import {
  BELLOWS_STEP,
  LUCKY_STEP,
  RESERVE_STEP,
  boostOf,
  boosted,
  hearthNow,
} from './_lantern_shop.js';
import { flameOf } from './_lantern_flames.js';

const MIN = 60 * 1000;
export const MAX_COOLDOWN = 15 * MIN;
/** The wait that rewards are measured against (drops and stoke XP): the old 4-hour top. */
const REWARD_SCALE = 4 * 60 * MIN;
/** The shortest time from full to cold, however short the cooldown. */
const MIN_BURN = 12 * 60 * MIN;
/** Stokes per level, against the first rules (level n → n+1 took 2n + 3). */
const LEVEL_PACE = 3;
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'relic'];
const RARITY_WEIGHT = { common: 50, uncommon: 25, rare: 15, epic: 7, relic: 3 };
const RARITY_XP = { common: 10, uncommon: 20, rare: 35, epic: 70, relic: 165 };
export const STOKE_FUEL = 12;
export const RELIGHT_FUEL = 40;
const BURN_COOLDOWNS = 20;
export const ROARING = 90;
/** Coins earned (step S3): a stoke, a relight, a spark caught in a round. */
export const COINS = { stoke: 3, relight: 4, spark: 4 };
/** What a reroll costs, in coins, by the traded sticker's rarity (today's). */
export const REROLL_COST = { common: 15, uncommon: 25, rare: 40, epic: 60, relic: 100 };
/** A rerolled sticker's chance of being Shiny (a drop's, with the beacon below roaring). */
const REROLL_SHINY = 0.05;

/** The beacon's top level (owner, 2026-12-14: was 15, where the cooldown stopped growing). */
export const MAX_LEVEL = 30;

/**
 * The cooldown between stokes (anyone's) at a beacon level (ms): 1 minute at level 1, 15
 * minutes at level 30 (the top), growing by the same factor (~1.1) each level between.
 */
export const cooldownMs = (level) =>
  Math.round(
    MIN * (MAX_COOLDOWN / MIN) ** ((Math.min(MAX_LEVEL, Math.max(1, level)) - 1) / (MAX_LEVEL - 1)),
  );

/** Oil lost per ms at a level: full to cold in 20 cooldowns, and in 12 hours at the least. */
export const burnPerMs = (level) => 100 / Math.max(MIN_BURN, BURN_COOLDOWNS * cooldownMs(level));

/** A beacon's burn (per ms): its level's, slowed by the Hearth's Oil Reserve as of its last stoke. */
export const burnOf = (b) => burnPerMs(b.level) * (1 - RESERVE_STEP * (Number(b.reserve) || 0));

/** Stokes needed in all to reach a level (level n → n+1 takes 3 × (2n + 3)). */
export const stokesFor = (level) =>
  LEVEL_PACE * (Math.max(1, level) - 1) * (Math.max(1, level) + 3);

/** The beacon's level after this many stokes in all. */
export function beaconLevel(stokes) {
  let level = 1;
  while (level < MAX_LEVEL && stokesFor(level + 1) <= stokes) level += 1;
  return level;
}

/** How much of 4 hours this level's cooldown is (drops and stoke XP follow it). */
const share = (level) => cooldownMs(level) / REWARD_SCALE;
// Doubled for a day on 2026-12-16, then back (owner: "revert … back to 15%").
export const dropChance = (level) => Math.max(0.15, 0.5 * share(level));
export const stokeXp = (level) => Math.max(5, Math.round(40 * share(level)));
export const RELIGHT_XP = 25;
/** The chance of a sticker falling on its own at each 5-minute check (owner, 2026-12-16). */
export const WILD_DROP = 0.3;

/** XP for a sticker claimed: by rarity, Shiny ×2, a duplicate half. */
export function stickerXp(rarity, { shiny = false, duplicate = false } = {}) {
  let xp = RARITY_XP[rarity] || RARITY_XP.common;
  if (shiny) xp *= 2;
  if (duplicate) xp = Math.round(xp / 2);
  return xp;
}

/** A player's level from their XP, and how far into it: { level, into, need }. */
export function playerLevel(xp) {
  let level = 1;
  let rest = Math.max(0, Number(xp) || 0);
  for (;;) {
    const need = 100 + 50 * (level - 1);
    if (rest < need) return { level, into: rest, need };
    rest -= need;
    level += 1;
  }
}

/** A new beacon: cold, level 1. */
export const newBeacon = () => ({
  fuel: 0,
  at: 0,
  level: 1,
  stokes: 0,
  next: 0,
  litSince: null,
  last: null,
  drop: null,
  lastClaim: null,
});

/** The oil now (it burns down from when it was last measured). */
export function fuelAt(b, now) {
  if (!b || !b.fuel) return 0;
  return Math.max(0, b.fuel - Math.max(0, now - b.at) * burnOf(b));
}

/** When the beacon goes cold, burning as it is (ms), or null if it's cold already. */
export function coldAt(b, now) {
  const fuel = fuelAt(b, now);
  return fuel > 0 ? now + fuel / burnOf(b) : null;
}

/** roaring (90%+), steady (40%+), smoldering, or cold. */
export function beaconState(fuel) {
  if (fuel <= 0) return 'cold';
  if (fuel < 40) return 'smoldering';
  if (fuel < ROARING) return 'steady';
  return 'roaring';
}

/** A sticker by rarity, among the rarities the set has (their odds kept in proportion). */
export function rollSticker(rand = Math.random, stickers = STICKERS) {
  const present = RARITIES.filter((r) => stickers.some((s) => s.rarity === r));
  const total = present.reduce((n, r) => n + RARITY_WEIGHT[r], 0);
  let roll = rand() * total;
  let rarity = present[present.length - 1];
  for (const r of present) {
    roll -= RARITY_WEIGHT[r];
    if (roll < 0) {
      rarity = r;
      break;
    }
  }
  const pool = stickers.filter((s) => s.rarity === rarity);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

/**
 * Whether `uid` may stoke now: null if so, else { wait: 'cooldown' | 'twice', until } (until:
 * when the cooldown ends; for 'twice', someone else must stoke first).
 */
export function mayStoke(b0, uid, now) {
  const b = { ...newBeacon(), ...(b0 || {}) };
  if (fuelAt(b, now) <= 0) return null; // a cold beacon: anyone may relight it
  if (b.next && now < b.next) return { wait: 'cooldown', until: b.next };
  if (uid && b.last?.uid === uid) return { wait: 'twice', until: b.next || 0 };
  return null;
}

/**
 * A stoke (pure): the beacon after it, and what happened. `rand` gives numbers in [0, 1) for
 * the drop, the sticker and Shiny, in that order. `stickers`: with today's rarities.
 */
export function applyStoke(
  b0,
  { now, uid = '', name, rand = Math.random, stickers = STICKERS, hearth = {}, flame = '' },
) {
  const b = { ...newBeacon(), ...(b0 || {}) };
  const before = fuelAt(b, now);
  const relit = before <= 0;
  const levelBefore = b.level;
  // The Hearth's Bellows: a chance to flare, twice the oil (rolled only once they're built)
  const flared = !relit && hearth.bellows > 0 && rand() < BELLOWS_STEP * hearth.bellows;
  const fuel = relit ? RELIGHT_FUEL : Math.min(100, before + STOKE_FUEL * (flared ? 2 : 1));
  const stokes = b.stokes + 1;
  const level = beaconLevel(stokes);
  let drop = b.drop;
  let dropped = null;
  // The Wandering Trader's favour (the weekly goal reached) makes a drop likelier
  if (!drop && rand() < dropChance(levelBefore) + (hearth.favour || 0)) {
    drop = rollDrop({ rand, stickers, hearth, fuel, now });
    dropped = drop;
  }
  return {
    beacon: {
      ...b,
      fuel,
      at: now,
      level,
      stokes,
      next: now + cooldownMs(levelBefore),
      litSince: relit ? now : b.litSince || now,
      // The stoker's flame colour (api/_lantern_flames.js), the beacon's until the next stoke
      last: { uid, name, at: now, ...(flameOf(flame) ? { flame: flameOf(flame) } : {}) },
      drop,
      // The Oil Reserve burns from now on at the Hearth's level
      reserve: hearth.reserve || 0,
    },
    relit,
    flared,
    fuel,
    added: Math.round(fuel - before),
    levelUp: level > levelBefore ? level : 0,
    cooldown: cooldownMs(levelBefore),
    xp: relit ? Math.max(RELIGHT_XP, stokeXp(levelBefore)) : stokeXp(levelBefore),
    dropped,
  };
}

/** A sticker falling: which one (by rarity odds), and Shiny (more while roaring, the Hearth's luck). */
function rollDrop({ rand, stickers, hearth, fuel, now }) {
  const sticker = rollSticker(rand, stickers);
  const lucky = LUCKY_STEP * (hearth.lucky || 0);
  const shiny = rand() < (fuel >= ROARING ? 0.1 : 0.05) + lucky;
  return { sticker: sticker.id, rarity: sticker.rarity, shiny, at: now };
}

/**
 * A sticker falls on its own (owner, 2026-12-16): at each 5-minute check, a WILD_DROP chance
 * while the fire burns. Still one at a time: while one waits, the roll is wasted (on purpose).
 * Pure: the beacon with its new drop, or null when nothing falls.
 */
export function applyWildDrop(b0, { now, rand = Math.random, stickers = STICKERS, hearth = {} }) {
  const b = { ...newBeacon(), ...(b0 || {}) };
  if (b.drop) return null;
  const fuel = fuelAt(b, now);
  if (fuel <= 0) return null; // cold ash: nothing to flutter out of
  if (!(rand() < WILD_DROP + (hearth.favour || 0))) return null;
  return { ...b, drop: rollDrop({ rand, stickers, hearth, fuel, now }) };
}

/** A claim (pure): the beacon without its drop, or null when there's none to claim. */
export function applyClaim(b0, { now, name, uid = null }) {
  const b = { ...newBeacon(), ...(b0 || {}) };
  if (!b.drop) return null;
  const drop = b.drop;
  // The oil as it is now, so the beacon reads the same after (a claim isn't a stoke)
  const fuel = fuelAt(b, now);
  return {
    beacon: {
      ...b,
      fuel,
      at: now,
      drop: null,
      // (uid: for the leaderboard's snatches; the page and Discord show the name only)
      lastClaim: {
        name,
        ...(uid ? { uid: String(uid) } : {}),
        sticker: drop.sticker,
        shiny: drop.shiny,
        at: now,
      },
    },
    drop,
  };
}

// --- The store ---

/** The start of every key: the deployment, so the test site never touches live's game. */
export function lanternPrefix(env = process.env) {
  if (env.VERCEL_ENV === 'production') return 'ln:live:';
  if (env.VERCEL_ENV === 'preview') return 'ln:dev:';
  return 'ln:local:';
}

// Saves the beacon only if it's unchanged since it was read (KEYS[1], ARGV[1]: '' = none).
// 1: saved; 0: changed meanwhile (read again, and the cooldown checked again).
const SAVE_SCRIPT = `
local cur = redis.call('GET', KEYS[1])
if (cur or '') ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1`;

// Saves that meet another one try again after a short random pause, for up to this long (well
// within the 3 seconds Discord gives a button's answer)
const BUSY_MS = 1500;
const pause = () => new Promise((done) => setTimeout(done, 15 + Math.random() * 60));

const keys = (env, uid = '') => {
  const p = lanternPrefix(env);
  return {
    beacon: `${p}beacon`,
    player: `${p}p:${uid}`,
    post: `${p}post`,
    shown: `${p}shown`,
    theme: `${p}theme`,
    rarity: `${p}rarity`,
    hearth: `${p}hearth`,
  };
};
const flatHash = (list) => {
  const h = {};
  for (let i = 0; i + 1 < (list || []).length; i += 2) h[list[i]] = list[i + 1];
  return h;
};
const parse = (raw) => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

/** The beacon as stored (or a new one), with the raw text for a compare-and-set. */
/** A beacon with the level its stokes reach (never 0). */
const levelled = (b) => ({ ...b, level: beaconLevel(Number(b.stokes) || 0) });

export async function readBeacon({ env = process.env } = {}) {
  const k = keys(env);
  const [raw, hearth] = await store(
    [
      ['GET', k.beacon],
      ['HGETALL', k.hearth],
    ],
    { env },
  );
  return {
    raw: raw || '',
    // The level follows the stokes (since the slower pace of 2026-12-16, a stored level can
    // be above what its stokes reach now)
    beacon: levelled({ ...newBeacon(), ...(parse(raw) || {}) }),
    // The Hearth's levels (step S3b), for showing
    hearth: hearthNow(flatHash(hearth)),
  };
}

/**
 * The stickers with today's rarities and types (rank), and might where known, from a stored
 * `rarity` text.
 */
export function withRarities(raw, stickers = STICKERS) {
  const today = parse(raw);
  return stickers.map((s) => ({
    ...s,
    rarity: today?.rarity?.[s.id] || s.rarity,
    rank: today?.rank?.[s.id] || s.rank,
    ...(today?.might?.[s.id] ? { might: today.might[s.id] } : {}),
  }));
}

/** The rarity a drop fell with (a drop from before rarities followed might: the set file's). */
export const dropRarity = (drop) =>
  drop?.rarity || STICKERS.find((s) => s.id === drop?.sticker)?.rarity || 'common';

/** The stickers with today's rarities. */
export async function currentStickers({ env = process.env } = {}) {
  const [raw] = await store([['GET', keys(env).rarity]], { env });
  return withRarities(raw);
}

/**
 * The title a player's level earns (owner's idea from the tree bot's "Arborist"; the profile
 * card): its string key, bot_lantern.profile_title_<key>.
 */
export const TITLES = [
  [1, 'kindling'],
  [3, 'ember_tender'],
  [6, 'torchbearer'],
  [10, 'flamekeeper'],
  [15, 'beacon_warden'],
  [20, 'lantern_keeper'],
];
export const titleFor = (level) =>
  TITLES.reduce((got, [from, key]) => (level >= from ? key : got), TITLES[0][1]);

/** A player's XP, level and stickers: { xp, level, into, need, stickers: { id: { n, shiny } } }. */
export async function readPlayer(uid, { env = process.env } = {}) {
  const [flat] = await store([['HGETALL', keys(env, uid).player]], { env });
  const h = {};
  for (let i = 0; i + 1 < (flat || []).length; i += 2) h[flat[i]] = flat[i + 1];
  const stickers = {};
  for (const s of STICKERS) {
    const n = Number(h[`c:${s.id}`]) || 0;
    if (n) stickers[s.id] = { n, shiny: Number(h[`s:${s.id}`]) || 0 };
  }
  const xp = Number(h.xp) || 0;
  return {
    xp,
    ...playerLevel(xp),
    stickers,
    stokes: Number(h.stokes) || 0,
    relights: Number(h.relights) || 0,
    coins: Number(h.coins) || 0,
    // Their name in the game, for others turning their shared album
    name: h.name || '',
    // Their Discord picture (a cdn.discordapp.com address), for others turning their shared card
    avatar: h.avatar || '',
    // The shop (step S3b): coins given to the Hearth, and an Ember Market booster burning
    given: Number(h.given) || 0,
    boost: boostOf(h),
    // Titles (api/_lantern_titles.js): the one worn ('' = their level's) and those bought
    title: h.title || '',
    titles: String(h.titles || '')
      .split(',')
      .filter(Boolean),
    // Flame colours (api/_lantern_flames.js): the one worn ('' = gold) and those bought
    flame: h.flame || '',
    flames: String(h.flames || '')
      .split(',')
      .filter(Boolean),
  };
}

const AVATAR = /^https:\/\/cdn\.discordapp\.com\/[\w/.-]+\.png(\?size=\d+)?$/;

/**
 * Saves a player's Discord picture with their record, for their shared card (only someone
 * who has played: nobody gets a record from being looked at). A Discord address only.
 */
export async function saveAvatar(uid, url, { env = process.env } = {}) {
  if (!AVATAR.test(String(url || '')) || !/^\d{1,25}$/.test(String(uid))) return false;
  const [saved] = await store(
    [
      [
        'EVAL',
        "if redis.call('EXISTS', KEYS[1]) == 1 then redis.call('HSET', KEYS[1], 'avatar', ARGV[1]) return 1 end return 0",
        1,
        keys(env, uid).player,
        url,
      ],
    ],
    { env },
  );
  return Number(saved) === 1;
}

/**
 * Whether a player may trade a copy of a sticker held as `got` ({ n, shiny }): only a spare of
 * its kind (owner, 2026-12-17: "Only rerollable if 2+ of the same sticker and type are owned"),
 * so the last plain copy and the last Shiny are always kept.
 */
export const spare = (got, shiny) => {
  const s = Number(got?.shiny) || 0;
  return (shiny ? s : (Number(got?.n) || 0) - s) >= 2;
};

/**
 * What a player could reroll: [{ sticker, n, shiny, plain, cost, spare: { plain, shiny } }] for
 * each sticker with a spare copy of either kind (spare) whose rarity (today's) has another
 * sticker, in the set's order. `plain`: plain copies (n − shiny).
 */
export const duplicates = (player, stickers = STICKERS) =>
  stickers
    .filter((s) => spare(player.stickers[s.id], false) || spare(player.stickers[s.id], true))
    .filter((s) => stickers.some((o) => o.id !== s.id && o.rarity === s.rarity))
    .map((s) => {
      const got = player.stickers[s.id];
      const { n, shiny } = got;
      return {
        sticker: s,
        n,
        shiny,
        plain: n - shiny,
        cost: REROLL_COST[s.rarity],
        spare: { plain: spare(got, false), shiny: spare(got, true) },
      };
    });

/** A reroll's new sticker (pure): any other of the traded one's rarity, at even odds. */
export function rerollSticker(rand, stickers, traded) {
  const old = stickers.find((s) => s.id === traded);
  const pool = stickers.filter((s) => s.id !== traded && s.rarity === old?.rarity);
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))] : null;
}

// Takes the cost and one spare copy of its kind, if the player still has both (KEYS[1] the
// player; ARGV: sticker id, cost, 1 to trade a Shiny copy): two Shiny copies for a Shiny trade,
// two plain ones for a plain trade (spare). 1: done; 0: too few coins; -1: no such spare copy.
const REROLL_SCRIPT = `
local n = tonumber(redis.call('HGET', KEYS[1], 'c:' .. ARGV[1]) or '0')
local s = tonumber(redis.call('HGET', KEYS[1], 's:' .. ARGV[1]) or '0')
if ARGV[3] == '1' then
  if s < 2 then return -1 end
elseif n - s < 2 then return -1 end
local coins = tonumber(redis.call('HGET', KEYS[1], 'coins') or '0')
if coins < tonumber(ARGV[2]) then return 0 end
redis.call('HINCRBY', KEYS[1], 'coins', -tonumber(ARGV[2]))
redis.call('HINCRBY', KEYS[1], 'c:' .. ARGV[1], -1)
if ARGV[3] == '1' then redis.call('HINCRBY', KEYS[1], 's:' .. ARGV[1], -1) end
return 1`;

/**
 * A player trades one spare copy of its kind (a Shiny one if `shiny`; see spare) and its rarity's
 * REROLL_COST for another sticker of that rarity. Returns { result: 'poor', coins, cost } (too
 * few coins), { result: 'none' } (no such spare copy any more, or nothing to roll), or
 * { result: 'ok', traded, sticker, shiny, duplicate, xp, xpTotal, coins, cost } (coins: left).
 */
export async function reroll({
  uid,
  name,
  traded,
  shiny: tradeShiny = false,
  rand = Math.random,
  env = process.env,
}) {
  const k = keys(env, uid);
  const stickers = await currentStickers({ env });
  const old = stickers.find((s) => s.id === traded);
  if (!old || !rerollSticker(() => 0, stickers, traded)) return { result: 'none' };
  const cost = REROLL_COST[old.rarity] ?? REROLL_COST.common;
  const [done, coinsNow] = await store(
    [
      ['EVAL', REROLL_SCRIPT, 1, k.player, String(traded), cost, tradeShiny ? '1' : '0'],
      ['HGET', k.player, 'coins'],
    ],
    { env },
  );
  if (Number(done) === 0) return { result: 'poor', coins: Number(coinsNow) || 0, cost };
  if (Number(done) !== 1) return { result: 'none' };
  const sticker = rerollSticker(rand, stickers, traded);
  // A Shiny traded stays Shiny; a plain copy has a drop's chance
  const shiny = tradeShiny || rand() < REROLL_SHINY;
  const [count, mine] = await store(
    [
      ['HINCRBY', k.player, `c:${sticker.id}`, 1],
      ['HMGET', k.player, 'boost', 'boostUntil'],
    ],
    { env },
  );
  const duplicate = Number(count) > 1;
  const boost = boostOf({ boost: mine?.[0], boostUntil: mine?.[1] });
  const xp = boosted(stickerXp(sticker.rarity, { shiny, duplicate }), boost);
  const cmds = [
    ['HINCRBY', k.player, 'xp', xp],
    ['HSET', k.player, 'name', String(name).slice(0, 60)],
  ];
  if (shiny) cmds.push(['HINCRBY', k.player, `s:${sticker.id}`, 1]);
  const [xpTotal] = await store(cmds, { env });
  return {
    result: 'ok',
    traded: old,
    sticker,
    shiny,
    duplicate,
    xp,
    xpTotal: Number(xpTotal),
    coins: Number(coinsNow) || 0,
    cost,
    boost,
  };
}

/**
 * Where a player stands in WLO by XP (the profile card): { place, of }. Ties share a place;
 * players with no XP aren't counted. One scan of the players and one read each (WLO is ~100);
 * on Vercel the others' XP is kept for XP_PLACE_MS by each server (owner, 2026-12-17: the free
 * store's monthly commands), the player's own read fresh every time.
 */
const XP_PLACE_MS = 2 * 60 * 1000;
const xpSeen = new Map(); // prefix -> { at, xp: { key: xp } }
export async function xpPlace(uid, { env = process.env, now = Date.now() } = {}) {
  const p = lanternPrefix(env);
  const me = `${p}p:${uid}`;
  const seen = memoOn(env) ? xpSeen.get(p) : null;
  if (seen && now - seen.at < XP_PLACE_MS) {
    const [raw] = await store([['HGET', me, 'xp']], { env });
    const xp = { ...seen.xp, [me]: Number(raw) || 0 };
    return placeAmong(Object.values(xp), xp[me]);
  }
  const found = [];
  let cursor = '0';
  do {
    const [[next, keys]] = await store([['SCAN', cursor, 'MATCH', `${p}p:*`, 'COUNT', 500]], {
      env,
    });
    cursor = String(next);
    found.push(...(keys || []));
  } while (cursor !== '0');
  const xps = found.length
    ? (
        await store(
          found.map((key) => ['HGET', key, 'xp']),
          { env },
        )
      ).map((v) => Number(v) || 0)
    : [];
  if (memoOn(env))
    xpSeen.set(p, { at: now, xp: Object.fromEntries(found.map((k, i) => [k, xps[i]])) });
  return placeAmong(xps, xps[found.indexOf(me)] || 0);
}
const placeAmong = (xps, mine) => {
  const of = xps.filter((x) => x > 0).length;
  if (!mine) return { place: null, of };
  return { place: 1 + xps.filter((x) => x > mine).length, of };
};

/**
 * The beacon as the page gets it (the page burns the oil down itself between checks). `uid`:
 * the page's player (null for the live news, which everyone hears: `last.mine` is then false).
 */
export function beaconView(b, uid, now) {
  const fuel = fuelAt(b, now);
  return {
    fuel,
    burn: fuel > 0 ? burnOf(b) : 0,
    state: beaconState(fuel),
    level: b.level,
    stokes: b.stokes,
    nextAt: b.level >= MAX_LEVEL ? null : stokesFor(b.level + 1),
    levelAt: stokesFor(b.level),
    cooldown: cooldownMs(b.level),
    dropChance: dropChance(b.level),
    coldAt: coldAt(b, now),
    coldSince: fuel > 0 || !b.at ? null : b.at + b.fuel / burnOf(b),
    litSince: fuel > 0 ? b.litSince : null,
    // The shared cooldown: nobody stokes before `next`, and the last stoker waits for someone
    // else (`last.mine`), unless it's gone cold. Who stoked last is told by name only.
    next: b.next || 0,
    last: b.last
      ? {
          name: b.last.name,
          at: b.last.at,
          mine: Boolean(uid) && b.last.uid === uid,
          // The last stoker's flame colour: the brazier burns in it
          ...(flameOf(b.last.flame) ? { flame: flameOf(b.last.flame) } : {}),
        }
      : null,
    stokeFuel: STOKE_FUEL,
    relightFuel: RELIGHT_FUEL,
    roaring: ROARING,
    // A waiting drop shows its rarity, not who it is (as in Discord)
    // (the rarity it fell with: rarities follow might and can change from day to day)
    drop: b.drop ? { rarity: dropRarity(b.drop), shiny: Boolean(b.drop.shiny) } : null,
    lastClaim: b.lastClaim
      ? {
          name: b.lastClaim.name,
          at: b.lastClaim.at,
          sticker: b.lastClaim.sticker,
          shiny: Boolean(b.lastClaim.shiny),
        }
      : null,
  };
}

/**
 * Tells the open pages (Ably) that the beacon changed: a stoke, a sticker falling or a claim, in
 * Discord or on a page (owner, 2026-12-17: without it the page saw a waiting sticker only at
 * its next 30-second check, after Discord's players). Names only, never IDs; nothing without
 * Ably. Sent at once, and finished after the answer where Vercel allows.
 */
export async function announceBeacon(b, { env = process.env, now = Date.now() } = {}) {
  const cfg = pushConfig(env);
  if (!cfg || !b) return;
  const job = publishBoard(
    cfg,
    lanternChannel(env),
    { now, beacon: beaconView(b, null, now) },
    'beacon',
  );
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job;
}

/**
 * A player stokes. Returns { wait: 'cooldown' | 'twice', until } when they can't (the shared
 * cooldown runs, or they stoked last), else the stoke's outcome (applyStoke) with the
 * player's XP after it ({ xpTotal }).
 */
export async function stoke({
  uid,
  name,
  now = Date.now(),
  rand = Math.random,
  env = process.env,
}) {
  const k = keys(env, uid);
  for (const until = Date.now() + BUSY_MS; Date.now() < until; await pause()) {
    const [raw, rarity, hearth, mine] = await store(
      [
        ['GET', k.beacon],
        ['GET', k.rarity],
        ['HGETALL', k.hearth],
        ['HMGET', k.player, 'boost', 'boostUntil', 'flame'],
      ],
      { env },
    );
    const blocked = mayStoke(parse(raw), uid, now);
    if (blocked) return blocked;
    const out = applyStoke(parse(raw), {
      now,
      uid,
      name,
      rand,
      stickers: withRarities(rarity),
      hearth: hearthNow(flatHash(hearth), now),
      flame: mine?.[2],
    });
    const [saved] = await store(
      [['EVAL', SAVE_SCRIPT, 1, k.beacon, raw || '', JSON.stringify(out.beacon)]],
      { env },
    );
    if (Number(saved) !== 1) continue; // someone else stoked or claimed meanwhile
    await announceBeacon(out.beacon, { env, now });
    const coins = out.relit ? COINS.relight : COINS.stoke;
    // An Ember Market booster multiplies the XP
    const boost = boostOf({ boost: mine?.[0], boostUntil: mine?.[1] }, now);
    out.xp = boosted(out.xp, boost);
    const [xpTotal, , , coinsTotal] = await store(
      [
        ['HINCRBY', k.player, 'xp', out.xp],
        ['HSET', k.player, 'name', String(name).slice(0, 60)],
        ['HINCRBY', k.player, out.relit ? 'relights' : 'stokes', 1],
        ['HINCRBY', k.player, 'coins', coins],
        ...countCmds(lanternPrefix(env), uid, 'stokes', 1, now),
      ],
      { env },
    );
    return {
      ...out,
      boost,
      xpTotal: Number(xpTotal),
      coins,
      coinsTotal: Number(coinsTotal),
      next: out.beacon.next,
    };
  }
  throw new Error('The beacon was too busy: try again.');
}

/**
 * The 5-minute check's roll for a sticker falling on its own (applyWildDrop), saved only if
 * the beacon is unchanged meanwhile (a stoke or claim at the same moment wins; the roll is
 * then simply lost). Returns the drop, or null.
 */
export async function wildDrop({ now = Date.now(), rand = Math.random, env = process.env } = {}) {
  const k = keys(env);
  const [raw, rarity, hearth] = await store(
    [
      ['GET', k.beacon],
      ['GET', k.rarity],
      ['HGETALL', k.hearth],
    ],
    { env },
  );
  const b = applyWildDrop(parse(raw), {
    now,
    rand,
    stickers: withRarities(rarity),
    hearth: hearthNow(flatHash(hearth), now),
  });
  if (!b) return null;
  const [saved] = await store([['EVAL', SAVE_SCRIPT, 1, k.beacon, raw || '', JSON.stringify(b)]], {
    env,
  });
  if (Number(saved) !== 1) return null;
  await announceBeacon(b, { env, now });
  return b.drop;
}

/**
 * A player claims the waiting sticker: first come, first served. Returns { gone, lastClaim }
 * when there's none (someone was quicker), else { sticker, rarity, shiny, duplicate, spare, xp,
 * xpTotal } (rarity: the one it fell with, which its XP follows; spare: the player now has a
 * spare copy of it, of either kind, to reroll; after: ms since it fell).
 */
export async function claim({ uid, name, now = Date.now(), env = process.env }) {
  const k = keys(env, uid);
  for (const until = Date.now() + BUSY_MS; Date.now() < until; await pause()) {
    const [raw] = await store([['GET', k.beacon]], { env });
    const out = applyClaim(parse(raw), { now, name, uid });
    if (!out) {
      const lastClaim = parse(raw)?.lastClaim || null;
      // Pressed just after someone else's claim: a snatch on the leaderboard
      await countSnatch(lanternPrefix(env), { uid, lastClaim, now, env }).catch((err) =>
        console.warn('Lantern: snatch not counted:', err.message),
      );
      if (lastClaim) delete lastClaim.uid;
      return { gone: true, lastClaim };
    }
    const [saved] = await store(
      [['EVAL', SAVE_SCRIPT, 1, k.beacon, raw || '', JSON.stringify(out.beacon)]],
      { env },
    );
    if (Number(saved) !== 1) continue;
    await announceBeacon(out.beacon, { env, now });
    const sticker = STICKERS.find((s) => s.id === out.drop.sticker) || STICKERS[0];
    const [count, mine, shinyBefore] = await store(
      [
        ['HINCRBY', k.player, `c:${sticker.id}`, 1],
        ['HMGET', k.player, 'boost', 'boostUntil'],
        ['HGET', k.player, `s:${sticker.id}`],
      ],
      { env },
    );
    const duplicate = Number(count) > 1;
    const shinies = (Number(shinyBefore) || 0) + (out.drop.shiny ? 1 : 0);
    // A spare copy of this sticker now (two plain or two Shiny), so it could be rerolled at once
    const got = { n: Number(count), shiny: shinies };
    const hasSpare = spare(got, false) || spare(got, true);
    const rarity = out.drop.rarity || sticker.rarity;
    const boost = boostOf({ boost: mine?.[0], boostUntil: mine?.[1] }, now);
    const xp = boosted(stickerXp(rarity, { shiny: out.drop.shiny, duplicate }), boost);
    const cmds = [
      ['HINCRBY', k.player, 'xp', xp],
      ['HSET', k.player, 'name', String(name).slice(0, 60)],
    ];
    if (out.drop.shiny) cmds.push(['HINCRBY', k.player, `s:${sticker.id}`, 1]);
    cmds.push(...countCmds(lanternPrefix(env), uid, 'stickers', 1, now));
    if (out.drop.shiny) cmds.push(...countCmds(lanternPrefix(env), uid, 'shiny', 1, now));
    const [xpTotal] = await store(cmds, { env });
    return {
      sticker,
      rarity,
      shiny: out.drop.shiny,
      duplicate,
      spare: hasSpare,
      // How long after it fell (the engagement tracker's time to claim)
      after: out.drop.at ? Math.max(0, now - out.drop.at) : null,
      xp,
      xpTotal: Number(xpTotal),
      boost,
    };
  }
  throw new Error('The beacon was too busy: try again.');
}

/**
 * The beacon at a glance (owner, 2026-12-14, as the tree bot's colours): 'out' (cold ash,
 * anyone may relight it), 'busy' (the shared cooldown is running) or 'ready' (stoke now).
 */
export function readiness(b, now) {
  if (fuelAt(b, now) <= 0) return 'out';
  return b.next > now ? 'busy' : 'ready';
}

// --- Themes (owner, 2026-12-15): Classic, Christmas and New Year, with the owner's pictures ---

/**
 * The themes: the brazier's four pictures (and on the page, a scene behind it). Classic is
 * the everyday one; Christmas and New Year follow the site's own season dates
 * (js/theme-init.js, read by the build into api/_seasons_data.js), unless a Steward chose one.
 */
export const THEMES = ['classic', 'christmas', 'newyear'];
export const THEME_MODES = ['auto', ...THEMES];

/** The theme the date gives (UTC): New Year over Christmas, as the site layers them. */
export function seasonTheme(now = Date.now()) {
  const d = new Date(now);
  const today = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  const on = (s) =>
    s.from <= s.to ? today >= s.from && today <= s.to : today >= s.from || today <= s.to;
  for (const id of ['newyear', 'christmas']) {
    const season = SEASONS.find((s) => s.id === id);
    if (season && on(season)) return id;
  }
  return 'classic';
}

/** The theme now: { id, mode } (mode 'auto' follows the dates, else a Steward's choice). */
export async function readTheme({ env = process.env, now = Date.now() } = {}) {
  const [raw] = await store([['GET', keys(env).theme]], { env });
  const mode = THEMES.includes(raw) ? raw : 'auto';
  return { id: mode === 'auto' ? seasonTheme(now) : mode, mode };
}

/** A Steward's choice ('auto' goes back to the dates). */
export async function saveTheme(mode, { env = process.env } = {}) {
  if (!THEME_MODES.includes(mode)) throw new Error(`Unknown theme: ${mode}`);
  const key = keys(env).theme;
  await store([mode === 'auto' ? ['DEL', key] : ['SET', key, mode]], { env });
}

/**
 * A brazier picture of a theme (Classic: the first ones, at the top of images/lantern/), in a
 * flame colour (images/lantern/flames/<colour>/; gold: the painted ones).
 */
export const brazierPicture = (theme, state, flame = '') =>
  `/images/lantern/${flameOf(flame) ? `flames/${flameOf(flame)}/` : ''}${THEMES.includes(theme) && theme !== 'classic' ? `${theme}/` : ''}brazier-${state}.webp`;

/**
 * The Discord message's picture: a seasonal theme's brazier already standing in its scene
 * (one picture, the sides cropped; made by `_scripts/lantern_posts.py`), Classic's alone.
 */
export const postPicture = (theme, state, flame = '') =>
  THEMES.includes(theme) && theme !== 'classic'
    ? `/images/lantern/${flameOf(flame) ? `flames/${flameOf(flame)}/` : ''}${theme}/post-${state}.webp`
    : brazierPicture('classic', state, flame);

/** What the game's message last showed (a readiness), so the 5-minute check edits it on a change. */
export async function readShown({ env = process.env } = {}) {
  const [raw] = await store([['GET', keys(env).shown]], { env });
  return raw || null;
}

export async function saveShown(shown, { env = process.env } = {}) {
  await store([['SET', keys(env).shown, shown]], { env });
}

/** Where the game's message is in Discord ({ channel, message }), or null. */
export async function readPost({ env = process.env } = {}) {
  const [raw] = await store([['GET', keys(env).post]], { env });
  return parse(raw);
}

export async function savePost(post, { env = process.env } = {}) {
  await store([['SET', keys(env).post, JSON.stringify(post)]], { env });
}

/**
 * Wipes the game for a fresh start (tests on the live server, then tuning the numbers): the
 * beacon, every player's XP and stickers, and the cooldowns. The message's place is kept, so
 * the same message just shows a new beacon. Returns how many players were cleared.
 */
/**
 * Wipes, for testing (Stewards): `part` 'all' (the default: everything but where the message
 * is), 'beacon' (back to level 1 and cold; players keep their XP and stickers), 'xp' (every
 * player's level and XP; their stickers stay) or 'stickers' (every player's stickers; their
 * XP stays). Returns how many players were touched.
 */
export const WIPE_PARTS = ['all', 'beacon', 'xp', 'stickers'];
export async function wipe({ env = process.env, part = 'all' } = {}) {
  if (!WIPE_PARTS.includes(part)) throw new Error(`Unknown wipe: ${part}`);
  const p = lanternPrefix(env);
  if (part === 'beacon') {
    await store([['DEL', `${p}beacon`]], { env });
    return 0;
  }
  // The fields to clear from each player (all: the whole player)
  const fields =
    part === 'xp'
      ? ['xp', 'stokes', 'relights', 'coins', 'given', 'boost', 'boostUntil']
      : part === 'stickers'
        ? STICKERS.flatMap((s) => [`c:${s.id}`, `s:${s.id}`])
        : null;
  let cursor = '0';
  let players = 0;
  do {
    const [[next, found]] = await store([['SCAN', cursor, 'MATCH', `${p}*`, 'COUNT', 500]], {
      env,
    });
    cursor = String(next);
    const keys = found || [];
    const people = keys.filter((key) => key.startsWith(`${p}p:`));
    players += people.length;
    // The leaderboards go with what they count (stokes with XP; the rest with stickers)
    const tops = keys.filter((key) => {
      const stat = statOfKey(p, key);
      return part === 'xp' ? stat === 'stokes' : part === 'stickers' && stat && stat !== 'stokes';
    });
    if (tops.length) await store([['DEL', ...tops]], { env });
    if (fields) {
      if (people.length)
        await store(
          people.map((key) => ['HDEL', key, ...fields]),
          { env },
        );
    } else {
      // The message's place, what it shows and the theme are kept
      const kept = [`${p}post`, `${p}shown`, `${p}theme`];
      const doomed = keys.filter((key) => !kept.includes(key));
      if (doomed.length) await store([['DEL', ...doomed]], { env });
    }
  } while (cursor !== '0');
  return players;
}

// --- The daily copy in the Gist (step L3) ---

export const ALBUMS_FILE = 'lantern-albums.json';
const DAY_S = 24 * 3600;

/** Every player's XP and stickers, and the beacon: { at, beacon, players: { uid: … } }. */
export async function readAll({ env = process.env, now = Date.now() } = {}) {
  const p = lanternPrefix(env);
  const uids = [];
  let cursor = '0';
  do {
    const [[next, found]] = await store([['SCAN', cursor, 'MATCH', `${p}p:*`, 'COUNT', 500]], {
      env,
    });
    cursor = String(next);
    for (const key of found || []) uids.push(key.slice(`${p}p:`.length));
  } while (cursor !== '0');
  const flats = uids.length
    ? await store(
        uids.map((uid) => ['HGETALL', `${p}p:${uid}`]),
        { env },
      )
    : [];
  const players = {};
  uids.forEach((uid, i) => {
    const flat = flats[i] || [];
    const row = { name: '', xp: 0, c: {}, s: {} };
    for (let j = 0; j + 1 < flat.length; j += 2) {
      const [f, v] = [flat[j], flat[j + 1]];
      if (f === 'xp') row.xp = Number(v) || 0;
      else if (f === 'stokes' || f === 'relights') row[f] = Number(v) || 0;
      else if (f === 'name') row.name = v;
      else if (f.startsWith('c:')) row.c[f.slice(2)] = Number(v) || 0;
      else if (f.startsWith('s:')) row.s[f.slice(2)] = Number(v) || 0;
    }
    players[uid] = row;
  });
  const { beacon } = await readBeacon({ env });
  return { at: now, beacon, players };
}

/**
 * Today's copy, if nobody has made it yet: true when this call took the job (run `copy` then,
 * after the answer). The job is taken in the store first, so only one request a day makes it.
 */
export async function dailyCopyDue({ env = process.env } = {}) {
  const [took] = await store([['SET', `${lanternPrefix(env)}copied`, '1', 'NX', 'EX', DAY_S]], {
    env,
  });
  return took === 'OK';
}

/** Makes the copy (latest, and the one before it kept as `previous`). Errors: tried in an hour. */
export async function copyAlbums({ env = process.env, save } = {}) {
  try {
    const copy = await readAll({ env });
    if (save) await save(copy);
    else {
      const { gistJson, updateGist } = await import('./_gist.js');
      await updateGist((gist) => {
        const file = gistJson(gist, ALBUMS_FILE, {});
        return {
          files: { [ALBUMS_FILE]: { latest: copy, previous: file.latest || null } },
          description: 'Keep the Lantern Lit: albums copied',
        };
      });
    }
    return copy;
  } catch (err) {
    console.error('Lantern copy:', err.message);
    await store([['SET', `${lanternPrefix(env)}copied`, '1', 'EX', 3600]], { env }).catch(() => {});
    return null;
  }
}

/**
 * Today's copy of the albums, if nobody has made it yet, and today's rarities if a day old:
 * after the answer where Vercel allows.
 */
export async function dailyCopy({ env = process.env } = {}) {
  try {
    if (!(await dailyCopyDue({ env }))) return;
    const job = copyAlbums({ env });
    const waitUntil = getWaitUntil();
    if (waitUntil) waitUntil(job);
    else await job;
  } catch (err) {
    console.error('Lantern copy:', err.message);
  }
  // And today's rarities, from the players' might (api/_lantern_rarity.js)
  const { dailyRarities } = await import('./_lantern_rarity.js');
  await dailyRarities({ env });
}

// --- The test panel (step L3): the test site only, Stewards only ---

/** Whether test changes are allowed here: never on the live site. */
export const testAllowed = (env = process.env) => lanternPrefix(env) !== 'ln:live:';

/**
 * A test change: 'drop' / 'drop-shiny' (a sticker waits), 'cooldown' (the shared cooldown
 * ends, and anyone may stoke, the last stoker too), 'oil' (set to `value`%, 0 = cold),
 * 'level-up' / 'level-down', 'rarity' (today's rarities worked out again now), 'wipe' (`value`:
 * which part, as wipe()).
 * Plain saves: testing.
 */
export async function testChange(
  what,
  { value, env = process.env, now = Date.now(), fetchMembers } = {},
) {
  if (!testAllowed(env)) throw new Error('Not on the live site');
  const k = keys(env);
  if (what === 'wipe')
    return { players: await wipe({ env, part: value || 'all' }), part: value || 'all' };
  if (what === 'rarity') {
    const { refreshRarities } = await import('./_lantern_rarity.js');
    return { rarity: await refreshRarities({ env, now, force: true, fetchMembers }) };
  }
  const { beacon } = await readBeacon({ env });
  const b = { ...beacon, fuel: fuelAt(beacon, now), at: now };
  if (what === 'cooldown') {
    b.next = 0;
    if (b.last) b.last = { ...b.last, uid: '' };
  } else if (what === 'drop' || what === 'drop-shiny') {
    const sticker = rollSticker(Math.random, await currentStickers({ env }));
    b.drop = { sticker: sticker.id, rarity: sticker.rarity, shiny: what === 'drop-shiny', at: now };
  } else if (what === 'oil') {
    const fuel = Math.max(0, Math.min(100, Number(value) || 0));
    if (fuel > 0 && b.fuel <= 0) b.litSince = now;
    b.fuel = fuel;
  } else if (what === 'level-up' || what === 'level-down') {
    const level = Math.max(1, Math.min(MAX_LEVEL, b.level + (what === 'level-up' ? 1 : -1)));
    b.level = level;
    b.stokes = stokesFor(level);
  } else throw new Error(`Unknown test: ${what}`);
  await store([['SET', k.beacon, JSON.stringify(b)]], { env });
  await announceBeacon(b, { env, now }); // a test drop shows on the open pages at once, too
  return {};
}

/** Whether the game can run here (the store is set up). */
export { storeConfig as lanternReady } from './_map_session.js';
