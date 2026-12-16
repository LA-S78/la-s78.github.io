// api/_lantern_book.js
// Keep the Lantern Lit (docs/LANTERN-PLAN.md, step R2): a player's sticker album in Discord,
// drawn as the open book (the owner's picture, images/lantern/book.webp), eight stickers a
// spread, rarest first. Stickers they have are shown in colour (Shiny ones with a gold glow
// and ✦, more than one with ×n); the others as their ink silhouette, as on the page. Drawn
// like the calendar cards (SVG → PNG with resvg; the WebP pictures read by sharp) and attached
// to the player's private reply, so no address with their Discord ID is ever made.
// Helpers, not an endpoint.

import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { FONT_FILES } from './_calendar_cards.js';
import { RARITIES } from './_lantern.js';
import { afarLast, guestGroup, isGuest } from './_lantern_stickers.js';

export const PER_SPREAD = 8;
const WIDTH = 1200; // the PNG; the drawing is in the book picture's own units (894 × 579)
const BOOK = { w: 894, h: 579 };
// Each page's writing area, inside the margins and clear of the spine
const PAGES = [
  { x: 84, y: 40, w: 326 },
  { x: 480, y: 40, w: 326 },
];
const CELL = { w: 163, h: 228 };
const ART = 118;
const INK = '#3a2614';
const PILL = {
  common: ['#d6cfc2', '#443b30'],
  uncommon: ['#d9b68c', '#522e0c'],
  rare: ['#cbd5e1', '#1e293b'],
  epic: ['#e9d5ff', '#581c87'],
  relic: ['#fecaca', '#7f1d1d'],
};
const RANK_ORDER = ['R5', 'R4', 'R3', 'R2', 'R1'];

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

/** Shortened to about `width` units at `size` (bold Inter: about 0.6 em a letter). */
const fit = (text, size, width) => {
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
 * 2026-12-15: "clearly separate the two"), so guests never share a page with the set.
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
  return spreads;
}

/** How many spreads the album has. */
export const spreadCount = (stickers) => albumSpreads(stickers).length;

// The pictures, as PNG data URLs resvg can read, kept for this server copy (they rarely change)
const pictures = new Map();
const PICTURE = /^\/images\/lantern\/(stickers\/[a-z0-9-]+|book|banner)\.webp$/;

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

/** One of the game's own pictures (the site's), at most `width` wide; null if unreadable. */
export async function picture(site, path, width) {
  const key = `${site}${path}@${width}`;
  if (pictures.has(key)) return pictures.get(key);
  if (!PICTURE.test(path)) return null;
  try {
    const res = await fetchPicture(site, path);
    if (!res) return null;
    const png = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize({ width, withoutEnlargement: true })
      .png()
      .toBuffer();
    const data = `data:image/png;base64,${png.toString('base64')}`;
    pictures.set(key, data);
    return data;
  } catch (err) {
    console.warn('Lantern book picture not read:', path, err.message);
    return null;
  }
}

