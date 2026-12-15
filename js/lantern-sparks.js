// js/lantern-sparks.js
// Where a spark round's sparks are, for the page (step S4b; js/lantern.js). The same sums as
// the server's api/_lantern_sparks.js, which the page can't load: a round is drawn from its
// seed, so the page, the Discord picture and a press all agree on where each spark is. Change
// both together (the Lantern tests check they give the same sparks).

export const COLS = 5;
export const ROWS = 4; // row 0 is the top (the catch row), row ROWS - 1 just above the fire
export const STEP_MS = 2000;

/** A small repeatable random series (mulberry32), so a seed always gives the same round. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The round's sparks: [{ col, born }], one most steps, none in the last few (all fly off). */
export function sparks(seed, steps) {
  const next = random(seed);
  const out = [];
  for (let born = 0; born < steps - ROWS; born++) {
    if (next() < 0.85) out.push({ col: Math.floor(next() * COLS), born });
  }
  return out;
}
