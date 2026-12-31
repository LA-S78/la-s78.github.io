// js/lantern-ice.js
// The frozen sticker (an event, api/_lantern_events.js 'frozen'): its block of ice, as far melted as
// it is, and the sticker inside. The page (js/lantern.js drawIce) and Discord's picture
// (api/_lantern_ice.js) both lay it out from here. The ice is a strip of pictures side by side
// (images/lantern/events/ice.webp), whole to nearly gone, each see-through so the sticker shows.

/** The strip: how many pictures, and the size of one. */
export const ICE = { n: 16, w: 300, h: 340 };
/** The sticker in the block, of a picture's size: from the left and the bottom, its room. */
export const INSIDE = { left: 0.2, bottom: 0.13, w: 0.54, h: 0.56 };
/**
 * How far up from there it is (of a picture's height): in the middle of the whole block, sinking to
 * the floor as the ice melts (owner, 2026-12-31). `high`: the sticker's own height, the same way.
 */
export const iceLift = (melt, high) =>
  Math.max(0, 0.47 - high / 2 - INSIDE.bottom) * (1 - melt / 100);
/** The picture for this much melted (0–100). */
export const iceFrame = (melt) =>
  Math.min(ICE.n - 1, Math.max(0, Math.round((melt / 100) * (ICE.n - 1))));
/** How blurred the sticker still is (of the block's width), and how grey (1: its own colours). */
export const iceBlur = (melt) => 0.0075 * (1 - melt / 100) ** 2;
export const iceColour = (melt) => 0.7 + (0.3 * melt) / 100;

// --- What moves on the page (a canvas over the sticker: js/lantern.js drawIce) ---

/** How far past the block its canvas reaches on every side (of the block's width): drips, chips. */
export const ICE_ROOM = 0.35;
/** Seconds: a stoke's crack and steam, and the ice bursting. */
export const CRACK = 0.9;
export const BURST = 1.3;

const TAU = Math.PI * 2;
const part = (from, to, x) => Math.min(1, Math.max(0, (x - from) / (to - from)));
/** The same "random" number (0–1) for the same i, so nothing is kept between frames. */
const some = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** The block's top edge and its sides at the front, as it melts (parts of a picture). */
const topAt = (m) => 0.19 + 0.33 * m;
const LEFT = 0.12;
const RIGHT = 0.68;
const FLOOR = 0.92;

/**
 * The ice on `g`, in a picture's units (ICE.w × ICE.h). `melt`: 0–100, eased; `t`: seconds, for
 * what never stops (null: still); `hit`: seconds since the last stoke's melting (or null); `burst`:
 * seconds since it broke (or null).
 */
export function paintIce(g, strip, { melt, t, hit = null, burst = null }) {
  const { n, w, h } = ICE;
  const one = strip.width / n;
  const m = melt / 100;
  if (burst !== null) return paintBurst(g, strip, burst);
  g.save();
  if (hit !== null && t !== null && hit < CRACK)
    g.translate(Math.sin(hit * 62) * 5 * (1 - hit / CRACK) ** 2, 0);
  // Two pictures of the strip, one fading into the next
  const at = m * (n - 1);
  const a = Math.min(n - 1, Math.floor(at));
  const u = at - a;
  g.globalAlpha = 1 - u;
  g.drawImage(strip, a * one, 0, one, strip.height, 0, 0, w, h);
  if (u > 0) {
    g.globalAlpha = u;
    g.globalCompositeOperation = 'lighter';
    g.drawImage(strip, (a + 1) * one, 0, one, strip.height, 0, 0, w, h);
  }
  g.globalAlpha = 1;
  if (t !== null) {
    // Light on the ice alone: the fire's, flickering on its right, and a gleam crossing it
    g.globalCompositeOperation = 'source-atop';
    const warm = 0.2 + 0.1 * Math.sin(t * 7.3) + 0.07 * Math.sin(t * 12.7 + 1);
    const fire = g.createRadialGradient(w, h * 0.55, 0, w, h * 0.55, w * 0.7);
    fire.addColorStop(0, `rgba(255, 170, 70, ${Math.max(0, warm)})`);
    fire.addColorStop(1, 'rgba(255, 170, 70, 0)');
    g.fillStyle = fire;
    g.fillRect(0, 0, w, h);
    const x = ((t % 5) / 1.3) * w * 1.6 - w * 0.5;
    if (x < w * 1.3) {
      const gleam = g.createLinearGradient(x, 0, x + 75, 26);
      gleam.addColorStop(0, 'rgba(255, 255, 255, 0)');
      gleam.addColorStop(0.5, 'rgba(255, 255, 255, 0.5)');
      gleam.addColorStop(1, 'rgba(255, 255, 255, 0)');
      g.fillStyle = gleam;
      g.fillRect(0, 0, w, h);
    }
  }
  g.globalCompositeOperation = 'source-over';
  if (t !== null) {
    paintDrips(g, m, t);
    paintMist(g, t);
    if (hit !== null && hit < CRACK) paintCrack(g, m, hit);
  }
  g.restore();
}

