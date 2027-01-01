// api/_lantern_practice.js
// The practice fire (owner, 2026-12-29): a post in a Discord thread where anyone can start any of
// the Lantern's events, a fallen sticker or a spark round, to learn its buttons "without the
// pressure of ~20 players competing with them". Shared by whoever is in the thread, with
// pretend players (🎭) who finish an event a few seconds after the last press.
//
//   - NOTHING IS EARNED, and nothing of the game is touched (owner: "skip most of the wiring that
//     would touch data"). Only the rules that work out a press (the pure `apply…` functions of
//     api/_lantern_events.js) are used, on a made-up fire, never the ones that pay. Don't import
//     those here (wish, grab, shield, chipIn, settleEvents, stoke, claim, catchSpark…), nor
//     readBeacon, readPlayer or savePost: no player's record and no real fire is read or written.
//     So it's not in the spark rounds' "Close races", the engagement numbers or the alerts, and
//     the 1- and 5-minute checks don't know of it.
//   - Its one note in the store: `ln:<…>:practice:<message id>`, what is running in that post and
//     who has pressed, gone KEEP_S after the last press. (`practice-post:<channel>` is the ID of
//     the post there, for /fire-demo. The list of event pictures already
//     made, `pics`, is the game's own, shared so none is made twice.)
//   - Every edit goes through the press's own token (good for 15 minutes), so the bot needs no
//     permission in the thread (but to see it, to remove the old post when it's brought down). One function at most waits for each practice, half a minute at most.
//
// The game's page has one too (owner, 2026-12-31), for one player alone, behind "Practise events":
// `practiceOnPage` below. Nothing at all is stored for it: the page keeps the note, sends it with
// each press, and gets the next one back.
//
// Buttons: practice:pick (the menu) | practice:<the game's own button>[:<spot>] |
// practice:claim | practice:catch:<run>:<lantern>

import { InteractionResponseType } from 'discord-interactions';
import { getWaitUntil } from './_after_response.js';
import { resolveActorName, resolveUserId, sendEphemeralMessage } from './_bot_common.js';
import { eventArt, eventLine, eventRow, iceArts, refusal } from './_bot_lantern.js';
import {
  COINS,
  PICTURE_V,
  beaconState,
  beaconView,
  dropRarity,
  fuelAt,
  lanternPrefix,
  newBeacon,
  postPicture,
  rollSticker,
  stickerXp,
} from './_lantern.js';
import { IMPS_ALL, eventPicture } from './_lantern_eventpic.js';
import {
  CARAVAN_CHIP,
  CAT_PLACES,
  IMPS_COLOURS,
  IMPS_PAY,
  KINDLING_COST,
  REWARD,
  SWAP_COST,
  SWAP_WRAPS,
  THIEF_SPOTS,
  WORKS_COLOURS,
  applyChip,
  applyCracker,
  applyDry,
  applyGrab,
  applyGuess,
  applyHoard,
  applyKindling,
  applyRocket,
  applyMelt,
  applyShadow,
  applySearch,
  applyShield,
  applySkip,
  applySnowball,
  applySwap,
  applyWish,
  eventOn,
  eventView,
  flownWorks,
  mallowChanges,
  overCrackers,
  overImps,
  overSwap,
  startEvent,
} from './_lantern_events.js';
import { plain } from './_lantern_announce.js';
import { claimNotice, eventNotice, pageTime, stickerCard } from './_lantern_notice.js';
import { CATCH_XP } from './_lantern_round.js';
import { LANTERN_EMOJI, drawSparkFrame } from './_lantern_sparkpic.js';
import { ROUND_STEPS, STEP_MS, sparkInReach, sparks, rowAt, stepAt } from './_lantern_sparks.js';
import { STICKERS } from './_lantern_stickers.js';
import { store } from './_map_session.js';
import { inLocale, say } from './_messages.js';
import { discordPressAt } from './_press_stamp.js';
import { isSteward } from './_stewards.js';
import { PEEK_EVERY, PEEK_FIRST } from '../js/lantern-cat.js';

const API = 'https://discord.com/api/v10';
const SEC = 1000;
const GOLD = 0xb8975a;
const SPARK = 0xf0812a;
/** What can be practised, in the menu's order. A new event: here, in PRESS and in `finish`. */
export const PRACTICE = [
  { id: 'gale', icon: '🌬️' },
  { id: 'thief', icon: '🦝' },
  { id: 'caravan', icon: '🐪' },
  { id: 'damp', icon: '🌧️' },
  { id: 'star', icon: '🌠' },
  { id: 'mallow', icon: '🍡' },
  { id: 'dragon', icon: '🐉' },
  { id: 'cat', icon: '🐈' },
  { id: 'shadow', icon: '👤' },
  { id: 'frozen', icon: '🧊' },
  { id: 'imps', icon: '❄️', scene: 'christmas' },
  { id: 'cracker', icon: '🎉', scene: 'christmas' },
  { id: 'swap', icon: '🎁', scene: 'christmas' },
  { id: 'works', icon: '🎆', scene: 'newyear' },
  { id: 'sticker', icon: '✨' },
  { id: 'sparks', icon: '🏮' },
];
const kindOf = (id) => PRACTICE.find((x) => x.id === id);
const sceneOf = (id) => kindOf(id)?.scene || 'courtyard';

