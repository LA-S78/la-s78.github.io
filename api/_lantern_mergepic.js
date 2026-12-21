// api/_lantern_mergepic.js
// Spare copies merging, for Discord (owner, 2026-12-21: "Add animations for card merging",
// "They are stickers", then "rebuild it around the video, recoloured per rarity"). Like the
// page (js/lantern.js mergeFx): a vortex opens (the strip of frames cut from the owner's Gemini
// video by _scripts/merge_fx.py, in the new rarity's colour, gold for Shiny), the copies used
// (their own pictures) spiral into it, it bursts and the new sticker comes out of it. The last
// frame (the new sticker) holds for a minute and the picture plays once, so it never starts
// again before the message is edited.
//
// Each merge uses its own copies, so a picture is named by what went in and what came out,
// signed (so nobody can make the server draw any mix they like), drawn the first time it's
// asked for (about a second of CPU), kept in the Blob store (lantern-pics/merge.…) and served
// as /lantern-pic/merge.v1.<tone>.<new>.<copies, ~ between>.<signature>.webp through the event
// pictures' route (api/_lantern_eventpic.js; no new function). Change VERSION when the drawing
// changes.

import { createHmac, timingSafeEqual } from 'node:crypto';
let sharp = null;
const loadSharp = async () => (sharp ||= (await import('sharp')).default);
import { get, put } from './_blob.js';
import { blobToken, fetchPicture, kept, mux } from './_lantern_eventpic.js';
import { STICKERS } from './_lantern_stickers.js';

export const VERSION = 'v1';
export const TONES = ['uncommon', 'rare', 'epic', 'relic', 'shiny'];
const LIVE = 'https://la-s78.app';
const SIDE = 200; // the picture
const STRIP = 180; // a frame of the strip (images/lantern/fx/merge-<tone>.webp)
const FPS = 12;
const COPY = 60; // a copy, at the start
const RING = 67; // the copies' ring (from the middle to a copy's middle)
const MADE = 158; // the new sticker
const SPIN = [0.45, 1.6]; // the copies spiral in between these (s)
const BURST = 1.62; // the new sticker comes out (s)
const HOLD_MS = 60000; // the last frame
const MAX_COPIES = 5;
/** How long the merge shows before the message moves on (the picture's load and its ~3.6 s). */
export const MERGE_SHOW_MS = 9000;

const ID = '[a-z0-9]{2,24}';
const NAME = new RegExp(
  `^merge\\.${VERSION}\\.(${TONES.join('|')})\\.(${ID})\\.(${ID}(?:~${ID}){0,${MAX_COPIES - 1}})\\.([0-9a-f]{16})\\.webp$`,
);

const key = () => process.env.LANTERN_PIC_KEY || process.env.DISCORD_BOT_TOKEN || 'local';
const sign = (text) => createHmac('sha256', key()).update(text).digest('hex').slice(0, 16);

/** The tone of a merge: the new rarity's, gold for Shiny. */
export const mergeTone = (rarity, shiny) =>
  shiny ? 'shiny' : TONES.includes(rarity) ? rarity : 'epic';

/**
 * The picture's path for a merge: `made` the new sticker's id, `used` [{ sticker: id, n }]
 * (a merge's plan), e.g. /lantern-pic/merge.v1.uncommon.simba.rin~rin~rin~elka~gadmed.<sig>.webp
 */
export function mergePicture({ tone, made, used }) {
  const copies = used
    .flatMap((u) => Array(u.n).fill(u.sticker?.id || u.sticker))
    .slice(0, MAX_COPIES)
    .join('~');
  const body = `merge.${VERSION}.${tone}.${made}.${copies}`;
  return `/lantern-pic/${body}.${sign(body)}.webp`;
}

/** The parts of a picture's name, if it's one and its signature is right; else null. */
export function parseMerge(file) {
  const m = NAME.exec(String(file || ''));
  if (!m) return null;
  const body = `merge.${VERSION}.${m[1]}.${m[2]}.${m[3]}`;
  const want = Buffer.from(sign(body));
  if (!timingSafeEqual(want, Buffer.from(m[4]))) return null;
  return { tone: m[1], made: m[2], copies: m[3].split('~') };
}

const ease = (p) => p ** 2.2; // the spiral speeds up as it goes in
const backOut = (p) => 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Where everything is at frame n: [{ i: which picture (-1 the new sticker), size, x, y (its
 * middle), angle, opacity }].
 */
