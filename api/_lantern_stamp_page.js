// api/_lantern_stamp_page.js
// Keep the Lantern Lit's stamp book in Discord (owner, 2027-01-01): a year's stamps on the open
// book, as the page's Stamps side shows them (api/_lantern_stamps.js). Three to a page: those
// held in colour, the others as the outline of an empty space. Drawn as the sticker album's
// spreads are (api/_lantern_book.js), in the cover the player shows. Helpers, not an endpoint.

import { Resvg } from '@resvg/resvg-js';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { FONT_FILES } from './_calendar_cards.js';
import {
  BOOK,
  HEIGHT,
  PAGES,
  SCALE,
  WIDTH,
  bookBase,
  esc,
  fit,
  pageFit,
  picture,
  pictureBytes,
} from './_lantern_book.js';

const ART = { w: 142, h: 140 }; // (a stamp's picture is 880 × 868)
const ROW = 222;
const BLANK = '/images/lantern/stamps/blank-cut.webp';
const INK = '#6b4e2e';

/** Where the page's stamp `j` of three goes: two side by side, the third under them. */
const place = (page, j) => ({
  cx: page.x + page.w * (j === 2 ? 0.5 : j ? 0.75 : 0.25),
  y: page.y + 38 + (j === 2 ? ROW : 0),
});

// The last few drawn, by everything they show
const drawn = new Map();
const KEEP = 20;

/**
 * A year's stamps as a picture (WebP). `stamps`: [{ id, name, when, held, pic, word, today }]
 * (`pic`: its picture's path; `word`: what an empty space says, such as "Missed"), `title` and
 * `subtitle`: the two pages' headings, `cover`: the album's cover ('' the plain book).
 */
