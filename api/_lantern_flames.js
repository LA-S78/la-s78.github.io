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
// Black is not a colour of its own but burns over one (owner, 2026-12-22: "a modifier, rather
// than a base colour"): a player who owns it switches it on and off, whatever colour they
// wear. A black flame lit in that colour: gold over gold (a faint silver until 2026-12-23),
// white's a bright white (Gemini's painted flame,
// _scripts/lantern_black.py; white's was the first black flame until 2026-12-23). What the beacon shows is a "look": a
// colour, or '<colour>-black' ('gold-black': plain black; new names, so no picture kept by a
// browser or by Discord under the first black's address is shown for them).
//
// Starfire is a switch too (owner, 2026-12-27: "a modifier", as black is), and the two stack:
// a night sky in the fire's shape, over whatever colour is worn. On its own it keeps its own
// sky ('starfire', 'starfire-black': the looks it had as a colour, 2026-12-26); with "match my
// flame colour" on (off unless switched; owner, 2026-12-27) it takes the colour worn:
// '<colour>-starfire' and '<colour>-starfire-black' ('gold-starfire' over gold), for the colours
// whose pictures are made (STAR_MATCHED). In the hash: `star` (non-empty: on) and `starMatch`.
// While it was a colour it was worn in `flame`: 'starfire' there with no `star` reads as gold
// with Starfire on, and is written the new way with the next choice (no record is rewritten
// otherwise). It no longer counts as a colour towards the rainbow, as black doesn't.
//
// In the player's hash (api/_lantern.js): `flame` (the colour worn; empty: gold), `flames`
// (those bought, comma-separated, black among them) and `dark` (non-empty: black burns over
// the colour). Before black was a switch it was worn as a colour: `flame` 'black' with no
// `dark` reads as gold with black on. The beacon keeps the last stoker's look in `last.flame`.

import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';
import { BUY_COSMETIC } from './_lantern_shop.js';

/** The colours for coins, cheapest first (hue: where the flame's orange turns to). */
export const FLAMES = [
  {
    // Red (owner, 2026-12-23): a deep crimson, well away from gold's orange
    id: 'red',
    cost: 150,
    hue: 355,
    sat: 1,
    rich: 0.65, // (_scripts/lantern_recolour.mjs: its pale heart deepened, so it isn't pink)
    emoji: '❤️',
    ember: ['#fee2e2', '#f87171', '#b91c1c'],
  },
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
  // Pink, teal, copper and ice (owner, 2026-12-24: all four of the previewed candidates)
  {
    id: 'pink',
    cost: 200,
    hue: 325,
    sat: 0.95,
    rich: 0.25,
    emoji: '🩷',
    ember: ['#fce7f3', '#f472b6', '#be185d'],
  },
  {
    id: 'teal',
    cost: 200,
    hue: 168,
    sat: 0.95,
    emoji: '🩵',
    ember: ['#ccfbf1', '#2dd4bf', '#0f766e'],
  },
  {
    id: 'copper',
    cost: 200,
    hue: 14,
    sat: 1,
    rich: 0.5,
    emoji: '🤎',
    ember: ['#ffe4d6', '#f4622a', '#9a3412'],
  },
  {
    id: 'ice',
    cost: 200,
    hue: 188,
    sat: 0.45,
    emoji: '❄️',
    ember: ['#ecfeff', '#a5f3fc', '#22a3b8'],
  },
  {
    // Rainbow (owner, 2026-12-25): a vortex of rainbow fire from Gemini's videos, not a hue
    // (`painted`: _scripts/lantern_rainbow.py makes its braziers, as lantern_black.py makes the
    // black ones; hue and sat are only its glow). Not for coins: "a free unlock for owning 5
    // paid colours (excluding modifiers like black)" (`unlock`: how many; `holds` below).
    // It is never bought or kept in `flames`: a player has it while they own that many.
    id: 'rainbow',
    cost: 0,
    unlock: 5,
    painted: true,
    hue: 290,
    sat: 0.85,
    emoji: '🌈',
    ember: ['#fdf4ff', '#e879f9', '#7c3aed'],
  },
  {
    // Starfire (owner, 2026-12-26; a switch over the colour since 2026-12-27, see the top and
    // STAR below): the fire's own moving shape as a window onto a night sky
    // (Gemini's painting), its stars fixed and twinkling. `painted`: _scripts/lantern_starfire.py
    // makes its braziers, plain and under black (hue and sat are only its light on the scene,
    // frames and covers). 500 coins, for everyone (owner, 2026-12-27: "Can we unlock starfire
    // now"; it was 400 and Stewards only while in the making, `steward`, see mayBuyFlame).
    id: 'starfire',
    cost: 500,
    painted: true,
    hue: 258,
    sat: 0.8,
    emoji: '🌌',
    ember: ['#eef2ff', '#a78bfa', '#4338ca'],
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
    // Black: bought like a colour, worn over one (see the top; DARK below). Its hue and
    // saturation are the plain black flame's faint silver light.
    id: 'black',
    cost: 300,
    hue: 220,
    sat: 0.08,
    emoji: '🖤',
    ember: ['#ffffff', '#cbd5e1', '#0b0b0f'],
  },
];
export const DARK = 'black';
/** Gold's own light, for black over it (owner, 2026-12-23: gold + black lit gold, as the others). */
export const GOLD_LIGHT = { hue: 38, sat: 1, ember: ['#fde68a', '#f59e0b', '#b45309'] };
/** Starfire: bought like a colour, switched on over one, with or without black (see the top). */
export const STAR = 'starfire';
/**
 * The colours Starfire can take when "match my flame colour" is on ('gold' for gold): those
 * whose pictures are made, images/lantern/flames/<colour>-starfire[-black]/ and the frames and
 * covers beside them. A colour not here keeps Starfire's own sky, and isn't offered the switch.
 */
