// The Lantern's shop (step S3b, owner, 2026-12-15): what players spend coins on, besides a
// reroll. The general idea comes from a rival bot's community composter and booster shop; the
// names, look and numbers are ours.
//
//   - The Hearth (shared): three upgrades to the beacon that everyone gives coins towards. Each
//     has 5 levels; a level is reached when the coins given reach its goal (HEARTH_GOALS, one
//     after another), and everyone sees how far each has come.
//       🪶 Bellows       each stoke has a BELLOWS_STEP × level chance to flare: twice the oil.
//       🏺 Oil Reserve   the oil burns RESERVE_STEP × level slower (it takes hold at the next
//                        stoke, so the oil's sums stay true between stokes).
//       🍀 Lucky Embers  a drop's Shiny chance is LUCKY_STEP × level higher.
//   - The Ember Market (personal): timed XP boosters (BOOSTERS), one at a time. A booster
//     multiplies the XP of stokes, relights and stickers claimed or rerolled (not a spark
//     round's small XP, so its summary stays simple).
//
// In the store (the Lantern's prefix, api/_lantern.js):
//   hearth   hash { bellows, reserve, lucky }: coins given to each, in all
//   p:<id>   the player's hash gains `given` (coins given to the Hearth, in all), `boost`
//            (the booster's XP ×100) and `boostUntil` (ms)
//
// The Wandering Trader (owner, 2026-12-18): a weekly shop, new each Monday (UTC, the
// leaderboards' week). It sells a title of the week (api/_lantern_titles.js, TRADER) and
// holds the alliance's weekly goal: everyone gives coins towards GOAL; when it's reached,
// every drop (a stoke's and one falling on its own) is FAVOUR likelier for FAVOUR_HOURS. The
// goal lives in the Hearth's hash (`week`, `weekGiven`, `favourUntil`), which every stoke
// reads already, so the favour costs no extra store command.

import { noteSpent } from './_lantern_coins.js';
import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';
import { periods } from './_lantern_stats.js';

/** The Hearth's upgrades, in the shop's order. */
export const HEARTH = [
  { id: 'bellows', emoji: '🪶' },
  { id: 'reserve', emoji: '🏺' },
  { id: 'lucky', emoji: '🍀' },
];
/** Coins each level of an upgrade needs (level 1, 2, … 5). */
export const HEARTH_GOALS = [100, 200, 400, 700, 1000];
export const HEARTH_MAX = HEARTH_GOALS.length;
const HEARTH_TOTAL = HEARTH_GOALS.reduce((a, b) => a + b, 0);
/** A stoke's chance to flare, per Bellows level. */
export const BELLOWS_STEP = 0.06;
/** How much slower the oil burns, per Oil Reserve level. */
export const RESERVE_STEP = 0.05;
/** How much a drop's Shiny chance rises, per Lucky Embers level. */
export const LUCKY_STEP = 0.01;
/** What a player can give at once (coins past a level count towards the next; a gift to the top takes only what it needs). */
export const GIFTS = [10, 50];

/** The Ember Market's boosters. */
export const BOOSTERS = [
  { id: 'kindle', emoji: '⚡', mult: 1.5, hours: 24, cost: 30 },
  { id: 'blaze', emoji: '🔥', mult: 2, hours: 24, cost: 75 },
  { id: 'longburn', emoji: '🌙', mult: 2, hours: 72, cost: 180 },
];

/** An upgrade's level from the coins given: { level, into, need } (need 0 at the top). */
export function hearthLevel(given) {
  let rest = Math.max(0, Number(given) || 0);
  for (let level = 0; level < HEARTH_MAX; level += 1) {
    if (rest < HEARTH_GOALS[level]) return { level, into: rest, need: HEARTH_GOALS[level] };
    rest -= HEARTH_GOALS[level];
  }
  return { level: HEARTH_MAX, into: 0, need: 0 };
}

/** The Hearth's levels from its hash: { bellows, reserve, lucky }. */
export const hearthLevels = (given = {}) =>
  Object.fromEntries(HEARTH.map((u) => [u.id, hearthLevel(given[u.id]).level]));

/** The Wandering Trader's weekly goal (coins from everyone) and its reward. */
export const GOAL = 1000;
export const FAVOUR = 0.05;
export const FAVOUR_HOURS = 48;
const WEEK_MS = 7 * 24 * 3600 * 1000;

/** This week's id (its Monday, UTC) and when it ends. */
export const weekOf = (now = Date.now()) => periods(now).week;
export const weekEnds = (now = Date.now()) => Date.parse(`${weekOf(now)}T00:00:00Z`) + WEEK_MS;

/** The weekly goal from the Hearth's hash: { week, given, need, done, favourUntil, ends }. */
export function goalOf(h = {}, now = Date.now()) {
  const week = weekOf(now);
  const given = h.week === week ? Number(h.weekGiven) || 0 : 0;
  const until = Number(h.favourUntil) || 0;
  return {
    week,
    given: Math.min(given, GOAL),
    need: GOAL,
    done: given >= GOAL,
    favourUntil: until > now ? until : 0,
    ends: weekEnds(now),
  };
}

