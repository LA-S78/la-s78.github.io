// api/_lantern_sparks.js
// Where the sparks are in a spark round (api/_lantern_round.js; docs/LANTERN-PLAN.md, step
// S2). A round is drawn from a seed: no list of sparks is stored, and the store, the picture
// (api/_lantern_sparkpic.js) and a press all work out the same sparks from it.
//
// A spark is born just above the fire in one of five columns (one per lantern) and rises a
// row every STEP_MS; row 0 is at the lanterns, where it can be caught.

export const COLS = 5;
export const ROWS = 4; // row 0 is the top (the catch row), row ROWS - 1 just above the fire
export const ROUND_STEPS = 15; // 30 seconds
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
export function sparks(seed, steps = ROUND_STEPS) {
  const next = random(seed);
  const out = [];
  for (let born = 0; born < steps - ROWS; born++) {
    if (next() < 0.85) out.push({ col: Math.floor(next() * COLS), born });
  }
  return out;
}

/** The row a spark is in at a step (0 the top), or -1 when it isn't on the grid. */
export const rowAt = (spark, step) => {
  const row = ROWS - 1 - (step - spark.born);
  return row >= 0 && row < ROWS ? row : -1;
};

/**
 * The grid at a step: rows of columns, true where a spark is. `gone`: indexes of sparks
 * caught (they're in a lantern now, no longer drawn).
 */
export function gridAt(seed, step, { steps = ROUND_STEPS, gone = new Set() } = {}) {
  const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
  sparks(seed, steps).forEach((s, i) => {
    const row = rowAt(s, step);
    if (row >= 0 && !gone.has(i)) grid[row][s.col] = true;
  });
  return grid;
}

/**
 * The spark a lantern catches when pressed at a step: the one in that column's top row at
 * that step or the one before (an edit may reach the presser a moment late). Its index, or -1.
 */
export function sparkInReach(seed, step, col, { steps = ROUND_STEPS } = {}) {
  const list = sparks(seed, steps);
  for (const at of [step, step - 1]) {
    const i = list.findIndex((s) => s.col === col && rowAt(s, at) === 0);
    if (at >= 0 && i >= 0) return i;
  }
  return -1;
}

/** The step showing at a time (-1 before the start, `steps` when over). */
export function stepAt(start, now, steps = ROUND_STEPS) {
  if (!start || now < start) return -1;
  return Math.min(steps, Math.floor((now - start) / STEP_MS));
}
