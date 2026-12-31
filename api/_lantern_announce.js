// api/_lantern_announce.js
// Burns and merges told in the game's channel (owner, 2026-12-21: "Announce and animate card
// burning and merging publicly in Discord (whether done through the site, or through Discord).
// If possible, leave a lasting message that shows the animation of the card burning/merging,
// then is edited to say what happened after."). A lasting message under the game's, English
// like every shared post, pinging nobody:
//
//   A burn    "🔥 Name is burning a spare Rin…" with the burn's picture (_lantern_burnpic.js),
//             edited after it has played to "🔥 Name burned a spare Rin for 6 🪙."
//             A player's burns within ten minutes share ONE message: each new burn plays in
//             it again, and it ends as "🔥 Name burned 4 spare stickers for 38 🪙: Rin ×2, …"
//   A merge   its own message: "⚗️ Name is merging 5 spare Common stickers…" with the
//             merge's picture (_lantern_mergepic.js), edited to the new sticker's card.
//
// The burns' shared message is a small hash in Redis (`ann:burn:<player>`: when it began, how
// many burns, the coins, each sticker's count, the message), kept a quarter of an hour. Every
// burn takes the next number in it; only the latest number edits the message to its end, so
// two burns close together never cut each other's picture short.
//
// The open pages' live feed is told at the same moment (`announceAct`, owner 2026-12-31).
//
// What it costs, a burn: 2 Redis requests (3 for the first of a message), 2 Discord calls
// and a wait as long as the picture (no CPU). A merge: 1 Redis request, 2 Discord calls, a
// wait, and its picture drawn once (about 1.8 s of CPU, as before). Never waits for or fails
// the game: errors are logged. Without Vercel's waitUntil (tests) the end is posted at once.

import { getWaitUntil } from './_after_response.js';
import { sendMessage } from './_discord_send.js';
import { actOf, announceAct, lanternPrefix } from './_lantern.js';
import { BURN_SHOW_MS, burnPicture } from './_lantern_burnpic.js';
import { MERGE_SHOW_MS, mergePicture, mergeTone } from './_lantern_mergepic.js';
import { stickerCard } from './_lantern_notice.js';
import { STICKERS } from './_lantern_stickers.js';
import { store } from './_map_session.js';
import { inLocale, say } from './_messages.js';

/** A player's burns share a message for this long from the first. */
export const BURN_WINDOW_MS = 10 * 60 * 1000;
const KEEP_S = 15 * 60; // the hash outlives the window (the last burn's edit reads it)
const LIST_MAX = 12; // stickers named in a message, then "and N more"
const RETRY_MAX_MS = 3000; // the longest wait Discord may ask of the last edit

const burnShowMs = () => Number(process.env.LANTERN_BURN_SHOW_MS) || BURN_SHOW_MS;
const mergeShowMs = () => Number(process.env.LANTERN_MERGE_SHOW_MS) || MERGE_SHOW_MS;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// One more burn in the player's hash (begun anew once the window is over): all of it back
const NOTE_SCRIPT = `
local start = tonumber(redis.call('HGET', KEYS[1], 'start'))
if start and tonumber(ARGV[1]) - start > tonumber(ARGV[2]) then
  redis.call('DEL', KEYS[1])
  start = nil
end
if not start then redis.call('HSET', KEYS[1], 'start', ARGV[1]) end
redis.call('HINCRBY', KEYS[1], 'seq', 1)
redis.call('HINCRBY', KEYS[1], 'coins', ARGV[3])
redis.call('HINCRBY', KEYS[1], ARGV[4], 1)
redis.call('EXPIRE', KEYS[1], ARGV[5])
return redis.call('HGETALL', KEYS[1])`;

const flat = (list) => {
  const h = {};
  for (let i = 0; i + 1 < (list || []).length; i += 2) h[list[i]] = list[i + 1];
  return h;
};
const parse = (raw) => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

