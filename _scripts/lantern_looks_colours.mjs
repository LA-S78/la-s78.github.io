#!/usr/bin/env node
// Keep the Lantern Lit: the frames and album covers in each flame colour (owner, 2026-12-18:
// "the ring and the book should follow the flame"). Every picture in images/lantern/looks/
// (the gold ones, as painted) has its fire turned to each colour with the brazier's own
// recolouring (_scripts/lantern_recolour.mjs), written to images/lantern/looks/<colour>/ with
// the same name. Black's dark haze is kept faint here: round a ring on the pale card it
// spread into a grey disc.
//
// Run by hand after changing a frame or cover picture, or a colour (from the root):
//     node _scripts/lantern_looks_colours.mjs [colour …]
import { mkdirSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { FLAMES } from '../api/_lantern_flames.js';
import { blackFrame, hueFrame } from './lantern_recolour.mjs';

const ROOT = new URL('../images/lantern/looks/', import.meta.url).pathname;
const HAZE = 0.1;
const want = process.argv.slice(2);
const files = readdirSync(ROOT).filter((f) => /^(frame|cover)-.+\.webp$/.test(f));

// A picture's pixels (RGBA), size
const raw = (file) =>
  sharp(ROOT + file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
const turn = (f, data, w, h) =>
  f.id === 'black' ? blackFrame(data, w, h, null, { haze: HAZE }) : hueFrame(data, w, h, f, null);
async function save(px, w, h, path, opaque) {
  await sharp(px, { raw: { width: w, height: h, channels: 4 } })
    .webp(opaque ? { quality: 82 } : { quality: 85, alphaQuality: 90 })
    .toFile(path);
}

// A book in pieces (_scripts/lantern_tome.py: -top, -mid repeated, -bot) is recoloured
// stacked as the page shows it, so its joins stay seamless (the recolouring looks a few
// pixels round each pixel), then cut apart again
const pieces = files.filter((x) => x.endsWith('-top.webp')).map((x) => x.slice(0, -9));
const inPieces = (file) => pieces.some((b) => file.startsWith(b + '-'));

for (const f of FLAMES.filter((x) => !want.length || want.includes(x.id))) {
  mkdirSync(ROOT + f.id, { recursive: true });
  for (const file of files.filter((x) => !inPieces(x))) {
    const { data, info } = await raw(file);
    const opaque = !file.startsWith('frame-');
    await save(
      turn(f, data, info.width, info.height),
      info.width,
      info.height,
      `${ROOT}${f.id}/${file}`,
      opaque,
    );
  }
  for (const b of pieces) {
    const [top, mid, bot] = await Promise.all(
      ['top', 'mid', 'bot'].map((k) => raw(`${b}-${k}.webp`)),
    );
    const w = top.info.width;
    const parts = [top, mid, mid, mid, bot];
    const h = parts.reduce((n, p) => n + p.info.height, 0);
    const stack = Buffer.concat(parts.map((p) => p.data));
    const out = turn(f, stack, w, h);
    const row = w * 4;
    const th = top.info.height;
    const mh = mid.info.height;
    const cut = (y, n) => out.subarray(y * row, (y + n) * row);
    await save(cut(0, th), w, th, `${ROOT}${f.id}/${b}-top.webp`, true);
    await save(cut(th + mh, mh), w, mh, `${ROOT}${f.id}/${b}-mid.webp`, true);
    await save(
      cut(h - bot.info.height, bot.info.height),
      w,
      bot.info.height,
      `${ROOT}${f.id}/${b}-bot.webp`,
      true,
    );
  }
  console.log(f.id);
}
