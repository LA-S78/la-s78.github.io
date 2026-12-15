// api/_lantern_sparks.js
// The spark round's layout test (owner, 2026-12-15; docs/LANTERN-PLAN.md, "Spark round").
// A Steward runs /lantern action:sparktest: a message in Discord's newer layout (Components
// V2), so the lantern buttons can sit ABOVE the picture, with sparks rising from the brazier
// towards them. Three spacings of the same grid, each under its own row of 5 lanterns, to
// see on phones and computers which lines the columns up with the buttons best.
//
//   - ▶ Run (Stewards): the sparks rise one row every 2 seconds for 12 steps, edited in place
//     after the answer (as the real round would), to try the speed and Discord's edits.
//   - 🏮 (anyone): says privately whether a spark was in that column's top row then. No
//     store: the round is drawn from a seed and its start time, both carried in the buttons.
//
// Only a test: nothing is saved and nothing is won. The real round replaces it.

export const COLS = 5;
export const ROWS = 4; // row 0 is the top (the catch row), row ROWS - 1 just above the brazier
export const STEPS = 12;
export const STEP_MS = 2000;
const SPARK = '✨';
const EMPTY = '⬛';
const LANTERN = '🏮';
export const COMPONENTS_V2 = 1 << 15; // Discord's IS_COMPONENTS_V2 message flag

// The spacings tried: between cells (in em spaces, U+2003, about a letter M wide), and the
// same space before the first cell. A zero-width space starts each line so Discord keeps it.
const EM = ' ';
const EN = ' ';
export const VARIANTS = {
  a: { name: 'A', gap: EM + EM, lead: EN },
  b: { name: 'B', gap: EM + EM + EN, lead: EN + EN },
  c: { name: 'C', gap: EM + EM + EM, lead: EM },
};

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
export function sparks(seed, steps = STEPS) {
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
export function gridAt(seed, step, { steps = STEPS, gone = new Set() } = {}) {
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
export function sparkInReach(seed, step, col, { steps = STEPS } = {}) {
  const list = sparks(seed, steps);
  for (const at of [step, step - 1]) {
    const i = list.findIndex((s) => s.col === col && rowAt(s, at) === 0);
    if (at >= 0 && i >= 0) return i;
  }
  return -1;
}

/** The step showing at a time (-1 before the start, `steps` when over). */
export function stepAt(start, now, steps = STEPS) {
  if (!start || now < start) return -1;
  return Math.min(steps, Math.floor((now - start) / STEP_MS));
}

export function gridText(grid, v) {
  const line = (cells) => '​' + v.lead + cells.join(v.gap);
  const rows = grid.map((r) => line(r.map((on) => (on ? SPARK : EMPTY))));
  const fire = Array(COLS).fill('➖');
  fire[Math.floor(COLS / 2)] = '🔥';
  return [...rows, line(fire)].join('\n');
}

const lanterns = (key, seed, start) => ({
  type: 1,
  components: Array.from({ length: COLS }, (_, col) => ({
    type: 2,
    style: 2,
    custom_id: `lantern:spark:${key}:${col}:${seed}:${start}`,
    emoji: { name: LANTERN },
  })),
});

/**
 * The test message (Components V2: no content or embeds, only components).
 * @param {{seed?: number, start?: number, step?: number, header: string, run: string}} p
 *   step -1: before a run (no sparks); 0…STEPS-1 running; STEPS: over
 */
export function sparkMessage({ seed = 0, start = 0, step = -1, header, run }) {
  const grid = step >= 0 && step < STEPS ? gridAt(seed, step) : gridAt(0, -99); // empty when not running
  const parts = [{ type: 10, content: header }];
  for (const [key, v] of Object.entries(VARIANTS)) {
    parts.push(
      { type: 14, divider: true, spacing: 1 },
      { type: 10, content: `**${v.name}**` },
      lanterns(key, seed, start),
      { type: 10, content: gridText(grid, v) },
    );
  }
  const running = step >= 0 && step < STEPS;
  parts.push(
    { type: 14, divider: true, spacing: 1 },
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 3,
          custom_id: 'lantern:sparkgo',
          label: run,
          emoji: { name: '▶️' },
          disabled: running,
        },
      ],
    },
  );
  return {
    flags: COMPONENTS_V2,
    components: [{ type: 17, accent_color: 0xf0812a, components: parts }],
  };
}

/**
 * Was a spark in this column's top row when the lantern was pressed? The step on screen, and
 * the one before (Discord's edit may reach the presser a moment late).
 * @returns {'early'|'over'|'caught'|'missed'}
 */
export function catchAt(seed, start, col, now) {
  const step = stepAt(start, now);
  if (step < 0 || !start) return 'early';
  if (step >= STEPS) return 'over';
  return sparkInReach(seed, step, col) >= 0 ? 'caught' : 'missed';
}
