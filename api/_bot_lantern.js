// api/_bot_lantern.js
// Keep the Lantern Lit in Discord (owner, 2026-12-14; docs/LANTERN-PLAN.md, step L1), on
// WLO's server only. The rules and the store: api/_lantern.js.
//
//   - The game's message: the beacon (its picture, oil, level, who stoked last, when it goes
//     cold) with Stoke, Claim (while a sticker waits) and My album. Posted with /fire in
//     its channel; posting again moves it down (the old one is removed). When an
//     event begins it moves down by itself (bumpPost), unless it's the newest already. It's in
//     English, as every shared post.
//   - Each press answers privately (only the presser sees it, in their language): what the
//     stoke did and the XP, the sticker claimed, or the album. The message is then edited in
//     place for everyone (after the answer where Vercel allows it).
//   - The album (step R2) is a picture of the field journal, eight stickers to a spread
//     (api/_lantern_book.js), with ◀ ▶ to turn the pages; as text where it can't be drawn.
//   - /fire (was /lantern until 2026-12-16) on its own posts the game's message (owner,
//     2026-12-14): anyone may, in the game's channel (it brings a buried message back down);
//     starting it or moving it to another channel is for R5s and Stewards. action:album: the
//     album, action:profile: the profile card (in the game's channel).
//   - /stickers [user] [hidden]: anyone's album, privately or for everyone; /fire-stats: the
//     leaderboards (api/_lantern_stats.js), with menus for the stat and the time range.
//   - action:wipe… (Stewards): after a confirm button, wipes the beacon, everyone's levels and
//     XP, everyone's stickers, or everything, so the numbers can be tried live and changed
//     without losing everything at once.
//   - One cooldown for everyone (owner, R1): after a stoke nobody stokes until it ends, and
//     the next stoke must be someone else's (a cold beacon can be relit by anyone).

import { InteractionResponseType } from 'discord-interactions';
import { resolveActorName, resolveUserId, sendEphemeralMessage } from './_bot_common.js';
import { resolveMemberAllianceContext } from './_bot_roles.js';
import { sendForm, sendMessage } from './_discord_send.js';
import { getWaitUntil } from './_after_response.js';
import { inLocale, language, say, sayCount } from './_messages.js';
import { isSteward } from './_stewards.js';
import { RANGES, STATS, lastWeek, leaderboard, periods } from './_lantern_stats.js';
import { track } from './_lantern_engage.js';
import { noteClaim, noteStoke } from './_lantern_timing.js';
import { discordPressAt } from './_press_stamp.js';
import {
  TITLE_IDS,
  TRADER_COST,
  achieveWord,
  achievementList,
  buyShinyAchievement,
  chooseTitle,
  titleKey,
  titleList,
  traderTitle,
} from './_lantern_titles.js';
import {
  FLAMES,
  OWN_COLOURS,
  chooseFlame,
  chooseShape,
  flameList,
  setStarMatch,
  shapeEmoji,
  shapeList,
  shapeOffer,
  shapeShown,
} from './_lantern_flames.js';
import {
  LOOKS,
  LOOK_KINDS,
  chooseLook,
  lookList,
  lookOffers,
  wornPicture,
} from './_lantern_looks.js';
import {
  cracker,
  swap,
  KINDLING_COST,
  THIEF_DRAIN,
  chipIn,
  dry,
  eventView,
  kindling,
  mallowChanges,
  rocket,
  unsettled,
  settlesAt,
  PAID_AFTER,
  snowball,
  hoard,
  guess,
  rollEvent,
  stewardEvent,
  search,
  settleEvents,
  shadow,
  shield,
  skipCaravan,
  wish,
  grab,
  torch,
  chest,
  chestLeft,
  EVENT_KINDS,
  EVENT_POOL,
  EVENT_HOLD,
  CHEST_DIALS,
  WINNERS,
} from './_lantern_events.js';
import { groupsFor, readPool } from './_lantern_pool.js';
import { store } from './_map_session.js';
import { alertIfLow } from './_lantern_alerts.js';
import {
  IMPS_ALL,
  eventPicture,
  flyArt,
  impsArt,
  pileArt,
  signalArt,
} from './_lantern_eventpic.js';
import { storedFlame, storedShape } from './_lantern_store.js';
import { announceBurn, announceMerge, plain } from './_lantern_announce.js';
import {
  claimNotice,
  discordTime,
  eventNotice,
  giftLine,
  stokeNotice,
  dailyLine,
  achievementLines,
  earnedLines,
  waitNotice,
  stickerCard,
  tagOf,
  days,
  milePrize,
  mileNotice,
} from './_lantern_notice.js';
import {
  LANTERN_SET,
  STICKERS,
  afarLast,
  eraOfGroup,
  guestGroup,
  isAfar,
  isExtra,
  isGuest,
  stickerAlliance,
} from './_lantern_stickers.js';
import {
  MILE_STOKES,
  claimMile,
  mileFor,
  mileReached,
  nextDay,
  placeMileCard,
  prizeOf,
  readMileCard,
} from './_lantern_miles.js';
import {
  giveBackStamps,
  givePast,
  stampBook,
  stampOf,
  stampWindow,
  takeStamps,
  untoldStamps,
} from './_lantern_stamps.js';
import { noteResult } from './_lantern_results.js';
import { catchSpark, lastRound, roundRunning, runRound, startRound } from './_lantern_round.js';
import {
  RARITIES,
  dropChance,
  beaconState,
  whenCold,
  claim,
  coldAt,
  bestLit,
  levelNow,
  currentStickers,
  dropRarity,
  spares,
  REROLL_COST,
  rerollOn,
  BURN_VALUE,
  burn,
  burnValue,
  merge,
  mergePlan,
  mergeSpares,
  MERGE_NEED,
  MERGE_UP,
  ALT_COST,
  altSpares,
  altNeeds,
  unlockAlt,
  veiled,
  showAlt,
  reroll,
  fuelAt,
  lanternReady,
  playerLevel,
  renamedTitle,
  readBeacon,
  announceBeacon,
  wildDrop,
  followDrop,
  lanternPrefix,
  readPlayer,
  saveAvatar,
  readPost,
  firstRecap,
  forgetRecap,
  readShown,
  COOLDOWN,
  readForCheck,
  readTheme,
  saveTheme,
  THEME_MODES,
  PICTURE_V,
  postPicture,
  xpPlace,
  readiness,
  saveShown,
  savePost,
  stoke,
  stewardToolsOn,
  wipe,
  dailyCopy,
  dailyState,
} from './_lantern.js';
import {
  BELLOWS_STEP,
  BOOSTERS,
  FAVOUR,
  FAVOUR_HOURS,
  GIFTS,
  HEARTH,
  HEARTH_MAX,
  LUCKY_STEP,
  RESERVE_STEP,
  buyBooster,
  giveToGoal,
  giveToHearth,
  hearthLevel,
  readShop,
} from './_lantern_shop.js';

const API = 'https://discord.com/api/v10';
const GOLD = 0xb8975a;
const RARITY_ICON = { common: '⬜', uncommon: '🟩', rare: '🟦', epic: '🟪', relic: '🟨' };
// The message's colour says whether to stoke (owner, 2026-12-14, as the tree bot): green
// ready, orange during the shared cooldown, charcoal when the fire is out
const READY_COLOR = { ready: 0x3ba55d, busy: 0xf0812a, out: 0x5d6168 };
/** A chance (0–1) as a percentage, to one decimal at most (20, 12.5). */
const pctOf = (x) => Math.round(x * 1000) / 10;
const READY_ICON = { ready: '🟢', busy: '🟠', out: '⚫' };

/** WLO's Discord server: the only one the game runs on. */
const wloGuild = (env = process.env) =>
  String(env.DISCORD_GUILD_ID_WLO || env.DISCORD_WLO || '').trim();

const ts = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const origin = (ctx) => `https://${ctx.resolvedHost || 'la-s78.app'}`;
const rarityName = (r) => say(`bot_lantern.rarity_${r}`);

/** A cooldown in words: "1 minute", "38 minutes", "4 hours". */
function duration(ms) {
  const min = Math.round(ms / 60000);
  if (min < 90) return sayCount('bot_lantern.minutes', min);
  return sayCount('bot_lantern.hours', Math.round((min / 60) * 10) / 10);
}

const bar = (fuel) => {
  const full = Math.round(fuel / 10);
  return '▰'.repeat(full) + '▱'.repeat(10 - full);
};

/**
 * The beacon as two embeds: the picture with its state, oil, level, who stoked last and when it
 * goes cold; then, under the picture and right above the buttons, whether it can be stoked (or
 * when) and any sticker waiting. Players on phones asked to see the countdown and 🔥 together
 * (owner, 2026-12-16); a message's text can't go below its picture, so it's a second embed.
 */
function beaconEmbeds(b, now, site, theme = 'classic', hearth = {}) {
  const fuel = fuelAt(b, now);
  const state = beaconState(fuel);
  const cold = coldAt(b, now);
  const ready = readiness(b, now);
  const status = [
    // One short line (owner, 2026-12-19: "🟠 Burning: wait X seconds", "aiming to fit on one
    // line"): the countdown only, no clock time (added 2026-12-16 as Discord doesn't always
    // redraw a relative time; the "Updated" footer and the redraws keep it fresh enough)
    `${READY_ICON[ready]} **${say(`bot_lantern.status_${{ busy: 'busy_wait', ready: 'ready_now', out: 'out_now' }[ready]}`, { when: ts(b.next) })}**`,
  ];
  // Three short lines above the picture (owner, 2026-12-16: the readouts took too much of a
  // phone's screen): the flame and its oil; the level; who stoked last and when it goes cold
  const head = say('bot_lantern.head', {
    state: say(`bot_lantern.state_${state}`),
    bar: bar(fuel),
    n: Math.round(fuel),
  });
  const lines = [
    // The drop chance now (owner, 2026-12-19: "display the current drop rate in %"), the
    // Trader's favour included: a rewarded stoke's chance, by the oil
    fuel > 0
      ? `${head} · ${say('bot_lantern.drop_pct', { n: pctOf(dropChance(fuel) + (hearth.favourUntil > now ? FAVOUR : 0)) })}`
      : head,
    // The streak: hours kept lit, and the best one (owner, 2026-12-18), in hours too (2026-12-30)
    fuel > 0 && b.litSince
      ? say('bot_lantern.level_lit', {
          level: levelNow(b, now),
          lit: duration(now - b.litSince),
          best: duration(bestLit(b, now)),
        })
      : say('bot_lantern.level_cold', { best: duration(bestLit(b, now)) }),
  ];
  if (cold && b.last)
    lines.push(
      say('bot_lantern.last_cold', {
        name: plain(b.last.name),
        when: ts(b.last.at),
        cold: ts(cold),
      }),
    );
  else if (cold) lines.push(say('bot_lantern.cold_at', { when: ts(cold) }));
  else if (b.at) lines.push(say('bot_lantern.cold_since', { when: ts(whenCold(b)) }));
  // (The Hearth's upgrades aren't listed here (owner, 2026-12-16): they're in the shop)
  if (b.drop) {
    // The rarity it fell with (rarities follow might and can change from day to day)
    status.push(
      say(b.drop.shiny ? 'bot_lantern.drop_fell_shiny' : 'bot_lantern.drop_fell', {
        rarity: rarityName(dropRarity(b.drop)),
      }),
    );
  }
  // An event (api/_lantern_events.js): what threatens the oil and how to save it, while it runs.
  // How it went is its own message in the channel (owner, 2026-12-19: the status held old
  // events too long and several piled up), posted when it ends (`postRecaps`)
  const ev = eventView(b, null, now);
  if (ev?.on) status.push(eventLine(ev));
  // The Wandering Trader's favour: the weekly goal reached, drops likelier for a while
  if (hearth.favourUntil > now) {
    status.push(
      say('bot_lantern.favour_on', {
        pct: Math.round(FAVOUR * 100),
        when: ts(hearth.favourUntil, 'f'),
      }),
    );
  }
  return [
    {
      title: say('bot_lantern.title', { tag: LANTERN_SET.alliance }),
      color: READY_COLOR[ready],
      description: lines.join('\n'),
      // In the last stoker's flame colour (api/_lantern_flames.js)
      // During an event, with it drawn in (api/_lantern_eventpic.js): the gale's wind, the thief
      // (an event's picture only once it's been made: artReady)
      image: {
        url: madePath(b, theme, state, ev)
          ? `${site}${madePath(b, theme, state, ev)}`
          : storedShape(theme, state, shapeShown(b, now)) ||
            fireUrl(site, postPicture(theme, state, b.last?.flame)),
      },
    },
    {
      color: READY_COLOR[ready],
      description: status.join('\n'),
      // "Updated · 14:32" (each viewer's own clock): every redraw changes the message, so
      // Discord redraws its relative times too, 🔄 included
      footer: { text: say('bot_lantern.updated') },
      timestamp: new Date(now).toISOString(),
    },
  ];
}

/**
 * 🔥 Stoke, ✨ Claim (while a sticker waits) and 📖 My album: icons only (owner, 2026-12-15),
 * so the game's row (with 🌐 the journal and 🔄 Refresh) stays on one line, phones too.
 */
function buttons(b, now = Date.now()) {
  const row = [
    {
      type: 2,
      // Blue when it can be stoked (or relit), grey during the cooldown
      style: readiness(b, now) === 'busy' ? 2 : 1,
      custom_id: 'lantern:stoke',
      emoji: { name: '🔥' },
    },
  ];
  if (b.drop) {
    row.push({
      type: 2,
      style: 3,
      custom_id: 'lantern:claim',
      emoji: { name: b.drop.shiny ? '🌟' : '✨' },
    });
  }
  row.push({
    type: 2,
    style: 2,
    custom_id: 'lantern:album',
    emoji: { name: '📖' },
  });
  return [{ type: 1, components: row }];
}

// The gift swap's wrappings, as SWAP_WRAPS (api/_lantern_events.js), and how many gifts are told of
const SWAP_MARKS = ['🟥', '🟩', '🟦', '🟫'];
const SWAP_LINES = 12;
// The marshmallow's stages: pale, golden, brown
const MALLOW_MARKS = ['⚪', '🟡', '🟤'];
// The fireworks' colours, as WORKS_COLOURS (api/_lantern_events.js)
const WORKS_MARKS = ['🟡', '🔴', '🔵', '🟢', '🟣'];
// The cat's hiding places, as PLACES (js/lantern-cat.js)
const CAT_MARKS = ['🛢️', '💰', '📦', '🧺'];
// The frost imps' hats, as IMPS_COLOURS
const IMP_MARKS = ['🔴', '🔵', '🟢', '🟡', '🟣'];

/**
 * What the event adds to the picture: the gale while it blows, the thief peeking then caught,
 * the caravan waiting then its barrel delivered, damp wood while it lasts.
 */
// An event's picture is made the first time it's asked for (a theme, flame, state and event:
// a few seconds), and Discord gives up on a picture that slow and shows the message with none
// (owner, 2026-12-23: "sometimes ... the gif never attaches"). So the message shows the event's
// picture only once it's known to be made (here, or noted in the store by another server);
// until then the plain fire's, while the picture is asked for behind the answer and the
// message redrawn with it.
const madePics = new Set();
/** The event's picture in the last stoker's fire shape, or flame colour (no shape, or no store). */
const eventPath = (b, theme, state, art) => {
  const shape = shapeShown(b);
  return eventPicture(
    theme,
    state,
    b.last?.flame,
    art,
    storedShape(theme, state, shape) ? shape : '',
  );
};
/**
 * The event's picture as it is now, once it's known to be made, or null. A snowball fight's is new
 * with every imp sent off: until it's made, the one with all five stands in for it.
 */
function madePath(b, theme, state, ev) {
  const art = eventArt(ev);
  if (!art) return null;
  // (nor is the ice's until it's made: the block as it was stands in, or whole)
  const less = ev.kind === 'frozen' && ev.on ? iceArts(ev) : [];
  const paths = [art, ...(ev.kind === 'imps' ? [IMPS_ALL] : less)];
  return paths.map((x) => eventPath(b, theme, state, x)).find((p) => madePics.has(p)) || null;
}
/**
 * The plain fire's address: a coloured one in the picture store, whose folder changes with the
 * pictures; the site's with PICTURE_V, as Discord keeps a picture by its address.
 */
const fireUrl = (site, path) => storedFlame(path) || `${site}${path}?v=${PICTURE_V}`;
const askedPics = new Map(); // path → when it was last asked for
const ASK_AGAIN_MS = 60 * 1000;
/** Before the game's message is built: its event picture known to be made, or asked for. */
async function artReady(b, now, site, theme, env = process.env) {
  const ev = eventView(b, null, now);
  const art = eventArt(ev);
  if (!art) return;
  const state = beaconState(fuelAt(b, now));
  const path = eventPath(b, theme, state, art);
  if (madePics.has(path)) return;
  const waitUntil = getWaitUntil();
  // (nowhere to make it behind the answer: shown as before)
  if (!waitUntil) return void madePics.add(path);
  // (a shadow's or the ice's pictures are its event's alone: remembered for an hour, not for good)
  const brief = ['shadow', 'frozen'].includes(ev.kind);
  const key = `${lanternPrefix(env)}pics${brief ? ':brief' : ''}`;
  const all = ev.kind === 'imps' ? eventPath(b, theme, state, IMPS_ALL) : path;
  const [known, whole] = await store(
    [path, ...(all === path ? [] : [all])].map((p) => ['SISMEMBER', key, p]),
    { env },
  ).catch(() => [0]);
  if (Number(whole) === 1) madePics.add(all);
  if (Number(known) === 1) return void madePics.add(path);
  if (now - (askedPics.get(path) || 0) < ASK_AGAIN_MS) return;
  askedPics.set(path, now);
  waitUntil(
    (async () => {
      try {
        const res = await fetch(`${site}${path}`, { signal: AbortSignal.timeout(25000) });
        await res.arrayBuffer();
        // (the plain fire sent in its place, when it couldn't be drawn, isn't the picture)
        if (!res.ok || !/immutable/.test(res.headers.get('cache-control') || '')) return;
        madePics.add(path);
        await store([['SADD', key, path], ...(brief ? [['EXPIRE', key, 3600]] : [])], { env });
        await refreshPost(site, env);
      } catch (err) {
        console.warn('Lantern: the event picture was not made:', err.message);
      }
    })(),
  );
}

/** The ice's pictures so far, the newest first: one for each fifth of it gone. */
export const iceArts = (ev) => {
  const step = Math.min(4, Math.floor(ev.melt / 20));
  return Array.from({ length: step + 1 }, (_, i) => `ice${step - i}-${ev.sticker}`);
};

export function eventArt(ev) {
  if (!ev) return null;
  if (ev.kind === 'gale') return ev.on ? 'gale' : null;
  if (ev.kind === 'damp') return ev.on ? 'damp' : null;
  if (ev.kind === 'star') return ev.on ? 'star' : null;
  // The marshmallow as toasted as it is, then burning for a moment
  if (ev.kind === 'mallow') return ev.on ? `mallow${ev.stage}` : ev.burning ? 'mallow3' : null;
  // The rockets waiting in the snow, then going up: the colours picked, the favourites filling the sky
  if (ev.kind === 'works') return ev.on ? 'works' : ev.flying ? flyArt(ev.counts, ev.faves) : null;
  // The frost imps still standing (one picture for each set of them)
  if (ev.kind === 'imps') return ev.on ? impsArt(ev.need) : null;
  // The dragon as awake as it is; ridden off, its gold with the two of them over it
  if (ev.kind === 'dragon')
    return ev.on ? (ev.rode ? 'dragon4' : `dragon${ev.stage}`) : ev.awake ? 'dragon3' : null;
  // Its tail where it was last seen; then the cat itself, out from behind its place
  if (ev.kind === 'cat') return ev.on ? `cat${ev.seen}` : ev.out ? `cat${4 + ev.home}` : null;
  // The shadow, by a code that doesn't tell whose it is; then the sticker itself
  if (ev.kind === 'shadow')
    return ev.on ? ev.code && `shade-${ev.code}` : ev.out ? `found-${ev.sticker}` : null;
  // The block of ice as melted as it is, the sticker in it; then the sticker, free
  if (ev.kind === 'frozen') return ev.on ? iceArts(ev)[0] : ev.out ? `found-${ev.sticker}` : null;
  // One cracker lies before the fire while there are any (no picture of who holds it, nor of a crown)
  if (ev.kind === 'cracker') return ev.on ? 'cracker' : null;
  // The pile, bigger as more join (always the same few pictures, whatever wrappings are in it)
  if (ev.kind === 'swap') return ev.on ? pileArt(ev.have) : null;
  if (ev.kind === 'caravan') return ev.on ? 'caravan' : ev.result === 'solved' ? 'paid' : null;
  // The signal lanterns hung over the fire, as they burn now (one picture a pattern)
  if (ev.kind === 'torches') return ev.on ? signalArt(ev.lit) : null;
  if (ev.kind === 'chest') return ev.on ? 'chest' : ev.result === 'solved' ? 'chestopen' : null;
  if (ev.kind !== 'thief') return null;
  if (ev.on) return 'peek';
  return ev.caught ? 'caught' : null;
}

/** An event's line on the message, with the stickers helpers found once it's solved. */
export function eventLine(ev) {
  const gifts = (ev.gifts || []).map((g) => giftLine({ ...g, name: plain(g.name), mine: false }));
  // (the gift swap tells who has whose in lines of their own)
  return [eventText(ev), ...gifts].filter(Boolean).join(ev.kind === 'swap' ? '\n' : ' ');
}

