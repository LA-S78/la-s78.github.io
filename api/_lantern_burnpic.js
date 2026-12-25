// api/_lantern_burnpic.js
// A sticker burning, for Discord (owner, 2026-12-18: "build the Discord burn GIF", after the
// page's burn animation). Burning a spare copy in Discord shows this in the reply, then the
// message goes back to the spares' choice with the coins (api/_bot_lantern.js doBurn).
//
// Like the page: the sticker burns away from the bottom up behind a ragged, flickering edge of
// flame, charred just above it, embers rising from the edge. An animated WebP with real
// see-through edges, so it sits on Discord's light and dark themes alike (Discord already
// plays the event pictures' animated WebP). One picture a sticker (the picture Discord shows
// everywhere, Shiny or not), drawn the first time it's asked for, kept in the Blob store
// (lantern-pics/burn.…) and served as /lantern-pic/burn.v3.<id>.webp through the same rewrite
// as the event pictures (api/_lantern_eventpic.js); change VERSION when the drawing changes.

// sharp is loaded with the first picture, not when the function starts (owner, 2026-12-19,
// CPU cuts: ~40 ms on every cold start of the Discord function, which imports this file)
let sharp = null;
const loadSharp = async () => (sharp ||= (await import('sharp')).default);
import { get, put } from './_blob.js';
import { blobToken, fetchPicture, kept, mux } from './_lantern_eventpic.js';
import { STICKERS } from './_lantern_stickers.js';

export const VERSION = 'v3';
const LIVE = 'https://la-s78.app';
const SIDE = 240; // the sticker fits in 240 × 240
const PAD = 16; // room at the sides, and (TOP) above for the embers
const TOP = 44;
const BURN_FRAMES = 18;
const FRAME_MS = 90;
/**
 * How long the burn shows before the message comes back (the reply waits this long): the
 * picture's load (owner, 2026-12-21: "give clients a chance to render it") and its ~2.4 s.
 */
export const BURN_SHOW_MS = 8000;

/** The picture's path for a sticker, e.g. /lantern-pic/burn.v3.rin.webp */
export const burnPicture = (id) => `/lantern-pic/burn.${VERSION}.${id}.webp`;

const NAME = new RegExp(`^burn\\.${VERSION}\\.([a-z0-9]{2,24})\\.webp$`);

/** A small seeded random (the same sticker always burns the same way, so it can be kept). */
function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The frames: RGBA buffers, width × height. The sticker (RGBA, w × h) sits at (PAD, TOP);
 * frame 0 whole, then the edge climbs from below it to above it, then a few frames of the
 * last embers over nothing.
 */
