// api/_lantern.js
// Keep the Lantern Lit (owner, 2026-12-14; docs/LANTERN-PLAN.md): WLO keeps a beacon lit
// together. Its rules, and its state in the store (Upstash Redis, as the planning board).
//
// The rules (the oil rules, owner, 2026-12-18: the climbing wait between stokes was throttling,
// not fun; it's the oil that matters now):
//   - One shared wait of a minute between stokes (anyone's), and nobody stokes twice in a row:
//     the next stoke must be someone else's. A cold beacon can be relit by anyone, at any time.
//   - The beacon's level is how long it has been kept lit: level 1 when lit, one more each
//     hour, up to 30. It goes back to 1 when the fire goes cold (a streak; the best one is
//     kept, `best`).
//   - Its oil goes from full to cold in 8 hours at level 1, falling evenly (by the same factor
//     each level) to 10 minutes at level 30: the longer the streak, the hungrier the fire. The
//     burn is the level's as of the last stoke. A stoke adds 12% (a relight 40%).
//   - Rewards: a player's stoke earns XP, coins and a chance of a sticker at most once every
//     10 minutes (`rewardAt` in their hash); stokes between still add oil and count on the
//     leaderboard. A relight is always rewarded.
//   - A stoke that earns rewards may shake loose a sticker, by the oil before it: roaring (90%+)
//     20%, steady (40%+) 12%, smouldering 5%, a relight none. One more falls on its own at
//     each 5-minute check: 8% / 4% / 1%. The Wandering Trader's favour adds 5 points to both.
//     One drop waits at a time; anyone may claim it (a player waiting to stoke too): first
//     come, first served.
//   - Shiny: 6% at level 1, 0.6 points more each level, 18% from level 21 (plus the Hearth's
//     Lucky Embers; owner, 2026-12-19, was 5% / half a point / 15%).
//   - XP: a stoke 10, a relight 25; stickers by rarity (Common 10 … Relic 165), Shiny ×2, a
//     duplicate half.
//   - Players' levels: level n → n+1 takes 100 + 50 × (n − 1) XP.
//   - Coins (step S3, owner, 2026-12-15): a stoke 3 (one that earns rewards), a relight 4, a
//     spark caught 4. Spent on
//     a reroll (owner, 2026-12-15): one spare copy of its kind (two plain copies to trade a
//     plain one, two Shiny to trade a Shiny: the last of each kind is kept, owner, 2026-12-17)
//     and REROLL_COST[its rarity] coins
//     for another sticker of the same rarity (today's), any but the one traded: it can be one
//     the player has already, so it's a gamble. A Shiny copy traded gives a Shiny sticker; a
//     plain one has a drop's 6% chance.
//   - Burning (owner, 2026-12-18): one spare copy of its kind (the same rule as a reroll: the
//     last plain copy and the last Shiny are kept) for BURN_VALUE[its rarity, today's] coins,
//     twice that for a Shiny copy. About 40% of a reroll's cost (owner: "1/2 or 1/3 of the
//     reroll cost … a viable funding method"); a Shiny copy's double stays below it, so a reroll
//     and a burn can't make coins together.
//   - Merging (owner, 2026-12-19): MERGE_NEED.plain (5) spare plain copies of one rarity, or
//     MERGE_NEED.shiny (3) spare Shiny copies, become one sticker of the next rarity up, at
//     random (Shiny from Shiny copies). Same spare rule; relics don't merge.
//   - Alt art (owner, 2026-12-18): a sticker with alt art (_lantern_stickers.js `alt`) can be
//     unlocked by a player who has it, once, for ALT_COST (2 spare copies, the same spare rule,
//     and 200 coins); they then choose which picture their album shows (field a:<id>).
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
//              st:<stamp> (when it was earned), stt:<stamp> (told of it: api/_lantern_stamps.js),
//              stokes, relights (how many of each, since 2026-12-14: the profile card), coins
//   post       JSON { channel, message }: the game's message in Discord
//   rarity-job set while the rarities are being worked out (an hour at most)
//   uids       hash { sticker: player's in-game ID }, learnt by the rarity job (private: never
//              in the repo or sent to a page); kept by every wipe
//   rider      the player who may ride the dragon (api/_lantern_rider.js: their ID, private)
//   copied     set for a day once today's copy of the albums is in the Gist (step L3)
//
// The albums are copied to the Gist once a day (lantern-albums.json: the latest copy and the
// one before it), by the first 5-minute check (api/calendar.js) of the day, so players'
// collections survive the store.

import { SANDBOX_PREFIX, inSandbox } from './_sandbox.js';
import SEASONS from './_seasons_data.js';
import { STICKERS } from './_lantern_stickers.js';
import { noteEarned, noteSpent } from './_lantern_coins.js';
import { forgetMemo, memoOn, store } from './_map_session.js';
import { countCmds, countSnatch, statOfKey } from './_lantern_stats.js';
import { getWaitUntil } from './_after_response.js';
import { logDrop } from './_lantern_engage.js';
import { raceCmds } from './_lantern_races.js';
import { noteShown } from './_lantern_timing.js';
import { alertEvent, alertLater } from './_lantern_alerts.js';
import { lanternChannel, publishBoard, pushConfig } from './_board_push.js';
import {
  BELLOWS_STEP,
  BUY_COSMETIC,
  LUCKY_STEP,
  RESERVE_STEP,
  boostOf,
  boosted,
  hearthNow,
} from './_lantern_shop.js';
import {
  flameOf,
  shapeLook,
  shapeShown,
  trialOf,
  wornFlame,
  wornShape,
} from './_lantern_flames.js';
import { emberOf, wornEmber } from './_lantern_embers.js';
// (A cycle: the events use the oil's rules here; only functions cross it, called later)
import { dampOn, eventView, meltIce, payMelt, relitEvent } from './_lantern_events.js';
// (Likewise: the streak's milestones)
import { countStoke, mileNext, newStreak, streakId } from './_lantern_miles.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
/** The shared wait between stokes (anyone's): a minute (to the next whole second), whatever the level. */
export const COOLDOWN = MIN;
/** How often a player's stoke earns rewards (XP, coins, a drop's chance). */
export const REWARD_EVERY = 10 * MIN;
/** Full to cold at level 1 and at the top level. */
// Owner, 2026-12-21: 8 hours and 10 minutes (was 3 and 1½ hours).
const BURN_HOURS = { first: 8, top: 10 / 60 };
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'relic'];
/**
 * A roll's chance of each rarity (%), shared by that rarity's stickers (owner, 2026-12-19:
 * scarcer at the top now stickers come more often; was 50/25/15/7/3). With today's bands
 * (api/_lantern_rarity.js) a common is about 2.3% a roll, a relic 0.2%: duplicates outnumber
 * new stickers after ~45 finds, 80% of the album takes ~260, the whole album ~1,400, a relic
 * of any kind ~1 in 50.
 */
const RARITY_WEIGHT = { common: 55, uncommon: 26, rare: 12, epic: 5, relic: 2 };
const RARITY_XP = { common: 10, uncommon: 20, rare: 35, epic: 70, relic: 165 };
export const STOKE_FUEL = 12;
export const RELIGHT_FUEL = 40;
export const ROARING = 90;
export const STEADY = 40;
/** Coins earned (step S3): a stoke (one that earns rewards), a relight, a spark caught in a round. */
export const COINS = { stoke: 3, relight: 4, spark: 4 };
/** What a reroll costs, in coins, by the traded sticker's rarity (today's). */
// Rerolls on hold (owner, 2026-12-19): they made stickers far too easy to complete, and burning
// keeps duplicates useful without that. The code stays; with this false the page and Discord
// don't offer them and reroll() refuses, unless LANTERN_REROLL_ON is '1' (tests). Keep or scrap:
// see todo.md.
export const rerollOn = (env = process.env) => env.LANTERN_REROLL_ON === '1';
export const REROLL_COST = { common: 15, uncommon: 25, rare: 40, epic: 60, relic: 100 };
/** What a spare copy burns for, in coins, by its rarity (today's); a Shiny copy twice that. */
export const BURN_VALUE = { common: 6, uncommon: 10, rare: 16, epic: 24, relic: 40 };
export const burnValue = (rarity, shiny = false) =>
  (BURN_VALUE[rarity] ?? BURN_VALUE.common) * (shiny ? 2 : 1);
/** A rerolled sticker's chance of being Shiny (a drop's at level 1). */
const REROLL_SHINY = 0.06;

/** The beacon's top level: 30 hours kept lit. */
export const MAX_LEVEL = 30;

/** Hours from full to cold at a level: 8 at level 1, 10 minutes at level 30, the same factor between. */
export const burnHours = (level) =>
  BURN_HOURS.first *
  (BURN_HOURS.top / BURN_HOURS.first) **
    ((Math.min(MAX_LEVEL, Math.max(1, level)) - 1) / (MAX_LEVEL - 1));

/** Oil lost per ms at a level. */
export const burnPerMs = (level) => 100 / (burnHours(level) * HOUR);

/** A beacon's burn (per ms): its level's as of its last stoke, slowed by the Oil Reserve. */
export const burnOf = (b) => burnPerMs(b.level) * (1 - RESERVE_STEP * (Number(b.reserve) || 0));

/** The level after being lit this long (ms): 1, and one more each hour, up to MAX_LEVEL. */
export const levelFor = (litMs) =>
  Math.min(MAX_LEVEL, 1 + Math.floor(Math.max(0, Number(litMs) || 0) / HOUR));

/** A drop's chance on a stoke that earns rewards, by the oil before it (a relight: none). */
export const dropChance = (fuel) =>
  fuel <= 0 ? 0 : fuel >= ROARING ? 0.2 : fuel >= STEADY ? 0.12 : 0.05;
/** A sticker's chance of falling on its own at a 5-minute check, by the oil. */
export const wildChance = (fuel) =>
  fuel <= 0 ? 0 : fuel >= ROARING ? 0.08 : fuel >= STEADY ? 0.04 : 0.01;
/**
 * A drop's chance of being Shiny at a beacon level: 6%, 0.6 points a level, 18% at most (owner,
 * 2026-12-19: Shinies about 10% of finds, up from about 8% at 5% / half a point / 15%).
 */
export const shinyChance = (level) =>
  Math.min(0.18, Math.round(60 + 6 * (Math.max(1, level) - 1)) / 1000);
export const STOKE_XP = 10;
export const RELIGHT_XP = 25;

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
  best: 0,
  bestFor: 0,
  last: null,
  drop: null,
  lastClaim: null,
});

/** The oil now (it burns down from when it was last measured). */
export function fuelAt(b, now) {
  if (!b || !b.fuel) return 0;
  return Math.max(0, b.fuel - Math.max(0, now - b.at) * burnOf(b) - drained(b.event, b.at, now));
}

/**
 * When an event's extra drain stops (a gale or an oil thief, api/_lantern_events.js): when it
 * was solved (`end`), else when it runs out (`until`).
 */
export const drainEnd = (ev) => (ev ? Math.min(ev.end ?? ev.until, ev.until) : 0);

/** The oil an event drains between two times, beyond the burn: its rate over the overlap. */
export function drained(ev, from, to) {
  if (!ev?.drain) return 0;
  const a = Math.max(from, ev.at);
  const z = Math.min(to, drainEnd(ev));
  return z > a ? (z - a) * ev.drain : 0;
}

/**
 * When the fire goes (or went) cold, burning from its last stoke (with any event's drain), or
 * null if it was never lit.
 */
export function whenCold(b) {
  if (!b || !(b.fuel > 0) || !b.at) return null;
  const burn = burnOf(b);
  let t = b.at;
  let f = b.fuel;
  const ev = b.event?.drain ? b.event : null;
  // The pieces of time: before the drain, during it, after it
  const marks = ev ? [ev.at, drainEnd(ev)].filter((m) => m > t).sort((x, y) => x - y) : [];
  for (const m of [...marks, Infinity]) {
    const rate = burn + (ev && t >= ev.at && t < drainEnd(ev) ? ev.drain : 0);
    if (f - rate * (m - t) <= 0) return t + f / rate;
    f -= rate * (m - t);
    t = m;
  }
  return null;
}

/** When the beacon goes cold, burning as it is (ms), or null if it's cold already. */
export function coldAt(b, now) {
  return fuelAt(b, now) > 0 ? whenCold(b) : null;
}

const coldTime = whenCold;

/** The beacon's level now: hours kept lit (1 when cold). */
export function levelNow(b, now) {
  if (fuelAt(b, now) <= 0 || !b.litSince) return 1;
  return levelFor(now - b.litSince);
}

/** The best streak's level, this one's included (up to now, or to when it went cold). */
export function bestLevel(b, now) {
  const end = coldTime(b);
  const reached = b.litSince && end ? levelFor(Math.min(now, end) - b.litSince) : 1;
  return Math.max(Number(b.best) || 0, reached);
}

/**
 * How long the best streak was kept lit (ms), this one's included (owner, 2026-12-30: shown in
 * hours, as levels stop at 30). A record from before `bestFor` was kept has only its level: it
 * counts as the least that level takes.
 */
export function bestLit(b, now) {
  const end = coldTime(b);
  const lit = b.litSince && end ? Math.min(now, end) - b.litSince : 0;
  return Math.max(Number(b.bestFor) || 0, ((Number(b.best) || 1) - 1) * HOUR, lit);
}

/** The lowest level a lost fire's rescue caravan comes for (api/_lantern_events.js). */
export const RESCUE_MIN_LEVEL = 5;
/**
 * A cold fire that a rescue caravan is still owed for (pure; api/_lantern_events.js): { fell:
 * { kept, went, sid } } (how long it had been lit, when it went out, its number: streakId), or {} when it never reached
 * level RESCUE_MIN_LEVEL or its caravan came already (`offered`). Spread into the beacon by a plain
 * relight, so the caravan still comes at the next 5-minute check.
 */
export function lostFire(b) {
  const went = whenCold(b);
  if (!went || !b.litSince) return {};
  if (b.offered && Math.abs(b.offered - went) < 1000) return {};
  const kept = Math.max(0, went - b.litSince);
  return levelFor(kept) >= RESCUE_MIN_LEVEL ? { fell: { kept, went, sid: streakId(b) } } : {};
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
 * the Bellows, the drop, the sticker and Shiny, in that order. `stickers`: with today's
 * rarities. `rewardAt`: when this player's stokes earn rewards again (their hash's).
 */
