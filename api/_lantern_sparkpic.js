// api/_lantern_sparkpic.js
// The spark round drawn on the beacon's picture (owner, 2026-12-15: "with the tree game, the
// game takes place over the tree image"): five coloured lanterns across the top of the scene,
// sparks fanning out of the flames towards them, a row nearer each step. The buttons under
// the picture carry the lanterns' colours (🔴 🟠 🟡 🟢 🔵), so they needn't line up with it.
// A frame is the theme's roaring scene (as the game's message shows it) with an SVG drawn on
// top by sharp; about a tenth of a second each.

// sharp is loaded with the first picture, not when the function starts (owner, 2026-12-19,
// CPU cuts: ~40 ms on every cold start of the Discord function, which imports this file)
let sharp = null;
const loadSharp = async () => (sharp ||= (await import('sharp')).default);
import { COLS, gridAt } from './_lantern_sparks.js';
import { postPicture } from './_lantern.js';
import { fetchStored } from './_lantern_store.js';

const SIZE = 540;
// Stained-glass colours (2026-12-18: richer than the first flat ones; still 🔴 🟠 🟡 🟢 🔵)
export const LANTERN_COLORS = ['#c62828', '#ef6c00', '#fbc02d', '#2e7d32', '#1565c0'];
export const LANTERN_EMOJI = ['🔴', '🟠', '🟡', '🟢', '🔵'];
const FIRE = { x: SIZE / 2, y: 255 }; // where sparks leave the flames (the scenes' brazier)
// The painted lanterns (images/lantern/lamps/lamp-<col>.webp, _scripts/lantern_lamps.py):
// LAMP_H tall from LAMP_TOP, their ring's middle 5.6% down and their glass's 66%
const LAMP_H = 96;
const LAMP_TOP = 4;
const LAMP_W = Math.round((LAMP_H * 240) / 493);
const LANTERN_Y = LAMP_TOP + Math.round(LAMP_H * 0.66); // the lanterns' middle (their glass)
const RING_Y = LAMP_TOP + Math.round(LAMP_H * 0.056);
const ROW_Y = [112, 155, 198, 240]; // row 0 (just under the lanterns) … row 3 (by the fire)
const ROW_SPREAD = [1, 0.74, 0.48, 0.24]; // how far towards its lantern's column a row is
const colX = (col) => Math.round((SIZE / COLS) * (col + 0.5));

/** Where a spark in a column and row is drawn: fanning out from the fire. */
export const sparkXY = (col, row) => ({
  x: Math.round(FIRE.x + (colX(col) - FIRE.x) * ROW_SPREAD[row]),
  y: ROW_Y[row],
});

/** A lantern's coloured glow, behind its picture. */
const glowSvg = (col) =>
  `<circle cx="${colX(col)}" cy="${LANTERN_Y}" r="46" fill="url(#glow${col})"/>`;

/** The rope the lanterns hang from: through each lantern's ring, sagging between them. */
const ropeSvg = () => {
  const top = RING_Y;
  const xs = [0, ...Array.from({ length: COLS }, (_, i) => colX(i)), SIZE];
  const d = xs
    .slice(1)
    .map((x, i) => `Q${(xs[i] + x) / 2} ${top + 12} ${x} ${top}`)
    .join(' ');
  return `<path d="M0 ${top} ${d}" fill="none" stroke="#2b1d12" stroke-width="2.5"/>`;
};

// A spark: a dark halo (so it shows against the fire and the scenes' own lights), a gold
// glow, a white core with a four-point glint, and a short trail below it
const sparkSvg = ({ x, y }) => `
  <circle cx="${x}" cy="${y}" r="27" fill="url(#shade)"/>
  <path d="M${x - 5} ${y + 8} Q${x} ${y + 34} ${x + 5} ${y + 8} z" fill="#ffcf5a" opacity="0.55"/>
  <circle cx="${x}" cy="${y}" r="21" fill="url(#spark)"/>
  <path d="M${x} ${y - 17} L${x + 3} ${y - 3} L${x + 17} ${y} L${x + 3} ${y + 3} L${x} ${y + 17} L${x - 3} ${y + 3} L${x - 17} ${y} L${x - 3} ${y - 3} z" fill="#fffbe6"/>
  <circle cx="${x}" cy="${y}" r="6" fill="#ffffff"/>`;

const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}">${body}</svg>`;

/** Under the lanterns: the dark band at the top, the rope and each lantern's glow. */
export function underSvg() {
  const glows = LANTERN_COLORS.map(
    (c, i) =>
      `<radialGradient id="glow${i}"><stop offset="0" stop-color="${c}" stop-opacity="0.75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`,
  ).join('');
  return svg(`<defs>${glows}
    <linearGradient id="band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="${SIZE}" height="${LANTERN_Y + 60}" fill="url(#band)"/>
  ${ropeSvg()}
  ${LANTERN_COLORS.map((c, i) => glowSvg(i)).join('')}`);
}