export function burnFrames(px, w, h, { seed = 'x' } = {}) {
  const width = w + 2 * PAD;
  const height = h + TOP + 8;
  const rand = seeded(seed);
  // The ragged edge: a few waves across, each moving a little every frame (the flicker)
  const waves = Array.from({ length: 4 }, (_, i) => ({
    k: (0.03 + rand() * 0.05) * (i + 1),
    a: 7 / (i + 1),
    p: rand() * 6.28,
    s: 0.6 + rand() * 0.8,
  }));
  const edge = (x, f) => waves.reduce((n, v) => n + Math.sin(x * v.k + v.p + f * v.s) * v.a, 0);
  // Where the sticker is solid, column by column (embers leave the burning part)
  const topOf = new Int32Array(w).fill(-1);
  const bottomOf = new Int32Array(w).fill(-1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      if (px[(y * w + x) * 4 + 3] > 40) {
        if (topOf[x] < 0) topOf[x] = y;
        bottomOf[x] = y;
      }
    }
  }
  const embers = [];
  const frames = [];
  const total = BURN_FRAMES + 6;
  for (let f = 0; f < total; f++) {
    const out = Buffer.alloc(width * height * 4);
    // The edge's height in the sticker (from below it to above it), 0 on the first frame
    const t = f === 0 ? -1 : clamp((f - 1) / (BURN_FRAMES - 2), 0, 1);
    const line = mix(h + 14, -18, t);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const a = px[i + 3];
        if (!a || f >= BURN_FRAMES) continue;
        const d = f === 0 ? -99 : y - (line + edge(x, f));
        const o = ((y + TOP) * width + x + PAD) * 4;
        if (d > 6) continue; // burned
        if (d > -5) {
          // The flame: pale yellow at the top of the edge, deep orange at its foot
          const k = (d + 5) / 11;
          out[o] = 255;
          out[o + 1] = Math.round(mix(226, 80, k));
          out[o + 2] = Math.round(mix(140, 0, k));
          out[o + 3] = Math.round(a * mix(1, 0.85, k));
          continue;
        }
        // Charred near the edge, then the sticker as it was
        const char = clamp(1 + (d + 5) / 18, 0, 1) * 0.7;
        out[o] = Math.round(px[i] * (1 - char) + 40 * char);
        out[o + 1] = Math.round(px[i + 1] * (1 - char) + 22 * char);
        out[o + 2] = Math.round(px[i + 2] * (1 - char) + 10 * char);
        out[o + 3] = a;
      }
    }
    // Embers: two or three leave the edge each frame where the sticker still is
    if (f > 0 && f < BURN_FRAMES) {
      for (let n = 0; n < 3; n++) {
        const x = Math.floor(rand() * w);
        const y = line + edge(x, f);
        if (topOf[x] < 0 || y < topOf[x] - 4 || y > bottomOf[x] + 4) continue;
        embers.push({
          x: x + PAD,
          y: y + TOP,
          born: f,
          vx: rand() * 2 - 1,
          vy: 16 + rand() * 8,
          r: 1.2 + rand() * 1.4,
        });
      }
    }
    for (const e of embers) {
      const age = f - e.born;
      if (age < 0 || age > 6) continue;
      const fade = 1 - age / 7;
      const cx = e.x + e.vx * age * 2;
      const cy = e.y - e.vy * age;
      const R = Math.ceil(e.r + 2);
      for (let yy = Math.floor(cy - R); yy <= cy + R; yy++) {
        for (let xx = Math.floor(cx - R); xx <= cx + R; xx++) {
          if (xx < 0 || yy < 0 || xx >= width || yy >= height) continue;
          const dist = Math.hypot(xx - cx, yy - cy);
          const glow = clamp(1 - (dist - e.r) / 2.5, 0, 1) * fade;
          if (glow <= 0) continue;
          const o = (yy * width + xx) * 4;
          const core = dist <= e.r;
          const add = Math.round(255 * glow);
          if (add > out[o + 3]) {
            out[o] = 255;
            out[o + 1] = core ? 214 : 140;
            out[o + 2] = core ? 120 : 30;
            out[o + 3] = add;
          }
        }
      }
    }
    frames.push(out);
  }
  return { frames, width, height };
}

/** The animated WebP of a sticker's picture burning. */
export async function drawBurn(picture, { seed } = {}) {
  await loadSharp();
  const { data, info } = await sharp(picture)
    .resize(SIDE, SIDE, { fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // Even sizes (the container's frame offsets are halved)
  const w = info.width & ~1;
  const h = info.height & ~1;
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++)
    data.copy(px, y * w * 4, y * info.width * 4, y * info.width * 4 + w * 4);
  const { frames, width, height } = burnFrames(px, w, h, { seed });
  const stills = await Promise.all(
    frames.map((f) =>
      sharp(f, { raw: { width, height, channels: 4 } })
        .webp({ quality: 82, alphaQuality: 90, effort: 3 })
        .toBuffer(),
    ),
  );
  // The whole sticker for a moment, the burn, then nothing for a minute (the message changes
  // back long before the loop comes round, even where the picture was slow to load)
  const last = stills.length - 1;
  return mux(
    stills.map((webp, i) => ({
      webp,
      x: 0,
      y: 0,
      w: width,
      h: height,
      delay: i === 0 ? 300 : i === last ? 60000 : FRAME_MS,
    })),
    { width, height, delay: FRAME_MS, loops: 1 },
  );
}

/** ?lantern_pic=burn.v3.rin.webp → the picture, kept or made now. */
export async function serveBurnPic(file, { site = LIVE, fetchImpl = fetch } = {}) {
  const id = NAME.exec(file)?.[1];
  const sticker = id && STICKERS.find((s) => s.id === id && s.image !== false);
  if (!sticker) return { status: 404, json: { error: 'Not found' } };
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
  const picture = await fetchPicture(site, `/images/lantern/stickers/${id}.webp`, fetchImpl);
  if (!picture) return { status: 502, json: { error: 'Picture unavailable' } };
  const out = await drawBurn(picture, { seed: id });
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
      console.warn(`Burn picture ${file} not stored:`, err.message);
    }
  }
  return kept(out);
}
