// api/_lantern_page.js
// Keep the Lantern Lit on the site (docs/LANTERN-PLAN.md, step L2): the page /lantern.html, in
// the Discord Activity and on the website, through /api/dashboard (no new Vercel function).
//
//   GET  ?lantern=1[&place=1]            the beacon, the set and the player's own album and
//                                        numbers (place=1: also their place in WLO by XP), and
//                                        the spark round running now, if any (step S4b)
//   GET  ?lantern=round                  the spark round alone ({ now, round }: the page asks
//                                        every 2 s during a round when Ably isn't there)
//   GET  ?lantern=push                   a token to listen to the round's news on Ably
//   POST { action: 'lantern-catch', round, col }   a lantern pressed in a spark round
//   POST { action: 'lantern-stoke' }     a stoke, as Discord's Stoke button
//   POST { action: 'lantern-claim' }     a claim, as Discord's Claim button
//   POST { action: 'lantern-give', upgrade, amount }   coins to a Hearth upgrade (step S4a)
//   POST { action: 'lantern-buy', booster }   an Ember Market booster
//   POST { action: 'lantern-reroll', sticker, shiny }   a spare copy rerolled (Shiny: the
//                                        Shiny copy, for a Shiny)
//   POST { action: 'lantern-theme', value }   a Steward picks the theme (auto, classic, christmas,
//                                        newyear), for the page and the Discord message alike
//   POST { action: 'lantern-test', what, value }   the test panel (step L3): Stewards, and
//                                        never on the live site (api/_lantern.js testChange)
//
// Whoever plays first each day also has the albums copied to the Gist (after the answer).
//
// Who may play: WLO members signed in (the alliance in their login pass, read before the Gist
// so the page's checks stay cheap) and Stewards. The player is their Discord account, so the
// page and Discord share one album and one XP (and everyone shares the beacon's cooldown). After a stoke or claim, the
// game's message in Discord is brought up to date too (after the answer where Vercel allows).

import {
  beaconState,
  burnOf,
  claim,
  coldAt,
  currentStickers,
  dropRarity,
  dailyCopy,
  cooldownMs,
  dropChance,
  fuelAt,
  lanternReady,
  MAX_LEVEL,
  readBeacon,
  readPlayer,
  REROLL_COST,
  reroll,
  stoke,
  stokesFor,
  RELIGHT_FUEL,
  STOKE_FUEL,
  testAllowed,
  testChange,
  ROARING,
  titleFor,
  xpPlace,
  readTheme,
  readPost,
  saveTheme,
  THEME_MODES,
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
  buyBooster,
  giveToHearth,
  hearthLevel,
  readHearth,
} from './_lantern_shop.js';

const UPGRADE_STEP = { bellows: BELLOWS_STEP, reserve: RESERVE_STEP, lucky: LUCKY_STEP };

/** The shop as the page shows it: the Hearth's progress, the boosters, the reroll prices. */
const shopView = (given) => ({
  hearth: HEARTH.map((u) => ({
    id: u.id,
    given: given[u.id] || 0,
    step: UPGRADE_STEP[u.id],
    ...hearthLevel(given[u.id]),
  })),
  max: HEARTH_MAX,
  gifts: GIFTS,
  boosters: BOOSTERS.map(({ id, mult, hours, cost }) => ({ id, mult, hours, cost })),
  rerollCost: REROLL_COST,
});
import { getWaitUntil } from './_after_response.js';
import { refreshPost, sparksAfterStoke } from './_bot_lantern.js';
import { catchSpark, roundForPage, roundRunning, runRound, startRound } from './_lantern_round.js';
import { boardToken, lanternChannel, pushClientId, pushConfig } from './_board_push.js';
import { say } from './_messages.js';

export function isLanternRequest(req) {
  return (
    (req.method === 'GET' && Boolean(req.query?.lantern)) ||
    (req.method === 'POST' && String(req.body?.action || '').startsWith('lantern-'))
  );
}

/** Whether this login may play: a WLO member's, or a Steward's. */
export const mayPlay = (session, steward) =>
  steward || String(session?.alliance || '').toUpperCase() === LANTERN_SET.alliance;

