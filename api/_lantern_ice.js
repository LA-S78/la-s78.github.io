// api/_lantern_ice.js
// The frozen sticker's picture for Discord (an event, api/_lantern_events.js 'frozen'): the block
// of ice as far melted as it is, the sticker inside, laid out as the page's (js/lantern-ice.js).
// Drawn into the scene by api/_lantern_eventpic.js, as the thief is.

import { ICE, INSIDE, iceBlur, iceColour, iceFrame, iceLift } from '../js/lantern-ice.js';

const W = 480; // the figure's width: more than it's ever drawn at

/** The block, `melt` % of it gone (`strip`: the ice's pictures; `pic`: the sticker's). */
export async function iceFigure(strip, pic, melt) {
  const sharp = (await import('sharp')).default;
  const H = Math.round((W * ICE.h) / ICE.w);
  const meta = await sharp(strip).metadata();
  const one = Math.floor(meta.width / ICE.n);
  const ice = await sharp(strip)
    .extract({ left: one * iceFrame(melt), top: 0, width: one, height: meta.height })
    .resize(W, H, { fit: 'fill' })
    .png()
    .toBuffer();
  const { data, info } = await sharp(pic)
    .resize({
      width: Math.round(W * INSIDE.w),
      height: Math.round(H * INSIDE.h),
      fit: 'inside',
    })
    .png()
    .toBuffer({ resolveWithObject: true });
  const left = Math.round(W * (INSIDE.left + INSIDE.w / 2) - info.width / 2);
  const top = Math.round(H * (1 - INSIDE.bottom - iceLift(melt, info.height / H)) - info.height);
  // (blurred on the whole canvas, so its edges aren't cut)
  const blank = { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } };
  const placed = await sharp({ create: blank })
    .composite([{ input: data, left, top }])
    .png()
    .toBuffer();
  const inside = await sharp(placed)
    .modulate({ saturation: iceColour(melt) })
    .blur(Math.max(0.3, W * iceBlur(melt)))
    .png()
    .toBuffer();
  return sharp(inside)
    .composite([{ input: ice, left: 0, top: 0 }])
    .png()
    .toBuffer();
}
