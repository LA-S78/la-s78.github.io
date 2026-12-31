// api/_lantern_titles.js
// Keep the Lantern Lit's titles (owner, 2026-12-18: "cosmetics", titles first; renamed the same
// day from the owner's sheet: the old ids read as the new ones, and the old bought titles were
// refunded and removed: RENAMED_TITLES and RETIRED_TITLES in api/_lantern.js). A title is
// shown under the player's name on their profile card and beside it on the leaderboards. A
// player wears one they own:
//   - level    the titles levels give (TITLES in api/_lantern.js), from the level reached; the
//              one for their level is worn until they choose another (so nothing changes for
//              anyone who never chooses)
//   - earned   for what they've done (EARNED: relights, stokes, stickers collected (30, all),
//              Shiny stickers held (5, one of every sticker), coins given to the Hearth); never
//              sold, so they mean something
//   - bought   for coins (BOUGHT, always in the shop), kept for good once bought
//   - trader   the Wandering Trader's title of the week (TRADER, one a week in turn, so each
//              comes back every TRADER.length weeks; api/_lantern_shop.js), kept for good
// In the player's hash (api/_lantern.js): `title` (the one worn; empty: their level's) and
// `titles` (bought ones, comma-separated). Helpers, not an endpoint.

import { noteSpent } from './_lantern_coins.js';
import { store } from './_map_session.js';
import { ACHIEVEMENTS, ACH_SHINY_COST, TITLES, lanternPrefix } from './_lantern.js';
import { STICKERS } from './_lantern_stickers.js';
import { BUY_COSMETIC, weekOf } from './_lantern_shop.js';

/** Titles for coins, always in the shop, cheapest first (the owner's sheet, 2026-12-18). */
export const BOUGHT = [
  { id: 'stoker', cost: 100 },
  { id: 'firebug', cost: 150 },
  { id: 'child_of_flame', cost: 200 },
  { id: 'living_ember', cost: 300 },
  { id: 'spark_born', cost: 400 },
  { id: 'sun_blooded', cost: 500 },
];

/**
 * Titles earned by play: the figure (from the player's record) and how much of it. `all`: every
 * sticker there is (STICKERS.length, so it grows with the sets).
 */
export const EARNED = [
  { id: 'fire_breather', stat: 'relights', need: 25 },
  { id: 'arsonist', stat: 'stokes', need: 200 },
  { id: 'ember_collector', stat: 'kinds', need: 30 },
  { id: 'apex_inferno', stat: 'kinds', need: 'all' },
  { id: 'curator_cinders', stat: 'shinies', need: 5 },
  { id: 'paragon_flames', stat: 'shinyKinds', need: 'all' },
  { id: 'kindle_kin', stat: 'given', need: 500 },
];
const needOf = (e) => (e.need === 'all' ? STICKERS.length : e.need);

/** The Wandering Trader's titles, one a week in this order (from TRADER_FROM's week). */
export const TRADER = [
  'warmth_spreader',
  'coal_keeper',
  'scion_of_blaze',
  'keeper_of_flame',
  'blaze_brotherhood',
  'unburned',
  'flame_walker',
  'cinder_coddler',
  'undying_blaze',
  'cozy_keeper',
  'tinder_touch',
  'hearth_hearted',
];
export const TRADER_COST = 250;
const TRADER_FROM = Date.parse('2026-12-21T00:00:00Z');

/** The trader's title this week. */
export function traderTitle(now = Date.now()) {
  const weeks = Math.round((Date.parse(`${weekOf(now)}T00:00:00Z`) - TRADER_FROM) / (7 * 864e5));
  return TRADER[((weeks % TRADER.length) + TRADER.length) % TRADER.length];
}

const LEVEL_IDS = TITLES.map(([, key]) => key);

/** Every title's id. */
export const TITLE_IDS = new Set([
  ...LEVEL_IDS,
  ...EARNED.map((e) => e.id),
  ...BOUGHT.map((b) => b.id),
  ...TRADER,
]);