export function applyStoke(
  b0,
  {
    now,
    uid = '',
    name,
    rand = Math.random,
    stickers = STICKERS,
    hearth = {},
    flame = '',
    shape = '',
    ember = null,
    rewardAt = 0,
    fig = 0,
    who = '',
  },
) {
  const b = { ...newBeacon(), ...(b0 || {}) };
  const before = fuelAt(b, now);
  const relit = before <= 0;
  // The Hearth's Bellows: a chance to flare, twice the oil (rolled only once they're built)
  const flared = !relit && hearth.bellows > 0 && rand() < BELLOWS_STEP * hearth.bellows;
  // Damp wood (api/_lantern_events.js): a stoke adds half its oil until it's dried
  const damp = !relit && dampOn(b, now);
  const fuel = relit
    ? RELIGHT_FUEL
    : Math.min(100, before + (STOKE_FUEL * (flared ? 2 : 1)) / (damp ? 2 : 1));
  const litSince = relit ? now : b.litSince || now;
  const levelBefore = relit ? 1 : Number(b.level) || 1;
  const level = levelFor(now - litSince);
  // XP, coins and a drop's chance at most once every REWARD_EVERY per player; a relight always
  const rewarded = relit || !(Number(rewardAt) > now);
  let drop = b.drop;
  let dropped = null;
  // The Wandering Trader's favour (the weekly goal reached) makes a drop likelier
  if (rewarded && !drop && !relit && rand() < dropChance(before) + (hearth.favour || 0)) {
    drop = rollDrop({ rand, stickers, hearth, level, now });
    dropped = drop;
  }
  return {
    beacon: {
      ...b,
      fuel,
      at: now,
      // The level the burn follows until the next stoke
      level,
      stokes: (Number(b.stokes) || 0) + 1,
      // (on a whole second, which is all Discord's countdown knows: it ended up to a second
      // before the stoke really opened; owner, 2026-12-29)
      next: Math.ceil((now + COOLDOWN) / 1000) * 1000,
      litSince,
      // The best streak: a relight closes the last one
      best: bestLevel(b, now),
      bestFor: bestLit(b, now),
      // The stoker's flame colour (api/_lantern_flames.js), the beacon's until the next stoke
      // and their ember style on the page (api/_lantern_embers.js: sparks aren't written)
      last: {
        uid,
        name,
        at: now,
        ...(flameOf(flame) ? { flame: flameOf(flame) } : {}),
        // (a fire shape: `flame`, the nearest look, stands in where it can't be shown)
        ...(shapeLook(shape) ? { shape } : {}),
        ...(emberOf(ember?.style)
          ? { ember: emberOf(ember.style), ...(ember.match ? { match: 1 } : {}) }
          : {}),
      },
      crowd: crowdWith(b.crowd, { uid, name, fig, who }, now),
      drop,
      // The Oil Reserve burns from now on at the Hearth's level
      reserve: hearth.reserve || 0,
      // A relight of a fire worth a rescue caravan: it still comes (api/_lantern_events.js)
      ...(relit ? lostFire(b) : {}),
      // A new streak for the milestones (api/_lantern_miles.js)
      ...(relit ? newStreak(b, now) : {}),
      // A relight under an event: its drain follows the new fire (api/_lantern_events.js)
      ...(relit && b.event
        ? { event: relitEvent(b.event, { level, reserve: hearth.reserve || 0 }, now) }
        : {}),
    },
    relit,
    flared,
    damp,
    fuel,
    added: Math.round(fuel - before),
    levelUp: level > levelBefore ? level : 0,
    rewarded,
    // When this player's stokes earn rewards again
    rewardAt: rewarded ? now + REWARD_EVERY : Number(rewardAt),
    xp: rewarded ? (relit ? RELIGHT_XP : STOKE_XP) : 0,
    dropped,
  };
}

/**
 * Who's been at the fire lately (owner, 2026-12-23: "currently playing" players as characters
 * in the scene, on the site and the Activity). Kept on the beacon itself, which a stoke or a
 * claim saves anyway, so it costs no store command and no message: the players who stoked or
 * claimed in the last CROWD_MS, newest last, each once. The page stands one of the townsfolk
 * (images/lantern/villagers/) on the scene's floor for each, with their name in the game.
 */
export const CROWD_MS = 15 * MIN;
// Kept on the beacon, and all sent to the page, which knows its scene's places (six on the floor
// and the perches, js/lantern.js drawCrowd) and counts those left over
export const CROWD_KEEP = 12;
// Kept on the beacon, for how many were about when an event ended (api/_lantern_results.js)
const CROWD_STORED = 40;
// The figures a player can choose: the townsfolk (1 to TOWNSFOLK), then the animals (owner,
// 2026-12-26: a St Bernard, a sheepdog, a fox and a cat). The game itself only ever gives one
// of the townsfolk to a player who hasn't chosen, so nobody's figure changed when the animals came.
export const TOWNSFOLK = 16;
// Then those for coins (owner, 2026-12-29: the raven, "purchasable (coins) characters"; the
// twenty before it stay free): bought once, kept, listed by number in the player's `figures`.
// The two plague doctors, a man and a woman, are one purchase: `with` names the number it's
// kept under, so buying either gives both.
export const VILLAGERS = 25;
export const PAID_FIGURES = {
  21: { cost: 200 },
  22: { cost: 400 },
  23: { cost: 400, with: 22 },
  24: { cost: 750 }, // the baby dragon
  25: { cost: 200 }, // the snowy owl
};
/** Whether a figure for coins is a player's already (their `figures`, by number as text). */
export const ownsFigure = (figures, n) =>
  (figures || []).includes(String(PAID_FIGURES[n]?.with || n));
/** A player's chosen figure (1 to VILLAGERS), or 0: chosen for them. */
export const villagerPick = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= VILLAGERS ? n : 0;
};
/**
 * Whose a player is, for the scene's name labels (owner, 2027-01-01: the labels show the
 * alliance as a colour and R4 or R5 as a mark, "the website should already know"): the
 * alliance's tag and 4 or 5 for an R4 or R5, from a login pass ({ alliance, role }), as the
 * note kept on the player ("PHNX|4", field `who`). '' for someone in no alliance. The website
 * and the Activity write it at a stoke or a claim when it has changed; Discord's presses,
 * which carry no pass, read it. Only the tag and the rank ever reach a page.
 */
export const whoNote = (session) => {
  const tag = String(session?.alliance || '')
    .replace(/[|\s]/g, '')
    .slice(0, 12);
  if (!tag || tag === 'Independent') return '';
  const role = String(session?.role || '');
  return `${tag}|${role === 'R5' ? 5 : role === 'R4' ? 4 : 0}`;
};
const whoOf = (note) => {
  const [al, rk] = String(note || '').split('|');
  if (!al) return {};
  return { al: al.slice(0, 12), ...([4, 5].includes(Number(rk)) ? { rk: Number(rk) } : {}) };
};
/** What a press knows of them (`who`, from a pass), else the note kept (`kept`). */
const whoNow = (who, kept) => (typeof who === 'string' ? who : String(kept || ''));
/** The note written when a pass says something new (nothing else writes it). */
const keepWho = (k, who, kept, env) =>
  typeof who === 'string' && who !== String(kept || '')
    ? store([who ? ['HSET', k.player, 'who', who] : ['HDEL', k.player, 'who']], { env }).catch(
        (err) => console.warn('Lantern: whose they are was not kept:', err.message),
      )
    : null;
const crowdWith = (crowd, { uid, name, fig, who = '' }, now) =>
  uid
    ? [
        ...(Array.isArray(crowd) ? crowd : []).filter(
          (c) => c && c.uid !== String(uid) && now - c.at < CROWD_MS,
        ),
        {
          uid: String(uid),
          name: String(name || '').slice(0, 40),
          at: now,
          // The one they chose (the Style tab), else the one that follows from their ID
          ...(villagerPick(fig) ? { fig: villagerPick(fig) } : {}),
          ...whoOf(who),
        },
      ].slice(-CROWD_STORED)
    : crowd || [];
/**
 * A player chooses which of the townsfolk stands for them (owner, 2026-12-23), 0 for "chosen
 * for me". Free, but for PAID_FIGURES, bought first if they haven't (the coins and the figure
 * change hands in one script, so two presses at once can't pay twice). Seen by the others from their next stoke or claim (the beacon's list is
 * written then); their own page shows it at once. Returns { result: 'ok', villager, bought? },
 * 'poor' ({ coins, cost }) or 'none'.
 */
export async function chooseVillager({ uid, id, env = process.env }) {
  const n = Number(id) || 0;
  if (n !== 0 && !villagerPick(n)) return { result: 'none' };
  const key = keys(env, uid).player;
  const paid = PAID_FIGURES[n];
  if (paid) {
    const [done, coins] = await store(
      [
        ['EVAL', BUY_COSMETIC, 1, key, String(paid.with || n), paid.cost, 'figures', 'villager'],
        ['HGET', key, 'coins'],
      ],
      { env },
    );
    if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: paid.cost };
    // (the script puts on the number it's kept under: the other of the pair goes on now)
    if (paid.with) await store([['HSET', key, 'villager', String(n)]], { env });
    if (Number(done) === 1)
      await noteSpent('figure', paid.cost, { item: String(paid.with || n), env });
    return { result: 'ok', villager: n, bought: Number(done) === 1 };
  }
  await store([['HSET', key, 'villager', n ? String(n) : '']], { env });
  return { result: 'ok', villager: n };
}
/** Which of the townsfolk a player is: always the same one, from their ID (which isn't sent). */
export function villagerOf(uid) {
  let h = 0;
  for (const ch of String(uid)) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return (h % TOWNSFOLK) + 1;
}

/** A sticker falling: which one (by rarity odds), and Shiny (by the level, the Hearth's luck). */
function rollDrop({ rand, stickers, hearth, level, now }) {
  const sticker = rollSticker(rand, stickers);
  const lucky = LUCKY_STEP * (hearth.lucky || 0);
  const shiny = rand() < shinyChance(level) + lucky;
  return { sticker: sticker.id, rarity: sticker.rarity, shiny, at: now };
}

/**
 * A sticker falls on its own (owner, 2026-12-16): at each 5-minute check, a chance by the oil
 * (wildChance) while the fire burns. Still one at a time: while one waits, the roll is wasted (on purpose).
 * Pure: the beacon with its new drop, or null when nothing falls.
 */
export function applyWildDrop(b0, { now, rand = Math.random, stickers = STICKERS, hearth = {} }) {
  const b = { ...newBeacon(), ...(b0 || {}) };
  if (b.drop) return null;
  const fuel = fuelAt(b, now);
  if (fuel <= 0) return null; // cold ash: nothing to flutter out of
  if (!(rand() < wildChance(fuel) + (hearth.favour || 0))) return null;
  return { ...b, drop: rollDrop({ rand, stickers, hearth, level: levelNow(b, now), now }) };
}