/** An event's text: running (what to do, until when) or how it ended. */
function eventText(ev) {
  if (ev.kind === 'caravan') {
    const names = ev.names.map(plain).join(', ');
    if (ev.rescue) {
      if (ev.on) {
        return say('bot_lantern.rescue_on', {
          oil: ev.oil,
          level: ev.level,
          have: ev.have,
          need: ev.need,
          skip: ev.skip,
          skipNeed: ev.skipNeed,
          when: ts(ev.until),
        });
      }
      if (ev.result === 'solved') {
        return say('bot_lantern.rescue_bought', { level: ev.level, names });
      }
      return say(ev.skipped ? 'bot_lantern.rescue_sent' : 'bot_lantern.rescue_left');
    }
    if (ev.on) {
      return say('bot_lantern.caravan_on2', {
        oil: ev.oil,
        have: ev.have,
        need: ev.need,
        skip: ev.skip,
        skipNeed: ev.skipNeed,
        when: ts(ev.until),
      });
    }
    if (ev.skipped) return say('bot_lantern.caravan_sent');
    return ev.result === 'solved'
      ? say('bot_lantern.caravan_bought', { oil: ev.oil, names })
      : say(ev.names.length ? 'bot_lantern.caravan_left_xp' : 'bot_lantern.caravan_left_none');
  }
  if (ev.kind === 'damp') {
    if (ev.on) {
      return say('bot_lantern.damp_on', {
        have: ev.have,
        need: ev.need,
        cost: ev.cost,
        when: ts(ev.until),
      });
    }
    if (ev.kindling) return say('bot_lantern.damp_kindled', { name: plain(ev.kindling) });
    return ev.result === 'solved'
      ? say('bot_lantern.damp_dried', { names: ev.names.map(plain).join(', ') })
      : say('bot_lantern.damp_passed');
  }
  if (ev.kind === 'star') {
    if (ev.on) return say('bot_lantern.star_on', { have: ev.have, when: ts(ev.until) });
    return ev.have
      ? say('bot_lantern.star_faded', { have: ev.have })
      : say('bot_lantern.star_missed');
  }
  if (ev.kind === 'mallow') {
    if (ev.on) {
      // What each stage brings; how far it's toasted is for the player to see (no timer)
      const track = ev.pays.map(
        (p, i) => `${MALLOW_MARKS[i]} 🪙 ${p.coins}${p.sticker ? ' 🎁' : ''}`,
      );
      return [
        say('bot_lantern.mallow_on'),
        track.join(' → '),
        say('bot_lantern.mallow_better'),
      ].join('\n');
    }
    if (!ev.have) return say('bot_lantern.mallow_none');
    // Who grabbed theirs at each stage, the brownest first
    const who = ev.grabs
      .map((names, i) => (names.length ? `${MALLOW_MARKS[i]} ${names.map(plain).join(', ')}` : ''))
      .filter(Boolean)
      .reverse();
    return [say('bot_lantern.mallow_burned'), who.join(' · ')].join('\n');
  }
  if (ev.kind === 'works') {
    if (ev.on) return say('bot_lantern.works_on', { when: ts(ev.until) });
    if (!ev.have) return say('bot_lantern.works_none');
    return say('bot_lantern.works_over', {
      colours: ev.faves
        .map((c) => `${WORKS_MARKS[c]} ${say(`bot_lantern.works_${ev.colours[c]}`)}`)
        .join(' · '),
      coins: ev.bonus,
      names: ev.names.map(plain).join(', '),
    });
  }
  if (ev.kind === 'imps') {
    if (ev.on) return say('bot_lantern.imps_on', { when: ts(ev.until), balls: ev.balls });
    const names = ev.names.map(plain).join(', ');
    const all = ev.colours.length;
    return [
      !ev.sent
        ? say('bot_lantern.imps_none')
        : ev.sent === all
          ? say('bot_lantern.imps_all', { names, coins: ev.coins })
          : say('bot_lantern.imps_some', { sent: ev.sent, all, names, coins: ev.coins }),
      ev.oil ? say('bot_lantern.imps_oil', { oil: ev.oil }) : '',
    ]
      .filter(Boolean)
      .join(' ');
  }
  if (ev.kind === 'dragon') {
    if (ev.on)
      return ev.rode
        ? say('bot_lantern.dragon_rode', { name: plain(ev.rode.name) })
        : say(['bot_lantern.dragon_0', 'bot_lantern.dragon_1', 'bot_lantern.dragon_2'][ev.stage]);
    const names = ev.takers.map((x) => `${plain(x.name)} +${x.coins}`).join(', ');
    return [
      ev.woke
        ? say('bot_lantern.dragon_woke', { name: plain(ev.woke.name) })
        : say(ev.rode ? 'bot_lantern.dragon_gone' : 'bot_lantern.dragon_slept'),
      names ? say('bot_lantern.dragon_gold', { names }) : '',
    ]
      .filter(Boolean)
      .join(' ');
  }
  if (ev.kind === 'cat') {
    if (ev.on) return say('bot_lantern.cat_on', { when: ts(ev.until) });
    return [
      say(`bot_lantern.cat_was_${ev.places[ev.home]}`),
      ev.names.length
        ? say('bot_lantern.cat_right', { coins: ev.bonus, names: ev.names.map(plain).join(', ') })
        : say('bot_lantern.cat_nobody'),
    ].join(' ');
  }
  if (ev.kind === 'shadow') {
    if (ev.on) return say('bot_lantern.shadow_on', { when: ts(ev.until) });
    return [
      say('bot_lantern.shadow_was', { name: plain(ev.choices[ev.home]) }),
      ev.names.length
        ? say('bot_lantern.cat_right', { coins: ev.bonus, names: ev.names.map(plain).join(', ') })
        : say('bot_lantern.cat_nobody'),
    ].join(' ');
  }
  if (ev.kind === 'frozen') {
    const names = ev.names.map(plain).join(', ');
    if (ev.on)
      return [
        say('bot_lantern.frozen_on', { when: ts(ev.until) }),
        `${'▰'.repeat(Math.round(ev.melt / 10))}${'▱'.repeat(10 - Math.round(ev.melt / 10))} ${ev.melt}%${names ? ` · ${names}` : ''}`,
      ].join('\n');
    if (ev.result === 'solved') return say('bot_lantern.frozen_free', { coins: ev.coins, names });
    return say('bot_lantern.frozen_left');
  }
  if (ev.kind === 'cracker') {
    if (!ev.on)
      return ev.pulled
        ? [
            say('bot_lantern.cracker_over', { n: ev.pulled }),
            ev.names.length
              ? say('bot_lantern.cracker_bigs', {
                  names: ev.names.map(plain).join(', '),
                  coins: ev.coins,
                })
              : '',
          ]
            .filter(Boolean)
            .join(' ')
        : say('bot_lantern.cracker_nobody');
    const { last } = ev;
    return [
      say('bot_lantern.cracker_on', { when: ts(ev.until) }),
      ev.holder
        ? say('bot_lantern.cracker_waits', { name: plain(ev.holder) })
        : say('bot_lantern.cracker_free'),
      last
        ? say('bot_lantern.cracker_last', {
            a: plain(last.names[0]),
            b: plain(last.names[1]),
            name: plain(last.names[last.big]),
          })
        : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (ev.kind === 'swap') {
    if (ev.on)
      return [
        say('bot_lantern.swap_on', { cost: ev.cost, when: ts(ev.until) }),
        ev.have ? say('bot_lantern.swap_pile', { n: ev.have }) : '',
      ]
        .filter(Boolean)
        .join('\n');
    if (!ev.have) return say('bot_lantern.swap_nobody');
    // Who has whose, a line each (the message has room for so many)
    const lines = ev.opened.slice(0, SWAP_LINES).map((x) =>
      say(x.from ? 'bot_lantern.swap_got' : 'bot_lantern.swap_merchant', {
        name: plain(x.name),
        from: plain(x.from || ''),
        coins: x.coins,
      }),
    );
    const more = ev.opened.length - lines.length;
    return [
      say('bot_lantern.swap_over', { n: ev.have }),
      ...lines,
      more > 0 ? say('bot_lantern.swap_more', { n: more }) : '',
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (ev.kind === 'chest') {
    if (ev.on) {
      // The last few tries (the message has room for so much); each: the setting, how many right
      const tries = ev.tries.slice(-CHEST_SHOWN).map((x) =>
        say('bot_lantern.chest_try_line', {
          code: chestCode(x.guess),
          right: x.right,
          need: ev.dials,
          name: plain(x.name),
        }),
      );
      return [
        say(ev.trial ? 'bot_lantern.chest_on_trial' : 'bot_lantern.chest_on', {
          again: ev.again,
          coins: ev.coins,
          when: ts(ev.until),
        }),
        ...(ev.tries.length > CHEST_SHOWN
          ? [say('bot_lantern.chest_earlier', { n: ev.tries.length - CHEST_SHOWN })]
          : []),
        ...(tries.length ? tries : [say('bot_lantern.chest_no_tries')]),
      ].join('\n');
    }
    const code = chestCode(ev.code);
    if (ev.result !== 'solved') return say('bot_lantern.chest_sealed', { code });
    return say(ev.trial ? 'bot_lantern.chest_opened_trial' : 'bot_lantern.chest_opened', {
      code,
      coins: ev.coins,
      name: plain(ev.tries.at(-1)?.name || ''),
      names: ev.names.map(plain).join(', '),
    });
  }
  if (ev.kind === 'torches') {
    if (ev.on) {
      return say(ev.trial ? 'bot_lantern.torches_on_trial' : 'bot_lantern.torches_on', {
        // (on a line of its own: after the heading the five wrapped in two on a phone)
        row: `\n${torchRow(ev.lit)}`,
        moves: ev.moves,
        oil: ev.oil,
        again: ev.again,
        when: ts(ev.until),
      });
    }
    return ev.result === 'solved'
      ? say(ev.trial ? 'bot_lantern.torches_lit_trial' : 'bot_lantern.torches_lit', {
          oil: ev.oil,
          names: ev.names.map(plain).join(', '),
        })
      : say('bot_lantern.torches_dark');
  }
  if (ev.on && ev.kind === 'gale') {
    return say('bot_lantern.gale_on', { have: ev.have, need: ev.need, when: ts(ev.until) });
  }
  if (ev.on) return say('bot_lantern.thief_on', { n: THIEF_DRAIN, when: ts(ev.until) });
  if (ev.kind === 'gale') {
    return ev.result === 'solved'
      ? say('bot_lantern.gale_calmed', { names: ev.names.map(plain).join(', ') })
      : say('bot_lantern.gale_passed');
  }
  return ev.result === 'solved'
    ? say('bot_lantern.thief_caught', { name: plain(ev.caught.name), n: ev.caught.stolen })
    : say('bot_lantern.thief_escaped');
}

/** The sealed chest's symbols, a dial's settings in order; a setting as text. */
export const CHEST_SYMS = ['🌙', '⭐', '🔥', '🗝️'];
const chestCode = (dials) => (dials || []).map((d) => CHEST_SYMS[d] || '❔').join(' ');
const CHEST_SHOWN = 8;
/**
 * The chest's dials, shown privately to one player: a menu a dial and the button that tries
 * the setting. What's picked so far rides in the custom ids ('-' for a dial not set yet), so
 * nothing is kept between presses.
 */
function chestDials(state, note = '') {
  const picks = [...String(state || '')].slice(0, CHEST_DIALS);
  while (picks.length < CHEST_DIALS) picks.push('-');
  const set = picks.every((x) => /^\d$/.test(x));
  return {
    content: [note, say('bot_lantern.chest_pick')].filter(Boolean).join('\n'),
    embeds: [],
    components: [
      ...picks.map((cur, i) => ({
        type: 1,
        components: [
          {
            type: 3,
            custom_id: `lantern:chestdial:${picks.join('')}:${i}`,
            placeholder: say('bot_lantern.chest_dial', { n: i + 1 }),
            options: CHEST_SYMS.map((sym, k) => ({
              label: say('bot_lantern.chest_dial_opt', {
                n: i + 1,
                name: say(`bot_lantern.chest_sym_${k}`),
              }),
              value: String(k),
              emoji: { name: sym },
              default: cur === String(k),
            })),
          },
        ],
      })),
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 1,
            custom_id: `lantern:chest:${set ? picks.join('') : 'x'}`,
            emoji: { name: '🔐' },
            label: say('bot_lantern.chest_try_btn'),
            disabled: !set,
          },
        ],
      },
    ],
  };
}

/** The signal lanterns as a line of text: 🏮 burning, ⚫ dark. */
const torchRow = (lit) => lit.map((on) => (on ? '🏮' : '⚫')).join(' ');

/**
 * The running event's buttons: 🛡️ Shield the flame, the thief's barrels (searched: off), 🪙
 * Chip in for the caravan, or 🪵 Dry the wood and 🔥 dry kindling.
 */
export function eventRow(ev) {
  if (!ev?.on) return null;
  if (ev.kind === 'caravan') {
    return {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          custom_id: 'lantern:chip',
          emoji: { name: '🪙' },
          label: say('bot_lantern.caravan_btn', { n: ev.chip, have: ev.have, need: ev.need }),
        },
        // Sent away by enough players: no reward, the next event needn't wait
        {
          type: 2,
          style: 2,
          custom_id: 'lantern:skip',
          emoji: { name: '👋' },
          label: say('bot_lantern.rescue_skip_btn', { have: ev.skip, need: ev.skipNeed }),
        },
      ],
    };
  }
  if (ev.kind === 'damp') {
    return {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          custom_id: 'lantern:dry',
          emoji: { name: '🪵' },
          label: say('bot_lantern.damp_btn', { have: ev.have, need: ev.need }),
        },
        {
          type: 2,
          style: 2,
          custom_id: 'lantern:kindling',
          emoji: { name: '🔥' },
          label: say('bot_lantern.kindling_btn', { cost: KINDLING_COST }),
        },
      ],
    };
  }
  if (ev.kind === 'star') {
    return {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          custom_id: 'lantern:wish',
          emoji: { name: '🌠' },
          label: say('bot_lantern.star_btn'),
        },
      ],
    };
  }
  if (ev.kind === 'mallow') {
    return {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          custom_id: 'lantern:grab',
          emoji: { name: '🍡' },
          label: say('bot_lantern.mallow_btn'),
        },
      ],
    };
  }
  if (ev.kind === 'dragon') {
    // The same button for everyone (Kek's press on it is the ride: applyHoard)
    return {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          custom_id: 'lantern:hoard',
          emoji: { name: '🪙' },
          label: say('bot_lantern.dragon_btn', { n: ev.pay }),
        },
      ],
    };
  }
  if (ev.kind === 'cracker') {
    return {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          custom_id: 'lantern:cracker',
          emoji: { name: '🎉' },
          label: ev.holder
            ? say('bot_lantern.cracker_pull_btn', { name: ev.holder }).slice(0, 80)
            : say('bot_lantern.cracker_hold_btn'),
        },
      ],
    };
  }
  if (ev.kind === 'swap') {
    // A button a wrapping
    return {
      type: 1,
      components: ev.wraps.map((id, i) => ({
        type: 2,
        style: 2,
        custom_id: `lantern:swap:${i}`,
        emoji: { name: SWAP_MARKS[i] },
        label: say(`bot_lantern.swap_${id}`),
      })),
    };
  }
  if (ev.kind === 'cat') {
    return {
      type: 1,
      components: ev.places.map((id, i) => ({
        type: 2,
        style: 2,
        custom_id: `lantern:cat:${i}`,
        emoji: { name: CAT_MARKS[i] },
        label: say(`bot_lantern.cat_${id}`),
      })),
    };
  }
  if (ev.kind === 'shadow') {
    return {
      type: 1,
      components: ev.choices.map((label, i) => ({
        type: 2,
        style: 2,
        custom_id: `lantern:shadow:${i}`,
        label,
      })),
    };
  }
  if (ev.kind === 'works') {
    // A button a colour, with how many have picked it
    return {
      type: 1,
      components: ev.colours.map((id, i) => ({
        type: 2,
        style: 2,
        custom_id: `lantern:rocket:${i}`,
        emoji: { name: WORKS_MARKS[i] },
        label: [say(`bot_lantern.works_${id}`), ev.counts[i] || ''].filter(Boolean).join(' '),
      })),
    };
  }
  if (ev.kind === 'imps') {
    // A button an imp, by its hat, with the hits it still takes when that's more than one
    return {
      type: 1,
      components: ev.need.map((n, i) => ({
        type: 2,
        style: 2,
        custom_id: `lantern:snowball:${i}`,
        emoji: { name: IMP_MARKS[i] },
        ...(n === 1 ? {} : { label: n ? String(n) : '✓' }),
        disabled: !n,
      })),
    };
  }
  if (ev.kind === 'chest') {
    // One button: the dials open privately (chestDials)
    return {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          custom_id: 'lantern:chestopen',
          emoji: { name: '🔐' },
          label: say('bot_lantern.chest_btn'),
        },
      ],
    };
  }
  if (ev.kind === 'torches') {
    // One button a torch, in their order: burning ones stand out (pressing one douses it)
    return {
      type: 1,
      components: ev.lit.map((on, i) => ({
        type: 2,
        style: on ? 1 : 2,
        custom_id: `lantern:torch:${i}`,
        emoji: { name: on ? '🏮' : '⚫' },
        label: String(i + 1),
      })),
    };
  }
  if (ev.kind === 'gale') {
    return {
      type: 1,
      components: [
        {
          type: 2,
          style: 1,
          custom_id: 'lantern:shield',
          emoji: { name: '🛡️' },
          label: say('bot_lantern.gale_btn', { have: ev.have, need: ev.need }),
        },
      ],
    };
  }
  // An event without a button of its own (the frozen sticker: a stoke melts it) has no row:
  // Discord refuses the whole message for an empty one (2026-12-31)
  if (ev.kind !== 'thief') return null;
  return {
    type: 1,
    components: Array.from({ length: ev.spots }, (_, i) => ({
      type: 2,
      style: 2,
      custom_id: `lantern:search:${i}`,
      emoji: { name: '🛢️' },
      label: String(i + 1),
      disabled: ev.searched.includes(i),
    })),
  };
}

/** The game's message for everyone (English, as every shared post). */
const gameMessage = (b, now, site, theme, hearth) =>
  inLocale('en', () => {
    if (veiled(b, now)) b = { ...b, drop: null }; // a spark round hides it
    const rows = buttons(b, now);
    // The page (portal/lantern.html, step L2): the beacon larger and the album as a book
    rows[0].components.push({
      type: 2,
      style: 5,
      url: `${site}/lantern.html`,
      emoji: { name: '🌐' }, // a website (Discord adds its ↗ link mark)
    });
    // Refresh (owner, 2026-12-15): anyone can bring the message up to date at once (its colour,
    // status line and picture), without waiting for the 5-minute check. Five buttons at most
    // in a row: Stoke, Claim, My album, Open the journal and this.
    rows[0].components.push({
      type: 2,
      style: 2,
      custom_id: 'lantern:refresh',
      emoji: { name: '🔄' },
    });
    const evRow = eventRow(eventView(b, null, now));
    if (evRow) rows.push(evRow);
    return { embeds: beaconEmbeds(b, now, site, theme, hearth), components: rows };
  });

/**
 * The shared message brought up to date (after a stoke, a claim or an event press). One at a
 * time, with one more after it for any asked for meanwhile (2026-12-24: three shields pressed
 * together each read the beacon and edited the message on their own, so an older reading
 * could land last and the count stay wrong until the 5-minute check; and Discord, asked for
 * a burst of edits, refused some). Errors are logged.
 */
export async function refreshPost(site, env = process.env, now = Date.now()) {
  const p = lanternPrefix(env);
  const lock = `${p}redraw:lock`;
  const again = `${p}redraw:again`;
  // The draws begun and the draws done, counted, so one who waits knows when a draw begun
  // after they asked has reached Discord
  const begun = `${p}redraw:begun`;
  const done = `${p}redraw:done`;
  let mine = false;
  try {
    const [got] = await store([['SET', lock, '1', 'NX', 'PX', '8000']], { env });
    if (got !== 'OK') {
      // Someone is drawing it: they draw once more when done, and this one waits for that
      // draw (2026-12-24: it answered at once, and a sticker's drop, told to the pages when
      // this answers, reached them a second or two before Discord's message had it)
      const [, n] = await store(
        [
          ['SET', again, '1', 'PX', '8000'],
          ['GET', begun],
        ],
        { env },
      );
      const want = (Number(n) || 0) + 1;
      let free = 0;
      for (const until = Date.now() + 6000; Date.now() < until; ) {
        await new Promise((r) => setTimeout(r, 200));
        const [d, held] = await store(
          [
            ['GET', done],
            ['EXISTS', lock],
          ],
          { env },
        );
        if ((Number(d) || 0) >= want) return;
        // Nobody is drawing and it isn't drawn (asked just as they finished): drawn here
        free = held ? 0 : free + 1;
        if (free >= 2) return await refreshPost(site, env);
      }
      return;
    }
    mine = true;
  } catch (err) {
    // (the store can't say: drawn all the same, as before)
    console.warn('Lantern: redraw not queued:', err.message);
  }
  try {
    for (let i = 0; ; i++) {
      let n = 0;
      if (mine) {
        [n] = await store(
          [
            ['INCR', begun],
            ['PEXPIRE', lock, '8000'],
          ],
          { env },
        );
      }
      await drawPost(site, env, i ? Date.now() : now);
      if (!mine) return;
      // (neither count is ever let go: an old `done` beside a new `begun` would answer at once)
      await store([['SET', done, String(n)]], { env });
      // (after a long burst the one still asked for is left for the look below, not taken
      // and dropped: 2026-12-24)
      if (i >= 5) break;
      const [more] = await store([['GETDEL', again]], { env });
      if (!more) break;
    }
  } catch (err) {
    console.error('Lantern: the message could not be edited:', err.message);
  } finally {
    if (mine) {
      // (one asked for between the last look and the lock's end is drawn too)
      const [, late] = await store(
        [
          ['DEL', lock],
          ['GETDEL', again],
        ],
        { env },
      ).catch(() => []);
      if (late) await refreshPost(site, env);
    }
  }
}

async function drawPost(site, env, now) {
  try {
    let post = await readPost({ env });
    if (!post?.channel || !post?.message) return;
    if (await roundRunning({ env })) return; // the round has the message; it restores it
    const [{ beacon, hearth }, theme] = await Promise.all([
      readBeacon({ env }),
      readTheme({ env, now }),
    ]);
    await artReady(beacon, now, site, theme.id, env);
    // (attachments: [] drops a spark round's picture, if one was the last thing shown)
    const edit = () =>
      sendMessage(
        post.channel,
        { ...gameMessage(beacon, now, site, theme.id, hearth), attachments: [] },
        { messageId: post.message },
      );
    let res = await edit();
    if (res.status === 404) {
      // Moved by another server within the last minute, and this one remembered the old place
      // (2026-12-28: about 400 of these a week, each a press the message didn't show)
      const moved = await readPost({ env, fresh: true });
      if (moved?.channel && moved?.message && moved.message !== post.message) {
        if (await roundRunning({ env })) return; // (it may have moved for a round)
        post = moved;
        res = await edit();
      }
    }
    if (res.status === 429) {
      // Discord says to wait: once, for as long as it asks (2 seconds at most)
      const wait = Number((await res.json().catch(() => ({})))?.retry_after) || 1;
      await new Promise((r) => setTimeout(r, Math.min(2000, wait * 1000) + 50));
      res = await edit();
    }
    if (!res.ok) console.error('Lantern: the message could not be edited:', res.status);
    else await saveShown(shownAs(beacon, now, theme.id), { env });
    await postRecaps(post.channel, beacon, now, env);
  } catch (err) {
    console.error('Lantern: the message could not be edited:', err.message);
  }
}

/** A recap in the channel, as English as every shared post, pinging nobody. */
const recap = (channel, lines) =>
  sendMessage(channel, {
    content: lines.filter(Boolean).join('\n'),
    allowed_mentions: { parse: [] },
  }).then((r) => {
    if (!r.ok) console.error('Lantern: the recap was not posted:', r.status);
  });

/**
 * An event that has ended gets a lasting message of its own under the game's (owner,
 * 2026-12-19: "leaving a permanent message in chat when the round ends, so there is something
 * to reference"): how it went and the stickers helpers found. Once per event (`firstRecap`),
 * looked up only while an ended one is still told. Errors are logged.
 */
async function postRecaps(channel, beacon, now, env = process.env) {
  try {
    const ev = eventView(beacon, null, now);
    // (the fireworks' and the snowball fight's once they're paid, so it has the stickers found)
    if (PAID_AFTER.includes(ev?.kind) && unsettled(beacon, now)) return;
    if (!ev || ev.on || !(await firstRecap(`ev:${ev.kind}:${ev.at}`, { env }))) return;
    await noteResult(lanternPrefix(env), beacon, ev, { env }); // for Steward Tools
    await recap(
      channel,
      inLocale('en', () => [`📜 ${eventLine(ev)}`]),
    );
    // The open pages told too: nobody pressed anything, and they aren't told beforehand when
    // the marshmallow burns, nor how the fireworks or the snowball fight went
    if (['mallow', ...PAID_AFTER].includes(ev.kind)) await announceBeacon(beacon, { env, now });
  } catch (err) {
    console.error('Lantern: the recap was not posted:', err.message);
  }
}

/**
 * A spark round has ended: the game's message restored, then its catches and stickers as a
 * lasting message (they were on the game's message until 🔄 or the next round). Errors logged.
 */