/** A title's string key. */
export const titleKey = (id) => `bot_lantern.title_${id}`;

/** The figures the earned titles count, from a player (readPlayer's answer). */
export function titleStats(p) {
  const held = Object.entries(p?.stickers || {}).filter(([id]) =>
    STICKERS.some((s) => s.id === id),
  );
  return {
    relights: Number(p?.relights) || 0,
    stokes: Number(p?.stokes) || 0,
    given: Number(p?.given) || 0,
    kinds: held.filter(([, g]) => g.n > 0).length,
    shinies: held.reduce((n, [, g]) => n + (Number(g.shiny) || 0), 0),
    shinyKinds: held.filter(([, g]) => Number(g.shiny) > 0).length,
  };
}

/**
 * A player's achievements (api/_lantern.js ACHIEVEMENTS), in order: the level ones held from
 * their level, the earned ones while their title is (with the figure: `stat`, `have`, `need`).
 * [{ id, level?, earned?, stat?, have?, need?, owned }]
 */
export function achievementList(p) {
  const level = Number(p?.level) || 1;
  const stats = titleStats(p);
  const bought = new Set(p?.achShiny || []);
  // A Shiny one: `shinyFx` (there is one, for `cost`), `shiny` (bought, and shown while held)
  const shinyOf = (a, owned) =>
    a.shinyFx ? { cost: ACH_SHINY_COST, shiny: owned && bought.has(a.id) } : {};
  return ACHIEVEMENTS.map((a) => {
    if (!a.earned) return { ...a, owned: level >= a.level, ...shinyOf(a, level >= a.level) };
    const e = EARNED.find((x) => x.id === a.id);
    const need = needOf(e);
    const have = Math.min(stats[e.stat], need);
    return { ...a, stat: e.stat, have, need, owned: have >= need, ...shinyOf(a, have >= need) };
  });
}

// Buys an achievement's Shiny (KEYS[1] the player; ARGV: id, cost). 1: bought; 0: too few
// coins; 2: already theirs.
const BUY_ACH_SHINY = `
local have = ',' .. (redis.call('HGET', KEYS[1], 'achShiny') or '') .. ','
if string.find(have, ',' .. ARGV[1] .. ',', 1, true) then return 2 end
local coins = tonumber(redis.call('HGET', KEYS[1], 'coins') or '0')
if coins < tonumber(ARGV[2]) then return 0 end
redis.call('HINCRBY', KEYS[1], 'coins', -tonumber(ARGV[2]))
local list = redis.call('HGET', KEYS[1], 'achShiny')
redis.call('HSET', KEYS[1], 'achShiny', (list and list ~= '') and (list .. ',' .. ARGV[1]) or ARGV[1])
return 1`;

/**
 * A player buys an achievement's Shiny: only one with an animated Shiny, and only while they
 * hold the achievement. Returns { result: 'ok', id, coins } (coins left), 'have' (already
 * theirs), 'poor' ({ coins, cost }) or 'none' (no Shiny, or not held).
 */
export async function buyShinyAchievement({ uid, id, player, env = process.env }) {
  const a = achievementList(player).find((x) => x.id === String(id || ''));
  if (!a?.shinyFx || !a.owned) return { result: 'none' };
  const key = `${lanternPrefix(env)}p:${uid}`;
  const [done, coins] = await store(
    [
      ['EVAL', BUY_ACH_SHINY, 1, key, a.id, a.cost],
      ['HGET', key, 'coins'],
    ],
    { env },
  );
  if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: a.cost };
  if (Number(done) === 1) await noteSpent('shiny', a.cost, { item: a.id, env });
  if (Number(done) === 2) return { result: 'have', id: a.id };
  return { result: 'ok', id: a.id, coins: Number(coins) || 0 };
}

/**
 * An achievement's pill in the player's language (`say`): "Level 6", or for an earned one what
 * it takes ("25 relights"; "12/25 relights" until it's held).
 */
