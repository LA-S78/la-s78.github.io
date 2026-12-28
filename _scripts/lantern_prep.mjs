// _scripts/lantern_prep.mjs
// Keep the Lantern Lit: the parts the server's pictures are made of, prepared by the build
// (owner, 2026-12-19: CPU cuts, offloading work from Vercel, whose Active CPU is limited; the
// build runs in GitHub Actions). Each server used to make these itself before its first
// drawing, and servers start many times a day:
//
//   prep/s/<id>-lift.png, -alt-lift.png each sticker at the album spread's size, in colour over
//                                       its shadow (alt art too)
//   prep/a/<id>-lift.png, -ink.png      each achievement, the same, and as its silhouette
//   prep/book/plain.png, looks-….png    the book, and each cover in each flame, at the spread's size
//   prep/card/plain.png, looks-….png    the profile card's fixed layer, without and with each frame
//   prep/spark/<theme>.png              the spark round's lit scene, for each theme
//
// Made with the server's own functions (api/_lantern_book.js, _lantern_profile.js,
// _lantern_sparkpic.js), so they're the same pixels; a server that doesn't find one makes it
// as before. Called by _scripts/build.rb; writes into the built site.
//
//     node _scripts/lantern_prep.mjs _site/images/lantern/prep

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '_site/images/lantern/prep'));
const api = (f) => import(path.join(ROOT, 'api', f));

const { STICKERS } = await api('_lantern_stickers.js');
const { ACHIEVEMENTS, THEMES, SCENES, brazierPicture, postPicture } = await api('_lantern.js');
const { LOOKS, lookPicture } = await api('_lantern_looks.js');
const { FLAME_IDS } = await api('_lantern_flames.js');
const B = await api('_lantern_book.js');
const P = await api('_lantern_profile.js');
const S = await api('_lantern_sparkpic.js');

/** A site picture's bytes from this checkout ('/images/…'), or null. */
const local = (p) => {
  const file = path.join(ROOT, p);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
};
let made = 0;
let bytes = 0;
/** Saves a prepared part at its served path (/images/lantern/prep/…). */
const save = (served, data) => {
  // (a part the servers would refuse to fetch is no use to them)
  if (!B.isPicture(served)) throw new Error(`a server would not fetch ${served}`);
  const file = path.join(OUT, served.replace(`${B.PREP}/`, ''));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  made += 1;
  bytes += data.length;
};
const png = ({ data, info }) => sharp(data, { raw: info }).png().toBuffer();

// Stickers in colour (Discord's album shows only those a player has: owner, 2026-12-28), and
// achievements in colour and as silhouettes
const pictures = [
  ...STICKERS.filter((s) => s.image !== false).flatMap((s) => [
    { id: s.id, src: `/images/lantern/stickers/${s.id}.webp` },
    ...(s.alt ? [{ id: s.id, alt: true, src: `/images/lantern/stickers/alt/${s.id}.webp` }] : []),
    // A Shiny's own still picture (until it is animated)
    ...(s.shinyBase && !s.shinyFx
      ? [{ id: s.id, alt: 'shiny', src: `/images/lantern/stickers/shiny/${s.id}-base.webp` }]
      : []),
  ]),
  ...ACHIEVEMENTS.map((a) => ({
    id: a.id,
    achieve: true,
    src: `/images/lantern/achievements/${a.id}.webp`,
  })),
];
for (const pic of pictures) {
  const src = local(pic.src);
  if (!src) continue;
  for (const owned of pic.achieve ? [true, false] : [true]) {
    const { input } = await B.makeSticker(src, owned);
    save(B.prepSticker(pic.id, owned, pic.alt, pic.achieve), input);
  }
}

// Each scene's brazier stands in the same place on the page as in Discord's picture: the page's
// --ln-floor and --ln-brazier-w (46% when not given) are SCENES' floor and width
{
  const css = fs.readFileSync(path.join(ROOT, '_css/portal/77-lantern.css'), 'utf8');
  for (const [theme, want] of Object.entries(SCENES)) {
    const block = css.match(new RegExp(`\\[data-ln-theme='${theme}'\\] \\{([^}]*)\\}`))?.[1];
    if (!block) throw new Error(`no page styling for the ${theme} scene`);
    const pct = (name, or) => Number(block.match(new RegExp(`${name}: ([\\d.]+)%`))?.[1] ?? or);
    const floor = pct('--ln-floor', NaN);
    const width = pct('--ln-brazier-w', 46);
    if (Math.abs(floor - want.floor * 100) > 0.01 || Math.abs(width - want.width * 100) > 0.01)
      throw new Error(
        `${theme}: the page has the brazier ${width}% wide, ${floor}% up; SCENES has ${want.width * 100}% and ${want.floor * 100}%`,
      );
    for (const f of ['scene-base.webp', 'scene-light.webp', 'scene-front.webp'])
      if (!fs.existsSync(path.join(ROOT, 'images/lantern', theme, f)))
        throw new Error(`missing picture: images/lantern/${theme}/${f}`);
  }
}
// The book and every cover in every flame; the card without and with every frame
const flames = ['', ...FLAME_IDS];
// The fire itself: every flame's brazier and message picture, in every theme and state
for (const flame of flames)
  for (const theme of THEMES)
    for (const state of ['roaring', 'steady', 'smoldering', 'cold'])
      for (const p of [brazierPicture(theme, state, flame), postPicture(theme, state, flame)])
        if (!local(p)) throw new Error(`missing picture: ${p}`);
const looks = (kind) =>
  // (the fire shapes' are in the picture store, not here: lookPicture gives '' for them)
  [...new Set(LOOKS[kind].flatMap((x) => flames.map((f) => lookPicture(kind, x.id, f))))].filter(
    Boolean,
  );
// Every frame and cover a player can wear, in every flame: there, and a path the servers
// accept (2026-12-23: the black mixes' covers were refused for their hyphen and the album was
// drawn with no book; this stops the build instead)
for (const p of [...looks('cover'), ...looks('frame')]) {
  if (!local(p)) throw new Error(`missing picture: ${p}`);
  if (!B.isPicture(p)) throw new Error(`a server would not fetch ${p}`);
}
save(B.prepBook(''), await png(await B.makeBook(local('/images/lantern/book.webp'))));
for (const cover of looks('cover'))
  save(B.prepBook(cover), await png(await B.makeBook(local(cover))));
const banner = await B.pictureData(local('/images/lantern/banner.webp'), 1600);
save(P.prepCard(''), await png(await P.makeCard(banner, null)));
for (const frame of looks('frame')) {
  save(
    P.prepCard(frame),
    await png(await P.makeCard(banner, await B.pictureData(local(frame), 512))),
  );
}

// The spark round's lit scene for each theme
const lamps = S.LANTERN_COLORS.map((_, i) => local(`/images/lantern/lamps/lamp-${i}.webp`));
if (lamps.every(Boolean)) {
  for (const theme of THEMES) {
    const scene = local(postPicture(theme, 'roaring'));
    if (scene) save(S.prepSpark(theme), await S.makeLit(await S.makeScene(scene), lamps));
  }
}

console.log(`Lantern parts prepared: ${made} files, ${Math.round(bytes / 1024)} KB in ${OUT}`);
