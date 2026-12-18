#!/usr/bin/env node
// Keep the Lantern Lit: the beacon's pictures in each flame colour (api/_lantern_flames.js), and
// the Discord message's pictures for the themes with a scene.
//
// 1. Braziers. For every brazier picture (Classic and each theme), the flame's pixels (warm in
//    hue, saturated and bright; the edge softened) are turned to the colour's hue, their
//    brightness kept. A pixel that looks the same in the cold brazier is a decoration (the
//    Christmas ribbons, the New Year sun), not fire, so it keeps its colour (owner,
//    2026-12-18). Black isn't a hue: its flame is the fire's light turned round (a black core,
//    a crisp white outline where it meets the air, a faint silver sheen and a dark haze).
//    Writes images/lantern/flames/<colour>/[<theme>/]brazier-<state>.webp.
// 2. Scenes. Each scene is two paintings (owner, 2026-12-18, from Gemini): the courtyard unlit
//    (scene-base.webp) and the fire's light alone on black (scene-light.webp), laid on it with
//    a screen blend. The light is tinted to each colour: images/lantern/flames/<colour>/<theme>/
//    scene-light.webp. The page lays them in CSS (_css/portal/77-lantern.css).
// 3. Posts. Discord shows one picture: the unlit scene, the light as strong as the fire
//    (none when cold), a soft glow round the brazier in the flame's colour, and the brazier's
//    frames, where the page puts it (46% of the scene's width, its bottom `--ln-floor` up),
//    the sides cropped to a square. images/lantern/[flames/<colour>/]<theme>/post-<state>.webp
//    (gold too).
//
// Run by hand after changing a brazier, a scene, a colour or `--ln-floor` (from the root):
//     node _scripts/lantern_flames.mjs [gold|colour …]   (run a few side by side)
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { FLAMES } from '../api/_lantern_flames.js';
import { changed, mux } from '../api/_lantern_eventpic.js';

const ROOT = new URL('../images/lantern/', import.meta.url).pathname;
const STATES = ['cold', 'smoldering', 'steady', 'roaring'];
const THEMES = ['', 'christmas/', 'newyear/'];
// The themes with a scene, and where the brazier's bottom stands (as --ln-floor)
const FLOOR = { christmas: 0.098, newyear: 0.095 };
const SIZE = 540; // the post's side
// How strong the fire's light and glow are in each state
const LIT = { cold: 0, smoldering: 0.4, steady: 0.75, roaring: 1 };
const GOLD = { id: '', glow: [255, 150, 60] };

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
const mix = (a, b, t) => a + (b - a) * t;
const screen = (a, b) => 255 - ((255 - a) * (255 - b)) / 255;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// The hue a flame colour turns an orange one to (gold's own orange is about 30°)
const turn = (hue, h) => (hue + (h >= 350 ? h - 360 : h) - 30 + 360) % 360;

// How much a pixel is flame (0–1): warm, saturated and bright; or the flame's darker
// orange-red edge (deeply saturated, hue 4–40°: pure reds such as the Christmas ribbons stay)
const flameness = (h, s, v) =>
  Math.max(
    (h <= 62 || h >= 350 ? 1 : 0) * smooth(0.35, 0.6, s) * smooth(0.45, 0.75, v),
    (h >= 4 && h <= 40 ? 1 : 0) * smooth(0.55, 0.8, s) * smooth(0.22, 0.45, v),
  );

/** A box blur, across then down (r pixels each way), as running sums. */
function blur(m, w, h, r) {
  const a = new Float32Array(m.length);
  const b = new Float32Array(m.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += m[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      a[y * w + x] = s / n;
      s += m[y * w + Math.min(w - 1, x + r + 1)] - m[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += a[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      b[y * w + x] = s / n;
      s += a[Math.min(h - 1, y + r + 1) * w + x] - a[Math.max(0, y - r) * w + x];
    }
  }
  return b;
}
const blur2 = (m, w, h, r) => blur(blur(m, w, h, r), w, h, r);

/** The flame's mask (0–1, soft-edged); for black, its pale hot core counts too. */
function flameMask(data, w, h, pale) {
  let mask = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++)
    mask[i] = flameness(...hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));
  if (pale) {
    // The near-white middle of a big flame isn't saturated enough to count as fire
    const wide = blur(mask, w, h, 6);
    for (let i = 0; i < w * h; i++)
      if (wide[i] > 0.15 && Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) > 204)
        mask[i] = 1;
  }
  return blur2(mask, w, h, 2);
}

/** How much of a pixel may change: flame, and not the same as in the cold brazier. */
function amount(mask, data, cold, i) {
  let k = Math.min(1, mask[i] * 1.3);
  if (cold && k > 0.01) {
    const d =
      Math.hypot(
        data[i * 4] - cold[i * 4],
        data[i * 4 + 1] - cold[i * 4 + 1],
        data[i * 4 + 2] - cold[i * 4 + 2],
      ) / 255;
    k *= smooth(0.1, 0.3, d);
  }
  return k;
}

