// api/_lantern_page.js
// Keep the Lantern Lit on the site (docs/LANTERN-PLAN.md, step L2): the page /lantern.html, in
// the Discord Activity and on the website, through /api/dashboard (no new Vercel function).
//
//   GET  ?lantern=1[&place=1]            the beacon, the set and the player's own album and
//                                        numbers (place=1: also their place in WLO by XP)
//   POST { action: 'lantern-stoke' }     a stoke, as Discord's Stoke button
//   POST { action: 'lantern-claim' }     a claim, as Discord's Claim button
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
  burnPerMs,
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
  saveTheme,
  THEME_MODES,
} from './_lantern.js';
import { LANTERN_SET } from './_lantern_stickers.js';
import { getWaitUntil } from './_after_response.js';
import { refreshPost } from './_bot_lantern.js';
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
    burn: fuel > 0 ? burnPerMs(b.level) : 0,
    state: beaconState(fuel),
    level: b.level,
    stokes: b.stokes,
    nextAt: b.level >= MAX_LEVEL ? null : stokesFor(b.level + 1),
    levelAt: stokesFor(b.level),
    cooldown: cooldownMs(b.level),
    dropChance: dropChance(b.level),
    coldAt: coldAt(b, now),
    coldSince: fuel > 0 || !b.at ? null : b.at + b.fuel / burnPerMs(b.level),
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
  const [{ beacon }, me, stickers, standing, theme] = await Promise.all([
    readBeacon(),
    readPlayer(uid),
    currentStickers(),
    place ? xpPlace(uid) : null,
    readTheme({ now }),
  ]);
  return {
    now,
    set: LANTERN_SET,
    // Rank is the sticker's type; rarity is today's, from might (api/_lantern_rarity.js)
    // `guest`: another alliance's tag, for a guest player (on their own pages)
    stickers: stickers.map(({ id, name, rank, rarity, image, alliance }) => ({
      id,
      name,
      rank,
      rarity,
      image: image !== false,
      ...(alliance && alliance !== LANTERN_SET.alliance ? { guest: alliance } : {}),
    })),
    beacon: beaconView(beacon, uid, now),
    // The theme (Classic, Christmas, New Year): by the site's season dates unless a Steward
    // chose one; Stewards get the picker
    theme: { ...theme, ...(steward ? { canSet: true } : {}) },
    // The profile card (step R3): their name, the title their level earns, and their numbers
    me: { ...me, name, title: titleFor(me.level), ...(standing ? { place: standing } : {}) },
    ...(test ? { test: true } : {}),
  };
}

/** The Discord message after a change from the page (errors are logged there). */
async function refreshDiscord(req) {
  const host = String(req.headers?.host || '').replace(/[^a-z0-9.:-]/gi, '') || 'la-s78.app';
  const job = refreshPost(`https://${host}`);
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job.catch(() => null);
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
    await dailyCopy();
    if (req.method === 'GET') return answer({}, Boolean(req.query?.place));
    const action = String(req.body?.action || '');
    if (action === 'lantern-stoke') {
      const out = await stoke({ uid, name });
      if (out.wait) return answer({ result: { wait: out.wait, until: out.until } });
      await refreshDiscord(req);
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
