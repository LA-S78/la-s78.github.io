// api/_lantern_eventpic.js
// The Discord message's picture during an event (owner, 2026-12-18): the beacon's own picture
// (its theme, flame state and the last stoker's flame colour) with the event drawn into it,
// the gale's wind and snow over it, the oil thief beside the brazier (peeking or caught), the
// supply caravan's merchant beside it (waiting, or the barrel delivered), or damp wood (wet logs
// at its foot, steam rising over the flames, rain falling).
// Discord can't lay pictures over each other, so each mix is made here the first time it's
// asked for, kept in the Blob store (lantern-pics/…) and served from la-s78.app as
// /lantern-pic/v1.christmas.blue.roaring.gale.webp (a rewrite in vercel.json to
// /api/proposal?lantern_pic=…; no new server function). A name always means the same
// picture, so browsers, Vercel and Discord keep it; change VERSION when the drawing changes.
// The owner's art (Gemini) is in images/lantern/events/; the page shows the same pictures
// with CSS (_css/portal/77-lantern.css .ln-gale, .ln-thief).
//
// sharp 0.33 can't write an animation from frames it drew, so each frame is encoded as a
// still WebP and the frames are put together here (mux(): the WebP container's ANMF chunks).

// sharp is loaded with the first picture, not when the function starts (owner, 2026-12-19,
// CPU cuts: ~40 ms on every cold start of the Discord function, which imports this file)
let sharp = null;
const loadSharp = async () => (sharp ||= (await import('sharp')).default);
import { get, put } from './_blob.js';
import { brazierPicture, postPicture, SCENES, THEMES } from './_lantern.js';
import { FLAME_IDS, flameOf, lightOf, pictureLook } from './_lantern_flames.js';
import { fetchStored, fetchShape } from './_lantern_store.js';
import {
  ROCKET_H,
  ROCKET_SHOWN,
  WORKS_RGB,
  burstAt,
  rocketAt,
  show,
  standing,
  trailAt,
} from '../js/lantern-fireworks.js';
import { iceFigure } from './_lantern_ice.js';
import { CODE, shadeAlone, shadeFigure, shadeOf } from './_lantern_shade.js';
import { PLACES, TAIL, catBox, tailFoot } from '../js/lantern-cat.js';
import { DRAGON, DRAGON_NEAR, RIDER, RIDER_STILL } from '../js/lantern-dragon.js';
import { DEEP, IMPS, IMP_H, IMP_W, boxOf } from '../js/lantern-snow.js';

// v5 (2026-12-23): the white and black-mix flames were remade on 2026-12-22 after v4 was set,
// so pictures drawn that day kept the old art. Raise it whenever images/lantern/flames changes.
// v6 (2026-12-25): the rainbow's Christmas and New Year braziers repainted (jewel coals).
// v7 (2026-12-27): the signal lanterns' numbers drawn as strokes (they were empty boxes).
// v8 (2026-12-29): the rainbow under black redrawn with a black core.
export const VERSION = 'v8';
/**
 * The signal lanterns (api/_lantern_events.js, 'torches'): one picture a pattern of the five,
 * e.g. sig10100 (the first and third burn). 32 of them a theme, flame and state, each made
 * the first time it is asked for, as any event's picture.
 */
export const signalArt = (lit) => `sig${lit.map((on) => (on ? 1 : 0)).join('')}`;
const SIGNALS = Array.from({ length: 32 }, (_, set) =>
  signalArt(Array.from({ length: 5 }, (_, i) => Boolean(set & (1 << i)))),
);
const isSignal = (art) => String(art).startsWith('sig');
/**
 * The snowball fight (js/lantern-snow.js draws the page's too): the frost imps still standing, a
 * picture for each set of them, e.g. imps10110. `need`: the hits each still takes (0: gone).
 */
export const impsArt = (need) => `imps${need.map((n) => (n ? 1 : 0)).join('')}`;
export const IMPS_ALL = impsArt(IMPS.map(() => 1));
const isImps = (art) => String(art).startsWith('imps');
/** The dragon, 0 to 3 as awake as that; 4: its gold alone, with Kek riding it off above. */
const isDragon = (art) => /^dragon\d$/.test(String(art));
/** The hiding cat: 0 to 3, its tail up behind that place; 4 to 7, the cat out from behind it. */
const isCat = (art) => /^cat[0-7]$/.test(String(art));
/** The numbers 1 to 5 as pen strokes in a 1 × 1 box. Drawn, not written: the server that makes
 *  the picture has no fonts, so text came out as empty boxes (owner, 2026-12-27). */
const DIGITS = {
  1: 'M.32 .28 L.55 .05 L.55 .95',
  2: 'M.2 .27 Q.24 .05 .5 .05 Q.8 .05 .8 .3 Q.8 .52 .2 .95 L.82 .95',
  3: 'M.2 .08 L.76 .08 L.44 .44 Q.8 .44 .8 .7 Q.8 .95 .5 .95 Q.3 .95 .18 .8',
  4: 'M.66 .95 L.66 .05 L.14 .66 L.88 .66',
  5: 'M.76 .06 L.3 .06 L.24 .46 Q.38 .38 .52 .38 Q.8 .38 .8 .66 Q.8 .95 .5 .95 Q.3 .95 .18 .8',
};
/** A number centred in a badge of radius r at (cx, cy). */
const digit = (n, cx, cy, r) => {
  const size = r * 1.05;
  return `<path d="${DIGITS[n]}" transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${size})" fill="none" stroke="#fff" stroke-width="${0.17}" stroke-linecap="round" stroke-linejoin="round"/>`;
};
/** Where they hang (fractions of the beacon's picture): each one's width, the gap at the sides,
 *  how far down the first hangs and how much lower the middle one; on Classic, whose brazier
 *  stands alone, in a band of night added above it. As the page's (.ln-signal, 77-lantern.css). */
