// api/_sticker_hero.js
// Which hero a picture shows (owner, 2026-12-24: hero stickers "scanned and matched to their
// rarity … trying the name and falling back to the visuals"). The Sticker editor
// (js/sticker-new.js) sets a hero sticker's rarity from its name (js/lantern-heroes.js); when
// the name matches no hero, it asks here once for that picture. Claude gets the raw picture and
// the list of heroes, and answers with the hero it can tell (a name written on the picture, or
// a character it is sure of) and any tier label the picture shows (SR / SSR / UR). The editor
// shows the answer as a suggestion; the Steward still chooses.
//
// It reads what is on the picture: art with no name or tier on it is usually "none" (Claude
// doesn't know the game's heroes by sight, and is told not to guess).
//
// - Model, key and monthly budget: the sticker check's (api/_sticker_review.js): one budget for
//   all Claude use. Well under half a cent a picture (one small image, a short answer).
// - Stewards only (api/_lantern_new.js checks before this is loaded). Nothing is kept.
//
// Reached through api/proposal.js: POST type 'lantern_sticker_hero' { raw }.

import Anthropic from '@anthropic-ai/sdk';
import { store } from './_map_session.js';
import { MODEL, costOf, translatePrefix } from './_bot_translate.js';
import { HEROES, TIER_RARITY } from '../js/lantern-heroes.js';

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

const SYSTEM = `You help file sticker art for the mobile game Last Asylum: Plague. You get one picture, meant to show one of the game's heroes, and the list of the game's heroes with their tier.

Answer which hero it is, only when the picture settles it:
- a hero's name written on the picture (a card title, a caption, a banner) settles it: answer that hero, from "name_on_picture";
- otherwise answer a hero from "appearance" only if you actually recognise this character as that hero and are confident. A name that merely suits the look is a guess, and a guess is worse than no answer: the picture is then filed by hand.
- if neither, answer "none".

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
    max_tokens: 1500,
    thinking: { type: 'between_tools' },
    output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: [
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
