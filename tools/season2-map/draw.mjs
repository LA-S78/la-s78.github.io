// Draws Season 2's map (_includes/map-s2.svg) from its list of squares (_data/cities_s2.yml).
// Season 2's map is a grid, so unlike Season 1's hand-drawn map it is drawn from the data,
// to scale: one map unit is one game tile (owner, 2026-12-13). Tiles run 1-999 on both axes;
// most squares are 75 tiles across, the Royal City's row and column are 100 (its square is
// 451-550 both ways), and the last square of each axis is 74 (926-999). So a game position
// is a plain shift on the map, no warp (Season 1 needs js/map-coords.js):
//   map x = game X - 0.5, map y = 999.5 - game Y (game Y runs bottom to top).
// The squares go in the groups js/map.js reads (one per level colour, like Season 1's), with
// the same rust texture and edge shading.
//
//   node tools/season2-map/draw.mjs          writes the picture
//   node tools/season2-map/draw.mjs --check  fails if the picture is out of date
//
// The build runs the check (_scripts/build.rb), so a change to the list needs this run again.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as loadYaml } from 'js-yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = path.join(ROOT, '_data/cities_s2.yml');
const OUT = path.join(ROOT, '_includes/map-s2.svg');

export const SIZE = 13;
/** The game tiles each column (and row) covers, 1-based: [first, last]. */
export const SPANS = (() => {
  const out = [];
  let first = 1;
  for (let i = 1; i <= SIZE; i++) {
    const width = i === 7 ? 100 : 75;
    const last = Math.min(999, first + width - 1);
    out.push([first, last]);
    first = last + 1;
  }
  return out;
})();
const W = 999;
// The level groups, in drawing order (js/map.js COLOR_TO_LEVEL_MAP)
const GROUPS = ['green', 'yellow', 'orange', 'purple', 'blue', 'red', 'gold'];

/** A square's box in map units (row 1 is the bottom row). */
export function box(sq) {
  const [x1, x2] = SPANS[sq.col - 1];
  const [y1, y2] = SPANS[sq.row - 1];
  return { x: x1 - 1, y: 999 - y2, w: x2 - x1 + 1, h: y2 - y1 + 1 };
}

export function draw(squares) {
  const groups = GROUPS.map((group) => {
    const paths = Object.entries(squares)
      .filter(([, sq]) => sq.group === group)
      .map(([id, sq]) => {
        const { x, y, w, h } = box(sq);
        return `      <path id="${id}" d="M ${x} ${y} h ${w} v ${h} h -${w} z" />`;
      });
    return `    <g id="${group}" data-label="${group}">\n${paths.join('\n')}\n    </g>`;
  });

  // Thin lines between squares, a heavier one around each level's ring
  const lines = [];
  for (let i = 1; i < SIZE; i++) {
    const x = SPANS[i][0] - 1; // between column i and i + 1
    const y = 999 - SPANS[i - 1][1]; // between row i and i + 1
    lines.push(`M ${x} 0 V ${W}`, `M 0 ${y} H ${W}`);
  }
  const rings = [];
  for (let k = 1; k <= 6; k++) {
    const lo = SPANS[k][0] - 1;
    const hi = SPANS[SIZE - 1 - k][1];
    rings.push(`M ${lo} ${999 - hi} H ${hi} V ${999 - lo} H ${lo} z`);
  }
  // Excavate Strongholds: a dashed square inside
  const holds = Object.values(squares)
    .filter((sq) => sq.type === 'Excavate Stronghold')
    .map((sq) => {
      const { x, y, w, h } = box(sq);
      return `M ${x + 11} ${y + 11} h ${w - 22} v ${h - 22} h -${w - 22} z`;
    });

  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Season 2's map. Written by tools/season2-map/draw.mjs from _data/cities_s2.yml: don't edit. -->
<svg
   version="1.1"
   id="svg-s2"
   data-season="2"
   width="${W}"
   height="${W}"
   viewBox="0 0 ${W} ${W}"
   xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="normal-pattern" patternUnits="userSpaceOnUse" width="${W}" height="${W}">
      <image href="/images/rust.jpg" width="${W}" height="${W}" preserveAspectRatio="xMidYMid slice" />
    </pattern>
    <filter id="territory-vignette" filterUnits="objectBoundingBox">
      <feGaussianBlur in="SourceAlpha" stdDeviation="12" result="blur" />
      <feComponentTransfer in="blur" result="invertedBlur">
        <feFuncA type="linear" slope="-1" intercept="1" />
      </feComponentTransfer>
      <feFlood flood-color="#000000" flood-opacity="0.6" result="shadowColor" />
      <feComposite in="shadowColor" in2="invertedBlur" operator="in" result="vignette" />
      <feComposite in="vignette" in2="SourceAlpha" operator="in" result="innerVignette" />
      <feComposite in="innerVignette" in2="SourceGraphic" operator="over" />
    </filter>
  </defs>
  <g id="layer1">
${groups.join('\n')}
  </g>
  <rect x="0" y="0" width="${W}" height="${W}" fill="url(#normal-pattern)" class="normal-texture-overlay" />
  <g id="map-strokes" style="fill:none; pointer-events:none;">
    <path class="s2-grid" d="${lines.join(' ')}" style="stroke:#000; stroke-opacity:0.45; stroke-width:1.5;" />
    <path class="s2-strongholds" d="${holds.join(' ')}" style="stroke:#000; stroke-opacity:0.4; stroke-width:3; stroke-dasharray:8 5;" />
    <path class="s2-rings" d="${rings.join(' ')}" style="stroke:#000; stroke-opacity:0.75; stroke-width:4;" />
    <rect x="0" y="0" width="${W}" height="${W}" style="stroke:#000; stroke-opacity:0.75; stroke-width:6;" />
  </g>
</svg>
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const squares = loadYaml(fs.readFileSync(DATA, 'utf8'));
  const svg = draw(squares);
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (now !== svg) {
      console.error('_includes/map-s2.svg is out of date: run node tools/season2-map/draw.mjs');
      process.exit(1);
    }
    console.log('_includes/map-s2.svg is up to date');
  } else {
    fs.writeFileSync(OUT, svg);
    console.log(`Wrote _includes/map-s2.svg (${Object.keys(squares).length} squares)`);
  }
}