const SIGNAL = {
  scene: { w: 0.11, side: 0.1, top: 0.012, sag: 0.035, band: 0 },
  classic: { w: 0.15, side: 0.03, top: 0.02, sag: 0.03, band: 0.42 },
};
export const ARTS = [
  'gale',
  'peek',
  'caught',
  'caravan',
  'paid',
  'damp',
  'chest',
  'chestopen',
  'star',
  'mallow0',
  'mallow1',
  'mallow2',
  'mallow3',
  'works',
  'cracker',
  'pile1',
  'pile3',
  'pile6',
  'pile10',
  'dragon0',
  'dragon1',
  'dragon2',
  'dragon3',
  'dragon4',
  ...Array.from({ length: 8 }, (_, i) => `cat${i}`),
  ...SIGNALS,
];
/** Who stands beside the brazier: their picture, and their width (in a scene; on Classic). */
const FIGURES = {
  peek: { file: 'thief-peek.webp', scene: 0.26, left: 0.11, classic: 0.58, room: 0.45 },
  caught: { file: 'thief-caught.webp', scene: 0.26, left: 0.11, classic: 0.58, room: 0.45 },
  caravan: { file: 'caravan-wait.webp', scene: 0.35, left: 0.03, classic: 0.66, room: 0.5 },
  paid: { file: 'caravan-paid.webp', scene: 0.35, left: 0.03, classic: 0.66, room: 0.5 },
  // The sealed chest, smaller than a person; opened, its chain spills wider (the same chest size)
  chest: { file: 'chest-sealed.webp', scene: 0.2, left: 0.12, classic: 0.46, room: 0.4 },
  chestopen: { file: 'chest-open.webp', scene: 0.223, left: 0.108, classic: 0.51, room: 0.4 },
};
/** The cracker on the ground before the fire: its width, and how far up its middle is (of the picture). */
const CRACKER = {
  scene: { w: 0.62, up: 0.14, room: 0 },
  classic: { w: 0.98, up: 0.08, room: 0.1 },
};
/** The gift swap's pile, in its place: its width, and how far up its middle is (of the picture). */
const PILE = {
  scene: { w: 0.52, up: 0.22, room: 0 },
  classic: { w: 0.8, up: 0.2, room: 0.16 },
};
const PILE_SIZES = [1, 3, 6, 10];
/** The pile's picture for so many gifts: the biggest it has reached, or null with none in it. */
export const pileArt = (n) => {
  const size = PILE_SIZES.findLast((x) => n >= x);
  return size ? `pile${size}` : null;
};
const isPile = (art) => /^pile\d+$/.test(String(art));
// Where each gift stands, the bottom row first (its middle, in gifts' widths from the pile's; its
// row), and its wrapping. As js/lantern.js PILE
const PILE_AT = [
  [0, 0, 0],
  [-1, 0, 3],
  [1, 0, 2],
  [-0.5, 1, 1],
  [0.5, 1, 0],
  [0, 2, 2],
  [-2, 0, 1],
  [2, 0, 0],
  [-1.5, 1, 2],
  [1.5, 1, 3],
];
/** The pile's gifts drawn on one see-through picture, always as wide and high as the biggest. */
async function pileFigure(strip, count) {
  await loadSharp();
  const { width, height } = await sharp(strip).metadata();
  const w = width / 4;
  const step = [Math.round(w * 0.86), Math.round(height * 0.6)];
  const [cw, ch] = [step[0] * 4 + w, step[1] * 2 + height];
  const kinds = await Promise.all(
    [0, 1, 2, 3].map((i) =>
      sharp(strip)
        .extract({ left: i * w, top: 0, width: w, height })
        .png()
        .toBuffer(),
    ),
  );
  // (the bottom row first, its ends before its middle; the ones on top stand on them)
  const layers = PILE_AT.slice(0, count)
    .sort((a, b) => a[1] - b[1] || Math.abs(b[0]) - Math.abs(a[0]))
    .map(([x, row, k]) => ({
      input: kinds[k],
      left: Math.round(cw / 2 + x * step[0] - w / 2),
      top: ch - height - row * step[1],
    }));
  return sharp({
    create: { width: cw, height: ch, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(layers)
    .png()
    .toBuffer();
}
/** Whose shadow (api/_lantern_shade.js): the shadow, or once told the sticker, before its light. */
const SHADE = { scene: 0.36, left: 0.05, classic: 0.7, room: 0.54 };
const isShade = (art) => /^(shade|found)-/.test(String(art));
/** The frozen sticker (api/_lantern_ice.js): `ice<fifths of it gone>-<sticker>`. */
const ICE_BLOCK = { scene: 0.34, left: 0.06, classic: 0.66, room: 0.52 };
const iceOf = (art) => /^ice([0-4])-(.+)$/.exec(String(art));
const figureOf = (art) => (iceOf(art) ? ICE_BLOCK : isShade(art) ? SHADE : FIGURES[art]);
/** In a scene a figure's feet are this far up the picture: on the open floor, behind the
 *  crates and gifts at the front (scene-front.webp, _scripts/lantern_scene_props.py). As the
 *  page's (.ln-thief, .ln-caravan in 77-lantern.css). */
const SCENE_FEET = 0.13;
/** Where each scene's nearest objects are (white, see-through elsewhere). */
export const frontPicture = (theme) => `/images/lantern/${theme}/scene-front.webp`;
/** Damp wood's pieces, and where they go (fractions of the beacon's picture). */
const DAMP = {
  scene: { steam: { x: 0.5, bottom: 0.5, w: 0.22 }, logs: { right: 0.06, bottom: 0.05, w: 0.24 } },
  classic: { steam: { x: 0.5, bottom: 0.52, w: 0.32 }, logs: { right: 0, bottom: 0.01, w: 0.34 } },
};
/** The shooting star over the brazier: how wide with its tail, how far from the left, how far
 *  down, and its slant (degrees); on Classic in a band of night above the brazier. */
const STAR = {
  scene: { w: 0.7, left: 0.16, top: 0.015, turn: 7, band: 0 },
  classic: { w: 0.92, left: 0.04, top: 0.02, turn: 7, band: 0.2 },
};
/** The marshmallow on its stick, held over the fire (mallow-0 to -3: pale, golden, brown, burnt),
 *  as parts of a square: its picture's place, and where the burnt one's own flame stands on it
 *  (mallow-fire/<look>.webp: the ordinary flame's shape in every look, whatever burns below) and
 *  its glow. The square is the scene's own; on Classic one that puts the brazier where the scene's
 *  stands (how wide, how far down, in brazier pictures), with a band of night above. As the
 *  page's (.ln-mallow, 77-lantern.css). */
const MALLOW = {
  box: { left: 0.40556, top: 0.26667, w: 0.39444, h: 0.73333 },
  flame: { left: 0.285, top: 0.075, w: 0.365, h: 0.365 },
  glow: { left: 0.1325, top: -0.075, w: 0.68, h: 0.68 },
  scene: { size: 1, top: 0, band: 0 },
  classic: { size: 1.91, top: -0.455, band: 0.32 },
};
/** The light of the burnt one's flame, where it isn't the look's own (as the page's). */
const mallowGlow = (look) =>
  look.startsWith('rainbow-starfire')
    ? [190, 210, 110]
    : look.startsWith('rainbow')
      ? [255, 104, 170]
      : lightOf(look);
/**
 * New Year's fireworks (js/lantern-fireworks.js draws the page's too): 'works', a rocket of each
 * colour in the snow, then 'fly' and a number a colour (0 nobody picked it, 1 picked, 2 the
 * favourite), e.g. fly01200: the picked ones going up and the favourite filling the sky.
 */
export const flyArt = (counts, faves) =>
  `fly${counts.map((n, c) => (faves.includes(c) ? 2 : n ? 1 : 0)).join('')}`;
const FLY = '(?=[01]*2)[012]{5}';
const isWorks = (art) => art === 'works' || String(art).startsWith('fly');
const isMallow = (art) => /^mallow\d$/.test(String(art));
const STATES = ['roaring', 'steady', 'smoldering', 'cold'];
const FIRES = ['fire', ...FLAME_IDS.filter(Boolean)];
// A fire shape's pictures (api/_lantern_flames.js shapeLook), their folder with _ for /, e.g.
// phoenix_v1_white-black (or a sign's over one: signs_v1_bad-smut)
const SHAPED = '[a-z]+_v\\d+_[a-z-]+';
const NAME = new RegExp(
  `^${VERSION}\\.(${THEMES.join('|')})\\.(${FIRES.join('|')}|${SHAPED})\\.(${STATES.join('|')})\\.(${ARTS.join('|')}|fly${FLY}|imps(?=0*1)[01]{5}|shade-${CODE}|found-[a-z0-9]{2,24}|ice[0-4]-[a-z0-9]{2,24})\\.webp$`,
);
const ART = '/images/lantern/events/';
const LIVE = 'https://la-s78.app';

/**
 * The picture's path for an event's moment, e.g. /lantern-pic/v1.christmas.fire.steady.gale.webp.
 * `shape`: the fire shape it burns in, if any ('phoenix/white'; owner, 2026-12-29: the shape
 * vanished from Discord whenever an event began). A cold fire has none.
 */
export function eventPicture(theme, state, flame, art, shape = '') {
  const t = THEMES.includes(theme) ? theme : 'classic';
  const look = state === 'cold' ? null : pictureLook(shape);
  const fire = look ? look.folder.replaceAll('/', '_') : flameOf(flame) || 'fire';
  return `/lantern-pic/${VERSION}.${t}.${fire}.${state}.${art}.webp`;
}

/** The parts of a picture's name, or null if it isn't one. */
export function parseName(file) {
  const m = NAME.exec(String(file || ''));
  if (!m) return null;
  const [, theme, fire, state, art] = m;
  if (!fire.includes('_')) return { theme, flame: fire === 'fire' ? '' : fire, state, art };
  // (only a shape there is, and only its pictures of today)
  const [id, , colour] = fire.split('_');
  const look = pictureLook(id === 'signs' ? `sign/${colour}` : `${id}/${colour}`);
  if (state === 'cold' || look?.folder !== fire.replaceAll('_', '/')) return null;
  return { theme, flame: look.flame, shape: look.shape, state, art };
}

// --- The WebP container ---

const u24 = (n) => {
  const b = Buffer.alloc(3);
  b.writeUIntLE(n, 0, 3);
  return b;
};
function chunk(id, payload) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'ascii');
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload, Buffer.alloc(payload.length & 1)]);
}
/** A still WebP's image chunks (ALPH and VP8, or VP8L), without its header. */
function imageChunks(webp) {
  const out = [];
  for (let p = 12; p + 8 <= webp.length; ) {
    const id = webp.toString('ascii', p, p + 4);
    const size = webp.readUInt32LE(p + 4);
    const end = p + 8 + size + (size & 1);
    if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') out.push(webp.subarray(p, end));
    p = end;
  }
  return Buffer.concat(out);
}
/**
 * Frames ({ webp, x, y, w, h, delay? }: a still WebP and where it goes, x and y even; its own
 * time on screen, else `delay`) as one animation on a width×height canvas, played `loops` times
 * (0: for ever). Each frame replaces its rectangle (no blending), the
 * rest stays as the frame before left it.
 */
