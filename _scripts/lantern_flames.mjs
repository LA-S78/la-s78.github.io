#!/usr/bin/env node
// Keep the Lantern Lit: the beacon's pictures in each flame colour (api/_lantern_flames.js), and
// the Discord message's pictures for the themes with a scene.
//
// 1. Braziers. For every brazier picture (Classic and each theme), the flame's pixels (warm in
//    hue, saturated and bright; the edge softened) are turned to the colour's hue, their
//    brightness kept. A pixel that looks the same in the cold brazier is a decoration (the
//    Christmas ribbons, the New Year sun), not fire, so it keeps its colour (owner,
//    2026-12-18). Black burns over a colour (api/_lantern_flames.js, the looks named
//    <colour>-black). Over white it is made here: the fire's light turned round (a black core,
//    a crisp white outline where it meets the air, a faint silver sheen and a dark haze). Over
//    the others it is a painted flame: _scripts/lantern_black.py makes those braziers (run it
//    first). Writes images/lantern/flames/<look>/[<theme>/]brazier-<state>.webp.
// 2. Scenes. Each scene is two paintings (owner, 2026-12-18, from Gemini): the courtyard unlit
//    (scene-base.webp) and the fire's light alone on black (scene-light.webp), laid on it with
//    a screen blend. The light is tinted to each colour: images/lantern/flames/<colour>/<theme>/
//    scene-light.webp. The page lays them in CSS (_css/portal/77-lantern.css).
// 3. Posts. Discord shows one picture: the unlit scene, the light as strong as the fire
//    (none when cold), a soft glow round the brazier in the flame's colour, and the brazier's
//    frames, where the page puts it (SCENES: 46% of the scene's width, Courtyard 40%; its
//    bottom `--ln-floor` up),
//    the sides cropped to a square. images/lantern/[flames/<colour>/]<theme>/post-<state>.webp
//    (gold too).
//
// Run by hand after changing a brazier, a scene, a colour or `--ln-floor` (from the root):
//     node _scripts/lantern_flames.mjs [gold|look …] [scene=courtyard]   (run a few side by side)
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { LOOKS } from '../api/_lantern_flames.js';
import { SCENES } from '../api/_lantern.js';
import { changed, mux } from '../api/_lantern_eventpic.js';
import {
  hsv,
  rgb,
  screen,
  hex,
  turn,
  hueFrame,
  blackFrame,
  whiteFrame,
} from './lantern_recolour.mjs';

const ROOT = new URL('../images/lantern/', import.meta.url).pathname;
const STATES = ['cold', 'smoldering', 'steady', 'roaring'];
const THEMES = ['', 'christmas/', 'newyear/'];
// The themes with a scene: SCENES in api/_lantern.js (the brazier's width and where its bottom
// stands, as --ln-brazier-w and --ln-floor on the page; whose brazier pictures it uses)
const SIZE = 540; // the post's side
// How strong the fire's light and glow are in each state
const LIT = { cold: 0, smoldering: 0.4, steady: 0.75, roaring: 1 };
const GOLD = { id: '', glow: [255, 150, 60] };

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
function tint(data, f, width = 0) {
  if (!f.id) return data;
  const out = Buffer.from(data);
  const gain = f.dark ? 0.85 : 1;
  for (let i = 0; i < data.length; i += 4) {
    const [h, s, v] = hsv(data[i], data[i + 1], data[i + 2]);
    // The rainbow's light: its colours across the scene, violet on the left to red on the right
    // (as its coals lie in the bowl)
    const hue =
      String(f.id).startsWith('rainbow') && width ? 285 - (300 * ((i / 4) % width)) / width : f.hue;
    const c = rgb(turn((hue + 360) % 360, h), Math.min(1, s * f.sat), Math.min(1, v * gain));
    for (let j = 0; j < 3; j++) out[i + j] = Math.round(c[j]);
  }
  return out;
}

// `scene=<theme>` makes only that scene's light and posts (the braziers are left as they are)
const args = process.argv.slice(2);
const sceneOnly = args.filter((a) => a.startsWith('scene=')).map((a) => a.slice(6));
const only = args.filter((a) => !a.startsWith('scene='));
const looks = [
  GOLD,
  ...LOOKS.map((f) => ({
    ...f,
    glow: hex(f.ember[1]),
  })),
].filter((f) => !only.length || only.includes(f.id || 'gold'));
const dirOf = (f, theme) => `${ROOT}${f.id ? `flames/${f.id}/` : ''}${theme}`;
let made = 0;
const save = (file, buf) => {
  writeFileSync(file, buf);
  made++;
};

for (const f of looks) {
  // 1. Braziers (gold's are the painted ones; black's over a colour, lantern_black.py's)
  // (and the rainbow's and Starfire's, lantern_rainbow.py's and lantern_starfire.py's: `painted`)
  if (f.id && !f.dark && !f.painted && !sceneOnly.length) {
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
          f.dark
            ? blackFrame(d, w, h, cold)
            : f.id === 'white'
              ? whiteFrame(d, w, h, cold)
              : hueFrame(d, w, h, f, cold),
        );
        save(`${dirOf(f, theme)}brazier-${st}.webp`, await encode(out, w, h, delay));
      }
    }
  }
  // 2 and 3. Scenes and posts
  for (const [theme, { floor, width: wide, braziers }] of Object.entries(SCENES)) {
    if (sceneOnly.length && !sceneOnly.includes(theme)) continue;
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
        await sharp(tint(light.data, f, width), { raw: { width, height, channels: 4 } })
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
      sw,
    );
    for (const st of STATES) {
      const { list, w, h, delay } = await frames(`${dirOf(f, braziers)}brazier-${st}.webp`);
      const bw = Math.round(wide * sw);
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
