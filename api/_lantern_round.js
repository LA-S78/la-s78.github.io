// api/_lantern_round.js
// The spark round (owner, 2026-12-15; docs/LANTERN-PLAN.md, step S2): after a stoke in
// Discord, now and then, sparks rise from the beacon and WLO races to catch them.
//
//   - A stoke has a ROUND_CHANCE of starting one, at most one per ROUND_GAP_MS (a Steward can
//     start one at any time with /lantern action:sparks, but never two at once), and none while
//     an event runs: one won then is saved for the first stoke after it (owner, 2026-12-29).
//   - It runs in the game's own message (owner: "use it in the game's message", as the tree
//     game): for ROUND_STEPS steps the message's picture is the beacon's scene with five
//     coloured lanterns across the top and sparks rising towards them
//     (api/_lantern_sparkpic.js), and its buttons are 🔴 🟠 🟡 🟢 🔵. Then the beacon and its
//     buttons come back (`restore`). While a round runs, nothing else redraws the message.
//     Before its first step the message moves down to be the channel's newest (owner,
//     2026-12-21), as for an event, so the round is in sight (`move`).
//   - A lantern's button catches the spark at that lantern, then or a step before; the
//     earliest press keeps it (pressRace, as for a fallen sticker; HSETNX). A press with no spark there blocks that player for a moment, so
//     pressing every button doesn't pay. Presses get no reply (owner): at the end, everyone
//     who pressed is told privately what they caught and any Shiny they found (through the
//     token of their last press, good for 15 minutes).
//   - On the page too (step S4b, api/_lantern_page.js and js/lantern.js): the same round, its
//     sparks drawn by the page from the seed, its lanterns pressed there (lantern-catch). Every
//     catch, the start and the end are sent to the open pages through Ably (`publishRound`),
//     so they show who has caught what without asking; without Ably they ask every 2 s. A round
//     can run on the page alone when the game's message isn't posted (the test site).
//   - Each spark caught: CATCH_XP, COINS.spark coins (step S3), and for a player's first
//     SHINY_CATCHES of a round a SHINY_CHANCE of finding a Shiny sticker among the embers (a
//     sticker rolled as a drop, straight into the album, with its Shiny XP), at most one a round
//     (owner, 2026-12-19: 3% a spark, up to 15%; was 4% for every spark).
//   - At the end, everyone who caught a spark rolls for a sticker (owner, 2026-12-19): 100%
//     shared by sparks caught, each player's chance their share kept between 10% and 50%
//     (api/_lantern_events.js giftChance, as an event's helpers). Told in the summary, on the
//     page, and under the game's message with the scores.
//
// Store keys (ln:<live|dev|local>:…):
//   spark              JSON { id, seed, start, steps, channel, message, site, theme }: the latest
//   spark-lock         set while a round runs (the message isn't redrawn and no event starts meanwhile)
//   spark-gap          set for ROUND_GAP_MS after a round starts from a stoke
//   spark-saved        set when a stoke wins a round during an event: the first stoke with no
//                      event on starts it (a day at most)
//   spark:<id>:caught  hash spark index → uid (who caught it)
//   spark:<id>:score   hash uid → sparks caught;  spark:<id>:names  uid → name
//   spark:<id>:shiny   hash uid → Shiny found ("sticker|rarity|xp", comma-separated)
//   spark:<id>:reply   hash uid → "<language> <application id> <interaction token>" of their
//                      last press (for the summary; an hour)
//   spark-last         JSON { id, scores: [{ name, n }], prizes: [{ name, sticker, rarity }],
//                      at }: the last round's catches and stickers, shown
//                      on the game's message until 🔄 or the next round (owner, 2026-12-16)
// The round's other keys expire after a day.