export function mux(frames, { width, height, delay, alpha = true, loops = 0 }) {
  const flags = 0x02 | (alpha ? 0x10 : 0);
  const vp8x = Buffer.concat([Buffer.from([flags, 0, 0, 0]), u24(width - 1), u24(height - 1)]);
  // No background colour; `loops` times through (0: for ever)
  const anim = Buffer.from([0, 0, 0, 0, loops & 0xff, (loops >> 8) & 0xff]);
  const body = [chunk('VP8X', vp8x), chunk('ANIM', anim)];
  for (const f of frames) {
    const head = Buffer.concat([
      u24(f.x / 2),
      u24(f.y / 2),
      u24(f.w - 1),
      u24(f.h - 1),
      u24(f.delay ?? delay),
    ]);
    body.push(chunk('ANMF', Buffer.concat([head, Buffer.from([0x02]), imageChunks(f.webp)])));
  }
  const all = Buffer.concat(body);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(4 + all.length, 4);
  riff.write('WEBP', 8, 'ascii');
  return Buffer.concat([riff, all]);
}

/** The rectangle where two frames (RGBA, or RGB: `n` 3) differ (x, y even), or null if they don't. */
export function changed(a, b, w, h, tolerance = 6, n = 4) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * n;
    for (let x = 0; x < w; x++) {
      const i = row + x * n;
      if (
        Math.abs(a[i] - b[i]) > tolerance ||
        Math.abs(a[i + 1] - b[i + 1]) > tolerance ||
        Math.abs(a[i + 2] - b[i + 2]) > tolerance ||
        (n > 3 && Math.abs(a[i + 3] - b[i + 3]) > tolerance)
      ) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  x0 -= x0 & 1;
  y0 -= y0 & 1;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// --- Drawing ---

// The fire shapes' pictures move for 4 to 6 seconds (84 to 119 frames; a flame's 18), so with an
// event every other frame is drawn: smooth enough, in half the time and bytes
const MANY_FRAMES = 60;

const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** A repeatable random sequence (the same snow every time a picture is made). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The gale's moving parts: snowflakes and faint streaks of wind, all blowing one way (left to
 * right, a little down). Each lives part of the loop, fading in and out as it drifts, at its
 * own moment, so the loop never shows a seam and nothing rocks back and forth (owner,
 * 2026-12-18: the whole wind swaying "is very uncomfortable to look at").
 */
function gusts(w, h) {
  const rand = seeded(20261218);
  const k = w / 540;
  const flakes = Array.from({ length: Math.round(70 * k * (h / 540)) }, () => ({
    x: rand() * w * 1.1 - w * 0.1,
    y: rand() * h * 1.05 - h * 0.1,
    r: (1.2 + rand() * 2.6) * k,
    at: rand(),
    life: 0.55 + rand() * 0.45,
    dx: (70 + rand() * 90) * k,
    dy: (12 + rand() * 30) * k,
    a: 0.55 + rand() * 0.4,
  }));
  const streaks = Array.from({ length: 7 }, () => ({
    x: rand() * w * 0.9 - w * 0.2,
    y: rand() * h * 0.85,
    len: (50 + rand() * 70) * k,
    at: rand(),
    life: 0.5 + rand() * 0.3,
    dx: (150 + rand() * 120) * k,
    dy: (10 + rand() * 20) * k,
    a: 0.12 + rand() * 0.12,
  }));
  // How far into its life a part is at moment t (0 → 1), or null while it's unseen
  const age = (p, t) => {
    const g = (((t - p.at) % 1) + 1) % 1;
    return g < p.life ? g / p.life : null;
  };
  const fade = (g) => Math.sin(Math.PI * g);
  return (t) => {
    const parts = [];
    for (const s of streaks) {
      const g = age(s, t);
      if (g === null) continue;
      const x = s.x + s.dx * g;
      const y = s.y + s.dy * g;
      const ang = (Math.atan2(s.dy, s.dx) * 180) / Math.PI;
      parts.push(
        `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${s.len.toFixed(1)}" ry="${(1.4 * k).toFixed(2)}" fill="url(#s)" opacity="${(s.a * fade(g)).toFixed(3)}" transform="rotate(${ang.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`,
      );
    }
    for (const f of flakes) {
      const g = age(f, t);
      if (g === null) continue;
      parts.push(
        `<circle cx="${(f.x + f.dx * g).toFixed(1)}" cy="${(f.y + f.dy * g).toFixed(1)}" r="${f.r.toFixed(2)}" fill="url(#f)" opacity="${(f.a * fade(g)).toFixed(3)}"/>`,
      );
    }
    return Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="f"><stop offset="0" stop-color="#fff"/><stop offset="0.5" stop-color="#eef6ff" stop-opacity="0.8"/><stop offset="1" stop-color="#eef6ff" stop-opacity="0"/></radialGradient><linearGradient id="s"><stop offset="0" stop-color="#dbeafe" stop-opacity="0"/><stop offset="0.5" stop-color="#f0f7ff"/><stop offset="1" stop-color="#dbeafe" stop-opacity="0"/></linearGradient></defs>${parts.join('')}</svg>`,
    );
  };
}

/**
 * Damp wood's rain: thin drops falling straight down, each by whole heights over the loop (so
 * it has no seam), over a cool tint.
 */
function rain(w, h, loops) {
  const rand = seeded(20261219);
  const k = w / 540;
  const drops = Array.from({ length: Math.round(55 * k * (h / 540)) }, () => ({
    x: rand() * w,
    y: rand() * h,
    len: (9 + rand() * 8) * k,
    a: 0.3 + rand() * 0.3,
  }));
  return (t) => {
    const lines = drops.map((d) => {
      const y = (d.y + t * h * loops) % (h + d.len);
      return `<path d="M${d.x.toFixed(1)} ${(y - d.len).toFixed(1)}v${d.len.toFixed(1)}" opacity="${d.a.toFixed(2)}"/>`;
    });
    return Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#1e2838" fill-opacity="0.22"/><g stroke="#d6e4f5" stroke-width="${(1.3 * k).toFixed(2)}" stroke-linecap="round">${lines.join('')}</g></svg>`,
    );
  };
}

/** A puff of steam at moment g of its rise (0 → 1): bigger and higher, fading in then out. */
async function puff(steam, g, { width, x, bottom }) {
  await loadSharp();
  const scale = 0.55 + 0.45 * g;
  const op = g < 0.35 ? (g / 0.35) * 0.75 : 0.75 * (1 - (g - 0.35) / 0.65);
  const pw = Math.max(4, Math.round(width * scale));
  const png = await sharp(steam)
    .resize({ width: pw })
    .ensureAlpha()
    .linear([1, 1, 1, Math.max(0, op)], [0, 0, 0, 0])
    .png()
    .toBuffer();
  const ph = (await sharp(png).metadata()).height;
  const rise = Math.round(ph * (0.18 - 0.32 * g));
  return { input: png, left: Math.round(x - pw / 2), top: Math.round(bottom - ph + rise) };
}

