// Makes the app's colours, icons and pictures from the site's own files, so the widgets always
// match it: _css/style/87-palettes.css (the themes), _data/event_types.yml and
// _data/ui_icons.yml (the line icons), images/ (the event scenes and Duel pictures).
// Run by android/build.sh; writes to android/build/generated, which is not kept in git.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const android = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.resolve(android, '..');
const out = path.join(android, 'build/generated');
const read = (f) => fs.readFileSync(path.join(site, f), 'utf8');
fs.rmSync(out, { recursive: true, force: true });
for (const d of ['res/drawable', 'res/drawable-nodpi', 'src/app/las78/widgets'])
  fs.mkdirSync(path.join(out, d), { recursive: true });

// The site tells older versions about this one (_deploy/android-app.json)
const manifest = fs.readFileSync(path.join(android, 'AndroidManifest.xml'), 'utf8');
const latest = JSON.parse(read('_deploy/android-app.json'));
if (
  !manifest.includes(`versionCode="${latest.code}"`) ||
  !manifest.includes(`versionName="${latest.version}"`)
)
  throw new Error('_deploy/android-app.json and AndroidManifest.xml name different versions');

// --- Themes ---
const NAMES = {
  default: 'Plague',
  sanctuary: 'Sanctuary',
  miasma: 'Miasma',
  frost: 'Frost',
  holly: 'Holly',
  candy: 'Candy Cane',
  champagne: 'Champagne',
  midnight: 'Midnight',
  silver: 'Silver',
  halloween: 'Halloween',
  toxic: 'Toxic',
  void: 'Void',
  lunar: 'Lunar',
  jade: 'Jade',
  lantern: 'Lantern',
  easter: 'Easter',
  spring: 'Spring',
  blossom: 'Blossom',
};
const COLOURS = {
  raised: 'surface-raised',
  dark: 'surface-dark',
  card: 'surface-card',
  border: 'border-color',
  text: 'text-main',
  muted: 'text-muted',
  accent: 'accent-text',
  heading: 'heading-color',
};
const css = read('_css/style/87-palettes.css');
const themes = Object.entries(NAMES).map(([id, name]) => {
  const block = css.match(new RegExp(`\\[data-theme-card="${id}"\\] \\{([^}]*)\\}`))?.[1];
  if (!block) throw new Error(`No theme "${id}" in 87-palettes.css`);
  const values = Object.values(COLOURS).map((v) => {
    const hex = block.match(new RegExp(`--${v}: (#[0-9a-f]{6});`, 'i'))?.[1];
    if (!hex) throw new Error(`Theme "${id}" has no plain colour for --${v}`);
    return `0xFF${hex.slice(1).toUpperCase()}`;
  });
  return `    new Theme("${id}", "${name}", ${values.join(', ')})`;
});

// --- Icons: an SVG's line drawing as an Android vector (white; the widget tints it) ---
const num = (v) => Number(v);
const attr = (tag, n) => tag.match(new RegExp(`\\b${n}="([^"]*)"`))?.[1];
function shapePath(tag) {
  const a = (n) => num(attr(tag, n) ?? 0);
  if (tag.startsWith('<path')) return attr(tag, 'd');
  if (tag.startsWith('<circle')) {
    const r = a('r');
    return `M${a('cx') - r} ${a('cy')}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
  }
  if (tag.startsWith('<rect')) {
    const [x, y, w, h, r] = [a('x'), a('y'), a('width'), a('height'), a('rx')];
    const c = (dx, dy) => (r ? `a${r} ${r} 0 0 1 ${dx} ${dy}` : '');
    return `M${x + r} ${y}h${w - 2 * r}${c(r, r)}v${h - 2 * r}${c(-r, r)}h${-(w - 2 * r)}${c(-r, -r)}v${-(h - 2 * r)}${c(r, -r)}z`;
  }
  throw new Error(`An icon shape the app can't draw: ${tag}`);
}
function vector(name, svg, colour = '#FFFFFFFF') {
  const paths = (svg.match(/<[a-z][^>]*>/g) || []).map(
    (tag) =>
      `  <path android:pathData="${shapePath(tag)}" android:strokeColor="${colour}" android:strokeWidth="1.7" android:strokeLineCap="round" android:strokeLineJoin="round"/>`,
  );
  fs.writeFileSync(
    path.join(out, `res/drawable/${name}.xml`),
    `<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">\n${paths.join('\n')}\n</vector>\n`,
  );
}
const ui = read('_data/ui_icons.yml');
const icon = (n) => {
  const svg = ui.match(new RegExp(`^${n}: '(.*)'`, 'm'))?.[1];
  if (!svg) throw new Error(`No icon "${n}" in ui_icons.yml`);
  return svg;
};
for (const n of [
  'calendar',
  'gift',
  'check',
  'ban',
  'castle',
  'crown',
  'target',
  'swords',
  'map',
  'flame',
  'warning',
  'users',
  'bar_chart',
  'flask',
  'helping',
])
  vector(`ui_${n}`, icon(n));
// Names for the small Today widget; a new event type goes by its first word until it's added
const BRIEF = {
  survival_battle: 'Survival',
  kill_event: 'Kill Event',
  kvk_battle: 'War',
  rewards_open: 'Rewards',
  rewards_close: 'Claim by',
};
// The shortcuts shown when the app's icon is held, in the site's first theme
const plague = css.match(/\[data-theme-card="default"\] \{([^}]*)\}/)[1];
const hex = (v) => plague.match(new RegExp(`--${v}: (#[0-9a-f]{6});`, 'i'))[1];
for (const n of ['map', 'calendar', 'flame', 'castle'])
  vector(`ui_${n}_gold`, icon(n), hex('accent-text'));
