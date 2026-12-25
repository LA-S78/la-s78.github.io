// Keep the Lantern Lit: turning a picture's fire to a flame colour (api/_lantern_flames.js),
// for the braziers and scenes (_scripts/lantern_flames.mjs) and the frames and album covers
// (_scripts/lantern_looks_colours.mjs). A colour that is a hue turns the fire's pixels (warm,
// saturated and bright) to it, their brightness kept; black is the fire's light turned round.

export function hsv(r, g, b) {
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
export function rgb(h, s, v) {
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
export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const screen = (a, b) => 255 - ((255 - a) * (255 - b)) / 255;
export const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// The hue a flame colour turns an orange one to (gold's own orange is about 30°)
export const turn = (hue, h) => (hue + (h >= 350 ? h - 360 : h) - 30 + 360) % 360;

// How much a pixel is flame (0–1): warm, saturated and bright; or the flame's darker
// orange-red edge (deeply saturated, hue 4–40°: pure reds such as the Christmas ribbons stay)
export const flameness = (h, s, v) =>
  Math.max(
    (h <= 62 || h >= 350 ? 1 : 0) * smooth(0.35, 0.6, s) * smooth(0.45, 0.75, v),
    (h >= 4 && h <= 40 ? 1 : 0) * smooth(0.55, 0.8, s) * smooth(0.22, 0.45, v),
  );

/** A box blur, across then down (r pixels each way), as running sums. */
export function blur(m, w, h, r) {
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
export const blur2 = (m, w, h, r) => blur(blur(m, w, h, r), w, h, r);

/** The flame's mask (0–1, soft-edged); for black, its pale hot core counts too. */
export function flameMask(data, w, h, pale) {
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
export function amount(mask, data, cold, i) {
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

/**
 * The rainbow's hue at a pixel of a frame or cover: round the picture's middle, once (red at the
 * top, turning clockwise), so a ring of fire runs through every colour and a book's edges do.
 */
export const rainbowAt = (w, h) => (i) => {
  const a = Math.atan2((i % w) - w / 2, h / 2 - Math.floor(i / w));
  return ((a / (2 * Math.PI)) * 360 + 360) % 360;
};

/** One frame (raw RGBA, w × h) in a colour that is a hue (`hueAt`: the hue at pixel i, for the rainbow). */
export function hueFrame(data, w, h, { hue, sat, rich = 0, hueAt }, cold) {
  const mask = flameMask(data, w, h, false);
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    const k = amount(mask, data, cold, i);
    if (k <= 0.01) continue;
    const [ph, s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    // `rich` (red): the flame's pale heart made deeper, or it reads as pink
    const c = rgb(
      turn(hueAt ? hueAt(i) : hue, ph),
      Math.min(1, (s + (1 - s) * rich) * sat),
      v * (1 - 0.1 * rich),
    );
    for (let j = 0; j < 3; j++) out[i * 4 + j] = Math.round(data[i * 4 + j] * (1 - k) + c[j] * k);
  }
  return out;
}

// Black's look: the outline's white, the core's black, and the dark haze round the flame
export const RIM = [236, 240, 255];
export const INK = [6, 6, 9];
export const HAZE = 0.45;

/**
 * One frame in black: the flame's light turned round, a white outline where it meets the air
 * (`rim`: the outline's colour, for black over a flame colour).
 */
export function blackFrame(data, w, h, cold, rim = RIM) {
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
      const f = mix(INK[j] + rim[j] * smoke, rim[j], glow);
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

/**
 * One frame in black lit in a colour, as the brazier's black flames over a colour are (owner,
 * 2026-12-22: "bright colours mixed with inky black", and still a flame, not spilled ink).
 * The painted fire keeps its own shapes: its brightness is read as heat, so its dim outer
 * flame turns black, its tongues the colour, and its hottest licks pale. Only what the colours
 * change (hueFrame's mask) is touched, so metal and parchment stay as painted.
 */
export function inkyFrame(data, w, h, { hue, sat, hueAt }, cold) {
  const mask = flameMask(data, w, h, false);
  const out = Buffer.from(data);
  let bright = rgb(hue, Math.min(1, sat * 0.95), 1);
  let pale = rgb(hue, sat * 0.3, 1);
  for (let i = 0; i < w * h; i++) {
    const k = amount(mask, data, cold, i);
    if (k <= 0.01) continue;
    const [, s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (hueAt) {
      bright = rgb(hueAt(i), Math.min(1, sat * 0.95), 1);
      pale = rgb(hueAt(i), sat * 0.3, 1);
    }
    // Heat: bright and yellow-white is hottest; deep orange and red, the flame's dim body
    const heat = v * (1 - 0.35 * s);
    const lit = smooth(0.5, 0.74, heat);
    const hot = smooth(0.74, 0.92, heat);
    for (let j = 0; j < 3; j++) {
      const ink = INK[j] + bright[j] * 0.16 * v;
      const f = mix(mix(ink, bright[j], lit), pale[j], hot * 0.75);
      out[i * 4 + j] = Math.max(0, Math.min(255, Math.round(mix(data[i * 4 + j], f, k))));
    }
  }
  return out;
}

// How far down a brazier's picture its rim is (the air above it: whiteFrame)
const AIR = 0.44;

/**
 * One frame in white (owner, 2026-12-23: no yellow left in it, and more of a flame). A hue
 * turned pale left the fire's hot middle its own yellow (too pale to count as fire) and the
 * whole flame one flat cream. Here the middle counts, and the painted fire's heat is read as
 * in inkyFrame: its hottest parts pure white, its cooler body and edges a touch dimmer
 * (`depth`) and warmer (`hue`, `tint`; `cream`: the warmth its hottest parts keep), so the flame keeps its shapes. The fire's orange
 * light on the brazier (what differs from the cold one, and isn't flame) loses part of its
 * colour (`metal`: how much), so it suits a white fire without turning the brazier grey
 * (owner: silver all over "looks dull and grey").
 */
export function whiteFrame(
  data,
  w,
  h,
  cold,
  { hue = 36, tint = 0.13, depth = 0.14, metal = 0.3, cream = 0 } = {},
) {
  const mask = flameMask(data, w, h, true);
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    if (!data[i * 4 + 3]) continue;
    let k = amount(mask, data, cold, i);
    const [ph, s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    // Anything warm in the air above the bowl is fire too: the dark red wisps of a low flame
    // and the orange sparks, too dim to count as flame. (The air: above the rim, where the
    // cold brazier's picture is empty or its grey smoke; its metal spikes have colour.)
    if (cold && i < AIR * h * w && (ph <= 70 || ph >= 330)) {
      const cs = hsv(cold[i * 4], cold[i * 4 + 1], cold[i * 4 + 2])[1];
      if (cold[i * 4 + 3] < 48 || cs < 0.2) k = Math.max(k, smooth(0.08, 0.25, s));
    }
    // The fire's brightest point leans yellow-green (hue just past 62°, flameness' limit),
    // so it was left as painted: a tiny yellow core (owner, 2026-12-23). Anything bright and
    // yellow that the cold brazier doesn't have is fire
    if (cold && k < 1 && ph > 40 && ph <= 85 && v > 0.7 && s > 0.1) {
      const d =
        Math.hypot(
          data[i * 4] - cold[i * 4],
          data[i * 4 + 1] - cold[i * 4 + 1],
          data[i * 4 + 2] - cold[i * 4 + 2],
        ) / 255;
      k = Math.max(k, smooth(0.2, 0.4, d));
    }
    const heat = v * (1 - 0.45 * s);
    // (`depth`: how far the cooler parts dim; much of it and the flame reads as silver, not white)
    const core = smooth(0.35, 0.75, heat);
    const c = rgb(
      hue,
      cream + (tint - cream) * (1 - core),
      Math.min(1, v * (1.04 - depth * (1 - core))),
    );
    // The warm light on metal and stone: its colour taken out where the cold brazier differs
    let lit = 0;
    if (cold && k < 0.99 && (ph <= 62 || ph >= 340) && s > 0.12) {
      const d =
        Math.hypot(
          data[i * 4] - cold[i * 4],
          data[i * 4 + 1] - cold[i * 4 + 1],
          data[i * 4 + 2] - cold[i * 4 + 2],
        ) / 255;
      lit = smooth(0.03, 0.12, d) * metal;
    }
    const g = rgb(hue, tint, v);
    for (let j = 0; j < 3; j++) {
      const base = mix(data[i * 4 + j], g[j], lit);
      out[i * 4 + j] = Math.round(mix(base, c[j], k));
    }
  }
  return out;
}

/**
 * A book cover's fire in white (owner, 2026-12-23), as whiteFrame makes the brazier's but with
 * no cold picture to compare: as a pale hue its dimmer flames were mid-grey (smoke, not
 * fire), the fire's orange glow stayed on the page edges and dark red spots among the flames.
 * The flames are lifted (`lift`: a dim orange flame is still a bright white one), what is
 * warm and close among them loses its colour, and the glow on the pages turns a pale warm
 * white. The parchment and the leather away from the fire stay as painted.
 */
export function whiteCover(data, w, h, { hue = 36, tint = 0.13, lift = 0.55 } = {}) {
  const mask = flameMask(data, w, h, false);
  const near = blur2(mask, w, h, 5);
  const out = Buffer.from(data);
  for (let i = 0; i < w * h; i++) {
    if (!data[i * 4 + 3]) continue;
    const [ph, s, v] = hsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    const warm = ph <= 70 || ph >= 340;
    const k = Math.min(1, mask[i] * 1.3);
    const heat = v * (1 - 0.45 * s);
    const core = smooth(0.35, 0.75, heat);
    const c = rgb(hue, tint * (1 - core), Math.min(1, Math.pow(v, lift) * (0.9 + 0.14 * core)));
    // Among the flames: dark red and brown left between them, as grey as charred leather
    const among = warm ? smooth(0.25, 0.6, near[i]) * smooth(0.3, 0.5, s) * 0.85 : 0;
    // On the pages: the fire's glow (brighter and more coloured than parchment)
    // (and its yellow specks: hue past the warm range)
    const glow =
      ph > 50 && ph <= 90
        ? smooth(0.1, 0.18, s) * smooth(0.6, 0.8, v)
        : warm
          ? smooth(0.24, 0.38, s) * smooth(0.6, 0.8, v)
          : 0;
    const g = rgb(hue, Math.min(s, 0.14), v);
    const t = Math.max(among, glow);
    for (let j = 0; j < 3; j++)
      out[i * 4 + j] = Math.round(mix(mix(data[i * 4 + j], g[j], t), c[j], k));
  }
  return out;
}