/** The frames of a moving picture, each put in place by `place`. */
async function framesOf(file, place) {
  const { data, info } = await sharp(file, { animated: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const height = info.pageHeight || info.height;
  const raw = { width: info.width, height, channels: 4 };
  const size = info.width * height * 4;
  return Promise.all(
    Array.from({ length: data.length / size }, (_, i) =>
      place(sharp(data.subarray(size * i, size * (i + 1)), { raw })),
    ),
  );
}

/** The darker, colder sky under the wind (the page's .ln-gale background). */
const sky = (w, h) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="g"><stop offset="0" stop-color="#0c1830" stop-opacity="0.15"/><stop offset="1" stop-color="#0c1830" stop-opacity="0.45"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`,
  );

/**
 * The beacon's picture (animated WebP bytes) with the event drawn in. `art` is one of ARTS;
 * `overlay` its picture (damp: { logs, steam }; marshmallow: { food, light, fire }); `classic` says the base is the brazier alone
 * (no scene, see-through around it), so a figure gets room to its left.
 */
export async function drawEventPicture(
  base,
  overlay,
  art,
  { classic = false, quality = 60, blur = 1, front = null, flame = '' } = {},
) {
  await loadSharp();
  const meta = await sharp(base, { animated: true }).metadata();
  const w = meta.width;
  const h = meta.pageHeight || meta.height;
  const pages = meta.pages || 1;
  const skip = pages > MANY_FRAMES ? 2 : 1;
  const n = Math.ceil(pages / skip);
  const delay = (meta.delay?.[0] || 67) * skip;
  const tall = await sharp(base, { animated: true }).ensureAlpha().raw().toBuffer();
  const frameOf = (i) => {
    const p = (i % n) * skip;
    return tall.subarray(w * h * 4 * p, w * h * 4 * (p + 1));
  };
  // One loop of the flames (the snow's parts each live part of it, so it needn't be longer);
  // damp wood two, so its steam rises slowly (3 s)
  const damp = art === 'damp';
  const signal = isSignal(art) ? SIGNAL[classic ? 'classic' : 'scene'] : null;
  const shooting = art === 'star' ? STAR[classic ? 'classic' : 'scene'] : null;
  const mallow = isMallow(art) ? MALLOW[classic ? 'classic' : 'scene'] : null;
  const dragon = isDragon(art);
  const cat = isCat(art);
  const imps = isImps(art) || dragon || cat; // (laid out alike)
  const crack =
    art === 'cracker' || isPile(art)
      ? (isPile(art) ? PILE : CRACKER)[classic ? 'classic' : 'scene']
      : null;
  const loops = damp && skip === 1 ? 2 : 1;
  const count = n * loops;
  // (in a shape's longer loop the wind or steam goes round more than once, to keep its speed)
  const rounds = Math.max(1, Math.round((count * delay) / (damp ? 3000 : 1500)));

  // The canvas: the base, with room on the left for a figure when it's the brazier alone
  const fig = figureOf(art);
  // (the imps stand on both sides, and nearer than a figure: room all round but above)
  const room = classic && (fig || imps) ? Math.round(w * (imps ? IMPS_ROOM.side : fig.room)) : 0;
  const cw = w + room * (imps ? 2 : 1);
  // (the signal lanterns, the shooting star and the marshmallow on Classic: a band of night
  // above the brazier)
  const up = Math.round(h * ((signal || shooting || mallow)?.band || 0));
  const ch =
    h +
    up +
    (classic && imps ? Math.round(h * (dragon || cat ? DRAGON_ROOM : IMPS_ROOM.below)) : 0) +
    (crack ? Math.round(h * crack.room) : 0);
  const thiefW = fig ? Math.round(w * (classic ? fig.classic : fig.scene)) : 0;
  const thiefPng = fig ? await sharp(overlay).resize({ width: thiefW }).png().toBuffer() : null;
  const thiefH = fig ? (await sharp(thiefPng).metadata()).height : 0;
  const thiefLeft = classic || !fig ? 0 : Math.round(w * fig.left);
  const thiefTop = Math.max(2, h - thiefH - Math.round(h * (classic ? 0.02 : SCENE_FEET)));
  // A scene's nearest objects, drawn again over the figure so it stands behind them. The
  // post is the scene's middle square (_scripts/lantern_flames.mjs), so the mask is cut alike
  const frontA =
    front && fig && !classic
      ? await sharp(front).resize(w, h, { fit: 'cover' }).extractChannel('alpha').raw().toBuffer()
      : null;

  // Damp wood: the wet logs still at the brazier's foot, steam and rain moving
  const spot = damp ? DAMP[classic ? 'classic' : 'scene'] : null;
  let logs = null;
  if (damp) {
    const lw = Math.round(w * spot.logs.w);
    const png = await sharp(overlay.logs).resize({ width: lw }).png().toBuffer();
    const lh = (await sharp(png).metadata()).height;
    logs = {
      input: png,
      left: Math.round(w - lw - w * spot.logs.right),
      top: Math.round(h - lh - h * spot.logs.bottom),
    };
  }
  const drops = damp ? rain(cw, h, loops)(0) : null;

  // The wind as the owner's picture, still; what moves is drawn on it (gusts())
  let windImg = art === 'gale' ? sharp(overlay).resize(cw, h, { fit: 'cover' }) : null;
  if (windImg && blur) windImg = windImg.blur(blur);
  if (windImg) windImg = windImg.ensureAlpha().linear([1, 1, 1, 0.8], [0, 0, 0, 0]);
  const wind = windImg ? await windImg.png().toBuffer() : null;
  const snow = wind ? gusts(cw, h) : null;
  const skyPng = wind ? sky(cw, h) : null;
  // The scenes cover their whole picture, so there's no see-through layer to keep; Classic's
  // brazier stands alone, and in a gale on the night's blue (the wind needs a sky to show on)
  const opaque =
    !classic || art === 'gale' || damp || Boolean(signal || shooting || mallow || imps);
  const background =
    classic && (art === 'gale' || damp || signal || shooting || mallow || imps)
      ? { r: 20, g: 26, b: 42, alpha: 1 }
      : CLEAR;
  // The signal lanterns: each on its chain from the top, burning or dark, its number under it
  // (they stand still: only the flames below move, so the picture stays small)
  let hung = null;
  if (signal) {
    const lw = Math.round(w * signal.w);
    const [litPng, darkPng] = await Promise.all(
      [overlay.lit, overlay.dark].map((x) => sharp(x).resize({ width: lw }).png().toBuffer()),
    );
    const lh = (await sharp(litPng).metadata()).height;
    const on = [...art.slice(3)].map((c) => c === '1');
    const step = (w - 2 * w * signal.side - lw) / (on.length - 1);
    const r = Math.max(9, Math.round(lw * 0.17));
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}">`;
    hung = [];
    on.forEach((lit, i) => {
      const x = Math.round(w * signal.side + i * step);
      const y = Math.round(
        ch * signal.top + h * signal.sag * Math.sin((Math.PI * i) / (on.length - 1)),
      );
      const cx = x + lw / 2;
      svg += `<line x1="${cx}" y1="0" x2="${cx}" y2="${y + 6}" stroke="#23262b" stroke-width="${Math.max(2, lw * 0.04)}"/>`;
      if (lit) svg += `<circle cx="${cx}" cy="${y + lh * 0.58}" r="${lw * 1.05}" fill="url(#g)"/>`;
      svg += `<circle cx="${cx}" cy="${y + lh + r + 2}" r="${r}" fill="#0f141c" fill-opacity="0.85" stroke="${lit ? '#f59e0b' : '#8a8f98'}" stroke-width="2"/>${digit(i + 1, cx, y + lh + r + 2, r)}`;
      hung.push({ input: lit ? litPng : darkPng, left: x, top: y });
    });
    svg += `<defs><radialGradient id="g"><stop offset="0" stop-color="#ffb347" stop-opacity="0.5"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient></defs></svg>`;
    hung.unshift({ input: Buffer.from(svg), left: 0, top: 0 });
  }

  // The shooting star with its tail, still (crossing, every frame would carry it: the page has it
  // fly), cut to the picture where its slant takes it past the edge
  let star = null;
  if (shooting) {
    const left = Math.round(w * shooting.left);
    const top = Math.round(ch * shooting.top);
    const flown = await sharp(overlay)
      .resize({ width: Math.round(w * shooting.w) })
      .rotate(shooting.turn, { background: CLEAR })
      .png()
      .toBuffer();
    const size = await sharp(flown).metadata();
    const input = await sharp(flown)
      .extract({
        left: 0,
        top: 0,
        width: Math.min(size.width, cw - left),
        height: Math.min(size.height, ch - top),
      })
      .png()
      .toBuffer();
    star = { input, left, top };
  }

  // The crackers (or the gift swap's pile): one whole, on the ground before the fire (on Classic, a little below it), still
  let lying = null;
  if (crack) {
    const input = await sharp(overlay)
      .resize({ width: Math.round(w * crack.w) })
      .png()
      .toBuffer();
    const size = await sharp(input).metadata();
    const top = Math.min(ch - size.height, Math.round(ch - h * crack.up - size.height / 2));
    lying = { input, left: Math.round((cw - size.width) / 2), top };
  }

  // The marshmallow, still, in the fire's light; burnt, its top burns in a flame of its own
  const toast = [];
  let blaze = [];
  if (mallow) {
    const size = w * mallow.size;
    // (a part of the square, cut to the canvas where it's wider)
    const place = async (img, spot, blend = 'over') => {
      const left = Math.round((w - size) / 2 + size * spot.left);
      const top = Math.round(up + h * mallow.top + size * spot.top);
      const width = Math.round(size * spot.w);
      const height = Math.round(size * spot.h);
      const x = Math.max(0, -left);
      const y = Math.max(0, -top);
      const drawn = await img.resize(width, height, { fit: 'fill' }).png().toBuffer();
      const input = await sharp(drawn)
        .extract({
          left: x,
          top: y,
          width: Math.min(width - x, cw - Math.max(0, left)),
          height: Math.min(height - y, ch - Math.max(0, top)),
        })
        .png()
        .toBuffer();
      return { input, left: left + x, top: top + y, blend };
    };
    const colour = overlay.fire ? mallowGlow(flame) : lightOf(flame);
    if (overlay.fire) {
      const rgb = colour.join(',');
      const glow = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><defs><radialGradient id="g"><stop offset="0" stop-color="rgb(${rgb})" stop-opacity="0.5"/><stop offset="0.35" stop-color="rgb(${rgb})" stop-opacity="0.3"/><stop offset="0.7" stop-color="rgb(${rgb})" stop-opacity="0.09"/><stop offset="1" stop-color="rgb(${rgb})" stop-opacity="0"/></radialGradient></defs><rect width="400" height="400" fill="url(#g)"/></svg>`;
      toast.push(await place(sharp(Buffer.from(glow)), MALLOW.glow, 'screen'));
    }
    toast.push(await place(sharp(overlay.food), MALLOW.box));
    const lit = await sharp(overlay.light)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    for (let p = 0; p < lit.data.length; p += 4) lit.data.set(colour, p);
    toast.push(await place(sharp(lit.data, { raw: lit.info }), MALLOW.box, 'screen'));
    if (overlay.fire) blaze = await framesOf(overlay.fire, (img) => place(img, MALLOW.flame));
  }

  // The imps, still (as the other figures, below), behind the scene's nearest objects
  // (the dragon before them, on the near floor)
  const line = dragon
    ? await dragonLayer(overlay, { cw, ch, w, h, room, classic })
    : cat
      ? await catLayer(overlay, art, { cw, ch, w, h, room, classic })
      : imps
        ? await impsLayer(overlay, art, { cw, ch, w, h, room, front, classic })
        : null;

  const raws = [];
  for (let i = 0; i < count; i++) {
    const t = i / count; // 0 → 1 over the loop
    const layers = [
      { input: frameOf(i), raw: { width: w, height: h, channels: 4 }, left: room, top: up },
    ];
    if (wind) {
      layers.push({ input: skyPng, left: 0, top: 0 });
      layers.push({ input: wind, left: 0, top: 0 });
      layers.push({ input: snow((t * rounds) % 1), left: 0, top: 0 });
    } else if (damp) {
      // The rain held still here (falling, every pixel of every frame would change: 2 MB);
      // the page lets it fall
      layers.push({ input: drops, left: 0, top: 0 });
      // Two puffs rising in turn, half a rise apart
      for (const off of [0, 0.5]) {
        layers.push(
          await puff(overlay.steam, (t * rounds + off) % 1, {
            width: w * spot.steam.w,
            x: room + w * spot.steam.x,
            bottom: h * (1 - spot.steam.bottom),
          }),
        );
      }
      layers.push(logs);
    } else if (mallow) {
      layers.push(...toast);
      // (its flame goes round a whole number of times, so the loop has no seam)
      const turns = Math.max(1, Math.round((count * delay) / ((blaze.length || 1) * 67)));
      if (blaze.length)
        layers.push(blaze[Math.floor((i * blaze.length * turns) / count) % blaze.length]);
    } else if (star) {
      layers.push(star);
    } else if (lying) {
      layers.push(lying);
    } else if (hung) {
      layers.push(...hung);
    } else if (line) {
      layers.push(line);
    } else {
      // The figure stands still (the page has the thief lean out): moving, every frame would
      // carry it and the flames together, four times the bytes
      layers.push({ input: thiefPng, left: thiefLeft, top: thiefTop });
    }
    const raw = await sharp({ create: { width: cw, height: ch, channels: 4, background } })
      .composite(layers)
      .raw()
      .toBuffer();
    if (frontA) {
      const src = frameOf(i);
      for (let p = 0; p < frontA.length; p++) {
        const a = frontA[p];
        if (!a) continue;
        const o = p * 4;
        for (let c = 0; c < 3; c++) raw[o + c] = (src[o + c] * a + raw[o + c] * (255 - a)) / 255;
      }
    }
    raws.push(raw);
  }
  // Each frame only where it differs from the one before (the first, and so each loop's
  // start, whole); a frame the same as the one before still holds its time
  const frames = [];
  for (let i = 0; i < count; i++) {
    const box = i ? changed(raws[i - 1], raws[i], cw, ch) : { x: 0, y: 0, w: cw, h: ch };
    const part = box || { x: 0, y: 0, w: 2, h: 2 };
    let img = sharp(raws[i], { raw: { width: cw, height: ch, channels: 4 } }).extract({
      left: part.x,
      top: part.y,
      width: part.w,
      height: part.h,
    });
    if (opaque) img = img.removeAlpha();
    frames.push({
      ...part,
      webp: await img.webp({ quality, alphaQuality: 80, effort: 2 }).toBuffer(),
    });
  }
  return mux(frames, { width: cw, height: ch, delay, alpha: !opaque });
}

// --- The snowball fight ---

/** Classic's room for the imps beside and below the brazier (of its picture). */
const IMPS_ROOM = { side: 0.36, below: 0.08 };
/**
 * The imps still standing (`art`) as one see-through layer the size of the canvas: each cut from
 * the sheet with a shadow at its feet, and the scene's nearest objects cut out of them.
 */
async function impsLayer(sheet, art, { cw, ch, w, h, room, front, classic }) {
  const parts = [];
  const { width } = await sharp(sheet).metadata();
  const cell = width / IMPS.length; // (the sheet's own size)
  for (const i of DEEP.filter((n) => art[4 + n] === '1')) {
    const imp = IMPS[i];
    const box = boxOf(imp);
    let pic = sharp(sheet).extract({
      left: Math.round(i * cell),
      top: 0,
      width: Math.round(cell),
      height: Math.round((cell * IMP_H) / IMP_W),
    });
    if (imp.side > 0) pic = pic.flop();
    const href = `data:image/png;base64,${(await pic.png().toBuffer()).toString('base64')}`;
    parts.push(
      `<ellipse cx="${imp.x}" cy="${imp.y - 4}" rx="${imp.w * 0.34}" ry="${imp.w * 0.06}" fill="#080c1a" fill-opacity="0.36"/><image href="${href}" x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"/>`,
    );
  }
  const layers = [
    {
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><g transform="${sceneOn({ w, h, room, classic })}">${parts.join('')}</g></svg>`,
      ),
      left: 0,
      top: 0,
    },
  ];
  if (front && !classic) {
    const input = await sharp(front).resize(w, h, { fit: 'cover' }).png().toBuffer();
    layers.push({ input, left: 0, top: 0, blend: 'dest-out' });
  }
  const input = await sharp({
    create: { width: cw, height: ch, channels: 4, background: CLEAR },
  })
    .composite(layers)
    .png()
    .toBuffer();
  return { input, left: 0, top: 0 };
}

/** Classic's room below the brazier for the dragon, and how much lower the ride is drawn there. */
const DRAGON_ROOM = 0.13;
const RIDE_DOWN = 175;
/** A scene's units on the canvas: an SVG group's transform. */
function sceneOn({ w, h, room, classic }) {
  const size = classic ? Math.round((w * SQUARE) / ALONE.w) : w;
  const left = classic ? room - Math.round((size * ALONE.left) / SQUARE) : 0;
  const top = classic ? h - size + Math.round((size * ALONE.bottom) / SQUARE) : 0;
  return `translate(${left} ${top}) scale(${size / SQUARE}) translate(${-SQUARE_X} 0)`;
}

/** The sleeping dragon (`pics`: it on its gold; or the gold, and the two flying off), still. */
async function dragonLayer(pics, { cw, ch, w, h, room, classic }) {
  const at = [
    { x: DRAGON_NEAR, y: DRAGON.y - DRAGON.h, w: DRAGON.w, h: DRAGON.h },
    {
      ...RIDER_STILL,
      x: RIDER_STILL.x - RIDER.w / 2,
      y: RIDER_STILL.y + (classic ? RIDE_DOWN : 0) - RIDER.h / 2,
      w: RIDER.w,
      h: RIDER.h,
    },
  ];
  const parts = await Promise.all(
    pics.map(async (pic, i) => {
      const png = (await sharp(pic).png().toBuffer()).toString('base64');
      const b = at[i];
      return `<image href="data:image/png;base64,${png}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/>`;
    }),
  );
  const floor = `<ellipse cx="${DRAGON_NEAR + DRAGON.w / 2}" cy="1022" rx="${DRAGON.w * 0.49}" ry="26" fill="#08060a" fill-opacity="0.4"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><g transform="${sceneOn({ w, h, room, classic })}">${floor}${parts.join('')}</g></svg>`;
  return { input: await sharp(Buffer.from(svg)).png().toBuffer(), left: 0, top: 0 };
}

