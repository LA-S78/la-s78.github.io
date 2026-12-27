// api/_lantern_looks.js
// Keep the Lantern Lit's frames and album covers (owner, 2026-12-18: a friend's idea, the
// pictures from Gemini). Cosmetics for coins, kept for good once bought and worn by choice:
//   - frame  around the player's picture: on their Discord profile card and the page's
//            Profile tab (images/lantern/looks/frame-<id>.webp, cut out by
//            _scripts/lantern_frame.py)
//   - cover  the book their album is drawn in: Discord's album picture and the page's album
//            (images/lantern/looks/cover-<id>.webp, the same shape as images/lantern/book.webp)
// Others see them too, on a shared card or album. '' is the plain one, everyone's.
//
// In the player's hash (api/_lantern.js): `frame` and `cover` (the ones worn) and `frames`
// and `covers` (those bought, comma-separated). Helpers, not an endpoint.

import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';
import { BUY_COSMETIC } from './_lantern_shop.js';
import { STAR_MATCHED, flameList, flameOf } from './_lantern_flames.js';

/** What's for coins, by kind. */
export const LOOKS = {
  frame: [{ id: 'fire', cost: 250, emoji: '⭕' }],
  cover: [{ id: 'fire', cost: 300, emoji: '📖' }],
};
export const LOOK_KINDS = Object.keys(LOOKS);

/** A look worth showing ('' : the plain one). */
export const lookOf = (kind, id) =>
  (LOOKS[kind] || []).some((x) => x.id === String(id || '')) ? String(id) : '';

/** The looks (black over a colour) with frames and covers of their own, edged in the colour. */
export const DARK_LOOKS = [
  'gold-black',
  'red-black',
  'blue-black',
  'green-black',
  'violet-black',
  'pink-black',
  'teal-black',
  'copper-black',
  'ice-black',
  'rainbow-black',
  'starfire-black',
  // (Starfire in a colour, under black: each has its own, white's too)
  ...STAR_MATCHED.map((c) => `${c}-starfire-black`),
];
// The frames and covers come in each colour, in black (over white: a silver edge) and in
// black over every colour but white (owner, 2026-12-22; gold's 2026-12-23)
const lookFlame = (flame) =>
  flameOf(flame).endsWith('black') && !DARK_LOOKS.includes(flameOf(flame))
    ? 'black'
    : flameOf(flame);

/**
 * The picture of a look ('' : none, the plain one), in a flame colour (owner, 2026-12-18: "the
 * ring and the book should follow the flame"; '' : gold, as painted). The colours are made by
 * _scripts/lantern_looks_colours.mjs into images/lantern/looks/<colour>/.
 */
export const lookPicture = (kind, id, flame = '') =>
  lookOf(kind, id)
    ? `/images/lantern/looks/${lookFlame(flame) ? `${lookFlame(flame)}/` : ''}${kind}-${lookOf(kind, id)}.webp`
    : '';

/** A kind's looks for a player (the plain one first, always theirs), and the one worn. */
export function lookList(p, kind) {
  const owned = new Set(p?.[`${kind}s`] || []);
  const list = [
    { id: '', owned: true, cost: 0 },
    ...LOOKS[kind].map((x) => ({ id: x.id, owned: owned.has(x.id), cost: x.cost })),
  ];
  const worn = lookOf(kind, p?.[kind]);
  return { list, worn: owned.has(worn) ? worn : '' };
}

/** The look a player shows (only one they own). */
export const wornLook = (p, kind) => lookList(p, kind).worn;

/** The picture of the look a player shows, in the flame they burn in ('' : none). */
export const wornPicture = (p, kind) => lookPicture(kind, wornLook(p, kind), flameList(p).look);

/**
 * A player chooses a look ('' = the plain one), buying it first if they haven't. Returns
 * { result: 'ok', kind, id, bought, coins? }, 'poor' ({ coins, cost }), 'none' (no such look)
 * or 'new' (never played).
 */
export async function chooseLook({ uid, kind, id, player, env = process.env }) {
  if (!LOOKS[kind]) return { result: 'none' };
  if (!player || !(player.xp > 0 || player.stokes > 0 || Object.keys(player.stickers || {}).length))
    return { result: 'new' };
  const key = `${lanternPrefix(env)}p:${uid}`;
  const want = String(id || '');
  if (!want) {
    await store([['HSET', key, kind, '']], { env });
    return { result: 'ok', kind, id: '', bought: false };
  }
  const x = LOOKS[kind].find((l) => l.id === want);
  if (!x) return { result: 'none' };
  const [done, coins] = await store(
    [
      ['EVAL', BUY_COSMETIC, 1, key, want, x.cost, `${kind}s`, kind],
      ['HGET', key, 'coins'],
    ],
    { env },
  );
  if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: x.cost };
  return { result: 'ok', kind, id: want, bought: Number(done) === 1, coins: Number(coins) || 0 };
}
