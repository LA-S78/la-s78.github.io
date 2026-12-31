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

import { noteSpent } from './_lantern_coins.js';
import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';
import { BUY_COSMETIC, weekOf } from './_lantern_shop.js';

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

/** The light a look gives as a colour [r, g, b] (gold's for the beacon's own fire). */
export function lightOf(look) {
  const { hue, sat } = LOOKS.find((f) => f.id === look) || { hue: 29, sat: 0.95 };
  const part = (n) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (0.62 - 0.38 * sat * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [part(0), part(8), part(4)];
}

/** A look worth showing: one of LOOKS (gold, the beacon's own, is ''; 'black': as it was kept). */
export const flameOf = (id) => {
  const look = String(id || '') === DARK ? darkLook('') : String(id || '');
  return FLAME_IDS.includes(look) ? look : '';
};

/**
 * Fire shapes: the whole fire drawn as something else (a storm over the bowl, a phoenix in it, a
 * fire trapped in ice, a small volcano, a cluster of crystals),
 * in the player's own colour, with Black and Starfire over it as they have them (owner,
 * 2026-12-28: sold by the Wandering Trader, "only one being available per week", 1,000 coins).
 * Each has its folder in the picture store and the colours its pictures are made in besides the
 * game's; `own` is a colour that comes with the shape and is nobody else's. The page has the same
 * list, with where the pictures are (FIRE_SHAPES, js/lantern.js): change them together.
 *
 * In the player's hash: `shapes` (those bought, comma-separated), `shape` (the one worn; empty:
 * the brazier's own fire) and `shapeOwn` ('0': the shape burns in their colour; else in its own,
 * where it has one). The beacon keeps the last stoker's as `last.shape`,
 * '<shape>/<colour>[-starfire][-black]', beside `last.flame`, the game's nearest look.
 */
const SHAPES = {
  storm: { dir: 'storm/v1', colours: ['indigo', 'gold'], own: 'indigo', emoji: '🌩️' },
  phoenix: { dir: 'phoenix/v1', colours: ['gold'], own: '', emoji: '🦅' },
  frostfire: { dir: 'frostfire/v1', colours: ['gold'], own: '', emoji: '🧊' },
  // (in no line of SHAPE_TURNS yet: Stewards alone)
  lava: { dir: 'lava/v1', colours: ['gold'], own: '', emoji: '🌋' },
  crystal: { dir: 'crystal/v1', colours: ['gold'], own: '', emoji: '💎' },
};
export const SHAPE_COST = 1000;
/** Every shape's own colour (Indigo): chosen like a colour, by an owner of its shape. */
export const OWN_COLOURS = Object.values(SHAPES).flatMap((s) => (s.own ? [s.own] : []));
export const shapeEmoji = (id) => (Object.hasOwn(SHAPES, id) ? SHAPES[id].emoji : '🔥');
/**
 * Whose turn it is at the trader: from each Monday here, its shapes one a week in this order,
 * over and over. A new shape is a new line from a Monday to come (the shapes in the order they
 * should then take), so the week under way never changes. Until its first week starts, or while
 * it's in no line, a shape isn't out yet: Stewards alone may stoke in it (setTrial).
 */
const SHAPE_TURNS = [{ from: '2026-12-28', shapes: ['phoenix', 'frostfire', 'storm'] }];

/** The trader's shape this week ('' before the first). */
export function traderShape(now = Date.now()) {
  const week = weekOf(now);
  const line = SHAPE_TURNS.filter((l) => l.from <= week).pop();
  if (!line) return '';
  const weeks = Math.round((Date.parse(week) - Date.parse(line.from)) / (7 * 864e5));
  return line.shapes[weeks % line.shapes.length];
}

/** The shapes the trader hasn't had yet, not even this week: those a Steward may stoke in free. */
export function shapesToCome(now = Date.now()) {
  const out = new Set();
  for (let at = Date.parse(SHAPE_TURNS[0].from); at <= now; at += 7 * 864e5)
    out.add(traderShape(at));
  return Object.keys(SHAPES).filter((id) => !out.has(id));
}

/**
 * A shape's look read: { shape (as kept), folder (its pictures', under lantern/ in the picture
 * store), flame (the game's own look nearest to it, for Discord's spark pictures and
 * wherever the shape's can't be shown) }, or null for none. Indigo isn't one of the game's
 * colours: Starfire's blue-violet is the nearest.
 */
export function shapeLook(value) {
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
 * The shape a player's hash says they wear: { id ('' : the brazier's own fire), own (the colour
 * of its own it burns in, or '': theirs), look (as the beacon keeps it, or '') }. Only what they
 * own counts. Starfire over a shape always takes the colour: no pictures are made of its own sky.
 */