/**
 * The Hearth for the rules: its levels, and while the trader's favour lasts, `favour` (added
 * to drop chances) and `favourUntil`.
 */
export function hearthNow(h = {}, now = Date.now()) {
  const until = Number(h.favourUntil) || 0;
  return {
    ...hearthLevels(h),
    ...(until > now ? { favour: FAVOUR, favourUntil: until } : {}),
  };
}

/** A player's booster now: { mult, until } or null (from their hash's boost and boostUntil). */
export function boostOf(h, now = Date.now()) {
  const until = Number(h?.boostUntil) || 0;
  const mult = (Number(h?.boost) || 0) / 100;
  return until > now && mult > 1 ? { mult, until } : null;
}

/** XP with a booster (or without one). */
export const boosted = (xp, boost) => (boost ? Math.round(xp * boost.mult) : xp);

const flat = (list) => {
  const h = {};
  for (let i = 0; i + 1 < (list || []).length; i += 2) h[list[i]] = list[i + 1];
  return h;
};

const shopKeys = (env, uid = '') => {
  const p = lanternPrefix(env);
  return { hearth: `${p}hearth`, player: `${p}p:${uid}` };
};

/**
 * The coins given to each upgrade: { bellows, reserve, lucky }; with `goal`, { given, goal }
 * (the trader's weekly goal too, from the same read).
 */
export async function readHearth({ env = process.env, goal = false, now = Date.now() } = {}) {
  const [list] = await store([['HGETALL', shopKeys(env).hearth]], { env });
  const h = flat(list);
  const given = Object.fromEntries(HEARTH.map((u) => [u.id, Number(h[u.id]) || 0]));
  return goal ? { given, goal: goalOf(h, now) } : given;
}

/** What the shop shows a player: the Hearth, their coins, gifts and booster. */
export async function readShop(uid, { env = process.env, now = Date.now() } = {}) {
  const k = shopKeys(env, uid);
  const [hearth, mine] = await store(
    [
      ['HGETALL', k.hearth],
      ['HMGET', k.player, 'coins', 'given', 'boost', 'boostUntil'],
    ],
    { env },
  );
  const h = flat(hearth);
  const [coins, given, boost, boostUntil] = mine || [];
  return {
    hearth: Object.fromEntries(HEARTH.map((u) => [u.id, Number(h[u.id]) || 0])),
    coins: Number(coins) || 0,
    given: Number(given) || 0,
    boost: boostOf({ boost, boostUntil }, now),
    // The Wandering Trader's weekly goal
    goal: goalOf(h, now),
  };
}

// Gives up to ARGV[2] coins to upgrade ARGV[1], no more than the player has or the upgrade
// still needs (ARGV[3]: its top). KEYS: the Hearth, the player. Returns { given, total, coins
// left }; given -1: the upgrade is at the top; 0: the player has no coins.
const GIVE_SCRIPT = `
local had = tonumber(redis.call('HGET', KEYS[1], ARGV[1]) or '0')
local room = tonumber(ARGV[3]) - had
if room <= 0 then return {-1, had, 0} end
local coins = tonumber(redis.call('HGET', KEYS[2], 'coins') or '0')
local n = math.min(tonumber(ARGV[2]), coins, room)
if n <= 0 then return {0, had, coins} end
redis.call('HINCRBY', KEYS[2], 'coins', -n)
redis.call('HINCRBY', KEYS[2], 'given', n)
local total = redis.call('HINCRBY', KEYS[1], ARGV[1], n)
return {n, total, coins - n}`;

/**
 * A player gives coins to an upgrade. Returns { result: 'maxed' } (at the top), { result:
 * 'poor', coins: 0 }, or { result: 'ok', given, total, coins, level, levelUp } (levelUp: the
 * level just reached, or 0).
 */
export async function giveToHearth({ uid, name, upgrade, amount, env = process.env }) {
  if (!HEARTH.some((u) => u.id === upgrade)) return { result: 'maxed' };
  const k = shopKeys(env, uid);
  const want = Math.max(1, Math.floor(Number(amount) || 0));
  const [[n, total, coins]] = await store(
    [
      ['EVAL', GIVE_SCRIPT, 2, k.hearth, k.player, upgrade, want, HEARTH_TOTAL],
      ['HSET', k.player, 'name', String(name).slice(0, 60)],
    ],
    { env },
  );
  if (Number(n) < 0) return { result: 'maxed' };
  if (Number(n) === 0) return { result: 'poor', coins: Number(coins) || 0 };
  await noteSpent('hearth', n, { item: upgrade, env });
  const before = hearthLevel(Number(total) - Number(n)).level;
  const { level } = hearthLevel(Number(total));
  return {
    result: 'ok',
    given: Number(n),
    total: Number(total),
    coins: Number(coins),
    level,
    levelUp: level > before ? level : 0,
  };
}

