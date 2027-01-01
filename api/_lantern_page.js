// api/_lantern_page.js
// Keep the Lantern Lit on the site (docs/LANTERN-PLAN.md, step L2): the page /lantern.html, in
// the Discord Activity and on the website, through /api/dashboard (no new Vercel function).
//
//   GET  ?lantern=board&stat=&range=     a leaderboard's top ten, and the player's own place
//   GET  ?lantern=players  everyone's names and titles, to find an album by name
//   GET  ?lantern=album&stat=&range=&who=  the album of a player on that leaderboard (`who`: the
//                                        row's `key`), to look at only
//   GET  ?lantern=1[&place=1]            the beacon, the set and the player's own album and
//                                        numbers (place=1: also their place in WLO by XP), and
//                                        the spark round running now, if any (step S4b)
//   GET  ?lantern=round                  the spark round alone ({ now, round, last }: the page asks
//                                        every 2 s during a round when Ably isn't there)
//   GET  ?lantern=access                 Stewards: who may play (api/_lantern_access.js) and WLO
//                                        server's roles; POST { action: 'lantern-access', roles,
//                                        everyoneWlo } saves it (js/lantern-access.js)
//   GET  ?lantern=push                   a token to listen to the rounds' and beacon's news on Ably
//   GET  ?lantern=engagement[&days=n][&set=on|off][&hold=on|off]  Stewards: the engagement tracker's last n
//                                        days; set: resume or pause it (paused by default)
//                                        (api/_lantern_engage.js; the page sends `via`:
//                                        activity in Discord's Activity, else the website)
//   GET  ?lantern=coins[&days=7|31]  Stewards: coins earned and spent (api/_lantern_coins.js)
//   GET  ?lantern=timing[&days=7|14][&set=on|off]  Stewards: how quickly each player claims
//                                        (api/_lantern_timing.js); set: resume or pause it
//   POST { action: 'lantern-device', sub, drops, quiet, lang, path | off }   phone alerts: this device
//                                        saved or forgotten (api/_lantern_alerts.js)
//   POST { action: 'lantern-catch', round, col }   a lantern pressed in a spark round
//   POST { action: 'lantern-stoke' }     a stoke, as Discord's Stoke button
//   POST { action: 'lantern-claim', press }   a claim, as Discord's Claim button (press: how it was
//                                        pressed, for the Stewards' press timing card)
//   POST { action: 'lantern-mile', mile }   a streak milestone's reward claimed (api/_lantern_miles.js)
//   POST { action: 'lantern-stamps', stamps }   the page has told them of these new stamps
//   POST { action: 'lantern-shield' }    🛡️ against a gale (api/_lantern_events.js)
//   POST { action: 'lantern-search', spot }   a barrel searched for the oil thief (0–4)
//   POST { action: 'lantern-torch', spot }    a signal torch pressed (0–4)
//   POST { action: 'lantern-chest', guess }   a try at the sealed chest's lock ('012': a symbol a dial)
//   POST { action: 'lantern-chip' }      🪙 coins chipped in for the supply caravan
//   POST { action: 'lantern-skip' }      👋 a press to send the caravan away (no reward)
//   POST { action: 'lantern-dry' }       🪵 the damp wood dried by hand
//   POST { action: 'lantern-wish' }      🌠 a wish on the shooting star
//   POST { action: 'lantern-grab' }      🍡 the marshmallow grabbed
//   POST { action: 'lantern-rocket', spot }  🎆 a colour picked for the fireworks (0-4)
//   POST { action: 'lantern-snowball', spot }  ❄️ a snowball thrown at a frost imp (0-4)
//   POST { action: 'lantern-hoard' }     🐉 gold taken from the sleeping dragon (Kek: a ride)
//   POST { action: 'lantern-cat', spot }  🐈 a guess at where the cat hides (0-3)
//   POST { action: 'lantern-cracker' }   🎉 a cracker held out, or the one held out pulled
//   POST { action: 'lantern-swap', spot }  🎁 a gift put in the pile, `spot` its wrapping (0-3)
//   POST { action: 'lantern-shadow', spot }  👤 a guess at whose shadow it is (0-3)
//   POST { action: 'lantern-practice', what, note, … }  🎓 a step of the page's practice fire: worked
//                                        out from what's sent, nothing read or kept (api/_lantern_practice.js)
//   POST { action: 'lantern-rider', name, n }   Stewards: which player rides it (GET ?lantern=rider lists them)
//   POST { action: 'lantern-kindling' }  🔥 dry kindling bought for the damp wood
//   POST { action: 'lantern-give', upgrade, amount }   coins to a Hearth upgrade (step S4a)
//   POST { action: 'lantern-buy', booster }   an Ember Market booster
//   POST { action: 'lantern-flame', flame, shape }   stoke in a flame colour ('' = gold), bought first if new
//                                        (shape: the fire shape it was chosen for, if any)
//   POST { action: 'lantern-shape', shape }   stoke in a fire shape ('' = the brazier's own fire), bought
//                                        first if it's the trader's this week
//   POST { action: 'lantern-starmatch', on }  "match my flame colour" for Starfire, on or off
//   POST { action: 'lantern-trial', value }   Stewards: stoke in a fire shape not in the game yet ('' = off)
//   POST { action: 'lantern-ember', ember }   an ember style ('' = sparks), bought first if new
//   POST { action: 'lantern-embermatch', on } "match my flame" for their ember style, on or off
//   POST { action: 'lantern-achshiny', achievement }   an achievement's Shiny bought (held ones with one)
//   POST { action: 'lantern-look', kind, look }   show a frame or album cover ('' = plain), bought first if new
//   POST { action: 'lantern-goal', amount }   coins to the Wandering Trader's weekly goal
//   POST { action: 'lantern-title', title }   wear a title, buying it first if it's for sale ('' = their level's)
//   POST { action: 'lantern-reroll', sticker, shiny }   a spare copy rerolled (Shiny: the
//                                        Shiny copy, for a Shiny)
//   POST { action: 'lantern-burn', sticker, shiny }   a spare copy burned for coins
//   POST { action: 'lantern-merge', rarity, shiny, first }   spare copies of a rarity merged into
//                                        a random sticker of the next (first: taken from first)
//   POST { action: 'lantern-alt', sticker }   a sticker's alt art unlocked (spares and coins)
//   POST { action: 'lantern-altshow', sticker, shown }   which picture the album shows
//   POST { action: 'lantern-theme', value }   a Steward picks the theme (auto, classic, christmas,
//                                        newyear), for the page and the Discord message alike
//   POST { action: 'lantern-sign', looks, sign }   Stewards: a sign over looks that aren't
//                                        finished ('lava/white'), or theirs taken down ('')
//   POST { action: 'lantern-pool', what, on }   Stewards: an event, a group of them, 'seasonal' or
//                                        'split' switched on or off for the dice (api/_lantern_pool.js)
//   POST { action: 'lantern-rarity' }   Stewards: today's rarities worked out again now, from
//                                        Steward Tools' Sticker art (owner, 2026-12-23); answers
//                                        only { players, unlinked (names), at }
//   POST { action: 'lantern-test', what, value }   the test panel (step L3): Stewards, only
//                                        while LANTERN_STEWARD_TOOLS is 'on'; on the live site
//                                        only rounds, events and wipes (api/_lantern.js testMode)
//
// Whoever plays first each day also has the albums copied to the Gist (after the answer).
//
// Who may play: Stewards, WLO members signed in (the alliance in their login pass, read before
// the Gist so the page's checks stay cheap) and those holding a role Stewards chose on WLO's
// server (api/_lantern_access.js). The player is their Discord account, so the
// page and Discord share one album and one XP (and everyone shares the beacon's cooldown). After a stoke or claim, the
// game's message in Discord is brought up to date too (after the answer where Vercel allows).

