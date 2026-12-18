// api/_lantern_eventpic.js
// The Discord message's picture during an event (owner, 2026-12-18): the beacon's own picture
// (its theme, flame state and the last stoker's flame colour) with the event drawn into it,
// the gale's wind swaying over it or the oil thief beside the brazier, peeking or caught.
// Discord can't lay pictures over each other, so each mix is made here the first time it's
// asked for, kept in the Blob store (lantern-pics/…) and served from la-s78.app as
// /lantern-pic/v1.christmas.blue.roaring.gale.webp (a rewrite in vercel.json to
// /api/proposal?lantern_pic=…; no new server function). A name always means the same
// picture, so browsers, Vercel and Discord keep it; change VERSION when the drawing changes.
// The owner's art (Gemini) is in images/lantern/events/; the page shows the same pictures
// with CSS (_css/portal/77-lantern.css .ln-gale, .ln-thief).
//
// sharp 0.33 can't write an animation from frames it drew, so each frame is encoded as a
// still WebP and the frames are put together here (mux(): the WebP container's ANMF chunks).

import sharp from 'sharp';
import { get, put } from './_blob.js';
import { brazierPicture, postPicture, THEMES } from './_lantern.js';
import { FLAME_IDS, flameOf } from './_lantern_flames.js';

export const VERSION = 'v1';
export const ARTS = ['gale', 'peek', 'caught'];
const STATES = ['roaring', 'steady', 'smoldering', 'cold'];
const FIRES = ['fire', ...FLAME_IDS.filter(Boolean)];
const NAME = new RegExp(
  `^${VERSION}\\.(${THEMES.join('|')})\\.(${FIRES.join('|')})\\.(${STATES.join('|')})\\.(${ARTS.join('|')})\\.webp$`,
);
const ART = '/images/lantern/events/';
const LIVE = 'https://la-s78.app';

/** The picture's path for an event's moment, e.g. /lantern-pic/v1.christmas.fire.steady.gale.webp */
export function eventPicture(theme, state, flame, art) {
  const t = THEMES.includes(theme) ? theme : 'classic';
  return `/lantern-pic/${VERSION}.${t}.${flameOf(flame) || 'fire'}.${state}.${art}.webp`;
}

/** The parts of a picture's name, or null if it isn't one. */
export function parseName(file) {
  const m = NAME.exec(String(file || ''));
  return m ? { theme: m[1], flame: m[2] === 'fire' ? '' : m[2], state: m[3], art: m[4] } : null;
}

// --- The WebP container ---

const u24 = (n) => {
  const b = Buffer.alloc(3);
  b.writeUIntLE(n, 0, 3);
  return b;
};
function chunk(id, payload) {
  const head = Buffer.alloc(8);
  head.write(id, 0, 'ascii');
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload, Buffer.alloc(payload.length & 1)]);
}
/** A still WebP's image chunks (ALPH and VP8, or VP8L), without its header. */
function imageChunks(webp) {
  const out = [];
  for (let p = 12; p + 8 <= webp.length; ) {
    const id = webp.toString('ascii', p, p + 4);
    const size = webp.readUInt32LE(p + 4);
    const end = p + 8 + size + (size & 1);
    if (id === 'ALPH' || id === 'VP8 ' || id === 'VP8L') out.push(webp.subarray(p, end));
    p = end;
  }
  return Buffer.concat(out);
}
/**
 * Frames ({ webp, x, y, w, h }: a still WebP and where it goes; x and y even) as one looping
 * animation on a width×height canvas. Each frame replaces its rectangle (no blending), the
 * rest stays as the frame before left it.
 */
export function mux(frames, { width, height, delay, alpha = true }) {
  const flags = 0x02 | (alpha ? 0x10 : 0);
  const vp8x = Buffer.concat([Buffer.from([flags, 0, 0, 0]), u24(width - 1), u24(height - 1)]);
  const anim = Buffer.from([0, 0, 0, 0, 0, 0]); // no background colour, loop forever
  const body = [chunk('VP8X', vp8x), chunk('ANIM', anim)];
  for (const f of frames) {
    const head = Buffer.concat([
      u24(f.x / 2),
      u24(f.y / 2),
      u24(f.w - 1),
      u24(f.h - 1),
      u24(delay),
    ]);
    body.push(chunk('ANMF', Buffer.concat([head, Buffer.from([0x02]), imageChunks(f.webp)])));
  }
  const all = Buffer.concat(body);
  const riff = Buffer.alloc(12);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(4 + all.length, 4);
  riff.write('WEBP', 8, 'ascii');
  return Buffer.concat([riff, all]);
}

