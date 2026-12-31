// api/_lantern_embers.js
// Keep the Lantern Lit's ember styles (owner, 2026-12-26): what rises from the fire on the
// page. Beside the fire's own sparks, five painted styles (petals, stars, snow, fireflies,
// runes) for coins. Like a flame colour, the brazier shows the last stoker's until someone
// stokes again. The website and the Activity only: Discord's picture has no embers.
//
// "Match my flame" (each player's switch, off unless they turn it on): on, their style's
// sprites are tinted to their flame's colours; off, each style keeps its own. The sparks
// always take the flame's colour, switch or no switch.
//
// The drawing is the design session's (js/lantern.js's embers loop, the sprites under
// images/lantern/embers/): it reads two attributes on #ln-app, `data-ln-embers` ('' = sparks,
// or a style) and `data-ln-embers-match` ('1' or ''), which the page sets from the beacon's
// last stoker wherever it sets `data-ln-flame`.
//
// In the player's hash (api/_lantern.js): `ember` (the style worn; empty: sparks), `embers`
// (those bought, comma-separated) and `emberMatch` ('1': on). The beacon keeps the last
// stoker's in `last.ember` (a style only: sparks aren't written) and `last.match` (1: on).

import { noteSpent } from './_lantern_coins.js';
import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';
import { BUY_COSMETIC } from './_lantern_shop.js';

/** The styles for coins (owner: "bought with coins (maybe ~200?)"). */
export const EMBERS = [
  { id: 'petals', cost: 200 },
  { id: 'stars', cost: 200 },
  { id: 'snow', cost: 200 },
  { id: 'fireflies', cost: 200 },
  { id: 'runes', cost: 200 },
];
export const EMBER_IDS = EMBERS.map((e) => e.id);

/** A style worth showing: one of EMBERS (the sparks, the fire's own, are ''). */
export const emberOf = (id) => (EMBER_IDS.includes(String(id || '')) ? String(id) : '');

const ownedOf = (p) =>
  new Set(Array.isArray(p?.embers) ? p.embers : String(p?.embers || '').split(','));

/** What a player's hash says they wear: { style ('' : sparks), match }. Only what they own counts. */
export function wornEmber(p) {
  const style = emberOf(p?.ember);
  return {
    style: style && ownedOf(p).has(style) ? style : '',
    match: String(p?.emberMatch || '') === '1',
  };
}

/** Every style for a player (the sparks first, always theirs), the one worn and the switch. */
export function emberList(p) {
  const owned = ownedOf(p);
  const { style, match } = wornEmber(p);
  return {
    list: [
      { id: '', owned: true, cost: 0 },
      ...EMBERS.map((e) => ({ id: e.id, owned: owned.has(e.id), cost: e.cost })),
    ],
    worn: style,
    match,
  };
}

const played = (p) =>
  Boolean(p && (p.xp > 0 || p.stokes > 0 || Object.keys(p.stickers || {}).length));

/**
 * A player chooses a style ('' = sparks), buying it first if they haven't. Returns { result:
 * 'ok', id, bought, coins? }, 'poor' ({ coins, cost }), 'none' (no such style) or 'new' (never
 * played).
 */
export async function chooseEmber({ uid, id, player, env = process.env }) {
  if (!played(player)) return { result: 'new' };
  const key = `${lanternPrefix(env)}p:${uid}`;
  const want = String(id || '');
  if (!want) {
    await store([['HSET', key, 'ember', '']], { env });
    return { result: 'ok', id: '', bought: false };
  }
  const e = EMBERS.find((x) => x.id === want);
  if (!e) return { result: 'none' };
  const [done, coins] = await store(
    [
      ['EVAL', BUY_COSMETIC, 1, key, want, e.cost, 'embers', 'ember'],
      ['HGET', key, 'coins'],
    ],
    { env },
  );
  if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: e.cost };
  if (Number(done) === 1) await noteSpent('ember', e.cost, { item: want, env });
  return { result: 'ok', id: want, bought: Number(done) === 1, coins: Number(coins) || 0 };
}

/** "Match my flame" switched on or off (free). Returns { result: 'ok', match } or 'new'. */
export async function setEmberMatch({ uid, on, player, env = process.env }) {
  if (!played(player)) return { result: 'new' };
  await store([['HSET', `${lanternPrefix(env)}p:${uid}`, 'emberMatch', on ? '1' : '']], { env });
  return { result: 'ok', match: Boolean(on) };
}