import { createHmac } from 'node:crypto';
import {
  cracker,
  swap,
  chipIn,
  dry,
  kindling,
  wish,
  grab,
  rocket,
  snowball,
  hoard,
  guess,
  settleEvents,
  shadow,
  unsettled,
  PAID_AFTER,
  search,
  torch,
  chest,
  shield,
  skipCaravan,
  stewardEvent,
  testEvent,
} from './_lantern_events.js';
import { isRider, readRider, riderChoices, saveRider } from './_lantern_rider.js';
import {
  claimNotice,
  eventNotice,
  mileNotice,
  pageTime,
  stokeNotice,
  waitNotice,
} from './_lantern_notice.js';
import { claimMile, milesView } from './_lantern_miles.js';
import { announceBurn, announceMerge } from './_lantern_announce.js';
import {
  beaconView,
  claim,
  currentStickers,
  lanternPrefix,
  lanternReady,
  readBeacon,
  playerOf,
  ownAvatar,
  readPlayer,
  REROLL_COST,
  rerollOn,
  BURN_VALUE,
  ALT_COST,
  reroll,
  burn,
  merge,
  MERGE_NEED,
  MERGE_UP,
  unlockAlt,
  showAlt,
  stoke,
  whoNote,
  followDrop,
  readDropHold,
  saveDropHold,
  testMode,
  LIVE_TESTS,
  testChange,
  xpPlace,
  changeBeacon,
  readTheme,
  readPost,
  saveTheme,
  THEME_MODES,
  PAID_FIGURES,
  ownsFigure,
  VILLAGERS,
  TOWNSFOLK,
  chooseVillager,
} from './_lantern.js';
import { LANTERN_SET } from './_lantern_stickers.js';
import {
  BELLOWS_STEP,
  BOOSTERS,
  GIFTS,
  HEARTH,
  HEARTH_MAX,
  LUCKY_STEP,
  RESERVE_STEP,
  FAVOUR,
  FAVOUR_HOURS,
  buyBooster,
  giveToGoal,
  giveToHearth,
  hearthLevel,
  readHearth,
} from './_lantern_shop.js';

const UPGRADE_STEP = { bellows: BELLOWS_STEP, reserve: RESERVE_STEP, lucky: LUCKY_STEP };

/**
 * The shop as the page shows it: the Hearth's progress, the boosters, the reroll prices, and
 * the Wandering Trader (the fire shape and title of the week, and the alliance's weekly goal).
 */
const shopView = (given, goal, me, now) => ({
  hearth: HEARTH.map((u) => ({
    id: u.id,
    given: given[u.id] || 0,
    step: UPGRADE_STEP[u.id],
    ...hearthLevel(given[u.id]),
  })),
  max: HEARTH_MAX,
  gifts: GIFTS,
  boosters: BOOSTERS.map(({ id, mult, hours, cost }) => ({ id, mult, hours, cost })),
  rerollCost: rerollOn() ? REROLL_COST : null,
  burnValue: BURN_VALUE,
  merge: { need: MERGE_NEED, up: MERGE_UP },
  altCost: ALT_COST,
  trader: {
    shape: shapeOffer(me, now),
    // (the shape's own frame and book, 2026-12-28)
    looks: lookOffers(me, now),
    title: {
      id: traderTitle(now),
      name: say(titleKey(traderTitle(now))),
      cost: TRADER_COST,
      owned: (me.titles || []).includes(traderTitle(now)),
    },
    goal: { ...goal, favour: FAVOUR, hours: FAVOUR_HOURS },
  },
});
import { getWaitUntil } from './_after_response.js';
import { practiceOnPage } from './_lantern_practice.js';
import {
  boardTitle,
  bumpPost,
  countMileClaim,
  moveForRound,
  refreshPost,
  roundOver,
  sparksAfterStoke,
  tellWinners,
  clearDropReply,
} from './_bot_lantern.js';
import {
  catchSpark,
  lastRound,
  roundForPage,
  roundRunning,
  runRound,
  startRound,
} from './_lantern_round.js';
import {
  boardToken,
  lanternChannel,
  pushClientId,
  pushConfig,
  pushKeyInfo,
} from './_board_push.js';
import { PAGE_RANGES, STATS, everyone, leaderboard } from './_lantern_stats.js';
import { pagePressAt } from './_press_stamp.js';
import { pageWhere, readRaces } from './_lantern_races.js';
import { readResults } from './_lantern_results.js';
import { engagement, readDropLog, setTracking, track, viaOf } from './_lantern_engage.js';
import { readCoins } from './_lantern_coins.js';
import { noteClaim, noteStoke, readTiming, setRecording } from './_lantern_timing.js';
import { listWloRoles, mayPlayWith, readAccess, saveAccess, MAX_ROLES } from './_lantern_access.js';
import { say } from './_messages.js';
import { deviceStatus, forgetDevice, saveDevice } from './_lantern_alerts.js';
import { vapidConfig } from './_web_push.js';
import {
  TRADER_COST,
  achievementList,
  buyShinyAchievement,
  chooseTitle,
  titleKey,
  titleList,
  traderTitle,
} from './_lantern_titles.js';
import {
  FLAMES,
  chooseFlame,
  chooseShape,
  flameList,
  setStarMatch,
  setTrial,
  shapesToCome,
  shapeList,
  shapeOffer,
  signBoard,
  withSigns,
} from './_lantern_flames.js';
import { readDay, stampBook, stampCounts, takeStamps } from './_lantern_stamps.js';
import { poolView, readPool, savePool } from './_lantern_pool.js';
import { chooseEmber, emberList, setEmberMatch } from './_lantern_embers.js';
import { LOOK_KINDS, chooseLook, lookList, lookOffers } from './_lantern_looks.js';

