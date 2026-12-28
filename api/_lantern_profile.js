// api/_lantern_profile.js
// Keep the Lantern Lit (docs/LANTERN-PLAN.md, step R2): a player's profile card in Discord,
// as the owner asked after the tree bot's: the banner (the owner's night city with its
// lantern tower, images/lantern/banner.webp), the level and XP bar, the player's Discord
// picture and name with a title for their level, and their numbers (stokes, relights,
// stickers, Shiny) and place in WLO. Drawn like the sticker book (SVG → PNG with resvg, then
// WebP) and attached to the player's private reply. Helpers, not an endpoint.

import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { FONT_FILES } from './_calendar_cards.js';
import { PREP, picture, pictureBytes, prepName } from './_lantern_book.js';
import { titleKey, titleList } from './_lantern_titles.js';
import { wornPicture } from './_lantern_looks.js';
import { shapeOfLook } from './_lantern_book.js';

const W = 1000;
const H = 640;
const INK = '#2b1a0c';
// A frame picture's side, drawn so its hole (356 of 1024 across the middle) meets the
// picture's rim (82)
const FRAME = Math.round((82 * 1024) / 356);
// The fire shapes' frames are wider for their hole (the storm's cloud, the phoenix's wings), so
// the picture is smaller in them: its radius and centre, and the frame's width on the card
const SHAPE_FACES = {
  phoenix: { r: 55, y: 443, size: 225 },
  frostfire: { r: 70, y: 440, size: 240 },
  storm: { r: 64, y: 438, size: 219 },
};
const BROWN = '#6b4e2e';

const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