/** A claim (pure): the beacon without its drop, or null when there's none to claim. */
export function applyClaim(b0, { now, name, uid = null, fig = 0, who = '' }) {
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
      crowd: crowdWith(b.crowd, { uid, name, fig, who }, now),
      // (uid: for the leaderboard's snatches; the page and Discord show the name only)
      lastClaim: {
        name,
        ...(uid ? { uid: String(uid) } : {}),
        sticker: drop.sticker,
        dropAt: drop.at, // the drop timing log: a late press's sticker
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
  // The test player's own game (api/_sandbox.js; the test site only)
  if (inSandbox(env)) return SANDBOX_PREFIX;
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

// As SAVE_SCRIPT, for a beacon with an event just begun: not while a spark round runs (KEYS[2], its
// lock). Asked in the script, so a round starting at the same moment either stops the event here
// or finds it saved (startRound looks after taking its lock). -1: refused.
const EVENT_SAVE_SCRIPT = `
if redis.call('EXISTS', KEYS[2]) == 1 then return -1 end${SAVE_SCRIPT}`;

// A claim: the beacon saved as SAVE_SCRIPT does and, in the same script, the sticker put in the
// claimer's album (KEYS[2]; ARGV[3] its id, ARGV[4] '1' if Shiny). 2026-12-24: the sticker went
// in by a second request, so a failure between the two took the drop from everyone and gave it
// to nobody. { 1, copies now, Shiny copies before } or { 0 }.
const CLAIM_SCRIPT = `
local cur = redis.call('GET', KEYS[1])
if (cur or '') ~= ARGV[1] then return { 0 } end
redis.call('SET', KEYS[1], ARGV[2])
local before = tonumber(redis.call('HGET', KEYS[2], 's:' .. ARGV[3]) or '0') or 0
local count = redis.call('HINCRBY', KEYS[2], 'c:' .. ARGV[3], 1)
if ARGV[4] == '1' then redis.call('HINCRBY', KEYS[2], 's:' .. ARGV[3], 1) end
return { 1, count, before }`;

/**
 * The race for a sticker (owner, 2026-12-29: "Keeping it as a pure race does matter"): the first
 * claim opens it for RACE_MS, and of the claims that arrive by then the one pressed earliest
 * wins (each by its stamp, api/_press_stamp.js), so a press that had further to travel isn't
 * beaten by a later one from nearby. Long enough for a press from the other side of the world.
 * KEYS[1] the race (`race:<when the sticker fell>`), ARGV: the player, when they pressed, their
 * name, RACE_MS, how long it's kept after, where they are (api/_lantern_races.js), and '1' to
 * join a race but not open one. A draw goes to either. { ms until it's decided }, { -1 } when it
 * already has been, or { -2 } when there was none to join. By the store's own clock, so every server agrees.
 */
export const RACE_MS = 300;
// (if the winner's own request fails, the sticker is free again after this)
const RACE_KEEP_MS = 3000;
const RACE_SCRIPT = `
local t = redis.call('TIME')
local now = t[1] * 1000 + math.floor(t[2] / 1000)
local r = redis.call('HMGET', KEYS[1], 'until', 'at')
if not r[1] then
  if ARGV[7] == '1' then return { -2 } end
  redis.call('HSET', KEYS[1], 'until', now + ARGV[4], 'at', ARGV[2], 'uid', ARGV[1], 'name', ARGV[3],
    'first', ARGV[1], 'p:' .. ARGV[1], ARGV[6])
  redis.call('PEXPIRE', KEYS[1], ARGV[4] + ARGV[5])
  return { tonumber(ARGV[4]) }
end
if now >= tonumber(r[1]) then return { -1 } end
redis.call('HSETNX', KEYS[1], 'p:' .. ARGV[1], ARGV[6])
local at, best = tonumber(ARGV[2]), tonumber(r[2])
if at < best or (at == best and t[2] % 2 == 0) then
  redis.call('HSET', KEYS[1], 'at', ARGV[2], 'uid', ARGV[1], 'name', ARGV[3])
end
return { tonumber(r[1]) - now }`;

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
    round: `${p}spark-lock`, // there while a spark round runs (api/_lantern_round.js)
    dropHold: `${p}drop-hold`, // '0': the sticker-timing balance off (revealDrop); on otherwise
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
    beacon: { ...newBeacon(), ...(parse(raw) || {}) },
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
 * card): its id (string key bot_lantern.title_<id>). Renamed 2026-12-18 (the owner's sheet).
 */
export const TITLES = [
  [1, 'ash_sifter'],
  [3, 'incendiary'],
  [6, 'pyromaniac'],
  [10, 'master_of_hearth'],
  [15, 'pyre_keeper'],
  [20, 'sovereign_eternal_fire'],
];

/**
 * Achievements (owner, 2026-12-19: "stickers tied to achievements/titles … a new achievements
 * category"): a sticker for each level title, images/lantern/achievements/<id>.webp, on a page
 * of its own after the album's. Earned, never found: held from the title's level (so nothing to
 * store, and those already there have them), one of each, no Shiny, and outside the album's
 * count (the "every sticker" titles count players' stickers only).
 */
/**
 * Shiny achievements (owner, 2026-12-19: "a purchasable extra for those that already own the
 * title? Only for achievements that have an animated shiny"): those with an animated Shiny, and
 * what one costs. Bought for good (`achShiny` in the player's record), shown while it's held.
 */
const SHINY_ACHIEVEMENTS = ['paragon_flames'];
export const ACH_SHINY_COST = 500;

export const ACHIEVEMENTS = [
  ...TITLES.map(([level, id]) => ({ id, level })),
  // Earned titles with a sticker (owner, 2026-12-19): held while the title is
  // (api/_lantern_titles.js EARNED, achievementList), so `earned` and no level
  ...[
    'fire_breather',
    'arsonist',
    'ember_collector',
    'apex_inferno',
    'curator_cinders',
    'paragon_flames',
    'kindle_kin',
  ].map((id) => ({
    id,
    earned: true,
    // An animated Shiny to buy (images/lantern/achievements/shiny/<id>-shiny.webp)
    ...(SHINY_ACHIEVEMENTS.includes(id) ? { shinyFx: true } : {}),
  })),
];

/** The achievements reached between two levels (after `from`, up to `to`). */
export const newAchievements = (from, to) =>
  ACHIEVEMENTS.filter((a) => a.level > from && a.level <= to);

/**
 * Titles renamed on 2026-12-18 (the owner's sheet): a stored `title` with an old id reads as
 * the new one (the level and earned titles, which nobody bought).
 */
export const RENAMED_TITLES = {
  kindling: 'ash_sifter',
  ember_tender: 'incendiary',
  torchbearer: 'pyromaniac',
  flamekeeper: 'master_of_hearth',
  beacon_warden: 'pyre_keeper',
  lantern_keeper: 'sovereign_eternal_fire',
  lamplighter: 'fire_breather',
  tireless: 'arsonist',
  collector: 'ember_collector',
  shiny_hunter: 'curator_cinders',
  hearth_friend: 'kindle_kin',
};
export const renamedTitle = (id) => RENAMED_TITLES[id] || id || '';

/**
 * Titles once sold and retired on 2026-12-18 (the owner: "refund and remove"), with what they
 * cost: whoever bought one gets the coins back the next time their record is read, and it's
 * taken off them (worn: back to their level's).
 */
export const RETIRED_TITLES = {
  night_watch: 100,
  ash_walker: 150,
  oil_merchant: 200,
  cinder_saint: 300,
  eternal_flame: 500,
  wayfarer: 250,
  wick_trimmer: 250,
  smoke_reader: 250,
  moth_friend: 250,
  night_trader: 250,
  spark_chaser: 250,
  frost_lantern: 250,
  ash_poet: 250,
};

// Refunds retired titles (KEYS[1] the player; ARGV: "id:cost,id:cost,…"), atomically: drops
// them from `titles`, adds their cost to `coins`, clears `title` if one is worn. Returns the
// coins given back.
const REFUND_TITLES = `
local retired = {}
for id, cost in string.gmatch(ARGV[1], '([%w_]+):(%d+)') do retired[id] = tonumber(cost) end
local keep, back = {}, 0
for id in string.gmatch(redis.call('HGET', KEYS[1], 'titles') or '', '[^,]+') do
  if retired[id] then back = back + retired[id] else table.insert(keep, id) end
end
local worn = redis.call('HGET', KEYS[1], 'title') or ''
if back == 0 and not retired[worn] then return 0 end
redis.call('HSET', KEYS[1], 'titles', table.concat(keep, ','))
if retired[worn] then redis.call('HSET', KEYS[1], 'title', '') end
if back > 0 then redis.call('HINCRBY', KEYS[1], 'coins', back) end
return back`;

export const titleFor = (level) =>
  TITLES.reduce((got, [from, key]) => (level >= from ? key : got), TITLES[0][1]);

/** A player's XP, level and stickers: { xp, level, into, need, stickers: { id: { n, shiny } } }. */
export async function readPlayer(uid, { env = process.env } = {}) {
  const [flat] = await store([['HGETALL', keys(env, uid).player]], { env });
  const h = {};
  for (let i = 0; i + 1 < (flat || []).length; i += 2) h[flat[i]] = flat[i + 1];
  // Titles retired 2026-12-18: refunded once, then read as they are now
  const hasRetired = (id) => Object.hasOwn(RETIRED_TITLES, id);
  if (
    String(h.titles || '')
      .split(',')
      .some(hasRetired) ||
    hasRetired(h.title || '')
  ) {
    const [back] = await store(
      [
        [
          'EVAL',
          REFUND_TITLES,
          1,
          keys(env, uid).player,
          Object.entries(RETIRED_TITLES)
            .map(([id, cost]) => `${id}:${cost}`)
            .join(','),
        ],
      ],
      { env },
    );
    h.coins = (Number(h.coins) || 0) + (Number(back) || 0);
    await noteEarned('refund', back, { env });
    h.titles = String(h.titles || '')
      .split(',')
      .filter((id) => id && !hasRetired(id))
      .join(',');
    if (hasRetired(h.title || '')) h.title = '';
  }
  return playerOf(h);
}

/** A player as the game reads them, from their record's stored fields. */
export function playerOf(h) {
  const stickers = {};
  for (const s of STICKERS) {
    const n = Number(h[`c:${s.id}`]) || 0;
    if (!n) continue;
    stickers[s.id] = { n, shiny: Number(h[`s:${s.id}`]) || 0 };
    // Alt art unlocked (unlockAlt): '1' shown in their album, '0' the original shown
    const alt = h[`a:${s.id}`];
    if (s.alt && alt != null) stickers[s.id].alt = alt === '1' ? 'shown' : 'hidden';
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
    title: renamedTitle(h.title),
    titles: String(h.titles || '')
      .split(',')
      .filter(Boolean),
    // Flame colours (api/_lantern_flames.js): the one worn ('' = gold) and those bought
    flame: h.flame || '',
    villager: villagerPick(h.villager),
    figures: String(h.figures || '')
      .split(',')
      .filter(Boolean),
    flames: String(h.flames || '')
      .split(',')
      .filter(Boolean),
    // Ember styles (api/_lantern_embers.js): the one worn ('' = sparks), those bought, the switch
    ember: h.ember || '',
    embers: String(h.embers || '')
      .split(',')
      .filter(Boolean),
    emberMatch: h.emberMatch || '',
    // Black over the colour (non-empty: on; never set: as `flame` says, see _lantern_flames.js)
    ...(h.dark === undefined ? {} : { dark: h.dark }),
    // Starfire over the colour, likewise, and its "match my flame colour" switch
    ...(h.star === undefined ? {} : { star: h.star }),
    starMatch: h.starMatch || '',
    // Fire shapes (api/_lantern_flames.js): the one worn ('' = the brazier's own fire), those
    // bought, and whether one with a colour of its own burns in it ('0': no)
    shape: h.shape || '',
    shapes: String(h.shapes || '')
      .split(',')
      .filter(Boolean),
    shapeOwn: h.shapeOwn || '',
    // A Steward's trial of a fire shape (setTrial, api/_lantern_flames.js; '' : off)
    ...(trialOf(h.trial) ? { trial: h.trial } : {}),
    // Frames and album covers (api/_lantern_looks.js): the ones worn ('' = plain) and bought
    frame: h.frame || '',
    frames: String(h.frames || '')
      .split(',')
      .filter(Boolean),
    cover: h.cover || '',
    covers: String(h.covers || '')
      .split(',')
      .filter(Boolean),
    // When their stokes earn rewards again (0: now)
    rewardAt: Number(h.rewardAt) || 0,
    // The UTC day they last had their daily sticker (dailyState)
    daily: h.daily || '',
    // Their stokes towards the streak's milestones, and those claimed (api/_lantern_miles.js)
    mile: h.mile || '',
    mileGot: h.mileGot || '',
    // The stamps they've earned, and when (api/_lantern_stamps.js)
    stamps: Object.fromEntries(
      Object.entries(h)
        .filter(([f, v]) => f.startsWith('st:') && Number(v))
        .map(([f, v]) => [f.slice(3), Number(v)]),
    ),
    // Those they've been told of
    stampsTold: Object.keys(h)
      .filter((f) => f.startsWith('stt:'))
      .map((f) => f.slice(4)),
    // Earned-title achievements they've been told of (noteAchievements), and those still to tell
    ach: String(h.ach || '')
      .split(',')
      .filter(Boolean),
    achNew: String(h.achNew || '')
      .split(',')
      .filter(Boolean),
    // Shiny achievements bought (buyShinyAchievement, api/_lantern_titles.js)
    achShiny: String(h.achShiny || '')
      .split(',')
      .filter(Boolean),
  };
}

/**
 * The earned-title achievements (owner, 2026-12-19: "the achievement message") a player has
 * reached and not yet been told of: added to `ach` (told, so never twice, even if a burn takes
 * them below and back) and queued in `achNew` until their own action can say so. Called only
 * where one could have been reached (a new kind of sticker, a Shiny, a stoke or relight past a
 * title's count), as it reads the whole record. Returns the new ids.
 */
export async function noteAchievements(uid, { env = process.env } = {}) {
  // Loaded here: api/_lantern_titles.js imports this file
  const { achievementList } = await import('./_lantern_titles.js');
  const p = await readPlayer(uid, { env });
  const told = new Set(p.ach);
  const fresh = achievementList(p)
    .filter((a) => a.earned && a.owned && !told.has(a.id))
    .map((a) => a.id);
  if (!fresh.length) return [];
  await store(
    [
      [
        'HSET',
        keys(env, uid).player,
        'ach',
        [...told, ...fresh].join(','),
        'achNew',
        [...new Set([...p.achNew, ...fresh])].join(','),
      ],
    ],
    { env },
  );
  return fresh;
}

// Takes the achievements waiting to be told (KEYS[1] the player), at once
const TAKE_ACH = `local v = redis.call('HGET', KEYS[1], 'achNew')
if v then redis.call('HDEL', KEYS[1], 'achNew') end
return v or ''`;

/**
 * The achievements to tell a player with their own action: noted first if `check` (it could
 * have brought one), then every one waiting (also those reached by a gift or a spark round).
 * Without `check` or `waiting`, nothing is read. Never fails the action.
 */
export async function tellAchievements(
  uid,
  { check = false, waiting = false, env = process.env } = {},
) {
  if (!check && !waiting) return [];
  try {
    if (check) await noteAchievements(uid, { env });
    const [v] = await store([['EVAL', TAKE_ACH, 1, keys(env, uid).player]], { env });
    return String(v || '')
      .split(',')
      .filter(Boolean);
  } catch (err) {
    console.warn('Lantern: achievements not checked:', err.message);
    return [];
  }
}

/** Notes achievements a gift or spark round may have brought (told with the next stoke or claim). */
export const queueAchievements = (uid, { env = process.env } = {}) =>
  noteAchievements(uid, { env }).catch((err) =>
    console.warn('Lantern: achievements not noted:', err.message),
  );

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
 * A player's spare copies (to reroll or burn): [{ sticker, n, shiny, plain, cost, burn: { plain,
 * shiny }, reroll, spare: { plain, shiny } }] for each sticker with a spare copy of either kind
 * (spare), in the set's order. `plain`: plain copies (n − shiny); `cost`: a reroll's; `burn`:
 * what a copy of each kind burns for; `reroll`: whether another sticker has its rarity (today's).
 */
export const spares = (player, stickers = STICKERS) =>
  stickers
    .filter((s) => spare(player.stickers[s.id], false) || spare(player.stickers[s.id], true))
    .map((s) => {
      const got = player.stickers[s.id];
      const { n, shiny } = got;
      return {
        sticker: s,
        n,
        shiny,
        plain: n - shiny,
        cost: REROLL_COST[s.rarity],
        burn: { plain: burnValue(s.rarity), shiny: burnValue(s.rarity, true) },
        reroll: stickers.some((o) => o.id !== s.id && o.rarity === s.rarity),
        spare: { plain: spare(got, false), shiny: spare(got, true) },
        // (trading or burning one of that kind would use a copy kept for its alt art)
        alt: { plain: altNeeds(s, got, false), shiny: altNeeds(s, got, true) },
      };
    });

/** What a player could reroll: their spares (above) whose rarity has another sticker. */
export const duplicates = (player, stickers = STICKERS) =>
  spares(player, stickers).filter((d) => d.reroll);

/** A reroll's new sticker (pure): any other of the traded one's rarity, at even odds. */
export function rerollSticker(rand, stickers, traded) {
  const old = stickers.find((s) => s.id === traded);
  const pool = stickers.filter((s) => s.id !== traded && s.rarity === old?.rarity);
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))] : null;
}