export async function roundOver(site, { drawn = () => {}, env = process.env } = {}) {
  await refreshPost(site, env);
  drawn();
  try {
    const [post, last] = await Promise.all([readPost({ env }), lastRound({ env })]);
    if (!post?.channel || !last?.id || !(await firstRecap(`round:${last.id}`, { env }))) return;
    await recap(
      post.channel,
      inLocale('en', () => [
        `📜 ${
          last.scores?.length
            ? say('bot_lantern.round_last', {
                list: last.scores.map((c) => `${plain(c.name)} ${c.n}`).join(' · '),
              })
            : say('bot_lantern.round_last_none')
        }`,
        // The Shiny stickers caught during it, then the end's
        ...(last.shiny || []).map((f) =>
          say('bot_lantern.round_shiny_found', {
            name: plain(f.name),
            sticker: STICKERS.find((s) => s.id === f.sticker)?.name || f.sticker,
            rarity: say(`bot_lantern.rarity_${f.rarity}`),
          }),
        ),
        ...(last.prizes || []).map((p) => giftLine({ ...p, name: plain(p.name), mine: false })),
      ]),
    );
  } catch (err) {
    console.error('Lantern: the round recap was not posted:', err.message);
  }
}

/** Monday's recap is posted from this hour (UTC), by the first 5-minute check after it. */
const WEEK_HOUR = 8;
const WEEK_ICONS = { stickers: '🎴', shiny: '✨', stokes: '🔥', stolen: '🫳' };
const commas = (n) => n.toLocaleString('en');
let weekTold = ''; // the week this server last asked about, so the store isn't asked again

/** "21–27 December", or "28 December – 3 January". */
const weekDates = ({ from, to }) => {
  const told = (day, options) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
  const full = { day: 'numeric', month: 'long' };
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${told(from, { day: 'numeric' })}–${told(to, full)}`
    : `${told(from, full)} – ${told(to, full)}`;
};

/** Monday's recap card, in English as every shared post: last week's top places. */
const weekCard = (week) =>
  inLocale('en', () => ({
    title: say('bot_lantern.week_title'),
    color: GOLD,
    description: [
      `-# ${weekDates(week)}`,
      ...STATS.filter((stat) => week.boards[stat].rows.length).flatMap((stat) => [
        '',
        `${WEEK_ICONS[stat]} **${say(`bot_lantern.stat_${stat}`)}**`,
        ...week.boards[stat].rows.map(
          (r) => `${MEDALS[r.place - 1]} ${plain(r.name)} · **${commas(r.n)}**`,
        ),
        week.boards[stat].more
          ? `-# ${say('bot_lantern.week_more', { n: week.boards[stat].more })}`
          : null,
      ]),
      '',
      say('bot_lantern.week_total', {
        stokes: `**${commas(week.totals.stokes)}**`,
        stickers: `**${commas(week.totals.stickers)}**`,
      }),
      `-# ${say('bot_lantern.week_new')}`,
    ]
      .filter((line) => line != null)
      .join('\n'),
  }));

/**
 * Monday's recap (owner, 2026-12-27): last week's best on the leaderboards, as a lasting card in
 * the game's channel, pinging nobody. Once a week, from Monday 08:00 UTC; nothing after a week
 * nobody played. Refused by Discord, it's tried again at the next check. Errors are logged.
 */
async function postWeek(channel, now, env = process.env) {
  const at = new Date(now);
  if (at.getUTCDay() !== 1 || at.getUTCHours() < WEEK_HOUR) return;
  const tag = `week:${periods(now).week}`;
  const mine = lanternPrefix(env) + tag;
  if (weekTold === mine) return;
  try {
    if (await firstRecap(tag, { env })) {
      const week = await lastWeek(lanternPrefix(env), { now, env }).catch(async (err) => {
        await forgetRecap(tag, { env });
        throw err;
      });
      if (week) {
        const r = await sendMessage(channel, {
          embeds: [weekCard(week)],
          allowed_mentions: { parse: [] },
        });
        if (!r.ok) {
          console.error('Lantern: the week’s recap was not posted:', r.status);
          await forgetRecap(tag, { env });
          return;
        }
      }
    }
    weekTold = mine;
  } catch (err) {
    console.error('Lantern: the week’s recap was not posted:', err.message);
  }
}

/**
 * A streak milestone's card (owner, 2026-12-30; api/_lantern_miles.js), as English as every shared
 * post: the reward, who it's for, and its Claim button. Always as tall, however many claim, so
 * nothing above it moves (owner: "Moving that at all could cause upsets").
 */
const mileCard = ({ id, day }, n) =>
  inLocale('en', () => ({
    embeds: [
      {
        title: say('bot_lantern.mile_title', { time: days(day) }),
        color: GOLD,
        description: [
          say(day === 1 ? 'bot_lantern.mile_text_first' : 'bot_lantern.mile_text', {
            need: MILE_STOKES,
            prize: milePrize(prizeOf(day)),
          }),
          '',
          say('bot_lantern.mile_claims', { n }),
          `-# ${say('bot_lantern.mile_next', {
            time: days(nextDay(day)),
            prize: milePrize(prizeOf(nextDay(day))),
          })}`,
        ].join('\n'),
      },
    ],
    components: [{ type: 1, components: [mileButton(id)] }],
    allowed_mentions: { parse: [] },
  }));
const mileButton = (id) => ({
  type: 2,
  style: 3,
  custom_id: `lantern:mile:${id}`,
  emoji: { name: '🏅' },
  label: say('bot_lantern.mile_btn'),
});

/** Something to race for is on, or about to pay: nothing may move the message's buttons. */
const upForGrabs = async (beacon, now, env = process.env) =>
  Boolean(
    beacon.drop ||
      eventView(beacon, null, now)?.on ||
      unsettled(beacon, now) ||
      (await roundRunning({ env })),
  );

/**
 * A milestone just reached: its card posted once, by whichever check comes first. A new message
 * moves the game's own up, so it waits while players may be pressing there (a sticker, an event
 * or a spark round), MILE_WAIT_MS at most. One reached longer ago than MILE_LATE_MS isn't told
 * (the page and the album still offer it): so nothing from before the milestones began is either.
 */
const MILE_WAIT_MS = 30 * 60 * 1000;
const MILE_LATE_MS = 2 * 3600 * 1000;
let mileTold = ''; // (this server's memory: most checks ask the store nothing)
async function postMile(channel, beacon, now, env = process.env) {
  const m = mileReached(beacon, now);
  if (!m || now - m.at > MILE_LATE_MS) return;
  const tag = `mile:${m.id}`;
  const mine = lanternPrefix(env) + tag;
  if (mileTold === mine) return;
  try {
    const busy = await upForGrabs(beacon, now, env);
    if (busy && now - m.at < MILE_WAIT_MS) return;
    if (await firstRecap(tag, { env })) {
      const card = await readMileCard({ env });
      const r = await sendMessage(channel, mileCard(m, card?.id === m.id ? card.n : 0));
      if (!r.ok) {
        console.error('Lantern: the milestone was not posted:', r.status);
        await forgetRecap(tag, { env });
        return;
      }
      const { id: message } = await r.json();
      await placeMileCard({ id: m.id, channel, message }, { env });
    }
    mileTold = mine;
  } catch (err) {
    console.error('Lantern: the milestone was not posted:', err.message);
  }
}

/** A claim counted on the milestone's card, after the answer. Errors are logged. */
export const countMileClaim = (env = process.env) =>
  afterAnswer(async () => {
    try {
      const card = await readMileCard({ env });
      if (!card?.message) return;
      const day = Number(card.id.split(':')[1]);
      const r = await sendMessage(card.channel, mileCard({ id: card.id, day }, card.n), {
        messageId: card.message,
      });
      if (!r.ok) console.error('Lantern: the milestone’s card was not edited:', r.status);
    } catch (err) {
      console.error('Lantern: the milestone’s card was not edited:', err.message);
    }
  });

/** 🏅 Claim, on the card or in the private album and profile: a private answer, with any sticker. */
async function doMile(ctx, { uid, name, site, id }) {
  const out = await claimMile({ uid, name, avatar: avatarUrl(ctx.interaction), id });
  if (out.result === 'ok') await countMileClaim();
  const text = mileNotice(out).join('\n');
  if (!out.sticker) return sendEphemeralMessage(ctx.res, text);
  const { sticker, shiny } = out;
  return privately(ctx.res, { embeds: [stickerCard({ site, sticker, shiny, text })] });
}

/**
 * The reward waiting for a player ({ line, row }: its words, and its button's row), for the
 * private answers nobody races in: never a stoke's, which would move a sticker's Claim button.
 */
async function mileWaiting(p) {
  try {
    const { beacon } = await readBeacon();
    const { ready } = mileFor(beacon, p, Date.now());
    if (!ready) return null;
    return {
      line: say('bot_lantern.mile_ready', { time: days(ready.day), prize: milePrize(ready) }),
      row: { type: 1, components: [mileButton(ready.id)] },
    };
  } catch (err) {
    console.error('Lantern: the waiting milestone was not read:', err.message);
    return null;
  }
}

/**
 * What the message shows, to compare: its readiness, theme, whether a sticker waits and the
 * event, running or over ("busy:christmas:drop:caravan-over").
 */
const shownAs = (b, now, theme) => {
  const ev = eventView(b, null, now);
  // (the marshmallow is redrawn at each stage, as it burns, and once it has; the fireworks as
  // they go up, and once they're out)
  const step =
    ev?.kind === 'mallow'
      ? ev.on
        ? ev.stage
        : ev.burning
          ? '-burning'
          : ''
      : ev?.flying
        ? '-flying'
        : ev?.awake
          ? '-awake'
          : ['shadow', 'frozen'].includes(ev?.kind)
            ? ev.out
              ? '-out'
              : ''
            : ev?.kind === 'cat'
              ? ev.on
                ? ev.seen // (redrawn by the next check once its tail has moved)
                : ev.out
                  ? '-out'
                  : ''
              : '';
  const told = ev ? `:${ev.kind}${ev.on ? '' : '-over'}${step}` : '';
  return `${readiness(b, now)}:${theme}${b.drop && !veiled(b, now) ? ':drop' : ''}${told}`;
};

/** The event roll with the kinds switched on for the scene shown; those that start on if that's unread. */
async function rollOf(env) {
  try {
    const [pool, theme] = await Promise.all([readPool({ env }), readTheme({ env })]);
    const groups = groupsFor(pool, theme.id);
    return (b, o) => rollEvent(b, { ...o, groups });
  } catch (err) {
    console.error('Lantern: the event switches were not read:', err.message);
    return rollEvent;
  }
}

/**
 * The 5-minute check (POST /api/calendar, with the reminders): first a chance of a sticker
 * falling on its own (owner, 2026-12-16; not on a dry run); then, when the cooldown has ended,
 * the fire has gone out or a sticker fell since the message was last edited, it's edited so its
 * colour, status line and Claim button are right.
 */
export async function checkLanternPost({
  site,
  dryRun = false,
  roll = Math.random,
  env = process.env,
} = {}) {
  if (!lanternReady()) return { skipped: 'no store' };
  // Today's copy of the albums in the Gist and today's rarities: here, not on every button and
  // page check (owner, 2026-12-17: two store commands each, for a once-a-day job)
  if (!dryRun) await dailyCopy({ env });
  if (!dryRun)
    await givePast({ env }).catch((err) =>
      console.error('Lantern: the first stamps were not given:', err.message),
    );
  // A caravan that left unpaid gives its coins back, and the fireworks' favourite pays, before the roll (which waits for that)
  const settled = dryRun
    ? 0
    : await settleEvents({ env }).catch((err) => {
        console.error('Lantern: the coins an event owed were not paid:', err.message);
        return 0;
      });
  const fell = dryRun
    ? null
    : await wildDrop({ rand: roll, env, also: await rollOf(env) }).catch((err) => {
        console.error('Lantern: the wild drop failed:', err.message);
        return null;
      });
  // A sticker that fell: told to the open pages once Discord has the message (revealDrop),
  // and its timing logged (followDrop)
  const reveal = (edit = null) =>
    fell?.drop ? followDrop({ env, edit, drop: fell.drop, from: 'wild', held: fell.held }) : null;
  const post = await readPost({ env });
  if (!post?.channel || !post?.message) {
    await reveal();
    return { skipped: 'no message' };
  }
  const at = Date.now();
  const [{ beacon }, shown, theme] = await Promise.all([
    readBeacon({ env }),
    readShown({ env }),
    readTheme({ env, now: at }),
  ]);
  if (!dryRun) {
    await lowAlert(beacon, env, at);
    await postWeek(post.channel, at, env);
    await postMile(post.channel, beacon, at, env);
  }
  const now = shownAs(beacon, at, theme.id);
  const dropped = {
    ...(fell?.drop ? { dropped: fell.drop.sticker } : {}),
    ...(fell?.event ? { event: fell.event.kind } : {}),
  };
  // While the fire burns it's redrawn at every check anyway, so its relative times ("the next
  // stoke opens in…", "stoked … ago", "goes cold in…") are never more than 5 minutes old
  // (A cold beacon's message is left alone unless an event came or went: a caravan)
  if (
    now === shown &&
    readiness(beacon, at) === 'out' &&
    !fell?.event &&
    !settled &&
    !eventView(beacon, null, at)?.on
  ) {
    await reveal();
    return { shown, ...dropped };
  }
  // (The one it replaced at a cold fire never ran out: its ending told first)
  if (!dryRun && fell?.over)
    await postRecaps(post.channel, { ...beacon, event: { ...fell.over, until: at } }, at, env);
  // A new event: the message moves down to be the newest, so it's noticed
  const bump = !dryRun && fell?.event ? bumpPost(site, env) : null;
  const edit = !dryRun && !fell?.event ? refreshPost(site, env) : null;
  const [moved] = await Promise.all([bump, edit, reveal(bump || edit)]);
  // Fireworks begun by one of these checks go up as the next one comes, a moment before or after
  if (!dryRun) followEvent({ beacon, site, theme: theme.id, env, now: Date.now() });
  return { shown: now, was: shown, edited: !dryRun, ...(moved ? { moved } : {}), ...dropped };
}

/** Phone alerts: the fire nearly out (api/_lantern_alerts.js); never fails the check. */
const lowAlert = (beacon, env, now) =>
  alertIfLow(lanternPrefix(env), coldAt(beacon, now), {
    oil: fuelAt(beacon, now),
    env,
    now,
  }).catch((err) => console.error('Lantern: the low-fire alert failed:', err.message));

/**
 * The 1-minute check (owner, 2026-12-20: "refreshing the game's stoke timer and state more
 * often … doesn't re-run a ton of unnecessary functions every minute"): POST /api/calendar
 * `check-lantern`, its own cron-job.org job. One store request; the message is edited only when
 * what it shows has changed (the cooldown ended: green again; the fire went out; an event ended),
 * so the colour lags a minute at most, not five (the end of a wait: not at all, followStoke). No rolls (a wild sticker, an event: the
 * 5-minute check's, so the odds are unchanged), no Gist, nothing else of the 5-minute check's;
 * its redraw every 5 minutes still keeps the message's times fresh.
 */
export async function checkLanternShown({ site, env = process.env, now = Date.now() } = {}) {
  if (!lanternReady()) return { skipped: 'no store' };
  const { post, beacon, shown, theme, round } = await readForCheck({ env, now });
  await lowAlert(beacon, env, now);
  if (!post?.channel || !post?.message) return { skipped: 'no message' };
  if (round) return { skipped: 'spark round' }; // the round has the message; it restores it
  const nowShown = shownAs(beacon, now, theme.id);
  // (fireworks that went up, or a snowball fight that ended, with nobody waiting: paid first)
  const paid =
    PAID_AFTER.includes(beacon.event?.kind) && unsettled(beacon, now)
      ? await settleEvents({ env, now }).catch(() => 0)
      : 0;
  if (nowShown !== shown || paid) await refreshPost(site, env, now);
  await postMile(post.channel, beacon, now, env);
  followEvent({ beacon, site, theme: theme.id, env, now });
  followStoke({ beacon, env, site, now });
  return nowShown === shown ? { shown } : { shown: nowShown, was: shown, edited: true };
}

/**
 * The marshmallow changes at moments of its own, not on the minute, so the message and the pages
 * ran up to a minute late (owner, 2026-12-29: "Yes, add all of the proposed changes"). So the
 * check waits, behind its answer, for each change due before the next check, and redraws the
 * message as it comes: that tells the pages too when it burns (`postRecaps`). The picture it
 * will need is made meanwhile. Nothing says beforehand when that is: not the answer, not the log.
 * Where a function can't go on after its answer, the next check redraws it, as before.
 * The fireworks' launch and the snowball fight's end are waited for in the same way, and what they
 * owe is paid then.
 */
const CHECK_EVERY_MS = 60 * 1000;
const AFTER_MS = 150; // (just past the moment, so every clock agrees it has come)
const DRAW_AHEAD_MS = 12 * 1000; // the fireworks' picture is made from the picks so far, then
const waitTill = (at) => new Promise((done) => setTimeout(done, Math.max(0, at - Date.now())));
function followEvent({ beacon, site, theme, env, now }) {
  const waitUntil = getWaitUntil();
  if (!waitUntil) return;
  const launch = settlesAt(beacon, now);
  const due = [...mallowChanges(beacon, now), ...(launch ? [launch] : [])].filter(
    (at) => at - now <= CHECK_EVERY_MS,
  );
  if (!due.length) return;
  waitUntil(
    (async () => {
      if (launch) {
        await waitTill(launch - DRAW_AHEAD_MS);
        beacon = (await readBeacon({ env })).beacon;
      }
      for (const at of due) await artReady(beacon, at + AFTER_MS, site, theme, env);
      for (const at of due) {
        await waitTill(at + AFTER_MS);
        if (launch) await settleEvents({ env });
        await refreshPost(site, env);
      }
    })().catch((err) => console.error('Lantern: the event was not redrawn:', err.message)),
  );
}

/**
 * The Stoke button turns blue as the wait between stokes ends, not at the next check, up to a
 * minute late (owner, 2026-12-29: "can anything be done to improve the responsiveness of
 * Discord's game state, such as the cooldown or the stoke ready status?"). A wait is a minute at
 * least and the checks a minute apart, so one falls in every wait: it stays, behind its answer,
 * until the wait ends, and redraws the message then. Nothing is asked of the store meanwhile.
 */
const COOLDOWN_LEFT_MS = COOLDOWN + 1000; // (a wait ends on a whole second)
function followStoke({ beacon, site, env, now }) {
  const waitUntil = getWaitUntil();
  if (!waitUntil || readiness(beacon, now) !== 'busy') return;
  const { next } = beacon;
  if (next - now > COOLDOWN_LEFT_MS) return;
  waitUntil(
    (async () => {
      await new Promise((done) => setTimeout(done, Math.max(0, next + 20 - Date.now())));
      // (already stoked again, or drawn as ready by someone else: nothing to do)
      const { beacon: b, shown, theme } = await readForCheck({ env, now: Date.now() });
      if (b.next !== next || shownAs(b, Date.now(), theme.id) === shown) return;
      await refreshPost(site, env);
    })().catch((err) => console.error('Lantern: the button was not redrawn:', err.message)),
  );
}

/**
 * 📮 A stamp they have and weren't told of (given for an earlier stoke, or earned in Discord): a
 * private message of its own with its picture, as a sticker's card, after a press of theirs
 * (owner, 2026-12-31: "a private Discord reply, with the attached stamp, like with sticker
 * claims"). Never in the stoke's own answer, and only while nothing is up for grabs, as it could
 * move a Claim button; else it waits for a later press, or the page. Never fails the press.
 */