export async function stampImage({ stamps, title, subtitle, site, cover = '' }) {
  const worn = await bookBase(site, cover);
  const book = worn || (cover ? await bookBase(site, '') : null);
  if (!worn) cover = '';
  const fits = [0, 1].map((n) => pageFit(cover, n) || { s: 1, tx: 0, ty: 0 });
  const blank = await picture(site, BLANK, 440);
  const laid = [];
  const pages = [[], []];
  await Promise.all(
    stamps.slice(0, 6).map(async (s, i) => {
      const n = Math.floor(i / 3);
      const { cx, y } = place(PAGES[n], i % 3);
      const x = cx - ART.w / 2;
      const f = fits[n];
      const bytes = s.held && s.pic ? await pictureBytes(site, s.pic) : null;
      const out = [];
      if (bytes) {
        const input = await sharp(bytes)
          .resize({ width: Math.round(ART.w * f.s * SCALE) })
          .png()
          .toBuffer();
        laid.push({
          input,
          left: Math.round((x * f.s + f.tx) * SCALE),
          top: Math.round((y * f.s + f.ty) * SCALE),
          id: s.id,
        });
        out.push(
          `<rect x="${x + 4}" y="${y + 7}" width="${ART.w - 8}" height="${ART.h - 6}" rx="3" fill="#241508" fill-opacity="0.35" filter="url(#soft)"/>`,
        );
      } else {
        // An empty space, or a held one whose picture isn't made yet (brown, with its name)
        const [tone, strength] = s.held ? ['#6d3a1c', 1] : s.today ? ['#e08a1e', 0.42] : [INK, 0.2];
        out.push(
          blank
            ? `<g filter="url(#${s.held ? 'held' : s.today ? 'today' : 'empty'})"><image x="${x}" y="${y}" width="${ART.w}" height="${ART.h}" href="${blank}"/></g>`
            : `<rect x="${x}" y="${y}" width="${ART.w}" height="${ART.h}" fill="${tone}" fill-opacity="${strength}"/>`,
          `<rect x="${x + 14}" y="${y + 14}" width="${ART.w - 28}" height="${ART.h - 28}" fill="none" stroke="${s.held ? '#fff3d8' : INK}" stroke-opacity="0.55" stroke-dasharray="4 3"/>`,
        );
        const word = s.held ? s.name : s.word;
        if (word)
          out.push(
            `<text x="${cx}" y="${y + ART.h / 2 + 4}" font-size="11" font-weight="700" fill="${s.held ? '#fff3d8' : '#55391c'}" text-anchor="middle">${esc(fit(word, 11, ART.w - 34))}</text>`,
          );
      }
      const size = s.name.length > 20 ? 10 : 12;
      out.push(
        `<text x="${cx}" y="${y + ART.h + 19}" font-size="${size}" font-weight="700" fill="#3a2614" text-anchor="middle">${esc(fit(s.name, size, PAGES[n].w / 2))}</text>`,
        `<text x="${cx}" y="${y + ART.h + 34}" font-size="10.5" fill="#5c3e1e" text-anchor="middle">${esc(s.when)}</text>`,
      );
      pages[n].push(out.join(''));
    }),
  );
  const heading = (page, text, right) =>
    `<text x="${right ? page.x + page.w - 4 : page.x + 4}" y="${page.y + 16}" font-size="12" font-weight="700" fill="${INK}" text-anchor="${right ? 'end' : 'start'}" letter-spacing="1">${esc(fit(String(text).toUpperCase(), 12, page.w - 8))}</text>
     <line x1="${page.x}" x2="${page.x + page.w}" y1="${page.y + 25}" y2="${page.y + 25}" stroke="#5c3e1e" stroke-opacity="0.3"/>`;
  const tint = (id, colour, strength) =>
    `<filter id="${id}" color-interpolation-filters="sRGB"><feFlood flood-color="${colour}" flood-opacity="${strength}"/><feComposite in2="SourceAlpha" operator="in"/></filter>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BOOK.w}" height="${BOOK.h}" viewBox="0 0 ${BOOK.w} ${BOOK.h}">
  <defs><filter id="soft"><feGaussianBlur stdDeviation="3"/></filter>${tint('empty', INK, 0.2)}${tint('today', '#e08a1e', 0.42)}${tint('held', '#6d3a1c', 1)}</defs>
  ${book ? '' : `<rect width="${BOOK.w}" height="${BOOK.h}" rx="12" fill="#e7d6b0"/>`}
  ${pages
    .map(
      (code, n) =>
        `<g transform="matrix(${fits[n].s.toFixed(4)} 0 0 ${fits[n].s.toFixed(4)} ${fits[n].tx.toFixed(2)} ${fits[n].ty.toFixed(2)})">${heading(PAGES[n], n ? subtitle : title, n === 1)}${[...code].sort().join('')}</g>`,
    )
    .join('')}
</svg>`;
  const key = createHash('sha1')
    .update(
      `${site}|${Boolean(book)}|${cover}|${svg}|${laid
        .map((l) => l.id)
        .sort()
        .join()}`,
    )
    .digest('hex');
  if (drawn.has(key)) return drawn.get(key);
  const r = new Resvg(svg, {
    fitTo: { mode: 'width', value: WIDTH },
    background: 'rgba(0,0,0,0)',
    font: { fontFiles: FONT_FILES, defaultFontFamily: 'Inter', loadSystemFonts: false },
  }).render();
  const words = {
    input: Buffer.from(r.pixels),
    raw: { width: r.width, height: r.height, channels: 4, premultiplied: true },
  };
  const clear = { r: 0, g: 0, b: 0, alpha: 0 };
  const base = book
    ? sharp(book.data, { raw: book.info })
    : sharp({ create: { width: WIDTH, height: HEIGHT, channels: 4, background: clear } });
  const webp = await base
    .composite([words, ...laid.map(({ input, left, top }) => ({ input, left, top }))])
    .webp({ quality: 88, effort: 0 })
    .toBuffer();
  drawn.set(key, webp);
  if (drawn.size > KEEP) drawn.delete(drawn.keys().next().value);
  return webp;
}