// The new sticker of a reroll or a merge, given in the same script that took its price
// (2026-12-23: it was given by a second request, so a failure between the two took the spare
// copies, and a reroll's coins, for nothing). GIVE(id, shiny, xp new, xp duplicate, now, name):
// the copy, its XP (the duplicate's if they had one; with their booster, as shop's `boosted`)
// and their name; returns { 1, copies now, xp, xp total, booster % (0 none), booster's end,
// achNew }.
const GIVE_LUA = `
local function GIVE(id, shiny, xpNew, xpDup, now, name)
  local count = redis.call('HINCRBY', KEYS[1], 'c:' .. id, 1)
  if shiny then redis.call('HINCRBY', KEYS[1], 's:' .. id, 1) end
  local xp = tonumber(count > 1 and xpDup or xpNew)
  local mult = tonumber(redis.call('HGET', KEYS[1], 'boost') or '0') or 0
  local ends = tonumber(redis.call('HGET', KEYS[1], 'boostUntil') or '0') or 0
  local on = ends > tonumber(now) and mult > 100
  if on then xp = math.floor(xp * mult / 100 + 0.5) end
  local total = redis.call('HINCRBY', KEYS[1], 'xp', xp)
  redis.call('HSET', KEYS[1], 'name', name)
  return { 1, count, xp, total, on and tostring(mult) or '0', on and tostring(ends) or '0',
    redis.call('HGET', KEYS[1], 'achNew') or '' }
end`;
/** What GIVE answered, read: null unless done. */
const given = (out) =>
  Array.isArray(out) && Number(out[0]) === 1
    ? {
        duplicate: Number(out[1]) > 1,
        xp: Number(out[2]),
        xpTotal: Number(out[3]),
        boost: Number(out[4]) ? { mult: Number(out[4]) / 100, until: Number(out[5]) } : null,
        waiting: Boolean(out[6]),
      }
    : null;
/** GIVE's last arguments for a sticker: its XP new and as a duplicate, now, the player's name. */
const giveArgs = (rarity, shiny, name, now) => [
  stickerXp(rarity, { shiny, duplicate: false }),
  stickerXp(rarity, { shiny, duplicate: true }),
  now,
  String(name).slice(0, 60),
];

// Takes the cost and one spare copy of its kind, if the player still has both, and gives the
// new sticker (KEYS[1] the player; ARGV: sticker id, cost, 1 to trade a Shiny copy, the new
// sticker's id, 1 if it's Shiny, then GIVE's): two Shiny copies for a Shiny trade, two plain
// ones for a plain trade (spare). GIVE's answer: done; 0: too few coins; -1: no such spare copy.
const REROLL_SCRIPT = `${GIVE_LUA}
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
return GIVE(ARGV[4], ARGV[5] == '1', ARGV[6], ARGV[7], ARGV[8], ARGV[9])`;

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
  now = Date.now(),
  env = process.env,
}) {
  if (!rerollOn(env)) return { result: 'none' };
  const k = keys(env, uid);
  const stickers = await currentStickers({ env });
  const old = stickers.find((s) => s.id === traded);
  if (!old || !rerollSticker(() => 0, stickers, traded)) return { result: 'none' };
  const cost = REROLL_COST[old.rarity] ?? REROLL_COST.common;
  // Chosen before anything is taken, so one script takes the price and gives it
  const sticker = rerollSticker(rand, stickers, traded);
  // A Shiny traded stays Shiny; a plain copy has a drop's chance
  const shiny = tradeShiny || rand() < REROLL_SHINY;
  const [done, coinsNow] = await store(
    [
      [
        'EVAL',
        REROLL_SCRIPT,
        1,
        k.player,
        String(traded),
        cost,
        tradeShiny ? '1' : '0',
        sticker.id,
        shiny ? '1' : '0',
        ...giveArgs(sticker.rarity, shiny, name, now),
      ],
      ['HGET', k.player, 'coins'],
    ],
    { env },
  );
  const got = given(done);
  if (!got) {
    return Number(done) === 0
      ? { result: 'poor', coins: Number(coinsNow) || 0, cost }
      : { result: 'none' };
  }
  await noteSpent('reroll', cost, { now, env });
  const { duplicate, xp, xpTotal, boost } = got;
  const achieved = await tellAchievements(uid, {
    check: !duplicate || shiny,
    waiting: got.waiting,
    env,
  });
  return {
    achieved,
    result: 'ok',
    traded: old,
    sticker,
    shiny,
    duplicate,
    xp,
    xpTotal,
    coins: Number(coinsNow) || 0,
    cost,
    boost,
  };
}

// Burns one spare copy of its kind for coins, if the player still has it (KEYS[1] the player;
// ARGV: sticker id, coins, 1 to burn a Shiny copy; spare): 1 done, -1 no such spare copy.
const BURN_SCRIPT = `
local n = tonumber(redis.call('HGET', KEYS[1], 'c:' .. ARGV[1]) or '0')
local s = tonumber(redis.call('HGET', KEYS[1], 's:' .. ARGV[1]) or '0')
if ARGV[3] == '1' then
  if s < 2 then return -1 end
elseif n - s < 2 then return -1 end
redis.call('HINCRBY', KEYS[1], 'c:' .. ARGV[1], -1)
if ARGV[3] == '1' then redis.call('HINCRBY', KEYS[1], 's:' .. ARGV[1], -1) end
redis.call('HINCRBY', KEYS[1], 'coins', tonumber(ARGV[2]))
return 1`;

/**
 * A player burns one spare copy of its kind (a Shiny one if `shiny`; see spare) for its burn
 * value in coins (burnValue, today's rarity). Returns { result: 'none' } (no such spare copy any
 * more) or { result: 'ok', sticker, shiny, gained, coins } (coins: now).
 */
export async function burn({ uid, name, sticker: id, shiny = false, env = process.env }) {
  const k = keys(env, uid);
  const stickers = await currentStickers({ env });
  const sticker = stickers.find((s) => s.id === id);
  if (!sticker) return { result: 'none' };
  const gained = burnValue(sticker.rarity, shiny);
  const [done, coins] = await store(
    [
      ['EVAL', BURN_SCRIPT, 1, k.player, String(id), gained, shiny ? '1' : '0'],
      ['HGET', k.player, 'coins'],
    ],
    { env },
  );
  if (Number(done) !== 1) return { result: 'none' };
  await noteEarned('burn', gained, { env });
  await store([['HSET', k.player, 'name', String(name).slice(0, 60)]], { env });
  return { result: 'ok', sticker, shiny: Boolean(shiny), gained, coins: Number(coins) || 0 };
}

/**
 * Merging (owner, 2026-12-19: 5 → random, "better too much scarcity than too little"; Shiny 3 →
 * random Shiny, so the most dedicated finish a Shiny book in about a year): MERGE_NEED[kind]
 * spare copies of one kind (plain or Shiny) and one rarity (today's; any stickers of it, the
 * last plain copy and the last Shiny of each always kept, and the copies kept for alt art not
 * yet unlocked, altHeld) become one sticker of the next rarity
 * up, at random among that rarity's (it may be one the player has), Shiny from Shiny copies.
 * Relics don't merge. A duplicate's way forward besides burning it for coins.
 */
export const MERGE_NEED = { plain: 5, shiny: 3 };
export const MERGE_UP = { common: 'uncommon', uncommon: 'rare', rare: 'epic', epic: 'relic' };

/** A player's spare copies of a sticker, of one kind (the last of each kind kept). */
const spareCopies = (got, shiny) => {
  const s = Number(got?.shiny) || 0;
  return Math.max(0, (shiny ? s : (Number(got?.n) || 0) - s) - 1);
};

/**
 * The spare copies kept back for a sticker's alt art until the player unlocks it (owner,
 * 2026-12-27: "prevent burn/merging pulling cards that could be used for alt art"):
 * { plain, shiny }, up to ALT_COST.copies in all, regular spares first as the unlock takes
 * them. None for a sticker without alt art, or once it's unlocked. A merge never takes them
 * (it picks the copies itself); burning or trading one is the player's own choice of that
 * sticker, so it is allowed and warned of (altNeeds).
 */
export const altHeld = (sticker, got) => {
  if (!sticker?.alt || !got || got.alt) return { plain: 0, shiny: 0 };
  const plain = Math.min(spareCopies(got, false), ALT_COST.copies);
  return { plain, shiny: Math.min(spareCopies(got, true), ALT_COST.copies - plain) };
};
/**
 * What giving up one spare of that kind (burned or traded) would cost the alt art: '' nothing
 * (it isn't one of the kept ones), 'kept' the alt art couldn't be unlocked any more, or 'shiny'
 * it still could, but with a Shiny copy in the regular one's place (owner, 2026-12-27: "using
 * shinies for alt art is more expensive than using the regular": so that is warned of too, in
 * its own words, and never as if the alt art were lost).
 */
export const altNeeds = (sticker, got, shiny) => {
  const held = altHeld(sticker, got);
  const mine = held[shiny ? 'shiny' : 'plain'];
  if (!mine || spareCopies(got, shiny) > mine) return '';
  const left = spareCopies(got, false) + spareCopies(got, true) - 1;
  return left >= ALT_COST.copies ? 'shiny' : 'kept';
};
/** A player's spare copies of a sticker a merge may take: none of those kept for alt art. */
const mergeable = (sticker, got, shiny) =>
  spareCopies(got, shiny) - altHeld(sticker, got)[shiny ? 'shiny' : 'plain'];

/**
 * Which spare copies a merge of this rarity and kind would use (pure): [{ sticker, n }] adding
 * up to MERGE_NEED[kind], or null if the player hasn't enough. `first`: a sticker to take from
 * first (the page's open sticker); then the stickers with the most spare copies, in set order.
 */
export function mergePlan(player, stickers, rarity, { shiny = false, first = '' } = {}) {
  if (!MERGE_UP[rarity]) return null;
  const pool = stickers
    .map((s, i) => ({ s, spare: mergeable(s, player.stickers?.[s.id], shiny), i }))
    .filter((x) => x.s.rarity === rarity && x.spare > 0)
    .sort((a, b) => (b.s.id === first) - (a.s.id === first) || b.spare - a.spare || a.i - b.i);
  const plan = [];
  let left = MERGE_NEED[shiny ? 'shiny' : 'plain'];
  for (const { s, spare } of pool) {
    if (!left) break;
    const n = Math.min(spare, left);
    plan.push({ sticker: s, n });
    left -= n;
  }
  return left ? null : plan;
}

/** Spare copies a player has of each rarity that merges: { plain: { common: 7, … }, shiny }. */
export function mergeSpares(player, stickers) {
  const out = { plain: {}, shiny: {} };
  for (const r of Object.keys(MERGE_UP)) out.plain[r] = out.shiny[r] = 0;
  for (const s of stickers) {
    if (!MERGE_UP[s.rarity]) continue;
    const got = player.stickers?.[s.id];
    out.plain[s.rarity] += mergeable(s, got, false);
    out.shiny[s.rarity] += mergeable(s, got, true);
  }
  return out;
}

// Takes the planned spare copies, if the player still has every one, and gives the new sticker
// (KEYS[1] the player; ARGV[1] 1 for Shiny copies, then the new sticker's id and GIVE's four,
// then threes of sticker id, copies, and the copies its alt art keeps (0 if it has none)):
// GIVE's answer done, -1 a copy no longer spare (nothing taken). A Shiny copy taken lowers both
// counts (c: is every copy, s: the Shiny ones). The alt art's copies are counted here too, as
// altHeld does (regular spares first; none once a: says it's unlocked): the plan is made from
// what was read a moment before, and two merges at once, or a burn between, would else have
// taken them (2026-12-27).
const MERGE_SCRIPT = `${GIVE_LUA}
local shiny = ARGV[1] == '1'
for i = 7, #ARGV, 3 do
  local n = tonumber(redis.call('HGET', KEYS[1], 'c:' .. ARGV[i]) or '0')
  local s = tonumber(redis.call('HGET', KEYS[1], 's:' .. ARGV[i]) or '0')
  local plain = math.max(0, n - s - 1)
  local shinies = math.max(0, s - 1)
  local keep = tonumber(ARGV[i + 2])
  if keep > 0 and redis.call('HEXISTS', KEYS[1], 'a:' .. ARGV[i]) == 1 then keep = 0 end
  local keptPlain = math.min(plain, keep)
  local keptShiny = math.min(shinies, keep - keptPlain)
  local spare = shiny and (shinies - keptShiny) or (plain - keptPlain)
  if spare < tonumber(ARGV[i + 1]) then return -1 end
end
for i = 7, #ARGV, 3 do
  redis.call('HINCRBY', KEYS[1], 'c:' .. ARGV[i], -tonumber(ARGV[i + 1]))
  if shiny then redis.call('HINCRBY', KEYS[1], 's:' .. ARGV[i], -tonumber(ARGV[i + 1])) end
end
return GIVE(ARGV[2], shiny, ARGV[3], ARGV[4], ARGV[5], ARGV[6])`;

/**
 * A player merges spare copies of a rarity (Shiny ones if `shiny`) into a random sticker of the
 * next (mergePlan; `first` taken from first). Returns { result: 'none' } (too few spares, or a
 * relic) or { result: 'ok', used: [{ sticker, n }], sticker, rarity, shiny, duplicate, xp,
 * xpTotal, boost }.
 */