import { noteEarned } from './_lantern_coins.js';
import { store } from './_map_session.js';
import { outgoingBody, outgoingChannel } from './_discord_send.js';
import { inLocale, say } from './_messages.js';
import { STICKERS } from './_lantern_stickers.js';
import {
  COINS,
  currentStickers,
  DROP_REVEAL_MARGIN_MS,
  RACE_MS,
  lanternPrefix,
  liftVeil,
  pressRace,
  queueAchievements,
  readBeacon,
  rollSticker,
  setVeil,
  stickerXp,
} from './_lantern.js';
import { countCmds } from './_lantern_stats.js';
import { flameOf } from './_lantern_flames.js';
import { ROUND_STEPS, STEP_MS, sparkInReach, stepAt } from './_lantern_sparks.js';
import { LANTERN_EMOJI, drawSparkFrame } from './_lantern_sparkpic.js';
import { lanternChannel, publishBoard, pushConfig } from './_board_push.js';
import { eventOn, giftChance } from './_lantern_events.js';
import { stickerCard } from './_lantern_notice.js';
import { alertLater } from './_lantern_alerts.js';

export { ROUND_STEPS };
export const ROUND_CHANCE = 0.2;
export const ROUNDS_FROM_STOKES = true; // owner, 2026-12-15: the picture look, in the message
export const ROUND_GAP_MS = 30 * 60 * 1000;
export const CATCH_XP = 5;
// owner, 2026-12-19: 4% (was 3%), with the drops' higher Shiny chance
export const SHINY_CHANCE = 0.04;
/** A player's catches in a round that may find a Shiny (SHINY_CHANCE each, one at most). */
export const SHINY_CATCHES = 5;
// Discord draws each step about this long after the site asks (as it does a fallen sticker), so
// the pages run a round shown in Discord this much later: the same spark is there for both
const PAGE_LAG_MS = DROP_REVEAL_MARGIN_MS;
const pageLag = (round) => (round.message ? PAGE_LAG_MS : 0);
// A press made just before the end may arrive this long after it; the round is only counted up
// once such a press has also had its race and been written down
const LATE_MS = 300;
const COUNT_UP_MS = PAGE_LAG_MS + LATE_MS + RACE_MS + 250;
const MISS_MS = 1500;
/** The least time between one player's presses (two fingers at once are one press). */
export const PRESS_MS = 200;
const DAY_S = 24 * 3600;

const API = 'https://discord.com/api/v10';

const keys = (env, id = '') => {
  const p = lanternPrefix(env);
  return {
    round: `${p}spark`,
    lock: `${p}spark-lock`,
    last: `${p}spark-last`,
    gap: `${p}spark-gap`,
    saved: `${p}spark-saved`,
    // Everything about a round's catches in one hash, read in one command at each of its
    // steps (2026-12-19: five hashes made a round cost ~100 commands): fields
    // c:<spark index> = who caught it, s:<uid> = their score, n:<uid> = their name,
    // h:<uid> = their Shiny finds, r:<uid> = where to send their summary, g:<uid> = the
    // sticker they found at the end ("sticker|rarity|xp|dupe"), prized = the end's roll done
    state: `${p}spark:${id}`,
    miss: (uid) => `${p}spark:${id}:miss:${uid}`,
  };
};

const hash = (flat) => {
  const h = {};
  for (let i = 0; i + 1 < (flat || []).length; i += 2) h[flat[i]] = flat[i + 1];
  return h;
};