/** One sticker's place on the page: picture (or silhouette), crown, name, rarity, ✦, ×n. */
function slot(s, got, art, x, y, rarityName) {
  const cx = x + CELL.w / 2;
  const top = y + 6;
  const out = [];
  if (got?.shiny) {
    out.push(`<circle cx="${cx}" cy="${top + ART / 2}" r="${ART / 2 + 4}" fill="url(#glow)"/>`);
  }
  if (art) {
    out.push(
      `<image href="${art}" x="${cx - ART / 2}" y="${top}" width="${ART}" height="${ART}" preserveAspectRatio="xMidYMid meet"${got ? ' filter="url(#lift)"' : ' filter="url(#ink)"'}/>`,
    );
  } else {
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
  const size = got && s.name.length > 13 ? 10.5 : 13;
  const label = got ? fit(s.name, size, CELL.w - 18) : '???';
  const lw = Math.min(CELL.w - 6, Math.max(44, label.length * size * 0.62 + 16));
  out.push(
    `<rect x="${cx - lw / 2}" y="${ny}" width="${lw}" height="22" rx="4" fill="#ead9b4" stroke="#8a6939"/>`,
    `<text x="${cx}" y="${ny + 11 + size * 0.36}" font-size="${size}" font-weight="700" fill="#2b1a0c" text-anchor="middle">${esc(label)}</text>`,
  );
  const word = String(rarityName(s.rarity)).toUpperCase();
  const pw = word.length * 10 * 0.68 + 14;
  const [bg, fg] = PILL[s.rarity] || PILL.common;
  out.push(
    `<rect x="${cx - pw / 2}" y="${ny + 28}" width="${pw}" height="17" rx="8.5" fill="${bg}"${s.rarity === 'relic' ? ' stroke="#d97706"' : ''}/>`,
    `<text x="${cx}" y="${ny + 40.5}" font-size="10" font-weight="700" fill="${fg}" text-anchor="middle" letter-spacing="0.5">${esc(word)}</text>`,
  );
  return out.join('');
}

/**
 * The album's spread `spread` (0-based) as a picture ({ webp, spread, total }). `stickers`: today's (with rarities),
 * `owned`: { id: { n, shiny } }, `site`: where the pictures are, `rarityName`: r → its word
 * in the player's language, `title` / `subtitle`: the two pages' headings, `guestTitle(tag)`:
 * the first page's heading on a guest alliance's spread (marked in ember, as a separate part).
 */
export async function bookImage({
  stickers,
  owned = {},
  spread = 0,
  site,
  rarityName,
  title,
  subtitle,
  guestTitle = (tag) => `[${tag}]`,
}) {
  const spreads = albumSpreads(stickers);
  const total = spreads.length;
  const at = Math.min(Math.max(0, spread), total - 1);
  const { guest, stickers: shown } = spreads[at];
  const [book, ...arts] = await Promise.all([
    picture(site, '/images/lantern/book.webp', 1200),
    ...shown.map((s) =>
      s.image === false ? null : picture(site, `/images/lantern/stickers/${s.id}.webp`, 240),
    ),
  ]);
  const parts = [];
  shown.forEach((s, i) => {
    const page = PAGES[Math.floor(i / 4)];
    const j = i % 4;
    const x = page.x + (j % 2) * CELL.w;
    const y = page.y + 34 + Math.floor(j / 2) * CELL.h;
    parts.push(slot(s, owned[s.id], arts[i], x, y, rarityName));
  });
  // A guest alliance's spread: its own heading and ember rules, and a faint ember wash (night
  // blue for the guests from afar, as on the page)
  // (and moss green for Odds & ends)
  const afar = guest === 'afar';
  const extras = guest === 'extras';
  const ink = extras ? '#365314' : afar ? '#1e3a8a' : guest ? '#a8431a' : '#6b4e2e';
  const heading = (page, text, anchor = 'start') =>
    `<text x="${anchor === 'start' ? page.x + 4 : page.x + page.w - 4}" y="${page.y + 16}" font-size="12" font-weight="700" fill="${ink}" text-anchor="${anchor}" letter-spacing="1">${esc(fit(String(text).toUpperCase(), 12, page.w - 8))}</text>
     <line x1="${page.x}" x2="${page.x + page.w}" y1="${page.y + 25}" y2="${page.y + 25}" stroke="${extras ? '#4d7c0f' : afar ? '#1e3a8a' : guest ? '#c2410c' : '#5c3e1e'}" stroke-opacity="${guest ? 0.7 : 0.3}" stroke-width="${guest ? 2 : 1}"/>`;
  const wash = guest
    ? PAGES.map(
        (p) =>
          `<rect x="${p.x - 10}" y="${p.y - 8}" width="${p.w + 20}" height="${BOOK.h - p.y - 50}" rx="10" fill="${extras ? '#65a30d' : afar ? '#2563eb' : '#f97316'}" fill-opacity="0.07"/>`,
      ).join('')
    : '';
  const folio = (page, n, anchor) =>
    `<text x="${anchor === 'start' ? page.x + 4 : page.x + page.w - 4}" y="${BOOK.h - 42}" font-size="12" font-weight="700" fill="#6b4e2e" text-anchor="${anchor}">${n}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BOOK.w}" height="${BOOK.h}" viewBox="0 0 ${BOOK.w} ${BOOK.h}">
  <defs>
    <filter id="ink" x="-5%" y="-5%" width="110%" height="110%"><feFlood flood-color="#5a3d1f" flood-opacity="0.42"/><feComposite in2="SourceAlpha" operator="in"/></filter>
    <filter id="lift" x="-15%" y="-15%" width="130%" height="140%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#241508" flood-opacity="0.35"/></filter>
    <radialGradient id="glow"><stop offset="0.55" stop-color="#fbbf24" stop-opacity="0.55"/><stop offset="1" stop-color="#f472b6" stop-opacity="0"/></radialGradient>
  </defs>
  ${book ? `<image href="${book}" x="0" y="0" width="${BOOK.w}" height="${BOOK.h}"/>` : `<rect width="${BOOK.w}" height="${BOOK.h}" rx="12" fill="#e7d6b0"/>`}
  ${wash}
  ${heading(PAGES[0], guest ? guestTitle(guest) : title)}
  ${heading(PAGES[1], subtitle, 'end')}
  ${parts.join('')}
  ${folio(PAGES[0], at * 2 + 1, 'start')}
  ${folio(PAGES[1], at * 2 + 2, 'end')}
</svg>`;
  const drawn = new Resvg(svg, {
    fitTo: { mode: 'width', value: WIDTH },
    background: 'rgba(0,0,0,0)',
    font: { fontFiles: FONT_FILES, defaultFontFamily: 'Inter', loadSystemFonts: false },
  })
    .render()
    .asPng();
  // As WebP: a tenth of the PNG's size, so the reply comes quicker
  const webp = await sharp(drawn).webp({ quality: 88 }).toBuffer();
  return { webp, spread: at, total };
}