// Gives up to ARGV[2] coins to this week's goal (ARGV[1] the week, ARGV[3] the goal), no more
// than the player has or the goal still needs; the week's count starts again on a new week.
// Reaching it starts the favour (ARGV[4]: until). KEYS: the Hearth, the player. Returns
// { given, total, coins left, reached }; given -1: reached already; 0: no coins.
const GOAL_SCRIPT = `
local had = 0
if redis.call('HGET', KEYS[1], 'week') == ARGV[1] then
  had = tonumber(redis.call('HGET', KEYS[1], 'weekGiven') or '0')
end
local room = tonumber(ARGV[3]) - had
if room <= 0 then return {-1, had, 0, 0} end
local coins = tonumber(redis.call('HGET', KEYS[2], 'coins') or '0')
local n = math.min(tonumber(ARGV[2]), coins, room)
if n <= 0 then return {0, had, coins, 0} end
redis.call('HINCRBY', KEYS[2], 'coins', -n)
redis.call('HSET', KEYS[1], 'week', ARGV[1], 'weekGiven', had + n)
local reached = 0
if had + n >= tonumber(ARGV[3]) then
  redis.call('HSET', KEYS[1], 'favourUntil', ARGV[4])
  reached = 1
end
return {n, had + n, coins - n, reached}`;

/**
 * A player gives coins to the trader's weekly goal. Returns { result: 'done' } (reached
 * already), { result: 'poor', coins: 0 }, or { result: 'ok', given, total, coins, reached,
 * favourUntil } (reached: this gift reached it).
 */
export async function giveToGoal({ uid, name, amount, now = Date.now(), env = process.env }) {
  const k = shopKeys(env, uid);
  const want = Math.max(1, Math.floor(Number(amount) || 0));
  const until = now + FAVOUR_HOURS * 3600 * 1000;
  const [[n, total, coins, reached]] = await store(
    [
      ['EVAL', GOAL_SCRIPT, 2, k.hearth, k.player, weekOf(now), want, GOAL, until],
      ['HSET', k.player, 'name', String(name).slice(0, 60)],
    ],
    { env },
  );
  if (Number(n) < 0) return { result: 'done' };
  if (Number(n) === 0) return { result: 'poor', coins: Number(coins) || 0 };
  await noteSpent('goal', n, { now, env });
  return {
    result: 'ok',
    given: Number(n),
    total: Number(total),
    coins: Number(coins),
    reached: Number(reached) === 1,
    ...(Number(reached) === 1 ? { favourUntil: until } : {}),
  };
}

// Buys a cosmetic and wears it (KEYS[1] the player; ARGV: id, cost, the field listing those
// owned, the field of the one worn: titles/title, flames/flame). 1: bought; 0: too few coins;
// 2: already theirs (worn now).
export const BUY_COSMETIC = `
local have = ',' .. (redis.call('HGET', KEYS[1], ARGV[3]) or '') .. ','
if string.find(have, ',' .. ARGV[1] .. ',', 1, true) then
  redis.call('HSET', KEYS[1], ARGV[4], ARGV[1])
  return 2
end
local coins = tonumber(redis.call('HGET', KEYS[1], 'coins') or '0')
if coins < tonumber(ARGV[2]) then return 0 end
redis.call('HINCRBY', KEYS[1], 'coins', -tonumber(ARGV[2]))
local list = redis.call('HGET', KEYS[1], ARGV[3])
redis.call('HSET', KEYS[1], ARGV[3], (list and list ~= '') and (list .. ',' .. ARGV[1]) or ARGV[1], ARGV[4], ARGV[1])
return 1`;

// Buys a booster (KEYS[1] the player; ARGV: cost, XP ×100, until, now). 1: bought; 0: too few
// coins; -1: a booster is still running.
const BUY_SCRIPT = `
local ends = tonumber(redis.call('HGET', KEYS[1], 'boostUntil') or '0')
if ends > tonumber(ARGV[4]) then return -1 end
local coins = tonumber(redis.call('HGET', KEYS[1], 'coins') or '0')
if coins < tonumber(ARGV[1]) then return 0 end
redis.call('HINCRBY', KEYS[1], 'coins', -tonumber(ARGV[1]))
redis.call('HSET', KEYS[1], 'boost', ARGV[2], 'boostUntil', ARGV[3])
return 1`;

/**
 * A player buys a booster. Returns { result: 'active', boost } (one is still running),
 * { result: 'poor', coins, cost }, { result: 'none' } (no such booster), or { result: 'ok',
 * booster, until, coins }.
 */
export async function buyBooster({ uid, booster, now = Date.now(), env = process.env }) {
  const b = BOOSTERS.find((x) => x.id === booster);
  if (!b) return { result: 'none' };
  const k = shopKeys(env, uid);
  const until = now + b.hours * 3600 * 1000;
  const [done, mine] = await store(
    [
      ['EVAL', BUY_SCRIPT, 1, k.player, b.cost, Math.round(b.mult * 100), until, now],
      ['HMGET', k.player, 'coins', 'boost', 'boostUntil'],
    ],
    { env },
  );
  const [coins, boost, boostUntil] = mine || [];
  if (Number(done) === -1) return { result: 'active', boost: boostOf({ boost, boostUntil }, now) };
  if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: b.cost };
  await noteSpent('booster', b.cost, { item: b.id, now, env });
  return { result: 'ok', booster: b, until, coins: Number(coins) || 0 };
}
