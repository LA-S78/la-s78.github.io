// api/_lantern_book.js
// Keep the Lantern Lit (docs/LANTERN-PLAN.md, step R2): a player's sticker album in Discord,
// drawn as the open book (the owner's picture, images/lantern/book.webp), eight stickers a
// spread, rarest first. Stickers they have are shown in colour (Shiny ones with a gold glow
// and ✦, more than one with ×n); the others as their ink silhouette, as on the page. Drawn
// like the calendar cards (SVG → PNG with resvg; the WebP pictures read by sharp) and attached
// to the player's private reply, so no address with their Discord ID is ever made.
// Helpers, not an endpoint.

import { Resvg } from '@resvg/resvg-js';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { FONT_FILES } from './_calendar_cards.js';
import { ACHIEVEMENTS, RARITIES } from './_lantern.js';
import STORE from './_flame_store_data.js';
import { afarLast, guestGroup, isGuest } from './_lantern_stickers.js';

export const PER_SPREAD = 8;
export const WIDTH = 1200; // the PNG; the drawing is in the book picture's own units (894 × 579)
export const BOOK = { w: 894, h: 579 };
// Each page's writing area, inside the margins and clear of the spine
export const PAGES = [
  { x: 84, y: 40, w: 326 },
  { x: 480, y: 40, w: 326 },
];
const CELL = { w: 163, h: 228 };
// What a page holds (its heading to its page number), in the plain book
const CONTENT = { top: 40, bottom: 537 };
// A cover whose parchment is smaller than the plain book's (api/_lantern_looks.js): each
// page's parchment, clear of its flames (owner, 2026-12-18: the Burning Tome's flames cut
// into the words and stickers), and everything on a page is drawn smaller to fit inside it
const COVER_PAGES = {
  '/images/lantern/looks/cover-fire.webp': [
    { x: 110, y: 65, w: 278, h: 421 },
    { x: 495, y: 69, w: 285, h: 417 },
  ],
  frostfire: [
    { x: 144, y: 92, w: 242, h: 388 },
    { x: 506, y: 92, w: 242, h: 388 },
  ],
  storm: [
    { x: 132, y: 84, w: 252, h: 392 },
    { x: 504, y: 84, w: 252, h: 392 },
  ],
};
COVER_PAGES.phoenix = COVER_PAGES['/images/lantern/looks/cover-fire.webp'];
/** How a page's content is moved and shrunk to fit a cover's parchment (null: as it is). */
export function pageFit(cover, i) {
  // The same in every flame colour (images/lantern/looks/<colour>/)
  const area =
    COVER_PAGES[
      shapeOfLook(cover) || String(cover || '').replace(/\/looks\/[a-z-]+\//, '/looks/')
    ]?.[i];
  if (!area) return null;
  const page = PAGES[i];
  const h = CONTENT.bottom - CONTENT.top;
  const s = Math.min((area.w - 10) / page.w, (area.h - 6) / h);
  const tx = area.x + area.w / 2 - (page.x + page.w / 2) * s;
  const ty = area.y + area.h / 2 - (CONTENT.top + h / 2) * s;
  return { s, tx, ty };
}
const ART = 118;
const INK = '#3a2614';
const PILL = {
  common: ['#d6cfc2', '#443b30'],
  uncommon: ['#d9b68c', '#522e0c'],
  rare: ['#cbd5e1', '#1e293b'],
  epic: ['#e9d5ff', '#581c87'],
  relic: ['#fecaca', '#7f1d1d'],
};
const PILL_EARNED = ['#fde68a', '#78350f'];
const RANK_ORDER = ['R5', 'R4', 'R3', 'R2', 'R1'];

export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

/** Shortened to about `width` units at `size` (bold Inter: about 0.6 em a letter). */
export const fit = (text, size, width) => {
  const s = String(text ?? '');
  const max = Math.max(4, Math.floor(width / (size * 0.6)));
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

/** The album's order: rarest first, then by rank (R5 first), then by name. */
export function bookOrder(stickers) {
  const r = (s) => RARITIES.indexOf(s.rarity); // (common 0 … relic 4)
  const k = (s) => {
    const i = RANK_ORDER.indexOf(s.rank);
    return i < 0 ? RANK_ORDER.length : i;
  };
  return [...stickers].sort(
    (a, b) => r(b) - r(a) || k(a) - k(b) || a.name.localeCompare(b.name, 'en'),
  );
}

/**
 * The album's spreads, in order: [{ guest: tag | null, stickers }]. The set's own stickers
 * first, eight a spread; then each guest alliance's on spreads of their own (owner,
 * 2026-12-15: "clearly separate the two"), so guests never share a page with the set. Last,
 * the achievements' spreads ('achieve': api/_lantern.js ACHIEVEMENTS, eight a spread).
 */
export function albumSpreads(stickers) {
  const chunk = (list, guest) => {
    const out = [];
    for (let i = 0; i < list.length; i += PER_SPREAD) {
      out.push({ guest, stickers: list.slice(i, i + PER_SPREAD) });
    }
    return out;
  };
  const own = bookOrder(stickers.filter((s) => !isGuest(s)));
  const spreads = own.length ? chunk(own, null) : [{ guest: null, stickers: [] }];
  // Guest alliances in tag order, then the guests from other servers ('afar'), then Odds & ends
  const tags = [...new Set(stickers.filter(isGuest).map(guestGroup))].sort(afarLast);
  for (const tag of tags) {
    spreads.push(
      ...chunk(bookOrder(stickers.filter((s) => isGuest(s) && guestGroup(s) === tag)), tag),
    );
  }
  spreads.push(
    ...chunk(
      ACHIEVEMENTS.map((a) => ({ id: a.id, level: a.level, achieve: true })),
      'achieve',
    ),
  );
  return spreads;
}

/** How many spreads the album has. */
export const spreadCount = (stickers) => albumSpreads(stickers).length;

// The pictures, as PNG data URLs resvg can read, kept for this server copy (they rarely change)
const pictures = new Map();
// (a look's folder has up to three words: Starfire in a colour under black is
// '<colour>-starfire-black', 2026-12-27)
/** Whether a path is one of the game's pictures a server may fetch (and so can draw). */
export const isPicture = (path) => PICTURE.test(String(path));
const PICTURE =
  /^\/images\/lantern\/((stickers\/(alt\/|shiny\/)?[a-z0-9-]+|achievements\/[a-z0-9_]+|stamps\/[a-z0-9-]+|book|banner|looks\/([a-z]+(-[a-z]+){0,2}\/)?(frame|cover)-[a-z0-9-]+)\.webp|prep\/[a-z]+\/[a-z0-9_-]+\.png)$/;

// The fire shapes' frames and books are in the picture store (api/_lantern_looks.js
// shapeLookPicture), a book at the spread's own size (1200 x 777)
const STORED =
  /^https:\/\/[a-z0-9.-]+\/lantern\/looks\/([a-z]+)\/v\d+\/[a-z-]+\/(frame|book)\.webp$/;
/** The fire shape a stored frame or book is of, or '' for any other picture. */
export const shapeOfLook = (url) =>
  (STORE &&
    String(url || '').startsWith(`${new URL(STORE).origin}/`) &&
    String(url).match(STORED)?.[1]) ||
  '';

// --- Parts the build prepares (owner, 2026-12-19: CPU cuts, "offload" the work) ---
// The build (_scripts/lantern_prep.mjs, in GitHub Actions, whose CPU is free) makes the parts
// every server used to make for itself before its first drawing: each sticker at the spread's
// size (with its shadow, or as its silhouette), the book in each cover, the profile card's fixed
// layer and the spark round's lit scene. It makes them with the same functions as here, so a
// server lays the ready file on (images/lantern/prep/…), and only makes one itself when the
// file isn't there (an older deployment, a sticker added since).
export const PREP = '/images/lantern/prep';
/** A picture's path as a prepared file's name: looks/blue/cover-fire.webp -> looks-blue-cover-fire. */
export const prepName = (path) =>
  String(path)
    .replace(/^\/images\/lantern\//, '')
    .replace(/\.webp$/, '')
    .replace(/\//g, '-');
/**
 * A sticker's prepared layer (`owned`: in colour with its shadow; else its silhouette). `alt`:
 * true for its alt art, 'shiny' for its Shiny base.
 */
export const prepSticker = (id, owned, alt = false, achieve = false) =>
  `${PREP}/${achieve ? 'a' : 's'}/${id}${alt === 'shiny' ? '-shiny' : alt ? '-alt' : ''}-${owned ? 'lift' : 'ink'}.png`;
/** Which of a sticker's pictures an album shows: true its alt art, 'shiny' its Shiny base, false its own. */
export const shownArt = (s, got) =>
  s.alt && got?.alt === 'shown' ? true : s.shinyBase && !s.shinyFx && got?.shiny ? 'shiny' : false;
/** The book in a cover ('' the plain one), at the spread's size. */
export const prepBook = (cover = '') => `${PREP}/book/${cover ? prepName(cover) : 'plain'}.png`;

const LIVE = 'https://la-s78.app';

/**
 * A picture from this site; the dev site is behind Vercel's protection, so with its bypass
 * secret when Vercel gives one, and from the live site when this one won't answer.
 */
async function fetchPicture(site, path) {
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  for (const from of site === LIVE ? [site] : [site, LIVE]) {
    const headers = bypass && from === site ? { 'x-vercel-protection-bypass': bypass } : {};
    const res = await fetch(`${from}${path}`, { headers, signal: AbortSignal.timeout(4000) }).catch(
      () => null,
    );
    if (res?.ok) return res;
  }
  return null;
}

// The pictures' bytes as fetched, kept for this server copy (they rarely change)
const fetched = new Map();
/** A picture's bytes (WebP), or null if unreadable; failures aren't kept. */
export async function pictureBytes(site, path) {
  const stored = !!shapeOfLook(path);
  const key = stored ? path : `${site}${path}`;
  if (fetched.has(key)) return fetched.get(key);
  if (!stored && !PICTURE.test(path)) return null;
  const job = (
    stored
      ? fetch(path, { signal: AbortSignal.timeout(4000) }).then((res) => (res.ok ? res : null))
      : fetchPicture(site, path)
  )
    .then(async (res) => (res ? Buffer.from(await res.arrayBuffer()) : null))
    .catch(() => null);
  fetched.set(key, job);
  const bytes = await job;
  if (!bytes) fetched.delete(key);
  return bytes;
}

/** A picture's bytes as a PNG data URL resvg can read, at most `width` wide. */
export async function pictureData(bytes, width) {
  const png = await sharp(bytes).resize({ width, withoutEnlargement: true }).png().toBuffer();
  return `data:image/png;base64,${png.toString('base64')}`;
}

/** One of the game's own pictures (the site's), at most `width` wide; null if unreadable. */
export async function picture(site, path, width) {
  const key = `${site}${path}@${width}`;
  if (pictures.has(key)) return pictures.get(key);
  try {
    const bytes = await pictureBytes(site, path);
    if (!bytes) return null;
    const data = await pictureData(bytes, width);
    pictures.set(key, data);
    return data;
  } catch (err) {
    console.warn('Lantern book picture not read:', path, err.message);
    return null;
  }
}

// --- Drawing a spread cheaply (owner, 2026-12-18: album spreads were the biggest CPU cost) ---
// The book and the stickers are laid on as pictures with sharp, each prepared once per server
// at the spread's own pixel size (a sticker in colour with its shadow, or as its silhouette);
// resvg draws only the words and shapes on a clear layer. Finished spreads are kept too.
export const SCALE = WIDTH / BOOK.w;
export const HEIGHT = Math.round(BOOK.h * SCALE);
const BOX = Math.round(ART * SCALE);
const SHADOW = { dy: Math.round(3 * SCALE), sigma: 3 * SCALE };
const PAD = Math.ceil(3 * SHADOW.sigma) + SHADOW.dy;
const prepared = new Map(); // key -> Promise<{ input, raw?, pad }>
const once = (key, make) => {
  if (!prepared.has(key))
    prepared.set(
      key,
      make().catch((err) => {
        prepared.delete(key);
        console.warn('Lantern book picture not prepared:', key, err.message);
        return null;
      }),
    );
  return prepared.get(key);
};
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** The picture's alpha as one colour at `opacity` (raw RGBA, same size). */
function tinted({ data, info }, colour, opacity) {
  const [r, g, b] = hex(colour);
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = Math.round(data[i + 3] * opacity);
  }
  return out;
}

/** The open book at the spread's size, as raw pixels (null without its picture). */
export const bookBase = (site, cover = '') =>
  once(`${site}|book|${cover}`, async () => {
    const ready = shapeOfLook(cover) ? null : await pictureBytes(site, prepBook(cover));
    if (ready) return sharp(ready).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // Its cover (api/_lantern_looks.js: the same shape as the plain book), or the plain one
    const bytes = await pictureBytes(site, cover || '/images/lantern/book.webp');
    if (!bytes) throw new Error('no book');
    return makeBook(bytes);
  });

/** The book (or a cover) at the spread's size, as raw pixels (the build saves it as PNG). */
export const makeBook = (bytes) =>
  sharp(bytes)
    .resize(WIDTH, HEIGHT, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

/**
 * A sticker's picture ready to lay on: `owned` in colour over its soft shadow (as the old
 * "lift" filter), else its ink silhouette (42% #5a3d1f), as on the page. `alt`: its alt art
 * (unlocked and shown by the album's owner), or 'shiny': its Shiny base (they have a Shiny).
 */
const stickerLayer = (site, id, owned, alt = false, achieve = false) =>
  once(
    `${site}|${id}|${owned ? 'lift' : 'ink'}${alt ? `|${alt === 'shiny' ? 'shiny' : 'alt'}` : ''}${achieve ? '|ach' : ''}`,
    async () => {
      const ready = await pictureBytes(site, prepSticker(id, owned, alt, achieve));
      if (ready) return { input: ready, pad: owned ? PAD : 0 };
      const bytes = await pictureBytes(
        site,
        achieve
          ? `/images/lantern/achievements/${id}.webp`
          : alt === 'shiny'
            ? `/images/lantern/stickers/shiny/${id}-base.webp`
            : `/images/lantern/stickers/${alt ? 'alt/' : ''}${id}.webp`,
      );
      if (!bytes) throw new Error('no picture');
      return makeSticker(bytes, owned);
    },
  );

/**
 * A sticker's layer from its picture: `owned` in colour over its soft shadow ({ input: PNG,
 * pad: PAD }), else its ink silhouette ({ input, pad: 0 }). The build saves `input` as is.
 */
export async function makeSticker(bytes, owned) {
  const art = await sharp(bytes)
    .resize(BOX, BOX, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const raw = { width: BOX, height: BOX, channels: 4 };
  if (!owned) {
    const input = await sharp(tinted(art, '#5a3d1f', 0.42), { raw })
      .png()
      .toBuffer();
    return { input, pad: 0 };
  }
  const spread = await sharp(tinted(art, '#241508', 0.35), { raw })
    .extend({
      top: PAD + SHADOW.dy,
      bottom: PAD - SHADOW.dy,
      left: PAD,
      right: PAD,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const shadow = await sharp(spread.data, { raw: spread.info }).blur(SHADOW.sigma).png().toBuffer();
  const input = await sharp(shadow)
    .composite([{ input: await sharp(art.data, { raw }).png().toBuffer(), left: PAD, top: PAD }])
    .png()
    .toBuffer();
  return { input, pad: PAD };
}

// Finished spreads (WebP), the last few, by everything they show
const drawnSpreads = new Map();
const KEEP_SPREADS = 40;

/**
 * One sticker's place on the page: crown, name, rarity, ✦, ×n (and the shield when it has no
 * picture). Returns what goes under its picture (a Shiny's glow) and what goes over it; the
 * picture itself is laid on between them (see bookImage).
 */
function slot(s, got, art, x, y, rarityName) {
  const cx = x + CELL.w / 2;
  const top = y + 6;
  const under = [];
  const out = [];
  if (got?.shiny) {
    under.push(`<circle cx="${cx}" cy="${top + ART / 2}" r="${ART / 2 + 4}" fill="url(#glow)"/>`);
  }
  if (!art) {
    // No picture yet (JJosh): a shield, as on the page
    const sx = cx - 30;
    const sy = top + 22;
    out.push(
      `<path d="M${sx + 30} ${sy} l28 10 v20 c0 18 -12 28 -28 34 c-16 -6 -28 -16 -28 -34 v-20 z" fill="${got ? '#8a6939' : '#5a3d1f'}" fill-opacity="${got ? 1 : 0.45}"/>`,
    );
  }
  if (got?.shiny) {
    out.push(
      `<text x="${cx + ART / 2 - 6}" y="${top + 16}" font-size="18" font-weight="700" fill="#d97706" text-anchor="middle">✦</text>`,
    );
  }
  if (got?.n > 1) {
    out.push(
      `<rect x="${cx + ART / 2 - 30}" y="${top + ART - 20}" width="30" height="18" rx="9" fill="#3a2614" fill-opacity="0.85"/>`,
      `<text x="${cx + ART / 2 - 15}" y="${top + ART - 7}" font-size="11" font-weight="700" fill="#f5e7c8" text-anchor="middle">×${got.n}</text>`,
    );
  }
  let ny = top + ART + 8;
  if (s.rank === 'R5') {
    out.push(
      `<path transform="translate(${cx - 9} ${ny - 2}) scale(0.75)" d="M2 14h20l-2-10-5 5-3-7-3 7-5-5z" fill="#d4a017"/>`,
    );
  }
  ny += 14;
  // A long name a little smaller (bunny-Попрыгайчик), then shortened if it still won't fit
  // An achievement: its name shown even before it's earned (what to aim for), and its level
  const named = got || s.achieve;
  // (and smaller still for a long title: Sovereign of the Eternal Fire)
  const size = named && s.name.length > 24 ? 8 : named && s.name.length > 13 ? 10.5 : 13;
  const label = named ? fit(s.name, size, CELL.w - 18) : '???';
  const lw = Math.min(CELL.w - 6, Math.max(44, label.length * size * 0.62 + 16));
  out.push(
    `<rect x="${cx - lw / 2}" y="${ny}" width="${lw}" height="22" rx="4" fill="#ead9b4" stroke="#8a6939"/>`,
    `<text x="${cx}" y="${ny + 11 + size * 0.36}" font-size="${size}" font-weight="700" fill="#2b1a0c" text-anchor="middle">${esc(label)}</text>`,
  );
  const word = String(s.achieve ? s.levelWord : rarityName(s.rarity)).toUpperCase();
  const pw = word.length * 10 * 0.68 + 14;
  const [bg, fg] = s.achieve ? (got ? PILL_EARNED : PILL.common) : PILL[s.rarity] || PILL.common;
  out.push(
    `<rect x="${cx - pw / 2}" y="${ny + 28}" width="${pw}" height="17" rx="8.5" fill="${bg}"${s.rarity === 'relic' || (s.achieve && got) ? ' stroke="#d97706"' : ''}/>`,
    `<text x="${cx}" y="${ny + 40.5}" font-size="10" font-weight="700" fill="${fg}" text-anchor="middle" letter-spacing="0.5">${esc(word)}</text>`,
  );
  return { under: under.join(''), over: out.join(''), art: { x: cx - ART / 2, y: top } };
}

/**
 * The album's spread `spread` (0-based) as a picture ({ webp, spread, total }). `stickers`: today's (with rarities),
 * `owned`: { id: { n, shiny, alt? } }, `site`: where the pictures are, `rarityName`: r → its word
 * in the player's language, `title` / `subtitle`: the two pages' headings, `guestTitle(tag)`:
 * the first page's heading on a guest alliance's spread (marked in ember, as a separate part),
 * `counted(tag)` (null the set): what follows a section's heading, such as "17/88" (never cut
 * short, as a long heading is), `section`: a section's tag to open at its first spread, instead
 * of `spread` ('set' for the set). The answer's `sections`: [{ tag, spread }], where each begins.
 * `cover`: the album's cover picture (api/_lantern_looks.js; '' the plain book). The
 * achievements' spreads: `achieved` the player's (api/_lantern_titles.js achievementList, each
 * with `word`, its pill: "Level 6", "12/25 relights"), or else those up to `level` held;
 * `achieveName(id)` their names and `levelWord(n)` "Level n" in the player's language.
 */
export async function bookImage({
  stickers,
  owned = {},
  spread = 0,
  section = '',
  site,
  rarityName,
  title,
  subtitle,
  guestTitle = (tag) => `[${tag}]`,
  counted = () => '',
  cover = '',
  level = 1,
  achieved = null,
  achieveName = (id) => id,
  levelWord = (n) => `Level ${n}`,
}) {
  const spreads = albumSpreads(stickers);
  const total = spreads.length;
  const sections = [];
  spreads.forEach((s, i) => {
    const tag = s.guest ?? 'set';
    if (sections.at(-1)?.tag !== tag) sections.push({ tag, spread: i });
  });
  // (a section that is no longer there: the first spread)
  const wanted = section ? (sections.find((s) => s.tag === section)?.spread ?? 0) : spread;
  const at = Math.min(Math.max(0, wanted), total - 1);
  const { guest } = spreads[at];
  let shown = spreads[at].stickers;
  if (guest === 'achieve') {
    const info = new Map((achieved || []).map((a) => [a.id, a]));
    const has = (a) => (info.has(a.id) ? info.get(a.id).owned : level >= a.level);
    shown = shown.map((a) => ({
      ...a,
      name: achieveName(a.id),
      levelWord: info.get(a.id)?.word ?? levelWord(a.level),
    }));
    // (a Shiny one bought: marked Shiny, as a sticker's)
    owned = Object.fromEntries(
      shown.filter(has).map((a) => [a.id, { n: 1, shiny: info.get(a.id)?.shiny ? 1 : 0 }]),
    );
  }
  const [worn, ...arts] = await Promise.all([
    bookBase(site, cover),
    ...shown.map((s) =>
      s.image === false
        ? null
        : stickerLayer(
            site,
            s.id,
            Boolean(owned[s.id]),
            s.achieve ? false : shownArt(s, owned[s.id]),
            s.achieve,
          ),
    ),
  ]);
  // A cover that can't be read: the plain book, laid out for the plain book (2026-12-23: it
  // was a flat page, with everything shrunk to the missing cover's parchment)
  const book = worn || (cover ? await bookBase(site, '') : null);
  if (!worn) cover = '';
  const unders = [[], []];
  const parts = [[], []];
  const laid = [];
  const fits = [pageFit(cover, 0), pageFit(cover, 1)];
  // Each page's drawing, moved into its cover's parchment
  const onPage = (n, code) => {
    const f = fits[n];
    return f && code
      ? `<g transform="matrix(${f.s.toFixed(4)} 0 0 ${f.s.toFixed(4)} ${f.tx.toFixed(2)} ${f.ty.toFixed(2)})">${code}</g>`
      : code;
  };
  const shrunk = await Promise.all(
    arts.map((a, i) => {
      const f = fits[Math.floor(i / 4)];
      if (!a || !f) return a;
      return sharp(a.input)
        .metadata()
        .then(({ width }) =>
          sharp(a.input)
            .resize({ width: Math.round(width * f.s) })
            .png()
            .toBuffer(),
        )
        .then((input) => ({ input, pad: Math.round(a.pad * f.s) }));
    }),
  );
  shown.forEach((s, i) => {
    const page = PAGES[Math.floor(i / 4)];
    const j = i % 4;
    const x = page.x + (j % 2) * CELL.w;
    const y = page.y + 34 + Math.floor(j / 2) * CELL.h;
    const one = slot(s, owned[s.id], arts[i], x, y, rarityName);
    const n = Math.floor(i / 4);
    unders[n].push(one.under);
    parts[n].push(one.over);
    const f = fits[n] || { s: 1, tx: 0, ty: 0 };
    if (arts[i])
      laid.push({
        input: shrunk[i].input,
        left: Math.round((one.art.x * f.s + f.tx) * SCALE) - shrunk[i].pad,
        top: Math.round((one.art.y * f.s + f.ty) * SCALE) - shrunk[i].pad,
        id: `${s.achieve ? 'ach:' : ''}${s.id}:${owned[s.id] ? 1 : 0}${s.achieve ? '' : `:${shownArt(s, owned[s.id]) || ''}`}`,
      });
  });
  // A guest alliance's spread: its own heading and ember rules, and a faint ember wash (night
  // blue for the guests from afar, as on the page)
  // (and moss green for Odds & ends)
  // (and gold for the achievements, royal purple for the heroes)
  const heroes = guest === 'heroes';
  // (and teal for the eras)
  const era = /^era\d$/.test(String(guest));
  // (and brick red for the fire game's own)
  const fire = guest === 'fire';
  const afar = guest === 'afar';
  const extras = guest === 'extras';
  const achieve = guest === 'achieve';
  const ink = achieve
    ? '#78350f'
    : heroes
      ? '#581c87'
      : fire
        ? '#7f1d1d'
        : era
          ? '#134e4a'
          : extras
            ? '#365314'
            : afar
              ? '#1e3a8a'
              : guest
                ? '#a8431a'
                : '#6b4e2e';
  const heading = (page, text, anchor = 'start', after = '') =>
    `<text x="${anchor === 'start' ? page.x + 4 : page.x + page.w - 4}" y="${page.y + 16}" font-size="12" font-weight="700" fill="${ink}" text-anchor="${anchor}" letter-spacing="1">${esc(fit(String(text).toUpperCase(), 12, page.w - 8 - after.length * 7.2) + after)}</text>
     <line x1="${page.x}" x2="${page.x + page.w}" y1="${page.y + 25}" y2="${page.y + 25}" stroke="${achieve ? '#b45309' : heroes ? '#6b21a8' : era ? '#0f766e' : fire ? '#b91c1c' : extras ? '#4d7c0f' : afar ? '#1e3a8a' : guest ? '#c2410c' : '#5c3e1e'}" stroke-opacity="${guest ? 0.7 : 0.3}" stroke-width="${guest ? 2 : 1}"/>`;
  const wash = guest
    ? PAGES.map((p, n) =>
        onPage(
          n,
          `<rect x="${p.x - 10}" y="${p.y - 8}" width="${p.w + 20}" height="${BOOK.h - p.y - 50}" rx="10" fill="${achieve ? '#eab308' : heroes ? '#9333ea' : era ? '#14b8a6' : fire ? '#ef4444' : extras ? '#65a30d' : afar ? '#2563eb' : '#f97316'}" fill-opacity="0.07"/>`,
        ),
      ).join('')
    : '';
  const folio = (page, n, anchor) =>
    `<text x="${anchor === 'start' ? page.x + 4 : page.x + page.w - 4}" y="${BOOK.h - 42}" font-size="12" font-weight="700" fill="#6b4e2e" text-anchor="${anchor}">${n}</text>`;
  const svg = (
    body,
  ) => `<svg xmlns="http://www.w3.org/2000/svg" width="${BOOK.w}" height="${BOOK.h}" viewBox="0 0 ${BOOK.w} ${BOOK.h}">
  <defs>
    <radialGradient id="glow"><stop offset="0.55" stop-color="#fbbf24" stop-opacity="0.55"/><stop offset="1" stop-color="#f472b6" stop-opacity="0"/></radialGradient>
  </defs>
  ${body}
</svg>`;
  // Under the stickers: the page colour when the book's picture is missing, the wash, the glows
  const below =
    svg(`${book ? '' : `<rect width="${BOOK.w}" height="${BOOK.h}" rx="12" fill="#e7d6b0"/>`}
  ${wash}
  ${unders.map((u, n) => onPage(n, u.join(''))).join('')}`);
  // Over them: the words, pills and marks
  const count = counted(guest);
  const above = svg(`${onPage(
    0,
    heading(PAGES[0], guest ? guestTitle(guest) : title, 'start', count && ` · ${count}`) +
      parts[0].join('') +
      folio(PAGES[0], at * 2 + 1, 'start'),
  )}
  ${onPage(1, heading(PAGES[1], subtitle, 'end') + parts[1].join('') + folio(PAGES[1], at * 2 + 2, 'end'))}`);
  const key = createHash('sha1')
    .update(
      `${site}|${Boolean(book)}|${cover}|${below}|${above}|${laid.map((l) => l.id).join(',')}`,
    )
    .digest('hex');
  if (drawnSpreads.has(key)) {
    const webp = drawnSpreads.get(key);
    drawnSpreads.delete(key);
    drawnSpreads.set(key, webp); // the most recent last
    return { webp, spread: at, total, sections };
  }
  const layer = (code) => {
    const r = new Resvg(code, {
      fitTo: { mode: 'width', value: WIDTH },
      background: 'rgba(0,0,0,0)',
      font: { fontFiles: FONT_FILES, defaultFontFamily: 'Inter', loadSystemFonts: false },
    }).render();
    // Its pixels as they are (premultiplied), not encoded as a PNG to be read straight back
    return {
      input: Buffer.from(r.pixels),
      raw: { width: r.width, height: r.height, channels: 4, premultiplied: true },
    };
  };
  const base = book
    ? sharp(book.data, { raw: book.info })
    : sharp({
        create: {
          width: WIDTH,
          height: HEIGHT,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      });
  // As WebP: a tenth of the PNG's size, so the reply comes quicker. Effort 0: a quarter of the
  // CPU of sharp's default (~65 ms instead of ~220) for a file ~20% bigger, same quality
  const webp = await base
    .composite([
      ...(wash || unders.flat().some(Boolean) || !book ? [layer(below)] : []),
      ...laid.map(({ input, left, top }) => ({ input, left, top })),
      layer(above),
    ])
    .webp({ quality: 88, effort: 0 })
    .toBuffer();
  drawnSpreads.set(key, webp);
  if (drawnSpreads.size > KEEP_SPREADS) drawnSpreads.delete(drawnSpreads.keys().next().value);
  return { webp, spread: at, total, sections };
}
