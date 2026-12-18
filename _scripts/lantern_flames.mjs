#!/usr/bin/env node
// Keep the Lantern Lit: the beacon's pictures in each flame colour (api/_lantern_flames.js).
//
// For every brazier picture (Classic and each theme) and each theme's Discord scene
// (post-<state>.webp), the flame's pixels (warm in hue, saturated and bright; the edge
// softened) are turned from orange to the colour's hue, their brightness kept, so the painting
// is unchanged but for the fire (and the lamps in a scene, which glow with it). Writes
// images/lantern/flames/<colour>/[<theme>/]brazier-<state>.webp and post-<state>.webp.
//
// Run by hand after changing a brazier, a scene or a colour (from the repository's root):
//     node _scripts/lantern_flames.mjs [colour …]   (all four take about 15 minutes side by side)
import { existsSync, mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { FLAMES } from '../api/_lantern_flames.js';

const ROOT = new URL('../images/lantern/', import.meta.url).pathname;
const STATES = ['cold', 'smoldering', 'steady', 'roaring'];
const THEMES = ['', 'christmas/', 'newyear/'];

function hsv(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const d = mx - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (mx === r) h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, mx ? d / mx : 0, mx];
}
function rgb(h, s, v) {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// How much a pixel is flame (0–1): warm, saturated and bright; or the flame's darker
// orange-red edge (deeply saturated, hue 4–40°: pure reds such as the Christmas ribbons stay)
const flameness = (h, s, v) =>
  Math.max(
    (h <= 62 || h >= 350 ? 1 : 0) * smooth(0.35, 0.6, s) * smooth(0.45, 0.75, v),
    (h >= 4 && h <= 40 ? 1 : 0) * smooth(0.55, 0.8, s) * smooth(0.22, 0.45, v),
  );

/** A box blur, across then down (r pixels each way). */
function blur(m, w, h, r) {
  const a = new Float32Array(m.length);
  const b = new Float32Array(m.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let d = -r; d <= r; d++) if (x + d >= 0 && x + d < w) (s += m[y * w + x + d]), n++;
      a[y * w + x] = s / n;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let d = -r; d <= r; d++) if (y + d >= 0 && y + d < h) (s += a[(y + d) * w + x]), n++;
      b[y * w + x] = s / n;
    }
  return b;
}

/** One frame (raw RGBA, w × h) recoloured. */
function recolourFrame(data, w, h, { hue, sat }) {
  let mask = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++)
    mask[i] = flameness(...hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));
  mask = blur(blur(mask, w, h, 2), w, h, 2);
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    const k = Math.min(1, mask[i] * 1.3);
    if (k <= 0.01) continue;
    const [ph, s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    const nh = (hue + (ph >= 350 ? ph - 360 : ph) - 30 + 360) % 360;
    const c = rgb(nh, Math.min(1, s * sat), v);
    for (let j = 0; j < 3; j++) out[i * 4 + j] = Math.round(data[i * 4 + j] * (1 - k) + c[j] * k);
  }
  return out;
}

/**
 * A picture recoloured, every frame of an animated one (owner, 2026-12-18: the first version
 * kept only the first frame, so coloured flames stood still), with its frame times and loop.
 */
async function recolour(file, flame) {
  const meta = await sharp(file, { animated: true }).metadata();
  const pages = meta.pages || 1;
  const { data, info } = await sharp(file, { animated: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = pages > 1 ? meta.pageHeight : info.height;
  const frame = w * h * 4;
  const out = Buffer.alloc(data.length);
  for (let p = 0; p < pages; p++) {
    // Each frame on its own, so the soft edge never bleeds from one frame into the next
    recolourFrame(data.subarray(p * frame, (p + 1) * frame), w, h, flame).copy(out, p * frame);
  }
  // Laid back over the original, which keeps its frames (sharp 0.33 can't make an animation
  // from raw pixels: they'd come out as one tall picture)
  const img = sharp(file, { animated: true }).composite([
    { input: out, raw: { width: w, height: h * pages, channels: 4 }, blend: 'source' },
  ]);
  return { img, animated: pages > 1, delay: meta.delay, loop: meta.loop ?? 0 };
}

// Only some colours (node _scripts/lantern_flames.mjs blue green): run them side by side
const only = process.argv.slice(2);
let made = 0;
for (const f of FLAMES.filter((x) => !only.length || only.includes(x.id))) {
  for (const theme of THEMES) {
    for (const st of STATES) {
      for (const kind of ['brazier', 'post']) {
        const from = `${ROOT}${theme}${kind}-${st}.webp`;
        if (!existsSync(from)) continue;
        const dir = `${ROOT}flames/${f.id}/${theme}`;
        mkdirSync(dir, { recursive: true });
        const { img, animated, delay, loop } = await recolour(from, f);
        await img
          .webp({ quality: 82, effort: 6, ...(animated ? { delay, loop } : {}) })
          .toFile(`${dir}${kind}-${st}.webp`);
        made++;
      }
    }
  }
}
console.log(`${made} pictures in images/lantern/flames/`);