export const STAR_MATCHED = [
  'red',
  'blue',
  'green',
  'violet',
  'pink',
  'teal',
  'copper',
  'gold',
  'ice',
  'rainbow',
  'white',
];
/** The colours black and Starfire burn over (all but themselves; gold is ''). */
export const COLOURS = FLAMES.filter((f) => f.id !== DARK && f.id !== STAR);
/** Starfire as the beacon shows it: its own sky, or the colour's when matched; black over it. */
export const starLook = (colour, { match = false, dark = false } = {}) =>
  `${match && STAR_MATCHED.includes(colour || 'gold') ? `${colour || 'gold'}-` : ''}${STAR}${dark ? `-${DARK}` : ''}`;
/** A colour with black over it, as the beacon shows it ('' : gold, so plain black). */
export const darkLook = (colour) => `${colour || 'gold'}-${DARK}`;
/**
 * Every look the beacon can burn in but gold: each colour, plain black and each colour under
 * black, then Starfire (its own sky, and in each matched colour; each with black over it too),
 * with the light it gives (hue, saturation, embers). The pictures' folders are named
 * after them (images/lantern/flames/<look>/).
 */
export const LOOKS = [
  ...COLOURS.map((f) => ({
    id: f.id,
    hue: f.hue,
    sat: f.sat,
    rich: f.rich || 0,
    ember: f.ember,
    painted: !!f.painted,
  })),
  ...[FLAMES.find((f) => f.id === DARK), ...COLOURS].map((f) => ({
    id: darkLook(f.id === DARK ? '' : f.id),
    dark: true,
    // (over gold the light is gold; over white a bright white)
    painted: !!f.painted,
    ...((c) => ({ hue: c.hue, sat: c.sat, ember: [c.ember[0], c.ember[1], '#0b0b0f'] }))(
      f.id === DARK ? GOLD_LIGHT : f,
    ),
  })),
  // (Starfire's own sky gives its own light; matched, the colour's)
  ...['', ...STAR_MATCHED].flatMap((c) => {
    const l = c === 'gold' ? GOLD_LIGHT : FLAMES.find((f) => f.id === (c || STAR));
    return [
      {
        id: starLook(c, { match: !!c }),
        hue: l.hue,
        sat: l.sat,
        rich: 0,
        ember: l.ember,
        painted: true,
      },
      {
        id: starLook(c, { match: !!c, dark: true }),
        dark: true,
        painted: true,
        hue: l.hue,
        sat: l.sat,
        ember: [l.ember[0], l.ember[1], '#0b0b0f'],
      },
    ];
  }),
];
export const FLAME_IDS = LOOKS.map((f) => f.id);

/** A look worth showing: one of LOOKS (gold, the beacon's own, is ''; 'black': as it was kept). */
export const flameOf = (id) => {
  const look = String(id || '') === DARK ? darkLook('') : String(id || '');
  return FLAME_IDS.includes(look) ? look : '';
};

/**
 * Fire shapes that aren't in the game yet, which a Steward may stoke in (owner, 2026-12-27: "a
 * toggle between affecting your live stokes, or just previewing it locally"), each with its
 * folder in the picture store and the colours its pictures are made in besides the game's. The page has the same list, with where
 * the pictures are (FIRE_SHAPES, js/lantern.js): change them together. A Steward's choice is
 * `trial` in their hash, '<shape>/<colour>[-starfire][-black]' ('' : off); it counts only while
 * they are a Steward (stoke() in api/_lantern.js), and is told on the beacon as `last.shape`.
 */
