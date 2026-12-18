// api/_lantern_sparkpic.js
// The spark round drawn on the beacon's picture (owner, 2026-12-15: "with the tree game, the
// game takes place over the tree image"): five coloured lanterns across the top of the scene,
// sparks fanning out of the flames towards them, a row nearer each step. The buttons under
// the picture carry the lanterns' colours (🔴 🟠 🟡 🟢 🔵), so they needn't line up with it.
// A frame is the theme's roaring scene (as the game's message shows it) with an SVG drawn on
// top by sharp; about a tenth of a second each.

import sharp from 'sharp';
import { COLS, gridAt } from './_lantern_sparks.js';
import { postPicture } from './_lantern.js';

const SIZE = 540;
export const LANTERN_COLORS = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5'];
export const LANTERN_EMOJI = ['🔴', '🟠', '🟡', '🟢', '🔵'];
const FIRE = { x: SIZE / 2, y: 255 }; // where sparks leave the flames (the scenes' brazier)
const LANTERN_Y = 46; // the lanterns' middle
const ROW_Y = [112, 155, 198, 240]; // row 0 (just under the lanterns) … row 3 (by the fire)
const ROW_SPREAD = [1, 0.74, 0.48, 0.24]; // how far towards its lantern's column a row is
const colX = (col) => Math.round((SIZE / COLS) * (col + 0.5));

/** Where a spark in a column and row is drawn: fanning out from the fire. */
export const sparkXY = (col, row) => ({
  x: Math.round(FIRE.x + (colX(col) - FIRE.x) * ROW_SPREAD[row]),
  y: ROW_Y[row],
});

const lanternSvg = (col, color) => {
  const x = colX(col);
  const y = LANTERN_Y;
  return `<g transform="translate(${x} ${y}) scale(1.3) translate(${-x} ${-y})">
  <circle cx="${x}" cy="${y}" r="34" fill="url(#glow${col})"/>
  <line x1="${x}" y1="${y - 34}" x2="${x}" y2="${y - 24}" stroke="#2b1d12" stroke-width="3"/>
  <path d="M${x - 11} ${y - 24} h22 l5 7 h-32 z" fill="#3a2716"/>
  <rect x="${x - 15}" y="${y - 17}" width="30" height="34" rx="9" fill="${color}" stroke="#2b1d12" stroke-width="2.5"/>
  <rect x="${x - 7}" y="${y - 12}" width="14" height="24" rx="6" fill="#fff6c8" opacity="0.55"/>
  <path d="M${x - 16} ${y + 17} h32 l-5 7 h-22 z" fill="#3a2716"/></g>`;
};

// A spark: a dark halo (so it shows against the fire and the scenes' own lights), a gold
// glow, a white core with a four-point glint, and a short trail below it
const sparkSvg = ({ x, y }) => `
  <circle cx="${x}" cy="${y}" r="27" fill="url(#shade)"/>
  <path d="M${x - 5} ${y + 8} Q${x} ${y + 34} ${x + 5} ${y + 8} z" fill="#ffcf5a" opacity="0.55"/>
  <circle cx="${x}" cy="${y}" r="21" fill="url(#spark)"/>
  <path d="M${x} ${y - 17} L${x + 3} ${y - 3} L${x + 17} ${y} L${x + 3} ${y + 3} L${x} ${y + 17} L${x - 3} ${y + 3} L${x - 17} ${y} L${x - 3} ${y - 3} z" fill="#fffbe6"/>
  <circle cx="${x}" cy="${y}" r="6" fill="#ffffff"/>`;

/** The SVG drawn over the scene at a step (-1: lanterns only). */
export function overlaySvg(seed, step, { steps, gone } = {}) {
  const grid = step >= 0 ? gridAt(seed, step, { steps, gone }) : [];
  const sparks = [];
  grid.forEach((cells, row) =>
    cells.forEach((on, col) => on && sparks.push(sparkSvg(sparkXY(col, row)))),
  );
  const glows = LANTERN_COLORS.map(
    (c, i) =>
      `<radialGradient id="glow${i}"><stop offset="0" stop-color="${c}" stop-opacity="0.75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`,
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">
  <defs>${glows}
    <radialGradient id="shade"><stop offset="0.45" stop-color="#1a0d00" stop-opacity="0.6"/><stop offset="1" stop-color="#1a0d00" stop-opacity="0"/></radialGradient>
    <radialGradient id="spark"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.35" stop-color="#ffc23d" stop-opacity="0.9"/><stop offset="1" stop-color="#ff7a00" stop-opacity="0"/></radialGradient>
    <linearGradient id="band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="${SIZE}" height="${LANTERN_Y + 60}" fill="url(#band)"/>
  ${LANTERN_COLORS.map((c, i) => lanternSvg(i, c)).join('')}
  ${sparks.join('')}
</svg>`;
}

// The scenes, fetched once per instance (they're the site's own pictures)
const scenes = new Map();
async function scene(site, theme) {
  const path = postPicture(theme, 'roaring');
  const key = `${site}${path}`;
  if (!scenes.has(key)) {
    const res = await fetch(key, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`scene ${res.status}`);
    const raw = Buffer.from(await res.arrayBuffer());
    // Classic's picture is the brazier alone: set on a dark square, at the bottom
    const meta = await sharp(raw).metadata();
    const flat =
      meta.width === SIZE && (meta.pageHeight || meta.height) === SIZE
        ? await sharp(raw).png().toBuffer()
        : await sharp({
            create: { width: SIZE, height: SIZE, channels: 4, background: '#1d1a17' },
          })
            .composite([
              {
                input: await sharp(raw).resize({ height: 330 }).png().toBuffer(),
                gravity: 'south',
              },
            ])
            .png()
            .toBuffer();
    scenes.set(key, flat);
  }
  return scenes.get(key);
}

/** A frame as WebP: the scene with the lanterns and the sparks at a step. */
export async function drawSparkFrame({ site, theme, seed, step, steps, gone }) {
  const base = await scene(site, theme);
  return sharp(base)
    .composite([{ input: Buffer.from(overlaySvg(seed, step, { steps, gone })) }])
    .webp({ quality: 80, effort: 0 }) // a fraction of the CPU (owner, 2026-12-18)
    .toBuffer();
}