/** One frame (raw RGBA, w × h) in a colour that is a hue. */
function hueFrame(data, w, h, { hue, sat }, cold) {
  const mask = flameMask(data, w, h, false);
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    const k = amount(mask, data, cold, i);
    if (k <= 0.01) continue;
    const [ph, s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    const c = rgb(turn(hue, ph), Math.min(1, s * sat), v);
    for (let j = 0; j < 3; j++) out[i * 4 + j] = Math.round(data[i * 4 + j] * (1 - k) + c[j] * k);
  }
  return out;
}

// Black's look: the outline's white, the core's black, and the dark haze round the flame
const RIM = [236, 240, 255];
const INK = [6, 6, 9];
const HAZE = 0.45;

/** One frame in black: the flame's light turned round, a white outline where it meets the air. */
function blackFrame(data, w, h, cold) {
  const mask = flameMask(data, w, h, true);
  // Near the flame's outline (a band a few pixels wide)
  const inner = blur2(mask, w, h, 4);
  // Open air (see-through) next to the flame: where its outline shows
  const open = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) open[i] = data[i * 4 + 3] < 128 ? 1 : 0;
  const air = blur2(open, w, h, 2);
  const haze = blur2(mask, w, h, 9);
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    const k = amount(mask, data, cold, i);
    if (k <= 0.01) continue;
    const v = Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) / 255;
    const edge = Math.min(1, 3 * k * (1 - inner[i]));
    // The hottest (brightest) part becomes the blackest
    const core = smooth(0.5, 0.92, v) * smooth(0.1, 0.6, k);
    // A faint sheen on the metal and coals it lights, never a thick white band; the outline
    // bright where the flame meets the air
    const sheen = (1 - core * (1 - edge)) * (0.1 + 0.14 * edge) * (0.6 + 0.4 * v);
    const outline = smooth(0.08, 0.45, air[i]) * smooth(0.15, 0.6, k);
    const glow = Math.min(1, Math.max(sheen, 0.95 * outline));
    // Dim smoky streaks inside
    const smoke = 0.16 * (1 - smooth(0.7, 1, v));
    for (let j = 0; j < 3; j++) {
      const f = mix(INK[j] + RIM[j] * smoke, RIM[j], glow);
      out[i * 4 + j] = Math.max(0, Math.min(255, Math.round(mix(data[i * 4 + j], f, k))));
    }
  }
  // A dark haze in the air round the flame (raising the see-through pixels' alpha)
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255;
    if (a > 0.98) continue;
    const add = HAZE * smooth(0.02, 0.4, haze[i]) * (1 - a);
    if (add <= 0.005) continue;
    const na = a + add;
    for (let j = 0; j < 3; j++) out[i * 4 + j] = Math.round((out[i * 4 + j] * a + 8 * add) / na);
    out[i * 4 + 3] = Math.round(na * 255);
  }
  return out;
}