const SHAPES = {
  storm: { dir: 'storm/v1', colours: ['indigo', 'gold'] },
  phoenix: { dir: 'phoenix/v1', colours: ['gold'] },
};
/**
 * A trial choice read: { shape (the choice as kept), folder (its pictures', under lantern/ in the
 * picture store), flame (the game's own look nearest to it,
 * for Discord's event and spark pictures and wherever the shape's can't be shown) }, or null for none. Indigo
 * isn't one of the game's colours: Starfire's blue-violet is the nearest.
 */
export function trialOf(value) {
  const [, shape, colour, star, dark] =
    String(value || '').match(/^([a-z]+)\/([a-z]+?)(-starfire)?(-black)?$/) || [];
  if (!Object.hasOwn(SHAPES, shape || '')) return null;
  if (!SHAPES[shape].colours.includes(colour) && !COLOURS.some((f) => f.id === colour)) return null;
  const own = colour === 'gold' ? '' : colour;
  const flame =
    colour === 'indigo'
      ? starLook('', { dark: !!dark })
      : star
        ? starLook(own, { match: true, dark: !!dark })
        : dark
          ? darkLook(own)
          : own;
  const look = String(value).slice(shape.length + 1);
  return { shape: String(value), folder: `${SHAPES[shape].dir}/${look}`, flame };
}
/**
 * A Steward's stokes in a fire shape from now on, or '' to go back to their own flame. Nothing
 * is bought and the flame they wear is left as it is. { result: 'ok', trial }, 'none' (no such
 * shape or colour) or 'new' (never played). Whether they are a Steward: the caller's check.
 */
export async function setTrial({ uid, value, player, env = process.env }) {
  const want = String(value || '');
  if (want && !trialOf(want)) return { result: 'none' };
  if (!player || !(player.xp > 0 || player.stokes > 0 || Object.keys(player.stickers || {}).length))
    return { result: 'new' };
  await store([['HSET', `${lanternPrefix(env)}p:${uid}`, 'trial', want]], { env });
  return { result: 'ok', trial: want };
}

/** How many colours a player has bought (black and Starfire, switches, and the free ones don't count). */
export const paidColours = (p) => {
  const owned = new Set(p?.flames || []);
  return COLOURS.filter((f) => f.cost > 0 && owned.has(f.id)).length;
};
/** Is a colour theirs: bought, or (one that is unlocked) enough others bought? */
const holds = (f, p) =>
  f.unlock ? paidColours(p) >= f.unlock : new Set(p?.flames || []).has(f.id);

/**
 * What a player's hash says they wear: { colour ('' : gold), dark (black over it), star
 * (Starfire over it), match (Starfire takes the colour: only where its pictures are made),
 * look (as the beacon shows it) }. Only what they own counts.
 */
export function wornFlame(p) {
  const owned = new Set(p?.flames || []);
  const was = String(p?.flame || '') === DARK; // black worn as a colour, before it was a switch
  const wasStar = String(p?.flame || '') === STAR; // (Starfire too, 2026-12-26 to 27)
  const id = was || wasStar ? '' : String(p?.flame || '');
  const colour = COLOURS.some((f) => f.id === id && holds(f, p)) ? id : '';
  const dark = owned.has(DARK) && (p?.dark === undefined || p?.dark === null ? was : !!p.dark);
  const star = owned.has(STAR) && (p?.star === undefined || p?.star === null ? wasStar : !!p.star);
  const match = star && !!p?.starMatch && STAR_MATCHED.includes(colour || 'gold');
  return {
    colour,
    dark,
    star,
    match,
    look: star ? starLook(colour, { match, dark }) : dark ? darkLook(colour) : colour,
  };
}

/**
 * A colour held back for Stewards (`steward: true` on its line in FLAMES; owner, 2026-12-26: a
 * colour still in the making, "only … purchasable by stewards for the moment"): offered to,
 * and bought by, Stewards only. One already bought stays its owner's whoever they are, and the
 * fire shows it to everyone when they stoke. Releasing it to all is taking the mark off.
 */
export const mayBuyFlame = (f, p, steward) =>
  !f?.steward || Boolean(steward) || new Set(p?.flames || []).has(f.id);

/**
 * Every colour for a player (gold first, always theirs) and the one they wear; black apart
 * (`dark`: { owned, on, cost }), Starfire apart (`star`: { owned, on, cost, match (the switch),
 * matched (the colours it can take), steward? }; null when it is held back from them), and the
 * look they make. `steward`: the player is one (what is held back for Stewards is left out for
 * anyone else who hasn't got it).
 */