/**
 * The stickers a practice shows or gives (owner, 2027-01-01): a few of the game's own heroes, so that
 * playing it over and over doesn't show every sticker there is, or teach the real shadows. Each has a
 * clear outline (PLAIN, api/_lantern_shade.js).
 */
const DEMO_IDS = ['coffeekafa', 'durant', 'william', 'robin', 'claire', 'celia', 'stellar', 'ash'];
export const DEMO = STICKERS.filter((s) => DEMO_IDS.includes(s.id));

/** The pretend players: no Discord ID, so none is ever taken for a real one. */
const PRETEND = ['Pip', 'Juno', 'Bram', 'Wren'].map((n) => ({
  uid: `pretend:${n}`,
  name: `${n} 🎭`,
}));

const KEEP_S = 15 * 60;
/** Someone else's practice may be replaced once nobody has pressed for this long. */
export const IDLE_MS = 20 * SEC;
/** How long after the last press the pretend players finish an event (others may still press). */
export const QUIET_MS = {
  gale: 4 * SEC,
  thief: 4 * SEC,
  caravan: 4 * SEC,
  damp: 4 * SEC,
  star: 6 * SEC,
  dragon: 6 * SEC,
  cat: 7 * SEC,
  shadow: 7 * SEC,
  frozen: 5 * SEC,
  imps: 5 * SEC,
  works: 6 * SEC,
  cracker: 6 * SEC,
  swap: 6 * SEC,
};
/** The marshmallow's shorter clock: golden, then brown, then it burns (a secret, as the game's). */
export const MALLOW = { golden: [6 * SEC, 10 * SEC], brown: [6 * SEC, 9 * SEC], burns: 9 * SEC };
/** How long a fallen sticker takes to fall, and then to be claimed by a pretend player. */
export const FALL_MS = [2.5 * SEC, 7 * SEC];
export const CLAIM_MS = 8 * SEC;
/** The longest an event waits for a first press (a gale's own is 15 minutes). */
const LONGEST_MS = 5 * 60 * SEC;
const MISS_MS = 1.5 * SEC;
/** A pretend player's chance of taking a spark at the lanterns that nobody has caught by then. */
const PRETEND_CATCH = 0.4;

const within = ([from, to], rand) => Math.round(from + rand() * (to - from));
const sleep = (ms) => new Promise((done) => setTimeout(done, Math.max(0, ms)));
const pickOf = (list, rand) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];

// --- The practice itself (pure) ---

/** A made-up fire with this going on: the note kept in the store. */
export function startPractice(kind, { uid, now, rand = Math.random }) {
  const s = {
    run: `${now.toString(36)}${Math.floor(rand() * 1296).toString(36)}`,
    kind,
    by: uid,
    at: now,
    touched: now,
    n: 0, // (one more with each change, so a wait knows whether anyone has pressed since)
  };
  if (kind === 'sparks')
    return { ...s, seed: Math.floor(rand() * 2 ** 31), start: 0, caught: {}, people: {} };
  let b = { ...newBeacon(), fuel: 70, at: now, litSince: now };
  if (kind === 'sticker') return { ...s, b, falls: now + within(FALL_MS, rand) };
  const event = startEvent(b, kind, { now, rand, stickers: DEMO, shadows: DEMO });
  b = { ...b, event: { ...event, until: Math.min(event.until, now + LONGEST_MS) } };
  if (kind === 'mallow') {
    const golden = within(MALLOW.golden, rand);
    const brown = golden + within(MALLOW.brown, rand);
    const until = now + within([golden + 4 * SEC, brown + MALLOW.burns], rand);
    b.event = { ...b.event, turns: [0, golden, brown], until };
  }
  // The dragon: up to three have been before, so each time it's as awake as another
  if (kind === 'dragon')
    for (const who of PRETEND.slice(0, Math.floor(rand() * 4)))
      b = applyHoard(b, { ...who, now, rand: () => 0.99, stickers: DEMO }).beacon || b;
  // The crackers: every other time one of them holds one out already
  if (kind === 'cracker' && rand() < 0.5)
    b = applyCracker(b, { ...PRETEND[0], now, stickers: DEMO }).beacon;
  // The gift swap: two of theirs are in the pile
  if (kind === 'swap')
    PRETEND.slice(0, 2).forEach((p, i) => {
      b = applySwap(b, { ...p, spot: i ? 3 : 0, now }).beacon;
    });
  return { ...s, b };
}

/** Whether it's still going. */
export function practiceOn(s, now) {
  if (!s) return false;
  if (s.kind === 'sparks') return !s.over && (!s.start || now < s.start + ROUND_STEPS * STEP_MS);
  if (s.kind === 'sticker') return !s.claimed;
  return eventOn(s.b, now);
}

/** The game's buttons (api/_bot_lantern.js eventRow): the rule behind each, and what it earns. */
const PRESS = {
  shield: { rule: applyShield, pays: () => REWARD.shield },
  search: { rule: applySearch, pays: (o) => (o.result === 'caught' ? REWARD.catch : {}) },
  dry: { rule: applyDry, pays: () => REWARD.dry },
  kindling: { rule: applyKindling, pays: () => REWARD.kindling, cost: () => KINDLING_COST },
  chip: { rule: applyChip, pays: () => REWARD.chip, cost: (o) => o.used },
  skip: { rule: applySkip, pays: () => ({}) },
  wish: { rule: applyWish },
  grab: { rule: applyGrab },
  hoard: { rule: applyHoard },
  rocket: { rule: applyRocket },
  cat: { rule: applyGuess },
  shadow: { rule: applyShadow },
  melt: { rule: applyMelt },
  cracker: { rule: applyCracker },
  swap: { rule: applySwap, pays: () => REWARD.swap, cost: () => SWAP_COST },
  snowball: {
    rule: applySnowball,
    pays: (o) => ({
      xp: (o.first ? REWARD.snowball.xp : 0) + (o.result === 'cleared' ? o.sent * IMPS_PAY.xp : 0),
      coins: o.result === 'cleared' ? o.sent * IMPS_PAY.coins : 0,
    }),
  },
};
// The purse the answers speak of ("🪙 90 left"), and a level far from its next one, so that no
// answer says a level went up
const PURSE = 100;
const MID_LEVEL_XP = 42450;

