// _scripts/lantern_signal.mjs
// The signal lanterns' two pictures (api/_lantern_events.js, the 'torches' event; owner,
// 2026-12-27: "work it into the scene image … using the lanterns we already have"): the spark
// round's painted orange lantern (images/lantern/lamps/lamp-1.webp) as it is, lit, and the
// same one gone dark: its glass dimmed and greyed, and nothing left bright enough to read as
// a flame. Run once: node _scripts/lantern_signal.mjs
import sharp from 'sharp';

const SRC = 'images/lantern/lamps/lamp-1.webp';
const OUT = 'images/lantern/events/';
const W = 160;

const lit = await sharp(SRC)
  .resize({ width: W })
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
await sharp(lit.data, { raw: lit.info })
  .webp({ quality: 86, alphaQuality: 90 })
  .toFile(`${OUT}lantern-lit.webp`);

// Dark: each pixel greyed most of the way, dimmed, and capped (the candle's flame is the
// brightest thing in the picture: capped, it is a dim shape behind the glass)
const d = Buffer.from(lit.data);
for (let i = 0; i < d.length; i += 4) {
  const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
  const grey = 0.3 * r + 0.59 * g + 0.11 * b;
  const mix = (c) => Math.min(70, (grey * 0.8 + c * 0.2) * 0.5);
  d[i] = mix(r);
  d[i + 1] = mix(g);
  d[i + 2] = mix(b) + 6; // (a touch of night's blue)
}
await sharp(d, { raw: lit.info })
  .webp({ quality: 86, alphaQuality: 90 })
  .toFile(`${OUT}lantern-dark.webp`);
console.log('lantern-lit.webp, lantern-dark.webp', lit.info.width, lit.info.height);
