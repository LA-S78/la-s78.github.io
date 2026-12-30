// js/lantern-fireworks.js
// New Year's fireworks (an event, api/_lantern_events.js 'works'): where each rocket stands in
// the snow, how it flies and what it bursts into. The page (js/lantern.js drawWorks) and
// Discord's picture (api/_lantern_eventpic.js) both draw from here, so they show the same sky.
//
// Places are in the scene's own units, 1400 × 1050; times in seconds from the launch. Each
// colour has a burst of its own shape, so they can be told apart without the colours.

/** The colours, in their buttons' order (WORKS_COLOURS, api/_lantern_events.js). */
export const WORKS_RGB = {
  gold: [255, 196, 70],
  red: [255, 72, 60],
  blue: [70, 160, 255],
  green: [80, 225, 110],
  purple: [205, 95, 255],
};
const COLOURS = Object.keys(WORKS_RGB);
export const SCENE_W = 1400;
export const SCENE_H = 1050;
/** A standing rocket's height, and how much of its picture shows (its foot is in the snow). */
export const ROCKET_H = 163;
export const ROCKET_SHOWN = 0.948;

// Where they stand (their feet), either side of the fire in turn, and where each one bursts
const STANDS = [
  [300, 850],
  [1090, 850],
  [235, 868],
  [1155, 866],
  [362, 872],
  [1030, 880],
  [270, 905],
  [1120, 905],
  [338, 930],
  [1066, 935],
  [205, 838],
  [1186, 842],
  [330, 832],
  [1052, 836],
  [262, 826],
  [1128, 828],
  [306, 896],
  [1090, 896],
];
const AIMS = [
  [330, 230],
  [1000, 210],
  [560, 200],
  [840, 270],
  [215, 250],
  [1190, 230],
  [430, 300],
  [930, 180],
  [650, 220],
  [760, 190],
];
const FINALE = [
  [0, 290, 250, 1.1],
  [0.2, 1110, 250, 1.1],
  [0.5, 700, 230, 1.55],
  [0.95, 450, 190, 1],
  [1.1, 950, 190, 1],
];
const UP = 0.85; // a rocket's flight
const FUSE = 0.5; // its sparks before it goes

/** A repeatable random series (mulberry32), so a burst is the same in every frame. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The rockets standing: `list` is each one's colour, by its place in the order (0–4). */
export const standing = (list) =>
  list.slice(0, STANDS.length).map((c, i) => ({ c, x: STANDS[i][0], y: STANDS[i][1] }));

/**
 * The show: { rockets: [{ c, x, y, go, tx, ty }], bursts: [{ c, at, x, y, s, seed }], finale (when
 * the favourites fill the sky), end }.
 */
export function show(list, faves) {
  const all = standing(list);
  const gap = Math.min(0.42, 4.2 / Math.max(1, all.length));
  const rockets = all.map((r, i) => {
    const [tx, ty] = AIMS[i % AIMS.length];
    return { ...r, go: FUSE + i * gap, tx: tx + (i >= AIMS.length ? 55 : 0), ty };
  });
  const bursts = rockets.map((r, i) => ({
    c: r.c,
    at: r.go + UP,
    x: r.tx,
    y: r.ty,
    s: 1,
    seed: i,
  }));
  const finale = FUSE + Math.max(0, all.length - 1) * gap + UP + 1.2;
  FINALE.forEach(([at, x, y, s], i) => {
    if (faves.length)
      bursts.push({ c: faves[i % faves.length], at: finale + at, x, y, s, seed: 40 + i });
  });
  return { rockets, bursts, finale, end: finale + 3.4 };
}

/** A rocket at `t`: { x, y (its foot), turn (degrees), size, up (0–1; 0: standing) }, or null once it has burst. */
export function rocketAt(r, t) {
  const u = (t - r.go) / UP;
  if (u >= 1) return null;
  if (u <= 0) return { x: r.x, y: r.y, turn: 0, size: 1, up: 0 };
  return {
    x: r.x + (r.tx - r.x) * u ** 1.5,
    y: r.y + (r.ty + 30 - r.y) * (1 - (1 - u) ** 1.35),
    turn: (Math.atan2((r.tx - r.x) * 0.8, 700) * 180) / Math.PI,
    size: 1 - 0.55 * u,
    up: u,
  };
}

