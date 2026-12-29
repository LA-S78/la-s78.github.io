// js/lantern-dragon.js
// The sleeping dragon (an event, api/_lantern_events.js 'dragon'): where it lies and how it moves, in the
// scene's own units (1400 × 1050). The page (js/lantern.js drawDragon) and Discord's picture
// (api/_lantern_eventpic.js) both draw from here. The dragon, its gold, and Kek riding it are the
// owner's art, by Gemini (images/lantern/events/dragon-*.webp, hoard.webp).

/** The dragon's picture (0 asleep, 1 one eye open, 2 both, 3 awake; the gold alone is the same size). */
export const DRAGON = { w: 520, h: (520 * 655) / 920, x: 95, y: 1046 };
/** Where its left edge is when only the scene's middle square is shown (Discord), or no scene. */
export const DRAGON_NEAR = 186;
/** Kek on it, in flight; and where they are in Discord's still picture. */
export const RIDER = { w: 470, h: (470 * 492) / 721 };
export const RIDER_STILL = { x: 955, y: 215 };

/** Seconds: how long it's shown awake, how long the ride takes (the last coins land RIDE_AFTER later), and coins to a pocket. */
export const AWAKE = 4.5;
export const RIDE = 5;
export const RIDE_AFTER = 1.6;
export const POCKET = 0.75;

const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
export { smooth };

/**
 * The ride (owner, 2026-12-29: "The flying is passable but not great"): off the gold with hard
 * beats, a glide over the fire with the axe in the air, then away, nearer and faster. Each row:
 * seconds, x, y, size, lean in degrees (up is less than 0).
 */
const WAY = [
  [0, 350, 775, 0.98, 2],
  [0.45, 348, 758, 1, -3],
  [1.3, 410, 490, 1, -15],
  [2.2, 590, 310, 1, -10],
  [3, 810, 270, 1.04, 3],
  [3.7, 1030, 335, 1.12, 7],
  [4.35, 1340, 275, 1.24, -9],
  [RIDE, 1860, 80, 1.42, -16],
];
/** Where the row's column `c` is at `t`: smooth through every row. */
function along(t, c) {
  const i = Math.max(
    1,
    Math.min(
      WAY.length - 1,
      WAY.findIndex((r) => r[0] >= t),
    ),
  );
  const [a, b] = [WAY[i - 1], WAY[i]];
  const slope = (k) => {
    const [p, n] = [WAY[Math.max(0, k - 1)], WAY[Math.min(WAY.length - 1, k + 1)]];
    return k ? (n[c] - p[c]) / (n[0] - p[0]) : 0;
  };
  const d = b[0] - a[0];
  const u = Math.min(1, Math.max(0, (t - a[0]) / d));
  const [u2, u3] = [u * u, u * u * u];
  return (
    (2 * u3 - 3 * u2 + 1) * a[c] +
    (u3 - 2 * u2 + u) * d * slope(i - 1) +
    (3 * u2 - 2 * u3) * b[c] +
    (u3 - u2) * d * slope(i)
  );
}
/** How much it glides (0–1), over the fire. */
const glideAt = (t) => smooth(2, 2.6, t) * (1 - smooth(3.3, 3.8, t));
/** The wings' beat so far, in radians: slower in the glide. */
function beatAt(t) {
  let beat = 0;
  for (let at = 0; at < t; at += 0.05) beat += Math.min(0.05, t - at) * (12.5 - 6 * glideAt(at));
  return beat;
}
/** The ride, `t` seconds in: { x, y, size, turn (degrees), show (0–1), beat, reach (0–1), axe }, or null
 * once it's gone. `reach`: how far the wings go; `axe`: degrees. */
export function rideAt(t) {
  if (t < 0 || t >= RIDE) return null;
  const beat = beatAt(t);
  const glide = glideAt(t);
  const reach = smooth(0, 0.3, t) * (1 - 0.6 * glide);
  return {
    x: along(t, 1),
    // (each beat lifts it, a moment after the wings come down)
    y: along(t, 2) + 13 * reach * Math.cos(beat - 0.4),
    size: along(t, 3),
    turn: along(t, 4),
    show: smooth(0, 0.18, t),
    beat,
    reach,
    axe: 6 * Math.sin(t * 5) * (0.35 + glide),
  };
}

/**
 * Kek on the dragon in parts that move (dragon-ride.webp, cut from the owner's picture, 721 × 492,
 * without the coins painted under it): each part's place in the sheet, then in the picture.
 */