export function wornShape(p) {
  const id = String(p?.shape || '');
  if (!Object.hasOwn(SHAPES, id) || !(p?.shapes || []).includes(id))
    return { id: '', own: '', look: '' };
  const own = String(p?.shapeOwn ?? '') === '0' ? '' : SHAPES[id].own;
  const { colour, star, dark } = wornFlame(p);
  const look = `${id}/${mixOf(own || colour, { star, dark })}`;
  return { id, own, look };
}

/** A player's shapes for the shop: those they own (the brazier's own fire first), the one worn. */
export function shapeList(p) {
  const worn = wornShape(p);
  const have = Object.keys(SHAPES).filter((id) => (p?.shapes || []).includes(id));
  return {
    list: ['', ...have].map((id) => ({ id, own: id ? SHAPES[id].own : '' })),
    worn: worn.id,
    // (the switch as they left it, whether or not the shape worn has a colour of its own)
    own: String(p?.shapeOwn ?? '') !== '0',
  };
}

/** The trader's shape this week for a player: { id, cost, owned, own }, or null. */
export function shapeOffer(p, now = Date.now()) {
  const id = traderShape(now);
  if (!id) return null;
  return { id, cost: SHAPE_COST, owned: (p?.shapes || []).includes(id), own: SHAPES[id].own };
}

/**
 * A player chooses a shape ('' : the brazier's own fire), buying it first if it's the trader's
 * this week. Returns { result: 'ok', id, bought, coins? }, 'poor' ({ coins, cost }), 'away' (not
 * theirs, and not this week's), 'none' (no such shape) or 'new' (never played).
 */
export async function chooseShape({ uid, id, player, now = Date.now(), env = process.env }) {
  if (!player || !(player.xp > 0 || player.stokes > 0 || Object.keys(player.stickers || {}).length))
    return { result: 'new' };
  const key = `${lanternPrefix(env)}p:${uid}`;
  const want = String(id || '');
  if (want && !Object.hasOwn(SHAPES, want)) return { result: 'none' };
  if (!want || (player.shapes || []).includes(want)) {
    await store([['HSET', key, 'shape', want]], { env });
    return { result: 'ok', id: want, bought: false };
  }
  if (want !== traderShape(now)) return { result: 'away' };
  const [done, coins] = await store(
    [
      ['EVAL', BUY_COSMETIC, 1, key, want, SHAPE_COST, 'shapes', 'shape'],
      ['HGET', key, 'coins'],
    ],
    { env },
  );
  if (Number(done) === 0) return { result: 'poor', coins: Number(coins) || 0, cost: SHAPE_COST };
  if (Number(done) === 1) await noteSpent('shape', SHAPE_COST, { item: want, env });
  return { result: 'ok', id: want, bought: Number(done) === 1, coins: Number(coins) || 0 };
}

/**
 * A shape that isn't out yet (shapesToCome), which a Steward may stoke in (owner, 2026-12-27:
 * "a toggle between affecting your live stokes, or just previewing it locally"; 2026-12-28:
 * "reenable steward previews for unreleased flame types"): shapeLook's answer, or
 * null for none, and for one the trader has had (from its first week Stewards buy it as everyone
 * does, and a trial of it ends by itself). The choice is `trial` in their hash ('' : off), and
 * counts only while they are a Steward (stoke() in api/_lantern.js).
 */
export function trialOf(value, now = Date.now()) {
  const look = shapeLook(value);
  return look && shapesToCome(now).includes(look.shape.split('/')[0]) ? look : null;
}
/**
 * A Steward's stokes in a fire shape from now on, or '' to go back to their own flame. Nothing
 * is bought and the flame they wear is left as it is. { result: 'ok', trial }, 'none' (no such
 * shape or colour, or one that is out) or 'new' (never played). Whether they are a Steward: the
 * caller's check.
 */
export async function setTrial({ uid, value, player, now = Date.now(), env = process.env }) {
  const want = String(value || '');
  if (want && !trialOf(want, now)) return { result: 'none' };
  if (!player || !(player.xp > 0 || player.stokes > 0 || Object.keys(player.stickers || {}).length))
    return { result: 'new' };
  await store([['HSET', `${lanternPrefix(env)}p:${uid}`, 'trial', want]], { env });
  return { result: 'ok', trial: want };
}

/**
 * The WIP board (owner, 2026-12-31): signs a Steward hangs over a look that isn't finished, so
 * everyone sees the sign wherever that fire would show. Only over a shape that isn't out yet
 * (shapesToCome): one over a shape the trader has had stops counting by itself. Each has its
 * still pictures in the picture store (lantern/signs/v1/<id>/, laid out as a shape's look); a
 * new sign: its pictures there, a line here. A changed picture is a new sign, as browsers keep
 * them for a year. The beacon keeps those up as `signs`: { '<shape>/<look>': { sign, at } }, so
 * showing them costs no request; `last.shape` stays what was stoked in.
 */