/** A press on an event's button: { s, out } (out: as the game's answer; no s: nothing changed). */
export function pressPractice(s, action, { uid, name, spot, now, rand = Math.random }) {
  const press = PRESS[action];
  if (!press || !s?.b?.event) return { out: { result: 'none' } };
  const { beacon, ...out } = press.rule(s.b, {
    uid,
    name,
    spot,
    now,
    rand,
    stickers: DEMO,
    n: CARAVAN_CHIP,
  });
  if (!beacon) return { out };
  const gift = out.gift || beacon.event.gifts?.find((g) => g.uid === uid);
  const cost = press.cost?.(out) || 0;
  const pays = press.pays?.(out) || { xp: out.xp, coins: out.coins };
  return {
    s: { ...s, b: beacon, touched: now, n: s.n + 1, last: action },
    out: {
      ...out,
      ...pays,
      ...(cost ? { cost, coinsTotal: PURSE - cost } : {}),
      ...(pays.xp ? { xpTotal: MID_LEVEL_XP } : {}), // (sending a caravan away earns none)
      gift: gift
        ? { ...gift, mine: true, duplicate: false, xp: stickerXp(gift.rarity) }
        : undefined,
    },
  };
}

/**
 * The pretend players finish the event (pure), or null when there's nothing to finish. The
 * marshmallow burns by itself.
 */
export function finish(s, now, rand = Math.random) {
  if (!s?.b?.event || s.kind === 'mallow' || !eventOn(s.b, now)) return null;
  let b = s.b;
  // Each in turn, as long as the event is on (`act`: what one does)
  const all = (act, who = PRETEND) => {
    for (const p of who)
      if (eventOn(b, now)) b = act({ ...p, now, rand, stickers: DEMO })?.beacon || b;
  };
  const end = () => {
    if (eventOn(b, now)) b = { ...b, event: { ...b.event, until: now } };
  };
  if (s.kind === 'gale') all((p) => applyShield(b, p));
  if (s.kind === 'damp') all((p) => applyDry(b, p));
  if (s.kind === 'caravan') {
    if (s.last === 'skip') all((p) => applySkip(b, p));
    else for (let i = 0; i < 6; i++) all((p) => applyChip(b, { ...p, n: CARAVAN_CHIP }));
  }
  if (s.kind === 'thief') {
    // One looks in a wrong barrel, the next finds it
    const { spot, searched } = b.event;
    const wrong = Array.from({ length: THIEF_SPOTS }, (_, i) => i).filter(
      (i) => i !== spot && !searched.some((x) => x.spot === i),
    );
    if (wrong.length) all((p) => applySearch(b, { ...p, spot: pickOf(wrong, rand) }), [PRETEND[0]]);
    all((p) => applySearch(b, { ...p, spot }), [PRETEND[1]]);
  }
  if (s.kind === 'frozen') all((p) => applyMelt(b, p));
  if (s.kind === 'star') all((p) => applyWish(b, p), PRETEND.slice(0, 2));
  if (s.kind === 'works') {
    all((p) => applyRocket(b, { ...p, spot: Math.floor(rand() * WORKS_COLOURS.length) }));
    end();
    b = flownWorks(b, now, { rand, stickers: DEMO }) || b;
  }
  if (['cat', 'shadow'].includes(s.kind)) {
    // (four places, and four names)
    const rule = s.kind === 'cat' ? applyGuess : applyShadow;
    all(
      (p) => rule(b, { ...p, spot: Math.floor(rand() * CAT_PLACES.length) }),
      PRETEND.slice(0, 2),
    );
    end();
    b = flownWorks(b, now, { rand, stickers: DEMO }) || b;
  }
  if (s.kind === 'imps') {
    for (let i = 0; i < 3; i++)
      all((p) => applySnowball(b, { ...p, spot: b.event.gone.findIndex((g) => !g) }));
    if (eventOn(b, now)) {
      end();
      b = overImps(b, now, { rand, stickers: DEMO });
    }
    if (b.event.gone.length !== IMPS_COLOURS.length) return null;
  }
  if (s.kind === 'cracker') {
    // A real player's is pulled by one of them, and it goes on; then one more of their own is
    const { by, holder } = b.event;
    const free = PRETEND.filter((p) => !by.some((x) => x.uid === p.uid));
    const theirs = holder && !PRETEND.some((p) => p.uid === holder.uid);
    all((p) => applyCracker(b, p), free.slice(0, holder ? 1 : 2));
    if (theirs && !b.event.holder) return { ...s, b, touched: now, n: s.n + 1 };
    end();
    b = overCrackers(b, now, { rand, stickers: DEMO });
  }
  if (s.kind === 'swap') {
    all((p) => applySwap(b, { ...p, spot: Math.floor(rand() * SWAP_WRAPS.length) }));
    end();
    b = overSwap(b, now, { rand, stickers: DEMO });
  }
  if (s.kind === 'dragon' && !b.event.rode) {
    // Now and then one of them rides it off, as Kek does: then its gold is there to be taken
    if (rand() < 0.25) {
      b = applyHoard(b, { ...PRETEND[3], rider: true, now, rand, stickers: DEMO }).beacon || b;
      return { ...s, b, touched: now, n: s.n + 1 };
    }
    all((p) => applyHoard(b, p));
  }
  end();
  return { ...s, b, touched: now, n: s.n + 1 };
}

