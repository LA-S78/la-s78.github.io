// api/_lantern_round.js
// The spark round (owner, 2026-12-15; docs/LANTERN-PLAN.md, step S2): after a stoke in
// Discord, now and then, sparks rise from the beacon and WLO races to catch them.
//
//   - A stoke has a ROUND_CHANCE of starting one, at most one per ROUND_GAP_MS (a Steward can
//     start one at any time with /lantern action:sparks, but never two at once).
//   - The round is its own message under the game's (Discord's newer layout, Components V2:
//     the 5 lanterns sit above the sparks, and such a message can't turn back into the game's
//     kind). The previous round's message is removed, so the channel keeps one at most.
//   - Sparks rise a row every STEP_MS (api/_lantern_sparks.js draws them from the round's
//     seed). A 🏮 catches the spark in its column's top row, then or a step before; the first
//     press wins it (HSETNX). A press with no spark there blocks that player for a moment,
//     so pressing every lantern doesn't pay.
//   - Each spark caught: CATCH_XP, and a SHINY_CHANCE of finding a Shiny sticker among the
//     embers (a sticker rolled as a drop, straight into the album, with its Shiny XP).
//   - At the end the message shows who caught what, without buttons.
//
// Store keys (ln:<live|dev|local>:…):
//   spark              JSON { id, seed, start, steps, channel, message }: the latest round
//   spark-lock         set while a round runs
//   spark-gap          set for ROUND_GAP_MS after a round starts from a stoke
//   spark:<id>:caught  hash spark index → uid (who caught it)
//   spark:<id>:score   hash uid → sparks caught;  spark:<id>:names  uid → name
//   spark:<id>:shiny   hash uid → sticker ids found (comma-separated)
// The round's keys expire after a day.

import { store } from './_map_session.js';
import { sendMessage } from './_discord_send.js';
import { inLocale, say } from './_messages.js';
import { STICKERS } from './_lantern_stickers.js';
import { currentStickers, lanternPrefix, rollSticker, stickerXp } from './_lantern.js';
import {
  COLS,
  COMPONENTS_V2,
  STEP_MS,
  VARIANTS,
  gridAt,
  gridText,
  sparkInReach,
  stepAt,
} from './_lantern_sparks.js';

export const ROUND_CHANCE = 0.2;
// Rounds from stokes are off until the owner has tried the two looks (emoji grid or the
// picture) and chosen; Stewards can still start one with /lantern action:sparks
export const ROUNDS_FROM_STOKES = false;
export const ROUND_GAP_MS = 30 * 60 * 1000;
export const ROUND_STEPS = 15; // 30 seconds
export const CATCH_XP = 5;
export const SHINY_CHANCE = 0.04;
const MISS_MS = 1500;
const DAY_S = 24 * 3600;
// The grid's spacing: the layout test's B until the owner picks one (S1)
export const ROUND_SPACING = 'b';

const API = 'https://discord.com/api/v10';

const keys = (env, id = '') => {
  const p = lanternPrefix(env);
  return {
    round: `${p}spark`,
    lock: `${p}spark-lock`,
    gap: `${p}spark-gap`,
    caught: `${p}spark:${id}:caught`,
    score: `${p}spark:${id}:score`,
    names: `${p}spark:${id}:names`,
    shiny: `${p}spark:${id}:shiny`,
  };
};

const hash = (flat) => {
  const h = {};
  for (let i = 0; i + 1 < (flat || []).length; i += 2) h[flat[i]] = flat[i + 1];
  return h;
};