const STAMP_AFTER_MS = 1500; // (Discord takes more only once it has the press's own answer)
async function tellStamps(ctx, { uid, site, env = process.env }) {
  const { application_id: app, token } = ctx.interaction || {};
  if (!app || !token) return;
  let taken = [];
  try {
    const ids = (await untoldStamps(uid, { env })).filter(stampOf);
    if (!ids.length) return;
    await new Promise((done) => setTimeout(done, STAMP_AFTER_MS));
    const { beacon } = await readBeacon({ env });
    if (await upForGrabs(beacon, Date.now(), env)) return;
    taken = await takeStamps(uid, ids, { env });
    if (!taken.length) return;
    const embeds = taken.map(stampOf).map((s) => ({
      title: `📮 ${say(`bot_lantern.stamp_${s.kind}`)} ${s.year}`,
      color: GOLD,
      description: say('bot_lantern.stamp_given'),
      ...(s.pic ? { image: { url: `${site}${s.pic}` } } : {}),
    }));
    const r = await fetch(`${API}/webhooks/${app}/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ embeds, flags: 64, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error(`Discord responded with ${r.status}`);
  } catch (err) {
    console.warn('Lantern: a player not told of a stamp:', err.message);
    if (taken.length) await giveBackStamps(uid, taken, { env }).catch(() => null);
  }
}
/** The same, behind an answer nobody races in (the album, the profile, the shop). */
function followStamps(ctx, who) {
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(tellStamps(ctx, who));
}

/** Runs the message's update after the answer where Vercel allows it, else before. */
async function afterAnswer(job) {
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job());
  else await job();
}

const privately = (res, data) =>
  res.status(200).json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { ...data, flags: 64 },
  });

const levelLine = (xpTotal, gained) => {
  const now = playerLevel(xpTotal);
  const before = playerLevel(xpTotal - gained);
  const lines = [
    say('bot_lantern.your_level', { level: now.level, into: now.into, need: now.need }),
  ];
  if (now.level > before.level) lines.unshift(say('bot_lantern.level_up', { level: now.level }));
  lines.push(...achievementLines(before.level, now.level));
  return lines.join('\n');
};

/** Who may play: someone on WLO's server, with the store set up. An answer when not. */
export function refusal(ctx) {
  const guild = ctx.interaction.guild_id;
  if (!wloGuild() || guild !== wloGuild()) return say('bot_lantern.wlo_only');
  if (!lanternReady()) return say('bot_lantern.not_ready');
  return null;
}

/** The engagement tracker (api/_lantern_engage.js): something a player did in Discord. */
const count = (uid, event, more = {}) =>
  track(lanternPrefix(), event, { uid, via: 'discord', ...more }).catch(() => {});
// What each button counts as (stoke, claim and catch count their outcome where they happen)
const BUTTON_EVENTS = {
  album: 'album',
  book: 'album',
  jump: 'album',
  profile: 'album',
  view: 'album',
  stamps: 'album',
  stampyear: 'album',
  refresh: 'refresh',
  rerollpick: 'reroll',
  burnok: 'burn',
  mergeok: 'merge',
  shop: 'shop',
  shopgive: 'give',
  shopbuy: 'buy',
  shoptitle: 'shop',
  goal: 'give',
  traderbuy: 'buy',
  tradershape: 'shop',
  shopflame: 'shop',
  share: 'share',
  stats: 'stats',
};

// --- Buttons: lantern:stoke | lantern:claim | lantern:album | lantern:book:<spread> |
// lantern:jump:<spread> (its choice a section) | lantern:profile[:turn] | lantern:share:book:<spread> | lantern:share:profile | lantern:share:stamps:<year> |
// lantern:stamps | lantern:stampyear:<shown> (its choice a year) |
// lantern:view:<owner>:book|jump:<spread> ---

export async function handleLanternButton(ctx) {
  const { res, interaction, custom_id } = ctx;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const uid = resolveUserId(interaction);
  const name = resolveActorName(interaction, 'WLO');
  const site = origin(ctx);
  const action = custom_id.split(':')[1];
  try {
    if (BUTTON_EVENTS[action]) await count(uid, BUTTON_EVENTS[action]);
    if (action === 'stoke') return await doStoke(ctx, { uid, name, site });
    if (action === 'claim') return await doClaim(ctx, { uid, name, site });
    if (action === 'mile') {
      const id = custom_id.split(':').slice(2).join(':');
      return await doMile(ctx, { uid, name, site, id });
    }
    if (action === 'wipe') return await doWipe(ctx, { uid, site, part: custom_id.split(':')[2] });
    if (action === 'theme') return await doTheme(ctx, { uid, site, mode: custom_id.split(':')[2] });
    if (action === 'refresh') return await doRefresh(ctx, { site });
    if (action === 'reroll') return await showReroll(ctx, { uid });
    if (action === 'rerollpick') return await doReroll(ctx, { uid, name, site });
    if (action === 'spares') return await backToSpares(ctx, { uid });
    if (action === 'burnpick') return await askBurn(ctx, { uid });
    if (action === 'mergepick') return await askMerge(ctx, { uid });
    if (action === 'mergeok') {
      const [, , rarity, kind] = custom_id.split(':');
      return await doMerge(ctx, { uid, name, rarity, shiny: kind === 's', site });
    }
    if (action === 'altpick') return await pickAlt(ctx, { uid, site });
    if (action === 'altok')
      return await doUnlockAlt(ctx, { uid, name, id: custom_id.split(':')[2] });
    if (action === 'burnok') {
      const [, , id, kind] = custom_id.split(':');
      return await doBurn(ctx, { uid, name, id, shiny: kind === 's', site });
    }
    if (action === 'shop') {
      followStamps(ctx, { uid, site });
      return privately(ctx.res, await shopView(uid));
    }
    if (action === 'shopgive') return await doGive(ctx, { uid, name, site });
    if (action === 'shopbuy') return await doBuy(ctx, { uid });
    if (action === 'shoptitle') return await doTitle(ctx, { uid });
    if (action === 'goal') {
      return await doGoal(ctx, { uid, name, site, amount: custom_id.split(':')[2] });
    }
    if (action === 'traderbuy') return await doTraderBuy(ctx, { uid });
    if (action === 'tradershape') return await doShape(ctx, { uid, id: custom_id.split(':')[2] });
    if (action === 'shopflame') return await doFlame(ctx, { uid });
    if (action === 'catch') return await doCatch(ctx, { uid, name, customId: custom_id });
    if (action === 'chestopen') {
      // The dials, privately: only while the chest waits and this player has a try
      const { beacon } = await readBeacon();
      const on = eventView(beacon, uid, Date.now());
      if (!on?.on || on.kind !== 'chest')
        return sendEphemeralMessage(res, say('bot_lantern.event_over'));
      if (chestLeft(beacon.event, uid) < 1)
        return sendEphemeralMessage(res, say('bot_lantern.chest_spent'));
      return privately(res, chestDials(''));
    }
    if (action === 'chestdial') {
      // A dial set: the same private message, with it marked
      const [, , state, i] = custom_id.split(':');
      const picks = [...String(state || '')];
      const v = String(interaction.data?.values?.[0] ?? '');
      if (
        /^\d$/.test(v) &&
        Number(v) < CHEST_SYMS.length &&
        /^\d$/.test(String(i)) &&
        Number(i) < CHEST_DIALS
      )
        picks[Number(i)] = v;
      return res
        .status(200)
        .json({ type: InteractionResponseType.UPDATE_MESSAGE, data: chestDials(picks.join('')) });
    }
    if (HELP[action]) {
      return await doHelp(ctx, action, { uid, name, site, spot: custom_id.split(':')[2] });
    }
    if (action === 'share') {
      // 📣 under the album or the profile card: the same picture, posted for everyone, and the
      // private copy removed (owner, 2026-12-16)
      const [, , what, at] = custom_id.split(':');
      // Their picture, for whoever turns the shared copy to the card
      await saveAvatar(uid, avatarUrl(interaction)).catch(() => {});
      if (what === 'profile') return await showProfile(ctx, { uid, name, site }, { share: true });
      if (what === 'stamps')
        return await showStamps(ctx, { uid, name, site }, { year: at, share: true });
      const spread = Number.parseInt(at, 10) || 0;
      return await showAlbum(ctx, { uid, name, site }, { spread, share: true });
    }
    if (action === 'view') return await doView(ctx, { site, customId: custom_id });
    if (action === 'stamps') {
      // 📮 in the album: the same private message, turned to the stamp book
      return await showStamps(ctx, { uid, name, site }, { turn: true });
    }
    if (action === 'stampyear') {
      const year = interaction.data?.values?.[0];
      return await showStamps(ctx, { uid, name, site }, { year, turn: true });
    }
    if (action === 'stats') return await doStats(ctx);
    if (action === 'book') {
      // ◀ ▶ in the album: the same private message, turned to another spread
      const spread = Number.parseInt(custom_id.split(':')[2], 10) || 0;
      return await showAlbum(ctx, { uid, name, site }, { spread, turn: true });
    }
    if (action === 'jump') {
      // "Jump to" in the album: the same private message, turned to that section
      const section = String(interaction.data?.values?.[0] || 'set');
      return await showAlbum(ctx, { uid, name, site }, { section, turn: true });
    }
    if (action === 'profile') {
      // From the album: the same private message; elsewhere a new one
      const turn = custom_id.split(':')[2] === 'turn';
      return await showProfile(ctx, { uid, name, site }, { turn });
    }
    return await showAlbum(ctx, { uid, name, site });
  } catch (err) {
    console.error('Lantern:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

/**
 * 🔄 under the game's message: that message redrawn in place from the beacon as it is now
 * (Discord's own edit of the message pressed, so no extra request), and remembered as shown
 * so the 5-minute check doesn't draw it again. Pressed on an old copy of the message, the
 * current one is refreshed instead and the old one left alone.
 */
async function doRefresh(ctx, { site }) {
  const now = Date.now();
  const [{ beacon, hearth }, theme, post] = await Promise.all([
    readBeacon(),
    readTheme({ now }),
    readPost(),
  ]);
  const pressed = ctx.interaction?.message?.id;
  if (post?.message && pressed && pressed !== post.message) {
    await afterAnswer(() => refreshPost(site));
    return ctx.res.status(200).json({ type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE });
  }
  await saveShown(shownAs(beacon, now, theme.id));
  await artReady(beacon, now, site, theme.id);
  // (An event that has ended gets its recap now, if no redraw has posted it yet)
  if (post?.channel) await afterAnswer(() => postRecaps(post.channel, beacon, now));
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: gameMessage(beacon, now, site, theme.id, hearth),
  });
}

/**
 * The redraw of an out-of-date message, once for a burst of presses (several players press
 * 🔥 as it turns ready: one wins, and each of the others' presses would edit the same
 * message), and only for the game's own message (an older copy is never brought up to date
 * by an edit of the current one, so presses on it would edit for nothing).
 */
async function redrawStale(site, pressedId, env = process.env) {
  // (fresh: a message moved within the last minute isn't in every server's memory yet)
  const post = await readPost({ env, fresh: true });
  if (!post?.message || String(post.message) !== String(pressedId)) return;
  const [first] = await store([['SET', `${lanternPrefix(env)}redraw`, '1', 'NX', 'PX', '3000']]);
  if (first !== 'OK') return;
  await refreshPost(site, env);
}

async function doStoke(ctx, { uid, name, site }) {
  const out = await stoke({
    uid,
    name,
    avatar: avatarUrl(ctx.interaction),
    steward: isSteward(uid),
    at: discordPressAt(ctx.interaction.id),
    where: 'discord',
    via: 'discord',
  });
  if (out.wait) {
    // The message they pressed still shows the fire ready (its 🔥 blue) though it's been
    // stoked: it's out of date (an edit Discord didn't take, or one still on its way), so it's
    // redrawn (owner, 2026-12-23). Not for a press during a cooldown the message shows.
    const pressed = (ctx.interaction?.message?.components || [])
      .flatMap((row) => row.components || [])
      .find((c) => c.custom_id === 'lantern:stoke');
    if (out.wait === 'cooldown' && pressed?.style === 1)
      await afterAnswer(() => redrawStale(site, ctx.interaction.message.id));
    return sendEphemeralMessage(ctx.res, waitNotice(out, { time: discordTime }).join('\n'));
  }
  await count(uid, 'stoke');
  await noteStoke(lanternPrefix(), { uid });
  // The message brought up to date, then now and then a spark round in it (step S2): both
  // after the answer, one after the other (without waitUntil: the update only, first)
  // A sticker that fell: told to the open pages once Discord has the message (revealDrop)
  const waitUntil = getWaitUntil();
  // (at a frozen sticker: where to tell them if it turns out to be theirs)
  if (out.melt) {
    const { application_id: app, token } = ctx.interaction || {};
    await rememberHelper(uid, { lang: language(), app, token });
  }
  const edit = refreshPost(site);
  // (where their private answer's own Claim button is, to take it away once someone claims)
  if (out.dropped) await rememberDropReply(ctx, out.beacon);
  const shown = out.dropped
    ? followDrop({ edit, drop: out.beacon?.drop, from: 'discord', held: out.held, uid })
    : null;
  if (waitUntil) {
    waitUntil(
      Promise.all([
        (async () => {
          await edit;
          await tellWinners(out.melt, { site, presser: uid });
          await sparksAfterStoke(site);
          await tellStamps(ctx, { uid, site });
        })(),
        shown,
      ]),
    );
  } else await Promise.all([edit, shown]);
  const cards = [
    // The daily bonus's sticker: its card, as a claim's
    out.daily &&
      stickerCard({
        site,
        sticker: out.daily.sticker,
        shiny: out.daily.shiny,
        icon: '🎁',
        text: dailyLine(out.daily),
      }),
    // The one out of the ice, theirs
    out.melt?.gift && stickerCard({ site, sticker: out.melt.gift.sticker, icon: '🧊' }),
  ].filter(Boolean);
  return privately(ctx.res, {
    content: stokeNotice(out, { time: discordTime, daily: false }).join('\n'),
    ...(cards.length ? { embeds: cards } : {}),
    // A sticker that fell out can be claimed right here too
    components: out.dropped ? buttons(out.beacon) : [],
  });
}

/**
 * Help with the running event (🛡️ shield, 🛢️ search, 🪵 dry, 🔥 kindling, 🪙 chip in, 👋 send the
 * caravan away): a private
 * answer (api/_lantern_notice.js), and the message redrawn when it counted.
 */
const HELP = {
  shield,
  search,
  dry,
  kindling,
  chip: chipIn,
  skip: skipCaravan,
  torch,
  chest,
  wish,
  grab,
  rocket,
  snowball,
  hoard,
  cracker,
  swap,
  cat: guess,
  shadow,
};
const HELPED = [
  'shielded',
  'calmed',
  'caught',
  'miss',
  'chipped',
  'bought',
  'dried',
  'pressed',
  'lit',
  'wrong',
  'opened',
  'wished',
  'grabbed',
  'planted',
  'snowed',
  'routed',
  'cleared',
  'took',
  'woke',
  'rode',
  'handful',
  'held',
  'pulled',
  'wrapped',
];
// (sending a caravan away redraws the message, but is no help: not counted, nothing won)
const SKIPPED = ['skipped', 'sent'];
async function doHelp(ctx, kind, { uid, name, site, spot }) {
  const out = await HELP[kind]({
    uid,
    name,
    spot,
    avatar: avatarUrl(ctx.interaction),
    via: 'discord',
  });
  // (too late for the marshmallow: the message may still show it toasting)
  if ([...SKIPPED, 'burnt'].includes(out?.result)) await afterAnswer(() => refreshPost(site));
  if (HELPED.includes(out?.result)) {
    await count(uid, 'event');
    // Where to tell them privately if the event gives them a sticker once someone else solves it
    const { application_id: app, token } = ctx.interaction || {};
    await rememberHelper(uid, { lang: language(), app, token });
    await afterAnswer(async () => {
      await refreshPost(site);
      await tellWinners(out, { site, presser: uid });
    });
  }
  const text = eventNotice(kind, out, { spot }).join('\n');
  // The chest's try comes from the private dials: that message becomes the answer (a setting
  // tried already keeps the dials, to pick another)
  if (kind === 'chest') {
    const data =
      out?.result === 'tried'
        ? chestDials(spot, text)
        : out?.gift?.mine
          ? {
              content: '',
              components: [],
              embeds: [stickerCard({ site, sticker: out.gift.sticker, text })],
            }
          : { content: text, components: [], embeds: [] };
    return ctx.res.status(200).json({ type: InteractionResponseType.UPDATE_MESSAGE, data });
  }
  // Their own sticker: the card, as a claim's
  if (out?.gift?.mine) {
    return privately(ctx.res, { embeds: [stickerCard({ site, sticker: out.gift.sticker, text })] });
  }
  return sendEphemeralMessage(ctx.res, text);
}

/**
 * An event's helper's last press, to tell them privately if they find a sticker when someone
 * else solves it (owner, 2026-12-19). Discord lets an answer's token add more for 15 minutes;
 * kept for HELPER_S, a hash per site: uid → "<language> <application id> <token> <ms>".
 */
const HELPER_S = 30 * 60;
async function rememberHelper(uid, { lang, app, token }, env = process.env) {
  if (!app || !token) return;
  const k = `${lanternPrefix(env)}ev-reply`;
  await store(
    [
      ['HSET', k, uid, `${lang || 'en'} ${app} ${token} ${Date.now()}`],
      ['EXPIRE', k, HELPER_S],
    ],
    { env },
  ).catch(() => null);
}

/**
 * Once an event is solved: each other helper who found a sticker is told privately, with its
 * card, through their last press in Discord (if it's still good: 15 minutes). Errors are
 * logged. `out`: the solving press's answer (its WINNERS: everyone's, IDs server-side only).
 */
export async function tellWinners(out, { site, presser, env = process.env } = {}) {
  const others = (out?.[WINNERS] || []).filter((w) => w.uid !== presser);
  if (!others.length) return;
  const k = `${lanternPrefix(env)}ev-reply`;
  const [flat] = await store([['HGETALL', k]], { env }).catch(() => [[]]);
  const replies = {};
  for (let i = 0; i + 1 < (flat || []).length; i += 2) replies[flat[i]] = flat[i + 1];
  await Promise.all(
    others.map(async (w) => {
      const [lang, app, token, at] = String(replies[w.uid] || '').split(' ');
      if (!token || Date.now() - Number(at) > 14 * 60 * 1000) return;
      const embed = inLocale(lang, () =>
        stickerCard({ site, sticker: w.sticker, text: giftLine({ ...w, mine: true }) }),
      );
      const res = await fetch(`${API}/webhooks/${app}/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ embeds: [embed], flags: 64, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(4000),
      }).catch((err) => console.warn('Lantern: a helper not told:', err.message));
      if (res && !res.ok) console.warn('Lantern: a helper not told:', res.status);
    }),
  );
}

const isClaim = (c) => c.custom_id === 'lantern:claim';
const hasClaim = (message) =>
  (message?.components || []).flatMap((row) => row.components || []).some(isClaim);
/** A message's buttons without ✨ Claim. */
const withoutClaim = (rows) =>
  (rows || [])
    .map((row) => ({ ...row, components: (row.components || []).filter((c) => !isClaim(c)) }))
    .filter((row) => row.components.length);

/**
 * The stoker's private answer has a Claim button of its own, which stayed there after anyone
 * claimed the sticker (2027-01-01: 26 of 30 late presses were on a message newer than the
 * game's). So where that answer is gets kept with the sticker: the press's token, which Discord
 * lets change it for 15 minutes, and its buttons without Claim. Never throws.
 */
const DROP_REPLY_S = 15 * 60;
const dropReplyKey = (dropAt, env) => `${lanternPrefix(env)}drop-reply:${dropAt}`;
async function rememberDropReply(ctx, beacon, env = process.env) {
  const { application_id: app, token } = ctx.interaction || {};
  if (!app || !token || !beacon?.drop?.at) return;
  const kept = JSON.stringify({ app, token, components: withoutClaim(buttons(beacon)) });
  await store([['SET', dropReplyKey(beacon.drop.at, env), kept, 'EX', DROP_REPLY_S]], {
    env,
  }).catch(() => null);
}

/** The sticker that fell at `dropAt` is claimed: its stoker's private answer loses ✨. Never throws. */
export async function clearDropReply(dropAt, env = process.env) {
  if (!dropAt) return;
  try {
    const [raw] = await store([['GETDEL', dropReplyKey(dropAt, env)]], { env });
    if (!raw) return; // it fell some other way, or too long ago to change
    const { app, token, components } = JSON.parse(raw);
    const edit = () =>
      fetch(`${API}/webhooks/${app}/${token}/messages/@original`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ components }),
        signal: AbortSignal.timeout(4000),
      });
    let res = await edit();
    if (res.status === 404 || res.status === 429) {
      // (claimed before Discord had the answer itself, or told to wait: once more)
      await new Promise((done) => setTimeout(done, 1500));
      res = await edit();
    }
    if (!res.ok) console.warn('Lantern: a private Claim button not removed:', res.status);
  } catch (err) {
    console.warn('Lantern: a private Claim button not removed:', err.name);
  }
}

/**
 * A Claim pressed well after the sticker went, in the log: whether Discord's own copy of the
 * message (sent with the press) still had the button, or only the player's app did, and
 * whether that was the game's current message or another (owner, 2026-12-30: "An old copy of
 * the message shouldn't exist"; most late presses were on one that wasn't). No names or IDs.
 */
const LATE_CLAIM_MS = 3000; // (sooner is the ordinary race for a sticker)
async function noteLateClaim(message, channel, lastClaim) {
  const late = Date.now() - (lastClaim?.at || Date.now());
  if (late < LATE_CLAIM_MS) return;
  const kept = hasClaim(message);
  const post = await readPost({ fresh: true }).catch(() => null);
  let which = 'the current message';
  if (message.flags & 64) which = "the stoker's private answer";
  else if (!post?.message) which = 'no current message known';
  else if (String(post.message) !== String(message.id)) {
    // (Discord's IDs count up with time)
    const older = BigInt(message.id) < BigInt(post.message);
    const days = (Date.now() - Date.parse(message.timestamp)) / 86400000;
    which =
      `${older ? 'an older' : 'a newer'} message, posted ${days.toFixed(1)} days ago, ` +
      `${String(channel) === String(post.channel) ? 'same' : 'another'} channel`;
  }
  console.warn(
    `Lantern: Claim pressed ${Math.round(late / 1000)} s after the last claim;`,
    `${kept ? 'Discord still had the button' : 'only their app still showed it'}; ${which}`,
  );
}

async function doClaim(ctx, { uid, name, site }) {
  const at = discordPressAt(ctx.interaction.id);
  const out = await claim({
    uid,
    name,
    avatar: avatarUrl(ctx.interaction),
    at,
    where: 'discord',
    privately: Boolean(ctx.interaction.message?.flags & 64),
  });
  // (hidden by a spark round: neither a claim nor a late one)
  if (out.veiled)
    return sendEphemeralMessage(ctx.res, claimNotice(out, { time: discordTime }).join('\n'));
  await (out.gone
    ? count(uid, 'late', { dropAt: out.lastClaim?.dropAt })
    : count(uid, 'claim', { ms: out.after, dropAt: out.dropAt }));
  const dropAt = out.gone ? out.lastClaim?.dropAt : out.dropAt;
  await noteClaim(lanternPrefix(), { uid, via: 'discord', at, dropAt });
  const text = claimNotice(out, { time: discordTime }).join('\n');
  if (out.gone) {
    // They were shown a Claim button for a sticker that's gone, so the message is redrawn, as
    // for a late stoke (owner, 2026-12-29: "the option remains long after a user's failed claim")
    const { message } = ctx.interaction;
    if (message?.id) {
      await afterAnswer(async () => {
        await noteLateClaim(message, ctx.interaction.channel_id, out.lastClaim).catch((err) =>
          console.warn('Lantern: a late claim not noted:', err.message),
        );
        await redrawStale(site, message.id);
      });
    }
    // Pressed in the stoker's private answer: that answer itself changes, so its button goes
    const content = [message?.content, text].filter(Boolean).join('\n');
    if (message?.flags & 64 && hasClaim(message) && content.length <= 2000) {
      return ctx.res.status(200).json({
        type: InteractionResponseType.UPDATE_MESSAGE,
        data: { content, components: withoutClaim(message.components) },
      });
    }
    return sendEphemeralMessage(ctx.res, text);
  }
  const { sticker, shiny, spare } = out;
  await afterAnswer(() => Promise.all([refreshPost(site), clearDropReply(out.dropAt)]));
  followStamps(ctx, { uid, site });
  return privately(ctx.res, {
    embeds: [stickerCard({ site, sticker, shiny, text })],
    // A spare of its kind can be traded at once (step S3; a duplicate of the other kind can't)
    components: spare ? [{ type: 1, components: [rerollButton()] }] : [],
  });
}

// --- Rerolling a duplicate (step S3): 🎲 in the album and under a duplicate's claim ---

const rerollButton = () => ({
  type: 2,
  style: 2,
  custom_id: 'lantern:reroll',
  emoji: { name: '🎲' },
  label: say('bot_lantern.btn_spares_alt'),
});

/**
 * The spares' choice (🎲): the copies the player could reroll and afford, in one menu (with
 * today's rarities and costs; a Shiny copy as its own choice), and every spare copy to burn for
 * coins in another (owner, 2026-12-18), with their coins.
 */