/** The beacon as the page gets it (the page burns the oil down itself between checks). */
function beaconView(b, uid, now) {
  const fuel = fuelAt(b, now);
  return {
    fuel,
    burn: fuel > 0 ? burnOf(b) : 0,
    state: beaconState(fuel),
    level: b.level,
    stokes: b.stokes,
    nextAt: b.level >= MAX_LEVEL ? null : stokesFor(b.level + 1),
    levelAt: stokesFor(b.level),
    cooldown: cooldownMs(b.level),
    dropChance: dropChance(b.level),
    coldAt: coldAt(b, now),
    coldSince: fuel > 0 || !b.at ? null : b.at + b.fuel / burnOf(b),
    litSince: fuel > 0 ? b.litSince : null,
    // The shared cooldown: nobody stokes before `next`, and the last stoker waits for someone
    // else (`last.mine`), unless it's gone cold. Who stoked last is told by name only.
    next: b.next || 0,
    last: b.last
      ? { name: b.last.name, at: b.last.at, mine: Boolean(uid) && b.last.uid === uid }
      : null,
    stokeFuel: STOKE_FUEL,
    relightFuel: RELIGHT_FUEL,
    roaring: ROARING,
    // A waiting drop shows its rarity, not who it is (as in Discord)
    // (the rarity it fell with: rarities follow might and can change from day to day)
    drop: b.drop ? { rarity: dropRarity(b.drop), shiny: Boolean(b.drop.shiny) } : null,
    lastClaim: b.lastClaim
      ? {
          name: b.lastClaim.name,
          at: b.lastClaim.at,
          sticker: b.lastClaim.sticker,
          shiny: Boolean(b.lastClaim.shiny),
        }
      : null,
  };
}

async function view(
  uid,
  { test = false, place = false, name = '', steward = false } = {},
  now = Date.now(),
) {
  // The place in WLO reads every player, so only when asked (the page's first look, and
  // after the player's own stokes and claims), not on its 30-second checks
  const [{ beacon }, me, stickers, standing, theme, given, round] = await Promise.all([
    readBeacon(),
    readPlayer(uid),
    currentStickers(),
    place ? xpPlace(uid) : null,
    readTheme({ now }),
    readHearth(),
    roundForPage({ now }),
  ]);
  return {
    now,
    set: LANTERN_SET,
    // Rank is the sticker's type; rarity is today's, from might (api/_lantern_rarity.js)
    // `guest`: another alliance's tag, for a guest player (on their own pages); 'afar' for a
    // guest from another server (their server and alliance aren't shown); 'extras' for a
    // sticker that isn't a player ("Odds & ends", no rank)
    stickers: stickers.map(
      ({ id, name, rank, rarity, image, alliance, server, shinyFx, extra, raw }) => ({
        id,
        name,
        rank,
        rarity,
        image: image !== false,
        ...(shinyFx ? { shinyFx: true } : {}),
        ...(raw === false ? { raw: false } : {}),
        ...(extra
          ? { guest: 'extras' }
          : server
            ? { guest: 'afar' }
            : alliance && alliance !== LANTERN_SET.alliance
              ? { guest: alliance }
              : {}),
      }),
    ),
    beacon: beaconView(beacon, uid, now),
    // The theme (Classic, Christmas, New Year): by the site's season dates unless a Steward
    // chose one; Stewards get the picker
    theme: { ...theme, ...(steward ? { canSet: true } : {}) },
    // The profile card (step R3): their name, the title their level earns, and their numbers
    me: { ...me, name, title: titleFor(me.level), ...(standing ? { place: standing } : {}) },
    // Coins' uses (steps S3, S4a): the Hearth, the Ember Market and rerolls
    shop: shopView(given),
    // The spark round running now (step S4b): the page draws it from the seed; `push`: the
    // page can hear its news through Ably (else it asks every 2 s while one runs)
    round,
    push: Boolean(pushConfig()),
    ...(test ? { test: true } : {}),
  };
}

const siteOf = (req) =>
  `https://${String(req.headers?.host || '').replace(/[^a-z0-9.:-]/gi, '') || 'la-s78.app'}`;