/** The places' pictures, then the tail; or the cat's tail and the cat, cut from their sheet. */
async function catParts(arts) {
  const { width, height } = await sharp(arts[4]).metadata();
  if (width < height) return arts;
  const half = Math.floor(width / 2);
  const cut = (left) =>
    sharp(arts[4]).extract({ left, top: 0, width: half, height }).png().toBuffer();
  return [...arts.slice(0, 4), await cut(half), await cut(0)];
}
/** The cat's four places, with its tail (`art` cat0–3) or itself (cat4–7) behind one, still. */
async function catLayer(arts, art, { cw, ch, w, h, room, classic }) {
  const n = Number(art.slice(-1));
  const p = PLACES[n % 4];
  const out = n > 3;
  const uris = await Promise.all(
    (await catParts(arts)).map(
      async (pic) =>
        `data:image/png;base64,${(await sharp(pic).png().toBuffer()).toString('base64')}`,
    ),
  );
  const image = (href, b, turned) =>
    `<image href="${href}" x="0" y="0" width="${b.w}" height="${b.h}" transform="translate(${turned ? b.x + b.w : b.x} ${b.y}) scale(${turned ? -1 : 1} 1)"/>`;
  const foot = tailFoot(p);
  const across = p.side < 0 ? 1 - TAIL.foot : TAIL.foot;
  const behind = out
    ? [4, 5].map((i) => image(uris[i], catBox(p), p.side < 0)).join('')
    : image(
        uris[4],
        { x: foot.x - TAIL.w * across, y: foot.y - TAIL.h, w: TAIL.w, h: TAIL.h },
        p.side < 0,
      );
  const floor = PLACES.map(
    (x) =>
      `<ellipse cx="${x.x}" cy="${x.y - 6}" rx="${x.w * 0.55}" ry="13" fill="#08060a" fill-opacity="0.45"/>`,
  ).join('');
  const places = PLACES.map((x, i) =>
    image(uris[i], { x: x.x - x.w / 2, y: x.y - x.h, w: x.w, h: x.h }),
  ).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cw}" height="${ch}"><g transform="${sceneOn({ w, h, room, classic })}">${floor}${behind}${places}</g></svg>`;
  return { input: await sharp(Buffer.from(svg)).png().toBuffer(), left: 0, top: 0 };
}

