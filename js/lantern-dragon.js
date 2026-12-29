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

/** Seconds: how long it's shown awake, how long the ride takes, and coins to a pocket. */
export const AWAKE = 4.5;
export const RIDE = 3.9;
export const POCKET = 0.75;

const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
export { smooth };

/** The way off, `u` 0–1: up past the fire, then out over the wall: { x, y }. */
export function flightAt(u) {
  const p = [
    [340, 760],
    [470, 330],
    [900, 170],
    [1740, 150],
  ];
  const v = 1 - u;
  const at = (j) =>
    v ** 3 * p[0][j] + 3 * v * v * u * p[1][j] + 3 * v * u * u * p[2][j] + u ** 3 * p[3][j];
  return { x: at(0), y: at(1) };
}
/** The ride, `t` seconds in: { x, y, size, turn (degrees), show (0–1), u }, or null once it's gone. */
export function rideAt(t) {
  if (t < 0 || t >= RIDE) return null;
  const s = t / RIDE;
  const u = s * 0.55 + s * s * 0.45; // (it gathers speed)
  const a = flightAt(u);
  const b = flightAt(Math.min(1, u + 0.02));
  const up = -(Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return {
    x: a.x,
    y: a.y + Math.sin(t * 11) * 7,
    size: 0.62 + 0.5 * smooth(0, 0.45, u),
    flap: 1 + 0.035 * Math.sin(t * 11),
    turn: -Math.max(-6, Math.min(24, up)) * 0.75,
    show: smooth(0, 0.2, t),
    u,
  };
}
/** Breathing: how much taller it is above its gold, `t` seconds in, slow asleep. */
export const breathAt = (stage, t) =>
  (stage < 2 ? 0.022 : 0.012) * Math.sin(t * (stage < 2 ? 1.9 : 4));
/** A start as an eye opens, or as it wakes: how far to the side, `t` seconds after. */
export const startleAt = (awake, t) =>
  t < 0 ? 0 : Math.sin(t * 45) * (awake ? 8 : 3.5) * Math.max(0, 1 - t / (awake ? 0.9 : 0.4));