/** The sticker falls (`fallen`), or is claimed by this player: the note after it, or null. */
export const fallen = (s, now, rand = Math.random) =>
  s?.kind === 'sticker' && !s.drop
    ? { ...s, drop: rollSticker(rand, DEMO).id, touched: now, n: s.n + 1 }
    : null;
export const claimed = (s, { uid, name, now }) =>
  s?.kind === 'sticker' && s.drop && !s.claimed
    ? { ...s, claimed: { uid, name, at: now }, touched: now, n: s.n + 1 }
    : null;

/**
 * A lantern pressed in a practice spark round (pure): the note after it, or null (over). The same
 * reach as the game's, and a miss holds that player up as there. `at`: when Discord took it.
 */
export function catchPractice(s, { uid, name, run, col, at, reply }) {
  if (s?.kind !== 'sparks' || s.run !== run || !s.start) return null;
  const step = stepAt(s.start, at);
  if (step < 0 || step >= ROUND_STEPS || s.over) return null;
  const had = s.people[uid] || { score: 0 };
  const me = { ...had, name, ...(reply ? { reply } : {}) };
  const caught = { ...s.caught };
  if (!(at < (had.held || 0))) {
    const i = sparkInReach(s.seed, step, col);
    if (i < 0) me.held = at + MISS_MS;
    else if (!(i in caught)) {
      caught[i] = uid;
      me.score += 1;
    }
  }
  return { ...s, caught, people: { ...s.people, [uid]: me }, touched: at, n: s.n + 1 };
}

/** Before step `step` is drawn, the pretend players' go at what reached the lanterns and stayed. */
export function pretendCatch(s, step, rand = Math.random) {
  const caught = { ...s.caught };
  const people = { ...s.people };
  sparks(s.seed).forEach((x, i) => {
    if (i in caught || rowAt(x, step - 1) !== 0 || !(rand() < PRETEND_CATCH)) return;
    const p = pickOf(PRETEND, rand);
    caught[i] = p.uid;
    people[p.uid] = { name: p.name, score: (people[p.uid]?.score || 0) + 1 };
  });
  return { ...s, caught, people, n: s.n + 1 };
}

const scores = (s) =>
  Object.values(s.people)
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
    .map((x) => `${plain(x.name)} ${x.score}`)
    .join(' · ');

// --- The post ---

const nameOf = (id) => say(`bot_practice.kind_${id}`);

const menu = () => ({
  type: 1,
  components: [
    {
      type: 3,
      custom_id: 'practice:pick',
      placeholder: say('bot_practice.choose'),
      options: PRACTICE.map((x) => ({ value: x.id, label: nameOf(x.id), emoji: { name: x.icon } })),
    },
  ],
});

/** The words under the title, and the buttons over the menu. */
function partsOf(s, now) {
  if (!s) return { lines: [say('bot_practice.intro'), say('bot_practice.intro_how')], rows: [] };
  const again = say('bot_practice.again');
  if (s.kind === 'sparks') {
    const list = scores(s);
    if (!practiceOn(s, now))
      return {
        lines: [
          list ? say('bot_lantern.round_last', { list }) : say('bot_lantern.round_last_none'),
          again,
        ],
        rows: [],
      };
    return {
      lines: [say('bot_lantern.round_help'), list ? `🏮 ${list}` : ''],
      rows: [
        {
          type: 1,
          components: LANTERN_EMOJI.map((emoji, col) => ({
            type: 2,
            style: 2,
            custom_id: `practice:catch:${s.run}:${col}`,
            emoji: { name: emoji },
          })),
        },
      ],
    };
  }
  if (s.kind === 'sticker') {
    if (!s.drop) return { lines: [say('bot_practice.sticker_wait')], rows: [] };
    const sticker = STICKERS.find((x) => x.id === s.drop);
    if (s.claimed)
      return {
        lines: [
          say('bot_practice.sticker_claimed', {
            name: plain(s.claimed.name),
            sticker: sticker.name,
          }),
          again,
        ],
        rows: [],
      };
    const rarity = say(`bot_lantern.rarity_${dropRarity({ sticker: s.drop })}`);
    const claim = { type: 2, style: 3, custom_id: 'practice:claim', emoji: { name: '✨' } };
    return {
      lines: [say('bot_lantern.drop_fell', { rarity })],
      rows: [{ type: 1, components: [claim] }],
    };
  }
  const ev = eventView(s.b, null, now);
  if (!ev) return { lines: [again], rows: [] };
  // (the ice has no button of its own in the game: a stoke melts it)
  const stoke = { type: 2, style: 1, custom_id: 'practice:melt', emoji: { name: '🔥' } };
  const row = ev.on && ev.kind === 'frozen' ? { type: 1, components: [stoke] } : eventRow(ev);
  return {
    lines: [eventLine(ev), ev.on ? '' : again],
    rows: row
      ? [
          {
            ...row,
            components: row.components.map((c) => ({
              ...c,
              custom_id: c.custom_id.replace(/^lantern:/, 'practice:'),
            })),
          },
        ]
      : [],
  };
}