// --- New Year's fireworks ---

// The post's picture is the scene's middle square: 1050 of its 1400 units, from this one
const SQUARE = 1050;
const SQUARE_X = 175;
// Classic's brazier stands in the same square, as wide and as high up as a scene's
const ALONE = { w: 644, left: 203, bottom: 100 };
// How strongly a scene is lit by its fire (as _scripts/lantern_flames.mjs, which made the posts)
const LIT = { smoldering: 0.4, steady: 0.75, roaring: 1 };
const FLY_MS = 8000; // about how long the show is, a whole number of the flames' loops
const FLY_STEP_MS = 100;
const screened = (a, b) => 255 - ((255 - a) * (255 - b)) / 255;

/**
 * A scene's square as its post has it behind the flames (raw RGB), or null with no pictures of it.
 * `hush` (its alpha: 0 where the scene's painted fireworks are) leaves those out.
 */
async function sceneBehind({ scene, light, hush }, size, { state, flame, theme }) {
  if (!scene || !light) return null;
  const wide = Math.round((size * 1400) / SQUARE);
  const left = Math.floor((wide - size) / 2);
  const cut = (img) =>
    sharp(img)
      .resize(wide, size, { fit: 'fill' })
      .ensureAlpha()
      .extract({ left, top: 0, width: size, height: size })
      .raw()
      .toBuffer();
  const [base, lit, quiet] = await Promise.all([cut(scene), cut(light), hush && cut(hush)]);
  const amount = LIT[state] || 0;
  const glow = lightOf(flame);
  const out = { lit: new Float32Array(size * size * 3), quiet: new Float32Array(size * size * 3) };
  const R = wide * 0.45;
  const { width, floor } = SCENES[theme];
  const cy = size - floor * size - width * wide * (391 / 330) * 0.3;
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) + left;
    const y = Math.floor(i / size);
    const far = Math.hypot((x - wide / 2) / R, (y - cy) / (R * 0.55));
    const near = amount * 0.5 * Math.max(0, 1 - far) ** 1.6;
    for (let c = 0; c < 3; c++) {
      const from = base[i * 4 + c];
      const by = ((lit[i * 4 + c] * lit[i * 4 + 3]) / 255) * amount;
      const under = (v) => screened(screened(from, v), glow[c] * near);
      out.lit[i * 3 + c] = under(by);
      out.quiet[i * 3 + c] = quiet ? under((by * quiet[i * 4 + 3]) / 255) : under(by);
    }
  }
  return out;
}