/** Drops running down the front, more of them the more has melted, and their rings below. */
function paintDrips(g, m, t) {
  const { w, h } = ICE;
  const count = 3 + Math.round(6 * m);
  for (let i = 0; i < count; i++) {
    const every = 2.6 + some(i) * 2.4;
    const go = t / every + some(i + 40);
    const k = Math.floor(go);
    const u = go - k;
    const x = w * (LEFT + (RIGHT - LEFT) * some(i * 7 + k * 13));
    const top = h * topAt(m) + 4;
    const foot = h * FLOOR;
    // It gathers, then runs quicker and quicker
    const run = part(0.25, 0.85, u);
    const y = top + (foot - top) * run * run;
    const r = 2.6 + 1.8 * some(i + 9);
    if (u < 0.85) {
      const tail = 26 * run;
      const wet = g.createLinearGradient(0, y - tail - 1, 0, y);
      wet.addColorStop(0, 'rgba(235, 250, 255, 0)');
      wet.addColorStop(1, 'rgba(235, 250, 255, 0.75)');
      g.fillStyle = wet;
      g.fillRect(x - r * 0.45, y - tail, r * 0.9, tail);
      g.globalAlpha = part(0, 0.2, u);
      g.fillStyle = 'rgba(214, 243, 255, 0.95)';
      g.beginPath();
      g.ellipse(x, y, r * 0.85, r * 1.2, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x - r * 0.25, y - r * 0.35, r * 0.32, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
    } else {
      const v = part(0.85, 1, u);
      g.strokeStyle = `rgba(225, 247, 255, ${0.7 * (1 - v)})`;
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(x, foot + 3, 4 + 17 * v, 1.2 + 4 * v, 0, 0, TAU);
      g.stroke();
    }
  }
}

/** Cold air creeping out along the floor. */
function paintMist(g, t) {
  const { w, h } = ICE;
  for (let i = 0; i < 6; i++) {
    const u = (t / 7 + i / 6) % 1;
    const side = i % 2 ? 1 : -1;
    const x = w * (0.47 + side * (0.12 + 0.5 * u));
    const r = 26 + 34 * u;
    g.save();
    g.translate(x, h * 0.95 - 10 * u);
    g.scale(1, 0.34);
    const puff = g.createRadialGradient(0, 0, 0, 0, 0, r);
    puff.addColorStop(0, `rgba(226, 244, 255, ${0.34 * Math.sin(Math.PI * u)})`);
    puff.addColorStop(1, 'rgba(226, 244, 255, 0)');
    g.fillStyle = puff;
    g.fillRect(-r, -r, 2 * r, 2 * r);
    g.restore();
  }
}

/** A stoke's heat: a crack flashing through the block, chips off it, and steam. */
function paintCrack(g, m, s) {
  const { w, h } = ICE;
  const from = [w * 0.8, h * 0.5];
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const long = part(0, 0.22, s);
  for (let k = 0; k < 3; k++) {
    let [x, y] = from;
    let turn = Math.PI + (k - 1) * 0.55;
    g.beginPath();
    g.moveTo(x, y);
    for (let j = 0; j < 6 * long; j++) {
      turn += (some(k * 17 + j * 5 + Math.round(m * 40)) - 0.5) * 1.3;
      x = Math.max(w * LEFT, x + Math.cos(turn) * 27);
      y = Math.min(h * FLOOR, Math.max(h * topAt(m), y + Math.sin(turn) * 27));
      g.lineTo(x, y);
    }
    g.strokeStyle = `rgba(255, 255, 255, ${1 - part(0.35, CRACK, s)})`;
    g.lineWidth = 2.6;
    g.stroke();
  }
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI * (0.1 + 0.8 * some(i + 3));
    const v = 130 + 150 * some(i + 21);
    const x = w * (0.35 + 0.5 * some(i + 60)) + Math.cos(a) * v * s;
    const y = h * (topAt(m) + 0.08) + Math.sin(a) * v * s + 420 * s * s;
    chip(g, x, y, 4 + 5 * some(i), s * 9 + i, 1 - part(0.5, CRACK, s));
  }
  for (let i = 0; i < 5; i++) {
    const u = part(0.05 * i, CRACK, s);
    const x = w * (0.25 + 0.13 * i) + Math.sin(s * 5 + i) * 6;
    const r = 16 + 34 * u;
    const y = h * topAt(m) - 78 * u;
    const steam = g.createRadialGradient(x, y, 0, x, y, r);
    steam.addColorStop(0, `rgba(255, 255, 255, ${0.42 * Math.sin(Math.PI * u)})`);
    steam.addColorStop(1, 'rgba(255, 255, 255, 0)');
    g.fillStyle = steam;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

/** A piece of ice, `r` across, turned by `a`. */
function chip(g, x, y, r, a, alpha) {
  if (alpha <= 0) return;
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.globalAlpha = alpha;
  g.fillStyle = 'rgba(196, 234, 250, 0.85)';
  g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(-r, r * 0.4);
  g.lineTo(-r * 0.2, -r);
  g.lineTo(r, -r * 0.3);
  g.lineTo(r * 0.5, r * 0.9);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

/** The last of the ice flying apart, and the puddle it leaves. */
function paintBurst(g, strip, s) {
  const { n, w, h } = ICE;
  const one = strip.width / n;
  // (the strip's last picture is what's left on the floor)
  g.globalAlpha = 1 - part(0, 0.12, s);
  if (g.globalAlpha > 0) g.drawImage(strip, (n - 1) * one, 0, one, strip.height, 0, 0, w, h);
  const wide = 1 + 0.2 * part(0, 0.5, s);
  g.globalAlpha = 0.6;
  g.fillStyle = 'rgb(143, 211, 240)';
  g.beginPath();
  g.ellipse(w * 0.47, h * 0.945, w * 0.42 * wide, h * 0.04, 0, 0, TAU);
  g.fill();
  g.globalAlpha = 1;
  if (s >= BURST) return;
  const flash = 1 - part(0, 0.35, s);
  if (flash > 0) {
    const glow = g.createRadialGradient(w * 0.46, h * 0.6, 0, w * 0.46, h * 0.6, w * 0.7);
    glow.addColorStop(0, `rgba(255, 255, 255, ${0.9 * flash})`);
    glow.addColorStop(1, 'rgba(190, 235, 255, 0)');
    g.fillStyle = glow;
    g.fillRect(-w, -h, 3 * w, 3 * h);
  }
  for (let i = 0; i < 26; i++) {
    const a = TAU * some(i + 5);
    const v = 150 + 260 * some(i + 70);
    const x = w * (0.46 + 0.28 * (some(i + 31) - 0.5)) + Math.cos(a) * v * s;
    const y = h * (0.6 + 0.4 * (some(i + 90) - 0.5)) + Math.sin(a) * v * s - 90 * s + 430 * s * s;
    chip(g, x, y, 6 + 13 * some(i + 11), a + s * (6 - 12 * some(i)), 1 - part(0.7, BURST, s));
  }
}