function rerollChoice(p, stickers) {
  const all = spares(p, stickers);
  // Alt art (owner, 2026-12-18): the stickers with alt art the player has
  const alts = stickers.filter((s) => s.alt && p.stickers[s.id]);
  if (!all.length && !alts.length) {
    return {
      content: say(rerollOn() ? 'bot_lantern.spares_none' : 'bot_lantern.spares_none_burn'),
      components: [],
    };
  }
  // Only a spare of its kind (the last plain copy and the last Shiny are kept)
  const kinds = (list) =>
    list.flatMap((d) => [
      ...(d.spare.plain ? [{ d, shiny: false }] : []),
      ...(d.spare.shiny ? [{ d, shiny: true }] : []),
    ]);
  const dupes = rerollOn() ? all.filter((d) => d.reroll) : [];
  const choices = kinds(dupes.filter((d) => d.cost <= p.coins));
  const label = ({ d, shiny }) =>
    (shiny ? `🌟 ${d.sticker.name} ×${d.shiny}` : `${d.sticker.name} ×${d.plain}`).slice(0, 100);
  const value = ({ d, shiny }) => (shiny ? `${d.sticker.id}:s` : d.sticker.id);
  // A copy kept for alt art not yet unlocked: said on its line (a merge never takes those)
  const needed = ({ d, shiny }) => d.alt[shiny ? 'shiny' : 'plain'];
  const altMark = (c, text) =>
    (needed(c)
      ? say(`bot_lantern.alt_kept_opt${needed(c) === 'shiny' ? '_shiny' : ''}`, { text })
      : text
    ).slice(0, 100);
  const costs = Object.entries(REROLL_COST)
    .map(([r, c]) => `${rarityName(r)} ${c}`)
    .join(' · ');
  const values = Object.entries(BURN_VALUE)
    .map(([r, c]) => `${rarityName(r)} ${c}`)
    .join(' · ');
  const text = [];
  if (choices.length) text.push(say('bot_lantern.reroll_pick_spare', { costs, coins: p.coins }));
  else if (dupes.length) {
    const cost = Math.min(...dupes.map((d) => d.cost));
    text.push(say('bot_lantern.reroll_poor', { cost, coins: p.coins }));
  }
  if (all.length) text.push(say('bot_lantern.burn_pick', { values }));
  else text.push(say(rerollOn() ? 'bot_lantern.spares_none' : 'bot_lantern.spares_none_burn'));
  // Merging (owner, 2026-12-19): each rarity and kind with enough spare copies
  const pile = mergeSpares(p, stickers);
  const merges = Object.keys(MERGE_UP)
    .filter((r) => stickers.some((s) => s.rarity === MERGE_UP[r]))
    .flatMap((r) =>
      [false, true]
        .filter(
          (shiny) => pile[shiny ? 'shiny' : 'plain'][r] >= MERGE_NEED[shiny ? 'shiny' : 'plain'],
        )
        .map((shiny) => ({ r, shiny, have: pile[shiny ? 'shiny' : 'plain'][r] })),
    );
  if (all.length) {
    text.push(say('bot_lantern.merge_pick', { need: MERGE_NEED.plain, shiny: MERGE_NEED.shiny }));
  }
  if (alts.length) {
    text.push(say('bot_lantern.alt_pick', { copies: ALT_COST.copies, coins: ALT_COST.coins }));
  }
  if (kinds(all).some(needed)) {
    const note = rerollOn() ? 'bot_lantern.alt_kept' : 'bot_lantern.alt_kept_spares';
    text.push(say(note, { copies: ALT_COST.copies }));
  }
  const menu = (id, placeholder, options) => ({
    type: 1,
    components: [{ type: 3, custom_id: id, placeholder, options: options.slice(0, 25) }],
  });
  return {
    content: text.join('\n\n'),
    components: [
      ...(choices.length
        ? [
            menu(
              'lantern:rerollpick',
              say('bot_lantern.reroll_placeholder'),
              choices.map((c) => ({
                // The copies of that kind held (×2 meant two in all, a Shiny included)
                label: label(c),
                value: value(c),
                description: altMark(
                  c,
                  say(c.shiny ? 'bot_lantern.reroll_opt_shiny' : 'bot_lantern.reroll_opt', {
                    rarity: rarityName(c.d.sticker.rarity),
                    cost: c.d.cost,
                  }),
                ),
              })),
            ),
          ]
        : []),
      ...(all.length
        ? [
            menu(
              'lantern:burnpick',
              say('bot_lantern.burn_placeholder'),
              kinds(all).map((c) => ({
                label: label(c),
                value: value(c),
                description: altMark(
                  c,
                  say(c.shiny ? 'bot_lantern.burn_opt_shiny' : 'bot_lantern.burn_opt', {
                    rarity: rarityName(c.d.sticker.rarity),
                    coins: c.shiny ? c.d.burn.shiny : c.d.burn.plain,
                  }),
                ),
                emoji: { name: '🔥' },
              })),
            ),
          ]
        : []),
      ...(merges.length
        ? [
            menu(
              'lantern:mergepick',
              say('bot_lantern.merge_placeholder'),
              merges.map(({ r, shiny, have }) => ({
                label: say(shiny ? 'bot_lantern.merge_opt_shiny' : 'bot_lantern.merge_opt', {
                  need: MERGE_NEED[shiny ? 'shiny' : 'plain'],
                  rarity: rarityName(r),
                }).slice(0, 100),
                value: `${r}:${shiny ? 's' : 'p'}`,
                description: say(
                  shiny ? 'bot_lantern.merge_opt_desc_shiny' : 'bot_lantern.merge_opt_desc',
                  { up: rarityName(MERGE_UP[r]), have },
                ).slice(0, 100),
                emoji: { name: shiny ? '🌟' : '⚗️' },
              })),
            ),
          ]
        : []),
      ...(alts.length
        ? [
            menu(
              'lantern:altpick',
              say('bot_lantern.alt_placeholder'),
              alts.map((s) => {
                const alt = p.stickers[s.id].alt;
                // Unlocked: switch to the other picture; else unlock it (asked first)
                const to = alt === 'shown' ? 'hide' : alt === 'hidden' ? 'show' : 'unlock';
                return {
                  label: say(`bot_lantern.alt_opt_${to}`, { name: s.name }).slice(0, 100),
                  value: `${s.id}:${to}`,
                  description: say(`bot_lantern.alt_desc_${to}`, {
                    copies: ALT_COST.copies,
                    coins: ALT_COST.coins,
                  }).slice(0, 100),
                  emoji: { name: '🎨' },
                };
              }),
            ),
          ]
        : []),
    ],
  };
}

const updateWith = (ctx, data) =>
  ctx.res.status(200).json({ type: InteractionResponseType.UPDATE_MESSAGE, data });

/** Whether the album offers 🎲 (spares to reroll or burn, or a sticker with alt art). */
const sparesOffered = (p, stickers = STICKERS) =>
  spares(p, stickers).length > 0 || stickers.some((s) => s.alt && p.stickers[s.id]);

/**
 * 🎨 A sticker's alt art chosen: switched to the other picture at once, or (not unlocked yet)
 * shown and asked once more, with what it costs.
 */
async function pickAlt(ctx, { uid, site }) {
  const [id, to] = String(ctx.interaction?.data?.values?.[0] || '').split(':');
  const sticker = STICKERS.find((s) => s.id === id && s.alt);
  if (!sticker) return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  if (to === 'show' || to === 'hide') {
    const out = await showAlt({ uid, sticker: id, shown: to === 'show' });
    const next = rerollChoice(...(await Promise.all([readPlayer(uid), currentStickers()])));
    const note =
      out.result === 'ok'
        ? say(to === 'show' ? 'bot_lantern.alt_now_shown' : 'bot_lantern.alt_now_hidden', {
            name: sticker.name,
          })
        : say('bot_lantern.failed');
    return updateWith(ctx, {
      content: [note, next.content].join('\n\n'),
      components: next.components,
      embeds: [],
    });
  }
  const p = await readPlayer(uid);
  const got = p.stickers[id];
  const copies = altSpares(got);
  const ready = copies >= ALT_COST.copies && p.coins >= ALT_COST.coins;
  const why = !got
    ? say('bot_lantern.alt_not_yours')
    : copies < ALT_COST.copies
      ? say('bot_lantern.alt_need_copies', { copies: ALT_COST.copies, have: copies })
      : p.coins < ALT_COST.coins
        ? say('bot_lantern.alt_need_coins', { coins: ALT_COST.coins, have: p.coins })
        : '';
  return updateWith(ctx, {
    content: [
      say('bot_lantern.alt_confirm', {
        name: sticker.name,
        copies: ALT_COST.copies,
        coins: ALT_COST.coins,
      }),
      why,
    ]
      .filter(Boolean)
      .join('\n'),
    embeds: [
      {
        title: `🎨 ${sticker.name}`,
        color: GOLD,
        // (an edited alt under a new address, so Discord doesn't show the old one)
        image: {
          url: `${site}/images/lantern/stickers/alt/${sticker.id}.webp${sticker.altEdited ? `?v=${sticker.altEdited}` : ''}`,
        },
      },
    ],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 1,
            custom_id: `lantern:altok:${sticker.id}`,
            emoji: { name: '🎨' },
            label: say('bot_lantern.btn_alt_unlock'),
            disabled: !ready,
          },
          { type: 2, style: 2, custom_id: 'lantern:spares', label: say('bot_lantern.btn_back') },
        ],
      },
    ],
  });
}

/** 🎨 Unlock: the alt art unlocked (and shown), and the choice again under it. */
async function doUnlockAlt(ctx, { uid, name, id }) {
  const out = await unlockAlt({ uid, name, sticker: id });
  if (out.result === 'ok') await count(uid, 'alt');
  const next = rerollChoice(...(await Promise.all([readPlayer(uid), currentStickers()])));
  const sticker = STICKERS.find((s) => s.id === id);
  const note =
    out.result === 'ok'
      ? say('bot_lantern.alt_unlocked', { name: sticker.name, coins: out.coins })
      : out.result === 'already'
        ? say('bot_lantern.alt_already', { name: sticker?.name || id })
        : out.result === 'poor'
          ? say('bot_lantern.alt_need_coins', { coins: out.cost, have: out.coins })
          : out.result === 'copies'
            ? say('bot_lantern.alt_need_copies', {
                copies: ALT_COST.copies,
                have: altSpares((await readPlayer(uid)).stickers[id]),
              })
            : say('bot_lantern.failed');
  return updateWith(ctx, {
    content: [note, next.content].join('\n\n'),
    components: next.components,
    embeds: [],
  });
}

/** Back from a burn's question: the spares' choice again, in place. */
async function backToSpares(ctx, { uid }) {
  const [p, stickers] = await Promise.all([readPlayer(uid), currentStickers()]);
  return updateWith(ctx, { ...rerollChoice(p, stickers), embeds: [] });
}

/** A copy chosen to burn: asked once more, in place (it can't be undone). */
async function askBurn(ctx, { uid }) {
  const [id, kind] = String(ctx.interaction?.data?.values?.[0] || '').split(':');
  const stickers = await currentStickers();
  const sticker = stickers.find((s) => s.id === id);
  if (!sticker) return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  const shiny = kind === 's';
  // A copy kept for its alt art (owner, 2026-12-27): said before it's burned
  const got = sticker.alt ? (await readPlayer(uid)).stickers[id] : null;
  const needs = altNeeds(sticker, got, shiny);
  const kept = needs
    ? `\n${say(`bot_lantern.alt_kept_burn${needs === 'shiny' ? '_shiny' : ''}`, { copies: ALT_COST.copies })}`
    : '';
  return updateWith(ctx, {
    content:
      say('bot_lantern.burn_confirm', {
        name: `${shiny ? '🌟 ' : ''}${sticker.name}`,
        rarity: rarityName(sticker.rarity) + (shiny ? say('bot_lantern.shiny_word') : ''),
        coins: burnValue(sticker.rarity, shiny),
      }) + kept,
    embeds: [],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 4,
            custom_id: `lantern:burnok:${sticker.id}:${shiny ? 's' : 'p'}`,
            emoji: { name: '🔥' },
            label: say('bot_lantern.btn_burn'),
          },
          {
            type: 2,
            style: 2,
            custom_id: 'lantern:spares',
            label: say('bot_lantern.btn_back'),
          },
        ],
      },
    ],
  });
}

/** A rarity chosen to merge: the copies it would use, asked once more (it can't be undone). */
async function askMerge(ctx, { uid }) {
  const [rarity, kind] = String(ctx.interaction?.data?.values?.[0] || '').split(':');
  const shiny = kind === 's';
  const [p, stickers] = await Promise.all([readPlayer(uid), currentStickers()]);
  const plan = mergePlan(p, stickers, rarity, { shiny });
  if (!plan) return backToSpares(ctx, { uid });
  return updateWith(ctx, {
    content: say(shiny ? 'bot_lantern.merge_confirm_shiny' : 'bot_lantern.merge_confirm', {
      need: MERGE_NEED[shiny ? 'shiny' : 'plain'],
      rarity: rarityName(rarity),
      up: rarityName(MERGE_UP[rarity]),
      list: plan.map((x) => `${shiny ? '🌟 ' : ''}${x.sticker.name} ×${x.n}`).join(', '),
    }),
    embeds: [],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 1,
            custom_id: `lantern:mergeok:${rarity}:${shiny ? 's' : 'p'}`,
            emoji: { name: shiny ? '🌟' : '⚗️' },
            label: say('bot_lantern.btn_merge'),
          },
          {
            type: 2,
            style: 2,
            custom_id: 'lantern:spares',
            label: say('bot_lantern.btn_back'),
          },
        ],
      },
    ],
  });
}

/** ⚗️ Merge: the new sticker's card, and the spares' choice again under it. */
async function doMerge(ctx, { uid, name, rarity, shiny, site }) {
  const out = await merge({ uid, name, rarity, shiny });
  const next = rerollChoice(...(await Promise.all([readPlayer(uid), currentStickers()])));
  if (out.result !== 'ok') {
    return updateWith(ctx, {
      content: [say('bot_lantern.merge_gone'), next.content].join('\n\n'),
      components: next.components,
      embeds: [],
    });
  }
  const key = `bot_lantern.merge_done${out.shiny ? '_shiny' : ''}${out.duplicate ? '_dupe' : ''}`;
  const text = [
    say(key, {
      need: MERGE_NEED[out.shiny ? 'shiny' : 'plain'],
      rarity: rarityName(rarity),
      sticker: out.sticker.name,
      up: rarityName(out.rarity),
      xp: out.xp,
    }),
    ...(out.boost ? [boostLine(out.boost)] : []),
    levelLine(out.xpTotal, out.xp),
    ...earnedLines(out.achieved),
  ].join('\n');
  // The card and the menus at once; the merge plays in the channel's message
  await announceMerge({ uid, name, avatar: avatarUrl(ctx.interaction), from: rarity, out, site });
  return updateWith(ctx, {
    content: next.content,
    embeds: [
      stickerCard({
        site,
        sticker: out.sticker,
        shiny: out.shiny,
        icon: out.shiny ? '⚗️🌟' : '⚗️',
        text,
      }),
    ],
    components: next.components,
  });
}

/** 🔥 Burn: the copy burned for coins, and the spares' choice again under it. */
async function doBurn(ctx, { uid, name, id, shiny, site }) {
  const out = await burn({ uid, name, sticker: id, shiny });
  const next = rerollChoice(...(await Promise.all([readPlayer(uid), currentStickers()])));
  if (out.result !== 'ok') {
    const gone = STICKERS.find((s) => s.id === id)?.name || id;
    return updateWith(ctx, {
      content: [say('bot_lantern.reroll_gone', { name: gone }), next.content].join('\n\n'),
      components: next.components,
      embeds: [],
    });
  }
  const done = say('bot_lantern.burn_done', {
    name: `${out.shiny ? '🌟 ' : ''}${out.sticker.name}`,
    gained: out.gained,
    coins: out.coins,
  });
  const back = (choice) => ({
    content: [done, choice.content].join('\n\n'),
    components: choice.components,
    embeds: [],
  });
  // The menus back at once; the burn plays in the channel's message (api/_lantern_announce.js)
  await announceBurn({ uid, name, avatar: avatarUrl(ctx.interaction), out, site });
  return updateWith(ctx, back(next));
}

/** 🎲: privately, the duplicates to choose from (a new private message). */
async function showReroll(ctx, { uid }) {
  const [p, stickers] = await Promise.all([readPlayer(uid), currentStickers()]);
  return privately(ctx.res, rerollChoice(p, stickers));
}

/** A duplicate chosen: traded, and the new sticker shown in place of the menu. */
async function doReroll(ctx, { uid, name, site }) {
  const [traded, kind] = String(ctx.interaction?.data?.values?.[0] || '').split(':');
  if (!traded) return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  const out = await reroll({ uid, name, traded, shiny: kind === 's' });
  const update = (data) =>
    ctx.res.status(200).json({ type: InteractionResponseType.UPDATE_MESSAGE, data });
  if (out.result === 'poor') {
    return update({
      content: say('bot_lantern.reroll_poor', { cost: out.cost, coins: out.coins }),
      components: [],
      embeds: [],
    });
  }
  if (out.result === 'none') {
    const gone = STICKERS.find((s) => s.id === traded)?.name || traded;
    return update({
      content: say('bot_lantern.reroll_gone', { name: gone }),
      components: [],
      embeds: [],
    });
  }
  const { sticker, shiny, xp, xpTotal, coins } = out;
  const text = say('bot_lantern.reroll_done', {
    old: out.traded?.name || traded,
    name: sticker.name,
    rarity: rarityName(sticker.rarity) + (shiny ? say('bot_lantern.shiny_word') : ''),
    xp,
    coins,
  });
  const next = rerollChoice(...(await Promise.all([readPlayer(uid), currentStickers()])));
  return update({
    content: '',
    embeds: [
      stickerCard({
        site,
        sticker,
        shiny,
        icon: shiny ? '🌟' : '🎲',
        text: [
          text,
          ...(out.duplicate ? [say('bot_lantern.reroll_was_dupe')] : []),
          ...(out.boost ? [boostLine(out.boost)] : []),
          levelLine(xpTotal, xp),
          ...earnedLines(out.achieved),
        ].join('\n'),
      }),
    ],
    // Another reroll, if there's a duplicate left and coins for it
    components: next.components.length ? next.components : [],
  });
}

// --- The shop (step S3b): the Hearth (shared upgrades) and the Ember Market (boosters) ---

const upgradeName = (id) => say(`bot_lantern.hearth_${id}`);
const boosterName = (id) => say(`bot_lantern.booster_${id}`);
const UPGRADE_STEP = { bellows: BELLOWS_STEP, reserve: RESERVE_STEP, lucky: LUCKY_STEP };
const pct = (id, level) => Math.round(UPGRADE_STEP[id] * level * 100);
const multText = (mult) => String(mult);

/** "⚡ XP ×1.5 from your booster, until …" */
const boostLine = (boost) =>
  say('bot_lantern.boost_applied', { mult: multText(boost.mult), when: ts(boost.until, 'f') });

const progress = (into, need) => {
  const full = need ? Math.round((into / need) * 10) : 10;
  return '▰'.repeat(full) + '▱'.repeat(10 - full);
};

/** The shop, privately: the Hearth's upgrades with their progress, the boosters, and menus. */
async function shopView(uid, { note = '' } = {}) {
  const [shop, player] = await Promise.all([readShop(uid), readPlayer(uid)]);
  const mile = await mileWaiting(player);
  const hearthLines = [say('bot_lantern.shop_hearth_help'), ''];
  for (const u of HEARTH) {
    const lv = hearthLevel(shop.hearth[u.id]);
    hearthLines.push(
      say('bot_lantern.shop_upgrade_line', {
        emoji: u.emoji,
        name: upgradeName(u.id),
        level: lv.level,
        max: HEARTH_MAX,
      }),
      say(`bot_lantern.shop_effect_${u.id}`, { n: pct(u.id, Math.max(1, lv.level)) }) +
        (lv.level ? '' : say('bot_lantern.shop_not_built')),
      lv.need
        ? say('bot_lantern.shop_next', {
            bar: progress(lv.into, lv.need),
            into: lv.into,
            need: lv.need,
          })
        : say('bot_lantern.shop_maxed'),
      '',
    );
  }
  const marketLines = [say('bot_lantern.shop_market_help2'), ''];
  for (const b of BOOSTERS) {
    marketLines.push(
      say('bot_lantern.shop_booster_line', {
        emoji: b.emoji,
        name: boosterName(b.id),
        mult: multText(b.mult),
        time: duration(b.hours * 3600 * 1000),
        cost: b.cost,
      }),
    );
  }
  if (shop.boost) {
    marketLines.push(
      '',
      say('bot_lantern.shop_boost_on', {
        mult: multText(shop.boost.mult),
        when: ts(shop.boost.until, 'f'),
      }),
    );
  }
  const gifts = HEARTH.filter((u) => hearthLevel(shop.hearth[u.id]).need).flatMap((u) =>
    GIFTS.map((n) => ({
      label: say('bot_lantern.shop_give_opt', { n, name: upgradeName(u.id) }).slice(0, 100),
      value: `${u.id}:${n}`,
      emoji: { name: u.emoji },
    })),
  );
  const components = [];
  if (gifts.length && shop.coins > 0) {
    components.push({
      type: 1,
      components: [
        {
          type: 3,
          custom_id: 'lantern:shopgive',
          placeholder: say('bot_lantern.shop_give_placeholder'),
          options: gifts,
        },
      ],
    });
  }
  if (!shop.boost) {
    const affordable = BOOSTERS.filter((b) => b.cost <= shop.coins);
    if (affordable.length) {
      components.push({
        type: 1,
        components: [
          {
            type: 3,
            custom_id: 'lantern:shopbuy',
            placeholder: say('bot_lantern.shop_buy_placeholder'),
            options: affordable.map((b) => ({
              label: say('bot_lantern.shop_buy_opt', {
                name: boosterName(b.id),
                mult: multText(b.mult),
                time: duration(b.hours * 3600 * 1000),
              }).slice(0, 100),
              description: `${b.cost} 🪙`,
              value: b.id,
              emoji: { name: b.emoji },
            })),
          },
        ],
      });
    }
  }
  const titles = titlesPart(player, shop.coins);
  if (titles.menu) components.push(titles.menu);
  const trader = traderPart(player, shop);
  components.push(trader.row);
  const flames = flamesPart(player, shop.coins, isSteward(uid));
  const looks = looksPart(player, shop.coins);
  const achShiny = achShinyPart(player, shop.coins);
  // One menu for the Shiny achievements, flames, frames and covers (a message holds five rows,
  // all in use)
  // (a menu holds 25: what's left over goes in a second one when a row is free)
  const style = [...trader.options, ...achShiny.options, ...looks.options, ...flames.options];
  for (let i = 0; i * 25 < style.length && components.length < 5; i++) {
    components.push({
      type: 1,
      components: [
        {
          type: 3,
          custom_id: i ? `lantern:shopflame:${i}` : 'lantern:shopflame',
          placeholder: say('bot_lantern.shop_style_placeholder'),
          options: style.slice(i * 25, i * 25 + 25),
        },
      ],
    });
  }
  return {
    content: [
      note,
      say('bot_lantern.shop_you', { coins: shop.coins, given: shop.given }),
      // (its five rows are all in use: the album has the button)
      mile && `${mile.line} ${say('bot_lantern.mile_in_album')}`,
    ]
      .filter(Boolean)
      .join('\n'),
    embeds: [
      {
        title: say('bot_lantern.shop_title_hearth'),
        color: GOLD,
        description: hearthLines.join('\n').trim(),
      },
      {
        title: say('bot_lantern.shop_title_market'),
        color: GOLD,
        description: marketLines.join('\n'),
      },
      { title: say('bot_lantern.shop_title_titles'), color: GOLD, description: titles.text },
      {
        title: say('bot_lantern.shop_title_trader'),
        color: GOLD,
        description: trader.text,
        ...(trader.picture ? { thumbnail: { url: trader.picture } } : {}),
      },
      { title: say('bot_lantern.shop_title_flames'), color: GOLD, description: flames.text },
      {
        title: say('bot_lantern.shop_title_looks'),
        color: GOLD,
        description: [looks.text, achShiny.text].filter(Boolean).join('\n\n'),
      },
    ],
    components,
  };
}

const titleName = (id) => say(titleKey(id));

/** The shop's titles: every title with how to get it, and a menu to wear or buy one. */
function titlesPart(player, coins) {
  const { list, chosen, worn } = titleList(player);
  const mark = (t) => (t.owned ? '✅' : '▫️');
  const lines = [
    say('bot_lantern.shop_titles_help'),
    '',
    say('bot_lantern.shop_titles_worn', { title: titleName(worn) }),
  ];
  const kinds = [
    ['level', 'shop_titles_level', (t) => ({ from: t.from })],
    [
      'earned',
      'shop_titles_earned',
      (t) => ({ have: t.have, need: t.need, what: say(`bot_lantern.shop_title_stat_${t.stat}`) }),
    ],
    ['bought', 'shop_titles_bought', (t) => ({ cost: t.cost })],
  ];
  for (const [kind, head, more] of kinds) {
    lines.push('', say(`bot_lantern.${head}`));
    for (const t of list.filter((x) => x.kind === kind)) {
      lines.push(
        say(`bot_lantern.shop_title_${kind}_line`, {
          mark: mark(t),
          name: titleName(t.id),
          ...more(t),
        }),
      );
    }
    // The trader's titles they own, with the ones for coins
    if (kind === 'bought') {
      for (const t of list.filter((x) => x.kind === 'trader' && x.owned)) {
        lines.push(say('bot_lantern.shop_title_trader_line', { name: titleName(t.id) }));
      }
    }
  }
  const options = [];
  if (chosen) {
    const level = list.filter((t) => t.kind === 'level' && t.owned).pop();
    options.push({
      label: say('bot_lantern.shop_title_level_opt', { name: titleName(level.id) }).slice(0, 100),
      value: 'level',
    });
  }
  for (const t of list) {
    if (t.id === worn) continue;
    if (t.owned) {
      options.push({
        label: say('bot_lantern.shop_title_wear_opt', { name: titleName(t.id) }).slice(0, 100),
        value: t.id,
      });
    } else if (t.kind === 'bought' && t.cost <= coins) {
      options.push({
        label: say('bot_lantern.shop_title_buy_opt', { name: titleName(t.id) }).slice(0, 100),
        description: `${t.cost} 🪙`,
        value: t.id,
      });
    }
  }
  const menu = options.length
    ? {
        type: 1,
        components: [
          {
            type: 3,
            custom_id: 'lantern:shoptitle',
            placeholder: say('bot_lantern.shop_title_placeholder'),
            options: options.slice(0, 25),
          },
        ],
      }
    : null;
  return { text: lines.join('\n'), menu };
}