export function layout(n, count) {
  const t = n / FPS;
  const out = [];
  const p = clamp((t - SPIN[0]) / (SPIN[1] - SPIN[0]), 0, 1);
  if (p < 1) {
    const e = ease(p);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 - Math.PI / 2 + (e * (330 * Math.PI)) / 180;
      const r = RING * (1 - e);
      out.push({
        i,
        size: Math.max(8, Math.round(COPY * (1 - 0.85 * e))),
        x: SIDE / 2 + Math.cos(a) * r,
        y: SIDE / 2 + Math.sin(a) * r,
        angle: Math.round(-200 * e),
        opacity: e < 0.8 ? 1 : 1 - (e - 0.8) / 0.2,
      });
    }
  }
  if (t >= BURST) {
    const q = clamp((t - BURST) / 0.7, 0, 1);
    out.push({
      i: -1,
      size: Math.round(MADE * clamp(0.3 + 0.7 * backOut(q), 0.3, 1.12)),
      x: SIDE / 2,
      y: SIDE / 2,
      angle: 0,
      opacity: clamp(q * 2.5, 0, 1),
    });
  }
  return out;
}

/** A sticker's picture at a size, turned and faded: { input, left, top } to composite. */
async function placed(picture, { size, x, y, angle, opacity }) {
  let img = sharp(picture).resize(size, size, { fit: 'inside' }).ensureAlpha();
  if (angle) img = img.rotate(angle, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  if (opacity < 1) for (let k = 3; k < data.length; k += 4) data[k] = Math.round(data[k] * opacity);
  let left = Math.round(x - info.width / 2);
  let top = Math.round(y - info.height / 2);
  // Kept inside the picture (a turned copy is a little larger)
  left = clamp(left, 0, SIDE - info.width);
  top = clamp(top, 0, SIDE - info.height);
  return { input: data, raw: { width: info.width, height: info.height, channels: 4 }, left, top };
}

/** The animated WebP of a merge: the strip, the copies' pictures and the new sticker's. */
export async function drawMerge(strip, copies, made) {
  await loadSharp();
  const meta = await sharp(strip).metadata();
  const frames = Math.round(meta.width / STRIP);
  const scaled = await sharp(strip)
    .resize(frames * SIDE, SIDE)
    .ensureAlpha()
    .raw()
    .toBuffer();
  const tile = (n) => {
    const out = Buffer.alloc(SIDE * SIDE * 4);
    for (let y = 0; y < SIDE; y++) {
      const from = (y * frames * SIDE + n * SIDE) * 4;
      scaled.copy(out, y * SIDE * 4, from, from + SIDE * 4);
    }
    return out;
  };
  const stills = [];
  for (let n = 0; n < frames; n++) {
    const parts = await Promise.all(
      layout(n, copies.length)
        .filter((l) => (l.i < 0 ? made : copies[l.i]) && l.opacity > 0.02)
        .map((l) => placed(l.i < 0 ? made : copies[l.i], l)),
    );
    stills.push(
      await sharp(tile(n), { raw: { width: SIDE, height: SIDE, channels: 4 } })
        .composite(parts)
        .webp({ quality: 62, alphaQuality: 70, effort: 3 })
        .toBuffer(),
    );
  }
  const last = stills.length - 1;
  return mux(
    stills.map((webp, i) => ({
      webp,
      x: 0,
      y: 0,
      w: SIDE,
      h: SIDE,
      delay: i === last ? HOLD_MS : Math.round(1000 / FPS),
    })),
    { width: SIDE, height: SIDE, delay: Math.round(1000 / FPS), loops: 1 },
  );
}

const drawn = (id) => STICKERS.some((s) => s.id === id && s.image !== false);

/** ?lantern_pic=merge.v1.….webp → the picture, kept or made now. */
export async function serveMergePic(file, { site = LIVE, fetchImpl = fetch } = {}) {
  const want = parseMerge(file);
  if (!want || !drawn(want.made)) return { status: 404, json: { error: 'Not found' } };
  const token = blobToken();
  const key = `lantern-pics/${file}`;
  if (token) {
    try {
      const saved = await get(key, { access: 'private', token });
      if (saved) return kept(Buffer.from(await new Response(saved.stream).arrayBuffer()));
    } catch {
      // Not made yet (or the store is slow): made below
    }
  }
  const ids = [...new Set([want.made, ...want.copies.filter(drawn)])];
  const [strip, ...pics] = await Promise.all([
    fetchPicture(site, `/images/lantern/fx/merge-${want.tone}.webp`, fetchImpl),
    ...ids.map((id) => fetchPicture(site, `/images/lantern/stickers/${id}.webp`, fetchImpl)),
  ]);
  if (!strip || !pics[0]) return { status: 502, json: { error: 'Picture unavailable' } };
  const byId = Object.fromEntries(ids.map((id, k) => [id, pics[k]]));
  const out = await drawMerge(
    strip,
    want.copies.map((id) => byId[id] || null),
    byId[want.made],
  );
  if (token) {
    try {
      await put(key, out, {
        access: 'private',
        token,
        contentType: 'image/webp',
        addRandomSuffix: false,
        allowOverwrite: true,
      });
    } catch (err) {
      console.warn(`Merge picture ${file} not stored:`, err.message);
    }
  }
  return kept(out);
}