/** Without emoji (no font here draws them; they'd be empty boxes). */
const plain = (s) =>
  String(s ?? '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

/** Shortened to about `width` units at `size` (bold Inter capitals: about 0.68 em a letter). */
const fit = (text, size, width, em = 0.68) => {
  const s = String(text ?? '');
  const max = Math.max(4, Math.floor(width / (size * em)));
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
};

/** The place line under the stats: one line, or two (other languages run longer). */
function lines(text, top) {
  const t = plain(text);
  if (t.length <= 34) {
    return `<text x="514" y="${top + 50}" font-size="24" fill="${INK}">${esc(t)}</text>`;
  }
  const words = t.split(' ');
  let first = '';
  while (words.length && (first + ' ' + words[0]).trim().length <= Math.ceil(t.length / 2) + 4) {
    first = `${first} ${words.shift()}`.trim();
  }
  const second = fit(words.join(' '), 22, 460, 0.52);
  return `<text x="514" y="${top + 36}" font-size="22" fill="${INK}">${esc(first)}</text>
  <text x="514" y="${top + 64}" font-size="22" fill="${INK}">${esc(second)}</text>`;
}

/**
 * The player's Discord picture: only from Discord's own picture server (a made-up address
 * can't make the server fetch from elsewhere), as a round-ready PNG data URL; null if none.
 */
async function avatar(url) {
  if (!/^https:\/\/cdn\.discordapp\.com\/(avatars|guilds|embed\/avatars)\//.test(url || '')) {
    return null;
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const png = await sharp(Buffer.from(await res.arrayBuffer()))
      .resize(256, 256, { fit: 'cover' })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch (err) {
    console.warn('Lantern profile: the Discord picture was not read:', err.message);
    return null;
  }
}

// The stats' small icons, drawn (emoji can't be): flame, a fresh flame on embers, a sticker,
// a sparkle
const ICONS = {
  stokes: `<path d="M0 -14 C7 -6 10 0 8 6 C6 12 -6 12 -8 6 C-10 0 -6 -4 -3 -8 C-2 -3 1 -2 2 -4 C3 -7 1 -11 0 -14 Z" fill="#ea7a1c"/><path d="M0 -2 C3 2 4 5 2 8 C0 10 -3 9 -3 6 C-3 3 -1 1 0 -2 Z" fill="#fcd34d"/>`,
  relights: `<path d="M0 -13 C6 -6 8 -1 6 4 C4 8 -4 8 -6 4 C-8 -1 -5 -5 -2 -8 C-1 -4 1 -4 1 -6 C1 -8 0 -11 0 -13 Z" fill="#f59e0b"/><rect x="-11" y="7" width="22" height="5" rx="2.5" fill="#57534e"/>`,
  stickers: `<rect x="-10" y="-12" width="20" height="24" rx="4" fill="#fff8e7" stroke="#8a6939" stroke-width="2.5"/><circle cx="0" cy="-2" r="4.5" fill="#8a6939"/><path d="M-6 8 C-5 3 5 3 6 8 Z" fill="#8a6939"/>`,
  shiny: `<path d="M0 -14 L3.5 -3.5 L14 0 L3.5 3.5 L0 14 L-3.5 3.5 L-14 0 L-3.5 -3.5 Z" fill="#d97706"/>`,
};

/**
 * The card as WebP. `player`: { level, into, need, stokes, relights, have, total, shiny },
 * `name`: the player's name, `avatarUrl`: their Discord picture (or none), `place`:
 * { place, of }, `site`: where the banner is, `say`: (key, vars) → text in their language
 * (keys under bot_lantern.profile_*).
 */
export async function profileImage({ player, name, avatarUrl, place, site, say }) {
  // Their frame (api/_lantern_looks.js): around the picture, its hole the picture's rim
  const framePath = wornPicture(player, 'frame');
  // (a fire shape's lies over the picture's edge, from the picture store; without it, no frame)
  const shape = shapeOfLook(framePath);
  const [base, face, over] = await Promise.all([
    cardBase(site, shape ? '' : framePath),
    avatar(avatarUrl),
    shape ? picture(site, framePath, 512) : null,
  ]);
  const at = (over && SHAPE_FACES[shape]) || { r: 76, y: 440 };
  const p = player;
  const share = p.need ? Math.min(1, Math.max(0, p.into / p.need)) : 0;
  const bar = { x: 24, y: 282, w: 952, h: 46 };
  const fill = share > 0 ? Math.max(bar.h, Math.round(bar.w * share)) : 0;
  const who = plain(name) || '?';
  const initial = [...who][0].toUpperCase();
  // The title they wear (api/_lantern_titles.js): their level's unless they chose one
  const title = say(titleKey(titleList(p).worn));

  const rows = [
    ['stokes', say('bot_lantern.profile_stokes'), String(p.stokes)],
    ['relights', say('bot_lantern.profile_relights'), String(p.relights)],
    ['stickers', say('bot_lantern.profile_stickers'), `${p.have} / ${p.total}`],
    ['shiny', say('bot_lantern.profile_shiny'), String(p.shiny)],
  ];
  const rowH = 50;
  const rowsTop = 352;
  const stats = rows
    .map(([icon, label, value], i) => {
      const y = rowsTop + i * rowH;
      return `<g transform="translate(528 ${y + 25})">${ICONS[icon]}</g>
      <text x="556" y="${y + 34}" font-size="26" font-weight="700" fill="${INK}" letter-spacing="1">${esc(fit(plain(label).toUpperCase(), 26, 280))}</text>
      <text x="966" y="${y + 34}" font-size="26" font-weight="700" fill="${INK}" text-anchor="end">${esc(value)}</text>
      <line x1="510" x2="976" y1="${y + rowH}" y2="${y + rowH}" stroke="${BROWN}" stroke-opacity="0.3" stroke-width="1.5"/>`;
    })
    .join('');
  const standing = place?.place
    ? say('bot_lantern.profile_place', { place: place.place, of: place.of })
    : say('bot_lantern.profile_unplaced');

  // Over the card's fixed layer (cardBase: the card, banner, the bar's track and their frame)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <clipPath id="faceClip"><circle cx="242" cy="${at.y}" r="${at.r}"/></clipPath>
    <linearGradient id="ember" x1="0" x2="1"><stop offset="0" stop-color="#f6c453"/><stop offset="1" stop-color="#e2711d"/></linearGradient>
  </defs>
  <rect x="${bar.x}" y="${bar.y}" width="${fill}" height="${bar.h}" rx="${bar.h / 2}" fill="url(#ember)"/>
  <text x="${bar.x + 26}" y="${bar.y + 32}" font-size="26" font-weight="700" fill="${INK}">${esc(say('bot_lantern.profile_level', { level: p.level }))}</text>
  <text x="${bar.x + bar.w - 26}" y="${bar.y + 32}" font-size="24" font-weight="700" fill="${INK}" text-anchor="end">${esc(say('bot_lantern.profile_xp', { into: p.into, need: p.need }))}</text>
  ${over ? '' : '<circle cx="242" cy="440" r="82" fill="#b8975a"/>'}
  ${
    face
      ? `<image href="${face}" x="${242 - at.r}" y="${at.y - at.r}" width="${at.r * 2}" height="${at.r * 2}" clip-path="url(#faceClip)"/>`
      : `<circle cx="242" cy="${at.y}" r="${at.r}" fill="#6b4e2e"/><text x="242" y="${at.y + Math.round(at.r * 0.34)}" font-size="${Math.round(at.r * 0.95)}" font-weight="700" fill="#f4e8cc" text-anchor="middle">${esc(initial)}</text>`
  }
  ${over ? `<image href="${over}" x="${242 - at.size / 2}" y="${at.y - at.size / 2}" width="${at.size}" height="${at.size}"/>` : ''}
  <text x="242" y="568" font-size="34" font-weight="700" fill="${INK}" text-anchor="middle" letter-spacing="1">${esc(fit(who.toUpperCase(), 34, 420))}</text>
  <text x="242" y="606" font-size="24" font-weight="700" fill="#8a6939" text-anchor="middle" letter-spacing="2">${esc(fit(plain(title).toUpperCase(), 24, 420))}</text>
  <line x1="484" x2="484" y1="356" y2="612" stroke="${BROWN}" stroke-opacity="0.35" stroke-width="2"/>
  ${stats}
  ${lines(standing, rowsTop + rows.length * rowH)}
</svg>`;
  const drawn = render(svg);
  // Its pixels as they are (no PNG in between), and WebP at effort 0: a fraction of the CPU
  // for a slightly bigger file (owner, 2026-12-18: Vercel's CPU allowance)
  const raw = { width: drawn.width, height: drawn.height, channels: 4, premultiplied: true };
  return {
    webp: await sharp(base.data, { raw: base.info })
      .composite([{ input: Buffer.from(drawn.pixels), raw }])
      .webp({ quality: 88, effort: 0 })
      .toBuffer(),
  };
}

const render = (svg) =>
  new Resvg(svg, {
    fitTo: { mode: 'width', value: 1100 },
    background: 'rgba(0,0,0,0)',
    font: { fontFiles: FONT_FILES, defaultFontFamily: 'Inter', loadSystemFonts: false },
  }).render();

// The card's fixed layer, once per server for each frame (owner, 2026-12-19, CPU cuts: resvg
// decoded the 1600 px banner on every card): the card, the banner, the level bar's track and
// the frame around the picture, as raw pixels. The build prepares it for every frame
// (_scripts/lantern_prep.mjs, images/lantern/prep/card/…); made here only when that's missing.
// A failure isn't kept
const bases = new Map();
/** The prepared layer's path for a frame ('' none). */
export const prepCard = (framePath = '') =>
  `${PREP}/card/${framePath ? prepName(framePath) : 'plain'}.png`;
function cardBase(site, framePath) {
  const key = `${site}|${framePath || ''}`;
  if (!bases.has(key)) {
    const job = (async () => {
      const ready = await pictureBytes(site, prepCard(framePath));
      if (ready) return sharp(ready).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const [banner, frame] = await Promise.all([
        picture(site, '/images/lantern/banner.webp', 1600),
        framePath ? picture(site, framePath, 512) : null,
      ]);
      const out = await makeCard(banner, frame);
      // Without the banner, or the frame it should have (unreadable for now): drawn, but not
      // kept (2026-12-23: one failed fetch of a frame left every later card on that server
      // without it)
      if (!banner || (framePath && !frame)) bases.delete(key);
      return out;
    })().catch((err) => {
      bases.delete(key);
      throw err;
    });
    bases.set(key, job);
  }
  return bases.get(key);
}

/** The fixed layer from the banner's and frame's data URLs, as raw pixels (unpremultiplied). */
export async function makeCard(banner, frame) {
  const drawn =
    render(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <clipPath id="bannerClip"><rect x="24" y="24" width="952" height="238" rx="18"/></clipPath>
    <linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0.6" stop-color="#0b1020" stop-opacity="0"/><stop offset="1" stop-color="#0b1020" stop-opacity="0.45"/></linearGradient>
  </defs>
  <rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="30" fill="#f4e8cc" stroke="#5c3e1e" stroke-width="6"/>
  <g clip-path="url(#bannerClip)">
    ${banner ? `<image href="${banner}" x="24" y="24" width="952" height="238" preserveAspectRatio="xMidYMid slice"/>` : '<rect x="24" y="24" width="952" height="238" fill="#1e2233"/>'}
    <rect x="24" y="24" width="952" height="238" fill="url(#fade)"/>
  </g>
  <rect x="24" y="24" width="952" height="238" rx="18" fill="none" stroke="#5c3e1e" stroke-opacity="0.6" stroke-width="2"/>
  <rect x="24" y="282" width="952" height="46" rx="23" fill="#dccaa1"/>
  ${frame ? `<image href="${frame}" x="${242 - FRAME / 2}" y="${440 - FRAME / 2}" width="${FRAME}" height="${FRAME}"/>` : ''}
</svg>`);
  const raw = { width: drawn.width, height: drawn.height, channels: 4, premultiplied: true };
  // Unpremultiplied once, so each card only lays its words on top
  return sharp(Buffer.from(drawn.pixels), { raw }).raw().toBuffer({ resolveWithObject: true });
}