const made = new Set(); // event pictures known to be made
/**
 * The picture's address, and `make`: the event picture still to be made, when it's not that one
 * (Discord gives up on a picture that takes seconds: api/_bot_lantern.js artReady).
 */
async function pictureOf(s, now, site, env) {
  const scene = sceneOf(s?.kind);
  const state = s?.b ? beaconState(fuelAt(s.b, now)) : 'steady';
  const plain = `${site}${postPicture(scene, state)}?v=${PICTURE_V}`;
  const ev = s?.b?.event ? eventView(s.b, null, now) : null;
  const art = ev && eventArt(ev);
  if (!art) return { url: plain };
  // (until the newest is made: all five imps, or the ice as it was a step before; as madePath)
  const older = ev.kind === 'imps' ? [IMPS_ALL] : ev.kind === 'frozen' && ev.on ? iceArts(ev) : [];
  const paths = [art, ...older].map((x) => eventPicture(scene, state, '', x));
  const ask = paths.filter((p) => !made.has(p));
  if (ask.length) {
    const known = await store(
      ask.map((p) => ['SISMEMBER', `${lanternPrefix(env)}pics`, p]),
      { env },
    ).catch(() => []);
    ask.forEach((p, i) => Number(known[i]) === 1 && made.add(p));
  }
  const ready = paths.find((p) => made.has(p));
  return {
    url: ready ? `${site}${ready}` : plain,
    ...(ready === paths[0] ? {} : { make: paths[0] }),
  };
}

/** An event picture asked for, and noted once it's really made (as artReady's). */
async function makePicture(path, site, env) {
  const res = await fetch(`${site}${path}`, { signal: AbortSignal.timeout(25000) });
  await res.arrayBuffer();
  if (!res.ok || !/immutable/.test(res.headers.get('cache-control') || '')) return false;
  made.add(path);
  // (a shadow's or the ice's is this practice's alone: not worth noting)
  if (!/\.(shade|found|ice\d)-/.test(path))
    await store([['SADD', `${lanternPrefix(env)}pics`, path]], { env });
  return true;
}

/** The post (English, as every shared post), with `image`'s address. */
export const practiceMessage = (s, now, image) =>
  inLocale('en', () => {
    const { lines, rows } = partsOf(s, now);
    const name = s ? ` · ${nameOf(s.kind)}` : '';
    return {
      embeds: [
        {
          title: `🎓 ${say('bot_practice.title')}${name}`,
          description: lines.filter(Boolean).join('\n\n'),
          color: s?.kind === 'sparks' ? SPARK : GOLD,
          image: { url: image },
        },
      ],
      components: [...rows, menu()],
      attachments: [], // (a spark round's last picture goes)
      allowed_mentions: { parse: [] },
    };
  });

// --- The note in the store ---

const keyOf = (id, env) => `${lanternPrefix(env)}practice:${id}`;
// Saved only if it's unchanged since it was read (two presses at once: the second reads again)
const SAVE_SCRIPT = `
local cur = redis.call('GET', KEYS[1])
if (cur or '') ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
return 1`;

async function readNote(id, env) {
  const [raw] = await store([['GET', keyOf(id, env)]], { env });
  return { raw: raw || '', s: raw ? JSON.parse(raw) : null };
}

/** `change(s)`: the note to keep, or a falsy value to leave it. Returns the note as it is now. */
async function changeNote(id, change, env) {
  for (let i = 0; i < 8; i++) {
    const { raw, s } = await readNote(id, env);
    const next = change(s);
    if (!next) return { s, changed: false };
    const [ok] = await store(
      [['EVAL', SAVE_SCRIPT, 1, keyOf(id, env), raw, JSON.stringify(next), KEEP_S]],
      { env },
    );
    if (Number(ok) === 1) return { s: next, changed: true };
    await sleep(20 + Math.random() * 60);
  }
  throw new Error('The practice note was busy');
}

// --- Discord ---

const hook = ({ app, token }) => `${API}/webhooks/${app}/${token}`;

/** The post edited (`file`: a spark round's picture). Never throws. */
async function edit(where, body, file = null) {
  let init = { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  if (file) {
    const form = new FormData();
    form.append('payload_json', JSON.stringify(body));
    form.append('files[0]', new Blob([file.data], { type: 'image/webp' }), file.name);
    init = { body: form };
  }
  const res = await fetch(`${hook(where)}/messages/@original`, {
    method: 'PATCH',
    ...init,
    signal: AbortSignal.timeout(5000),
  }).catch((err) => ({ ok: false, status: err.message }));
  if (!res.ok) console.warn('Practice: not redrawn:', res.status);
  return res.ok;
}

/** Said privately to whoever pressed. Discord may not have the press's own answer yet (404). */
async function whisper(where, data) {
  for (const wait of [150, 500, 1200]) {
    await sleep(wait);
    const res = await fetch(hook(where), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, flags: 64 }),
      signal: AbortSignal.timeout(5000),
    }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok) return;
    if (res.status !== 404) return console.warn('Practice: not answered:', res.status);
  }
}