/** The shop's flame colours for the page: each with its price and its embers' colours. */
function flamesView(me, steward = false) {
  const { list, worn, dark, star, look } = flameList(me, { steward });
  return {
    worn,
    // Black and Starfire burn over the colour worn (switches); `look` is what they make
    dark,
    star,
    look,
    // The fire shapes they own, and the one worn
    shapes: shapeList(me),
    list: list.map((f) => ({ ...f, ember: FLAMES.find((x) => x.id === f.id)?.ember || null })),
  };
}

/** The shop's Titles for the page: each with its name in the player's language. */
function titlesView(me) {
  const { list, chosen } = titleList(me);
  return {
    chosen,
    list: list.map((x) => ({ ...x, name: say(titleKey(x.id)) })),
  };
}

export function isLanternRequest(req) {
  return (
    (req.method === 'GET' && Boolean(req.query?.lantern)) ||
    (req.method === 'POST' && String(req.body?.action || '').startsWith('lantern-'))
  );
}

/**
 * Whether this login may play: a Steward's, a WLO member's (unless Stewards turned that off), or
 * one holding a role the Stewards chose on WLO's server (api/_lantern_access.js). The settings
 * come from the store's one-minute memory; if the store can't be read, the defaults.
 */
export async function mayPlay(session, steward, { env = process.env } = {}) {
  if (steward) return true;
  if (!session) return false;
  const access = await readAccess({ env }).catch((err) => {
    console.warn('Lantern access not read:', err.message);
    return null;
  });
  return mayPlayWith(session, false, access);
}

async function view(
  uid,
  { test = false, place = false, name = '', steward = false, viewer = null, settle = null } = {},
  now = Date.now(),
) {
  // The place in WLO reads every player, so only when asked (the page's first look, and
  // after the player's own stokes and claims), not on its 30-second checks
  let [{ beacon }, me, stickers, standing, theme, hearth, round, pool, counts] = await Promise.all([
    readBeacon(),
    viewer || readPlayer(uid),
    currentStickers(),
    place && !viewer ? xpPlace(uid) : null,
    readTheme({ now }),
    readHearth({ goal: true, now }),
    roundForPage({ now }),
    // (a Steward's card alone: without it, the card has no event switches)
    steward
      ? readPool().catch((err) => console.error('Lantern: the event switches:', err.message))
      : null,
    // How many have each stamp: as seldom as the place
    place || viewer
      ? stampCounts().catch((err) => console.error('Lantern: the stamps:', err.message))
      : null,
  ]);
  // An event whose time is up but not yet paid: now, not at the next check (up to 5 minutes)
  if (settle && PAID_AFTER.includes(beacon.event?.kind) && unsettled(beacon, now)) {
    await settle().catch((err) => console.error('Lantern: the event was not paid:', err.message));
    [{ beacon }, me] = await Promise.all([readBeacon(), viewer || readPlayer(uid)]);
  }
  // The dragon's rider has a button of their own (one more store command, only while it sleeps)
  const seen = beaconView(beacon, uid, now);
  if (seen.event?.kind === 'dragon' && seen.event.on && !seen.event.rode && !viewer)
    seen.event.ride = isRider(await readRider().catch(() => ''), uid);
  return {
    now,
    set: LANTERN_SET,
    // Rank is the sticker's type; rarity is today's, from might (api/_lantern_rarity.js)
    // `guest`: another alliance's tag, for a guest player (on their own pages); 'afar' for a
    // guest from another server (their server and alliance aren't shown); 'extras' for a
    // sticker that isn't a player ("Odds & ends", no rank); 'heroes' for one of the game's heroes
    stickers: stickers.map(
      ({
        id,
        name,
        rank,
        rarity,
        image,
        alliance,
        server,
        shinyFx,
        shinyBase,
        extra,
        hero,
        era,
        fire,
        raw,
        alt,
        tool,
        edited,
      }) => ({
        id,
        name,
        rank,
        rarity,
        image: image !== false,
        ...(shinyFx ? { shinyFx: true } : {}),
        // A Shiny copy's own still picture (when it was sent: its address carries it)
        ...(shinyBase ? { shinyBase } : {}),
        ...(alt ? { alt: true } : {}),
        ...(raw === false ? { raw: false } : {}),
        // Made by the New stickers card: Stewards only (Sticker art's badge and filter)
        ...(tool && steward ? { tool: true } : {}),
        // Edited from Steward Tools (its last edit, to undo): Stewards only
        ...(edited && steward ? { edited } : {}),
        // ('era1', 'era2': from that era of the game, owner 2026-12-26)
        ...(hero
          ? { guest: 'heroes' }
          : [1, 2].includes(Number(era))
            ? { guest: `era${Number(era)}` }
            : fire
              ? { guest: 'fire' }
              : extra
                ? { guest: 'extras' }
                : server
                  ? { guest: 'afar' }
                  : alliance && alliance !== LANTERN_SET.alliance
                    ? { guest: alliance }
                    : {}),
      }),
    ),
    beacon: seen,
    // The theme (Classic, Christmas, New Year): by the site's season dates unless a Steward
    // chose one; Stewards get the picker
    theme: {
      ...theme,
      ...(steward ? { canSet: true, tries: shapesToCome(), board: signBoard(beacon) } : {}),
    },
    // Which events may come by chance (Stewards switch them: api/_lantern_pool.js)
    ...(pool ? { pool: poolView(pool) } : {}),
    // The profile card (step R3): their name, the title their level earns, and their numbers
    // (and since 2026-12-18 the title they wear, chosen or their level's, named in their
    // language, and every title with what it takes: the shop's Titles)
    me: {
      ...me,
      name,
      title: titleList(me).worn,
      titleName: say(titleKey(titleList(me).worn)),
      ...(standing ? { place: standing } : {}),
    },
    // The streak's milestones, and where they stand (api/_lantern_miles.js)
    miles: milesView(beacon, me, now),
    // The stamp book (api/_lantern_stamps.js), each stamp named in the player's language
    stamps: stampBook(me.stamps, now, viewer ? null : me.stampsTold).map((y) => ({
      ...y,
      stamps: y.stamps.map((s) => ({ ...s, name: say(`bot_lantern.stamp_${s.kind}`) })),
    })),
    ...(counts ? { stampCounts: counts } : {}),
    titles: titlesView(me),
    // The achievements (api/_lantern_titles.js achievementList): one for each level title, held
    // from its level, and the earned titles' (with how far along), named in the player's language
    achievements: achievementList(me).map((a) => ({ ...a, name: say(titleKey(a.id)) })),
    flames: flamesView(me, steward),
    // Ember styles (api/_lantern_embers.js): each with its price, the one worn, the switch
    embers: emberList(me),
    // The one of the townsfolk who stands for them at the fire (0: chosen for them), of how many
    villager: {
      worn: me.villager || 0,
      count: VILLAGERS,
      people: TOWNSFOLK,
      // Those for coins, by number: { cost, owned }
      paid: Object.fromEntries(
        Object.entries(PAID_FIGURES).map(([n, f]) => [
          n,
          { cost: f.cost, owned: ownsFigure(me.figures, n) },
        ]),
      ),
    },
    // Frames and album covers (api/_lantern_looks.js): each kind's list and the one worn
    looks: Object.fromEntries(LOOK_KINDS.map((k) => [k, lookList(me, k)])),
    // Coins' uses (steps S3, S4a): the Hearth, the Ember Market and rerolls
    shop: shopView(hearth.given, hearth.goal, me, now),
    // The spark round running now (step S4b): the page draws it from the seed; `push`: the
    // page can hear its news through Ably (else it asks every 2 s while one runs)
    round,
    push: !viewer && Boolean(pushConfig()),
    // Phone alerts (api/_lantern_alerts.js): the key a device subscribes with (null: off)
    devicePush: (!viewer && vapidConfig()?.publicKey) || null,
    ...(test ? { test } : {}),
  };
}