const PARTS = {
  body: [0, 0, 395, 430, 187, 11],
  far: [435, 0, 222, 134, 499, 117],
  arm: [435, 140, 141, 174, 448, 0],
  near: [0, 433, 350, 191, 0, 113],
  tail: [354, 433, 179, 89, 38, 267],
};
const WHOLE = { w: 721, h: 492 };
/** A part bent like a wing: held at `root` (x), its far end moved up or down by `lift(0–1)`. */
function bent(g, sheet, [sx, sy, w, h, x, y], root, lift, squeeze = 0) {
  const end = Math.abs(x - root) > Math.abs(x + w - root) ? x : x + w;
  const out = (at) => Math.max(0, (at - root) / (end - root));
  const goes = (at) => root + (at - root) * (1 - squeeze * out(at));
  const N = 24;
  for (let i = 0; i < N; i++) {
    const [a, b] = [x + (w * i) / N, x + (w * (i + 1)) / N];
    const [ax, bx] = [goes(a), goes(b)];
    const [ay, by] = [lift(out(a)), lift(out(b))];
    g.save();
    g.transform((bx - ax) / (b - a), (by - ay) / (b - a), 0, 1, ax, y + ay);
    // (a little over the next strip, so no line shows between them)
    const more = i < N - 1 ? 0.7 : 0;
    g.drawImage(sheet, sx + a - x, sy, b - a + more, h, 0, 0, b - a + more, h);
    g.restore();
  }
}
/** Kek riding, `r` from rideAt, drawn from the sheet of parts. */
export function paintRider(g, sheet, r) {
  const k = (RIDER.w / WHOLE.w) * r.size;
  g.save();
  g.globalAlpha = r.show;
  g.translate(r.x, r.y);
  g.rotate((r.turn * Math.PI) / 180);
  g.scale(k, k);
  g.translate(-WHOLE.w / 2, -WHOLE.h * 0.45);
  // The tips follow the arm a moment later; down goes further than up, and reaches less far out
  const wing = (far) => (out) => {
    const s = Math.sin(r.beat - 1.1 * out);
    return out ** 1.5 * r.reach * far * (s > 0 ? 190 : 100) * s;
  };
  const down = 0.05 + 0.09 * r.reach * Math.max(0, Math.sin(r.beat - 0.8));
  const plain = ([sx, sy, w, h, x, y]) => g.drawImage(sheet, sx, sy, w, h, x, y, w, h);
  bent(g, sheet, PARTS.far, 505, wing(0.8), down);
  bent(g, sheet, PARTS.tail, 217, (out) => out ** 1.6 * 24 * Math.sin(r.beat * 0.5 - 2 * out));
  plain(PARTS.body);
  g.save();
  g.translate(463, 146);
  g.rotate((r.axe * Math.PI) / 180);
  g.translate(-463, -146);
  plain(PARTS.arm);
  g.restore();
  bent(g, sheet, PARTS.near, 346, wing(1), down);
  g.restore();
}

/** Coins it lets fall on its way: how many, and each one's { x, y, turn, show } `t` seconds in, or null. */
export const DROPS = 34;
const FLOOR = 1000;
export function dropAt(j, t) {
  const from = 0.35 + (j / DROPS) * 3.9 + 0.06 * Math.sin(j * 7);
  const age = t - from;
  const r = age > 0 && rideAt(from);
  if (!r) return null;
  const next = rideAt(from + 0.05) || r;
  const along = ((next.x - r.x) / 0.05) * 0.35;
  const start = r.y + 85 * r.size;
  const ground = FLOOR + 34 * Math.sin(j * 5);
  const G = 1500;
  const v = -60 - 90 * Math.abs(Math.sin(j * 3));
  const lands = (-v + Math.sqrt(v * v + 2 * G * Math.max(0, ground - start))) / G;
  const x = r.x + 80 * Math.sin(j * 11) * r.size;
  if (age < lands)
    return {
      x: x + along * age,
      y: start + v * age + (G * age * age) / 2,
      turn: age * 9 + j,
      show: 1,
    };
  // One small bounce, then it lies there and fades
  const rest = age - lands;
  const hop = 0.32;
  const up = rest < hop ? 46 * 4 * (rest / hop) * (1 - rest / hop) : 0;
  const show = 1 - smooth(0.7, 1.2, rest);
  const far = along * lands + along * 0.4 * Math.min(rest, hop);
  return show > 0
    ? { x: x + far, y: ground - up, turn: rest < hop ? rest * 14 + j : 1.1, show }
    : null;
}

/** Breathing: how much taller it is above its gold, `t` seconds in, slow asleep. */
export const breathAt = (stage, t) =>
  (stage < 2 ? 0.022 : 0.012) * Math.sin(t * (stage < 2 ? 1.9 : 4));
/** A start as an eye opens, or as it wakes: how far to the side, `t` seconds after. */
export const startleAt = (awake, t) =>
  t < 0 ? 0 : Math.sin(t * 45) * (awake ? 8 : 3.5) * Math.max(0, 1 - t / (awake ? 0.9 : 0.4));