/** The post drawn as the note now is; its event picture made first time, and shown then. */
async function redraw(id, s, { where, site, env }) {
  const pic = await pictureOf(s, Date.now(), site, env);
  await edit(where, practiceMessage(s, Date.now(), pic.url));
  if (pic.make) await showMade(id, s, pic.make, { where, site, env });
}
async function showMade(id, s, path, { where, site, env }) {
  if (!(await makePicture(path, site, env).catch(() => false))) return;
  const { s: now } = await readNote(id, env);
  if (now?.run !== s.run || now.n !== s.n) return; // (something newer is shown)
  const pic = await pictureOf(now, Date.now(), site, env);
  await edit(where, practiceMessage(now, Date.now(), pic.url));
}

// --- What goes on by itself behind an answer ---

/** After a pick: the marshmallow browning, the cat's tail moving, the sticker falling, the round. */
async function follow(id, s, how) {
  const { env } = how;
  const same = async () => {
    const { s: now } = await readNote(id, env);
    return now?.run === s.run ? now : null;
  };
  if (s.kind === 'sparks') return runSparks(id, s, how);
  if (s.kind === 'sticker') {
    await sleep(s.falls - Date.now());
    const drop = await changeNote(id, (x) => x?.run === s.run && fallen(x, Date.now()), env);
    if (!drop.changed) return;
    await redraw(id, drop.s, how);
    await sleep(CLAIM_MS);
    const late = await changeNote(
      id,
      (x) => x?.run === s.run && claimed(x, { ...PRETEND[0], now: Date.now() }),
      env,
    );
    if (late.changed) await redraw(id, late.s, how);
    return;
  }
  const times =
    s.kind === 'mallow'
      ? mallowChanges(s.b, s.at)
      : s.kind === 'cat'
        ? [1, 2].map((n) => s.at + PEEK_FIRST + n * PEEK_EVERY)
        : [];
  for (const at of times) {
    await sleep(at + 100 - Date.now());
    const now = await same();
    if (!now || (s.kind === 'cat' && !practiceOn(now, Date.now()))) return;
    await redraw(id, now, how);
  }
}

/** After a press: once nobody has pressed for a while, the pretend players finish it. */
async function followPress(id, s, how) {
  if (!QUIET_MS[s.kind] || !practiceOn(s, Date.now())) return;
  await sleep(QUIET_MS[s.kind]);
  const out = await changeNote(
    id,
    (x) => x?.run === s.run && x.n === s.n && finish(x, Date.now()),
    how.env,
  );
  if (out.changed) await redraw(id, out.s, how);
  // (a cracker of theirs pulled: the pretend players have one more to pull)
  if (out.changed && s.kind === 'cracker') await followPress(id, out.s, how);
}

/** A practice spark round: a picture a step, then what each caught, told privately. */
async function runSparks(id, first, how) {
  const { where, site, env } = how;
  const show = async (s, step) => {
    const data = await drawSparkFrame({
      site,
      theme: sceneOf('sparks'),
      seed: s.seed,
      step,
      steps: ROUND_STEPS,
      gone: new Set(Object.keys(s.caught).map(Number)),
    });
    const name = `practice-${s.run}-${step}.webp`;
    const body = practiceMessage(s, Date.now(), `attachment://${name}`);
    return edit(where, { ...body, attachments: [{ id: 0, filename: name }] }, { data, name });
  };
  // (the pick's own answer first; the clock starts once the first picture is up, as the game's)
  await sleep(500);
  const mine = (change) => changeNote(id, (x) => x?.run === first.run && change(x), env);
  if (!(await show(first, 0).catch(() => false))) {
    const off = await mine((x) => ({ ...x, over: true, n: x.n + 1 }));
    if (off.changed) await redraw(id, off.s, how);
    return;
  }
  const begun = await mine((x) => ({ ...x, start: Date.now(), n: x.n + 1 }));
  if (!begun.changed) return;
  const { start } = begun.s;
  for (let step = 1; step < ROUND_STEPS; step++) {
    await sleep(start + step * STEP_MS - Date.now());
    const now = await mine((x) => pretendCatch(x, step - 1));
    if (!now.changed) return; // (another practice was picked)
    await show(now.s, step).catch((err) => console.warn('Practice step:', step, err.message));
  }
  await sleep(start + ROUND_STEPS * STEP_MS + 300 - Date.now());
  const done = await mine((x) => ({ ...x, over: true, touched: Date.now(), n: x.n + 1 }));
  if (!done.changed) return;
  await redraw(id, done.s, how);
  await Promise.all(
    Object.values(done.s.people)
      .filter((x) => x.reply)
      .map(({ score, reply }) =>
        whisper(reply, {
          content: inLocale(reply.lang, () =>
            [
              score
                ? say('bot_practice.sparks_caught', { n: score })
                : say('bot_lantern.round_you_none'),
              say('bot_practice.nothing_added'),
            ].join('\n'),
          ),
        }),
      ),
  );
}

// --- Answers to Discord ---

const placeOf = (channel, env) => `${lanternPrefix(env)}practice-post:${channel}`;
const botCall = (path, method, env) =>
  fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    signal: AbortSignal.timeout(1500),
  }).catch((err) => ({ ok: false, status: err.message }));

/**
 * /fire-demo: the practice fire posted at the bottom of this channel or thread, its older post
 * there removed. Only a Steward starts it somewhere; once it's there, anyone may bring it down
 * (owner, 2026-12-29), but not from under someone practising. A post deleted by hand is gone: a
 * Steward starts it again.
 */