fs.mkdirSync(path.join(out, 'res/values'), { recursive: true });
fs.writeFileSync(
  path.join(out, 'res/values/icons.xml'),
  `<resources><color name="icon_back">${hex('surface-dark')}</color></resources>\n`,
);
const copyPicture = (from, name) => {
  fs.copyFileSync(
    path.join(site, 'images', from),
    path.join(out, `res/drawable-nodpi/${name}.webp`),
  );
};
const names = read('_data/en/tools.yml');
const types = read('_data/event_types.yml')
  .split(/^ {2}- id: /m)
  .slice(1)
  .map((block) => {
    const id = block.match(/^\w+/)[0];
    const field = (n) => block.match(new RegExp(`^    ${n}: (.+)$`, 'm'))?.[1].trim();
    const icon = field('icon')?.replace(/^'|'$/g, '');
    const picture = field('picture');
    const match = [...(field('match') || '').matchAll(/'([^']*)'/g)].map((m) => m[1]);
    // Events from before types were stored are known by their name
    const title = names.match(new RegExp(`^ {2}${id}_title: "([^"]*)"`, 'm'))?.[1];
    if (title) match.push(title);
    const brief = BRIEF[id] || id.replace(/_.*/, '').replace(/^./, (c) => c.toUpperCase());
    if (icon) vector(`ev_${id}`, icon);
    if (picture) copyPicture(`events/${picture}`, `scene_${id}`);
    return `    new EventType("${id}", "${brief}", ${icon ? `R.drawable.ev_${id}` : 'R.drawable.ui_calendar'}, ${picture ? `R.drawable.scene_${id}` : 0}, new String[] {${match.map((m) => JSON.stringify(m)).join(', ')}})`;
  });
// --- The maps: each territory's outline, for the map widget (Territory.java) ---
// A line each: its id, then its shapes, as corners in the drawing's own units
function outline(d) {
  const shapes = [];
  const words = d.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi);
  let [x, y, x0, y0] = [0, 0, 0, 0];
  let command;
  for (let i = 0; i < words.length; ) {
    if (/^[a-z]$/i.test(words[i])) command = words[i++];
    const own = command === command.toLowerCase();
    const at = (n, from) => Number(words[i + n]) + (own ? from : 0);
    const kind = command.toUpperCase();
    if (kind === 'Z') {
      [x, y] = [x0, y0];
      continue;
    }
    if (kind === 'M') {
      [x, y] = [x0, y0] = [at(0, x), at(1, y)];
      shapes.push([]);
      command = own ? 'l' : 'L';
    } else if (kind === 'L') [x, y] = [at(0, x), at(1, y)];
    else if (kind === 'H') x = at(0, x);
    else if (kind === 'V') y = at(0, y);
    // A curve's end alone: the few there are round a corner by less than a line's width
    else if (kind === 'C') [x, y] = [at(4, x), at(5, y)];
    else throw new Error(`A map line the app can't draw: ${command}`);
    i += { M: 2, L: 2, H: 1, V: 1, C: 6 }[kind];
    shapes.at(-1).push(`${Math.round(x)},${Math.round(y)}`);
  }
  return shapes.map((s) => s.join(' ')).join(';');
}
fs.mkdirSync(path.join(out, 'res/raw'), { recursive: true });
for (const [season, drawing, list] of [
  [1, '_includes/map.svg', '_data/cities.yml'],
  [2, '_includes/map-s2.svg', '_data/cities_s2.yml'],
]) {
  const svg = read(drawing);
  const size = svg
    .match(/viewBox="0 0 (\d+) (\d+)"/)
    .slice(1)
    .join(' ');
  const paths = new Map(
    (svg.match(/<path[^>]*>/g) || []).map((tag) => [attr(tag, 'id'), attr(tag, 'd')]),
  );
  const lines = [...read(list).matchAll(/^(\w+):/gm)].map(([, id]) => {
    if (!paths.get(id)) throw new Error(`"${id}" isn't on the map (${drawing})`);
    return `${id} ${outline(paths.get(id))}`;
  });
  fs.writeFileSync(path.join(out, `res/raw/map${season}.txt`), `${size}\n${lines.join('\n')}\n`);
}
copyPicture('background.webp', 'scene_site');
copyPicture('events/alliance_duel.webp', 'scene_duel');
for (let d = 1; d <= 6; d++) copyPicture(`guides/duel-day${d}.webp`, `duel_day${d}`);
fs.copyFileSync(
  path.join(site, 'images/favicon.png'),
  path.join(out, 'res/drawable-nodpi/app_icon.png'),
);

fs.writeFileSync(
  path.join(out, 'src/app/las78/widgets/SiteData.java'),
  `// Made by android/tools/generate.mjs from the site's files; don't edit by hand.
package app.las78.widgets;

final class SiteData {
  static final Theme[] THEMES = {
${themes.join(',\n')}
  };
  static final EventType[] TYPES = {
${types.join(',\n')}
  };

  private SiteData() {}
}
`,
);
console.log(`${themes.length} themes, ${types.length} event types`);
