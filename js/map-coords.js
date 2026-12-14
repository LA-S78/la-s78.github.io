// Game X/Y → our territory map (owner request, 2026-11-20). Our map is a hand-drawn picture,
// not to scale (the middle is drawn larger than the edges), so one straight-line rule can't
// fit it everywhere. Instead a smooth warp (a thin-plate spline) passes exactly through
// reference points read in the game and bends gently between them:
//   - five cities (owner, 2026-11-19): Royal Castle 500/500, Old Oak 39/935, Stonebrook Town
//     955/919, Haystack 67/39, Howling Vale 954/64, each to its territory's middle on our map;
//   - the Capitol area's corners (owner, 2026-11-20): the brown square's corner tiles are
//     448 and 552 on both axes, so its edges are at 447.5 and 552.5, to the Royal Castle
//     territory's corners on our map;
//   - the outer edge (owner, 2026-12-04): where each border between two territories meets the
//     map's edge, read in the game, to the same border on our map, plus the four corners,
//     and in the top row the lower end of each of those borders.
//     Without these the warp carried the middle's scale out to the edges, where the map is
//     drawn smaller, and put the top row up to 25 tiles off (some players above the map).
// Tiles run 1–999, so the outer edges are at 0.5 and 999.5, and a border lies half a tile
// before the first tile of the territory after it. Game X runs left to right and Y bottom to
// top. Add a point here to tighten the fit in its area: [gameX, gameY, mapX, mapY].

const POINTS = [
  [500, 500, 1068, 871], // Royal Castle
  [39, 935, 102, 93], // Old Oak
  [955, 919, 2008, 95], // Stonebrook Town
  [67, 39, 185, 1628], // Haystack
  [954, 64, 2026, 1622], // Howling Vale
  [447.5, 552.5, 938, 773], // the Capitol area's corners
  [552.5, 552.5, 1198, 773],
  [447.5, 447.5, 938, 969],
  [552.5, 447.5, 1198, 969],
  // Top edge, left to right
  [91.5, 999.5, 204.25, 0], // Old Oak | Gravel Slope
  [177.5, 999.5, 406, 0], // Gravel Slope | Windmill Town
  [297.5, 999.5, 675.5, 0], // Windmill Town | Copper Street
  [453.5, 999.5, 991.25, 0], // Copper Street | Plaster Wall
  [550.5, 999.5, 1182.5, 0], // Plaster Wall | Raven's Roost
  [701.5, 999.5, 1491.5, 0], // Raven's Roost | Bluestone Slope
  [815.5, 999.5, 1719.5, 0], // Bluestone Slope | Wheatsheaf
  [954, 999.5, 2009.5, 0], // Wheatsheaf | Stonebrook Town
  // Top row, the lower end of each border between two territories (owner's corner tiles)
  [91.5, 875.5, 204, 186], // Old Oak | Gravel Slope
  [177.5, 910.5, 406, 123], // Gravel Slope | Windmill Town
  [297.5, 890.5, 675, 159.5], // Windmill Town | Copper Street
  [420.5, 860.5, 928, 204], // Copper Street | Plaster Wall
  [550.5, 897.5, 1182.5, 121], // Plaster Wall | Raven's Roost
  [701.5, 851.5, 1491.5, 216], // Raven's Roost | Bluestone Slope
  [815.5, 953.5, 1719.5, 53.5], // Bluestone Slope | Wheatsheaf
  // Left edge, top to bottom
  [0.5, 875.5, 0, 186.25], // Old Oak | Opal Mine
  [0.5, 744.5, 0, 425.5], // Opal Mine | Millstone Creek
  [0.5, 544.5, 0, 782.25], // Millstone Creek | Fox Den
  [0.5, 420.5, 0, 980], // Fox Den | Maple Town
  [0.5, 292.5, 0, 1238], // Maple Town | Eagles' Peak
  [0.5, 113.5, 0, 1529], // Eagles' Peak | Haystack
  // Right edge, top to bottom
  [999.5, 869.5, 2115, 190.25], // Stonebrook Town | Stag Path
  [999.5, 737.5, 2115, 436], // Stag Path | Pinewood Grove
  [999.5, 585.5, 2115, 714], // Pinewood Grove | Springhead
  [999.5, 468.5, 2115, 918.25], // Springhead | Mossy Crag
  [999.5, 350.5, 2115, 1138.25], // Mossy Crag | Redbrick House
  [999.5, 215.5, 2115, 1379.75], // Redbrick House | Pinecone Market
  [999.5, 126.5, 2115, 1515.25], // Pinecone Market | Howling Vale
  // Bottom edge, left to right
  [155.5, 0.5, 369.5, 1728], // Haystack | Frostleaf Market
  [296.5, 0.5, 672.25, 1728], // Frostleaf Market | Coal Pit
  [412.5, 0.5, 920.25, 1728], // Coal Pit | Narroway
  [535.5, 0.5, 1167, 1728], // Narroway | Snail Shell
  [654.5, 0.5, 1396.5, 1728], // Snail Shell | Wildberry Thicket
  [778.5, 0.5, 1676.5, 1728], // Wildberry Thicket | Lamp Pavilion
  [921.5, 0.5, 1979.75, 1728], // Lamp Pavilion | Howling Vale
  // Corners
  [0.5, 999.5, 0, 0],
  [999.5, 999.5, 2115, 0],
  [0.5, 0.5, 0, 1728],
  [999.5, 0.5, 2115, 1728],
];

const U = (r) => (r > 0 ? r * r * Math.log(r) : 0);

/** Solves A·x = b (Gaussian elimination with partial pivoting); A is n×n. */
function solve(A, b) {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let best = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[best][col])) best = r;
    [M[col], M[best]] = [M[best], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let k = col; k <= n; k++) M[r][k] -= f * M[col][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** The spline's weights for one output (map x or map y). */
function fit(index) {
  const n = POINTS.length;
  const A = Array.from({ length: n + 3 }, () => Array(n + 3).fill(0));
  const b = Array(n + 3).fill(0);
  POINTS.forEach(([gx, gy], i) => {
    POINTS.forEach(([hx, hy], j) => {
      A[i][j] = U(Math.hypot(gx - hx, gy - hy));
    });
    A[i][n] = 1;
    A[i][n + 1] = gx;
    A[i][n + 2] = gy;
    A[n][i] = 1;
    A[n + 1][i] = gx;
    A[n + 2][i] = gy;
    b[i] = POINTS[i][index];
  });
  return solve(A, b);
}

const WX = fit(2);
const WY = fit(3);

function apply(w, x, y) {
  const n = POINTS.length;
  let v = w[n] + w[n + 1] * x + w[n + 2] * y;
  POINTS.forEach(([gx, gy], i) => {
    v += w[i] * U(Math.hypot(x - gx, y - gy));
  });
  return v;
}

/**
 * Game X/Y → map coordinates ({ cx, cy }), on the map being shown. Season 2's map is drawn
 * to scale, one map unit per tile (tools/season2-map/draw.mjs): a plain shift, no warp.
 */
export function toMap(x, y) {
  if (typeof document !== 'undefined') {
    if (document.getElementById('map-container')?.dataset.season === '2')
      return { cx: x - 0.5, cy: 999.5 - y };
  }
  return { cx: apply(WX, x, y), cy: apply(WY, x, y) };
}
