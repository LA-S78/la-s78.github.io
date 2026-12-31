// api/_lantern_shade.js
// "Whose shadow?" (an event, api/_lantern_events.js 'shadow'; owner, 2026-12-31): which sticker
// throws the shadow, the four names to choose from, and the shadow's picture.
//
// Whose it is stays a secret until the time is up. A picture's address that named the sticker would
// tell, so it carries a code instead: the sticker's id, encrypted, different each time
// (`shadeCode`). Only the server can read it (`shadeOf`), so nothing is looked up in the store.
//   /lantern-pic/shade.<code>.webp                       the black outline alone, for the page
//   /lantern-pic/v8.<theme>.<fire>.<state>.shade-<code>  Discord's: it stands in the scene
//   /lantern-pic/v8.<theme>.<fire>.<state>.found-<id>    once told: the sticker, lit up

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { STICKERS } from './_lantern_stickers.js';

/** Outlines too plain to tell: a square, a disc, a heap. Their names can still be wrong answers. */
const PLAIN = new Set(
  `poppy workinprogress modsweeklydues babygang kingsmail whysleepwhensticker bubbleorgetfucked
  warlockmommynicole noonabloom daskal shadowdaddy ruva matthes reny brooke asha eilara kleosia
  gadmed capricorn ladydynamt blizzardbear spudrulez mizushine grannys`.split(/\s+/),
);
export const NAMES = 4;

/** A player, one of the game's heroes, a creature or an odd thing: the wrong names are of the same
 *  kind (owner, 2026-12-31: creatures and things were one kind before). */
const sortOf = (s) => (s.hero ? 'hero' : s.era ? 'creature' : s.extra ? 'thing' : 'player');

/** A sticker for the shadow, and the names (pure): { four: [{ id, name }], home: whose it is }. */
export function pickShadow({ rand = Math.random, stickers = STICKERS } = {}) {
  const take = (list) =>
    list.splice(Math.min(list.length - 1, Math.floor(rand() * list.length)), 1);
  const drawn = stickers.filter((s) => s.image !== false);
  const [right] = take(drawn.filter((s) => !PLAIN.has(s.id)));
  const like = drawn.filter((s) => s.id !== right.id && sortOf(s) === sortOf(right));
  const wrong = [];
  while (wrong.length < NAMES - 1) wrong.push(...take(like));
  const home = Math.min(NAMES - 1, Math.floor(rand() * NAMES));
  const four = [...wrong.slice(0, home), right, ...wrong.slice(home)];
  return { four: four.map(({ id, name }) => ({ id, name })), home };
}

// As a merge's picture (api/_lantern_mergepic.js): its own key, else the bot's token
const secret = () =>
  process.env.LANTERN_PIC_KEY ||
  process.env.DISCORD_BOT_TOKEN ||
  (process.env.VERCEL ? '' : 'local');
const keyOf = (text) => createHash('sha256').update(`shade:${text}`).digest();
const LONG = 24; // (an id's longest: every code is as long as the next)
const TAG = 12;
/** A code's characters, in a picture's name. */
export const CODE = `[A-Za-z0-9_-]{${Math.ceil(((12 + LONG + TAG) * 4) / 3)}}`;

/** The code for a sticker, new each time ('' with no key: then there's no picture). */
export function shadeCode(id) {
  if (!secret() || id.length > LONG) return '';
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', keyOf(secret()), iv, { authTagLength: TAG });
  const text = Buffer.concat([c.update(id.padEnd(LONG)), c.final()]);
  return Buffer.concat([iv, text, c.getAuthTag()]).toString('base64url');
}

/** The sticker a code stands for, or null. */
export function shadeOf(code) {
  try {
    const all = Buffer.from(String(code), 'base64url');
    const d = createDecipheriv('aes-256-gcm', keyOf(secret()), all.subarray(0, 12), {
      authTagLength: TAG,
    });
    d.setAuthTag(all.subarray(12 + LONG));
    const id = Buffer.concat([d.update(all.subarray(12, 12 + LONG)), d.final()]);
    return STICKERS.find((s) => s.id === id.toString().trim() && s.image !== false) || null;
  } catch {
    return null;
  }
}

/** A sticker's outline in black, its own size (`pic`: its picture). */
async function outline(sharp, pic) {
  const { data, info } = await sharp(pic).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) data.fill(0, i, i + 3);
  return sharp(data, { raw: info });
}

const SIDE = 640; // the figure's picture, square
const TALL = 470; // the sticker in it, on its floor
/** Discord's figure: the shadow before a warm light, or (`lit`) the sticker itself. */
export async function shadeFigure(pic, { lit = false } = {}) {
  const sharp = (await import('sharp')).default;
  const glow = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}"><defs><radialGradient id="g"><stop offset="0" stop-color="#ffc46e" stop-opacity="${lit ? 0.6 : 0.95}"/><stop offset="0.52" stop-color="#ff963c" stop-opacity="${lit ? 0.3 : 0.55}"/><stop offset="1" stop-color="#ff963c" stop-opacity="0"/></radialGradient></defs><rect width="${SIDE}" height="${SIDE}" fill="url(#g)"/></svg>`;
  const who = lit ? sharp(pic) : sharp(await (await outline(sharp, pic)).png().toBuffer());
  const body = await who
    .resize({ width: TALL, height: TALL, fit: 'inside' })
    .png()
    .toBuffer({ resolveWithObject: true });
  const input = body.data;
  const left = Math.round((SIDE - body.info.width) / 2);
  const top = Math.round((SIDE + TALL) / 2 - body.info.height);
  return sharp(Buffer.from(glow)).composite([{ input, left, top }]).png().toBuffer();
}

/** The page's: the outline alone (null when the code isn't one). */
export async function shadeAlone(file, fetchOne) {
  const m = new RegExp(`^shade\\.(${CODE})\\.webp$`).exec(file);
  const s = m && shadeOf(m[1]);
  const pic = s && (await fetchOne(`/images/lantern/stickers/${s.id}.webp`));
  if (!pic) return null;
  const sharp = (await import('sharp')).default;
  return (await outline(sharp, pic)).webp({ quality: 60, alphaQuality: 90 }).toBuffer();
}