/** The Wandering Trader: the fire shape and title of the week and the alliance's weekly goal, with a row of buttons. */
function traderPart(player, shop) {
  const week = traderTitle();
  const owned = (player.titles || []).includes(week);
  const goal = shop.goal;
  const pct = Math.round(FAVOUR * 100);
  const shape = shapeOffer(player);
  // The shape's own frame and book: bought from the menu (this row of buttons is full)
  const offers = lookOffers(player);
  const lines = [
    say('bot_lantern.trader_help', { when: ts(goal.ends, 'f') }),
    '',
    ...(shape
      ? [
          say(shape.owned ? 'bot_lantern.trader_shape_owned' : 'bot_lantern.trader_shape', {
            emoji: shapeEmoji(shape.id),
            name: shapeName(shape.id),
            cost: shape.cost,
          }),
        ]
      : []),
    ...offers.map((x) =>
      say(`bot_lantern.trader_${x.kind}${x.owned ? '_owned' : ''}`, {
        emoji: lookEmoji(x.kind, x.id),
        name: lookName(x.kind, x.id),
        cost: x.cost,
      }),
    ),
    say(owned ? 'bot_lantern.trader_title_owned' : 'bot_lantern.trader_title', {
      name: titleName(week),
      cost: TRADER_COST,
    }),
    '',
    say('bot_lantern.trader_goal', { need: goal.need, pct, hours: FAVOUR_HOURS }),
    say('bot_lantern.trader_goal_bar', {
      bar: progress(goal.given, goal.need),
      given: goal.given,
      need: goal.need,
    }),
  ];
  if (goal.favourUntil)
    lines.push(say('bot_lantern.favour_on', { pct, when: ts(goal.favourUntil, 'f') }));
  else if (goal.done) lines.push(say('bot_lantern.trader_goal_done'));
  const row = {
    type: 1,
    components: [
      ...GIFTS.map((n) => ({
        type: 2,
        style: 2,
        custom_id: `lantern:goal:${n}`,
        label: say('bot_lantern.trader_give', { n }),
        emoji: { name: '🪙' },
        disabled: goal.done || shop.coins <= 0,
      })),
      {
        type: 2,
        style: owned ? 2 : 1,
        custom_id: 'lantern:traderbuy',
        label: (owned
          ? say('bot_lantern.trader_owned_btn', { name: titleName(week) })
          : say('bot_lantern.trader_buy', { name: titleName(week), cost: TRADER_COST })
        ).slice(0, 80),
        emoji: { name: '🏷️' },
        disabled: owned || shop.coins < TRADER_COST,
      },
      // (the shape's id is in the button: one pressed after Monday buys nothing else)
      ...(shape
        ? [
            {
              type: 2,
              style: shape.owned ? 2 : 1,
              custom_id: `lantern:tradershape:${shape.id}`,
              label: (shape.owned
                ? say('bot_lantern.trader_owned_btn', { name: shapeName(shape.id) })
                : say('bot_lantern.trader_buy', { name: shapeName(shape.id), cost: shape.cost })
              ).slice(0, 80),
              emoji: { name: shapeEmoji(shape.id) },
              disabled: shape.owned || shop.coins < shape.cost,
            },
          ]
        : []),
    ],
  };
  const picture = shape
    ? storedShape('classic', 'roaring', `${shape.id}/${shape.own || 'gold'}`)
    : '';
  const options = offers
    .filter((x) => !x.owned && x.cost <= shop.coins)
    .map((x) => lookOption(x.kind, x));
  return { text: lines.join('\n'), row, picture, options };
}

const flameName = (id) => say(`bot_lantern.flame_${id || 'gold'}`);
const flameEmoji = (id) =>
  FLAMES.find((f) => f.id === id)?.emoji || (OWN_COLOURS.includes(id) ? '🟣' : '🧡');
const shapeName = (id) => say(`bot_lantern.shape_${id || 'plain'}`);

/** The shop's flame colours: each with its price, and a menu to stoke in one or buy it. */
function flamesPart(player, coins, steward = false) {
  const { list, worn: colour, dark, star } = flameList(player, { steward });
  // The fire shape worn, and the colour it burns in: one of its own, or theirs
  const shapes = shapeList(player);
  const own = shapes.list.find((s) => s.id === shapes.worn)?.own || '';
  const worn = own && shapes.own ? own : colour;
  // (Starfire can take the colour worn only where that colour's pictures are made; over a
  // shape it always does)
  const canMatch = !shapes.worn && !!star?.on && star.matched.includes(worn || 'gold');
  const lines = [
    say('bot_lantern.shop_flames_help'),
    '',
    say(dark.on ? 'bot_lantern.shop_flames_worn_dark' : 'bot_lantern.shop_flames_worn', {
      emoji: flameEmoji(worn),
      name: flameName(worn),
    }),
    ...(star?.on
      ? [
          say(
            shapes.worn || (canMatch && star.match)
              ? 'bot_lantern.shop_flames_worn_star_match'
              : 'bot_lantern.shop_flames_worn_star',
          ),
        ]
      : []),
    ...(shapes.worn
      ? [
          say('bot_lantern.shop_flames_worn_shape', {
            emoji: shapeEmoji(shapes.worn),
            name: shapeName(shapes.worn),
          }),
        ]
      : []),
    '',
    ...list.map((f) =>
      f.unlock
        ? say('bot_lantern.shop_flame_unlock_line', {
            mark: f.owned ? '✅' : '▫️',
            emoji: flameEmoji(f.id),
            name: flameName(f.id),
            need: f.unlock,
            have: Math.min(f.have, f.unlock),
          })
        : f.id
          ? say('bot_lantern.shop_flame_line', {
              mark: f.owned ? '✅' : '▫️',
              emoji: flameEmoji(f.id),
              name: flameName(f.id),
              cost: f.cost,
            })
          : say('bot_lantern.shop_flame_gold_line'),
    ),
    // Black isn't a colour: it burns over the one worn, switched on and off
    say('bot_lantern.shop_flame_dark_line', { mark: dark.owned ? '✅' : '▫️', cost: dark.cost }),
    // Starfire neither: a night sky over the colour worn (left out while held back from them)
    ...(star
      ? [
          say(
            star.steward
              ? 'bot_lantern.shop_flame_star_line_steward'
              : 'bot_lantern.shop_flame_star_line',
            { mark: star.owned ? '✅' : '▫️', cost: star.cost },
          ),
        ]
      : []),
  ];
  // The shapes they own (the brazier's own fire among them, to go back)
  const options = shapes.list
    .filter((s) => s.id !== shapes.worn)
    .map((s) => ({
      label: say(s.id ? 'bot_lantern.shop_shape_wear_opt' : 'bot_lantern.shop_shape_plain_opt', {
        name: shapeName(s.id),
      }).slice(0, 100),
      value: `shape:${s.id}`,
      emoji: { name: shapeEmoji(s.id) },
    }));
  // The colours, the worn shape's own first; one that is unlocked, not bought, once it is theirs
  const colours = [...(own ? [{ id: own, owned: true }] : []), ...list].filter(
    (f) => f.id !== worn && (f.owned || (!f.unlock && f.cost <= coins)),
  );
  for (const f of colours)
    options.push({
      label: say(f.owned ? 'bot_lantern.shop_flame_wear_opt' : 'bot_lantern.shop_flame_buy_opt', {
        name: flameName(f.id),
      }).slice(0, 100),
      ...(f.owned ? {} : { description: `${f.cost} 🪙` }),
      value: f.id || 'gold',
      emoji: { name: flameEmoji(f.id) },
    });
  if (dark.owned || dark.cost <= coins)
    options.push({
      label: say(
        dark.on
          ? 'bot_lantern.shop_dark_off_opt'
          : dark.owned
            ? 'bot_lantern.shop_dark_on_opt'
            : 'bot_lantern.shop_dark_buy_opt',
      ).slice(0, 100),
      ...(dark.owned ? {} : { description: `${dark.cost} 🪙` }),
      value: 'black',
      emoji: { name: flameEmoji('black') },
    });
  if (star && (star.owned || star.cost <= coins))
    options.push({
      label: say(
        star.on
          ? 'bot_lantern.shop_star_off_opt'
          : star.owned
            ? 'bot_lantern.shop_star_on_opt'
            : 'bot_lantern.shop_star_buy_opt',
      ).slice(0, 100),
      ...(star.owned ? {} : { description: `${star.cost} 🪙` }),
      value: 'starfire',
      emoji: { name: flameEmoji('starfire') },
    });
  // "Match my flame colour": Starfire takes the colour worn, or keeps its own sky
  if (canMatch)
    options.push({
      label: say(
        star.match ? 'bot_lantern.shop_star_match_off_opt' : 'bot_lantern.shop_star_match_on_opt',
      ).slice(0, 100),
      value: star.match ? 'starmatch:off' : 'starmatch:on',
      emoji: { name: flameEmoji('starfire') },
    });
  return { text: lines.join('\n'), options };
}

const lookName = (kind, id) => say(`bot_lantern.look_${kind}_${id || 'none'}`);
const lookEmoji = (kind, id) =>
  LOOKS[kind].find((x) => x.id === id)?.emoji || (kind === 'frame' ? '⚪' : '📕');

/** A frame or cover in the shop's menu: to show, or to buy and show. */
const lookOption = (kind, x) => ({
  label: say(x.owned ? 'bot_lantern.shop_look_wear_opt' : 'bot_lantern.shop_look_buy_opt', {
    name: lookName(kind, x.id),
  }).slice(0, 100),
  ...(x.owned ? {} : { description: `${x.cost} 🪙` }),
  value: `${kind}:${x.id}`,
  emoji: { name: lookEmoji(kind, x.id) },
});

/** The shop's frames and covers: each with its price, and options to show one or buy it. */
function looksPart(player, coins) {
  const lines = [say('bot_lantern.shop_looks_help'), ''];
  const worn = {};
  const options = [];
  for (const kind of LOOK_KINDS) {
    const { list, worn: w } = lookList(player, kind);
    worn[kind] = w;
    for (const x of list.filter((l) => l.id)) {
      lines.push(
        say('bot_lantern.shop_flame_line', {
          mark: x.owned ? '✅' : '▫️',
          emoji: lookEmoji(kind, x.id),
          name: lookName(kind, x.id),
          cost: x.cost,
        }),
      );
    }
    for (const x of list.filter((l) => l.id !== w && (l.owned || l.cost <= coins))) {
      options.push(lookOption(kind, x));
    }
  }
  lines.splice(
    2,
    0,
    say('bot_lantern.shop_looks_worn', {
      frame: lookName('frame', worn.frame),
      cover: lookName('cover', worn.cover),
    }),
    '',
  );
  return { text: lines.join('\n'), options };
}

/**
 * The Shiny achievements (owner, 2026-12-19): each one with an animated Shiny, to buy once it's
 * held; the menu offers those held and affordable.
 */
function achShinyPart(player, coins) {
  const list = achievementList(player).filter((a) => a.shinyFx);
  if (!list.length) return { text: '', options: [] };
  const name = (a) => say(`bot_lantern.title_${a.id}`);
  const lines = [say('bot_lantern.shop_ach_shiny_head')];
  for (const a of list) {
    lines.push(
      say(a.owned ? 'bot_lantern.shop_ach_shiny_line' : 'bot_lantern.shop_ach_shiny_locked', {
        mark: a.shiny ? '✅' : '▫️',
        name: name(a),
        cost: a.cost,
      }),
    );
  }
  const options = list
    .filter((a) => a.owned && !a.shiny && a.cost <= coins)
    .map((a) => ({
      label: say('bot_lantern.shop_ach_shiny_opt', { name: name(a) }).slice(0, 100),
      description: `${a.cost} 🪙`,
      value: `ach:${a.id}`,
      emoji: { name: '🌟' },
    }));
  return { text: lines.join('\n'), options };
}

/** An achievement's Shiny bought from the shop's menu. */
async function doAchShiny(ctx, { uid, id }) {
  const out = await buyShinyAchievement({ uid, id, player: await readPlayer(uid) });
  const name = say(`bot_lantern.title_${id}`);
  if (out.result === 'poor') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_title_poor', { name, cost: out.cost, coins: out.coins }),
    );
  }
  if (out.result !== 'ok' && out.result !== 'have')
    return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  if (out.result === 'ok') await count(uid, 'buy');
  return updateShop(
    ctx,
    uid,
    say('bot_lantern.shop_ach_shiny_bought', { name, coins: out.coins ?? '' }),
  );
}

/** A frame or cover chosen: shown from now on, bought first if it's new to them. */
async function doLook(ctx, { uid, kind, id }) {
  const out = await chooseLook({ uid, kind, id, player: await readPlayer(uid) });
  const named = { emoji: lookEmoji(kind, id), name: lookName(kind, id) };
  if (out.result === 'poor') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_title_poor', { name: named.name, cost: out.cost, coins: out.coins }),
    );
  }
  if (out.result === 'away') return updateShop(ctx, uid, say('bot_lantern.shop_shape_away', named));
  if (out.result !== 'ok') return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  if (out.bought) await count(uid, 'buy');
  return updateShop(
    ctx,
    uid,
    out.bought
      ? say('bot_lantern.shop_look_bought_now', { ...named, coins: out.coins })
      : say('bot_lantern.shop_look_now', named),
  );
}

/** A fire shape chosen ('' : the brazier's own fire), bought first if it's the trader's this week. */
async function doShape(ctx, { uid, id }) {
  const out = await chooseShape({ uid, id, player: await readPlayer(uid) });
  const named = { emoji: shapeEmoji(id), name: shapeName(id) };
  if (out.result === 'poor') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_title_poor', { name: named.name, cost: out.cost, coins: out.coins }),
    );
  }
  if (out.result === 'away') return updateShop(ctx, uid, say('bot_lantern.shop_shape_away', named));
  if (out.result !== 'ok') return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  if (out.bought) await count(uid, 'buy');
  return updateShop(
    ctx,
    uid,
    out.bought
      ? say('bot_lantern.shop_shape_bought_now', { ...named, coins: out.coins })
      : say(id ? 'bot_lantern.shop_shape_now' : 'bot_lantern.shop_shape_plain_now', named),
  );
}

/** A flame chosen: stoked in from now on, bought first if it's new to them. */
async function doFlame(ctx, { uid }) {
  const value = String(ctx.interaction?.data?.values?.[0] || '');
  // The same menu holds the frames and covers (`frame:<id>`, `cover:<id>`; '' the plain one)
  const [kind, look] = value.split(':');
  if (kind === 'shape' && look !== undefined) return doShape(ctx, { uid, id: look });
  if (kind === 'ach' && look) return doAchShiny(ctx, { uid, id: look });
  if (kind === 'starmatch' && look) {
    const on = look === 'on';
    const done = await setStarMatch({ uid, on, player: await readPlayer(uid) });
    if (done.result !== 'ok') return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
    return updateShop(
      ctx,
      uid,
      say(on ? 'bot_lantern.shop_star_match_on' : 'bot_lantern.shop_star_match_off'),
    );
  }
  if (look !== undefined && LOOK_KINDS.includes(kind)) return doLook(ctx, { uid, kind, id: look });
  const id = value === 'gold' ? '' : value;
  const out = await chooseFlame({
    uid,
    id,
    player: await readPlayer(uid),
    steward: isSteward(uid),
  });
  if (out.result === 'poor') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_title_poor', { name: flameName(id), cost: out.cost, coins: out.coins }),
    );
  }
  if (out.result === 'locked') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_flame_locked', { name: flameName(id), need: out.need, have: out.have }),
    );
  }
  if (out.result !== 'ok') return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  if (out.bought) await count(uid, 'buy');
  const named = { emoji: flameEmoji(id), name: flameName(id) };
  // Black: switched on over their colour (bought first, perhaps) or off
  if (out.dark !== undefined)
    return updateShop(
      ctx,
      uid,
      out.bought
        ? say('bot_lantern.shop_dark_bought', { coins: out.coins })
        : say(out.dark ? 'bot_lantern.shop_dark_on' : 'bot_lantern.shop_dark_off'),
    );
  // Starfire, likewise
  if (out.star !== undefined)
    return updateShop(
      ctx,
      uid,
      out.bought
        ? say('bot_lantern.shop_star_bought', { coins: out.coins })
        : say(out.star ? 'bot_lantern.shop_star_on' : 'bot_lantern.shop_star_off'),
    );
  return updateShop(
    ctx,
    uid,
    out.bought
      ? say('bot_lantern.shop_flame_bought_now', { ...named, coins: out.coins })
      : say('bot_lantern.shop_flame_now', named),
  );
}

/** The shop answered in place (its menus are in a private message). */
const updateShop = async (ctx, uid, note) =>
  ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: await shopView(uid, { note }),
  });

/** A gift chosen: coins to an upgrade; the message brought up to date if it levelled up. */
async function doGive(ctx, { uid, name, site }) {
  const [upgrade, n] = String(ctx.interaction?.data?.values?.[0] || '').split(':');
  const u = HEARTH.find((x) => x.id === upgrade);
  if (!u) return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  const out = await giveToHearth({ uid, name, upgrade, amount: Number(n) });
  const named = { emoji: u.emoji, name: upgradeName(u.id) };
  if (out.result === 'maxed') return updateShop(ctx, uid, say('bot_lantern.shop_maxed_now', named));
  if (out.result === 'poor') return updateShop(ctx, uid, say('bot_lantern.shop_poor_give'));
  const notes = [say('bot_lantern.shop_gave', { ...named, n: out.given })];
  if (out.levelUp) {
    notes.push(say('bot_lantern.shop_level_up', { ...named, level: out.levelUp }));
    await afterAnswer(() => refreshPost(site));
  }
  return updateShop(ctx, uid, notes.join('\n'));
}

/** A booster chosen: bought, unless one is burning or the coins are short. */
async function doBuy(ctx, { uid }) {
  const id = String(ctx.interaction?.data?.values?.[0] || '');
  const out = await buyBooster({ uid, booster: id });
  if (out.result === 'none') return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  if (out.result === 'active') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_active', {
        mult: multText(out.boost.mult),
        when: ts(out.boost.until, 'f'),
      }),
    );
  }
  const b = BOOSTERS.find((x) => x.id === id);
  if (out.result === 'poor') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_poor_buy', { name: boosterName(id), cost: out.cost, coins: out.coins }),
    );
  }
  return updateShop(
    ctx,
    uid,
    say('bot_lantern.shop_bought', {
      emoji: b.emoji,
      name: boosterName(id),
      mult: multText(b.mult),
      when: ts(out.until, 'f'),
      coins: out.coins,
    }),
  );
}

/** A title chosen: worn, bought first if it's for sale ('level': back to their level's). */
async function doTitle(ctx, { uid }) {
  const value = String(ctx.interaction?.data?.values?.[0] || '');
  const id = value === 'level' ? '' : value;
  const player = await readPlayer(uid);
  const out = await chooseTitle({ uid, id, player });
  if (out.result === 'none' || out.result === 'new') {
    return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  }
  if (out.result === 'locked') {
    return updateShop(ctx, uid, say('bot_lantern.shop_title_locked', { name: titleName(id) }));
  }
  if (out.result === 'poor') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_title_poor', { name: titleName(id), cost: out.cost, coins: out.coins }),
    );
  }
  if (out.bought) {
    await count(uid, 'buy');
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_title_bought_now', { name: titleName(id), coins: out.coins }),
    );
  }
  const worn = titleList({ ...player, title: id }).worn;
  return updateShop(ctx, uid, say('bot_lantern.shop_title_now', { name: titleName(worn) }));
}

/** Coins to the trader's weekly goal; reaching it starts the favour (and redraws the game's message). */
async function doGoal(ctx, { uid, name, site, amount }) {
  const out = await giveToGoal({ uid, name, amount: Number(amount) });
  if (out.result === 'done') return updateShop(ctx, uid, say('bot_lantern.trader_goal_done'));
  if (out.result === 'poor') return updateShop(ctx, uid, say('bot_lantern.shop_poor_give'));
  const notes = [say('bot_lantern.trader_gave', { n: out.given })];
  if (out.reached) {
    notes.push(
      say('bot_lantern.trader_reached', {
        pct: Math.round(FAVOUR * 100),
        when: ts(out.favourUntil, 'f'),
      }),
    );
    await afterAnswer(() => refreshPost(site));
  }
  return updateShop(ctx, uid, notes.join('\n'));
}

/** The trader's title of the week, bought and worn. */
async function doTraderBuy(ctx, { uid }) {
  const id = traderTitle();
  const out = await chooseTitle({ uid, id, player: await readPlayer(uid) });
  if (out.result === 'poor') {
    return updateShop(
      ctx,
      uid,
      say('bot_lantern.shop_title_poor', { name: titleName(id), cost: out.cost, coins: out.coins }),
    );
  }
  if (out.result !== 'ok') return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  return updateShop(
    ctx,
    uid,
    out.bought
      ? say('bot_lantern.shop_title_bought_now', { name: titleName(id), coins: out.coins })
      : say('bot_lantern.shop_title_now', { name: titleName(id) }),
  );
}

/** The player's own line about today's sticker (never on a shared album or card). */
function dailyWord(p, now = Date.now()) {
  const { state, at } = dailyState(p, now);
  return say(`bot_lantern.daily_${state}`, { when: ts(at) });
}

/** The album's heading: level, XP, stickers held and Shiny. */
function albumEmbed(p, name, have, shiny, { open = false } = {}) {
  return {
    title: say('bot_lantern.album_title', {
      name,
      tag: LANTERN_SET.alliance,
      set: LANTERN_SET.name,
    }),
    color: GOLD,
    description: [
      say('bot_lantern.album_summary', {
        level: p.level,
        into: p.into,
        need: p.need,
        have,
        total: STICKERS.length,
        shiny,
      }),
      // (a player's coins stay theirs: not on a shared album)
      ...(open ? [] : [say('bot_lantern.album_coins', { coins: p.coins }), dailyWord(p)]),
      // (the shop's button left the album: owner, 2027-01-01)
      ...(open ? [] : [say('bot_lantern.shop_where')]),
      ...(have ? [] : ['', say('bot_lantern.album_empty')]),
    ].join('\n'),
  };
}

/**
 * A claimed sticker's tag in a title: its alliance's, 🌍 for a guest from another server, or 🎲
 * for Odds & ends.
 */

// The album's sections in Discord (api/_lantern_book.js albumSpreads): each one's mark in the
// "Jump to" menu, and its heading in the book ('set' the set's own; a guest alliance by its tag)
const SECTION_ICONS = {
  set: '📖',
  achieve: '🏆',
  heroes: '🦸',
  fire: '🔥',
  extras: '🎲',
  afar: '🌍',
};
const sectionIcon = (tag) => SECTION_ICONS[tag] || (eraOfGroup(tag) ? '⏳' : '🤝');
const SECTION_KEYS = {
  achieve: 'book_achievements',
  heroes: 'book_heroes',
  fire: 'book_fire',
  extras: 'book_extras',
  afar: 'book_afar',
};
const sectionName = (tag) => {
  if (tag === 'set') return `[${LANTERN_SET.alliance}] ${LANTERN_SET.name}`;
  if (SECTION_KEYS[tag]) return say(`bot_lantern.${SECTION_KEYS[tag]}`);
  if (eraOfGroup(tag)) return say('bot_lantern.book_era', { n: eraOfGroup(tag) });
  return say('bot_lantern.book_guests', { tag });
};
const sectionOf = (s) => (isGuest(s) ? guestGroup(s) : 'set');