/**
 * The Discord message after a change from the page (errors are logged there). `sparks`: after
 * a stoke, now and then a spark round (step S4b), as after a stoke in Discord; only where
 * Vercel keeps the function running after the answer (the round takes 30 s).
 */
async function refreshDiscord(req, { sparks = false } = {}) {
  const site = siteOf(req);
  const waitUntil = getWaitUntil();
  if (waitUntil) {
    waitUntil(
      (async () => {
        await refreshPost(site);
        if (sparks) await sparksAfterStoke(site);
      })(),
    );
  } else await refreshPost(site).catch(() => null);
}

export async function lanternPage(req, res, { session, steward }) {
  if (!mayPlay(session, steward)) {
    return res.status(403).json({ error: say('api_lantern.wlo_only'), code: 'not_wlo' });
  }
  if (!lanternReady()) {
    return res.status(503).json({ error: say('api_lantern.not_ready'), code: 'not_ready' });
  }
  const uid = session.uid;
  const name = String(session.name || '').slice(0, 60) || 'Someone';
  const test = Boolean(steward) && testAllowed();
  const answer = async (extra = {}, place = false) =>
    res.status(200).json({ ...extra, ...(await view(uid, { test, place, name, steward })) });
  try {
    if (req.method === 'GET' && req.query?.lantern === 'round') {
      return res.status(200).json({ now: Date.now(), round: await roundForPage() });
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
      });
      const result =
        out.result === 'caught' && out.shiny
          ? {
              ...out,
              shiny: { sticker: out.shiny.sticker.id, rarity: out.shiny.rarity, xp: out.shiny.xp },
            }
          : out;
      return res.status(200).json({ now: Date.now(), result, round: await roundForPage() });
    }
    await dailyCopy();
    if (req.method === 'GET') return answer({}, Boolean(req.query?.place));
    const action = String(req.body?.action || '');
    if (action === 'lantern-stoke') {
      const out = await stoke({ uid, name });
      if (out.wait) return answer({ result: { wait: out.wait, until: out.until } });
      await refreshDiscord(req, { sparks: true });
      const { beacon: _b, ...result } = out;
      return answer({ result }, true);
    }
    if (action === 'lantern-claim') {
      const out = await claim({ uid, name });
      if (!out.gone) await refreshDiscord(req);
      const result = out.gone
        ? { gone: true, lastClaim: out.lastClaim }
        : { ...out, sticker: out.sticker.id };
      return answer({ result }, !out.gone);
    }
    if (action === 'lantern-give') {
      const out = await giveToHearth({
        uid,
        name,
        upgrade: String(req.body?.upgrade || ''),
        amount: Number(req.body?.amount) || 0,
      });
      if (out.levelUp) await refreshDiscord(req); // the message lists the Hearth's levels
      return answer({ result: out });
    }
    if (action === 'lantern-buy') {
      const out = await buyBooster({ uid, booster: String(req.body?.booster || '') });
      return answer({ result: out.booster ? { ...out, booster: out.booster.id } : out });
    }
    if (action === 'lantern-reroll') {
      const out = await reroll({
        uid,
        name,
        traded: String(req.body?.sticker || ''),
        shiny: Boolean(req.body?.shiny),
      });
      const result =
        out.result === 'ok'
          ? { ...out, traded: out.traded?.id, sticker: out.sticker.id, rarity: out.sticker.rarity }
          : out;
      return answer({ result }, out.result === 'ok');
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
    if (action === 'lantern-test') {
      if (!test) return res.status(403).json({ error: say('api_lantern.test_denied') });
      const what = String(req.body?.what || '');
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
              })
            : null;
        if (round) waitUntil(runRound(round, { restore: () => refreshPost(site) }));
        return answer({ result: { test: what, started: Boolean(round) } });
      }
      const out = await testChange(what, { value: req.body?.value });
      await refreshDiscord(req);
      return answer({ result: { test: what, ...out } }, true);
    }
    return res.status(400).json({ error: say('api_lantern.unknown') });
  } catch (err) {
    console.error('Lantern page:', err);
    return res.status(503).json({ error: say('api_lantern.failed') });
  }
}
