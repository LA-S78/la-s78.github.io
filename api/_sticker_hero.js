// api/_sticker_hero.js
// Which hero a picture shows (owner, 2026-12-24: hero stickers "scanned and matched to their
// rarity … trying the name and falling back to the visuals"). The Sticker editor
// (js/sticker-new.js) sets a hero sticker's rarity from its name (js/lantern-heroes.js); when
// the name matches no hero, it asks here once for that picture. Claude gets a sheet of every
// hero's portrait with its name (api/_hero_sheet.js), then the raw picture, and answers with
// the hero it shows (by a name written on the picture, or by matching a portrait on the sheet)
// and any tier label the picture shows (SR / SSR / UR). The editor shows the answer as a
// suggestion; the Steward still chooses.
//
// The sheet is what makes the look work: sticker art is usually a redrawn, cartoon version of
// the hero with no name on it, and without the portraits Claude could only guess ("Belle" in
// the first batch was Bell, not Bella: told apart at a glance beside the two portraits). A
// picture that fits no portrait is "none", not a guess.
//
// - Model, key and monthly budget: the sticker check's (api/_sticker_review.js): one budget for
//   all Claude use. Under a cent a picture (the sheet, one small image, a short answer).
// - Stewards only (api/_lantern_new.js checks before this is loaded). Nothing is kept.
//
// Reached through api/proposal.js: POST type 'lantern_sticker_hero' { raw }.

import Anthropic from '@anthropic-ai/sdk';
import { store } from './_map_session.js';
import { MODEL, costOf, translatePrefix } from './_bot_translate.js';
import { HEROES, TIER_RARITY } from '../js/lantern-heroes.js';
import { HERO_SHEET } from './_hero_sheet.js';

const MAX_PICTURE = 3_000_000;
const SIDE = 768;
const NAMES = HEROES.map(([name]) => name);
const TIERS = Object.keys(TIER_RARITY);

const SCHEMA = {
  type: 'object',
  properties: {
    hero: {
      type: 'string',
      enum: [...NAMES, 'none'],
      description: 'The hero shown, or "none" when the picture does not settle it',
    },
    tier: {
      type: 'string',
      enum: [...TIERS, 'none'],
      description: 'A tier label written on the picture itself, or "none"',
    },
    from: {
      type: 'string',
      enum: ['name_on_picture', 'appearance', 'none'],
      description: 'What the hero was told from',
    },
  },
  required: ['hero', 'tier', 'from'],
  additionalProperties: false,
};

const SYSTEM = `You help file sticker art for the mobile game Last Asylum: Plague. You get two images: first a reference sheet with the official portrait of every hero in the game, each with its name underneath; then one picture, usually fan-made sticker art of one of those heroes (often redrawn in a cartoon or chibi style, in a different pose or outfit detail).

Answer which hero the picture shows:
- a hero's name written on the picture itself (a card title, a caption, a banner) settles it: answer that hero, from "name_on_picture";
- otherwise compare the character with the portraits on the sheet: hair colour and style, headwear, ears, face markings, facial hair, clothing and its colours, signature props. Answer the hero from "appearance" when one portrait clearly fits better than every other. Art style differs between the sheet and the sticker, so match the character's design, not the drawing style;
- if no portrait clearly fits, or two fit about equally, answer "none". A wrong hero is worse than no answer: the picture is then filed by hand.

Separately, if a tier label is written on the picture itself (the letters SR, SSR or UR, as on a hero card), give it as "tier"; otherwise "none". Do not work the tier out from colours, frames or the list.

The heroes (name: tier):
${HEROES.map(([name, tier]) => `${name}: ${tier}`).join('\n')}`;

function readPicture(dataUrl) {
  const m = /^data:image\/(png|webp|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  return buf.length && buf.length <= MAX_PICTURE ? buf : null;
}

/** Claude's answer for a picture (jpeg): { hero, tier, from, usage } or throws. */
export async function askHero(picture, { client, env = process.env } = {}) {
  const anthropic =
    client || new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 20_000, maxRetries: 1 });
  const response = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 2000,
    thinking: { type: 'between_tools' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'The reference sheet (every hero, named):' },
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/jpeg', data: HERO_SHEET },
          },
          { type: 'text', text: 'The picture to file:' },
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/jpeg', data: picture.toString('base64') },
          },
          { type: 'text', text: 'Which hero is this?' },
        ],
      },
    ],
  });
  if (response.stop_reason === 'refusal')
    throw Object.assign(new Error('refused'), { code: 'refused' });
  const parsed = JSON.parse(response.content.find((b) => b.type === 'text')?.text || '');
  return {
    hero: NAMES.includes(parsed.hero) ? parsed.hero : null,
    tier: TIERS.includes(parsed.tier) ? parsed.tier : null,
    from: parsed.from === 'name_on_picture' ? 'name' : 'look',
    usage: response.usage || {},
  };
}

const capOf = (env) => {
  const n = Number(env.TRANSLATE_MONTHLY_CENTS);
  return (Number.isFinite(n) && n >= 0 ? n : 500) * 10_000;
};

/**
 * The hero for a sent body: { hero, tier, rarity, from } (hero and tier may be null; rarity
 * is the hero's, else the written tier's, else null) or { error: code } ('picture',
 * 'not_set_up', 'resting', 'failed').
 */
export async function findHero(body, { client, env = process.env, now = Date.now() } = {}) {
  const raw = readPicture(body?.raw);
  if (!raw) return { error: 'picture' };
  if (!env.ANTHROPIC_API_KEY && !client) return { error: 'not_set_up' };
  const spendKey = `${translatePrefix(env)}spend:${new Date(now).toISOString().slice(0, 7)}`;
  let spent;
  try {
    [spent] = await store([['GET', spendKey]], { env });
  } catch {
    return { error: 'failed' };
  }
  if ((Number(spent) || 0) >= capOf(env)) return { error: 'resting' };
  let result;
  try {
    const sharp = (await import('sharp')).default;
    const picture = await sharp(raw)
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize(SIDE, SIDE, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    result = await askHero(picture, { client, env });
  } catch (err) {
    console.error('Hero lookup failed:', err?.status || err?.code || err?.name || 'error');
    return { error: 'failed' };
  }
  await store(
    [
      ['INCRBY', spendKey, costOf(result.usage)],
      ['EXPIRE', spendKey, 62 * 24 * 3600],
    ],
    { env },
  ).catch(() => {});
  const listed = HEROES.find(([name]) => name === result.hero);
  const tier = listed ? listed[1] : result.tier;
  return {
    hero: result.hero,
    tier: tier || null,
    rarity: tier ? TIER_RARITY[tier] : null,
    from: result.hero ? result.from : result.tier ? 'tier' : null,
  };
}
