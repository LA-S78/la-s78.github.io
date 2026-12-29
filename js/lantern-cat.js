// js/lantern-cat.js
// The hiding cat (an event, api/_lantern_events.js 'cat'): the four places it may hide behind, its
// tail popping up from them, and the cat coming out, in the scene's own units (1400 × 1050). The
// page (js/lantern.js drawCat) and Discord's picture (api/_lantern_eventpic.js) both place it from
// here. The pictures are the owner's art, by Gemini (images/lantern/events/hide-*.webp,
// cat-tail.webp, and cat.webp: the cat, then its tail alone, side by side).

/**
 * The places, left to right as their buttons are: the middle of the foot, the size, where the
 * tail comes up (`root`: from the middle, and down from the top, of its size) and which way it
 * curls. All within the middle square that Discord shows.
 */
export const PLACES = [
  { id: 'barrel', x: 272, y: 1022, w: 150, h: 196, root: [0.14, 0.3], side: 1 },
  { id: 'sack', x: 442, y: 1038, w: 148, h: 173, root: [0.2, 0.42], side: 1 },
  { id: 'crate', x: 962, y: 1038, w: 165, h: 167, root: [-0.28, 0.26], side: -1 },
  { id: 'basket', x: 1130, y: 1022, w: 160, h: 177, root: [-0.14, 0.34], side: -1 },
];
/** The same, closer in: where the fire stands alone on the page (Classic) a phone shows less at the sides. */
export const PLACES_NEAR = PLACES.map((p, i) => ({ ...p, x: [332, 470, 936, 1078][i] }));
/** The tail, and the cat sitting: their sizes, and how far across the tail's foot is. */
export const TAIL = { w: 111, h: 175, foot: 0.32 };
export const CAT = { w: 225, h: 262, middle: 0.4 };

/** The tail pops up every PEEK_EVERY ms from PEEK_FIRST on, for PEEK_FOR (as the server's). */
export const PEEK_FIRST = 2500;
export const PEEK_EVERY = 6000;
export const PEEK_FOR = 2600;
/** Seconds: the cat coming out, and how long it's shown before it slips away. */
export const LEAP = 0.45;
export const OUT = 8.5;

const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** The peek at `ms` into the event: { n: which one, t: seconds into it, up: 0–1 }, or null. */
export function peekAt(ms) {
  const n = Math.floor((ms - PEEK_FIRST) / PEEK_EVERY);
  if (n < 0) return null;
  const t = (ms - PEEK_FIRST - n * PEEK_EVERY) / 1000;
  const long = PEEK_FOR / 1000;
  return { n, t, up: smooth(0, 0.28, t) * (1 - smooth(long - 0.25, long, t)) };
}
/** How a place shakes (degrees) as the cat stirs behind it, `t` seconds after. */
export const rustleAt = (t) => (t < 0 || t > 0.45 ? 0 : Math.sin(t * 34) * 2.6 * (1 - t / 0.45));

/** Where the tail's foot is, `up` 0–1. */
export function tailFoot(p, up = 1) {
  return { x: p.x + p.root[0] * p.w, y: p.y - p.h + p.root[1] * p.h + (1 - up) * TAIL.h * 1.05 };
}
/** Where the cat sits, `up` 0–1: its picture's box, behind its place, and whether it's turned. */
export function catBox(p, up = 1) {
  const turned = p.side < 0;
  const middle = turned ? 1 - CAT.middle : CAT.middle;
  return {
    x: p.x - CAT.w * middle,
    y: p.y - p.h * 0.72 - CAT.h * up,
    w: CAT.w,
    h: CAT.h,
    turned,
  };
}
/** Coming out, `t` seconds in: how far up (a little past, then settling), and back down at the end. */
export function outAt(t) {
  const rise =
    t < LEAP
      ? 1.07 * Math.sin((t / LEAP) * (Math.PI / 2))
      : 1 + 0.07 * Math.exp(-(t - LEAP) * 5) * Math.cos((t - LEAP) * 12);
  return Math.max(0, rise * (1 - smooth(OUT - 0.5, OUT, t)));
}

/**
 * A tail drawn in thin rows, each a little further to the side than the one under it, so it
 * swishes from its foot: `cut` is its place in the picture, `box` in the scene; `sway(0–1)` how
 * far to the side a point that high goes.
 */
function swish(g, pic, [sx, sy, sw, sh], box, sway) {
  const N = 30;
  for (let i = 0; i < N; i++) {
    const [a, b] = [i / N, (i + 1) / N];
    const [ax, bx] = [sway(1 - a), sway(1 - b)];
    const deep = (b - a) * box.h;
    g.save();
    g.transform(1, 0, (bx - ax) / deep, 1, box.x + ax, box.y + a * box.h);
    // (a little over the next row, so no line shows between them)
    const more = i < N - 1 ? 0.6 : 0;
    g.drawImage(pic, sx, sy + a * sh, sw, (sh / N) * (1 + more / deep), 0, 0, box.w, deep + more);
    g.restore();
  }
}
/** The tail up from behind `p`, `t` seconds on (null: still). */
export function paintTail(g, pic, p, up, t) {
  const foot = tailFoot(p, up);
  g.save();
  // (only what's above the place's middle: the rest is behind it)
  g.beginPath();
  g.rect(p.x - 200, 0, 400, p.y - p.h * 0.45);
  g.clip();
  g.translate(foot.x, foot.y);
  g.scale(p.side, 1);
  const sway = (h) =>
    t === null ? 0 : h ** 1.5 * (20 * Math.sin(t * 5.4 - 1.5 * h) + 7 * Math.sin(t * 2.3));
  const box = { x: -TAIL.w * TAIL.foot, y: -TAIL.h, w: TAIL.w, h: TAIL.h };
  swish(g, pic, [0, 0, pic.naturalWidth, pic.naturalHeight], box, sway);
  g.restore();
}
/** The cat behind `p`, `up` 0–1, `t` seconds on (null: still). */
export function paintCat(g, pic, p, up, t) {
  const b = catBox(p, up);
  const [w, h] = [pic.naturalWidth / 2, pic.naturalHeight];
  g.save();
  g.beginPath();
  g.rect(p.x - 260, 0, 520, p.y - p.h * 0.6);
  g.clip();
  g.translate(b.turned ? b.x + b.w : b.x, b.y);
  g.scale(b.turned ? -1 : 1, 1);
  // Its tail's foot is low in the picture, so what's under that stays put
  const foot = 0.14;
  const sway = (at) =>
    t === null ? 0 : Math.max(0, at - foot) ** 1.4 * 30 * Math.sin(t * 3.2 - 1.6 * at);
  swish(g, pic, [w, 0, w, h], { x: 0, y: 0, w: b.w, h: b.h }, sway);
  const breath = t === null ? 0 : 0.008 * Math.sin(t * 2.6);
  g.drawImage(pic, 0, 0, w, h, 0, -b.h * breath, b.w, b.h * (1 + breath));
  g.restore();
}