export async function merge({
  uid,
  name,
  rarity,
  shiny = false,
  first = '',
  rand = Math.random,
  now = Date.now(),
  env = process.env,
}) {
  const k = keys(env, uid);
  const stickers = await currentStickers({ env });
  const up = MERGE_UP[rarity];
  const pool = stickers.filter((s) => s.rarity === up);
  if (!up || !pool.length) return { result: 'none' };
  shiny = Boolean(shiny);
  const plan = mergePlan(await readPlayer(uid, { env }), stickers, rarity, { shiny, first });
  if (!plan) return { result: 'none' };
  // Chosen before anything is taken, so one script takes the copies and gives it
  const sticker = pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
  const [done] = await store(
    [
      [
        'EVAL',
        MERGE_SCRIPT,
        1,
        k.player,
        shiny ? '1' : '0',
        sticker.id,
        ...giveArgs(up, shiny, name, now),
        ...plan.flatMap((x) => [x.sticker.id, x.n, x.sticker.alt ? ALT_COST.copies : 0]),
      ],
    ],
    { env },
  );
  const got = given(done);
  if (!got) return { result: 'none' };
  const { duplicate, xp, xpTotal, boost } = got;
  const achieved = await tellAchievements(uid, {
    check: !duplicate || shiny,
    waiting: got.waiting,
    env,
  });
  return {
    result: 'ok',
    achieved,
    used: plan,
    sticker,
    rarity: up,
    shiny,
    duplicate,
    xp,
    xpTotal,
    boost,
  };
}

/** What a sticker's alt art costs to unlock (owner, 2026-12-18; first guesses): spare copies
 * (the spare rule: never the last regular copy or the last Shiny; regular ones taken first)
 * and coins. */
export const ALT_COST = { copies: 2, coins: 200 };

/** How many copies a player could give up for alt art ({ n, shiny }): the spares of each kind. */
export const altSpares = (got) => {
  const n = Number(got?.n) || 0;
  const s = Number(got?.shiny) || 0;
  return Math.max(0, n - s - 1) + Math.max(0, s - 1);
};

// Unlocks a sticker's alt art (KEYS[1] the player; ARGV: sticker id, copies, coins): -2 already
// unlocked, -1 too few spare copies, 0 too few coins, 1 done (shown at once). Regular spares go
// first, then Shiny ones, always keeping the last of each kind.
const ALT_SCRIPT = `
if redis.call('HEXISTS', KEYS[1], 'a:' .. ARGV[1]) == 1 then return -2 end
local n = tonumber(redis.call('HGET', KEYS[1], 'c:' .. ARGV[1]) or '0')
local s = tonumber(redis.call('HGET', KEYS[1], 's:' .. ARGV[1]) or '0')
local plain = math.max(0, n - s - 1)
local shiny = math.max(0, s - 1)
local need = tonumber(ARGV[2])
if plain + shiny < need then return -1 end
local coins = tonumber(redis.call('HGET', KEYS[1], 'coins') or '0')
if coins < tonumber(ARGV[3]) then return 0 end
local fromPlain = math.min(plain, need)
local fromShiny = need - fromPlain
redis.call('HINCRBY', KEYS[1], 'coins', -tonumber(ARGV[3]))
redis.call('HINCRBY', KEYS[1], 'c:' .. ARGV[1], -need)
if fromShiny > 0 then redis.call('HINCRBY', KEYS[1], 's:' .. ARGV[1], -fromShiny) end
redis.call('HSET', KEYS[1], 'a:' .. ARGV[1], '1')
return 1`;

/**
 * A player unlocks a sticker's alt art with ALT_COST (spare copies and coins); it's shown in
 * their album at once. Returns { result: 'ok', sticker, coins } (coins left), 'already',
 * 'copies' (too few spares), 'poor' ({ coins, cost }) or 'none' (no alt art).
 */
export async function unlockAlt({ uid, name, sticker: id, env = process.env }) {
  const sticker = STICKERS.find((s) => s.id === id);
  if (!sticker?.alt) return { result: 'none' };
  const k = keys(env, uid);
  const [done, coins] = await store(
    [
      ['EVAL', ALT_SCRIPT, 1, k.player, String(id), ALT_COST.copies, ALT_COST.coins],
      ['HGET', k.player, 'coins'],
    ],
    { env },
  );
  const left = Number(coins) || 0;
  const code = Number(done);
  if (code === -2) return { result: 'already' };
  if (code === -1) return { result: 'copies' };
  if (code === 0) return { result: 'poor', coins: left, cost: ALT_COST.coins };
  await noteSpent('alt', ALT_COST.coins, { item: sticker.id, env });
  await store([['HSET', k.player, 'name', String(name).slice(0, 60)]], { env });
  return { result: 'ok', sticker, coins: left };
}

/**
 * Which picture a player's album shows for a sticker whose alt art they've unlocked: the alt
 * (`shown` true) or the original. Returns { result: 'ok', shown } or { result: 'none' } (not
 * unlocked).
 */
export async function showAlt({ uid, sticker: id, shown, env = process.env }) {
  const k = keys(env, uid);
  const [done] = await store(
    [
      [
        'EVAL',
        "if redis.call('HEXISTS', KEYS[1], 'a:' .. ARGV[1]) == 1 then redis.call('HSET', KEYS[1], 'a:' .. ARGV[1], ARGV[2]) return 1 end return 0",
        1,
        k.player,
        String(id),
        shown ? '1' : '0',
      ],
    ],
    { env },
  );
  return Number(done) === 1 ? { result: 'ok', shown: Boolean(shown) } : { result: 'none' };
}

/**
 * Where a player stands in WLO by XP (the profile card): { place, of }. Ties share a place;
 * players with no XP aren't counted. One scan of the players and one read each (WLO is ~100),
 * which was most of what opening the page or stoking cost; so on Vercel the others' XP is kept
 * in the store for every server (owner, 2027-01-01), at most XP_LIST_MS old, and by each
 * server for XP_PLACE_MS (owner, 2026-12-17). The player's own is read fresh every time.
 * The list names players by ID, so it stays in the store: only { place, of } leaves here.
 */