export function flameList(p, { steward = false } = {}) {
  const owned = new Set(p?.flames || []);
  const list = [
    { id: '', owned: true, cost: 0 },
    // (a colour that is unlocked, not bought: `unlock` colours to buy, `have` bought so far)
    ...COLOURS.filter((f) => mayBuyFlame(f, p, steward)).map((f) => ({
      id: f.id,
      owned: holds(f, p),
      cost: f.cost,
      // (held back for Stewards: said on the page beside it)
      ...(f.steward ? { steward: true } : {}),
      ...(f.unlock ? { unlock: f.unlock, have: paidColours(p) } : {}),
    })),
  ];
  const { colour, dark, star, look } = wornFlame(p);
  const sf = FLAMES.find((f) => f.id === STAR);
  return {
    list,
    worn: colour,
    dark: { owned: owned.has(DARK), on: dark, cost: FLAMES.find((f) => f.id === DARK).cost },
    star: mayBuyFlame(sf, p, steward)
      ? {
          owned: owned.has(STAR),
          on: star,
          cost: sf.cost,
          // (the switch as they left it, whether or not the colour worn has a matched look)
          match: !!p?.starMatch,
          matched: STAR_MATCHED,
          ...(sf.steward ? { steward: true } : {}),
        }
      : null,
    look,
  };
}

/**
 * A player chooses a flame ('' = gold), buying it first if they haven't. 'black' switches
 * black on over their colour, or off if it is on (bought first, and then on); 'starfire' does
 * the same for Starfire. Returns { result: 'ok', id, bought, coins?, dark? (black: on or off
 * now), star? (Starfire: on or off now) }, 'poor' ({ coins, cost }),
 * 'none' (no such colour, or one held back for Stewards and they aren't one), 'locked' (not unlocked yet: { need, have }) or 'new' (never played).
 */
export async function chooseFlame({ uid, id, player, steward = false, env = process.env }) {
  if (!player || !(player.xp > 0 || player.stokes > 0 || Object.keys(player.stickers || {}).length))
    return { result: 'new' };
  const key = `${lanternPrefix(env)}p:${uid}`;
  const want = String(id || '');
  const now = wornFlame(player);
  // Black worn the old way (as a colour): written the new way with whatever is chosen
  // (Starfire worn as a colour, likewise: gold with Starfire on)
  const old =
    String(player.flame || '') === DARK
      ? [['HSET', key, 'flame', '', 'dark', DARK]]
      : String(player.flame || '') === STAR && now.star
        ? [['HSET', key, 'flame', '', 'star', STAR]]
        : [];
  if (!want) {
    await store([...old, ['HSET', key, 'flame', '']], { env });
    return { result: 'ok', id: '', bought: false };
  }
  const f = FLAMES.find((x) => x.id === want);
  if (!f || !mayBuyFlame(f, player, steward)) return { result: 'none' };
  // One that is unlocked, not bought: worn once enough colours are bought, and never paid for
  if (f.unlock) {
    const have = paidColours(player);
    if (have < f.unlock) return { result: 'locked', need: f.unlock, have };
    await store([...old, ['HSET', key, 'flame', want]], { env });
    return { result: 'ok', id: want, bought: false };
  }
  if (want === DARK && now.dark) {
    await store([...old, ['HSET', key, 'dark', '']], { env });
    return { result: 'ok', id: DARK, bought: false, dark: false };
  }
  if (want === STAR && now.star) {
    await store([...old, ['HSET', key, 'star', '']], { env });
    return { result: 'ok', id: STAR, bought: false, star: false };
  }
  const [done, coins] = (
    await store(
      [
        ...old,
        // Black is kept in `dark` and Starfire in `star` (on over the colour); a colour in `flame`
        [
          'EVAL',
          BUY_COSMETIC,
          1,
          key,
          want,
          f.cost,
          'flames',
          want === DARK ? 'dark' : want === STAR ? 'star' : 'flame',
        ],
        ['HGET', key, 'coins'],
      ],
      { env },
    )
  ).slice(-2);
  if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: f.cost };
  return {
    result: 'ok',
    id: want,
    bought: Number(done) === 1,
    coins: Number(coins) || 0,
    ...(want === DARK ? { dark: true } : {}),
    ...(want === STAR ? { star: true } : {}),
  };
}

/**
 * Starfire's "match my flame colour" switched on or off (free; kept whether or not they own
 * Starfire yet, and it shows only over a colour in STAR_MATCHED). Returns { result: 'ok',
 * match } or 'new' (never played).
 */
export async function setStarMatch({ uid, on, player, env = process.env }) {
  if (!player || !(player.xp > 0 || player.stokes > 0 || Object.keys(player.stickers || {}).length))
    return { result: 'new' };
  await store([['HSET', `${lanternPrefix(env)}p:${uid}`, 'starMatch', on ? '1' : '']], { env });
  return { result: 'ok', match: Boolean(on) };
}
