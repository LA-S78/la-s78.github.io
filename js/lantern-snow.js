// js/lantern-snow.js
// The snowball fight (an event, api/_lantern_events.js 'imps'): where each frost imp stands and how
// it moves, in the scene's own units (1400 × 1050). The page (js/lantern.js drawImps) and
// Discord's picture (api/_lantern_eventpic.js) both draw from here, so they show the same scene.
// The imps are the owner's art, by Gemini, with their hats tinted: one sheet
// (images/lantern/events/imps.webp), a column an imp and a row a pose (ready, hit, running).

/** The imps, left to right as they stand and as their buttons are, by their hats' colour. */
export const IMPS = [
  { id: 'red', rgb: [225, 62, 56], x: 292, y: 902, w: 250, side: -1 },
  { id: 'blue', rgb: [66, 140, 235], x: 366, y: 812, w: 198, side: -1 },
  { id: 'green', rgb: [66, 180, 90], x: 424, y: 988, w: 278, side: -1 },
  { id: 'gold', rgb: [245, 180, 60], x: 1046, y: 822, w: 200, side: 1 },
  { id: 'purple', rgb: [170, 95, 225], x: 1106, y: 944, w: 264, side: 1 },
];
/** The sheet's cells, and how far down one the feet are. */
export const IMP_W = 240;
export const IMP_H = 256;
const FEET = 0.955;
export const READY = 0;
export const HIT = 1;
export const RUN = 2;

/** Seconds: a snowball's flight, how long a hit imp reels, its way off, the gap between the
 *  leftovers' throws, and a leftover's windup before its snowball leaves. */
export const FLIGHT = 0.5;
export const REEL = 0.5;
export const LEAVE = 1.5;
const GAP = 0.35;
const WINDUP = 0.3;
/** Where the leftovers' snowballs land: the top of the fire. */
export const FLAME = { x: 700, y: 440 };

/** Back to front, so a nearer imp is drawn over one behind it. */
export const DEEP = IMPS.map((_, i) => i).sort((a, b) => IMPS[a].y - IMPS[b].y);

/** An imp's box in the scene for its feet at (x, y): { x, y, w, h }. */
export function boxOf(imp, x = imp.x, y = imp.y) {
  const h = (imp.w * IMP_H) / IMP_W;
  return { x: x - imp.w / 2, y: y - h * FEET, w: imp.w, h };
}
/** The middle of its head, where a snowball lands. */
export const headOf = (imp) => ({ x: imp.x, y: imp.y - ((imp.w * IMP_H) / IMP_W) * 0.62 });

/** Standing ready, `t` seconds in: a small hop, each at its own moment. */
export const hopAt = (i, t) => -Math.abs(Math.sin(t * 3.1 + i * 1.7)) * 7;

/** Reeling from a hit, `t` seconds after it: { pose, dx, dy }, or null once it's over. */
export function reelAt(imp, t) {
  if (t < 0 || t >= REEL) return null;
  return {
    pose: HIT,
    dx: imp.side * 14 * Math.min(1, t / 0.2),
    dy: -Math.abs(Math.sin(t * 7)) * 12,
  };
}
/** Running off, `t` seconds in: { pose, dx, dy, turn (degrees) }, or null once it's gone. */
export function leaveAt(imp, t) {
  if (t < 0) return { pose: READY, dx: 0, dy: 0, turn: 0 };
  if (t >= LEAVE) return null;
  return {
    pose: RUN,
    dx: imp.side * (14 + t * 330 + t * t * 220),
    dy: -Math.abs(Math.sin(t * 13)) * 16,
    turn: Math.sin(t * 13) * 4,
  };
}
/** A snowball on its way from `a` to `b`, `u` 0–1: { x, y }. */
export const ballAt = (a, b, u, arc = 170) => ({
  x: a.x + (b.x - a.x) * u,
  y: a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * arc,
});

/**
 * The end, for the imps nobody sent off (`left`, their places): each throws at the fire in turn,
 * then runs. { throws: [{ i, at (the windup), go (the snowball leaves), hit, run }], end }.
 */
export function lastThrows(left) {
  const throws = left.map((i, n) => {
    const at = n * GAP;
    const go = at + WINDUP;
    return { i, at, go, hit: go + FLIGHT, run: go + FLIGHT + 0.25 };
  });
  return { throws, end: throws.length ? throws.at(-1).run + LEAVE : 0 };
}
/** How far it leans to throw, `t` seconds from its windup (degrees, towards the fire). */
export function leanAt(imp, t) {
  const s = (a, b) => {
    const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  return (
    -imp.side * (14 * s(WINDUP - 0.05, WINDUP + 0.08) - 8 * s(0, WINDUP - 0.05)) * (1 - s(0.6, 0.8))
  );
}