/** Where a burst's spark `j` of `m` goes, from its middle (about 1 at the farthest). */
function shape(id, j, m, rand) {
  const a = (2 * Math.PI * j) / m;
  if (id === 'gold') {
    // A weeping willow
    const [p, q] = [0.35 + 0.65 * rand(), 0.35 + 0.65 * rand()];
    return [Math.cos(a) * p, Math.sin(a) * q - 0.25];
  }
  if (id === 'red') {
    // A heart
    return [
      (16 * Math.sin(a) ** 3) / 17,
      -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17,
    ];
  }
  if (id === 'green') {
    // A star, along its ten edges
    const at = (z) => {
      const r = z % 2 ? 0.42 : 1;
      return [Math.sin((z * Math.PI) / 5) * r, -Math.cos((z * Math.PI) / 5) * r];
    };
    const k = (j / m) * 10;
    const e = Math.floor(k);
    const [p, q] = [at(e), at(e + 1)];
    return [p[0] + (q[0] - p[0]) * (k - e), p[1] + (q[1] - p[1]) * (k - e)];
  }
  // Blue: a ball in a ring; purple: rings within rings
  const r = id === 'blue' ? (j % 2 ? 1 : 0.45 * Math.sqrt(rand())) : [1, 0.62, 0.3][j % 3];
  return [Math.cos(a) * r, Math.sin(a) * r];
}

const flown = (v) => 1 - Math.exp(-3.4 * Math.max(0, v));
const smooth = (from, to, x) => {
  const k = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
};
const shapes = new Map();
const LEVELS = 5; // a spark's brightness, in steps, so many are drawn in one stroke

/**
 * A burst at `t`, or null before and after: { rgb, x, y, light (0–1: how much it lights the sky),
 * flash (the first moment's white ball: its radius), lines: [{ a (0–1), w, d: [[x1, y1, x2,
 * y2], …] }], heads: [{ a, r, d: [[x, y], …] }] }.
 */
export function burstAt(b, t) {
  const id = COLOURS[b.c];
  const u = t - b.at;
  const life = id === 'gold' ? 2.3 : 1.75;
  if (u < 0 || u >= life) return null;
  const m = id === 'blue' || id === 'purple' ? 108 : 80;
  const key = `${id}:${b.seed}`;
  if (!shapes.has(key)) {
    const rand = random(b.seed + 7);
    shapes.set(
      key,
      Array.from({ length: m }, (_, j) => shape(id, j, m, rand)),
    );
  }
  const size = 205 * b.s;
  const fade = 1 - smooth(life * 0.45, life, u);
  const drop = (id === 'gold' ? 150 : 46) * 0.42;
  const tail = id === 'gold' ? 0.36 : 0.24;
  const lines = Array.from({ length: LEVELS }, (_, i) => ({ a: (i + 1) / LEVELS, w: 3, d: [] }));
  const heads = Array.from({ length: LEVELS }, (_, i) => ({
    a: (i + 1) / LEVELS,
    r: 0.8 + 2.4 * fade,
    d: [],
  }));
  shapes.get(key).forEach(([vx, vy], j) => {
    const glint = fade * (0.65 + 0.35 * Math.sin(u * 22 + j * 2.4));
    const at = (v) => [
      b.x + vx * size * flown(v),
      b.y + vy * size * flown(v) + drop * Math.max(0, v) ** 2,
    ];
    let from = at(u);
    const level = Math.ceil(glint * LEVELS) - 1;
    if (level < 0) return;
    heads[level].d.push(from);
    for (let h = 1; h < 4; h++) {
      const to = at(u - (tail * h) / 3);
      const k = Math.ceil(Math.min(1, glint * (1 - h / 4) * 1.7) * LEVELS) - 1;
      if (k >= 0) lines[k].d.push([...from, ...to]);
      from = to;
    }
  });
  return {
    rgb: WORKS_RGB[id],
    x: b.x,
    y: b.y,
    r: size,
    light: Math.max(0, 1 - u) * b.s,
    flash: u < 0.16 ? 20 * b.s * (1 - u / 0.16) + 2 : 0,
    lines: lines.filter((l) => l.d.length),
    heads: heads.filter((l) => l.d.length),
  };
}

/** A rocket's sparks at `t`: the fuse's, then its trail: [{ x, y, r, a }] and rays [[x1, y1, x2, y2]]. */
export function trailAt(r, t) {
  const u = t - r.go;
  if (u < -FUSE || u > UP + 0.25) return null;
  const rand = random(Math.floor(t * 24) * 31 + r.x);
  const dots = [];
  let [x, y] = [r.x - 24, r.y - 50];
  const left = u < UP ? 1 : 1 - (u - UP) / 0.25;
  if (u >= 0) {
    const now = rocketAt(r, Math.min(t, r.go + UP - 0.001));
    [x, y] = [now.x, now.y];
    for (let h = 0; h < 18; h++) {
      const v = u - h * 0.017;
      if (v > UP || v < 0) continue;
      const p = rocketAt(r, r.go + Math.min(v, UP - 0.001));
      const k = 1 - h / 18;
      dots.push({
        x: p.x + (rand() * 2 - 1) * h * 0.35,
        y: p.y,
        r: Math.max(1.2, 5 * k),
        a: left * k,
      });
    }
  }
  const rays = Array.from({ length: 9 }, () => {
    const g = rand() * 6.3;
    const z = (5 + rand() * 15) * left;
    return [x, y, x + Math.cos(g) * z, y + Math.sin(g) * z];
  });
  return { dots, rays, a: left };
}