const siteOf = (req) =>
  `https://${String(req.headers?.host || '').replace(/[^a-z0-9.:-]/gi, '') || 'la-s78.app'}`;

/**
 * The Discord message after a change from the page (errors are logged there). `sparks`: after
 * a stoke, now and then a spark round (step S4b), as after a stoke in Discord; only where
 * Vercel keeps the function running after the answer (the round takes 30 s).
 */
async function refreshDiscord(
  req,
  { sparks = false, winners = null, presser = '', drop = null, claimed = 0 } = {},
) {
  const site = siteOf(req);
  const waitUntil = getWaitUntil();
  const edit = refreshPost(site).catch(() => null);
  // A sticker that fell: told to the other open pages once Discord has the message
  // (drop: { drop, from, held }; its timing logged too, followDrop)
  const shown = drop?.drop ? followDrop({ edit, ...drop }) : null;
  // (claimed: when the sticker just claimed fell; its stoker's private Claim button goes too)
  const cleared = claimed ? clearDropReply(claimed) : null;
  if (waitUntil) {
    waitUntil(
      Promise.all([
        (async () => {
          await edit;
          if (sparks) await sparksAfterStoke(site);
          // An event solved here: its other finders told privately in Discord
          if (winners) await tellWinners(winners, { site, presser });
        })(),
        shown,
        cleared,
      ]),
    );
  } else await Promise.all([edit, shown, cleared]);
}

/** A leaderboard's top ten and the player's own place: names and titles only, never IDs. */
async function boardView({ stat, range, uid }) {
  const env = process.env;
  const { rows, mine, week } = await leaderboard(lanternPrefix(), { stat, range, uid });
  const row = (r) => ({
    name: r.name,
    title: boardTitle(r),
    n: r.n,
    place: r.place,
    // (what the page asks for their album with; none for the view-only player)
    ...(!uid ? {} : r.uid === String(uid) ? { me: true } : { key: albumKey(r.uid, env) }),
  });
  return { rows: rows.map(row), mine: mine && row(mine), ...(week ? { week } : {}) };
}

/** Everyone's names and titles, to find a player's album by name: `key`s as on a leaderboard. */
async function playersView(uid) {
  const env = process.env;
  return (await everyone(lanternPrefix())).map((p) => ({
    name: p.name,
    title: boardTitle(p),
    ...(p.uid === String(uid) ? { me: true } : { key: albumKey(p.uid, env) }),
  }));
}

/**
 * A player's album as others may see it (owner, 2026-12-31; as Discord's /stickers): their name,
 * picture, title, numbers, stickers, and the book, frame and flame they wear. Never their coins
 * or an ID: the page names them by `key`, a hash only this server can match to a leaderboard's
 * players, or to everyone's when they were searched for (no `stat`). Null when they're not there.
 */
const albumSecret = (env) =>
  env.PORTAL_HMAC_SECRET || env.DISCORD_BOT_TOKEN || (env.VERCEL ? '' : 'local');
function albumKey(uid, env = process.env) {
  const secret = albumSecret(env);
  if (!secret) return '';
  return createHmac('sha256', secret).update(`lantern-album:${uid}`).digest('hex').slice(0, 20);
}
async function albumView({ stat, range, uid, who }) {
  if (!/^[0-9a-f]{20}$/.test(String(who || ''))) return null;
  let among;
  if (stat) {
    const { rows, mine } = await leaderboard(lanternPrefix(), { stat, range, uid });
    among = [...rows, ...(mine ? [mine] : [])];
  } else among = await everyone(lanternPrefix());
  const row = among.find((r) => albumKey(r.uid) === who);
  if (!row) return null;
  const p = await readPlayer(row.uid);
  const { worn, look, dark, star } = flameList(p);
  const shapes = shapeList(p);
  return {
    key: who,
    name: p.name || row.name,
    avatar: ownAvatar(p.avatar, row.uid) ? p.avatar : '',
    titleName: say(titleKey(titleList(p).worn)),
    level: p.level,
    stokes: p.stokes,
    relights: p.relights,
    stickers: p.stickers,
    looks: Object.fromEntries(LOOK_KINDS.map((k) => [k, { worn: lookList(p, k).worn }])),
    flames: {
      worn,
      look,
      dark: { on: Boolean(dark?.on) },
      star: { on: Boolean(star?.on) },
      shapes: { worn: shapes.worn, own: shapes.own },
    },
  };
}

/**
 * The page and its leaderboards for the view-only player (api/_live_viewer.js, which decides
 * who that is): the live fire with a made-up record. Reads only: nothing here may write to the
 * store, count a visit or tell Discord. Anything but these two answers is refused.
 */