/** Over the lanterns: the sparks at a step (-1: none). */
export function overlaySvg(seed, step, { steps, gone } = {}) {
  const grid = step >= 0 ? gridAt(seed, step, { steps, gone }) : [];
  const sparks = [];
  grid.forEach((cells, row) =>
    cells.forEach((on, col) => on && sparks.push(sparkSvg(sparkXY(col, row)))),
  );
  return svg(`<defs>
    <radialGradient id="shade"><stop offset="0.45" stop-color="#1a0d00" stop-opacity="0.6"/><stop offset="1" stop-color="#1a0d00" stop-opacity="0"/></radialGradient>
    <radialGradient id="spark"><stop offset="0" stop-color="#fff3b0"/><stop offset="0.35" stop-color="#ffc23d" stop-opacity="0.9"/><stop offset="1" stop-color="#ff7a00" stop-opacity="0"/></radialGradient>
  </defs>
  ${sparks.join('')}`);
}

// The scenes, fetched once per instance (the site's own pictures; a coloured flame's from the
// picture store, else the site's copy)
const scenes = new Map();
async function scene(site, theme, flame = '') {
  await loadSharp();
  const path = postPicture(theme, 'roaring', flame);
  const key = `${site}${path}`;
  if (!scenes.has(key)) {
    let bytes = await fetchStored(path);
    if (!bytes) {
      const res = await fetch(key, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(`scene ${res.status}`);
      bytes = Buffer.from(await res.arrayBuffer());
    }
    scenes.set(key, await makeScene(bytes));
  }
  return scenes.get(key);
}

/** A theme's scene as a SIZE square PNG (Classic's brazier alone: on a dark square, at the bottom). */
export async function makeScene(raw) {
  await loadSharp();
  const meta = await sharp(raw).metadata();
  return meta.width === SIZE && (meta.pageHeight || meta.height) === SIZE
    ? sharp(raw).png().toBuffer()
    : sharp({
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
}

/**
 * The scene with the band, rope, glows and the five painted lanterns, as PNG: once per instance
 * and theme (only the sparks change from frame to frame). The build prepares it for each theme
 * (_scripts/lantern_prep.mjs: images/lantern/prep/spark/<theme>.png, owner, 2026-12-19, CPU
 * cuts); made here only when that's missing.
 */
const lit = new Map();
const failed = new Map(); // flame scenes that couldn't be made, and when
export const prepSpark = (theme) => `/images/lantern/prep/spark/${theme}.png`;
async function litScene(site, theme, flame = '') {
  await loadSharp();
  const key = `${site}|${theme}|${flame}`;
  if (!lit.has(key)) {
    // A coloured flame's scene (2026-12-23: the round always showed the plain fire, whatever
    // colour the beacon burned) isn't prepared by the build (36 more pictures, ~20 MB): made
    // here once per server and flame
    const ready = flame
      ? null
      : await fetch(`${site}${prepSpark(theme)}`, { signal: AbortSignal.timeout(4000) })
          .then(async (res) => (res.ok ? Buffer.from(await res.arrayBuffer()) : null))
          .catch(() => null);
    if (ready) {
      lit.set(key, ready);
      return ready;
    }
    const lamps = await Promise.all(
      LANTERN_COLORS.map(async (_, col) => {
        const res = await fetch(`${site}/images/lantern/lamps/lamp-${col}.webp`, {
          signal: AbortSignal.timeout(4000),
        });
        if (!res.ok) throw new Error(`lamp ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
      }),
    );
    lit.set(key, await makeLit(await scene(site, theme, flame), lamps));
  }
  return lit.get(key);
}

/** The lit scene from the scene (PNG, SIZE square) and the five lamps' pictures. */
export async function makeLit(base, lamps) {
  await loadSharp();
  const laid = await Promise.all(
    lamps.map(async (bytes, col) => ({
      input: await sharp(bytes)
        .resize({ width: LAMP_W, height: LAMP_H, fit: 'fill' })
        .png()
        .toBuffer(),
      left: colX(col) - Math.round(LAMP_W / 2),
      top: LAMP_TOP,
    })),
  );
  return sharp(base)
    .composite([{ input: Buffer.from(underSvg()) }, ...laid])
    .png()
    .toBuffer();
}

/** A frame as WebP: the scene with the lanterns and the sparks at a step. */
export async function drawSparkFrame({ site, theme, flame = '', seed, step, steps, gone }) {
  await loadSharp();
  // (a flame's scene that can't be made: the plain fire's)
  // (and not tried again for a minute: a round has 15 steps two seconds apart, and each try
  // can wait seconds on a picture that isn't coming)
  const key = `${site}|${theme}|${flame}`;
  const base =
    flame && !(Date.now() - (failed.get(key) || 0) < 60000)
      ? await litScene(site, theme, flame).catch((err) => {
          console.warn("Spark round: the flame's scene not made:", err.message);
          failed.set(key, Date.now());
          return litScene(site, theme);
        })
      : await litScene(site, theme);
  return sharp(base)
    .composite([{ input: Buffer.from(overlaySvg(seed, step, { steps, gone })) }])
    .webp({ quality: 80, effort: 0 }) // a fraction of the CPU (owner, 2026-12-18)
    .toBuffer();
}