/** A picture's frames (raw RGBA each), size and frame times. */
async function frames(file) {
  const meta = await sharp(file, { animated: true }).metadata();
  const pages = meta.pages || 1;
  const { data, info } = await sharp(file, { animated: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = pages > 1 ? meta.pageHeight : info.height;
  const list = [];
  for (let p = 0; p < pages; p++) list.push(data.subarray(p * w * h * 4, (p + 1) * w * h * 4));
  return { list, w, h, delay: meta.delay || [], loop: meta.loop ?? 0 };
}

/**
 * An animated (or still) WebP from raw RGBA frames. After the first, each frame is only the
 * rectangle that changed (the rest stays as the frame before left it), so the still parts
 * aren't stored again in every frame.
 */
async function encode(list, w, h, delay, { quality = 82, alpha = true, tolerance = 2 } = {}) {
  const raw = { raw: { width: w, height: h, channels: 4 } };
  if (list.length === 1) return sharp(list[0], raw).webp({ quality, effort: 6 }).toBuffer();
  const anim = [];
  for (let n = 0; n < list.length; n++) {
    const r = (n && changed(list[n - 1], list[n], w, h, tolerance)) || {
      x: 0,
      y: 0,
      w: n ? 2 : w,
      h: n ? 2 : h,
    };
    const webp = await sharp(list[n], raw)
      .extract({ left: r.x, top: r.y, width: r.w, height: r.h })
      .webp({ quality, effort: 6 })
      .toBuffer();
    anim.push({ ...r, webp, delay: delay[n] ?? 83 });
  }
  return mux(anim, { width: w, height: h, delay: 83, alpha });
}

/** A theme's light layer tinted to a colour (brightness kept; black: a cold, dim silver). */
function tint(data, f) {
  if (!f.id) return data;
  const out = Buffer.from(data);
  const gain = f.id === 'black' ? 0.85 : 1;
  for (let i = 0; i < data.length; i += 4) {
    const [h, s, v] = hsv(data[i], data[i + 1], data[i + 2]);
    const c = rgb(turn(f.hue, h), Math.min(1, s * f.sat), Math.min(1, v * gain));
    for (let j = 0; j < 3; j++) out[i + j] = Math.round(c[j]);
  }
  return out;
}

const only = process.argv.slice(2);
const looks = [
  GOLD,
  ...FLAMES.map((f) => ({
    ...f,
    glow: f.id === 'black' ? [150, 160, 185] : hex(f.ember[1]),
  })),
].filter((f) => !only.length || only.includes(f.id || 'gold'));
const dirOf = (f, theme) => `${ROOT}${f.id ? `flames/${f.id}/` : ''}${theme}`;
let made = 0;
const save = (file, buf) => {
  writeFileSync(file, buf);
  made++;
};

for (const f of looks) {
  // 1. Braziers (gold's are the painted ones)
  if (f.id) {
    for (const theme of THEMES) {
      const cold = (await frames(`${ROOT}${theme}brazier-cold.webp`)).list[0];
      for (const st of STATES) {
        const from = `${ROOT}${theme}brazier-${st}.webp`;
        if (!existsSync(from)) continue;
        mkdirSync(dirOf(f, theme), { recursive: true });
        // A cold brazier has no flame: the painted one as it is
        if (st === 'cold') {
          copyFileSync(from, `${dirOf(f, theme)}brazier-${st}.webp`);
          made++;
          continue;
        }
        const { list, w, h, delay } = await frames(from);
        const out = list.map((d) =>
          f.id === 'black' ? blackFrame(d, w, h, cold) : hueFrame(d, w, h, f, cold),
        );
        save(`${dirOf(f, theme)}brazier-${st}.webp`, await encode(out, w, h, delay));
      }
    }
  }
  // 2 and 3. Scenes and posts
  for (const [theme, floor] of Object.entries(FLOOR)) {
    const dir = dirOf(f, `${theme}/`);
    mkdirSync(dir, { recursive: true });
    const light = await sharp(`${ROOT}${theme}/scene-light.webp`)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (f.id) {
      const { width, height } = light.info;
      save(
        `${dir}scene-light.webp`,
        await sharp(tint(light.data, f), { raw: { width, height, channels: 4 } })
          .webp({ quality: 80, effort: 6 })
          .toBuffer(),
      );
    }
    // The post: the scene at the square's height, the sides cropped evenly
    const sh = SIZE;
    const sw = Math.round((light.info.width * sh) / light.info.height);
    const left = Math.floor((sw - SIZE) / 2);
    const crop = (buf) =>
      sharp(buf, { raw: { width: sw, height: sh, channels: 4 } })
        .extract({ left, top: 0, width: SIZE, height: SIZE })
        .raw()
        .toBuffer();
    const base = await sharp(`${ROOT}${theme}/scene-base.webp`)
      .resize(sw, sh)
      .ensureAlpha()
      .raw()
      .toBuffer();
    const lit = tint(
      await sharp(`${ROOT}${theme}/scene-light.webp`).resize(sw, sh).ensureAlpha().raw().toBuffer(),
      f,
    );
    for (const st of STATES) {
      const { list, w, h, delay } = await frames(`${dirOf(f, `${theme}/`)}brazier-${st}.webp`);
      const bw = Math.round(0.46 * sw);
      const bh = Math.round((bw * h) / w);
      const x = Math.round((sw - bw) / 2);
      const y = Math.round(sh - floor * sh - bh);
      // The scene lit as strongly as the fire burns, and a soft glow round the brazier's lower
      // half in the flame's colour (low and wide, so it lights the floor and walls, not the sky)
      const bg = Buffer.from(base);
      const amt = LIT[st];
      const cx = sw / 2;
      const cy = y + bh * 0.7;
      const R = sw * 0.45;
      for (let py = 0; py < sh; py++)
        for (let px = 0; px < sw; px++) {
          const i = (py * sw + px) * 4;
          const dd = Math.hypot((px - cx) / R, (py - cy) / (R * 0.55));
          const a = amt * 0.5 * Math.pow(Math.max(0, 1 - dd), 1.6);
          for (let j = 0; j < 3; j++) {
            let c = screen(bg[i + j], lit[i + j] * amt);
            if (a > 0) c = screen(c, f.glow[j] * a);
            bg[i + j] = Math.round(c);
          }
        }
      const out = [];
      for (const d of list) {
        const bz = await sharp(d, { raw: { width: w, height: h, channels: 4 } })
          .resize(bw, bh)
          .png()
          .toBuffer();
        const full = await sharp(bg, { raw: { width: sw, height: sh, channels: 4 } })
          .composite([{ input: bz, left: x, top: y }])
          .raw()
          .toBuffer();
        out.push(await crop(full));
      }
      save(
        `${dir}post-${st}.webp`,
        await encode(out, SIZE, SIZE, delay, { quality: 78, alpha: false, tolerance: 6 }),
      );
    }
  }
}
console.log(`${made} pictures written`);
