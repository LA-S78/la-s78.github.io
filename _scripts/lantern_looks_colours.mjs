#!/usr/bin/env node
// Keep the Lantern Lit: the frames and album covers in each flame colour (owner, 2026-12-18:
// "the ring and the book should follow the flame"). Every picture in images/lantern/looks/
// (the gold ones, as painted) has its fire turned to each colour with the brazier's own
// recolouring (_scripts/lantern_recolour.mjs), written to images/lantern/looks/<colour>/ with
// the same name. A black frame is drawn its own way (blackRing): the brazier's black, with
// its outline found where the picture turns see-through and a dark haze round it, gave the
// ring a grey cloud and banded edges on the pale card (owner, 2026-12-19). Black burns over a
// colour (owner, 2026-12-22): over blue, green and violet the black ones are made again with
// their fire inky black and bright in that colour (inkyFrame; looks/<colour>-black/); over white, looks/black/.
//
// Run by hand after changing a frame or cover picture, or a colour (from the root):
//     node _scripts/lantern_looks_colours.mjs [colour …]
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import sharp from 'sharp';
import { FLAMES, GOLD_LIGHT, STAR_MATCHED } from '../api/_lantern_flames.js';
import { DARK_LOOKS } from '../api/_lantern_looks.js';
import {
  INK,
  RIM,
  blackFrame,
  hueFrame,
  inkyFrame,
  rainbowAt,
  mix,
  rgb,
  smooth,
  whiteCover,
} from './lantern_recolour.mjs';

const ROOT = new URL('../images/lantern/looks/', import.meta.url).pathname;
// Each frame's hole (its radius, a share of the picture's side; _scripts/lantern_frame.py)
const HOLES = { 'frame-fire.webp': 356 / 1024 };
const want = process.argv.slice(2);
const files = readdirSync(ROOT).filter((f) => /^(frame|cover)-.+\.webp$/.test(f));

// A picture's pixels (RGBA), size
const raw = (file) =>
  sharp(ROOT + file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

/**
 * A frame (see-through round its fire) in black, following its own see-through smoothly: black
 * where the fire is thick (dim streaks where it was dimmer), a silver edge where it thins out
 * and a faint silver glow beyond, never round the hole (a cut, not the fire's edge).
 */
function blackRing(data, w, h, hole, edge = RIM, hueAt = null, sat = 1) {
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    const a = data[i * 4 + 3] / 255;
    if (a <= 0) continue;
    const v = Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) / 255;
    const d = Math.hypot((i % w) - w / 2, Math.floor(i / w) - h / 2);
    const away = hole ? smooth(hole * w + 2, hole * w + 14, d) : 1;
    const rim = away * smooth(0.06, 0.3, a) * (1 - smooth(0.45, 0.85, a));
    const glow = away * (1 - smooth(0.03, 0.2, a));
    const streak = 0.14 * (1 - smooth(0.55, 1, v)) * smooth(0.6, 0.9, a);
    const t = Math.min(1, Math.max(0.85 * rim, 0.9 * glow, streak));
    // (black over rainbow: the edge in the rainbow's colour there)
    const e = hueAt ? rgb(hueAt(i), sat * 0.8, 1) : edge;
    for (let j = 0; j < 3; j++) out[i * 4 + j] = Math.round(mix(INK[j], e[j], t));
    out[i * 4 + 3] = Math.round(255 * a * (glow > 0.5 ? 0.7 : 1));
  }
  return out;
}
const turn = (f, data, w, h, file = '', hueAt = rainbowAt(w, h)) =>
  !f.rim
    ? // (white's covers, and a book's pieces, are made their own way; its frame as a hue)
      f.id === 'white' && !file.startsWith('frame-')
      ? whiteCover(data, w, h)
      : hueFrame(data, w, h, f.wheel ? { ...f, hueAt } : f, null)
    : file.startsWith('frame-')
      ? blackRing(data, w, h, HOLES[file] || 0, f.rim, f.wheel ? hueAt : null, f.inky?.sat)
      : f.inky
        ? inkyFrame(data, w, h, f.wheel ? { ...f.inky, hueAt } : f.inky, null)
        : blackFrame(data, w, h, null, f.rim);
async function save(px, w, h, path, opaque) {
  await sharp(px, { raw: { width: w, height: h, channels: 4 } })
    .webp(opaque ? { quality: 82 } : { quality: 85, alphaQuality: 100 })
    .toFile(path);
}

// A book in pieces (_scripts/lantern_tome.py: -top, -mid repeated, -bot) is recoloured
// stacked as the page shows it, so its joins stay seamless (the recolouring looks a few
// pixels round each pixel), then cut apart again
const pieces = files.filter((x) => x.endsWith('-top.webp')).map((x) => x.slice(0, -9));
// The rainbow can't go round a book in pieces: its middle repeats, so the colours jumped at
// every join (owner, 2026-12-27). It flows across and down instead, once for each repeat, so
// the top, the middle and the bottom meet in the same colours, however tall the book (folded,
// the top meets the bottom). Its middle is two of the painted ones, for a gentler flow.
const RAINBOW_MIDS = 2;
const flowAt = (w, top, repeat) => (i) => {
  const turns = (i % w) / w + (Math.floor(i / w) - top) / repeat;
  return (((330 - 360 * turns) % 360) + 360) % 360;
};
const inPieces = (file) => pieces.some((b) => file.startsWith(b + '-'));

// Every colour; black (a silver edge); and black over each colour with its own (the colour's
// bright ember, a little paler)
// (`wheel`: the rainbow, whose hue goes round the picture; Starfire is one hue here, as the rest)
const wheel = (id) => String(id).startsWith('rainbow');
const all = [
  ...FLAMES.map((f) => ({ ...f, wheel: wheel(f.id), ...(f.id === 'black' ? { rim: RIM } : {}) })),
  // (Starfire in a colour: that colour's own frames and covers, copied under the look's name;
  // gold's are the painted ones, and white's covers are made their own way, so none is remade)
  ...STAR_MATCHED.map((c) => ({ id: `${c}-starfire`, copyOf: c })),
  ...DARK_LOOKS.map((id) => {
    const of = id.replace(/(-starfire)?-black$/, '');
    const { hue, sat } = of === 'gold' ? GOLD_LIGHT : FLAMES.find((f) => f.id === of);
    return {
      id,
      wheel: wheel(id),
      rim: rgb(hue, sat * 0.8, 1).map(Math.round),
      inky: { hue, sat },
    };
  }),
];
for (const f of all.filter((x) => !want.length || want.includes(x.id))) {
  mkdirSync(ROOT + f.id, { recursive: true });
  if (f.copyOf) {
    const from = ROOT + (f.copyOf === 'gold' ? '' : `${f.copyOf}/`);
    for (const file of files) copyFileSync(from + file, `${ROOT}${f.id}/${file}`);
    console.log(f.id);
    continue;
  }
  for (const file of files.filter((x) => !inPieces(x))) {
    const { data, info } = await raw(file);
    const opaque = !file.startsWith('frame-');
    await save(
      turn(f, data, info.width, info.height, file),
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
    const mids = Array(f.wheel ? RAINBOW_MIDS : 1).fill(mid);
    const parts = [top, ...mids, ...mids, ...mids, bot];
    const h = parts.reduce((n, p) => n + p.info.height, 0);
    const stack = Buffer.concat(parts.map((p) => p.data));
    const row = w * 4;
    const th = top.info.height;
    const mh = mid.info.height * mids.length;
    const out = turn(f, stack, w, h, '', flowAt(w, th, mh));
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
