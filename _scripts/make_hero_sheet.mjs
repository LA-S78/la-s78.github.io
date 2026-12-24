// _scripts/make_hero_sheet.mjs
// Makes api/_hero_sheet.js: every hero's portrait on one labelled sheet, which the Sticker
// editor's picture lookup (api/_sticker_hero.js) shows Claude beside a hero sticker's picture.
//
//   node _scripts/make_hero_sheet.mjs <folder of portraits>
//
// The folder holds one square picture for each hero in js/lantern-heroes.js, named after the
// hero in lower-case letters only (redlady.webp, bell.png …). The portraits themselves are
// not kept in the repo; the sheet is only ever sent to Claude.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { HEROES } from '../js/lantern-heroes.js';

const dir = process.argv[2];
if (!dir) throw new Error('Give the folder of portraits.');
const files = fs.readdirSync(dir);
const COLS = 8;
const CELL_W = 152;
const CELL_H = 178;
const rows = Math.ceil(HEROES.length / COLS);
const parts = [];
let labels = '';
for (const [i, [name]] of HEROES.entries()) {
  const slug = name.toLowerCase().replace(/[^a-z]/g, '');
  const file = files.find((f) => f.replace(/\.[a-z]+$/i, '').replace(/^p-/, '') === slug);
  if (!file) throw new Error(`No portrait for ${name} (${slug}.*)`);
  const x = (i % COLS) * CELL_W;
  const y = Math.floor(i / COLS) * CELL_H;
  parts.push({
    input: await sharp(path.join(dir, file)).resize(144, 144).png().toBuffer(),
    left: x + 4,
    top: y + 4,
  });
  labels += `<text x="${x + CELL_W / 2}" y="${y + 169}" fill="#fff" font-family="sans-serif" font-size="19" font-weight="700" text-anchor="middle">${name}</text>`;
}
const width = COLS * CELL_W;
const height = rows * CELL_H;
const sheet = await sharp(
  Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#1b1b1b"/>${labels}</svg>`,
  ),
)
  .composite(parts)
  .jpeg({ quality: 80 })
  .toBuffer();
const lines = sheet
  .toString('base64')
  .match(/.{1,96}/g)
  .map((l) => `  '${l}',`)
  .join('\n');
fs.writeFileSync(
  new URL('../api/_hero_sheet.js', import.meta.url),
  `// api/_hero_sheet.js
// The heroes' portraits on one labelled sheet (JPEG, ${width} × ${height}), for the picture lookup
// (api/_sticker_hero.js): Claude compares a sticker's raw picture with these. The portraits are
// the game's own hero icons, as shown on wiki-last-asylum.com's heroes page; the sheet is only
// ever sent to Claude, never shown on the site. Made by _scripts/make_hero_sheet.mjs: a new
// hero is a line in js/lantern-heroes.js and this sheet made again.
export const HERO_SHEET_NAMES = [
${HEROES.map(([name]) => `  '${name}',`).join('\n')}
];
export const HERO_SHEET = [
${lines}
].join('');
`,
);
console.log(`api/_hero_sheet.js: ${HEROES.length} heroes, ${sheet.length} bytes`);