/** The latest round as stored, or null. */
export async function readRound({ env = process.env } = {}) {
  const [raw] = await store([['GET', keys(env).round]], { env });
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** Who has caught what in a round: { caught: Set of spark indexes, score, names, shiny }. */
export async function roundState(id, { env = process.env } = {}) {
  const k = keys(env, id);
  const [caught, score, names, shiny] = await store(
    [
      ['HGETALL', k.caught],
      ['HGETALL', k.score],
      ['HGETALL', k.names],
      ['HGETALL', k.shiny],
    ],
    { env },
  );
  return {
    caught: new Set(Object.keys(hash(caught)).map(Number)),
    score: Object.fromEntries(Object.entries(hash(score)).map(([u, n]) => [u, Number(n)])),
    names: hash(names),
    shiny: Object.fromEntries(
      Object.entries(hash(shiny)).map(([u, ids]) => [u, String(ids).split(',').filter(Boolean)]),
    ),
  };
}

const stickerName = (id) => STICKERS.find((s) => s.id === id)?.name || id;

/** Catchers, most sparks first: [{ uid, name, n }]. */
const ranking = (state) =>
  Object.entries(state.score)
    .filter(([, n]) => n > 0)
    .map(([uid, n]) => ({ uid, name: state.names[uid] || '?', n }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));

/**
 * The round's message at a step (English, as every shared post): running, the lanterns above
 * the sparks and who has caught some so far; over (step ≥ steps), the results, no buttons.
 */
export function roundMessage(round, step, state) {
  return inLocale('en', () => {
    const over = step >= round.steps;
    const parts = [];
    const caught = ranking(state);
    if (!over) {
      parts.push({ type: 10, content: say('bot_lantern.spark_round_title') });
      if (caught.length) {
        const line = caught.map((c) => `${c.name} ${c.n}`).join(' · ');
        parts.push({ type: 10, content: `🏮 ${line}` });
      }
      parts.push({
        type: 1,
        components: Array.from({ length: COLS }, (_, col) => ({
          type: 2,
          style: 2,
          custom_id: `lantern:catch:${round.id}:${col}`,
          emoji: { name: '🏮' },
        })),
      });
      const grid = gridAt(round.seed, step, { steps: round.steps, gone: state.caught });
      parts.push({ type: 10, content: gridText(grid, VARIANTS[ROUND_SPACING]) });
    } else {
      const lines = [say('bot_lantern.spark_round_over')];
      if (!caught.length) lines.push(say('bot_lantern.spark_round_nobody'));
      for (const c of caught) {
        lines.push(
          say('bot_lantern.spark_round_line', { name: c.name, n: c.n, xp: c.n * CATCH_XP }),
        );
      }
      for (const c of caught) {
        for (const id of state.shiny[c.uid] || []) {
          lines.push(
            say('bot_lantern.spark_round_shiny', { name: c.name, sticker: stickerName(id) }),
          );
        }
      }
      parts.push({ type: 10, content: lines.join('\n') });
    }
    return {
      flags: COMPONENTS_V2,
      components: [{ type: 17, accent_color: over ? 0x5d6168 : 0xf0812a, components: parts }],
      allowed_mentions: { parse: [] },
    };
  });
}

/**
 * Starts a round in the game's channel, when the dice and the gap allow (`force`: a Steward,
 * no dice, no gap; never two at once). Posts its message (the previous round's removed) and
 * returns the round, or null when none starts.
 */
export async function startRound({
  channel,
  force = false,
  fromStokes = ROUNDS_FROM_STOKES,
  rand = Math.random,
  now = Date.now(),
  env = process.env,
}) {
  if (!channel) return null;
  if (!force && (!fromStokes || rand() >= ROUND_CHANCE)) return null;
  const k = keys(env);
  const runMs = ROUND_STEPS * STEP_MS + 15000;
  // The gap first (a stoke's round only), then the lock: a refused gap takes no lock
  if (!force) {
    const [gap] = await store([['SET', k.gap, String(now), 'NX', 'PX', ROUND_GAP_MS]], { env });
    if (gap !== 'OK') return null; // a round started less than ROUND_GAP_MS ago
  }
  const [lock] = await store([['SET', k.lock, String(now), 'NX', 'PX', runMs]], { env });
  if (lock !== 'OK') return null; // one is running
  const previous = await readRound({ env });
  const round = {
    id: `${now.toString(36)}${Math.floor(rand() * 1296).toString(36)}`,
    seed: Math.floor(rand() * 2 ** 31),
    steps: ROUND_STEPS,
    channel,
  };
  const empty = { caught: new Set(), score: {}, names: {}, shiny: {} };
  const sent = await sendMessage(channel, roundMessage(round, 0, empty));
  if (!sent.ok) {
    await store([['DEL', k.lock]], { env });
    console.error('Spark round: could not post', sent.status);
    return null;
  }
  round.message = (await sent.json()).id;
  round.start = Date.now();
  await store([['SET', k.round, JSON.stringify(round), 'EX', DAY_S]], { env });
  if (previous?.channel && previous?.message) {
    await fetch(`${API}/channels/${previous.channel}/messages/${previous.message}`, {
      method: 'DELETE',
      headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` },
      signal: AbortSignal.timeout(3000),
    }).catch(() => null);
  }
  return round;
}

/**
 * Runs a round to its end: the message edited every STEP_MS with the sparks and the catches,
 * then the results. For Vercel's waitUntil (the press is answered first).
 */
export async function runRound(round, { env = process.env } = {}) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
  for (let step = 1; step <= round.steps; step++) {
    await sleep(round.start + step * STEP_MS - Date.now());
    try {
      const state = await roundState(round.id, { env });
      const res = await sendMessage(round.channel, roundMessage(round, step, state), {
        messageId: round.message,
        timeoutMs: 2500,
      });
      if (res.status === 429) {
        const after = Number((await res.json().catch(() => ({}))).retry_after) || 1;
        await sleep(Math.min(after, 2) * 1000);
      } else if (!res.ok) console.warn('Spark round edit:', step, res.status);
    } catch (err) {
      console.warn('Spark round edit:', step, err.message);
    }
  }
  await store([['DEL', keys(env).lock]], { env }).catch(() => null);
}

/**
 * A 🏮 pressed (lantern:catch:<round>:<col>). Returns { result } with result:
 *   'over'   the round has ended (or isn't the latest)
 *   'quick'  pressed again too soon after a miss
 *   'none'   no spark in reach of that lantern (the player is blocked for MISS_MS)
 *   'taken'  someone was first: { by } their name
 *   'caught' { xp, xpTotal, shiny?: { sticker, rarity, xp } }
 */
export async function catchSpark({
  roundId,
  col,
  uid,
  name,
  now = Date.now(),
  rand = Math.random,
  env = process.env,
}) {
  const round = await readRound({ env });
  if (!round || round.id !== roundId) return { result: 'over' };
  const step = stepAt(round.start, now, round.steps);
  if (step < 0 || step >= round.steps) return { result: 'over' };
  const k = keys(env, round.id);
  const missKey = `${k.caught}:miss:${uid}`;
  const [blocked] = await store([['GET', missKey]], { env });
  if (blocked) return { result: 'quick' };
  const index = sparkInReach(round.seed, step, col, { steps: round.steps });
  if (index < 0) {
    await store([['SET', missKey, '1', 'PX', MISS_MS]], { env });
    return { result: 'none' };
  }
  const [won] = await store(
    [
      ['HSETNX', k.caught, String(index), uid],
      ['EXPIRE', k.caught, DAY_S],
    ],
    { env },
  );
  if (Number(won) !== 1) {
    const [byUid] = await store([['HGET', k.caught, String(index)]], { env });
    const [by] = await store([['HGET', k.names, byUid || '']], { env });
    return { result: 'taken', by: by || '?' };
  }
  const player = `${lanternPrefix(env)}p:${uid}`;
  const cleanName = String(name).slice(0, 60);
  const cmds = [
    ['HINCRBY', k.score, uid, 1],
    ['HSET', k.names, uid, cleanName],
    ['EXPIRE', k.score, DAY_S],
    ['EXPIRE', k.names, DAY_S],
    ['HSET', player, 'name', cleanName],
  ];
  let xp = CATCH_XP;
  let shiny = null;
  if (rand() < SHINY_CHANCE) {
    // Found among the embers: a sticker rolled as a drop, Shiny, straight into the album
    const sticker = rollSticker(rand, await currentStickers({ env }));
    const [count] = await store([['HINCRBY', player, `c:${sticker.id}`, 1]], { env });
    const shinyXp = stickerXp(sticker.rarity, { shiny: true, duplicate: Number(count) > 1 });
    shiny = { sticker, rarity: sticker.rarity, xp: shinyXp };
    xp += shinyXp;
    const [had] = await store([['HGET', k.shiny, uid]], { env });
    cmds.push(
      ['HINCRBY', player, `s:${sticker.id}`, 1],
      ['HSET', k.shiny, uid, had ? `${had},${sticker.id}` : sticker.id],
      ['EXPIRE', k.shiny, DAY_S],
    );
  }
  cmds.push(['HINCRBY', player, 'xp', xp]);
  const out = await store(cmds, { env });
  return { result: 'caught', xp, xpTotal: Number(out.at(-1)), ...(shiny ? { shiny } : {}) };
}