const WORKS_IDS = Object.keys(WORKS_RGB);
const px = (n) => n.toFixed(1);
/** The show's light at `t` (on black, to be added to the sky). */
function lightSvg(plan, t, size) {
  const parts = [];
  const defs = [];
  plan.bursts.forEach((from, i) => {
    const b = burstAt(from, t);
    if (!b) return;
    const rgb = `rgb(${b.rgb.join(',')})`;
    defs.push(
      `<radialGradient id="g${i}"><stop offset="0" stop-color="${rgb}" stop-opacity="${(0.34 * b.light).toFixed(3)}"/><stop offset="0.4" stop-color="${rgb}" stop-opacity="${(0.13 * b.light).toFixed(3)}"/><stop offset="1" stop-color="${rgb}" stop-opacity="0"/></radialGradient>`,
    );
    parts.push(`<circle cx="${b.x}" cy="${b.y}" r="${px(b.r * 2.6)}" fill="url(#g${i})"/>`);
    for (const l of b.lines) {
      const d = l.d.map((s) => `M${px(s[0])} ${px(s[1])}L${px(s[2])} ${px(s[3])}`).join('');
      parts.push(
        `<path d="${d}" stroke="${rgb}" stroke-opacity="${(l.a * 0.2).toFixed(2)}" stroke-width="${l.w * 4}"/><path d="${d}" stroke="${rgb}" stroke-opacity="${l.a.toFixed(2)}" stroke-width="${l.w}"/>`,
      );
    }
    const bright = `rgb(${b.rgb.map((v) => Math.round(v * 0.6 + 102)).join(',')})`;
    for (const l of b.heads) {
      // (dots: strokes of no length with round ends)
      const d = l.d.map(([x, y]) => `M${px(x)} ${px(y)}h0.01`).join('');
      parts.push(
        `<path d="${d}" stroke="${bright}" stroke-opacity="${l.a.toFixed(2)}" stroke-width="${px(l.r * 2)}"/>`,
      );
    }
    if (b.flash) parts.push(`<circle cx="${b.x}" cy="${b.y}" r="${px(b.flash)}" fill="#fffaeb"/>`);
  });
  for (const r of plan.rockets) {
    const trail = trailAt(r, t);
    if (!trail) continue;
    for (const d of trail.dots)
      parts.push(
        `<circle cx="${px(d.x)}" cy="${px(d.y)}" r="${px(d.r)}" fill="#ffbe5a" fill-opacity="${(d.a * 0.8).toFixed(2)}"/>`,
      );
    const rays = trail.rays.map((s) => `M${px(s[0])} ${px(s[1])}L${px(s[2])} ${px(s[3])}`).join('');
    parts.push(
      `<path d="${rays}" stroke="#ffd782" stroke-opacity="${trail.a.toFixed(2)}" stroke-width="2.5"/>`,
    );
  }
  if (!parts.length) return null;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${SQUARE_X} 0 ${SQUARE} ${SQUARE}"><defs>${defs.join('')}</defs><g fill="none" stroke-linecap="round">${parts.join('')}</g></svg>`,
  );
}
/** The rockets at `t`: standing in the snow, or on their way up. `pics`: each colour's, as PNG. */
function rocketSvg(rockets, t, pics, size) {
  const parts = [...rockets]
    .sort((a, b) => a.y - b.y)
    .map((r) => {
      const p = r.go === undefined ? { ...r, turn: 0, size: 1, up: 0 } : rocketAt(r, t);
      if (!p) return '';
      const high = (ROCKET_H / ROCKET_SHOWN) * p.size;
      const wide = (high * 76) / 329;
      const body = `<image href="${pics[r.c]}" x="${px(-wide / 2)}" y="${px(-high * (p.up ? 1 : ROCKET_SHOWN))}" width="${px(wide)}" height="${px(high)}" preserveAspectRatio="none"/>`;
      const at = `<g transform="translate(${px(p.x)} ${px(p.y)}) rotate(${px(p.turn)})"${p.up ? '' : ' clip-path="url(#snow)"'}>${body}</g>`;
      if (p.up) return at;
      return `<ellipse cx="${p.x + 6}" cy="${p.y + 2}" rx="26" ry="7" fill="#080c1a" fill-opacity="0.32"/>${at}<ellipse cx="${p.x}" cy="${p.y + 1}" rx="10" ry="4.5" fill="#bcc8de"/><ellipse cx="${p.x}" cy="${p.y - 0.5}" rx="7" ry="3.2" fill="#e2e9f6"/>`;
    });
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${SQUARE_X} 0 ${SQUARE} ${SQUARE}"><defs><clipPath id="snow"><rect x="-60" y="-400" width="120" height="400"/></clipPath></defs>${parts.join('')}</svg>`,
  );
}

/**
 * The fireworks' picture: `overlay` has the five rockets, and a scene's painting, light, nearest
 * objects and (New Year) where its painted fireworks are. What's behind the flames is known from
 * the scene's own pictures, so where the post differs from it stands the fire or its brazier,
 * and the rockets and the sky's light go behind them.
 */
export async function drawWorksPicture(
  base,
  overlay,
  art,
  { classic = false, quality = 48, state = 'steady', flame = '', theme = 'newyear' } = {},
) {
  await loadSharp();
  const meta = await sharp(base, { animated: true }).metadata();
  const w = meta.width;
  const h = meta.pageHeight || meta.height;
  const pages = meta.pages || 1;
  const each = meta.delay?.[0] || 67;
  const loop = pages * each;
  const size = classic ? Math.round((w * SQUARE) / ALONE.w) : w;
  const tall = await sharp(base, { animated: true }).ensureAlpha().raw().toBuffer();
  const place = classic
    ? {
        left: Math.round((size * ALONE.left) / SQUARE),
        top: Math.round(size - (size * ALONE.bottom) / SQUARE - h),
      }
    : { left: 0, top: 0 };

  const picks = [...art.slice(3)].map(Number);
  const fly = art !== 'works';
  const stands = standing(WORKS_IDS.map((_, c) => c));
  const plan = fly
    ? show(
        picks.flatMap((n, c) => (n ? [c] : [])),
        picks.flatMap((n, c) => (n === 2 ? [c] : [])),
      )
    : { rockets: stands, bursts: [], end: 0 };
  // (each from its own place in the row, those nobody picked left standing)
  if (fly) for (const r of plan.rockets) Object.assign(r, { x: stands[r.c].x, y: stands[r.c].y });
  const rockets = fly ? [...stands.filter((r) => !picks[r.c]), ...plan.rockets] : stands;
  const total = fly ? Math.max(1, Math.round(FLY_MS / loop)) * loop : loop;
  const speed = Math.max(1, (plan.end * 1000 + 200) / total);
  const skip = pages > MANY_FRAMES ? 2 : 1;
  const step = fly ? FLY_STEP_MS : each * skip;
  const count = Math.max(1, Math.round(total / step));
  const delay = Math.round(total / count);

  const behind = classic ? null : await sceneBehind(overlay, size, { state, flame, theme });
  const front =
    !classic && overlay.front
      ? await sharp(overlay.front)
          .resize(size, size, { fit: 'cover' })
          .extractChannel('alpha')
          .raw()
          .toBuffer()
      : null;
  const pics = await Promise.all(
    overlay.rockets.map(
      async (r) => `data:image/png;base64,${(await sharp(r).png().toBuffer()).toString('base64')}`,
    ),
  );
  const flat = (svg, background) =>
    sharp({ create: { width: size, height: size, channels: 4, background } })
      .composite([{ input: svg }])
      .raw()
      .toBuffer();
  const still = fly ? null : await flat(rocketSvg(rockets, 0, pics, size), CLEAR);
  const night = [20, 26, 42];

  const raws = [];
  for (let i = 0; i < count; i++) {
    const t = (i * delay * speed) / 1000;
    const p = Math.floor((i * delay) / each) % pages;
    const src = tall.subarray(w * h * 4 * p, w * h * 4 * (p + 1));
    const [stood, light] = await Promise.all([
      still || flat(rocketSvg(rockets, t, pics, size), CLEAR),
      fly ? lightSvg(plan, t, size) : null,
    ]).then(async ([a, svg]) => [a, svg && (await flat(svg, { r: 0, g: 0, b: 0, alpha: 1 }))]);
    const raw = Buffer.alloc(size * size * 3);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const j = y * size + x;
        const [sx, sy] = [x - place.left, y - place.top];
        const k = sx >= 0 && sx < w && sy >= 0 && sy < h ? (sy * w + sx) * 4 : -1;
        // How much of this pixel is the fire, its brazier or something nearer
        let near = 0;
        if (classic) near = k < 0 ? 0 : src[k + 3] / 255;
        else if (behind) {
          let off = 0;
          for (let c = 0; c < 3; c++)
            off = Math.max(off, Math.abs(src[k + c] - behind.lit[j * 3 + c]));
          const z = Math.min(1, Math.max(0, (off - 16) / 34));
          near = z * z * (3 - 2 * z);
        }
        if (front) near = Math.max(near, front[j] / 255);
        const a = stood[j * 4 + 3] / 255;
        for (let c = 0; c < 3; c++) {
          const was = classic ? night[c] : src[k + c];
          // The sky's painted fireworks taken out of what shows round the fire
          let v = behind ? was + (behind.quiet[j * 3 + c] - behind.lit[j * 3 + c]) : was;
          v = v * (1 - a) + stood[j * 4 + c] * a;
          if (light) v = screened(Math.max(0, Math.min(255, v)), light[j * 4 + c]);
          const over = k < 0 ? 0 : src[k + c];
          raw[j * 3 + c] = Math.max(0, Math.min(255, v * (1 - near) + over * near));
        }
      }
    raws.push(raw);
  }
  const frames = await Promise.all(
    raws.map(async (raw, i) => {
      const box = i
        ? changed(raws[i - 1], raw, size, size, 6, 3)
        : { x: 0, y: 0, w: size, h: size };
      const part = box || { x: 0, y: 0, w: 2, h: 2 };
      const webp = await sharp(raw, { raw: { width: size, height: size, channels: 3 } })
        .extract({ left: part.x, top: part.y, width: part.w, height: part.h })
        .webp({ quality, effort: 2 })
        .toBuffer();
      return { ...part, webp };
    }),
  );
  return mux(frames, { width: size, height: size, delay, alpha: false });
}

