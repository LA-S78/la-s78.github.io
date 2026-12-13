// Draws Season 2's map (_includes/map-s2.svg) from its list of squares (_data/cities_s2.yml).
// Season 2's map is a grid, so unlike Season 1's hand-drawn map it is drawn from the data:
// a square per territory, 100 map units wide, in the groups js/map.js reads (one per level
// colour, like Season 1's), with the same rust texture and edge shading.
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

export const CELL = 100;
export const SIZE = 13;
const W = CELL * SIZE;
// The level groups, in drawing order (js/map.js COLOR_TO_LEVEL_MAP)
const GROUPS = ['green', 'yellow', 'orange', 'purple', 'blue', 'red', 'gold'];

/** A square's top-left corner in map units (row 1 is the bottom row). */
export const corner = (sq) => ({ x: (sq.col - 1) * CELL, y: (SIZE - sq.row) * CELL });

export function draw(squares) {
  const groups = GROUPS.map((group) => {
    const paths = Object.entries(squares)
      .filter(([, sq]) => sq.group === group)
      .map(([id, sq]) => {
        const { x, y } = corner(sq);
        return `      <path id="${id}" d="M ${x} ${y} h ${CELL} v ${CELL} h -${CELL} z" />`;
      });
    return `    <g id="${group}" data-label="${group}">\n${paths.join('\n')}\n    </g>`;
  });

  // Thin lines between squares, a heavier one around each level's ring
  const lines = [];
  for (let i = 1; i < SIZE; i++) lines.push(`M ${i * CELL} 0 V ${W}`, `M 0 ${i * CELL} H ${W}`);
  const rings = [];
  for (let k = 1; k <= 6; k++) {
    const a = k * CELL;
    const s = W - 2 * a;
    rings.push(`M ${a} ${a} h ${s} v ${s} h -${s} z`);
  }
  // Excavate Strongholds: a dashed square inside
  const holds = Object.values(squares)
    .filter((sq) => sq.type === 'Excavate Stronghold')
    .map((sq) => {
      const { x, y } = corner(sq);
      return `M ${x + 14} ${y + 14} h ${CELL - 28} v ${CELL - 28} h -${CELL - 28} z`;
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
      <feGaussianBlur in="SourceAlpha" stdDeviation="16" result="blur" />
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
    <path class="s2-grid" d="${lines.join(' ')}" style="stroke:#000; stroke-opacity:0.45; stroke-width:2;" />
    <path class="s2-strongholds" d="${holds.join(' ')}" style="stroke:#000; stroke-opacity:0.4; stroke-width:4; stroke-dasharray:10 7;" />
    <path class="s2-rings" d="${rings.join(' ')}" style="stroke:#000; stroke-opacity:0.75; stroke-width:5;" />
    <rect x="0" y="0" width="${W}" height="${W}" style="stroke:#000; stroke-opacity:0.75; stroke-width:8;" />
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
