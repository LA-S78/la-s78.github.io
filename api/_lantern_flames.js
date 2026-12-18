// api/_lantern_flames.js
// Keep the Lantern Lit's flame colours (owner, 2026-12-18: "flame colour next", a cosmetic
// that needs no new art). A player who owns a colour and wears it stokes the beacon in that
// colour: the beacon's picture (the page's brazier and the Discord message's scene) and the
// page's embers burn in the last stoker's colour until someone stokes again. Gold is the
// beacon's own flame, everyone's from the start.
//
// The pictures are made once from the painted ones (_scripts/lantern_flames.mjs, from HUE and
// SAT here): the flame's pixels (warm, saturated and bright) are turned to the colour; nothing
// is drawn at run time. images/lantern/flames/<colour>/[<theme>/]brazier-<state>.webp and, for
// the themes with a scene, post-<state>.webp.
//
// In the player's hash (api/_lantern.js): `flame` (the one worn; empty: gold) and `flames`
// (those bought, comma-separated). The beacon keeps the last stoker's in `last.flame`.

import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';
import { BUY_COSMETIC } from './_lantern_shop.js';

/** The colours for coins, cheapest first (hue: where the flame's orange turns to). */
export const FLAMES = [
  {
    id: 'blue',
    cost: 150,
    hue: 205,
    sat: 1,
    emoji: '💙',
    ember: ['#e0f2fe', '#38bdf8', '#0369a1'],
  },
  {
    id: 'green',
    cost: 150,
    hue: 120,
    sat: 0.9,
    emoji: '💚',
    ember: ['#dcfce7', '#4ade80', '#15803d'],
  },
  {
    id: 'violet',
    cost: 200,
    hue: 280,
    sat: 0.9,
    emoji: '💜',
    ember: ['#f3e8ff', '#c084fc', '#7e22ce'],
  },
  {
    id: 'white',
    cost: 300,
    hue: 30,
    sat: 0.12,
    emoji: '🤍',
    ember: ['#ffffff', '#e5e7eb', '#9ca3af'],
  },
  {
    // Black with a white edge (owner, 2026-12-18): not a hue, so drawn its own way (the
    // flame's light turned round: a black core, a crisp white outline, a faint silver sheen
    // and a dark haze; _scripts/lantern_flames.mjs). On the page, dark smoke with white sparks.
    id: 'black',
    cost: 300,
    hue: 220,
    sat: 0.08,
    emoji: '🖤',
    ember: ['#ffffff', '#cbd5e1', '#0b0b0f'],
  },
];
export const FLAME_IDS = FLAMES.map((f) => f.id);

/** A flame worth showing: one of the colours (gold, the beacon's own, is ''). */
export const flameOf = (id) => (FLAME_IDS.includes(String(id || '')) ? String(id) : '');

/** Every colour for a player (gold first, always theirs), and the one they wear. */
export function flameList(p) {
  const owned = new Set(p?.flames || []);
  const list = [
    { id: '', owned: true, cost: 0 },
    ...FLAMES.map((f) => ({ id: f.id, owned: owned.has(f.id), cost: f.cost })),
  ];
  const worn = flameOf(p?.flame);
  return { list, worn: owned.has(worn) ? worn : '' };
}

/**
 * A player chooses a flame ('' = gold), buying it first if they haven't. Returns { result:
 * 'ok', id, bought, coins? }, 'poor' ({ coins, cost }), 'none' (no such colour) or 'new'
 * (never played).
 */
export async function chooseFlame({ uid, id, player, env = process.env }) {
  if (!player || !(player.xp > 0 || player.stokes > 0 || Object.keys(player.stickers || {}).length))
    return { result: 'new' };
  const key = `${lanternPrefix(env)}p:${uid}`;
  const want = String(id || '');
  if (!want) {
    await store([['HSET', key, 'flame', '']], { env });
    return { result: 'ok', id: '', bought: false };
  }
  const f = FLAMES.find((x) => x.id === want);
  if (!f) return { result: 'none' };
  const [done, coins] = await store(
    [
      ['EVAL', BUY_COSMETIC, 1, key, want, f.cost, 'flames', 'flame'],
      ['HGET', key, 'coins'],
    ],
    { env },
  );
  if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: f.cost };
  return { result: 'ok', id: want, bought: Number(done) === 1, coins: Number(coins) || 0 };
}