/** The last round's catches ({ id, scores, at }), or null: shown under the game's message. */
export async function lastRound({ env = process.env } = {}) {
  const [raw] = await store([['GET', keys(env).last]], { env });
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Takes the last round's catches off the game's message (🔄, or a new round). */
export async function clearLastRound({ env = process.env } = {}) {
  await store([['DEL', keys(env).last]], { env });
}

/** Whether a round is running now (the game's message shows it). */
export async function roundRunning({ env = process.env } = {}) {
  const [lock] = await store([['GET', keys(env).lock]], { env });
  return Boolean(lock);
}

/** The latest round as stored, or null. */
export async function readRound({ env = process.env } = {}) {
  const [raw] = await store([['GET', keys(env).round]], { env });
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Who has caught what in a round: { caught: Set of spark indexes, score, names, shiny:
 * { uid: [{ sticker, rarity, xp }] }, reply: { uid: { lang, app, token } } }.
 */
export async function roundState(id, { env = process.env } = {}) {
  const [flat] = await store([['HGETALL', keys(env, id).state]], { env });
  const all = hash(flat);
  const part = (prefix) =>
    Object.fromEntries(
      Object.entries(all)
        .filter(([f]) => f.startsWith(prefix))
        .map(([f, v]) => [f.slice(prefix.length), v]),
    );
  const [caught, score, names, shiny, reply, prize] = ['c:', 's:', 'n:', 'h:', 'r:', 'g:'].map(
    part,
  );
  const found = (text) =>
    String(text)
      .split(',')
      .filter(Boolean)
      .map((one) => {
        const [sticker, rarity, xp] = one.split('|');
        return { sticker, rarity, xp: Number(xp) || 0 };
      });
  return {
    caught: new Set(Object.keys(caught).map(Number)),
    score: Object.fromEntries(Object.entries(score).map(([u, n]) => [u, Number(n)])),
    names,
    shiny: Object.fromEntries(Object.entries(shiny).map(([u, t]) => [u, found(t)])),
    prizes: Object.fromEntries(
      Object.entries(prize).map(([u, t]) => {
        const [sticker, rarity, xp, dupe] = String(t).split('|');
        return [u, { sticker, rarity, xp: Number(xp) || 0, duplicate: dupe === '1' }];
      }),
    ),
    reply: Object.fromEntries(
      Object.entries(reply).map(([u, t]) => {
        const [lang, app, token] = String(t).split(' ');
        return [u, { lang, app, token }];
      }),
    ),
  };
}

const EMPTY = { caught: new Set(), score: {}, names: {}, shiny: {}, reply: {}, prizes: {} };

/** Who has caught how many, by name (no IDs), most first. */
const scoresOf = (state) =>
  Object.entries(state.score)
    .filter(([, n]) => n > 0)
    .map(([uid, n]) => ({ name: state.names[uid] || '?', n }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));

/** The stickers found at a round's end, by name (no IDs). */
const prizesOf = (state) =>
  Object.entries(state.prizes || {}).map(([uid, p]) => ({
    name: state.names[uid] || '?',
    sticker: p.sticker,
    rarity: p.rarity,
  }));

/**
 * The Shiny stickers caught during a round, by name (no IDs), for the lasting recap and the
 * pages (owner, 2026-12-20: the recap showed only the end's stickers).
 */
const shinyOf = (state) =>
  Object.entries(state.shiny || {}).flatMap(([uid, list]) =>
    list.map((f) => ({ name: state.names[uid] || '?', sticker: f.sticker, rarity: f.rarity })),
  );

/**
 * The end's roll (pure): [{ uid, sticker }] for those who caught sparks, each with giftChance
 * of their share of the round's catches. `rand`: each chance, then each sticker.
 */
export function rollPrizes(score, { rand = Math.random, stickers = STICKERS } = {}) {
  const all = Object.entries(score).filter(([, n]) => n > 0);
  const total = all.reduce((t, [, n]) => t + n, 0);
  const out = [];
  for (const [uid, n] of all) {
    if (rand() < giftChance(n / total)) out.push({ uid, sticker: rollSticker(rand, stickers) });
  }
  return out;
}

/**
 * The end's stickers into the albums, once (the first to get here: `prized`). Returns the
 * round's state with them.
 */
// KEYS[1] the round's state, KEYS[2..] the winners; ARGV their stickers, in the same order.
// Their copies now, or nothing if the prizes were given already.
const PRIZE_SCRIPT = `
if redis.call('HSETNX', KEYS[1], 'prized', '1') == 0 then return false end
local out = {}
for i = 2, #KEYS do out[i - 1] = redis.call('HINCRBY', KEYS[i], 'c:' .. ARGV[i - 1], 1) end
return out`;

// A round's one Shiny for a player: taken (KEYS[1] the round's state, ARGV[1] their field) and
// the sticker put in their album (KEYS[2], ARGV[2]) together. Their copies now, or 0 if they
// had this round's already.
const SHINY_SCRIPT = `
if redis.call('HSETNX', KEYS[1], ARGV[1], '1') == 0 then return 0 end
return redis.call('HINCRBY', KEYS[2], ARGV[2], 1)`;

export async function givePrizes(round, state, { rand = Math.random, env = process.env } = {}) {
  const k = keys(env, round.id);
  // Marked and given in one script (2026-12-24: the mark was saved first and each sticker by
  // its own request, so a failure part-way left the later winners with nothing, for good)
  const [[already]] = await store([['HMGET', k.state, 'prized']], { env });
  if (already) return roundState(round.id, { env });
  const prizes = rollPrizes(state.score, { rand, stickers: await currentStickers({ env }) });
  const players = prizes.map(({ uid }) => `${lanternPrefix(env)}p:${uid}`);
  const [counts] = await store(
    [
      [
        'EVAL',
        PRIZE_SCRIPT,
        1 + players.length,
        k.state,
        ...players,
        ...prizes.map((p) => p.sticker.id),
      ],
    ],
    { env },
  );
  if (!Array.isArray(counts)) return roundState(round.id, { env });
  for (const [i, { uid, sticker }] of prizes.entries()) {
    const player = players[i];
    const dupe = Number(counts[i]) > 1;
    const xp = stickerXp(sticker.rarity, { duplicate: dupe });
    await store(
      [
        ['HINCRBY', player, 'xp', xp],
        ...countCmds(lanternPrefix(env), uid, 'stickers', 1),
        ['HSET', k.state, `g:${uid}`, `${sticker.id}|${sticker.rarity}|${xp}|${dupe ? 1 : 0}`],
      ],
      { env },
    );
    // A new kind could bring an achievement: told with their next stoke or claim
    if (!dupe) await queueAchievements(uid, { env });
  }
  return prizes.length ? roundState(round.id, { env }) : state;
}

/** A round as the page gets it: enough to draw its sparks itself, and the catches so far. */
export const roundFeed = (round, state, { over = false } = {}) => ({
  id: round.id,
  seed: round.seed,
  start: round.start + pageLag(round),
  steps: round.steps,
  caught: [...state.caught].sort((a, b) => a - b),
  scores: scoresOf(state),
  ...(over ? { over: true, prizes: prizesOf(state), shiny: shinyOf(state) } : {}),
});

/** Tells the open pages (Ably) how the round stands; nothing without Ably (they ask instead). */
export async function publishRound(round, state, { over = false, env = process.env } = {}) {
  const cfg = pushConfig(env);
  if (!cfg || !round?.start) return false;
  return publishBoard(
    cfg,
    lanternChannel(env),
    { ...roundFeed(round, state, { over }), now: Date.now() },
    'round',
  );
}

/** The round running now, for the page (null when none). */
export async function roundForPage({ env = process.env, now = Date.now() } = {}) {
  const [lock, raw] = await store(
    [
      ['GET', keys(env).lock],
      ['GET', keys(env).round],
    ],
    { env },
  );
  let round = null;
  try {
    round = lock && raw ? JSON.parse(raw) : null;
  } catch {
    round = null;
  }
  if (!round?.start || now >= round.start + pageLag(round) + round.steps * STEP_MS) return null;
  return roundFeed(round, await roundState(round.id, { env }));
}

/** The game's message during a round (English, as every shared post), its picture attached. */
export function roundPayload(round, state, filename) {
  return inLocale('en', () => {
    const caught = scoresOf(state);
    const lines = [say('bot_lantern.round_help')];
    if (caught.length) lines.push(`🏮 ${caught.map((c) => `${c.name} ${c.n}`).join(' · ')}`);
    return {
      embeds: [
        {
          title: say('bot_lantern.round_title'),
          description: lines.join('\n'),
          color: 0xf0812a,
          image: { url: `attachment://${filename}` },
        },
      ],
      components: [
        {
          type: 1,
          components: LANTERN_EMOJI.map((emoji, col) => ({
            type: 2,
            style: 2,
            custom_id: `lantern:catch:${round.id}:${col}`,
            emoji: { name: emoji },
          })),
        },
      ],
      attachments: [{ id: 0, filename }],
      allowed_mentions: { parse: [] },
    };
  });
}

/** Draws a step and puts it in the game's message. Returns Discord's response. */
async function showStep(round, step, state) {
  const webp = await drawSparkFrame({
    site: round.site,
    theme: round.theme,
    flame: round.flame || '',
    seed: round.seed,
    step,
    steps: round.steps,
    gone: state.caught,
  });
  // A new name each step, so no app shows an old copy
  const filename = `sparks-${round.id}-${step}.webp`;
  const body = new FormData();
  body.append('payload_json', JSON.stringify(outgoingBody(roundPayload(round, state, filename))));
  body.append('files[0]', new Blob([webp], { type: 'image/webp' }), filename);
  const channel = outgoingChannel(round.channel);
  return fetch(`${API}/channels/${channel}/messages/${round.message}`, {
    method: 'PATCH',
    headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
    body,
    signal: AbortSignal.timeout(4000),
  });
}

/**
 * Starts a round in the game's message, when the dice and the gap allow (`force`: a Steward,
 * no dice, no gap; never two at once). Shows its first step and returns the round, or null.
 * Without the message (not posted: the test site), the round runs on the page alone.
 * `move`: called once the round is sure to start, before its first step; it moves the game's
 * message down to be the channel's newest and returns where it is now (or null: as it was).
 * @param {{post: {channel, message}, site: string, theme: string, move?: Function}} p
 */
export async function startRound({
  post,
  site,
  theme,
  move = null,
  force = false,
  fromStokes = ROUNDS_FROM_STOKES,
  rand = Math.random,
  now = Date.now(),
  env = process.env,
}) {
  const inMessage = Boolean(post?.channel && post?.message);
  if (!force && !fromStokes) return null;
  const k = keys(env);
  if (!force) {
    // Won by this stoke's dice, or saved by one during an event
    const won = rand() < ROUND_CHANCE;
    if (!won && !(await store([['EXISTS', k.saved]], { env }))[0]) return null;
    // Not while an event runs: the round takes the message, and with it the event's picture and
    // buttons, for 30 seconds. A win is saved for the first stoke with no event on, one at most,
    // and only if a round could have started now (owner, 2026-12-29)
    if (eventOn((await readBeacon({ env })).beacon, now)) {
      if (won && !(await store([['EXISTS', k.gap]], { env }))[0])
        await store([['SET', k.saved, String(now), 'EX', DAY_S]], { env });
      return null;
    }
  }
  // The gap first (a stoke's round only), then the lock: a refused gap takes no lock
  if (!force) {
    const [gap] = await store([['SET', k.gap, String(now), 'NX', 'PX', ROUND_GAP_MS]], { env });
    if (gap !== 'OK') return null; // a round started less than ROUND_GAP_MS ago
  }
  const runMs = ROUND_STEPS * STEP_MS + 15000;
  const [lock] = await store([['SET', k.lock, String(now), 'NX', 'PX', runMs]], { env });
  // (the gap is given back when no round starts after all: it used to be kept, so a stoke's
  // round that met a running one, or that Discord refused, stopped every other for 30 minutes)
  const noRound = async () => {
    await store([['DEL', k.lock], ...(force ? [] : [['DEL', k.gap]])], { env }).catch(() => {});
    return null;
  };
  if (lock !== 'OK') {
    if (!force) await store([['DEL', k.gap]], { env }).catch(() => {});
    return null; // one is running
  }
  // An event that began since the look above (none can from here on: the lock stops it)
  if (!force && eventOn((await readBeacon({ env })).beacon, now)) {
    await store([['SET', k.saved, String(now), 'EX', DAY_S]], { env });
    return noRound();
  }
  if (inMessage && move) {
    // (the lock is held, so nothing else redraws the message meanwhile)
    const moved = await move().catch((err) => {
      console.error('Spark round: the message was not moved:', err.message);
      return null;
    });
    if (moved?.channel && moved?.message) post = moved;
  }
  // The fire in the round's picture burns as the beacon does: the last stoker's flame
  const flame = inMessage
    ? await readBeacon({ env })
        .then((x) => flameOf(x.beacon?.last?.flame) || '')
        .catch(() => '')
    : '';
  const round = {
    id: `${now.toString(36)}${Math.floor(rand() * 1296).toString(36)}`,
    seed: Math.floor(rand() * 2 ** 31),
    steps: ROUND_STEPS,
    channel: inMessage ? post.channel : null,
    message: inMessage ? post.message : null,
    site,
    theme,
    ...(flame ? { flame } : {}),
  };
  if (inMessage) {
    let shown = null;
    try {
      shown = await showStep(round, 0, EMPTY);
    } catch (err) {
      console.error('Spark round: not shown:', err.message);
    }
    if (!shown?.ok) {
      if (shown) console.error('Spark round: not shown:', shown.status);
      return noRound();
    }
  }
  round.start = inMessage ? Date.now() : now;
  await store(
    [
      ['SET', k.round, JSON.stringify(round), 'EX', DAY_S],
      ['DEL', k.last], // the last round's catches make way for this one's
      ...(force ? [] : [['DEL', k.saved]]), // (a saved round has now had its turn)
    ],
    { env },
  );
  // The waiting sticker goes until the end (owner, 2026-12-31): Discord's message has no Claim
  // button now, and the pages did. The lock's own time, should the round never get there
  await setVeil({ id: round.id, from: round.start, until: round.start + runMs, env }).catch((err) =>
    console.error('Spark round: the sticker was not hidden:', err.message),
  );
  await publishRound(round, EMPTY, { env });
  // Phone alerts (api/_lantern_alerts.js): only worth it while the round runs (30 s)
  await alertLater('round', {
    prefix: lanternPrefix(env),
    env,
    ttl: Math.floor((round.start + ROUND_STEPS * STEP_MS - Date.now()) / 1000),
  });
  return round;
}

/** A player's summary at the end (their language): what they caught, and any Shiny. */
export function summaryText(state, uid) {
  const n = state.score[uid] || 0;
  const lines = [
    n
      ? say('bot_lantern.round_you_caught_coins', { n, xp: n * CATCH_XP, coins: n * COINS.spark })
      : say('bot_lantern.round_you_none'),
  ];
  const prize = state.prizes?.[uid];
  if (prize) {
    lines.push(
      say(
        prize.duplicate ? 'bot_lantern.round_you_sticker_dupe' : 'bot_lantern.round_you_sticker',
        {
          sticker: STICKERS.find((x) => x.id === prize.sticker)?.name || prize.sticker,
          rarity: say(`bot_lantern.rarity_${prize.rarity}`),
          xp: prize.xp,
        },
      ),
    );
  }
  for (const s of state.shiny[uid] || []) {
    lines.push(
      say('bot_lantern.round_you_shiny', {
        sticker: STICKERS.find((x) => x.id === s.sticker)?.name || s.sticker,
        rarity: say(`bot_lantern.rarity_${s.rarity}`),
        xp: s.xp,
      }),
    );
  }
  return lines.join('\n');
}

/**
 * The stickers a player found in a round, as cards (owner, 2026-12-19: pictures, as a claim's;
 * a Shiny with effects moving): the end's sticker, then any Shiny among the embers.
 */
export function summaryCards(state, uid, site) {
  const cards = [];
  const prize = state.prizes?.[uid];
  if (prize) cards.push(stickerCard({ site, sticker: prize.sticker, icon: '🎁' }));
  for (const s of state.shiny[uid] || []) {
    cards.push(stickerCard({ site, sticker: s.sticker, shiny: true }));
  }
  return cards;
}

/**
 * Runs a round to its end: a picture every STEP_MS with the sparks and the catches, then
 * `restore(drawn)` (the game's message as it was; liftVeil) and everyone's private summary. For Vercel's
 * waitUntil.
 */
export async function runRound(round, { restore, env = process.env } = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
  for (let step = 1; round.message && step < round.steps; step++) {
    await sleep(round.start + step * STEP_MS - Date.now());
    try {
      const res = await showStep(round, step, await roundState(round.id, { env }));
      if (res.status === 429) {
        const after = Number((await res.json().catch(() => ({}))).retry_after) || 1;
        await sleep(Math.min(after, 2) * 1000);
      } else if (!res.ok) console.warn('Spark round step:', step, res.status);
    } catch (err) {
      console.warn('Spark round step:', step, err.message);
    }
  }
  await sleep(round.start + round.steps * STEP_MS + COUNT_UP_MS - Date.now());
  // Its catches stay on the game's message once it's restored (owner, 2026-12-16: "the
  // scores should get added there somewhere"), until 🔄 or the next round
  let state = await roundState(round.id, { env });
  try {
    state = await givePrizes(round, state, { env });
  } catch (err) {
    console.error('Spark round stickers:', err);
  }
  const last = {
    id: round.id,
    scores: scoresOf(state),
    shiny: shinyOf(state),
    prizes: prizesOf(state),
    at: Date.now(),
  };
  await store(
    [
      ['SET', keys(env).last, JSON.stringify(last), 'EX', DAY_S],
      ['DEL', keys(env).lock],
    ],
    { env },
  ).catch(() => null);
  // (with the message, any sticker the round hid)
  await liftVeil({ id: round.id, restore, env }).catch((err) =>
    console.error('Spark round restore:', err),
  );
  // The pages: the round's end; everyone who pressed in Discord: privately, what they caught
  // (the page tells its own players)
  await publishRound(round, state, { over: true, env });
  await Promise.all(
    Object.entries(state.reply).map(([uid, { lang, app, token }]) =>
      fetch(`${API}/webhooks/${app}/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: inLocale(lang, () => summaryText(state, uid)),
          embeds: summaryCards(state, uid, round.site || 'https://la-s78.app'),
          flags: 64,
        }),
        signal: AbortSignal.timeout(4000),
      })
        .then((r) => !r.ok && console.warn('Spark round summary:', r.status))
        .catch((err) => console.warn('Spark round summary:', err.message)),
    ),
  );
}

/**
 * A lantern pressed (lantern:catch:<round>:<col>). The press is remembered for the summary
 * (`reply`: { lang, app, token }). Returns { result }: 'over' (ended, or not the latest),
 * 'quick' (too soon after a miss), 'none' (no spark there; blocked for MISS_MS), 'taken'
 * (someone pressed first) or 'caught' ({ xp, shiny? }). `at`: when it was pressed
 * (api/_press_stamp.js), which is what it's judged by; `page`: pressed on a page, not in Discord.
 */
export async function catchSpark({
  roundId,
  col,
  uid,
  name,
  reply = null,
  page = false,
  now = Date.now(),
  at = now,
  where = '??',
  rand = Math.random,
  env = process.env,
}) {
  const round = await readRound({ env });
  if (!round || round.id !== roundId) return { result: 'over' };
  const start = round.start + (page ? pageLag(round) : 0);
  const step = stepAt(start, at, round.steps);
  if (step < 0 || step >= round.steps) return { result: 'over' };
  if (now >= start + round.steps * STEP_MS + LATE_MS) return { result: 'over' }; // counted up
  const k = keys(env, round.id);
  const cleanName = String(name).slice(0, 60);
  const remember = [
    [
      'HSET',
      k.state,
      `n:${uid}`,
      cleanName,
      ...(reply?.app && reply?.token
        ? [`r:${uid}`, `${reply.lang || 'en'} ${reply.app} ${reply.token}`]
        : []),
    ],
    ['EXPIRE', k.state, DAY_S],
  ];
  const missKey = k.miss(uid);
  // One press at a time for each player (2026-12-23: the miss was read here and only set
  // after, so five presses sent at once, a lantern each, all got through and one always
  // caught): the first of a burst takes this, the rest are too quick
  const [first, blocked] = await store(
    [['SET', `${missKey}:p`, '1', 'NX', 'PX', PRESS_MS], ['GET', missKey], ...remember],
    { env },
  );
  if (first !== 'OK' || blocked) return { result: 'quick' };
  const index = sparkInReach(round.seed, step, col, { steps: round.steps });
  if (index < 0) {
    await store([['SET', missKey, '1', 'PX', MISS_MS]], { env });
    return { result: 'none' };
  }
  // The earliest press of those that arrive within RACE_MS catches it, wherever its player is
  const race = await pressRace(`${round.id}:${index}`, {
    uid,
    name: cleanName,
    at,
    kind: 'spark',
    where,
    env,
  });
  if (!race.won) return { result: 'taken' };
  const [won] = await store([['HSETNX', k.state, `c:${index}`, uid]], { env });
  if (Number(won) !== 1) return { result: 'taken' };
  const player = `${lanternPrefix(env)}p:${uid}`;
  const [n, hadShiny] = await store(
    [
      ['HINCRBY', k.state, `s:${uid}`, 1],
      ['HGET', k.state, `h:${uid}`],
    ],
    { env },
  );
  const cmds = [
    ['HSET', player, 'name', cleanName],
    ['HINCRBY', player, 'coins', COINS.spark],
  ];
  let xp = CATCH_XP;
  let shiny = null;
  // Only their first SHINY_CATCHES catches, and one Shiny a round
  if (Number(n) <= SHINY_CATCHES && !hadShiny && rand() < SHINY_CHANCE) {
    // Found among the embers: a sticker rolled as a drop, Shiny, straight into the album
    const sticker = rollSticker(rand, await currentStickers({ env }));
    // The round's one Shiny is taken and given in one script (2026-12-24: "had one?" was read
    // above and written below, so two catches a fifth of a second apart could both give one)
    const [count] = await store(
      [['EVAL', SHINY_SCRIPT, 2, k.state, player, `hs:${uid}`, `c:${sticker.id}`]],
      { env },
    );
    if (Number(count) > 0) {
      const shinyXp = stickerXp(sticker.rarity, { shiny: true, duplicate: Number(count) > 1 });
      shiny = { sticker, rarity: sticker.rarity, xp: shinyXp };
      xp += shinyXp;
      const entry = `${sticker.id}|${sticker.rarity}|${shinyXp}`;
      cmds.push(
        ...countCmds(lanternPrefix(env), uid, 'stickers', 1),
        ...countCmds(lanternPrefix(env), uid, 'shiny', 1),
        ['HINCRBY', player, `s:${sticker.id}`, 1],
        ['HSET', k.state, `h:${uid}`, entry],
      );
    }
  }
  cmds.push(['HINCRBY', player, 'xp', xp]);
  await store(cmds, { env });
  await noteEarned('spark', COINS.spark, { env });
  // A Shiny could bring an achievement: told with their next stoke or claim
  if (shiny) await queueAchievements(uid, { env });
  // The open pages see the catch at once
  if (pushConfig(env)) await publishRound(round, await roundState(round.id, { env }), { env });
  return { result: 'caught', xp, coins: COINS.spark, ...(shiny ? { shiny } : {}) };
}