/** The rectangle where two RGBA frames differ (x, y even), or null if they don't. */
export function changed(a, b, w, h, tolerance = 6) {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = row + x * 4;
      if (
        Math.abs(a[i] - b[i]) > tolerance ||
        Math.abs(a[i + 1] - b[i + 1]) > tolerance ||
        Math.abs(a[i + 2] - b[i + 2]) > tolerance ||
        Math.abs(a[i + 3] - b[i + 3]) > tolerance
      ) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  x0 -= x0 & 1;
  y0 -= y0 & 1;
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// --- Drawing ---

const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** A repeatable random sequence (the same snow every time a picture is made). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The gale's moving parts: snowflakes and faint streaks of wind, all blowing one way (left to
 * right, a little down). Each lives part of the loop, fading in and out as it drifts, at its
 * own moment, so the loop never shows a seam and nothing rocks back and forth (owner,
 * 2026-12-18: the whole wind swaying "is very uncomfortable to look at").
 */
function gusts(w, h) {
  const rand = seeded(20261218);
  const k = w / 540;
  const flakes = Array.from({ length: Math.round(70 * k * (h / 540)) }, () => ({
    x: rand() * w * 1.1 - w * 0.1,
    y: rand() * h * 1.05 - h * 0.1,
    r: (1.2 + rand() * 2.6) * k,
    at: rand(),
    life: 0.55 + rand() * 0.45,
    dx: (70 + rand() * 90) * k,
    dy: (12 + rand() * 30) * k,
    a: 0.55 + rand() * 0.4,
  }));
  const streaks = Array.from({ length: 7 }, () => ({
    x: rand() * w * 0.9 - w * 0.2,
    y: rand() * h * 0.85,
    len: (50 + rand() * 70) * k,
    at: rand(),
    life: 0.5 + rand() * 0.3,
    dx: (150 + rand() * 120) * k,
    dy: (10 + rand() * 20) * k,
    a: 0.12 + rand() * 0.12,
  }));
  // How far into its life a part is at moment t (0 → 1), or null while it's unseen
  const age = (p, t) => {
    const g = (((t - p.at) % 1) + 1) % 1;
    return g < p.life ? g / p.life : null;
  };
  const fade = (g) => Math.sin(Math.PI * g);
  return (t) => {
    const parts = [];
    for (const s of streaks) {
      const g = age(s, t);
      if (g === null) continue;
      const x = s.x + s.dx * g;
      const y = s.y + s.dy * g;
      const ang = (Math.atan2(s.dy, s.dx) * 180) / Math.PI;
      parts.push(
        `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${s.len.toFixed(1)}" ry="${(1.4 * k).toFixed(2)}" fill="url(#s)" opacity="${(s.a * fade(g)).toFixed(3)}" transform="rotate(${ang.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`,
      );
    }
    for (const f of flakes) {
      const g = age(f, t);
      if (g === null) continue;
      parts.push(
        `<circle cx="${(f.x + f.dx * g).toFixed(1)}" cy="${(f.y + f.dy * g).toFixed(1)}" r="${f.r.toFixed(2)}" fill="url(#f)" opacity="${(f.a * fade(g)).toFixed(3)}"/>`,
      );
    }
    return Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="f"><stop offset="0" stop-color="#fff"/><stop offset="0.5" stop-color="#eef6ff" stop-opacity="0.8"/><stop offset="1" stop-color="#eef6ff" stop-opacity="0"/></radialGradient><linearGradient id="s"><stop offset="0" stop-color="#dbeafe" stop-opacity="0"/><stop offset="0.5" stop-color="#f0f7ff"/><stop offset="1" stop-color="#dbeafe" stop-opacity="0"/></linearGradient></defs>${parts.join('')}</svg>`,
    );
  };
}

/** The darker, colder sky under the wind (the page's .ln-gale background). */
const sky = (w, h) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="g"><stop offset="0" stop-color="#0c1830" stop-opacity="0.15"/><stop offset="1" stop-color="#0c1830" stop-opacity="0.45"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`,
  );

/**
 * The beacon's picture (animated WebP bytes) with the event drawn in. `art` is gale, peek or
 * caught; `classic` says the base is the brazier alone (no scene, see-through around it), so
 * the thief gets room to its left.
 */
export async function drawEventPicture(
  base,
  overlay,
  art,
  { classic = false, quality = 60, blur = 1 } = {},
) {
  const meta = await sharp(base, { animated: true }).metadata();
  const w = meta.width;
  const h = meta.pageHeight || meta.height;
  const n = meta.pages || 1;
  const delay = meta.delay?.[0] || 67;
  const tall = await sharp(base, { animated: true }).ensureAlpha().raw().toBuffer();
  const frameOf = (i) => tall.subarray(w * h * 4 * (i % n), w * h * 4 * ((i % n) + 1));
  // One loop of the flames (the snow's parts each live part of it, so it needn't be longer)
  const count = n;

  // The canvas: the base, with room on the left for the thief when it's the brazier alone
  const thief = art !== 'gale';
  const room = classic && thief ? Math.round(w * 0.45) : 0;
  const cw = w + room;
  const thiefW = Math.round(classic ? w * 0.58 : w * 0.3);
  const thiefPng = thief ? await sharp(overlay).resize({ width: thiefW }).png().toBuffer() : null;
  const thiefH = thief ? (await sharp(thiefPng).metadata()).height : 0;
  const thiefLeft = classic ? 0 : Math.round(w * 0.03);
  const thiefTop = Math.max(2, h - thiefH - Math.round(h * (classic ? 0.02 : 0.06)));

  // The wind as the owner's picture, still; what moves is drawn on it (gusts())
  let windImg = art === 'gale' ? sharp(overlay).resize(cw, h, { fit: 'cover' }) : null;
  if (windImg && blur) windImg = windImg.blur(blur);
  if (windImg) windImg = windImg.ensureAlpha().linear([1, 1, 1, 0.8], [0, 0, 0, 0]);
  const wind = windImg ? await windImg.png().toBuffer() : null;
  const snow = wind ? gusts(cw, h) : null;
  const skyPng = wind ? sky(cw, h) : null;
  // The scenes cover their whole picture, so there's no see-through layer to keep; Classic's
  // brazier stands alone, and in a gale on the night's blue (the wind needs a sky to show on)
  const opaque = !classic || art === 'gale';
  const background = classic && art === 'gale' ? { r: 20, g: 26, b: 42, alpha: 1 } : CLEAR;

  const raws = [];
  for (let i = 0; i < count; i++) {
    const t = i / count; // 0 → 1 over the loop
    const layers = [
      { input: frameOf(i), raw: { width: w, height: h, channels: 4 }, left: room, top: 0 },
    ];
    if (wind) {
      layers.push({ input: skyPng, left: 0, top: 0 });
      layers.push({ input: wind, left: 0, top: 0 });
      layers.push({ input: snow(t), left: 0, top: 0 });
    } else {
      // The thief stands still (the page has him lean out): moving, every frame would carry
      // him and the flames together, four times the bytes
      layers.push({ input: thiefPng, left: thiefLeft, top: thiefTop });
    }
    raws.push(
      await sharp({ create: { width: cw, height: h, channels: 4, background } })
        .composite(layers)
        .raw()
        .toBuffer(),
    );
  }
  // Each frame only where it differs from the one before (the first, and so each loop's
  // start, whole); a frame the same as the one before still holds its time
  const frames = [];
  for (let i = 0; i < count; i++) {
    const box = i ? changed(raws[i - 1], raws[i], cw, h) : { x: 0, y: 0, w: cw, h };
    const part = box || { x: 0, y: 0, w: 2, h: 2 };
    let img = sharp(raws[i], { raw: { width: cw, height: h, channels: 4 } }).extract({
      left: part.x,
      top: part.y,
      width: part.w,
      height: part.h,
    });
    if (opaque) img = img.removeAlpha();
    frames.push({
      ...part,
      webp: await img.webp({ quality, alphaQuality: 80, effort: 2 }).toBuffer(),
    });
  }
  return mux(frames, { width: cw, height: h, delay, alpha: !opaque });
}

// --- Serving ---

const blobToken = () =>
  process.env.ALLIANCE_CARD_IMAGES_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';

/** One of this site's pictures; the dev site is behind Vercel's protection (its bypass secret). */
async function fetchPicture(site, path, fetchImpl) {
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  for (const from of site === LIVE ? [site] : [site, LIVE]) {
    const headers = bypass && from !== LIVE ? { 'x-vercel-protection-bypass': bypass } : {};
    const res = await fetchImpl(`${from}${path}`, {
      headers,
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (res?.ok) return Buffer.from(await res.arrayBuffer());
  }
  return null;
}

const webp = (buf, cache, cdnCache) => ({
  status: 200,
  image: buf,
  contentType: 'image/webp',
  cache,
  cdnCache,
});
const kept = (buf) => webp(buf, 'public, max-age=2592000, immutable', 'max-age=2592000');

/** ?lantern_pic=v1.christmas.fire.roaring.gale.webp → the picture, kept or made now. */
export async function serveLanternPic(file, { site = LIVE, fetchImpl = fetch } = {}) {
  const want = parseName(file);
  if (!want) return { status: 404, json: { error: 'Not found' } };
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
  const classic = want.theme === 'classic';
  const basePath = classic
    ? brazierPicture('classic', want.state, want.flame)
    : postPicture(want.theme, want.state, want.flame);
  const artFile = want.art === 'gale' ? 'gale.webp' : `thief-${want.art}.webp`;
  const [base, overlay] = await Promise.all([
    fetchPicture(site, basePath, fetchImpl),
    fetchPicture(site, `${ART}${artFile}`, fetchImpl),
  ]);
  if (!base) return { status: 502, json: { error: 'Picture unavailable' } };
  let out;
  try {
    if (!overlay) throw new Error('no event picture');
    out = await drawEventPicture(base, overlay, want.art, { classic });
  } catch (err) {
    // The beacon without the event rather than no picture; not kept, so it's made next time
    console.warn(`Lantern picture ${file} not made:`, err.message);
    return webp(base, 'public, max-age=300', 'max-age=300');
  }
  if (token) {
    put(key, out, {
      access: 'private',
      token,
      contentType: 'image/webp',
      addRandomSuffix: false,
      allowOverwrite: true,
    }).catch((err) => console.warn(`Lantern picture ${file} not stored:`, err.message));
  }
  return kept(out);
}