const SIGNS = { 'bad-smut': { name: 'Bad Smut!' } };

/** A sign's picture value ('sign/bad-smut') read as shapeLook reads a shape's, or null. */
function signLook(value) {
  const [kind, id] = String(value || '').split('/');
  if (kind !== 'sign' || !Object.hasOwn(SIGNS, id)) return null;
  // (its Discord pictures are lit in white: the scene drawn behind an event's fireworks too)
  return { shape: `sign/${id}`, folder: `signs/v1/${id}`, flame: 'white' };
}
/** What stands in the brazier, a fire shape or a sign: where its pictures are, or null. */
export const pictureLook = (value) => signLook(value) || shapeLook(value);

/** The signs up now, by the look each covers: { '<shape>/<look>': { sign, at } }. */
export function signsUp(beacon, now = Date.now()) {
  return Object.fromEntries(
    Object.entries(beacon?.signs || {}).filter(
      ([look, s]) => trialOf(look, now) && signLook(`sign/${s?.sign}`),
    ),
  );
}
/** The last stoker's shape as everyone sees it: a sign's value if one covers it ('' : none). */
export function shapeShown(beacon, now = Date.now()) {
  const shape = shapeLook(beacon?.last?.shape)?.shape;
  if (!shape) return '';
  const up = signsUp(beacon, now)[shape];
  return up ? `sign/${up.sign}` : shape;
}
/** The board for a Steward's page: every sign, and those up. */
export const signBoard = (beacon, now = Date.now()) => ({
  signs: Object.entries(SIGNS).map(([id, s]) => ({ id, name: s.name })),
  up: Object.entries(signsUp(beacon, now)).map(([look, s]) => ({ look, ...s })),
});
/**
 * The beacon with a sign hung over these looks, or with theirs taken down (`sign` ''); null when
 * there's no such sign or a look isn't one it may cover.
 */
export function withSigns(beacon, { looks, sign = '', now = Date.now() }) {
  const list = Array.isArray(looks) ? [...new Set(looks.map(String))] : [];
  if (!list.length || list.length > SIGN_LOOKS || !list.every((look) => trialOf(look, now)))
    return null;
  if (sign && !signLook(`sign/${sign}`)) return null;
  const signs = signsUp(beacon, now);
  for (const look of list) {
    if (sign) signs[look] = { sign, at: now };
    else delete signs[look];
  }
  return { ...beacon, signs };
}
// (a colour's four: plain, Black, Starfire and both)
const SIGN_LOOKS = 4;

/** A shape's look: '<colour>[-starfire][-black]' ('' : gold). Starfire always takes the colour. */
export const mixOf = (colour, { star = false, dark = false } = {}) =>
  `${colour || 'gold'}${star ? `-${STAR}` : ''}${dark ? `-${DARK}` : ''}`;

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
 * `shape`: the fire shape they are looking at, if not the one worn; choosing its own colour
 * (Indigo) has it burn in that, and any other colour in theirs (`shapeOwn`).
 * 'none' (no such colour, or one held back for Stewards and they aren't one), 'locked' (not unlocked yet: { need, have }) or 'new' (never played).
 */
export async function chooseFlame({
  uid,
  id,
  shape = '',
  player,
  steward = false,
  env = process.env,
}) {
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
  // A shape with a colour of its own (the storm's indigo): that colour, or theirs from now on
  const on = (player.shapes || []).includes(shape) ? shape : wornShape(player).id;
  const own = on ? SHAPES[on].own : '';
  if (own && want === own) {
    await store([['HSET', key, 'shapeOwn', '1']], { env });
    return { result: 'ok', id: want, bought: false };
  }
  const theirs = own ? [['HSET', key, 'shapeOwn', '0']] : [];
  if (!want) {
    await store([...old, ...theirs, ['HSET', key, 'flame', '']], { env });
    return { result: 'ok', id: '', bought: false };
  }
  const f = FLAMES.find((x) => x.id === want);
  if (!f || !mayBuyFlame(f, player, steward)) return { result: 'none' };
  // One that is unlocked, not bought: worn once enough colours are bought, and never paid for
  if (f.unlock) {
    const have = paidColours(player);
    if (have < f.unlock) return { result: 'locked', need: f.unlock, have };
    await store([...old, ...theirs, ['HSET', key, 'flame', want]], { env });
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
  if (Number(done) === 1) await noteSpent('flame', f.cost, { item: want, env });
  if (theirs.length && want !== DARK && want !== STAR) await store(theirs, { env });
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