export async function handleFireDemoCommand(ctx) {
  const { res, interaction } = ctx;
  const env = process.env;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const channel = interaction.channel_id;
  const uid = resolveUserId(interaction);
  try {
    const key = placeOf(channel, env);
    const [old] = await store([['GET', key]], { env });
    const here =
      old && (await botCall(`/channels/${channel}/messages/${old}`, 'GET', env)).status !== 404;
    if (!here && !isSteward(uid)) return sendEphemeralMessage(res, say('bot_practice.denied'));
    if (here) {
      const { s } = await readNote(old, env);
      const now = Date.now();
      if (practiceOn(s, now) && now - s.touched < IDLE_MS)
        return sendEphemeralMessage(res, say('bot_practice.busy_move'));
    }
    const site = `https://${ctx.resolvedHost || 'la-s78.app'}`;
    const image = `${site}${postPicture(sceneOf(''), 'steady')}?v=${PICTURE_V}`;
    getWaitUntil()?.(
      takePlace({ app: interaction.application_id, token: interaction.token }, channel, env).catch(
        (err) => console.error('Practice: its place was not kept:', err.message),
      ),
    );
    return res.status(200).json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: practiceMessage(null, Date.now(), image),
    });
  } catch (err) {
    console.error('Practice:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

/** The new post noted as this channel's (Discord tells its ID only afterwards), the one before removed. */
async function takePlace(where, channel, env) {
  for (const wait of [300, 700, 1500]) {
    await sleep(wait);
    const res = await fetch(`${hook(where)}/messages/@original`, {
      signal: AbortSignal.timeout(4000),
    }).catch((err) => ({ ok: false, status: err.message }));
    if (!res.ok) {
      console.warn('Practice: the new post was not found:', res.status);
      continue;
    }
    const { id } = await res.json();
    // (swapped in one go: of two brought down at once, each removes the one before it)
    const [old] = await store([['GETSET', placeOf(channel, env), id]], { env });
    if (!old || old === id) return;
    const del = await botCall(`/channels/${channel}/messages/${old}`, 'DELETE', env);
    if (!del.ok && del.status !== 404)
      console.warn('Practice: the old post was not removed:', del.status);
    return;
  }
}

/** Every press on a practice post. */
export async function handlePracticeButton(ctx) {
  const { res, interaction, custom_id } = ctx;
  const env = process.env;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const [, action, a, b] = custom_id.split(':');
  const id = interaction.message?.id;
  const uid = resolveUserId(interaction);
  const name = resolveActorName(interaction, 'WLO').slice(0, 60);
  const site = `https://${ctx.resolvedHost || 'la-s78.app'}`;
  const where = { app: interaction.application_id, token: interaction.token };
  const how = { where, site, env };
  const waitUntil = getWaitUntil();
  const behind = (job) =>
    waitUntil?.(Promise.resolve(job()).catch((err) => console.error('Practice:', err.message)));
  /** The post as it is now, in answer to the press; then `said` privately, then `then`. */
  const answer = async (s, { said = null, then = null } = {}) => {
    if (said && !waitUntil)
      return res.status(200).json({
        type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
        data: { ...said, flags: 64 },
      });
    const now = Date.now();
    const pic = await pictureOf(s, now, site, env);
    if (said) behind(() => whisper(where, said));
    if (pic.make) behind(() => showMade(id, s, pic.make, how));
    if (then) behind(then);
    return res.status(200).json({
      type: InteractionResponseType.UPDATE_MESSAGE,
      data: practiceMessage(s, now, pic.url),
    });
  };
  const practised = (lines) => [...lines, say('bot_practice.nothing_added')].join('\n');
  try {
    const now = Date.now();
    if (action === 'pick') {
      const kind = String(interaction.data?.values?.[0] || '');
      if (!kindOf(kind)) return sendEphemeralMessage(res, say('bot_lantern.failed'));
      const out = await changeNote(
        id,
        (s) =>
          practiceOn(s, now) && s.by !== uid && now - s.touched < IDLE_MS
            ? null
            : startPractice(kind, { uid, now }),
        env,
      );
      if (!out.changed) return sendEphemeralMessage(res, say('bot_practice.busy'));
      return await answer(out.s, { then: () => follow(id, out.s, how) });
    }
    if (action === 'catch') {
      // No answer to each press, as the game's: what they caught is told at the end
      const press = { uid, name, run: a, col: Number(b), at: discordPressAt(interaction.id) };
      const reply = { ...where, lang: ctx.lang || 'en' };
      await changeNote(id, (s) => catchPractice(s, { ...press, reply }), env);
      return res.status(200).json({ type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE });
    }
    if (action === 'claim') {
      const out = await changeNote(id, (s) => claimed(s, { uid, name, now }), env);
      const { s } = out;
      if (!out.changed) {
        const last = s?.claimed;
        const when = last && `<t:${Math.floor(last.at / 1000)}:R>`;
        return await answer(s, {
          said: {
            content: last
              ? say('bot_lantern.too_late', { name: plain(last.name), when })
              : say('bot_lantern.nothing_to_claim'),
          },
        });
      }
      const sticker = STICKERS.find((x) => x.id === s.drop);
      const text = practised([say('bot_practice.sticker_yours')]);
      return await answer(s, { said: { embeds: [stickerCard({ site, sticker, text })] } });
    }
    // One of the running event's own buttons
    let out;
    const { s, changed } = await changeNote(
      id,
      (x) => {
        const done = pressPractice(x, action, { uid, name, spot: a, now: Date.now() });
        out = done.out;
        return done.s;
      },
      env,
    );
    const lines = eventNotice(action, out, { spot: a });
    const said = { content: changed ? practised(lines) : lines.join('\n') };
    return await answer(s, { said, then: changed ? () => followPress(id, s, how) : null });
  } catch (err) {
    console.error('Practice:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

// --- The page's own practice (js/lantern.js, "The practice fire") ---

/** The player, in a note their own page keeps: never their ID. */
const YOU = 'you';
const NOTE_MAX = 20000; // (letters; a snowball fight's, the longest, is under 3,000)
/** The pretend players stand about this fire, each their own of the townsfolk. */
const AROUND = PRETEND.map((p, i) => ({ name: p.name, fig: i + 1 }));

/** A note as a page sent it back, or null when it's not one of ours. */
function noteFrom(s) {
  if (!s || typeof s !== 'object' || JSON.stringify(s).length > NOTE_MAX) return null;
  if (!kindOf(s.kind) || ![s.at, s.touched, s.n].every(Number.isFinite)) return null;
  if (s.kind === 'sticker') return s.b ? s : null;
  return s.b?.event?.kind === s.kind ? s : null;
}

/** What happens next by itself, and in how long: the page asks for it then. */
function nextUp(s, now) {
  if (!s?.b || !practiceOn(s, now)) return null;
  if (s.kind === 'sticker')
    return s.drop
      ? { what: 'late', ms: Math.max(300, s.touched + CLAIM_MS - now) }
      : { what: 'fall', ms: Math.max(300, s.falls - now) };
  const left = s.b.event.until - now;
  // (before its time is up: after it, nobody would finish it)
  if (s.n && QUIET_MS[s.kind])
    return {
      what: 'finish',
      ms: Math.max(100, Math.min(s.touched + QUIET_MS[s.kind] - now, left - 1500)),
    };
  return { what: 'look', ms: Math.max(100, left + 150) };
}

/**
 * One step of the page's practice fire, worked out from what the page sent and nothing else: no
 * player, no fire and no store is read or written. `what`: open (the list, a quiet fire), start
 * (`kind`), press (`press`, `spot`), claim, or what `nextUp` said comes next (finish, fall, late,
 * look). Null when it makes no sense.
 */
export function practiceOnPage(
  { what, kind, press, spot, note } = {},
  { name, now = Date.now(), rand = Math.random } = {},
) {
  let s = null;
  let out = null;
  let notice = null;
  const added = say('bot_practice.nothing_added');
  if (what === 'start') {
    if (!kindOf(kind)) return null;
    s = startPractice(String(kind), { uid: YOU, now, rand });
  } else if (what !== 'open') {
    s = noteFrom(note);
    if (!s) return null;
    if (what === 'press') {
      const action = String(press);
      const done = pressPractice(s, action, { uid: YOU, name, spot, now, rand });
      s = done.s || s;
      out = done.out;
      notice = eventNotice(action, out, { spot });
      if (out.gift) notice = [...notice, added];
    } else if (what === 'finish') s = finish(s, now, rand) || s;
    else if (what === 'fall') s = fallen(s, now, rand) || s;
    else if (what === 'late') {
      const { name: who, uid } = PRETEND[0];
      const late = claimed(s, { uid, name: who, now });
      if (late)
        notice = [
          say('bot_practice.sticker_claimed', {
            name: who,
            sticker: STICKERS.find((x) => x.id === s.drop)?.name,
          }),
        ];
      s = late || s;
    } else if (what === 'claim') {
      const mine = claimed(s, { uid: YOU, name, now });
      if (mine) {
        const sticker = STICKERS.find((x) => x.id === s.drop);
        const rarity = dropRarity({ sticker: s.drop });
        out = { sticker: s.drop, rarity };
        notice = [
          ...claimNotice(
            { sticker, rarity, xp: stickerXp(rarity) },
            { time: pageTime, brief: true },
          ),
          added,
        ];
      } else {
        out = { gone: true };
        notice = claimNotice({ gone: true, lastClaim: s.claimed }, { time: pageTime, now });
      }
      s = mine || s;
    } else if (what !== 'look') return null;
  }
  const fire = s?.b || { ...newBeacon(), fuel: 70, at: now, litSince: now };
  const beacon = beaconView(fire, YOU, now);
  return {
    now,
    beacon: {
      ...beacon,
      crowd: AROUND.map((p) => ({ ...p, at: now })),
      drop:
        s?.kind === 'sticker' && s.drop && !s.claimed
          ? { rarity: dropRarity({ sticker: s.drop }), shiny: false }
          : null,
    },
    ...(out ? { result: out } : {}),
    ...(notice ? { notice } : {}),
    practice: {
      note: s,
      scene: sceneOf(s?.kind),
      next: nextUp(s, now),
      // A round: the page runs it from its seed
      ...(s?.kind === 'sparks'
        ? {
            round: { id: s.run, seed: s.seed, start: now + SEC, steps: ROUND_STEPS },
            pays: { xp: CATCH_XP, coins: COINS.spark },
            chance: PRETEND_CATCH,
            names: PRETEND.map((p) => p.name),
          }
        : {}),
      ...(what === 'open'
        ? { list: PRACTICE.map(({ id, icon }) => ({ id, icon, name: nameOf(id) })) }
        : {}),
    },
  };
}