/** A name as plain text in a Discord message (no markdown of its own). */
export const plain = (name) =>
  String(name || 'Someone')
    .replace(/[\\*_~`|>#[\]()]/g, '\\$&')
    .slice(0, 80);

const stickerName = (id) => STICKERS.find((s) => s.id === id)?.name || id;
const shinyName = (id, shiny) => `${shiny ? '🌟 ' : ''}${stickerName(id)}`;

/** The burns of a hash: [{ id, shiny, n }], how many in all, and the coins. */
function burnsOf(h) {
  const items = Object.entries(h)
    .filter(([f]) => f.startsWith('i:'))
    .map(([f, n]) => {
      const [, id, kind] = f.split(':');
      return { id, shiny: kind === 's', n: Number(n) || 0 };
    });
  return {
    items,
    count: items.reduce((sum, i) => sum + i.n, 0),
    coins: Number(h.coins) || 0,
  };
}

/** "Rin ×2, Simba, 🌟 Archie" (the first few, then "and N more"). */
function listed(items) {
  const names = items
    .slice(0, LIST_MAX)
    .map((i) => `${shinyName(i.id, i.shiny)}${i.n > 1 ? ` ×${i.n}` : ''}`);
  const rest = items.slice(LIST_MAX).reduce((sum, i) => sum + i.n, 0);
  if (rest) names.push(say('bot_lantern.announce_more', { count: rest }));
  return names.join(', ');
}

/** The message while a sticker burns: who, which, its picture; under it the burns so far. */
export function burningBody({ name, id, shiny, site, h }) {
  const { count, coins } = burnsOf(h);
  const lines = [
    say('bot_lantern.announce_burning', { name: plain(name), sticker: shinyName(id, shiny) }),
  ];
  if (count > 1) lines.push(say('bot_lantern.announce_burning_more', { count, coins }));
  const drawn = STICKERS.find((s) => s.id === id)?.image !== false;
  // The same sticker again in this message is asked for under another address, so Discord
  // plays it again (its count, so the addresses stay few and cached)
  const again = (Number(h[`i:${id}:p`]) || 0) + (Number(h[`i:${id}:s`]) || 0);
  const url = `${site}${burnPicture(id)}${again > 1 ? `?n=${again}` : ''}`;
  return {
    content: lines.join('\n'),
    embeds: drawn ? [{ color: 0xff7a1a, image: { url } }] : [],
    allowed_mentions: { parse: [] },
  };
}

/** The message once the burns are over. */
export function burnedBody({ name, h }) {
  const { items, count, coins } = burnsOf(h);
  const content =
    count === 1
      ? say('bot_lantern.announce_burned', {
          name: plain(name),
          sticker: shinyName(items[0].id, items[0].shiny),
          coins,
        })
      : say('bot_lantern.announce_burned_many', {
          name: plain(name),
          count,
          coins,
          list: listed(items),
        });
  return { content, embeds: [], allowed_mentions: { parse: [] } };
}

/** Posts or edits; the message's id, or null (logged). `retry`: waits once if Discord asks. */
async function send(channel, body, { messageId = null, retry = false, what }) {
  try {
    let r = await sendMessage(channel, body, { messageId });
    if (r.status === 429 && retry) {
      const wait = Number((await r.json().catch(() => ({})))?.retry_after) * 1000 || 1000;
      await pause(Math.min(wait, RETRY_MAX_MS));
      r = await sendMessage(channel, body, { messageId });
    }
    if (r.ok) return messageId || (await r.json().catch(() => ({})))?.id || null;
    console.error(`Lantern: ${what} was not told in the channel:`, r.status);
    return r.status === 404 ? 404 : null;
  } catch (err) {
    console.error(`Lantern: ${what} was not told in the channel:`, err.message);
    return null;
  }
}

/**
 * A burn told (see the top). `animated`: its picture first, the end after it has played;
 * else the end at once.
 */
async function tellBurn({ uid, name, id, shiny, gained, site, animated, env = process.env }) {
  const p = lanternPrefix(env);
  const key = `${p}ann:burn:${uid}`;
  const [rawPost, noted] = await store(
    [
      ['GET', `${p}post`],
      [
        'EVAL',
        NOTE_SCRIPT,
        1,
        key,
        Date.now(),
        BURN_WINDOW_MS,
        Math.max(0, Math.round(gained) || 0),
        `i:${id}:${shiny ? 's' : 'p'}`,
        KEEP_S,
      ],
    ],
    { env },
  );
  const post = parse(rawPost);
  if (!post?.channel) return;
  let h = flat(noted);
  const mine = h.seq;
  // The message of these burns: edited, or posted by the first of them (a later burn that
  // finds none yet leaves the posting to the first, unless that failed some time ago)
  const show = async (body, retry = false) => {
    if (h.message) {
      const done = await send(h.channel || post.channel, body, {
        messageId: h.message,
        retry,
        what: 'a burn',
      });
      if (done !== 404) return; // 404: the message was deleted, so a new one below
    } else if (Number(mine) > 1 && Date.now() - Number(h.start) < 5000) return;
    const posted = await send(post.channel, body, { what: 'a burn' });
    if (!posted || posted === 404) return;
    h = { ...h, message: posted, channel: post.channel };
    await store([['HSET', key, 'message', posted, 'channel', post.channel]], { env });
  };
  if (!animated) return show(burnedBody({ name, h }));
  await show(burningBody({ name, id, shiny, site, h }));
  await pause(burnShowMs());
  // Only the latest burn ends the message (a later one is still playing in it)
  const [now] = await store([['HGETALL', key]], { env });
  const latest = flat(now);
  // These burns' time is over and a new run has begun in a message of its own (2026-12-24:
  // this one's then stayed on "is burning…" for good): ended with what it had
  if (latest.start !== h.start) {
    if (h.message)
      await send(h.channel || post.channel, burnedBody({ name, h }), {
        messageId: h.message,
        retry: true,
        what: 'a burn',
      });
    return;
  }
  if (latest.seq !== mine) return;
  h = { ...latest, message: latest.message || h.message, channel: latest.channel || h.channel };
  if (h.message) await show(burnedBody({ name, h }), true);
}

/** "Rin ×3, Elka ×2" of a merge's copies ([{ sticker: id or the sticker, n }]). */
const usedList = (used, shiny) =>
  listed(used.map((u) => ({ id: u.sticker?.id || u.sticker, shiny, n: u.n })));

/** The message while a merge plays: who, how many of which rarity, its picture. */
export function mergingBody({ name, from, shiny, need, pic, site }) {
  return {
    content: say(`bot_lantern.announce_merging${shiny ? '_shiny' : ''}`, {
      name: plain(name),
      need,
      rarity: say(`bot_lantern.rarity_${from}`),
    }),
    embeds: [{ color: 0x8b5cf6, image: { url: `${site}${pic}` } }],
    allowed_mentions: { parse: [] },
  };
}

/** The message once it has: what went in and the new sticker, its picture beside the words. */
export function mergedBody({ name, from, shiny, need, used, sticker, rarity, site }) {
  const text = say(`bot_lantern.announce_merged${shiny ? '_shiny' : ''}`, {
    name: plain(name),
    need,
    rarity: say(`bot_lantern.rarity_${from}`),
    list: usedList(used, shiny),
    sticker: sticker.name,
    up: say(`bot_lantern.rarity_${rarity}`),
  });
  return {
    content: '',
    embeds: [stickerCard({ site, sticker, shiny, text })],
    allowed_mentions: { parse: [] },
  };
}

/** A merge told (see the top). */
async function tellMerge({ name, from, out, site, animated, env = process.env }) {
  const [rawPost] = await store([['GET', `${lanternPrefix(env)}post`]], { env });
  const post = parse(rawPost);
  if (!post?.channel) return;
  const need = out.used.reduce((sum, u) => sum + u.n, 0);
  const about = { name, from, shiny: out.shiny, need, site };
  const end = mergedBody({ ...about, used: out.used, sticker: out.sticker, rarity: out.rarity });
  const drawn = STICKERS.find((s) => s.id === out.sticker.id)?.image !== false;
  const pic =
    animated &&
    drawn &&
    mergePicture({ tone: mergeTone(out.rarity, out.shiny), made: out.sticker.id, used: out.used });
  if (!pic) return void (await send(post.channel, end, { what: 'a merge' }));
  const id = await send(post.channel, mergingBody({ ...about, pic }), { what: 'a merge' });
  if (!id || id === 404) return;
  await pause(mergeShowMs());
  await send(post.channel, end, { messageId: id, retry: true, what: 'a merge' });
}

/** Run after the answer where Vercel allows (animated), else now (the end at once). */
function later(tell, what) {
  const waitUntil = getWaitUntil();
  const run = inLocale('en', () => tell(Boolean(waitUntil))).catch((err) =>
    console.error(`Lantern: ${what} was not told in the channel:`, err.message),
  );
  if (waitUntil) waitUntil(run);
  return waitUntil ? Promise.resolve() : run;
}

/**
 * The pages' live feed: who burned or merged, and the sticker (burned, or the new one); for the
 * animation (js/lantern.js showAct), a burn's coins, and a merge's new rarity and copies used.
 */
const tellPages = (kind, { uid, name, avatar, tab, out, env }) =>
  announceAct(
    actOf(
      kind,
      { uid, name, avatar, tab },
      {
        sticker: out.sticker?.id || out.sticker,
        shiny: Boolean(out.shiny),
        ...(kind === 'burn'
          ? { coins: out.gained }
          : {
              rarity: out.rarity,
              used: out.used.map((u) => ({ sticker: u.sticker?.id || u.sticker, n: u.n })),
            }),
      },
    ),
    { env },
  );

/**
 * A burn that went through (`out` of burn(), api/_lantern.js), told in the game's channel.
 * Resolves at once on Vercel (the rest after the answer).
 */
export async function announceBurn({ uid, name, avatar, tab, out, site, env }) {
  await tellPages('burn', { uid, name, avatar, tab, out, env });
  return later(
    (animated) =>
      tellBurn({
        uid,
        name,
        id: out.sticker?.id || out.sticker,
        shiny: Boolean(out.shiny),
        gained: out.gained,
        site,
        animated,
        env,
      }),
    'a burn',
  );
}

/** A merge that went through (`out` of merge(); `from` the rarity merged), told likewise. */
export async function announceMerge({ uid, name, avatar, tab, from, out, site, env }) {
  await tellPages('merge', { uid, name, avatar, tab, out, env });
  return later((animated) => tellMerge({ name, from, out, site, animated, env }), 'a merge');
}