export async function lanternViewerPage(req, res, { uid, name, record }) {
  const what = req.method === 'GET' ? req.query?.lantern : '';
  if (!['1', 'board'].includes(what))
    return res.status(403).json({ error: say('api_lantern.wlo_only'), code: 'view_only' });
  if (!lanternReady())
    return res.status(503).json({ error: say('api_lantern.not_ready'), code: 'not_ready' });
  try {
    if (what === '1')
      return res.status(200).json(await view(uid, { name, viewer: playerOf(record) }));
    const { stat, range } = req.query;
    if (!STATS.includes(stat) || !PAGE_RANGES.includes(range))
      return res.status(400).json({ error: say('api_lantern.unknown') });
    return res.status(200).json({ board: await boardView({ stat, range, uid: '' }) });
  } catch (err) {
    console.error('Lantern view-only page failed:', err.message);
    return res.status(503).json({ error: say('api_lantern.failed'), code: 'failed' });
  }
}

export async function lanternPage(req, res, { session, steward }) {
  // Turning this device's alerts off is for anyone signed in, also one who may no longer
  // play (2026-12-23: it sat behind the check below, so they couldn't stop them). Their own
  // devices only (forgetDevice checks the owner).
  if (req.method === 'POST' && req.body?.action === 'lantern-device' && req.body.off) {
    if (lanternReady())
      await forgetDevice(lanternPrefix(), session.uid, req.body.sub?.endpoint).catch(() => {});
    return res.status(200).json({ device: null });
  }
  if (!(await mayPlay(session, steward))) {
    return res.status(403).json({ error: say('api_lantern.wlo_only'), code: 'not_wlo' });
  }
  if (!lanternReady()) {
    return res.status(503).json({ error: say('api_lantern.not_ready'), code: 'not_ready' });
  }
  const uid = session.uid;
  const name = String(session.name || '').slice(0, 60) || 'Someone';
  const test = testMode(Boolean(steward));
  const answer = async (extra = {}, place = false, more = {}) =>
    res
      .status(200)
      .json({ ...extra, ...(await view(uid, { test, place, name, steward, ...more })) });
  // The engagement tracker (api/_lantern_engage.js): the website or the Activity, as the page
  // says; never waits for or fails the game
  const via = viaOf(req.method === 'GET' ? req.query?.via : req.body?.via);
  const count = (event, more = {}) =>
    track(lanternPrefix(), event, { uid, via, ...more }).catch(() => {});
  try {
    if (req.method === 'GET' && req.query?.lantern === 'round') {
      // With the last round's end (its stickers), for a page without Ably
      const [round, last] = await Promise.all([roundForPage(), lastRound()]);
      return res.status(200).json({ now: Date.now(), round, last });
    }
    if (req.method === 'GET' && req.query?.lantern === 'board') {
      // The Ranking tab: /fire-stats' top tens (api/_lantern_stats.js), and the player's own
      // place. Names and titles only: never IDs.
      const { stat, range } = req.query;
      if (!STATS.includes(stat) || !PAGE_RANGES.includes(range))
        return res.status(400).json({ error: say('api_lantern.unknown') });
      const board = await boardView({ stat, range, uid });
      await count('stats');
      return res.status(200).json({ board });
    }
    if (req.method === 'GET' && req.query?.lantern === 'players')
      return res.status(200).json({ players: await playersView(uid) });
    if (req.method === 'GET' && req.query?.lantern === 'album') {
      const { stat, range, who } = req.query;
      if (stat !== undefined && (!STATS.includes(stat) || !PAGE_RANGES.includes(range)))
        return res.status(400).json({ error: say('api_lantern.unknown') });
      const album = await albumView({ stat, range, uid, who });
      if (!album) return res.status(404).json({ error: say('api_lantern.failed'), code: 'gone' });
      await count('album');
      return res.status(200).json({ album });
    }
    if (req.method === 'GET' && req.query?.lantern === 'coins') {
      // Stewards only: coins earned and spent, for everyone together (js/coins-card.js)
      if (!steward) return res.status(403).json({ error: say('api_lantern.test_denied') });
      return res.status(200).json(await readCoins({ days: req.query?.days }));
    }
    if (req.method === 'GET' && req.query?.lantern === 'rider') {
      // Who may ride the dragon (api/_lantern_rider.js): names only, asked for when a Steward
      // opens the card
      if (!steward) return res.status(403).json({ error: say('api_lantern.pool_denied') });
      return res.status(200).json({ riders: await riderChoices() });
    }
    if (req.method === 'POST' && req.body?.action === 'lantern-rarity') {
      // Stewards only, and not one of the game's switched-off tools: it changes nothing a
      // player sees but what the daily job would set anyway. Names only: never might or IDs.
      if (!steward) return res.status(403).json({ error: say('api_lantern.test_denied') });
      const { refreshRarities } = await import('./_lantern_rarity.js');
      const done = await refreshRarities({ force: true });
      return res.status(200).json({
        rarity: done
          ? { players: Object.keys(done.might || {}).length, unlinked: done.unlinked, at: done.at }
          : null,
      });
    }
    if (req.query?.lantern === 'access' || req.body?.action === 'lantern-access') {
      // Stewards only: who may play on the website (api/_lantern_access.js, js/lantern-access.js)
      if (!steward) return res.status(403).json({ error: say('api_lantern.test_denied') });
      const listed = await listWloRoles().catch((err) => ({ error: err.message }));
      if (req.method === 'POST') {
        // Only roles WLO's server has now (or already chosen, if Discord can't list them)
        const before = await readAccess();
        const known = new Set(Array.isArray(listed) ? listed.map((r) => r.id) : before.roles);
        const asked = Array.isArray(req.body?.roles) ? req.body.roles.map(String) : [];
        if (asked.length > MAX_ROLES)
          return res.status(400).json({ error: say('api_lantern.unknown') });
        const access = await saveAccess(
          {
            roles: asked.filter((r) => known.has(r)),
            everyoneWlo: req.body?.everyoneWlo !== false,
          },
          { by: name },
        );
        return res.status(200).json({ access, roles: listed });
      }
      return res.status(200).json({ access: await readAccess(), roles: listed });
    }
    if (req.method === 'POST' && req.body?.action === 'lantern-device') {
      // Phone alerts: this device's subscription saved (refreshed on every visit), or
      // forgotten (off); `drops`: stickers too; `quiet`: its quiet hours
      // (api/_lantern_alerts.js)
      const b = req.body || {};
      if (b.off) {
        await forgetDevice(lanternPrefix(), uid, b.sub?.endpoint);
        return res.status(200).json({ device: null });
      }
      const out = await saveDevice(lanternPrefix(), uid, b.sub, {
        drops: b.drops === true,
        quiet: b.quiet,
        lang: String(b.lang || ''),
        path: String(b.path || ''),
      });
      if (out.error) return res.status(400).json({ error: say('api_lantern.push_bad') });
      return res.status(200).json({ device: { drops: out.drops } });
    }
    if (req.method === 'GET' && req.query?.lantern === 'engagement') {
      // Stewards only: the tracker's last days (js/lantern-engage.js)
      if (!steward) return res.status(403).json({ error: say('api_lantern.test_denied') });
      // &set=on|off: resume or pause it (paused by default; owner, 2026-12-19)
      if (['on', 'off'].includes(req.query?.set))
        await setTracking(lanternPrefix(), req.query.set === 'on');
      // &hold=on|off: the sticker-timing balance (revealDrop), to compare with and without
      if (['on', 'off'].includes(req.query?.hold)) await saveDropHold(req.query.hold === 'on');
      const [out, dropHold, drops, races, events] = await Promise.all([
        engagement({ prefix: lanternPrefix(), days: req.query?.days }),
        readDropHold(),
        readDropLog(lanternPrefix()), // the drop timing log (owner, 2026-12-20)
        readRaces(lanternPrefix(), { days: req.query?.days }), // how close races go
        readResults(lanternPrefix(), { days: req.query?.days }), // how each event went
      ]);
      // push: whether live updates (Ably) are on, so a missing key doesn't go unnoticed
      return res.status(200).json({
        now: Date.now(),
        ...out,
        push: Boolean(pushConfig()),
        pushKey: pushKeyInfo(),
        dropHold,
        drops,
        races,
        events,
        // Phone alerts (api/_lantern_alerts.js): on with the keys, and how many devices
        devicePush: await deviceStatus(lanternPrefix()),
      });
    }
    if (req.method === 'GET' && req.query?.lantern === 'timing') {
      // Stewards only: how quickly each player claims (js/press-timing.js)
      if (!steward) return res.status(403).json({ error: say('api_lantern.test_denied') });
      if (['on', 'off'].includes(req.query?.set))
        await setRecording(lanternPrefix(), req.query.set === 'on');
      const timing = await readTiming(lanternPrefix(), { days: req.query?.days });
      return res.status(200).json({ now: Date.now(), ...timing });
    }
    if (req.method === 'GET' && req.query?.lantern === 'push') {
      const cfg = pushConfig();
      if (!cfg) return res.status(503).json({ error: say('api_lantern.failed'), code: 'no_push' });
      const channel = lanternChannel(process.env);
      const clientId = pushClientId(cfg, uid, 'lantern');
      return res
        .status(200)
        .json({ ...boardToken(cfg, { channel, clientId, listen: true }), channel, clientId });
    }
    if (req.method === 'POST' && req.body?.action === 'lantern-catch') {
      const out = await catchSpark({
        roundId: String(req.body?.round || ''),
        col: Math.trunc(Number(req.body?.col)),
        uid,
        name,
        at: pagePressAt(req),
        where: pageWhere(req),
        page: true,
      });
      if (out.result === 'caught') await count('catch');
      const result =
        out.result === 'caught' && out.shiny
          ? {
              ...out,
              shiny: { sticker: out.shiny.sticker.id, rarity: out.shiny.rarity, xp: out.shiny.xp },
            }
          : out;
      return res.status(200).json({ now: Date.now(), result, round: await roundForPage() });
    }
    if (req.method === 'GET') {
      // The page's first look (place=1) is an open; its 30-second checks aren't counted
      if (req.query?.place) await count('open');
      const settle = async () => {
        if (await settleEvents()) await refreshDiscord(req);
      };
      return answer({}, Boolean(req.query?.place), { settle });
    }
    const action = String(req.body?.action || '');
    if (action === 'lantern-practice') {
      // Nothing of the game is touched, nor counted: the page sent all there is to know. A note
      // it made up itself can only break its own practice
      let step = null;
      try {
        step = practiceOnPage(req.body, { name });
      } catch (err) {
        console.warn('Practice on the page:', err.message);
      }
      return step
        ? res.status(200).json(step)
        : res.status(400).json({ error: say('api_lantern.unknown') });
    }
    // Their Discord picture, for the pages' live feed (only their own is passed on: ownAvatar)
    const avatar = String(req.body?.avatar || '').slice(0, 300);
    const tab = String(req.body?.tab || '').slice(0, 16);
    if (action === 'lantern-stoke') {
      const out = await stoke({
        uid,
        name,
        avatar,
        tab,
        steward: Boolean(steward),
        at: pagePressAt(req),
        where: pageWhere(req),
        via,
        day: readDay(req.body?.day),
        who: whoNote(session),
      });
      if (out.wait) {
        const notice = waitNotice(out, { time: pageTime });
        return answer({ result: { wait: out.wait, until: out.until }, notice });
      }
      await count('stoke');
      await noteStoke(lanternPrefix(), { uid });
      // (this answer tells them of the stamps it earned)
      if (out.stamps)
        await takeStamps(uid, out.stamps).catch((err) =>
          console.error('Lantern: a stamp not noted as told:', err.message),
        );
      await refreshDiscord(req, {
        sparks: true,
        winners: out.melt,
        presser: uid,
        drop: out.dropped ? { drop: out.beacon?.drop, from: via, held: out.held, uid } : null,
      });
      const { beacon: _b, daily, held: _h, ...rest } = out;
      // The daily bonus's sticker by id (the page has the set)
      const result = daily ? { ...rest, daily: { ...daily, sticker: daily.sticker.id } } : rest;
      return answer({ result, notice: stokeNotice(out, { time: pageTime, brief: true }) }, true);
    }
    const helpers = {
      'lantern-shield': () => shield({ uid, name, avatar, tab, via }),
      'lantern-search': () => search({ uid, name, avatar, tab, via, spot: req.body?.spot }),
      'lantern-torch': () => torch({ uid, name, avatar, tab, via, spot: req.body?.spot }),
      'lantern-chest': () => chest({ uid, name, avatar, tab, via, guess: req.body?.guess }),
      'lantern-chip': () => chipIn({ uid, name, avatar, tab, via }),
      'lantern-skip': () => skipCaravan({ uid, name }),
      'lantern-dry': () => dry({ uid, name, avatar, tab, via }),
      'lantern-kindling': () => kindling({ uid, name, avatar, tab, via }),
      'lantern-wish': () => wish({ uid, name, avatar, tab, via }),
      'lantern-grab': () => grab({ uid, name, avatar, tab, via }),
      'lantern-rocket': () => rocket({ uid, name, avatar, tab, via, spot: req.body?.spot }),
      'lantern-cat': () => guess({ uid, name, avatar, tab, via, spot: req.body?.spot }),
      'lantern-shadow': () => shadow({ uid, name, avatar, tab, via, spot: req.body?.spot }),
      'lantern-hoard': () => hoard({ uid, name, avatar, tab, via }),
      'lantern-cracker': () => cracker({ uid, name, avatar, tab, via }),
      'lantern-swap': () => swap({ uid, name, avatar, tab, via, spot: req.body?.spot }),
      'lantern-snowball': () => snowball({ uid, name, avatar, tab, via, spot: req.body?.spot }),
    };
    if (helpers[action]) {
      const out = await helpers[action]();
      const helped = [
        'shielded',
        'calmed',
        'caught',
        'miss',
        'chipped',
        'bought',
        'dried',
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
        'pressed',
        'wrong',
        'opened',
        'lit',
      ].includes(out?.result);
      // (sending a caravan away: Discord's message redrawn, but not counted as help)
      const skipped = ['skipped', 'sent'].includes(out?.result);
      if (helped) await count('event');
      if (helped || skipped) await refreshDiscord(req, { winners: out, presser: uid });
      const kind = action.slice('lantern-'.length);
      const notice = eventNotice(kind, out, { spot: req.body?.spot });
      return answer({ result: out || { result: 'none' }, notice }, helped || skipped);
    }
    if (action === 'lantern-claim') {
      const at = pagePressAt(req);
      const out = await claim({
        uid,
        name,
        avatar,
        tab,
        page: true,
        at,
        where: pageWhere(req),
        who: whoNote(session),
      });
      // (`early`: before the sticker was shown, or straight after a miss; not a late press)
      if (!out.early && !out.veiled)
        await (out.gone
          ? count('late', { dropAt: out.lastClaim?.dropAt })
          : count('claim', { ms: out.after, dropAt: out.dropAt }));
      const dropAt = out.gone ? out.lastClaim?.dropAt : out.dropAt;
      await noteClaim(lanternPrefix(), { uid, via, at, dropAt, press: req.body?.press });
      if (!out.gone) await refreshDiscord(req, { claimed: out.dropAt });
      const notice = claimNotice(out, { time: pageTime, brief: true });
      const result = out.gone
        ? { gone: true, lastClaim: out.lastClaim }
        : { ...out, sticker: out.sticker.id };
      // (`early` told to the page, so it says nothing: there are no words for it)
      if (out.early) return answer({ result: { ...result, early: true } });
      return answer({ result, notice }, !out.gone);
    }
    if (action === 'lantern-stamps') {
      // The page has told them of stamps they were given while away (api/_lantern_stamps.js)
      return res.status(200).json({ told: await takeStamps(uid, req.body?.stamps) });
    }
    if (action === 'lantern-mile') {
      // A streak milestone's reward (api/_lantern_miles.js); `mile`: the one the button showed
      const out = await claimMile({ uid, name, avatar, tab, id: String(req.body?.mile || '') });
      if (out.result === 'ok') await countMileClaim();
      const notice = mileNotice(out);
      const result = out.sticker ? { ...out, sticker: out.sticker.id } : out;
      return answer({ result, notice }, out.result === 'ok');
    }
    if (action === 'lantern-give') {
      const out = await giveToHearth({
        uid,
        name,
        upgrade: String(req.body?.upgrade || ''),
        amount: Number(req.body?.amount) || 0,
      });
      if (out.result === 'ok') await count('give');
      if (out.levelUp) await refreshDiscord(req); // the message lists the Hearth's levels
      return answer({ result: out });
    }
    if (action === 'lantern-flame') {
      // Stoke in a flame colour, buying it first if it's new to them (api/_lantern_flames.js)
      const out = await chooseFlame({
        uid,
        id: String(req.body?.flame || ''),
        shape: String(req.body?.shape || ''),
        player: await readPlayer(uid),
        steward: Boolean(steward),
      });
      if (out.bought) await count('buy');
      return answer({ result: out });
    }
    if (action === 'lantern-shape') {
      // Stoke in a fire shape, buying it first if it's the trader's this week
      const out = await chooseShape({
        uid,
        id: String(req.body?.shape || ''),
        player: await readPlayer(uid),
      });
      if (out.bought) await count('buy');
      return answer({ result: out });
    }
    if (action === 'lantern-starmatch') {
      // Starfire's "match my flame colour" (api/_lantern_flames.js)
      const out = await setStarMatch({
        uid,
        on: Boolean(req.body?.on),
        player: await readPlayer(uid),
      });
      return answer({ result: out });
    }
    if (action === 'lantern-trial') {
      // A Steward's own stokes in a fire shape that isn't in the game yet (owner, 2026-12-27)
      if (!steward) return res.status(403).json({ error: say('api_lantern.test_denied') });
      const out = await setTrial({ uid, value: req.body?.value, player: await readPlayer(uid) });
      return answer({ result: out });
    }
    if (action === 'lantern-ember') {
      // An ember style for the page, buying it first if it's new to them (api/_lantern_embers.js)
      const out = await chooseEmber({
        uid,
        id: String(req.body?.ember || ''),
        player: await readPlayer(uid),
      });
      if (out.bought) await count('buy');
      return answer({ result: out });
    }
    if (action === 'lantern-embermatch') {
      const out = await setEmberMatch({
        uid,
        on: Boolean(req.body?.on),
        player: await readPlayer(uid),
      });
      return answer({ result: out });
    }
    if (action === 'lantern-villager') {
      // Which figure stands for them in the scene (0: chosen for them; some are for coins)
      const out = await chooseVillager({ uid, id: req.body?.villager });
      if (out.bought) await count('buy');
      return answer({ result: out });
    }
    if (action === 'lantern-achshiny') {
      // An achievement's Shiny bought, while they hold it (api/_lantern_titles.js)
      const out = await buyShinyAchievement({
        uid,
        id: String(req.body?.achievement || ''),
        player: await readPlayer(uid),
      });
      if (out.result === 'ok') await count('buy');
      return answer({ result: out });
    }
    if (action === 'lantern-look') {
      // Show a frame or album cover, buying it first if it's new to them
      const out = await chooseLook({
        uid,
        kind: String(req.body?.kind || ''),
        id: String(req.body?.look || ''),
        player: await readPlayer(uid),
      });
      if (out.bought) await count('buy');
      return answer({ result: out });
    }
    if (action === 'lantern-goal') {
      // Coins to the Wandering Trader's weekly goal; reaching it redraws the game's message
      const out = await giveToGoal({ uid, name, amount: Number(req.body?.amount) || 0 });
      if (out.result === 'ok') await count('give');
      if (out.reached) await refreshDiscord(req);
      return answer({ result: out });
    }
    if (action === 'lantern-buy') {
      const out = await buyBooster({ uid, booster: String(req.body?.booster || '') });
      if (out.result === 'ok') await count('buy');
      return answer({ result: out.booster ? { ...out, booster: out.booster.id } : out });
    }
    if (action === 'lantern-title') {
      // Wear a title, buying it first if it's for sale (api/_lantern_titles.js)
      const out = await chooseTitle({
        uid,
        id: String(req.body?.title || ''),
        player: await readPlayer(uid),
      });
      if (out.bought) await count('buy');
      return answer({ result: out });
    }
    if (action === 'lantern-reroll') {
      const out = await reroll({
        uid,
        name,
        traded: String(req.body?.sticker || ''),
        shiny: Boolean(req.body?.shiny),
      });
      if (out.result === 'ok') await count('reroll');
      const result =
        out.result === 'ok'
          ? { ...out, traded: out.traded?.id, sticker: out.sticker.id, rarity: out.sticker.rarity }
          : out;
      return answer({ result }, out.result === 'ok');
    }
    if (action === 'lantern-burn') {
      const out = await burn({
        uid,
        name,
        sticker: String(req.body?.sticker || ''),
        shiny: Boolean(req.body?.shiny),
      });
      if (out.result === 'ok') {
        await count('burn');
        await announceBurn({ uid, name, avatar, tab, out, site: siteOf(req) });
      }
      const result = out.result === 'ok' ? { ...out, sticker: out.sticker.id } : out;
      return answer({ result }, out.result === 'ok');
    }
    if (action === 'lantern-merge') {
      const out = await merge({
        uid,
        name,
        rarity: String(req.body?.rarity || ''),
        shiny: Boolean(req.body?.shiny),
        first: String(req.body?.first || ''),
      });
      if (out.result === 'ok') {
        await count('merge');
        await announceMerge({
          uid,
          name,
          avatar,
          tab,
          from: String(req.body?.rarity || ''),
          out,
          site: siteOf(req),
        });
      }
      const result =
        out.result === 'ok'
          ? {
              ...out,
              sticker: out.sticker.id,
              used: out.used.map((x) => ({ sticker: x.sticker.id, n: x.n })),
            }
          : out;
      return answer({ result }, out.result === 'ok');
    }
    if (action === 'lantern-alt') {
      const out = await unlockAlt({ uid, name, sticker: String(req.body?.sticker || '') });
      if (out.result === 'ok') await count('alt');
      const result = out.result === 'ok' ? { ...out, sticker: out.sticker.id } : out;
      return answer({ result });
    }
    if (action === 'lantern-altshow') {
      const out = await showAlt({
        uid,
        sticker: String(req.body?.sticker || ''),
        shown: Boolean(req.body?.shown),
      });
      return answer({ result: out });
    }
    if (action === 'lantern-theme') {
      if (!steward) return res.status(403).json({ error: say('api_lantern.theme_denied') });
      const mode = String(req.body?.value || '');
      if (!THEME_MODES.includes(mode))
        return res.status(400).json({ error: say('api_lantern.unknown') });
      await saveTheme(mode);
      await refreshDiscord(req);
      return answer({ result: { theme: mode } });
    }
    if (action === 'lantern-sign') {
      // The WIP board: a sign over looks that aren't finished, or taken down (sign: '')
      if (!steward) return res.status(403).json({ error: say('api_lantern.sign_denied') });
      const { looks, sign } = req.body || {};
      const out = await changeBeacon((b) => {
        const beacon = withSigns(b, { looks, sign: String(sign || '') });
        return beacon && { beacon };
      });
      if (!out) return res.status(400).json({ error: say('api_lantern.unknown') });
      await refreshDiscord(req);
      return answer({ result: { result: 'ok' } });
    }
    if (action === 'lantern-rider') {
      if (!steward) return res.status(403).json({ error: say('api_lantern.pool_denied') });
      const name = String(req.body?.name || '');
      if (!(await saveRider({ name, n: Number(req.body?.n) || 1 })))
        return res.status(400).json({ error: say('api_lantern.unknown') });
      return res.status(200).json({ riders: await riderChoices() });
    }
    if (action === 'lantern-pool') {
      // A Steward's event switches: from the next roll on, nothing to redraw in Discord
      if (!steward) return res.status(403).json({ error: say('api_lantern.pool_denied') });
      if (!(await savePool(String(req.body?.what || ''), Boolean(req.body?.on))))
        return res.status(400).json({ error: say('api_lantern.unknown') });
      return answer({ result: { pool: true } });
    }
    if (action === 'lantern-test') {
      if (!test)
        return res.status(403).json({
          error: say(steward ? 'api_lantern.steward_tools_off' : 'api_lantern.test_denied'),
        });
      const what = String(req.body?.what || '');
      if (test === 'live' && !LIVE_TESTS.includes(what))
        return res.status(403).json({ error: say('api_lantern.test_denied') });
      if (what === 'sparks') {
        // A spark round now (no dice, no gap), in the message if it's posted, else on the
        // page alone; never two at once, and only where Vercel lets it run after the answer
        const waitUntil = getWaitUntil();
        const site = siteOf(req);
        const round =
          waitUntil && !(await roundRunning())
            ? await startRound({
                post: await readPost(),
                site,
                theme: (await readTheme()).id,
                force: true,
                move: () => moveForRound(site),
              })
            : null;
        if (round) waitUntil(runRound(round, { restore: (drawn) => roundOver(site, { drawn }) }));
        return answer({ result: { test: what, started: Boolean(round) } });
      }
      const isEvent = [
        'gale',
        'thief',
        'caravan',
        'damp',
        'star',
        'mallow',
        'works',
        'imps',
        'dragon',
        'cat',
        'shadow',
        'frozen',
        'cracker',
        'swap',
        'torches',
        'chest',
        'end',
      ].includes(what);
      if (isEvent && test === 'live') {
        // The live site: as Discord's Steward event (no dice; the message moves down)
        const { result } = await stewardEvent(what);
        if (result === 'round')
          return res.status(409).json({ error: say('bot_lantern.round_busy') });
        const site = siteOf(req);
        const waitUntil = getWaitUntil();
        const after = result === 'started' ? bumpPost(site) : refreshPost(site);
        if (waitUntil) waitUntil(after.catch(() => null));
        else await after.catch(() => null);
        return answer({ result: { test: what, event: result } }, true);
      }
      const out = isEvent
        ? ((await testEvent(what)) && {}) || {}
        : await testChange(what, { value: req.body?.value, uid });
      await refreshDiscord(req);
      return answer({ result: { test: what, ...out } }, true);
    }
    return res.status(400).json({ error: say('api_lantern.unknown') });
  } catch (err) {
    console.error('Lantern page:', err);
    return res.status(503).json({ error: say('api_lantern.failed') });
  }
}