// --- Serving ---

export const blobToken = () =>
  process.env.ALLIANCE_CARD_IMAGES_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';

/** One of this site's pictures; the dev site is behind Vercel's protection (its bypass secret). */
export async function fetchPicture(site, path, fetchImpl) {
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  for (const from of site === LIVE ? [site] : [site, LIVE]) {
    const headers = bypass && from !== LIVE ? { 'x-vercel-protection-bypass': bypass } : {};
    const res = await fetchImpl(`${from}${path}`, {
      headers,
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (res?.ok) return Buffer.from(await res.arrayBuffer());
  }
  return null;
}

export const webp = (buf, cache, cdnCache) => ({
  status: 200,
  image: buf,
  contentType: 'image/webp',
  cache,
  cdnCache,
});
export const kept = (buf) => webp(buf, 'public, max-age=2592000, immutable', 'max-age=2592000');

/** ?lantern_pic=v1.christmas.fire.roaring.gale.webp → the picture, kept or made now. */
export async function serveLanternPic(file, { site = LIVE, fetchImpl = fetch } = {}) {
  // A sticker burning (api/_lantern_burnpic.js), loaded only when asked for
  if (String(file).startsWith('burn.')) {
    const { serveBurnPic } = await import('./_lantern_burnpic.js');
    return serveBurnPic(String(file), { site, fetchImpl });
  }
  // Spare copies merging (api/_lantern_mergepic.js), loaded only when asked for
  if (String(file).startsWith('merge.')) {
    const { serveMergePic } = await import('./_lantern_mergepic.js');
    return serveMergePic(String(file), { site, fetchImpl });
  }
  // A shadow alone, for the page. Kept nowhere: no two events share an address
  if (String(file).startsWith('shade.')) {
    const pic = await shadeAlone(String(file), (path) => fetchPicture(site, path, fetchImpl));
    return pic ? kept(pic) : { status: 404, json: { error: 'Not found' } };
  }
  const want = parseName(file);
  const shade = want && isShade(want.art);
  const ice = want && iceOf(want.art);
  const who = !shade
    ? ice && ice[2]
    : want.art.startsWith('shade-')
      ? shadeOf(want.art.slice(6))?.id
      : want.art.slice(6);
  if (shade && !who) return { status: 404, json: { error: 'Not found' } };
  if (!want) return { status: 404, json: { error: 'Not found' } };
  // (a shadow's is one event's alone, so it isn't kept in the store; nor is one of a sticker's ice)
  const token = shade || ice ? '' : blobToken();
  const key = `lantern-pics/${file}`;
  if (token) {
    try {
      const saved = await get(key, { access: 'private', token });
      if (saved) return kept(Buffer.from(await new Response(saved.stream).arrayBuffer()));
    } catch {
      // Not made yet (or the store is slow): made below
    }
  }
  const classic = want.theme === 'classic';
  const basePath = classic
    ? brazierPicture('classic', want.state, want.flame)
    : postPicture(want.theme, want.state, want.flame);
  // (a coloured flame's from the picture store, else the site's copy)
  const stored = (path) =>
    fetchStored(path, { fetchImpl }).then((b) => b || fetchPicture(site, path, fetchImpl));
  const works = isWorks(want.art);
  const files = shade
    ? []
    : ice
      ? ['ice.webp']
      : works
        ? WORKS_IDS.map((id) => `rocket-${id}.webp`)
        : want.art === 'damp'
          ? ['logs.webp', 'steam.webp']
          : isMallow(want.art)
            ? want.art === 'mallow3'
              ? ['mallow-3.webp', 'mallow-hot.webp', `mallow-fire/${want.flame || 'fire'}.webp`]
              : [`mallow-${want.art.slice(-1)}.webp`, 'mallow-light.webp']
            : isSignal(want.art)
              ? ['lantern-lit.webp', 'lantern-dark.webp']
              : isDragon(want.art)
                ? want.art === 'dragon4'
                  ? ['hoard.webp', 'dragon-kek.webp']
                  : [`dragon-${want.art.slice(-1)}.webp`]
                : isCat(want.art)
                  ? [
                      ...PLACES.map((_, i) => `hide-${i}.webp`),
                      Number(want.art.slice(-1)) > 3 ? 'cat.webp' : 'cat-tail.webp',
                    ]
                  : isImps(want.art)
                    ? ['imps.webp']
                    : [
                        want.art === 'gale'
                          ? 'gale.webp'
                          : want.art === 'star'
                            ? 'star.webp'
                            : want.art === 'cracker'
                              ? 'cracker.webp'
                              : isPile(want.art)
                                ? 'gifts.webp'
                                : FIGURES[want.art].file,
                      ];
  const [base, front, ...arts] = await Promise.all([
    // (a fire shape's only from there: without it no picture is made, and Discord's message
    // keeps the shape without the event)
    want.shape ? fetchShape(want.theme, want.state, want.shape, { fetchImpl }) : stored(basePath),
    !classic && (works || isImps(want.art) || figureOf(want.art))
      ? fetchPicture(site, frontPicture(want.theme), fetchImpl)
      : null,
    ...files.map((f) => fetchPicture(site, `${ART}${f}`, fetchImpl)),
  ]);
  // The fireworks go behind the fire: the scene's own painting and light, to tell it from them
  const scene =
    works && !classic
      ? await Promise.all([
          fetchPicture(site, `/images/lantern/${want.theme}/scene-base.webp`, fetchImpl),
          fetchPicture(
            site,
            `/images/lantern/${want.flame ? `flames/${want.flame}/` : ''}${want.theme}/scene-light.webp`,
            fetchImpl,
          ),
          want.theme === 'newyear' ? fetchPicture(site, `${ART}works-hush.webp`, fetchImpl) : null,
        ])
      : [];
  const pic = who
    ? await fetchPicture(site, `/images/lantern/stickers/${who}.webp`, fetchImpl)
    : null;
  const overlay = shade
    ? pic && (await shadeFigure(pic, { lit: want.art.startsWith('found-') }))
    : !arts.every(Boolean) || (ice && !pic)
      ? null
      : ice
        ? await iceFigure(arts[0], pic, ice[1] * 20)
        : works
          ? { rockets: arts, front, scene: scene[0], light: scene[1], hush: scene[2] }
          : want.art === 'damp'
            ? { logs: arts[0], steam: arts[1] }
            : isSignal(want.art)
              ? { lit: arts[0], dark: arts[1] }
              : isDragon(want.art)
                ? arts
                : isCat(want.art)
                  ? arts
                  : isMallow(want.art)
                    ? { food: arts[0], light: arts[1], fire: arts[2] }
                    : isPile(want.art)
                      ? await pileFigure(arts[0], Number(want.art.slice(4)))
                      : arts[0];
  if (!base) return { status: 502, json: { error: 'Picture unavailable' } };
  let out;
  try {
    if (!overlay) throw new Error('no event picture');
    out = works
      ? await drawWorksPicture(base, overlay, want.art, { ...want, classic })
      : await drawEventPicture(base, overlay, want.art, { classic, front, flame: want.flame });
  } catch (err) {
    // The beacon without the event rather than no picture; not kept, so it's made next time
    console.warn(`Lantern picture ${file} not made:`, err.message);
    return webp(base, 'public, max-age=300', 'max-age=300');
  }
  if (token) {
    // Waited for (2026-12-23: left running behind the answer, where the server may stop it, so
    // a picture could be made again and again)
    await put(key, out, {
      access: 'private',
      token,
      contentType: 'image/webp',
      addRandomSuffix: false,
      allowOverwrite: true,
    }).catch((err) => console.warn(`Lantern picture ${file} not stored:`, err.message));
  }
  return kept(out);
}