export const achieveWord = (a, say) =>
  a.earned
    ? say(`bot_lantern.achieve_need_${a.stat}`, { n: a.owned ? a.need : `${a.have}/${a.need}` })
    : say('bot_lantern.achieve_level', { level: a.level });

/**
 * Whether a figure (`stat` at `value`) reaches an earned achievement not yet told (`told`: ids),
 * so it's worth checking the player's record (api/_lantern.js tellAchievements).
 */
export const reachesAchievement = (stat, value, told = []) =>
  ACHIEVEMENTS.some((a) => {
    if (!a.earned || told.includes(a.id)) return false;
    const e = EARNED.find((x) => x.id === a.id);
    return e.stat === stat && value >= needOf(e);
  });

/** The title a player's level gives. */
const levelTitle = (level) =>
  TITLES.reduce((got, [from, key]) => (level >= from ? key : got), TITLES[0][1]);

/**
 * Every title for a player, in the shop's order (level, earned, bought, trader): [{ id, kind,
 * owned, cost?, have?, need?, from?, week? }], and the one they wear ({ worn, chosen }). The
 * trader's: those they own, and this week's (`week: true`), owned or not.
 */
export function titleList(p, now = Date.now()) {
  const week = traderTitle(now);
  const level = Number(p?.level) || 1;
  const stats = titleStats(p);
  const bought = new Set(p?.titles || []);
  const list = [
    ...TITLES.map(([from, id]) => ({ id, kind: 'level', owned: level >= from, from })),
    ...EARNED.map((e) => ({
      id: e.id,
      kind: 'earned',
      owned: stats[e.stat] >= needOf(e),
      have: Math.min(stats[e.stat], needOf(e)),
      need: needOf(e),
      stat: e.stat,
    })),
    ...BOUGHT.map((b) => ({ id: b.id, kind: 'bought', owned: bought.has(b.id), cost: b.cost })),
    ...TRADER.filter((id) => bought.has(id) || id === week).map((id) => ({
      id,
      kind: 'trader',
      owned: bought.has(id),
      cost: TRADER_COST,
      ...(id === week ? { week: true } : {}),
    })),
  ];
  const chosen = String(p?.title || '');
  const wearable = list.some((t) => t.id === chosen && t.owned);
  return { list, chosen: wearable ? chosen : '', worn: wearable ? chosen : levelTitle(level) };
}

/**
 * A player chooses a title ('' = their level's), buying it first if it's for sale. `player`:
 * their record now (readPlayer). Returns { result: 'ok', id, bought, coins? }, 'locked' (not
 * earned yet), 'poor' ({ coins, cost }), 'none' (no such title) or 'new' (never played).
 */
export async function chooseTitle({ uid, id, player, now = Date.now(), env = process.env }) {
  if (!player || !(player.xp > 0 || player.stokes > 0 || Object.keys(player.stickers || {}).length))
    return { result: 'new' };
  const key = `${lanternPrefix(env)}p:${uid}`;
  const want = String(id || '');
  if (!want) {
    await store([['HSET', key, 'title', '']], { env });
    return { result: 'ok', id: '', bought: false };
  }
  const t = titleList(player, now).list.find((x) => x.id === want);
  if (!t) return { result: 'none' };
  if (t.kind !== 'bought' && t.kind !== 'trader') {
    if (!t.owned) return { result: 'locked' };
    await store([['HSET', key, 'title', want]], { env });
    return { result: 'ok', id: want, bought: false };
  }
  const [done, coins] = await store(
    [
      ['EVAL', BUY_COSMETIC, 1, key, want, t.cost, 'titles', 'title'],
      ['HGET', key, 'coins'],
    ],
    { env },
  );
  if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: t.cost };
  if (Number(done) === 1) await noteSpent('title', t.cost, { item: want, env });
  return { result: 'ok', id: want, bought: Number(done) === 1, coins: Number(coins) || 0 };
}