const XP_LIST_MS = 10 * 60 * 1000;
const XP_PLACE_MS = 2 * 60 * 1000;
const xpListKey = (p) => `${p}xp-list`; // { at, xp: { uid: xp } } (JSON)
const xpSeen = new Map(); // prefix -> { read, at, xp: { uid: xp } }
export async function xpPlace(uid, { env = process.env, now = Date.now() } = {}) {
  const p = lanternPrefix(env);
  const me = `${p}p:${uid}`;
  const shared = memoOn(env);
  const fresh = (list) => Boolean(list?.xp) && now - list.at < XP_LIST_MS;
  if (shared) {
    let seen = xpSeen.get(p);
    const known = fresh(seen) && now - seen.read < XP_PLACE_MS;
    const [raw, kept] = await store(
      [['HGET', me, 'xp'], ...(known ? [] : [['GET', xpListKey(p)]])],
      { env },
    );
    if (!known) {
      const list = parse(kept);
      seen = fresh(list) ? { read: now, at: list.at, xp: list.xp } : null;
      if (seen) xpSeen.set(p, seen);
    }
    if (seen) {
      const xp = { ...seen.xp, [uid]: Number(raw) || 0 };
      return placeAmong(Object.values(xp), xp[uid]);
    }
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
  if (shared) {
    const xp = Object.fromEntries(found.map((k, i) => [k.slice(`${p}p:`.length), xps[i]]));
    xpSeen.set(p, { read: now, at: now, xp });
    // (not kept: the next one reads everyone again)
    await store([['SET', xpListKey(p), JSON.stringify({ at: now, xp }), 'PX', XP_LIST_MS]], {
      env,
    }).catch((err) => console.warn('Lantern: the XP list was not kept:', err.message));
  }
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
function crowdView(b, uid, now) {
  const here = (Array.isArray(b.crowd) ? b.crowd : []).filter((c) => now - c.at < CROWD_MS);
  // Each their own of the townsfolk where it can be: the one after, when theirs is taken by
  // someone who came before (so a player mostly keeps theirs)
  const shown = here.slice(-CROWD_KEEP);
  // (those who chose theirs keep it, even two the same)
  const taken = new Set(shown.map((c) => villagerPick(c.fig)).filter(Boolean));
  const figOf = (c) => {
    if (villagerPick(c.fig)) return villagerPick(c.fig);
    let fig = villagerOf(c.uid);
    for (let i = 0; i < TOWNSFOLK && taken.has(fig); i += 1) fig = (fig % TOWNSFOLK) + 1;
    taken.add(fig);
    return fig;
  };
  return {
    crowd: shown.map((c) => ({
      name: c.name,
      fig: figOf(c),
      at: c.at,
      // Their alliance's tag and 4 or 5 for an R4 or R5, when the game knows (whoNote)
      ...(c.al ? { al: c.al } : {}),
      ...(c.rk ? { rk: c.rk } : {}),
      ...(uid && c.uid === uid ? { mine: true } : {}),
    })),
  };
}
/**
 * A spark round hides the waiting sticker everywhere, its stoker included (owner, 2026-12-31):
 * `veil` on the beacon, { id: the round's, from, until }. The round takes it off as it ends
 * (liftVeil); `until` is for a round that never got to its end.
 */
export const veiled = (b, now) => Boolean(b?.veil && now < b.veil.until);
export function beaconView(b, uid, now, { reveal = false } = {}) {
  const fuel = fuelAt(b, now);
  const away = veiled(b, now);
  // A sticker that just fell, held back from the pages until Discord has it (markHeld): kept
  // out of what a page fetches for itself too, except the stoker's and `revealDrop`'s news
  const hidden =
    !reveal && b.drop?.hold && now < b.drop.hold.until && (!uid || b.drop.hold.uid !== uid);
  return {
    fuel,
    burn: fuel > 0 ? burnOf(b) : 0,
    // A gale's or a thief's extra drain (oil per ms) and until when (the page burns it too)
    drain: fuel > 0 && b.event?.drain && drainEnd(b.event) > now ? b.event.drain : 0,
    drainUntil: fuel > 0 && b.event?.drain ? drainEnd(b.event) : 0,
    // The event (api/_lantern_events.js): names only, never IDs or the thief's barrel
    event: eventView(b, uid, now),
    state: beaconState(fuel),
    // The level now (hours kept lit), the best streak's (and how long it lasted, which is what
    // the page shows), and when the next one comes
    level: levelNow(b, now),
    best: bestLevel(b, now),
    bestFor: bestLit(b, now),
    // When the streak's next milestone comes (api/_lantern_miles.js), so the page asks then
    mileAt: mileNext(b, now)?.at || null,
    levelUpAt:
      fuel > 0 && b.litSince && levelNow(b, now) < MAX_LEVEL
        ? b.litSince + levelNow(b, now) * HOUR
        : null,
    stokes: b.stokes,
    cooldown: COOLDOWN,
    rewardEvery: REWARD_EVERY,
    dropChance: dropChance(fuel),
    // Each flame's, so the page's badge follows the oil between checks
    dropChances: {
      roaring: dropChance(ROARING),
      steady: dropChance(STEADY),
      smoldering: dropChance(1),
    },
    shinyChance: shinyChance(levelNow(b, now)),
    coldAt: coldAt(b, now),
    coldSince: fuel > 0 || !b.at ? null : whenCold(b),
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
          // (the fire shape's, or the sign's a Steward hung over it)
          ...(shapeShown(b, now) ? { shape: shapeShown(b, now) } : {}),
          // and their ember style, with whether it takes their flame's colours
          ...(emberOf(b.last.ember)
            ? { ember: emberOf(b.last.ember), ...(b.last.match ? { emberMatch: true } : {}) }
            : {}),
        }
      : null,
    stokeFuel: STOKE_FUEL,
    relightFuel: RELIGHT_FUEL,
    roaring: ROARING,
    // A waiting drop shows its rarity, not who it is (as in Discord)
    // (the rarity it fell with: rarities follow might and can change from day to day)
    drop:
      b.drop && !hidden && !away
        ? { rarity: dropRarity(b.drop), shiny: Boolean(b.drop.shiny) }
        : null,
    // A spark round hides stickers (said whether or not one waits)
    ...(away ? { away } : {}),
    // A page that looked while one is hidden looks again once it shows (it may have missed
    // the news); says nothing of what fell
    ...(hidden ? { recheck: b.drop.hold.until - now } : {}),
    // Who's been at the fire lately, newest last: a name and which of the townsfolk, no IDs
    ...crowdView(b, uid, now),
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
export async function announceBeacon(
  b,
  { env = process.env, now = Date.now(), act = null, hold = false, reveal = false, show = 0 } = {},
) {
  const cfg = pushConfig(env);
  if (!cfg || !b) return;
  const { recheck: _r, ...view } = beaconView(b, null, now, { reveal });
  // `hold`: a sticker that just fell is left out, told by `revealDrop` once Discord has it
  const job = publishBoard(
    cfg,
    lanternChannel(env),
    {
      now,
      beacon: hold ? { ...view, drop: null } : view,
      ...(act ? { act } : {}),
      ...(show ? { show } : {}), // when the pages show the sticker, all at once (revealDrop)
    },
    'beacon',
  );
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job;
}

/**
 * A sticker that just fell reaches the open pages only once Discord has its message (owner,
 * 2026-12-20: "the game favours the website slightly … balance them, without tipping the
 * scales too far the other way"). The pages hear of a stoke through Ably straight away, while
 * Discord's players see the sticker only after the message is edited (an HTTP call to Discord,
 * then Discord telling its apps). So the news of the stoke leaves the sticker out (`hold`), and
 * this tells it once Discord has accepted the edit (`edit`: that call), to be shown
 * `DROP_REVEAL_MARGIN_MS` later (`show`): every page waits for that one moment, so the sticker
 * isn't seen sooner by those who live nearer the server (owner, 2026-12-29). At most
 * `DROP_REVEAL_MAX_MS` after it was asked for, so a slow Discord can't keep it from the pages
 * for long. The beacon is read again (one store command), so a sticker claimed meanwhile isn't
 * brought back. The player who stoked sees their own sticker at once on either side, as before.
 */
// 1 s (owner, 2026-12-23: "try a 1 second hold on the website for non-stokers"). It was 100 ms;
// the drop timing log showed the server even but the website winning 33 claims of 45, in 0-1 s
// against Discord's 2 s (Discord has still to pass the edit to its apps, and a press there
// comes back through Discord). Halved to 0.5 s the same day (owner: "halve the added delay to
// the site claims"), then 0.2 s (owner: "lower the website's claim delay further? Maybe 200ms").
// 0.25 s with one moment for every page (2026-12-29): about when a page in Europe showed it
// before, and long enough for the news to reach the far ones by then.
export const DROP_REVEAL_MARGIN_MS = 250;
/** The switch for it (Steward Tools: to compare with and without; on unless turned off). */
export async function readDropHold({ env = process.env } = {}) {
  const [v] = await store([['GET', keys(env).dropHold]], { env });
  return v !== '0';
}
export async function saveDropHold(on, { env = process.env } = {}) {
  await store([['SET', keys(env).dropHold, on ? '1' : '0']], { env });
}
export const DROP_REVEAL_MAX_MS = 2000;
/**
 * Marks a held sticker on the beacon as it's saved: who stoked (they see it at once) and until
 * when a page's own look leaves it out (`beaconView`). The pages are told by `revealDrop` once
 * Discord has accepted its edit, which usually takes about 300 ms: this is that plus the
 * margin, so a page fetching the game's state can't see the sticker much before the others are
 * told (owner, 2026-12-23: close the gap the 1 s hold left).
 */
const DROP_HIDE_MS = DROP_REVEAL_MARGIN_MS + 300;
/** After a page's claim that took nothing, how long before that player's next is looked at. */
export const CLAIM_MISS_MS = 1000;
/**
 * A script that sent claims without waiting for a sticker beat a quick person to 11 of 12
 * (2026-12-31, tried locally): one that landed in the hold counted from the hold's end. A page
 * offers Claim only while a sticker shows, so a person misses about once a sticker; each further
 * miss since the same last claim doubles the wait, up to this, and a claim sent during the wait
 * is one more miss, so sending them without a break never gets a look.
 */
export const CLAIM_MISS_MAX_MS = 30 * 1000;
const CLAIM_MISSES_KEEP_MS = 10 * 60 * 1000;
/** The last part of a hold, when a page may just have been told: a claim then waits for its end. */
const HOLD_GRACE_MS = 300;
// KEYS: the wait, the misses since the last claim; ARGV: the first wait, the longest, how long
// the misses are kept
const CLAIM_MISS_SCRIPT = `
local n = redis.call('INCR', KEYS[2])
redis.call('PEXPIRE', KEYS[2], ARGV[3])
local ms = math.min(tonumber(ARGV[1]) * 2 ^ math.min(n - 1, 10), tonumber(ARGV[2]))
redis.call('SET', KEYS[1], '1', 'PX', string.format('%d', ms))
return n`;
const markHeld = (drop, now, uid = '') => ({ ...drop, hold: { uid, until: now + DROP_HIDE_MS } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** How long a page may go on showing a sticker after a round hid it: a press then is honest. */
const VEIL_LATE_MS = 1500;
/** About how long Discord takes to show the Claim button again (as in DROP_HIDE_MS). */
const VEIL_BACK_MS = 300;
/** A press on a private answer's button, there all along, waits about as long as it takes to see it. */
const VEIL_PRIVATE_MS = 400;

/** A spark round has started: the sticker hidden (`veiled`) from `from`, when it began. */
export const setVeil = ({ id, from, until, env = process.env }) =>
  changeBeacon((b) => ({ beacon: { ...b, veil: { id, from, until } } }), { env });

/**
 * The round has ended: a waiting sticker comes back as one that just fell, for everyone at once
 * (its stoker has no head start by now). `restore(drawn)` puts Discord's message back, calling
 * `drawn` once it's there. A press from before that (`back`: the Claim button in the stoker's
 * private answer) takes nothing. One that fell during the round has its phone alert now.
 */
export async function liftVeil({ id, restore = null, env = process.env }) {
  const [off] = await store([['GET', keys(env).dropHold]], { env }).catch(() => []);
  const held = off !== '0';
  let fell = false;
  const out = await changeBeacon(
    ({ veil, ...b }) => {
      if (veil?.id !== id) return null;
      if (!b.drop) return { beacon: b };
      const { hold: _h, veiled: during, ...drop } = b.drop;
      const now = Date.now();
      fell = Boolean(during);
      const back = { ...drop, back: now + VEIL_BACK_MS };
      return { beacon: { ...b, drop: held ? markHeld(back, now) : back } };
    },
    { env },
  ).catch((err) => {
    console.error('Lantern: the sticker was not brought back:', err.message);
    return null;
  });
  let drawn;
  const edit = new Promise((r) => (drawn = r));
  const restored = Promise.resolve(restore?.(drawn)).finally(drawn);
  const drop = out?.beacon?.drop;
  if (drop) {
    const told = held ? revealDrop({ env, edit }) : null;
    await Promise.all([
      noteShown(lanternPrefix(env), { drop: { at: drop.at }, edit, told, by: '' }, { env }),
      fell &&
        Promise.resolve(told).then(() =>
          alertLater('drop', { prefix: lanternPrefix(env), env, ttl: 60 }),
        ),
    ]);
  }
  await restored;
}
export async function revealDrop({ env = process.env, edit = null } = {}) {
  try {
    await Promise.race([
      Promise.resolve(edit).catch(() => null),
      wait(DROP_REVEAL_MAX_MS - DROP_REVEAL_MARGIN_MS),
    ]);
    const show = Date.now() + DROP_REVEAL_MARGIN_MS;
    const { beacon } = await readBeacon({ env });
    await announceBeacon(beacon, { env, reveal: true, show: beacon?.drop ? show : 0 });
    return show; // for the drop timing log
  } catch (err) {
    console.error('Lantern: the sticker was not told to the pages:', err.message);
    return null;
  }
}

/**
 * After a sticker fell (`drop`, from: web, activity, discord or wild): told to the pages once
 * Discord has it if `held` (revealDrop), and put in the drop timing log while the engagement
 * tracker counts (api/_lantern_engage.js logDrop). `edit`: Discord's game message being updated.
 */
export async function followDrop({ env = process.env, edit = null, drop, from, held, uid = '' }) {
  if (drop?.veiled) return; // it fell during a spark round, which tells of it at its end
  const told = held ? revealDrop({ env, edit }) : null;
  // Phone alerts (api/_lantern_alerts.js), for devices that asked for stickers: once the pages
  // have it, so a phone is never ahead of Discord either
  const alert = Promise.resolve(told).then(async (show) => {
    if (show) await wait(show - Date.now());
    return alertLater('drop', { prefix: lanternPrefix(env), env, ttl: 60, except: uid });
  });
  await Promise.all([
    told,
    alert,
    logDrop(lanternPrefix(env), { drop, from, held, edit, told }, { env }),
    noteShown(lanternPrefix(env), { drop, edit, told, by: uid }, { env }), // the press timing
  ]);
}

/**
 * Who did what, for the pages' live feed (owner, 2026-12-20: '"X stoked" with a profile
 * picture … rising and fading'): the kind, their name in the game and their Discord picture
 * (owner: fine, everyone who can open the page is in the same Discord community), only their
 * own (`ownAvatar`); never their ID as such. `more`: a claim's sticker.
 */
export function actOf(kind, { name, avatar, uid, tab }, more = {}) {
  return {
    kind,
    name: String(name || '').slice(0, 40),
    avatar: ownAvatar(avatar, uid) ? avatar : '',
    // The page tab it came from (a random word the page makes, nothing about the player), so
    // that tab alone leaves it out: the player's own stokes in Discord or another tab show
    ...(/^[a-z0-9]{6,16}$/.test(tab || '') ? { tab } : {}),
    ...more,
  };
}

/**
 * Something done away from the fire (a spare burned, a merge, a streak reward claimed), told to
 * the open pages for their live feed alone (owner, 2026-12-31: the site didn't show others
 * merging or burning). Its own kind of news: the beacon hasn't changed, so it isn't read or sent.
 * Nothing without Ably; finished after the answer where Vercel allows.
 */
export async function announceAct(act, { env = process.env } = {}) {
  const cfg = pushConfig(env);
  if (!cfg) return;
  const job = publishBoard(cfg, lanternChannel(env), { act }, 'act');
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job;
}

/** A Discord picture address of this player's own (or Discord's default ones), else false. */
export function ownAvatar(url, uid) {
  if (!AVATAR.test(String(url || '')) || !/^\d{1,25}$/.test(String(uid || ''))) return false;
  return (
    url.includes(`/avatars/${uid}/`) ||
    url.includes(`/users/${uid}/avatars/`) ||
    /\/embed\/avatars\/\d\.png/.test(url)
  );
}

/**
 * The daily bonus (owner, 2026-12-19, "the small catch-up bonus"): a player's first stoke each
 * UTC day that earns rewards also gives them a sticker, rolled as a drop (rarity odds, Shiny
 * by the beacon's level and the Hearth's Lucky Embers), straight into their album. One more
 * find a day for everyone, which matters most to those who play least. `daily` on the player
 * holds the day it was last given; DAILY_SCRIPT sets it once (1), or 0 if it's already today's.
 */
// (2026-12-24: the sticker is given in the same script that marks the day; it was a second
// request, and a failure between the two lost that day's bonus. ARGV[2] the sticker, ARGV[3]
// '1' if Shiny; answers its copies now.)
const DAILY_SCRIPT = `
if redis.call('HGET', KEYS[1], 'daily') == ARGV[1] then return 0 end
redis.call('HSET', KEYS[1], 'daily', ARGV[1])
local count = redis.call('HINCRBY', KEYS[1], 'c:' .. ARGV[2], 1)
if ARGV[3] == '1' then redis.call('HINCRBY', KEYS[1], 's:' .. ARGV[2], 1) end
return count`;
export const utcDay = (now) => new Date(now).toISOString().slice(0, 10);

/**
 * Where a player (readPlayer) stands with today's sticker (pure; owner, 2026-12-27): 'ready' (the
 * next stoke gives it), 'wait' (once their stokes earn rewards again, at `at`) or 'done' (the
 * next one's day starts at `at`). The page works it out the same way (js/lantern.js drawDaily).
 */
export function dailyState(p, now) {
  if (p.daily === utcDay(now))
    return { state: 'done', at: Date.parse(`${p.daily}T00:00:00Z`) + 24 * HOUR };
  return p.rewardAt > now ? { state: 'wait', at: p.rewardAt } : { state: 'ready', at: now };
}

/** The daily bonus, if today's is still owed: { sticker, rarity, shiny, duplicate, xp } or null. */
async function dailyBonus({ k, stickers, hearth, level, now, rand, boost, last, env }) {
  // Off only for older tests that count every sticker a stoke gives (as LANTERN_REROLL_ON)
  if (env.LANTERN_DAILY_OFF === '1') return null;
  // (`last`: the day read with the stoke, so most stokes ask the store nothing here)
  if (last === utcDay(now)) return null;
  const sticker = rollSticker(rand, stickers);
  const shiny = rand() < shinyChance(level) + LUCKY_STEP * (hearth.lucky || 0);
  const [count] = await store(
    [['EVAL', DAILY_SCRIPT, 1, k.player, utcDay(now), sticker.id, shiny ? '1' : '0']],
    { env },
  );
  if (!(Number(count) > 0)) return null; // another stoke of theirs had it meanwhile
  const duplicate = Number(count) > 1;
  const xp = boosted(stickerXp(sticker.rarity, { shiny, duplicate }), boost);
  await store(
    [
      ['HINCRBY', k.player, 'xp', xp],
      ...countCmds(lanternPrefix(env), k.uid, 'stickers', 1, now),
      ...(shiny ? countCmds(lanternPrefix(env), k.uid, 'shiny', 1, now) : []),
    ],
    { env },
  );
  return { sticker, rarity: sticker.rarity, shiny, duplicate, xp };
}

// The race for a stoke (owner, 2026-12-29): one pressed within STOKE_RACE_MS of the button
// opening waits for the others made then, as a claim does, and the earliest wins. Any later one
// is the first to arrive, at once, unless such a race is still being decided: then it joins it.
const STOKE_RACE_MS = 1000;
// A page opens its button by its own idea of the server's clock, which can be a little out: a
// press this early counts as made when it opened. Any earlier is refused, however long it took
// to get here.
const STOKE_EARLY_MS = 100;

/**
 * A stoke's turn: whether it was pressed too early ({ early: true }), else, once any race for it
 * is decided, { }. The loser of a race then finds the fire stoked (or, if the winner's own
 * request failed, may stoke).
 */
async function stokeTurn(beacon, { uid, name, now, at, where, env }) {
  const opened = beacon?.next || 0;
  if (!opened || fuelAt(beacon, now) <= 0) return {};
  if (at < opened - STOKE_EARLY_MS) return { early: true };
  const since = at - opened;
  if (since >= 2 * STOKE_RACE_MS + RACE_MS) return {};
  if (now < opened) await wait(opened - now);
  const race = await pressRace(`stoke:${opened}`, {
    uid,
    name,
    at: Math.max(at, opened),
    kind: 'stoke',
    where,
    join: since >= STOKE_RACE_MS,
    env,
  });
  if (race.won || race.none) return {};
  for (const until = Date.now() + BUSY_MS / 2; Date.now() < until; await pause()) {
    const { beacon: b } = await readBeacon({ env });
    if (b.next !== opened) break;
  }
  return {};
}

/**
 * A player stokes (`at`: when it was pressed, api/_press_stamp.js; `where`: from where,
 * api/_lantern_races.js). Returns { wait: 'cooldown' | 'twice', until } when they can't (the shared
 * cooldown runs, or they stoked last), else the stoke's outcome (applyStoke) with the
 * player's XP after it ({ xpTotal }) and the daily bonus's sticker if it was today's first
 * rewarded stoke ({ daily }). `steward`: they are one now, so a fire shape they are trying
 * counts (`trial`, api/_lantern_flames.js). `day`: the date where the player is, if their page
 * said; the stamps the stoke earned are in `stamps` (api/_lantern_stamps.js).
 */
export async function stoke({
  uid,
  name,
  avatar = '',
  tab = '',
  steward = false,
  now = Date.now(),
  at = now,
  where = '??',
  via = '',
  day = '',
  who = null, // whose they are, from a login pass (whoNote); null: as the note kept says
  rand = Math.random,
  env = process.env,
}) {
  const k = keys(env, uid);
  let turn = false; // whether they have had their turn (stokeTurn)
  for (let until = Date.now() + BUSY_MS; Date.now() < until; await pause()) {
    const [raw, rarity, hearth, mine, holdOff] = await store(
      [
        ['GET', k.beacon],
        ['GET', k.rarity],
        ['HGETALL', k.hearth],
        [
          'HMGET',
          k.player,
          'boost',
          'boostUntil',
          'flame',
          'rewardAt',
          'ach',
          'achNew',
          'flames',
          'dark',
          'villager',
          'daily',
          'ember',
          'embers',
          'emberMatch',
          'star',
          'starMatch',
          'trial',
          'shape',
          'shapes',
          'shapeOwn',
          'mile',
          'who',
        ],
        ['GET', k.dropHold],
      ],
      { env },
    );
    // (the wait's last moment is let through: stokeTurn says whether it was pressed too early)
    const blocked = mayStoke(parse(raw), uid, turn ? now : now + STOKE_EARLY_MS);
    if (blocked) return blocked;
    if (!turn) {
      const from = Date.now();
      const { early } = await stokeTurn(parse(raw), { uid, name, now, at, where, env });
      if (early) return { wait: 'cooldown', until: parse(raw).next };
      turn = true;
      now += Date.now() - from;
      until += Date.now() - from;
      if (Date.now() - from > 1) continue; // the fire as it is now
    }
    const stickers = withRarities(rarity);
    const hearthAt = hearthNow(flatHash(hearth), now);
    const trial = steward ? trialOf(mine?.[15], now) : null;
    const wears = {
      flame: mine?.[2],
      flames: String(mine?.[6] || '').split(','),
      dark: mine?.[7],
      star: mine?.[13],
      starMatch: mine?.[14],
      shape: mine?.[16],
      shapes: String(mine?.[17] || '').split(','),
      shapeOwn: mine?.[18],
    };
    // (a Steward trying a fire shape: that; else the shape they wear, if any)
    const shape = trial || shapeLook(wornShape(wears).look);
    const out = applyStoke(parse(raw), {
      now,
      uid,
      name,
      rand,
      stickers,
      hearth: hearthAt,
      // The look they stoke in: their colour, with black or Starfire over it if those are on
      // (in a fire shape: that, and the look nearest to it)
      flame: shape ? shape.flame : wornFlame(wears).look,
      shape: shape?.shape,
      ember: wornEmber({ ember: mine?.[10], embers: mine?.[11], emberMatch: mine?.[12] }),
      rewardAt: mine?.[3],
      fig: mine?.[8],
      who: whoNow(who, mine?.[20]),
    });
    // A sticker that fell: told once Discord has it (revealDrop, by the caller, when `held`),
    // unless a Steward turned that off (Steward Tools' engagement card)
    const held = Boolean(out.dropped) && holdOff !== '0';
    if (held) out.beacon.drop = markHeld(out.beacon.drop, now, uid);
    if (out.dropped && veiled(out.beacon, now))
      out.beacon.drop = { ...out.beacon.drop, veiled: true };
    // A frozen sticker by the fire: every stoke melts it (api/_lantern_events.js)
    const melt = meltIce(out.beacon, { uid, name, via, now, rand });
    if (melt) out.beacon = melt.beacon;
    const [saved] = await store(
      [['EVAL', SAVE_SCRIPT, 1, k.beacon, raw || '', JSON.stringify(out.beacon)]],
      { env },
    );
    if (Number(saved) !== 1) continue; // someone else stoked or claimed meanwhile
    await keepWho(k, who, mine?.[20], env);
    out.held = held;
    await announceBeacon(out.beacon, {
      env,
      now,
      act: actOf(out.relit ? 'relight' : 'stoke', { name, avatar, uid, tab }),
      hold: out.held,
    });
    if (melt) out.melt = await payMelt(melt, { uid, now, env });
    const coins = out.rewarded ? (out.relit ? COINS.relight : COINS.stoke) : 0;
    // An Ember Market booster multiplies the XP
    const boost = out.rewarded ? boostOf({ boost: mine?.[0], boostUntil: mine?.[1] }, now) : null;
    out.xp = boosted(out.xp, boost);
    const daily = out.rewarded
      ? await dailyBonus({
          k: { ...k, uid },
          stickers,
          hearth: hearthAt,
          level: out.beacon.level,
          now,
          rand,
          boost,
          last: mine?.[9],
          env,
        })
      : null;
    const [xpTotal, , times, coinsTotal] = await store(
      [
        ['HINCRBY', k.player, 'xp', out.xp],
        [
          'HSET',
          k.player,
          'name',
          String(name).slice(0, 60),
          'rewardAt',
          String(out.rewardAt),
          // Towards the streak's next milestone (nobody stokes twice at once, so read, then set)
          'mile',
          countStoke(mine?.[19], out.beacon, now),
        ],
        ['HINCRBY', k.player, out.relit ? 'relights' : 'stokes', 1],
        ['HINCRBY', k.player, 'coins', coins],
        ...countCmds(lanternPrefix(env), uid, 'stokes', 1, now),
      ],
      { env },
    );
    await noteEarned(out.relit ? 'relight' : 'stoke', coins, { now, env });
    const { earnStamps } = await import('./_lantern_stamps.js');
    const stamps = await earnStamps(uid, { now, day, env });
    // Earned-title achievements: this stoke's count past one, the daily sticker a new kind or a
    // Shiny, or some waiting from a gift or spark round
    const { reachesAchievement } = await import('./_lantern_titles.js');
    const told = String(mine?.[4] || '').split(',');
    const achieved = await tellAchievements(uid, {
      check:
        reachesAchievement(out.relit ? 'relights' : 'stokes', Number(times), told) ||
        Boolean(daily && (!daily.duplicate || daily.shiny)),
      waiting: Boolean(mine?.[5]),
      env,
    });
    return {
      ...out,
      achieved,
      boost,
      xpTotal: Number(xpTotal),
      coins,
      coinsTotal: Number(coinsTotal),
      next: out.beacon.next,
      daily,
      ...(stamps.length ? { stamps } : {}),
    };
  }
  throw new Error('The beacon was too busy: try again.');
}

/**
 * The 5-minute check's roll for a sticker falling on its own (applyWildDrop), saved only if
 * the beacon is unchanged meanwhile (a stoke or claim at the same moment wins; the roll is
 * then simply lost). Returns { drop, event } (what's new: a drop, an event), or null.
 */
export async function wildDrop({
  now = Date.now(),
  rand = Math.random,
  env = process.env,
  also = null,
} = {}) {
  const k = keys(env);
  const [raw, rarity, hearth, holdOff] = await store(
    [
      ['GET', k.beacon],
      ['GET', k.rarity],
      ['HGETALL', k.hearth],
      ['GET', k.dropHold],
    ],
    { env },
  );
  const before = { ...newBeacon(), ...(parse(raw) || {}) };
  const all = withRarities(rarity);
  const fell = applyWildDrop(before, {
    now,
    rand,
    stickers: all,
    hearth: hearthNow(flatHash(hearth), now),
  });
  const held = Boolean(fell?.drop) && holdOff !== '0'; // revealDrop, by the caller
  if (held) fell.drop = markHeld(fell.drop, now);
  if (fell?.drop && veiled(fell, now)) fell.drop = { ...fell.drop, veiled: true };
  const save = async (next, script, ...more) => {
    const args = [1 + more.length, k.beacon, ...more, raw || '', JSON.stringify(next)];
    return Number((await store([['EVAL', script, ...args]], { env }))[0]);
  };
  // `also`: more for the same check, in the same save (an event starting: api/_lantern_events.js).
  // Not during a spark round (owner, 2027-01-01): a later check brings it, and the sticker falls alone
  let b = also && also(fell || before, { now, rand, stickers: all });
  let saved = b ? await save(b, EVENT_SAVE_SCRIPT, k.round) : -1;
  if (saved === -1 && fell) {
    b = fell;
    saved = await save(b, SAVE_SCRIPT);
  }
  if (saved !== 1) return null;
  await announceBeacon(b, { env, now, hold: held });
  const event = b.event && b.event !== before.event ? b.event : null;
  if (event) await alertEvent(lanternPrefix(env), event, { env, now }); // phone alerts
  // An event that waited at a cold fire, now replaced (by the rescue caravan): over for good
  const was = before.event;
  const over = event && was && !was.end && now < was.until ? was : null;
  return { held, drop: fell ? b.drop : null, event, over };
}

/**
 * A change to the beacon (pure `change(beacon)`: { beacon, ...out }, or null for none), saved
 * only if nobody changed it meanwhile (else tried again), then told to the open pages.
 * Returns `out` (with the beacon), or null when there was nothing to change.
 */
export async function changeBeacon(
  change,
  { env = process.env, now = Date.now(), act = null } = {},
) {
  const k = keys(env);
  for (const until = Date.now() + BUSY_MS; Date.now() < until; await pause()) {
    const [raw] = await store([['GET', k.beacon]], { env });
    const out = change({ ...newBeacon(), ...(parse(raw) || {}) });
    if (!out?.beacon) return out || null;
    const [saved] = await store(
      [['EVAL', SAVE_SCRIPT, 1, k.beacon, raw || '', JSON.stringify(out.beacon)]],
      { env },
    );
    if (Number(saved) !== 1) continue;
    // `act`: who did it, for the pages' feed (a function of the change's answer)
    await announceBeacon(out.beacon, { env, now, act: typeof act === 'function' ? act(out) : act });
    return out;
  }
  throw new Error('The beacon was too busy: try again.');
}

/** A player's hash key (for rewards written elsewhere, e.g. api/_lantern_events.js). */
export const playerKey = (uid, env = process.env) => keys(env, uid).player;

/**
 * A press put in a race (RACE_SCRIPT; `key`: `race:<what it's for>`), and its end waited for:
 * { won, best: the name of whoever is ahead }, or { none: true } when `join` found none to join.
 * The winner's request counts the race (`kind`, `where`: api/_lantern_races.js).
 */
export async function pressRace(
  key,
  { uid, name, at, kind = '', where = '??', join = false, env = process.env },
) {
  const full = `${lanternPrefix(env)}race:${key}`;
  const who = String(name).slice(0, 60);
  const args = [String(uid), Math.round(at), who, RACE_MS, RACE_KEEP_MS, where, join ? '1' : '0'];
  const [entered] = await store([['EVAL', RACE_SCRIPT, 1, full, ...args]], { env });
  const left = Number(entered?.[0]);
  if (left === -2) return { won: false, none: true };
  if (left >= 0) await wait(left + 5);
  const [flat] = await store([['HGETALL', full]], { env });
  const race = flatHash(flat);
  const won = left >= 0 && race.uid === String(uid);
  if (won) {
    const wheres = Object.keys(race)
      .filter((f) => f.startsWith('p:'))
      .map((f) => race[f]);
    const turned = race.first !== race.uid;
    await store(raceCmds(lanternPrefix(env), { kind, wheres, won: race[`p:${uid}`], turned }), {
      env,
    }).catch((err) => console.warn('Lantern: race not counted:', err.message));
  }
  return { won, best: race.name || '' };
}

/**
 * A claim put in the race for a waiting sticker, and its end waited for:
 * { won: true }, or { won: false, lastClaim } once the winner's claim is saved (so what the
 * loser is then shown no longer has the sticker).
 */
async function enterRace(drop, { uid, name, at, where, env }) {
  const { won, best } = await pressRace(drop.at || 0, {
    uid,
    name,
    at,
    kind: 'sticker',
    where,
    env,
  });
  if (won) return { won };
  for (const until = Date.now() + BUSY_MS / 2; Date.now() < until; await pause()) {
    const { beacon } = await readBeacon({ env });
    if (beacon?.drop?.at === drop.at) continue;
    if (beacon?.lastClaim?.dropAt === drop.at) return { won: false, lastClaim: beacon.lastClaim };
    break;
  }
  const { sticker, shiny } = drop;
  return {
    won: false,
    lastClaim: { name: best, sticker, shiny, at: Date.now(), dropAt: drop.at },
  };
}

/**
 * A player claims the waiting sticker: first come, first served. Returns { gone, lastClaim }
 * when there's none (someone was quicker), else { sticker, rarity, shiny, duplicate, spare, xp,
 * xpTotal } (rarity: the one it fell with, which its XP follows; spare: the player now has a
 * spare copy of it, of either kind, to reroll; after: ms since it fell).
 */
export async function claim({
  uid,
  name,
  avatar = '',
  tab = '',
  page = false,
  now = Date.now(),
  at = now, // when they pressed (api/_press_stamp.js), which the race goes by
  where = '??', // from where (api/_lantern_races.js)
  privately = false, // the Claim button in the stoker's private answer
  who = null, // whose they are, from a login pass (whoNote); null: as the note kept says
  env = process.env,
}) {
  const k = keys(env, uid);
  // A page's claim (2026-12-23: the hold was only kept by what a page is shown, so a request
  // sent by hand could take a sticker before any page or Discord showed it): not until the
  // sticker's hold is over, and not straight after a miss (CLAIM_MISS_MAX_MS)
  const missed = `${lanternPrefix(env)}cm:${uid}`;
  const miss = (last) => {
    const since = `${missed}:${last?.dropAt || last?.at || 0}`;
    const waits = [CLAIM_MISS_MS, CLAIM_MISS_MAX_MS, CLAIM_MISSES_KEEP_MS];
    return store([['EVAL', CLAIM_MISS_SCRIPT, 2, missed, since, ...waits]], { env });
  };
  let won = 0; // the sticker (when it fell) whose race they have won
  for (let until = Date.now() + BUSY_MS; Date.now() < until; await pause()) {
    // (their chosen one of the townsfolk, for the scene's list)
    const [raw, [fig, keptWho] = [], quick] = await store(
      [
        ['GET', k.beacon],
        ['HMGET', k.player, 'villager', 'who'],
        ...(page ? [['GET', missed]] : []),
      ],
      { env },
    );
    // Hidden by a spark round, unless they pressed before it began. No page shows the button
    // by then, but for a moment: a later claim from one is a guess, so a miss
    const seen = parse(raw);
    if (veiled(seen, now) && at >= seen.veil.from) {
      if (page && (quick || at > seen.veil.from + VEIL_LATE_MS)) {
        await miss(seen.lastClaim);
        return { gone: true, lastClaim: null, early: true };
      }
      return { gone: true, lastClaim: null, veiled: true };
    }
    if (!page && at - (privately ? VEIL_PRIVATE_MS : 0) < (seen?.drop?.back || 0))
      return { gone: true, lastClaim: null, veiled: true };
    if (page) {
      const hold = seen?.drop?.hold;
      const held = hold && now < hold.until && hold.uid !== uid;
      // (pressed before any page can have shown it: a guess, so a miss)
      if (quick || (held && at < hold.until - HOLD_GRACE_MS)) {
        await miss(parse(raw)?.lastClaim);
        return { gone: true, lastClaim: null, early: true };
      }
      // Still held: the claim waits its turn rather than being refused, since the pages may
      // be told a moment before the hold's end and a quick honest press mustn't lose by it
      if (held) {
        const ms = Math.min(hold.until - now, DROP_REVEAL_MAX_MS);
        await wait(ms);
        now += ms;
        until += ms;
        at = Math.max(at, hold.until); // (nobody pressed what wasn't shown yet)
        continue;
      }
    }
    // The race: decided once every press made in time has had time to get here
    const drop = parse(raw)?.drop;
    let lost = null;
    if (drop && won !== drop.at) {
      const from = Date.now();
      const race = await enterRace(drop, { uid, name, at, where, env });
      now += Date.now() - from;
      until += Date.now() - from;
      if (race.won) {
        won = drop.at;
        continue; // the beacon as it is now (someone may have stoked meanwhile)
      }
      lost = race.lastClaim;
    }
    const out = lost
      ? null
      : applyClaim(parse(raw), { now, name, uid, fig, who: whoNow(who, keptWho) });
    if (!out) {
      const lastClaim = lost || parse(raw)?.lastClaim || null;
      if (page) await miss(lastClaim);
      // Pressed just after someone else's claim: a snatch on the leaderboard
      await countSnatch(lanternPrefix(env), { uid, lastClaim, now, env }).catch((err) =>
        console.warn('Lantern: snatch not counted:', err.message),
      );
      if (lastClaim) delete lastClaim.uid;
      return { gone: true, lastClaim };
    }
    const sticker = STICKERS.find((s) => s.id === out.drop.sticker) || STICKERS[0];
    const [saved] = await store(
      [
        [
          'EVAL',
          CLAIM_SCRIPT,
          2,
          k.beacon,
          k.player,
          raw || '',
          JSON.stringify(out.beacon),
          sticker.id,
          out.drop.shiny ? '1' : '0',
        ],
      ],
      { env },
    );
    if (Number(saved?.[0]) !== 1) continue;
    const [, count, shinyBefore] = saved;
    await keepWho(k, who, keptWho, env);
    await announceBeacon(out.beacon, {
      env,
      now,
      act: actOf(
        'claim',
        { name, avatar, uid, tab },
        { sticker: out.drop.sticker, rarity: out.drop.rarity, shiny: Boolean(out.drop.shiny) },
      ),
    });
    const [mine] = await store([['HMGET', k.player, 'boost', 'boostUntil', 'achNew']], { env });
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
    cmds.push(...countCmds(lanternPrefix(env), uid, 'stickers', 1, now));
    if (out.drop.shiny) cmds.push(...countCmds(lanternPrefix(env), uid, 'shiny', 1, now));
    const [xpTotal] = await store(cmds, { env });
    // Earned-title achievements: a new kind or a Shiny could bring one; or some are waiting
    const achieved = await tellAchievements(uid, {
      check: !duplicate || out.drop.shiny,
      waiting: Boolean(mine?.[2]),
      env,
    });
    return {
      sticker,
      rarity,
      shiny: out.drop.shiny,
      duplicate,
      spare: hasSpare,
      achieved,
      // How long after it fell (the engagement tracker's time to claim)
      after: out.drop.at ? Math.max(0, at - out.drop.at) : null,
      dropAt: out.drop.at || null, // the drop timing log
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
export const THEMES = ['classic', 'courtyard', 'christmas', 'newyear'];
export const THEME_MODES = ['auto', ...THEMES];

/**
 * The themes with a scene: how wide the brazier stands in it (of the scene's width) and how far
 * its picture's bottom is above the scene's (of the scene's height), so the plinth's widest
 * point (row 337 of 391 in every brazier picture) is on the middle of the scene's round floor;
 * and whose brazier pictures it uses ('' for Classic's plain ones). One place for the Discord
 * pictures (_scripts/lantern_flames.mjs); the page has the same two numbers as --ln-brazier-w
 * and --ln-floor (_css/portal/77-lantern.css), and a check in the build keeps them alike.
 * Courtyard (owner, 2026-12-25): the everyday scene, a Last Asylum style Sanctuary courtyard;
 * its brazier a little smaller (40%: at 46% it "feels too close"), and the plain brazier.
 */
export const SCENES = {
  courtyard: { width: 0.4, floor: 0.113, braziers: '' },
  christmas: { width: 0.46, floor: 0.098, braziers: 'christmas/' },
  newyear: { width: 0.46, floor: 0.095, braziers: 'newyear/' },
};
/** The everyday theme, when no season is on (it was Classic until Courtyard, 2026-12-25). */
export const EVERYDAY_THEME = 'courtyard';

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
  return EVERYDAY_THEME;
}

/** The theme now: { id, mode } (mode 'auto' follows the dates, else a Steward's choice). */
export async function readTheme({ env = process.env, now = Date.now() } = {}) {
  const [raw] = await store([['GET', keys(env).theme]], { env });
  return themeOf(raw, now);
}

/** A stored theme choice as { id, mode }: 'auto' (nothing stored) follows the dates. */
function themeOf(raw, now) {
  const mode = THEMES.includes(raw) ? raw : 'auto';
  return { id: mode === 'auto' ? seasonTheme(now) : mode, mode };
}

/**
 * What the 1-minute check needs, in one store request (owner, 2026-12-20): where the message
 * is, the beacon, what the message last showed, the theme, and whether a spark round has the
 * message (api/_lantern_round.js's lock).
 */
export async function readForCheck({ env = process.env, now = Date.now() } = {}) {
  const k = keys(env);
  const [post, raw, shown, theme, lock] = await store(
    [
      ['GET', k.post],
      ['GET', k.beacon],
      ['GET', k.shown],
      ['GET', k.theme],
      ['GET', k.round],
    ],
    { env },
  );
  return {
    post: parse(post),
    beacon: { ...newBeacon(), ...(parse(raw) || {}) },
    shown: shown || null,
    theme: themeOf(theme, now),
    round: Boolean(lock),
  };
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
  `/images/lantern/${flameOf(flame) ? `flames/${flameOf(flame)}/` : ''}${SCENES[theme]?.braziers || ''}brazier-${state}.webp`;

/**
 * Added to the fire's pictures' addresses in Discord (?v=): Discord keeps a picture by its
 * address, so a repainted one under the same name stayed old there (2026-12-23: the black
 * mixes' pool). Raise it whenever the pictures under images/lantern/flames, or the braziers and
 * post-*.webp, are repainted (and VERSION in api/_lantern_eventpic.js with it). A coloured flame
 * from the picture store (api/_lantern_store.js) goes without: its folder's name changes instead.
 */
// (3, 2026-12-25: the rainbow's Christmas and New Year braziers repainted with jewel coals)
export const PICTURE_V = 3;

/**
 * The Discord message's picture: a seasonal theme's brazier already standing in its scene
 * (one picture, the sides cropped; made by `_scripts/lantern_flames.mjs`), Classic's alone.
 */
export const postPicture = (theme, state, flame = '') =>
  SCENES[theme]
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

/**
 * Whether `tag` (an ended event's or spark round's recap) is told for the first time: true
 * once, then false for a day, so two redraws at once post one recap.
 */
export async function firstRecap(tag, { env = process.env } = {}) {
  const [ok] = await store([['SET', `${lanternPrefix(env)}recap:${tag}`, '1', 'NX', 'EX', 86400]], {
    env,
  });
  return ok === 'OK';
}

/** A recap Discord refused: `firstRecap` says yes to it again, so the next check retries. */
export async function forgetRecap(tag, { env = process.env } = {}) {
  await store([['DEL', `${lanternPrefix(env)}recap:${tag}`]], { env });
}

/**
 * Where the game's message is in Discord ({ channel, message }), or null. Answered from this
 * server's memory for up to a minute (api/_map_session.js MEMO); `fresh` asks the store, for
 * when another server may just have moved it.
 */
export async function readPost({ env = process.env, fresh = false } = {}) {
  if (fresh) forgetMemo(keys(env).post);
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
/** What a wipe of everything leaves alone (and every `new:<key>`): settings, not the game. */
export const WIPE_KEEPS = [
  'post',
  'shown',
  'theme',
  'pool',
  'rider',
  'access',
  'uids',
  'push:subs',
  'eng-on',
  'pt-on',
  'drop-hold',
  'rarity',
  'new',
];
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
      ? [
          'xp',
          'stokes',
          'relights',
          'coins',
          'given',
          'mile',
          'mileGot',
          'boost',
          'boostUntil',
          'ach',
          'achNew',
          'achShiny',
        ]
      : part === 'stickers'
        ? [...STICKERS.flatMap((s) => [`c:${s.id}`, `s:${s.id}`]), 'ach', 'achNew']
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
      // Only the game goes. Kept: the message's place, what it shows, the theme and the event switches; who may
      // play on the website, the players' phone alerts, the stickers' learnt player IDs and
      // today's rarities; the two switches; and the Sticker editor's queue (2026-12-23: all
      // but the first three used to go too, though none is part of a game)
      const kept = [...WIPE_KEEPS.map((k) => `${p}${k}`)];
      const doomed = keys.filter((key) => !kept.includes(key) && !key.startsWith(`${p}new:`));
      if (doomed.length) await store([['DEL', ...doomed]], { env });
    }
  } while (cursor !== '0');
  // The list of everyone's XP, last, so none made during the wipe stays (xpPlace)
  if (part !== 'stickers') {
    xpSeen.delete(p);
    await store([['DEL', xpListKey(p)]], { env });
  }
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
      // (stamps can't be earned again, so they're in the copy: api/_lantern_stamps.js)
      else if (f.startsWith('st:')) (row.st ??= {})[f.slice(3)] = Number(v) || 0;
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
    if (await dailyCopyDue({ env })) {
      const job = copyAlbums({ env });
      const waitUntil = getWaitUntil();
      if (waitUntil) waitUntil(job);
      else await job;
    }
  } catch (err) {
    console.error('Lantern copy:', err.message);
  }
  // And today's rarities, from the players' might (api/_lantern_rarity.js). Looked at whether
  // or not the copy was due (2026-12-23: a `return` above meant they were looked at only when
  // it was, so they followed the copy's time of day, and a failed try waited a day)
  const { dailyRarities } = await import('./_lantern_rarity.js');
  await dailyRarities({ env });
}

// --- The test panel (step L3): the test site only, Stewards only ---

/** Whether test changes are allowed here: never on the live site. */
export const testAllowed = (env = process.env) => lanternPrefix(env) !== 'ln:live:';

/**
 * The game's Steward tools (owner, 2026-12-21: "disabled while the game is in the next stage of
 * deployment/testing … require a vercel variable to override them"): spark rounds, events and
 * wipes from Discord's /fire, and the page's Test panel, work only while LANTERN_STEWARD_TOOLS
 * is 'on' (Vercel). The theme isn't one of them. On the live site the Test panel then offers
 * only what a live game may need (rounds, events, wipes: LIVE_TESTS); its other buttons (drops,
 * the cooldown, oil, levels, rewards, rarities) stay on the test site.
 */
export const stewardToolsOn = (env = process.env) =>
  String(env.LANTERN_STEWARD_TOOLS || '').toLowerCase() === 'on';
export const LIVE_TESTS = [
  'sparks',
  'gale',
  'thief',
  'caravan',
  'damp',
  'star',
  'mallow',
  'works',
  'imps',
  'dragon',
  'cat',
  'shadow',
  'frozen',
  'cracker',
  'swap',
  'torches',
  'chest',
  'end',
  'wipe',
];
/** What the page's Test panel offers a Steward: 'full', 'live' (LIVE_TESTS only) or false. */
export const testMode = (steward, env = process.env) =>
  !steward || !stewardToolsOn(env) ? false : testAllowed(env) ? 'full' : 'live';

/**
 * A test change: 'drop' / 'drop-shiny' (a sticker waits), 'cooldown' (the shared cooldown
 * ends, and anyone may stoke, the last stoker too), 'oil' (set to `value`%, 0 = cold),
 * 'level-up' / 'level-down' (an hour more or less kept lit), 'reward' (`uid`'s stokes earn
 * rewards again at once), 'rarity' (today's rarities worked out again now), 'wipe' (`value`:
 * which part, as wipe()).
 * Plain saves: testing.
 */
export async function testChange(
  what,
  { value, uid = '', env = process.env, now = Date.now(), fetchMembers } = {},
) {
  if (!stewardToolsOn(env)) throw new Error('Steward tools are off');
  // A wipe may be needed on live (with the Steward tools on); the rest is the test site's
  if (!testAllowed(env) && what !== 'wipe') throw new Error('Not on the live site');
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
    if (fuel > 0 && b.fuel <= 0) Object.assign(b, { litSince: now, ...newStreak(beacon, now) });
    b.fuel = fuel;
  } else if (what === 'level-up' || what === 'level-down') {
    // An hour more (or less) kept lit; the burn follows the new level at once
    if (b.fuel <= 0)
      Object.assign(b, { fuel: STOKE_FUEL, litSince: now, ...newStreak(beacon, now) }); // lit, level 1
    const lit = levelNow({ ...b, at: now }, now);
    const level = Math.max(1, Math.min(MAX_LEVEL, lit + (what === 'level-up' ? 1 : -1)));
    b.litSince = now - (level - 1) * HOUR;
    b.level = level;
  } else if (what === 'reward') {
    // The tester's own stokes earn rewards again at once
    if (!uid) throw new Error('No player');
    await store([['HDEL', keys(env, uid).player, 'rewardAt']], { env });
    return {};
  } else throw new Error(`Unknown test: ${what}`);
  await store([['SET', k.beacon, JSON.stringify(b)]], { env });
  await announceBeacon(b, { env, now }); // a test drop shows on the open pages at once, too
  return {};
}

/** Whether the game can run here (the store is set up). */
export { storeConfig as lanternReady } from './_map_session.js';
