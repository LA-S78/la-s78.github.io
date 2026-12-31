// api/_lantern_coins.js
// Where the Lantern's coins come from and where they go, for everyone together (owner, 2026-12-31:
// which data would be useful "while maintaining a reasonable degree of player privacy", then "Yes
// please" to a preview of this card). Helpers, not an endpoint. Stewards read it on Steward Tools
// (?lantern=coins, js/coins-card.js). It only counts: nothing here changes a player's coins.
//
//   <prefix>coin:<day>   hash, a UTC day's totals, kept KEEP_DAYS days:
//     <e|s>:<source>[:<item>]    coins earned (e) or spent (s)
//     n:<e|s>:<source>[:<item>]  how many times
//
// Never a name or an ID. What players hold (all of it, and the middle one's) isn't kept: it's added
// up from their records when a Steward looks. Counted once the coins have really changed hands; a
// caravan's only once it's bought (one that leaves gives them back, so they were never spent).

import { store } from './_map_session.js';
import { getWaitUntil } from './_after_response.js';
import { lanternPrefix } from './_lantern.js';
import { scanPlayers } from './_lantern_stats.js';
import { say } from './_messages.js';
import { STICKERS } from './_lantern_stickers.js';

export const KEEP_DAYS = 31;
const DAY_MS = 24 * 3600 * 1000;
const KEEP_S = ((KEEP_DAYS + 1) * DAY_MS) / 1000;

/** Every source, in the card's order. RARE ones show only when there are some. */
export const EARNED = ['stoke', 'burn', 'event', 'spark', 'mile', 'relight', 'refund'];
export const SPENT = [
  'shape',
  'flame',
  'hearth',
  'goal',
  'alt',
  'booster',
  'look',
  'figure',
  'title',
  'ember',
  'shiny',
  'event',
  'reroll',
];
const RARE = ['refund', 'reroll'];

const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
const dayKey = (prefix, day) => `${prefix}coin:${day}`;

const EXPIRE_EVERY_MS = 60 * 60 * 1000;
const expiresSet = new Map(); // a day's hash -> when this server last set its expiry

/** The store commands that count `coins` earned or spent (none for none). */
function coinCmds(side, source, coins, { item = '', times = 1, now, env }) {
  const n = Math.round(Number(coins));
  if (!(n > 0)) return [];
  const key = dayKey(lanternPrefix(env), dayOf(now));
  const field = `${side}:${source}${item ? `:${item}` : ''}`;
  const cmds = [
    ['HINCRBY', key, field, n],
    ['HINCRBY', key, `n:${field}`, times],
  ];
  if (now - (expiresSet.get(key) || -Infinity) >= EXPIRE_EVERY_MS) {
    expiresSet.set(key, now);
    cmds.push(['EXPIRE', key, KEEP_S]);
  }
  return cmds;
}

/** Counts them after the answer where Vercel allows; a failure is only logged, never the game's. */
async function note(side, source, coins, { now = Date.now(), env = process.env, ...more } = {}) {
  const cmds = coinCmds(side, source, coins, { ...more, now, env });
  if (!cmds.length) return;
  const job = store(cmds, { env }).catch((err) => console.warn('Coins:', err.message));
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job;
}
/** Coins players were given: `item` (which event…), `times` (how many of them were). */
export const noteEarned = (source, coins, more) => note('e', source, coins, more);
/** Coins players paid: `item` (what they bought), `times`. */
export const noteSpent = (source, coins, more) => note('s', source, coins, more);

/** An item's name in the reader's language ('' where the page has its own words for it). */
function nameOf(source, item) {
  if (source === 'alt') return STICKERS.find((s) => s.id === item)?.name || item;
  const key = {
    flame: 'flame_',
    shape: 'shape_',
    hearth: 'hearth_',
    booster: 'booster_',
    look: 'look_',
    title: 'title_',
    shiny: 'title_',
  }[source];
  if (!key) return '';
  const name = say(`bot_lantern.${key}${item}`);
  return !name || name.includes('bot_lantern.') ? item : name;
}

const flat = (h) => {
  const list = Array.isArray(h) ? h : Object.entries(h || {}).flat();
  return list.flatMap((k, i) => (i % 2 ? [] : [[k, Number(list[i + 1]) || 0]]));
};

/** What players hold now: { total, typical (the middle one's), players }. */
async function holdings(prefix, env) {
  const found = [...new Set(await scanPlayers(prefix, env))];
  const rows = found.length
    ? await store(
        found.map((k) => ['HGET', k, 'coins']),
        { env },
      )
    : [];
  // (only those the game has ever given coins)
  const held = rows
    .filter((x) => x != null)
    .map(Number)
    .sort((a, b) => a - b);
  const mid = held.length / 2;
  return {
    players: held.length,
    total: held.reduce((a, b) => a + b, 0),
    typical: held.length ? Math.round((held[Math.ceil(mid) - 1] + held[Math.floor(mid)]) / 2) : 0,
  };
}

/**
 * For the Stewards' card: { keep, days: [{ day, earned, spent }] (oldest first), earned and spent:
 * [{ source, coins, times, items: [{ id, name, coins, times }] }] (most first), held }.
 */
export async function readCoins({ days = 7, now = Date.now(), env = process.env } = {}) {
  const prefix = lanternPrefix(env);
  const span = Number(days) === KEEP_DAYS ? KEEP_DAYS : 7;
  const list = Array.from({ length: span }, (_, i) => dayOf(now - (span - 1 - i) * DAY_MS));
  const [hashes, held] = await Promise.all([
    store(
      list.map((day) => ['HGETALL', dayKey(prefix, day)]),
      { env },
    ),
    holdings(prefix, env),
  ]);
  const sides = { e: new Map(), s: new Map() };
  const out = hashes.map((h, i) => {
    const sum = { e: 0, s: 0 };
    for (const [field, n] of flat(h)) {
      const m = /^(n:)?([es]):(\w+)(?::(.+))?$/.exec(field);
      if (!m) continue;
      const [, times, side, source, item = ''] = m;
      if (!sides[side].has(source)) sides[side].set(source, new Map());
      const items = sides[side].get(source);
      if (!items.has(item)) items.set(item, { coins: 0, times: 0 });
      items.get(item)[times ? 'times' : 'coins'] += n;
      if (!times) sum[side] += n;
    }
    return { day: list[i], earned: sum.e, spent: sum.s };
  });
  const rows = (side, sources) =>
    sources
      .map((source) => {
        const items = [...(sides[side].get(source) || [])].map(([id, x]) => ({ id, ...x }));
        const add = (k) => items.reduce((t, x) => t + x[k], 0);
        return {
          source,
          coins: add('coins'),
          times: add('times'),
          items: items
            .filter((x) => x.id)
            .map((x) => ({ ...x, name: nameOf(source, x.id) }))
            .sort((a, b) => b.coins - a.coins),
        };
      })
      .filter((x) => x.coins || !RARE.includes(x.source))
      .sort((a, b) => b.coins - a.coins);
  return { keep: KEEP_DAYS, days: out, earned: rows('e', EARNED), spent: rows('s', SPENT), held };
}