/** How much of each section a player has: tag → "17/88" ('' for the achievements). */
function sectionCounts(p, stickers) {
  const all = {};
  for (const s of stickers) {
    const c = (all[sectionOf(s)] ||= { have: 0, of: 0 });
    c.of += 1;
    if (p.stickers[s.id]) c.have += 1;
  }
  return (tag) => (all[tag] ? `${all[tag].have}/${all[tag].of}` : '');
}

/**
 * The album as text, rarest first: only the stickers held (×2, ✦ Shiny), as in the book
 * (`stickers`: those, `counts`: sectionCounts); each other section after, under its heading.
 */
function albumText(p, stickers, counts, embed) {
  const label = (s) => {
    const got = p.stickers[s.id];
    return `**${s.name}**${s.rank === 'R5' ? ' 👑' : ''}${got.shiny ? ' ✦' : ''}${got.n > 1 ? ` ×${got.n}` : ''}`;
  };
  const byRarity = (list) =>
    [...RARITIES].reverse().flatMap((r) => {
      const set = list.filter((s) => s.rarity === r);
      return set.length ? [`${RARITY_ICON[r]} ${rarityName(r)}: ${set.map(label).join(', ')}`] : [];
    });
  const rows = byRarity(stickers.filter((s) => !isGuest(s)));
  const tags = [...new Set(stickers.filter(isGuest).map(guestGroup))].sort(afarLast);
  for (const tag of tags) {
    const heading =
      tag === 'heroes'
        ? say('bot_lantern.album_heroes')
        : eraOfGroup(tag)
          ? say('bot_lantern.album_era', { n: eraOfGroup(tag) })
          : tag === 'fire'
            ? say('bot_lantern.album_fire')
            : tag === 'extras'
              ? say('bot_lantern.album_extras')
              : tag === 'afar'
                ? say('bot_lantern.album_afar')
                : say('bot_lantern.album_guests', { tag });
    rows.push('', `${heading} · ${counts(tag)}`);
    rows.push(...byRarity(stickers.filter((s) => isGuest(s) && guestGroup(s) === tag)));
  }
  // The achievements: the earned ones by name, the rest by what they need
  rows.push(
    '',
    say('bot_lantern.album_achievements'),
    achievementList(p)
      .map((a) =>
        a.owned
          ? `${a.shiny ? '🌟 ' : ''}**${say(`bot_lantern.title_${a.id}`)}**`
          : a.earned
            ? `🔒 ${say(`bot_lantern.title_${a.id}`)} (${achieveWord(a, say)})`
            : say('bot_lantern.album_achieve_locked', { level: a.level }),
      )
      .join(', '),
  );
  const [summary, ...empty] = embed.description.split('\n');
  return { ...embed, description: [summary, '', ...rows, ...empty].join('\n') };
}

/** 📣 Share: posts the private album or profile card for everyone in the channel. */
const shareButton = (target) => ({
  type: 2,
  style: 2,
  custom_id: `lantern:share:${target}`,
  emoji: { name: '📣' },
  label: say('bot_lantern.btn_share'),
});

/**
 * Under the book (owner, 2027-01-01: "already has too many buttons"): "Jump to", then ◀ ▶ (greyed
 * at the ends), Stamps and Profile, then Spares (with any) and Share for the spread shown. The
 * shop has no button: it is at /fire and on the website.
 */
function bookButtons(spread, total, opts = {}) {
  return [
    ...jumpRow(spread, opts),
    bookRow(spread, total, opts),
    ...(opts.owner
      ? []
      : [
          {
            type: 1,
            components: [...(opts.reroll ? [rerollButton()] : []), shareButton(`book:${spread}`)],
          },
        ]),
  ];
}

/**
 * The "Jump to" menu: the sections the album has, each with how much of it is found. Its id
 * carries the spread, so that Discord shows a fresh menu on each page rather than the last
 * choice made (it is not read back).
 */
function jumpRow(spread, { sections = [], owner = null } = {}) {
  if (sections.length < 2) return [];
  return [
    {
      type: 1,
      components: [
        {
          type: 3,
          custom_id: `lantern:${owner ? `view:${owner}:` : ''}jump:${spread}`,
          placeholder: say('bot_lantern.book_jump'),
          // (a menu holds 25; the achievements, last, are always in it)
          options: [...sections.slice(0, -1).slice(0, 24), sections.at(-1)].map(
            ({ tag, count: found }) => ({
              label: [sectionName(tag), found].filter(Boolean).join(' · ').slice(0, 100),
              value: tag,
              emoji: { name: sectionIcon(tag) },
            }),
          ),
        },
      ],
    },
  ];
}

/**
 * The book's row. `owner`: a shared album (or a look at someone's), whose buttons anyone presses
 * to turn that player's (lantern:view:<owner>:…; owner, 2026-12-16: "add back the buttons to the
 * publicly shared albums/profiles to switch between both pages").
 */
function bookRow(spread, total, { owner = null } = {}) {
  const pre = owner ? `lantern:view:${owner}:` : 'lantern:';
  const turn = (to, name) => ({
    type: 2,
    style: 2,
    custom_id: `${pre}book:${to}`,
    emoji: { name },
    disabled: to < 0 || to >= total,
  });
  return {
    type: 1,
    components: [
      ...(total > 1 ? [turn(spread - 1, '◀️'), turn(spread + 1, '▶️')] : []),
      pageButton(`${pre}stamps`, '📮', 'btn_stamps'),
      profileButton(owner),
    ],
  };
}
const pageButton = (id, emoji, label) => ({
  type: 2,
  style: 2,
  custom_id: id,
  emoji: { name: emoji },
  label: say(`bot_lantern.${label}`),
});
const profileButton = (owner) =>
  pageButton(owner ? `lantern:view:${owner}:profile` : 'lantern:profile:turn', '👤', 'btn_profile');

/**
 * A picture answer (the album and the profile card, step R2). Drawing takes a moment, so
 * Discord is told "thinking…" at once (privately; for a button in such an answer, an
 * in-place edit) and `draw()` follows by editing that answer: it returns { payload, webp,
 * filename }. Without Vercel's waitUntil (running locally), or if the drawing fails, `text()`
 * is sent instead.
 */
async function pictureAnswer(ctx, { turn, share, pub = false, text, draw, what }) {
  const { res, interaction } = ctx;
  const waitUntil = interaction?.application_id && interaction?.token ? getWaitUntil() : null;
  if (share) return shareAnswer(ctx, { waitUntil, text, draw, what });
  const open = (data) => (pub ? { ...data, allowed_mentions: { parse: [] } } : data);
  if (!waitUntil) {
    if (turn) {
      return res.status(200).json({ type: InteractionResponseType.UPDATE_MESSAGE, data: text() });
    }
    if (pub) {
      return res.status(200).json({
        type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
        data: open(text()),
      });
    }
    return privately(res, text());
  }
  const webhook = `${API}/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`;
  waitUntil(
    (async () => {
      let message = null;
      try {
        const { payload, webp, filename } = await draw();
        message = new FormData();
        message.append(
          'payload_json',
          JSON.stringify({ ...open(payload), attachments: [{ id: 0, filename }] }),
        );
        message.append('files[0]', new Blob([webp], { type: 'image/webp' }), filename);
      } catch (err) {
        console.error(`Lantern ${what} not drawn:`, err);
      }
      try {
        const words = () =>
          fetch(webhook, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(open(text())),
            signal: AbortSignal.timeout(8000),
          });
        let r = await (
          message
            ? fetch(webhook, { method: 'PATCH', body: message, signal: AbortSignal.timeout(15000) })
            : words()
        ).catch((err) => ({ ok: false, status: err.message }));
        // The picture refused: the words instead, so "thinking…" never stays (2026-12-24)
        if (!r.ok && message) {
          console.error(`Lantern ${what}: the picture was not taken:`, r.status);
          r = await words();
        }
        if (!r.ok) throw new Error(`Discord responded with ${r.status}`);
      } catch (err) {
        console.error(`Lantern ${what}: Discord could not be answered:`, err.message);
      }
    })(),
  );
  return res.status(200).json(
    turn
      ? { type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE }
      : {
          type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
          data: pub ? {} : { flags: 64 },
        },
  );
}

/**
 * Share (owner, 2026-12-16: "private by default, but shareable"): the picture drawn again and
 * posted in the channel as a message of its own (owner: not a reply to the private one, which
 * is deleted). A shared album keeps ◀ ▶ and Profile, a shared card Album (lantern:view:…:
 * anyone turns it; see doView). If the bot can't post in that channel, it goes as a public
 * follow-up instead. Nothing is shown until it's drawn (Discord is told the press was
 * handled). Without waitUntil, the text version, publicly.
 */
async function shareAnswer(ctx, { waitUntil, text, draw, what }) {
  const { res, interaction } = ctx;
  const bare = (data) => ({ ...data, flags: 0, allowed_mentions: { parse: [] } });
  if (!waitUntil) {
    return res.status(200).json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: bare(text()),
    });
  }
  const hook = `${API}/webhooks/${interaction.application_id}/${interaction.token}`;
  waitUntil(
    (async () => {
      let drawn = null;
      try {
        drawn = await draw();
      } catch (err) {
        console.error(`Lantern shared ${what} not drawn:`, err);
      }
      // (a new FormData for each try: a sent one can't be sent again)
      const form = () => {
        const { payload, webp, filename } = drawn;
        const body = new FormData();
        body.append(
          'payload_json',
          JSON.stringify({ ...bare(payload), attachments: [{ id: 0, filename }] }),
        );
        body.append('files[0]', new Blob([webp], { type: 'image/webp' }), filename);
        return body;
      };
      try {
        const channel = interaction.channel_id;
        let r = null;
        if (channel) {
          r = await (drawn ? sendForm(channel, form()) : sendMessage(channel, bare(text()))).catch(
            (err) => {
              console.warn(`Lantern shared ${what}: not posted in the channel:`, err.message);
              return null;
            },
          );
          if (r && !r.ok)
            console.warn(`Lantern shared ${what}: not posted in the channel:`, r.status);
        }
        if (!r?.ok) {
          r = drawn
            ? await fetch(hook, { method: 'POST', body: form() })
            : await fetch(hook, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(bare(text())),
              });
        }
        if (!r.ok) throw new Error(`Discord responded with ${r.status}`);
        // Shared: the private copy goes (if it can't, it stays; nothing is lost)
        const gone = await fetch(`${hook}/messages/@original`, { method: 'DELETE' });
        if (!gone.ok) console.error(`Lantern shared ${what}: private copy kept (${gone.status})`);
      } catch (err) {
        console.error(`Lantern shared ${what}: Discord could not be answered:`, err.message);
      }
    })(),
  );
  return res.status(200).json({ type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE });
}

/**
 * The album (step R2): the field journal as a picture of an open book, two pages and eight
 * stickers to a spread, rarest first, only the ones the player has, ◀ ▶ to turn, "Jump to" for
 * a section and Profile to see the player's card. As text where it can't be drawn.
 */
/**
 * Is this album or card one everyone sees? Shared or posted openly: yes. A look at someone's
 * (`view`): only when the message its buttons are on is an open one; a hidden one (flag 64),
 * and the hidden answer to /fire album user:, is the reader's alone.
 */
const forAll = (ctx, { share, view, pub }) =>
  share ||
  pub ||
  (view && Boolean(ctx.interaction?.message) && !(ctx.interaction.message.flags & 64));

async function showAlbum(
  ctx,
  { uid, name, site },
  { spread = 0, section = '', turn = false, share = false, view = false, pub = false } = {},
) {
  // A copy everyone sees is in English whoever shares or turns it (as the game's message).
  // A hidden look at someone's stays in the reader's language (it did until 2026-12-23,
  // when every look at someone's went to English by mistake)
  if (forAll(ctx, { share, view, pub }) && language() !== 'en')
    return inLocale('en', () =>
      showAlbum(ctx, { uid, name, site }, { spread, section, turn, share, view, pub }),
    );
  const [p, stickers] = await Promise.all([readPlayer(uid), currentStickers()]);
  // Only what the player has, so no pages of silhouettes to turn (owner, 2026-12-28); the counts
  // in the headings say how much of each section is still to find
  const mine = stickers.filter((s) => p.stickers[s.id]);
  const counts = sectionCounts(p, stickers);
  const have = Object.keys(p.stickers).length;
  const shiny = Object.values(p.stickers).filter((s) => s.shiny).length;
  // Shared, or a look at someone's: their ◀ ▶ / Profile only (no coins, no shop)
  const open = share || view || pub;
  const mile = open ? null : await mileWaiting(p);
  if (!open) followStamps(ctx, { uid, site });
  const embed = albumEmbed(p, name, have, shiny, { open });
  if (mile) embed.description += `\n${mile.line}`;
  const mileRow = mile ? [mile.row] : [];
  return pictureAnswer(ctx, {
    turn,
    share,
    pub,
    what: 'book',
    text: () => ({
      embeds: [albumText(p, mine, counts, embed)],
      components: mileRow,
      attachments: [],
    }),
    draw: async () => {
      // Loaded only here: the drawing tools are large (as the calendar cards)
      const { bookImage } = await import('./_lantern_book.js');
      const out = await bookImage({
        stickers: mine,
        owned: p.stickers,
        cover: wornPicture(p, 'cover'),
        spread,
        section,
        site,
        rarityName,
        level: p.level,
        achieved: achievementList(p).map((a) => ({ ...a, word: achieveWord(a, say) })),
        achieveName: (id) => say(`bot_lantern.title_${id}`),
        levelWord: (level) => say('bot_lantern.achieve_level', { level }),
        title: sectionName('set'),
        guestTitle: sectionName,
        counted: (tag) => counts(tag ?? 'set'),
        subtitle: say('bot_lantern.book_subheading', {
          name,
          have,
          total: STICKERS.length,
          shiny,
        }),
      });
      return {
        filename: 'album.webp',
        webp: out.webp,
        payload: {
          embeds: [
            {
              ...embed,
              image: { url: 'attachment://album.webp' },
              footer: {
                text: say('bot_lantern.book_spread', { n: out.spread + 1, total: out.total }),
              },
            },
          ],
          components: [
            ...bookButtons(out.spread, out.total, {
              reroll: sparesOffered(p),
              owner: open ? uid : null,
              sections: out.sections.map(({ tag }) => ({ tag, count: counts(tag) })),
            }),
            ...mileRow,
          ],
        },
      };
    },
  });
}

/**
 * 📮 The stamp book (owner, 2027-01-01): a year's stamps in the album's own book, reached by the
 * album's Stamps button. `year`: the one picked from the menu, which is there once there are two;
 * else the first of the book (this year's). Shared and looked at as the album is.
 */
async function showStamps(
  ctx,
  { uid, name, site },
  { year = '', turn = false, share = false, view = false } = {},
) {
  if (forAll(ctx, { share, view }) && language() !== 'en')
    return inLocale('en', () => showStamps(ctx, { uid, name, site }, { year, turn, share, view }));
  const now = Date.now();
  const p = await readPlayer(uid);
  const years = stampBook(p.stamps, now);
  const shown = years.find((y) => String(y.year) === String(year)) || years[0];
  const open = share || view;
  if (!open) followStamps(ctx, { uid, site });
  // ("20 March", as on the page)
  const locale = language() === 'en' ? 'en-GB' : language();
  const days = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: 'numeric', month: 'long' });
  const date = (s) => days.format(Date.parse(`${s.date}T00:00:00Z`));
  const stamps = shown.stamps.map((s) => ({
    id: s.id,
    name: say(`bot_lantern.stamp_${s.kind}`),
    when: date(s),
    held: Boolean(s.at),
    pic: stampOf(s.id)?.pic,
    today: !s.at && now >= stampWindow(s.date).from && now < s.to,
    missed: !s.at && now >= s.to,
  }));
  for (const s of stamps)
    s.word = s.missed
      ? say('bot_lantern.stamp_missed')
      : s.today
        ? say('bot_lantern.stamp_now')
        : '';
  const count = { have: stamps.filter((s) => s.held).length, total: stamps.length };
  const next = stamps.find((s) => !s.held && !s.missed);
  const embed = {
    title: say('bot_lantern.album_title', {
      name,
      tag: LANTERN_SET.alliance,
      set: LANTERN_SET.name,
    }),
    color: GOLD,
    description: [
      say('bot_lantern.stamps_summary', { ...count, year: shown.year }),
      // (theirs alone: what to do next is no news to who looks at it)
      !open &&
        next &&
        say(`bot_lantern.${next.today ? 'stamps_today' : 'stamps_next'}`, {
          name: next.name,
          date: next.when,
        }),
    ]
      .filter(Boolean)
      .join('\n'),
    footer: { text: say('bot_lantern.stamps_how') },
  };
  const owner = open ? uid : null;
  const pre = owner ? `lantern:view:${owner}:` : 'lantern:';
  const components = [
    ...(years.length > 1
      ? [
          {
            type: 1,
            components: [
              {
                type: 3,
                // (the year shown, so Discord draws a fresh menu each time: as "Jump to")
                custom_id: `${pre}stampyear:${shown.year}`,
                options: years.slice(0, 25).map((y) => ({
                  label: `${y.year} · ${y.stamps.filter((s) => s.at).length}/${y.stamps.length}`,
                  value: String(y.year),
                  emoji: { name: '📮' },
                  default: y === shown,
                })),
              },
            ],
          },
        ]
      : []),
    {
      type: 1,
      components: [
        pageButton(`${pre}book:0`, '📖', 'btn_stickers'),
        profileButton(owner),
        ...(open ? [] : [shareButton(`stamps:${shown.year}`)]),
      ],
    },
  ];
  return pictureAnswer(ctx, {
    turn,
    share,
    what: 'stamps',
    text: () => ({
      embeds: [
        {
          ...embed,
          description: [
            embed.description,
            '',
            ...stamps.map((s) => `${s.held ? '📮' : '▫️'} ${s.name} · ${s.when}`),
          ].join('\n'),
        },
      ],
      components,
      attachments: [],
    }),
    draw: async () => {
      const { stampImage } = await import('./_lantern_stamp_page.js');
      return {
        filename: 'stamps.webp',
        webp: await stampImage({
          stamps,
          title: `${say('bot_lantern.btn_stamps')} · ${shown.year}`,
          subtitle: `${name} · ${count.have}/${count.total}`,
          site,
          cover: wornPicture(p, 'cover'),
        }),
        payload: {
          embeds: [{ ...embed, image: { url: 'attachment://stamps.webp' } }],
          components,
        },
      };
    },
  });
}

/**
 * A Discord picture: the server one (`member.avatar`), else their own (`user.avatar`), else
 * Discord's default for that ID.
 */
