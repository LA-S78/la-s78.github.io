// _scripts/lantern_prep.mjs
// Keep the Lantern Lit: the parts the server's pictures are made of, prepared by the build
// (owner, 2026-12-19: CPU cuts, offloading work from Vercel, whose Active CPU is limited; the
// build runs in GitHub Actions). Each server used to make these itself before its first
// drawing, and servers start many times a day:
//
//   prep/s/<id>-lift.png, -ink.png      each sticker at the album spread's size: in colour
//   prep/s/<id>-alt-lift.png              over its shadow, or as its silhouette (alt art too)
//   prep/a/<id>-lift.png, -ink.png      each achievement, the same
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
const { ACHIEVEMENTS, THEMES, postPicture } = await api('_lantern.js');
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
  const file = path.join(OUT, served.replace(`${B.PREP}/`, ''));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  made += 1;
  bytes += data.length;
};
const png = ({ data, info }) => sharp(data, { raw: info }).png().toBuffer();

// Stickers and achievements, in colour and as silhouettes (alt art: only ever in colour)
const pictures = [
  ...STICKERS.filter((s) => s.image !== false).flatMap((s) => [
    { id: s.id, src: `/images/lantern/stickers/${s.id}.webp` },
    ...(s.alt ? [{ id: s.id, alt: true, src: `/images/lantern/stickers/alt/${s.id}.webp` }] : []),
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
  for (const owned of pic.alt ? [true] : [true, false]) {
    const { input } = await B.makeSticker(src, owned);
    save(B.prepSticker(pic.id, owned, pic.alt, pic.achieve), input);
  }
}

// The book and every cover in every flame; the card without and with every frame
const flames = ['', ...FLAME_IDS];
const looks = (kind) =>
  [...new Set(LOOKS[kind].flatMap((x) => flames.map((f) => lookPicture(kind, x.id, f))))].filter(
    (p) => p && local(p),
  );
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