export function avatarOf({ id, member = {}, user = {}, guild = '' }) {
  const ok = (h) => typeof h === 'string' && /^(a_)?[0-9a-f]{16,64}$/.test(h);
  id = String(id || '');
  if (!/^\d{1,25}$/.test(id)) return null;
  if (ok(member?.avatar) && /^\d{1,25}$/.test(String(guild || ''))) {
    return `https://cdn.discordapp.com/guilds/${guild}/users/${id}/avatars/${member.avatar}.png?size=256`;
  }
  if (ok(user?.avatar))
    return `https://cdn.discordapp.com/avatars/${id}/${user.avatar}.png?size=256`;
  return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`;
}

/** The presser's Discord picture. */
export function avatarUrl(interaction) {
  const member = interaction?.member || {};
  const user = member.user || interaction?.user || {};
  return avatarOf({ id: user.id, member, user, guild: interaction?.guild_id });
}

/**
 * The profile card (step R2, after the tree bot's): the banner, level and XP bar, the
 * player's Discord picture, name and title, their stokes, relights, stickers and Shiny, and
 * their place in WLO by XP. Album goes back to the book. As text where it can't be drawn.
 */
async function showProfile(
  ctx,
  { uid, name, site, avatar = null },
  { turn = false, share = false, view = false, pub = false } = {},
) {
  // (in English when everyone sees it, as the album)
  if (forAll(ctx, { share, view, pub }) && language() !== 'en')
    return inLocale('en', () =>
      showProfile(ctx, { uid, name, site, avatar }, { turn, share, view, pub }),
    );
  const [p, place] = await Promise.all([readPlayer(uid), xpPlace(uid)]);
  // Shared, or a look at someone's: Album turns their album (lantern:view:…), and no Share
  const open = share || view || pub;
  const have = Object.keys(p.stickers).length;
  const shiny = Object.values(p.stickers).filter((s) => s.shiny).length;
  const player = { ...p, have, total: STICKERS.length, shiny };
  const heading = say('bot_lantern.profile_heading', { name, tag: LANTERN_SET.alliance });
  const album = {
    type: 2,
    style: 2,
    custom_id: open ? `lantern:view:${uid}:book:0` : 'lantern:book:0',
    emoji: { name: '📖' },
    label: say('bot_lantern.btn_album_short'),
  };
  const mile = open ? null : await mileWaiting(p);
  if (!open) followStamps(ctx, { uid, site });
  const buttonsRow = [
    { type: 1, components: open ? [album] : [album, shareButton('profile')] },
    ...(mile ? [mile.row] : []),
  ];
  const own = () => [dailyWord(p), mile?.line].filter(Boolean);
  return pictureAnswer(ctx, {
    turn,
    share,
    pub,
    what: 'profile',
    text: () => {
      return {
        embeds: [
          {
            title: heading,
            color: GOLD,
            description: [
              `**${say(titleKey(titleList(p).worn))}**`,
              `${say('bot_lantern.profile_level', { level: p.level })} · ${say('bot_lantern.profile_xp', { into: p.into, need: p.need })}`,
              `${say('bot_lantern.profile_stokes')}: **${p.stokes}** · ${say('bot_lantern.profile_relights')}: **${p.relights}**`,
              `${say('bot_lantern.profile_stickers')}: **${have}/${STICKERS.length}** · ${say('bot_lantern.profile_shiny')}: **${shiny}**`,
              place.place
                ? say('bot_lantern.profile_place', place)
                : say('bot_lantern.profile_unplaced'),
              ...(open ? [] : own()),
            ].join('\n'),
          },
        ],
        components: buttonsRow,
        attachments: [],
      };
    },
    draw: async () => {
      const { profileImage } = await import('./_lantern_profile.js');
      const out = await profileImage({
        player,
        name,
        avatarUrl:
          avatar || (view || pub ? p.avatar || avatarOf({ id: uid }) : avatarUrl(ctx.interaction)),
        place,
        site,
        say,
      });
      return {
        filename: 'profile.webp',
        webp: out.webp,
        payload: {
          embeds: [
            {
              title: heading,
              color: GOLD,
              ...(open ? {} : { description: own().join('\n') }),
              image: { url: 'attachment://profile.webp' },
            },
          ],
          components: buttonsRow,
        },
      };
    },
  });
}

/**
 * The buttons under a shared album or card, or a look at someone's (lantern:view:<owner>:
 * book:<n> | jump:<n> | profile): anyone turns that message itself (owner, 2026-12-16: "everyone can
 * flip through the shared copy's pages", then Profile and Album back on them).
 */
async function doView(ctx, { site, customId }) {
  const [, , owner, what, at] = customId.split(':');
  if (!/^\d{1,25}$/.test(owner || ''))
    return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  if (!['book', 'jump', 'profile', 'stamps', 'stampyear'].includes(what))
    return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  const name = (await readPlayer(owner)).name || '?';
  if (what === 'profile')
    return showProfile(ctx, { uid: owner, name, site }, { turn: true, view: true });
  if (what === 'stamps' || what === 'stampyear') {
    const year = ctx.interaction?.data?.values?.[0];
    return showStamps(ctx, { uid: owner, name, site }, { year, turn: true, view: true });
  }
  if (what === 'jump') {
    const section = String(ctx.interaction?.data?.values?.[0] || 'set');
    return showAlbum(ctx, { uid: owner, name, site }, { section, turn: true, view: true });
  }
  const spread = Number.parseInt(at, 10) || 0;
  return showAlbum(ctx, { uid: owner, name, site }, { spread, turn: true, view: true });
}

// --- /fire [action: album | wipe…] ---

/** What each wipe is called in the replies (api/_lantern.js wipe). */
const WIPE_KEYS = {
  all: { ask: 'wipe_ask_all', btn: 'btn_wipe', done: 'wiped' },
  beacon: { ask: 'wipe_ask_beacon', btn: 'btn_wipe_beacon', done: 'wiped_beacon' },
  xp: { ask: 'wipe_ask_xp', btn: 'btn_wipe_xp', done: 'wiped_xp' },
  stickers: { ask: 'wipe_ask_stickers', btn: 'btn_wipe_stickers', done: 'wiped_stickers' },
};
const REPOST_MS = 2 * 60 * 1000; // the message can be brought down again after 2 minutes

const messageLink = (guild, post) =>
  `https://discord.com/channels/${guild}/${post.channel}/${post.message}`;

/**
 * /fire on its own posts the game's message here (moving it down the channel, as it gets
 * buried), for anyone in the game's channel (owner, 2026-12-14). Starting it, or moving it to
 * another channel, is for R5s and Stewards; elsewhere, players are pointed to its channel.
 * action:album shows the player's album, action:profile their card; action:wipe… (Stewards) asks before wiping a part.
 */
export async function handleLanternCommand(ctx) {
  const { res, interaction, options, member, botToken } = ctx;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const action = options?.find((o) => o.name === 'action')?.value || 'post';
  const uid = resolveUserId(interaction);
  const name = resolveActorName(interaction, 'WLO');
  const site = origin(ctx);
  try {
    if (action === 'theme') {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.theme_denied'));
      return privately(res, themeChoice(await readTheme()));
    }
    if (action === 'sparks') {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.round_denied'));
      if (!stewardToolsOn()) return sendEphemeralMessage(res, say('bot_lantern.steward_tools_off'));
      const waitUntil = getWaitUntil();
      const post = await readPost();
      if (!post?.message) return sendEphemeralMessage(res, say('bot_lantern.round_no_post'));
      const theme = (await readTheme()).id;
      if (!waitUntil) return sendEphemeralMessage(res, say('bot_lantern.round_busy'));
      // Discord is answered first (2026-12-24: the round was started before the answer, its
      // message moved and its first picture drawn, so a slow start showed "did not respond"
      // though the round began), then told how it went
      const { application_id: app, token } = interaction;
      const words = { ok: say('bot_lantern.round_started'), busy: say('bot_lantern.round_busy') };
      waitUntil(
        (async () => {
          const round = await startRound({
            post,
            site,
            theme,
            force: true,
            move: () => moveForRound(site),
          }).catch((err) => {
            console.error('Lantern: the round was not started:', err.message);
            return null;
          });
          await fetch(`${API}/webhooks/${app}/${token}/messages/@original`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content: round ? words.ok : words.busy }),
            signal: AbortSignal.timeout(5000),
          }).catch((err) => console.error('Lantern: Discord could not be answered:', err.message));
          if (round) await runRound(round, { restore: (drawn) => roundOver(site, { drawn }) });
        })(),
      );
      return res.status(200).json({
        type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
        data: { flags: 64 },
      });
    }
    if (action.startsWith('event-')) {
      // An event now (owner, 2026-12-18), as the spark round: Stewards only, on any site
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.event_denied'));
      const kind = action.slice('event-'.length);
      // A trial (an event the dice don't bring yet: no rewards, no alert) needs no
      // LANTERN_STEWARD_TOOLS (owner, 2026-12-27: its choice is shown, so it must work); the
      // rest, and ending an event, do
      // On hold (owner, 2026-12-27): not started from here, tools on or off
      if (EVENT_HOLD.includes(kind))
        return sendEphemeralMessage(res, say('bot_lantern.event_hold'));
      const trial = EVENT_KINDS.includes(kind) && !EVENT_POOL.includes(kind);
      if (!trial && !stewardToolsOn())
        return sendEphemeralMessage(res, say('bot_lantern.steward_tools_off'));
      const { result } = await stewardEvent(kind);
      if (result === 'started') await afterAnswer(() => bumpPost(site));
      else if (result === 'ended') await afterAnswer(() => refreshPost(site));
      return sendEphemeralMessage(
        res,
        say(result === 'round' ? 'bot_lantern.round_busy' : `bot_lantern.event_${result}`),
      );
    }
    if (action.startsWith('wipe')) {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.wipe_denied'));
      if (!stewardToolsOn()) return sendEphemeralMessage(res, say('bot_lantern.steward_tools_off'));
      const part = action === 'wipe' ? 'all' : action.slice('wipe-'.length);
      const keys = WIPE_KEYS[part];
      if (!keys) return sendEphemeralMessage(res, say('bot_lantern.failed'));
      return privately(res, {
        content: say(`bot_lantern.${keys.ask}`),
        components: [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 4,
                custom_id: `lantern:wipe:${part}`,
                label: say(`bot_lantern.${keys.btn}`),
                emoji: { name: '🧹' },
              },
            ],
          },
        ],
      });
    }
    // The game's channel: the one its message is in (Stewards may use /fire anywhere)
    const post = await readPost();
    const here = interaction.channel_id;
    const steward = isSteward(uid);
    const elsewhere = Boolean(post?.channel) && post.channel !== here;
    const pointThere = () =>
      sendEphemeralMessage(
        res,
        say('bot_lantern.use_channel_fire', { channel: `<#${post.channel}>` }),
      );
    if (action === 'shop') {
      if (elsewhere && !steward) return pointThere();
      await count(uid, 'shop');
      return privately(res, await shopView(uid));
    }
    if (action === 'album' || action === 'profile') {
      if (elsewhere && !steward) return pointThere();
      await count(uid, 'album');
      if (action === 'profile') return await showProfile(ctx, { uid, name, site });
      return await showAlbum(ctx, { uid, name, site });
    }
    // Posting: anyone in the game's channel; starting it, or moving it: R5s and Stewards
    if (!post?.channel || elsewhere) {
      const c = steward
        ? { isR5: true }
        : await resolveMemberAllianceContext({
            guildId: interaction.guild_id,
            member,
            alliances: {},
            botToken,
          });
      if (!c.isR5 && !c.isGuildAdmin) {
        return elsewhere
          ? pointThere()
          : sendEphemeralMessage(res, say('bot_lantern.post_first_denied_fire'));
      }
    } else if ((post.at && Date.now() - post.at < REPOST_MS) || (await roundRunning())) {
      // (or a spark round is being drawn into it: moving it then took the round's buttons
      // away for the rest of the round)
      // Just posted: point to it rather than move it again
      return sendEphemeralMessage(
        res,
        say('bot_lantern.post_recent', { link: messageLink(interaction.guild_id, post) }),
      );
    }
    return await postHere(ctx, site);
  } catch (err) {
    console.error('Lantern:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

/** A Steward confirmed a wipe (`part`: api/_lantern.js wipe); the message shows the beacon. */
/** The theme picker (Stewards): Automatic, Classic, Christmas, New Year; the current one green. */
function themeChoice(theme, done = false) {
  const named = say(`bot_lantern.theme_${theme.id}`);
  return {
    content: [
      done
        ? say('bot_lantern.theme_set', { theme: named })
        : say('bot_lantern.theme_now', { theme: named }),
      theme.mode === 'auto'
        ? say('bot_lantern.theme_auto_note2')
        : say('bot_lantern.theme_fixed_note'),
    ].join('\n'),
    components: [
      {
        type: 1,
        components: THEME_MODES.map((mode) => ({
          type: 2,
          style: mode === theme.mode ? 3 : 2,
          custom_id: `lantern:theme:${mode}`,
          label: say(`bot_lantern.theme_${mode}`),
          emoji: {
            name: { auto: '📅', classic: '🔥', courtyard: '🏰', christmas: '🎄', newyear: '🎆' }[
              mode
            ],
          },
        })),
      },
    ],
  };
}

/** A Steward picks the theme: saved, the game's message redrawn, the picker shows it. */
async function doTheme(ctx, { uid, site, mode }) {
  if (!isSteward(uid)) return sendEphemeralMessage(ctx.res, say('bot_lantern.theme_denied'));
  if (!THEME_MODES.includes(mode)) return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  await saveTheme(mode);
  console.log(`Lantern: theme set to ${mode} by a Steward`);
  await afterAnswer(() => refreshPost(site));
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: themeChoice(await readTheme(), true),
  });
}

async function doWipe(ctx, { uid, site, part }) {
  if (!isSteward(uid)) return sendEphemeralMessage(ctx.res, say('bot_lantern.wipe_denied'));
  if (!stewardToolsOn()) return sendEphemeralMessage(ctx.res, say('bot_lantern.steward_tools_off'));
  const known = WIPE_KEYS[part] ? part : 'all';
  const players = await wipe({ part: known });
  console.log(`Lantern: ${known} wiped by a Steward (${players} players)`);
  await afterAnswer(() => refreshPost(site));
  // The question is replaced by the answer, so the button can't be pressed twice
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: { content: say(`bot_lantern.${WIPE_KEYS[known].done}`, { players }), components: [] },
  });
}

// --- The spark round (api/_lantern_round.js, step S2) ---

/** After a stoke: maybe a round, in the game's message. Errors are logged. */
export async function sparksAfterStoke(site) {
  try {
    const [post, theme] = await Promise.all([readPost(), readTheme()]);
    const round = await startRound({
      post,
      site,
      theme: theme.id,
      move: () => moveForRound(site),
    });
    if (round) await runRound(round, { restore: (drawn) => roundOver(site, { drawn }) });
  } catch (err) {
    console.error('Spark round:', err.message);
  }
}

/**
 * A lantern's button in a round (lantern:catch:<round>:<col>): no reply (owner); what it
 * caught is in the summary each presser gets at the end, through this press's token.
 */
async function doCatch(ctx, { uid, name, customId }) {
  const [, , roundId, col] = customId.split(':');
  const { application_id: app, token } = ctx.interaction;
  const out = await catchSpark({
    roundId,
    col: Number(col),
    uid,
    name,
    at: discordPressAt(ctx.interaction.id),
    where: 'discord',
    reply: { lang: language(), app, token },
  });
  if (out?.result === 'caught') await count(uid, 'catch');
  return ctx.res.status(200).json({ type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE });
}

/** Posts the game's message in this channel and removes the old one. */
async function postHere(ctx, site) {
  const { application_id: app, token, channel_id: channel } = ctx.interaction;
  const waitUntil = app && token ? getWaitUntil() : null;
  if (!waitUntil) {
    const out = await postAnew(channel, site);
    return sendEphemeralMessage(
      ctx.res,
      say(out.ok ? 'bot_lantern.posted_here' : 'bot_lantern.post_failed'),
    );
  }
  // Discord is answered first (2026-12-23: posting, saving and removing the old message all
  // came before the answer, and Discord waits 3 seconds), then told how it went
  const words = { ok: say('bot_lantern.posted_here'), failed: say('bot_lantern.post_failed') };
  waitUntil(
    (async () => {
      const out = await postAnew(channel, site).catch((err) => {
        console.error('Lantern: not posted:', err.message);
        return { ok: false };
      });
      await fetch(`${API}/webhooks/${app}/${token}/messages/@original`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: out.ok ? words.ok : words.failed }),
        signal: AbortSignal.timeout(5000),
      }).catch((err) => console.error('Lantern: Discord could not be answered:', err.message));
    })(),
  );
  return ctx.res.status(200).json({
    type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
    data: { flags: 64 },
  });
}

/**
 * The game's message posted anew at the bottom of `channel`, the old one removed. Returns
 * { ok, message }.
 */
async function postAnew(channel, site, env = process.env) {
  // One at a time (2026-12-24: two together both read the same old message, and the loser's
  // new one was never recorded or removed: a second game message, never redrawn)
  const moving = `${lanternPrefix(env)}post:moving`;
  const [free] = await store([['SET', moving, '1', 'NX', 'PX', '8000']], { env });
  if (free !== 'OK') return { ok: false, busy: true };
  try {
    return await postAnewNow(channel, site, env);
  } finally {
    await store([['DEL', moving]], { env }).catch(() => {});
  }
}

async function postAnewNow(channel, site, env) {
  const auth = { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` };
  const now = Date.now();
  const [{ raw, beacon, hearth }, theme] = await Promise.all([
    readBeacon({ env }),
    readTheme({ env, now }),
  ]);
  await artReady(beacon, now, site, theme.id, env);
  const sent = await sendMessage(channel, gameMessage(beacon, now, site, theme.id, hearth));
  if (!sent.ok) return { ok: false };
  const message = (await sent.json()).id;
  // (fresh: an old place remembered here would leave the real old message in the channel)
  const old = await readPost({ env, fresh: true });
  await savePost({ channel, message, at: Date.now() }, { env });
  await saveShown(shownAs(beacon, now, theme.id), { env });
  if (old?.channel && old?.message && old.message !== message) {
    await fetch(`${API}/channels/${old.channel}/messages/${old.message}`, {
      method: 'DELETE',
      headers: auth,
      signal: AbortSignal.timeout(3000),
    }).catch(() => null);
  }
  // A claim or a stoke while it was being posted was drawn into the old message, and the new
  // one kept its Claim button until the next check, up to a minute (2026-12-29)
  const after = await readBeacon({ env }).catch(() => null);
  if (after && after.raw !== raw) await refreshPost(site, env);
  getWaitUntil()?.(pictureShown({ channel, message, site, env }));
  // Not pinned (owner, 2026-12-21): it comes back down with events and spark rounds, and each
  // pin left a "pinned a message" notice in the channel
  return { ok: true, message };
}

/**
 * A message just posted has its picture (owner, 2026-12-29: "Sometimes when reposted in Discord
 * using /fire, the gif doesn't appear until refreshed"). Discord fetches it after the message is
 * up, and at times gives up and keeps it with no size (discord-api-docs issue 6694), which shows
 * nothing until the message is edited. So it is looked at behind the answer, and redrawn while
 * the picture is missing: twice at most. Never throws.
 */
const LOOK_AFTER_MS = [2500, 4000, 5000];
async function pictureShown({ channel, message, site, env }) {
  let missing = false;
  let seen = 0;
  try {
    for (const [i, wait] of LOOK_AFTER_MS.entries()) {
      await new Promise((done) => setTimeout(done, wait));
      const res = await fetch(`${API}/channels/${channel}/messages/${message}`, {
        headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
        signal: AbortSignal.timeout(3000),
      });
      // (404: posted anew since, and looked at there)
      if (!res.ok) {
        if (res.status !== 404) console.warn('Lantern: new message not looked at:', res.status);
        return;
      }
      const image = (await res.json()).embeds?.find((e) => e.image)?.image;
      // (none: a spark round has the message, with a picture of its own)
      if (!image) return;
      if (image.width && image.height) {
        // (looked at twice: Discord may take the size away again a moment later)
        if (missing) console.warn('Lantern: the picture shows after a redraw');
        if (missing || ++seen === 2) return;
        continue;
      }
      missing = true;
      const last = i === LOOK_AFTER_MS.length - 1;
      console.warn(`Lantern: new message without its picture${last ? ', given up' : ', redrawn'}`);
      if (!last) await refreshPost(site, env);
    }
  } catch (err) {
    console.warn('Lantern: new message not looked at:', err.message);
  }
}

/**
 * An event has begun (owner, 2026-12-18: "the Discord command should probably be moved to be
 * the most recent message, otherwise it can trigger without anyone realising"): the game's
 * message moves down to be the channel's newest, so the channel shows something new. Only
 * edited when it's the newest already, or while a spark round has it (a Steward's: the round restores it).
 * Returns whether it moved.
 */
export async function bumpPost(site, env = process.env) {
  if (await roundRunning({ env })) return false;
  const out = await moveDown(site, env);
  if (!out) return false;
  if (!out.moved) await refreshPost(site, env); // shown where it is
  return out.moved;
}

/**
 * The game's message moved down to be its channel's newest, unless it is already (or isn't
 * posted). Returns { moved, post } (post: where it is now), or null when there's no message.
 */
async function moveDown(site, env = process.env) {
  const post = await readPost({ env, fresh: true });
  if (!post?.channel || !post?.message) return null;
  const channel = await fetch(`${API}/channels/${post.channel}`, {
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    signal: AbortSignal.timeout(3000),
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  if (channel?.last_message_id === post.message) return { moved: false, post };
  const out = await postAnew(post.channel, site, env).catch((err) => {
    console.error('Lantern: the message could not be moved:', err.message);
    return { ok: false };
  });
  if (out.ok) return { moved: true, post: { channel: post.channel, message: out.message } };
  // Someone else is moving it this moment: where they put it (2026-12-24: the message read
  // above was given back, which they were about to remove, and a round was drawn into it)
  // (looked for until it is there, 4 s at most. 2026-12-25: one look after 1.5 s missed a
  // slow move, and gave back the old message all the same)
  if (out.busy) {
    for (let i = 0; i < 13; i++) {
      await new Promise((r) => setTimeout(r, 300));
      // (fresh: this server's memory never showed another server's move)
      const now = await readPost({ env, fresh: true }).catch(() => null);
      if (now?.message && now.message !== post.message) return { moved: false, post: now };
    }
    return { moved: false, post };
  }
  return { moved: false, post };
}

/**
 * A spark round is starting (owner, 2026-12-21: "repost the message when they start"): the
 * game's message moves down first, as for an event, so the channel shows something new and the
 * round is in sight. Returns where the message is now (moved or not), or null.
 */
export const moveForRound = (site, env = process.env) =>
  moveDown(site, env).then((out) => out?.post || null);

// --- /stickers [user] [hidden] and /fire-stats [hidden] (owner, 2026-12-16) ---

const optionOf = (options, name) => options?.find((o) => o.name === name)?.value;

/**
 * Where /stickers and /fire-stats may be used: the game's channel (Stewards anywhere), as
 * action:album. An answer pointing there when not, else null.
 */
async function channelRefusal(ctx, uid) {
  const post = await readPost();
  if (!post?.channel || post.channel === ctx.interaction.channel_id || isSteward(uid)) return null;
  return say('bot_lantern.use_channel_fire', { channel: `<#${post.channel}>` });
}

/**
 * /stickers: the presser's album, or `user`'s; privately unless `hidden` is turned off (owner:
 * "sub options for user and hidden, deciding which user to inspect, and whether the bot
 * response should be public or private"). Someone else's album, or a public one, has their
 * ◀ ▶ and Profile (lantern:view:…), which anyone presses; the presser's own private album is
 * the usual one, with Reroll, Shop and Share.
 */
export async function handleStickersCommand(ctx) {
  const { res, interaction, options } = ctx;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const uid = resolveUserId(interaction);
  const site = origin(ctx);
  try {
    const away = await channelRefusal(ctx, uid);
    if (away) return sendEphemeralMessage(res, away);
    const hidden = optionOf(options, 'hidden') !== false;
    const picked = String(optionOf(options, 'user') || uid);
    if (!/^\d{1,25}$/.test(picked)) return sendEphemeralMessage(res, say('bot_lantern.failed'));
    await count(uid, 'album');
    const mine = picked === uid;
    if (mine) {
      await saveAvatar(uid, avatarUrl(interaction)).catch(() => {});
      const name = resolveActorName(interaction, 'WLO');
      if (hidden) return await showAlbum(ctx, { uid, name, site });
      return await showAlbum(ctx, { uid, name, site }, { pub: true });
    }
    // Someone else: their name in the game if they've played, else their Discord name
    const resolved = interaction.data?.resolved || {};
    const user = resolved.users?.[picked] || {};
    const member = resolved.members?.[picked] || {};
    if (user.bot) return sendEphemeralMessage(res, say('bot_lantern.stickers_bot'));
    const p = await readPlayer(picked);
    const name =
      p.name || member.nick || user.global_name || user.username || say('bot_lantern.someone');
    await saveAvatar(
      picked,
      avatarOf({ id: picked, member, user, guild: interaction.guild_id }),
    ).catch(() => {});
    return await showAlbum(
      ctx,
      { uid: picked, name, site },
      hidden ? { view: true } : { pub: true },
    );
  } catch (err) {
    console.error('Lantern:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

const MEDALS = ['🥇', '🥈', '🥉'];

/** A leaderboard row's title: the one they chose, or their level's. */
export const boardTitle = (r) => {
  const level = titleList({ level: playerLevel(r.xp).level });
  const chosen = renamedTitle(r.title);
  const id = TITLE_IDS.has(chosen) ? chosen : level.worn;
  return titleName(id);
};

/** A leaderboard message: the top ten, with menus for the stat and the time range. */
async function statsView(stat, range) {
  const { rows } = await leaderboard(lanternPrefix(), { stat, range });
  const lines = rows.map(
    (r) =>
      `${MEDALS[r.place - 1] || `**${r.place}.**`} ${r.name.replace(/[*_~`|>\\[\]()]/g, '')} · *${boardTitle(r)}* · **${r.n}**`,
  );
  const menu = (id, list, current, label) => ({
    type: 1,
    components: [
      {
        type: 3,
        custom_id: id,
        options: list.map((value) => ({
          value,
          label: label(value),
          default: value === current,
        })),
      },
    ],
  });
  return {
    embeds: [
      {
        title: say('bot_lantern.stats_title', {
          stat: say(`bot_lantern.stat_${stat}`),
          range: say(`bot_lantern.range_${range}`),
        }),
        color: GOLD,
        description: [
          lines.length ? lines.join('\n') : say('bot_lantern.stats_empty'),
          '',
          `-# ${say(`bot_lantern.stat_${stat}_about`)}`,
        ].join('\n'),
        footer: { text: say('bot_lantern.stats_footer') },
      },
    ],
    // The other menu's choice rides in each menu's ID, so either can change on its own
    components: [
      menu(`lantern:stats:stat:${range}`, STATS, stat, (v) => say(`bot_lantern.stat_${v}`)),
      menu(`lantern:stats:range:${stat}`, RANGES, range, (v) => say(`bot_lantern.range_${v}`)),
    ],
    allowed_mentions: { parse: [] },
  };
}

/** /fire-stats: the leaderboards, for everyone unless `hidden` (stickers found, this week). */
export async function handleFireStatsCommand(ctx) {
  const { res, interaction, options } = ctx;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const uid = resolveUserId(interaction);
  try {
    const away = await channelRefusal(ctx, uid);
    if (away) return sendEphemeralMessage(res, away);
    await count(uid, 'stats');
    // Private: in their language; in the channel: English, whoever asks or changes it
    if (optionOf(options, 'hidden') === true)
      return privately(res, await statsView('stickers', 'week'));
    const view = await inLocale('en', () => statsView('stickers', 'week'));
    return res.status(200).json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: view,
    });
  } catch (err) {
    console.error('Lantern:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

/** A menu under the leaderboard (lantern:stats:stat:<range> | range:<stat>): redrawn in place. */
async function doStats(ctx) {
  const [, , which, other] = ctx.custom_id.split(':');
  const value = ctx.interaction.data?.values?.[0];
  const stat = which === 'stat' ? value : other;
  const range = which === 'range' ? value : other;
  if (!STATS.includes(stat) || !RANGES.includes(range))
    return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  // (a private one carries Discord's ephemeral flag, 64)
  const hidden = Boolean((ctx.interaction.message?.flags || 0) & 64);
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: await (hidden ? statsView(stat, range) : inLocale('en', () => statsView(stat, range))),
  });
}
