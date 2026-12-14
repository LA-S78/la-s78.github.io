// api/_lantern_page.js
// Keep the Lantern Lit on the site (docs/LANTERN-PLAN.md, step L2): the page /lantern.html, in
// the Discord Activity and on the website, through /api/dashboard (no new Vercel function).
//
//   GET  ?lantern=1                      the beacon, the set and the player's own album
//   POST { action: 'lantern-stoke' }     a stoke, as Discord's Stoke button
//   POST { action: 'lantern-claim' }     a claim, as Discord's Claim button
//   POST { action: 'lantern-test', what, value }   the test panel (step L3): Stewards, and
//                                        never on the live site (api/_lantern.js testChange)
//
// Whoever plays first each day also has the albums copied to the Gist (after the answer).
//
// Who may play: WLO members signed in (the alliance in their login pass, read before the Gist
// so the page's checks stay cheap) and Stewards. The player is their Discord account, so the
// page and Discord share one cooldown, one album and one XP. After a stoke or claim, the
// game's message in Discord is brought up to date too (after the answer where Vercel allows).

import {
  beaconState,
  burnPerMs,
  claim,
  coldAt,
  dailyCopy,
  cooldownMs,
  dropChance,
  fuelAt,
  lanternReady,
  readBeacon,
  readPlayer,
  stoke,
  lanternPrefix,
  stokesFor,
  testAllowed,
  testChange,
  ROARING,
} from './_lantern.js';
import { LANTERN_SET, STICKERS } from './_lantern_stickers.js';
import { getWaitUntil } from './_after_response.js';
import { refreshPost } from './_bot_lantern.js';
import { store } from './_map_session.js';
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
function beaconView(b, now) {
  const fuel = fuelAt(b, now);
  const sticker = b.drop ? STICKERS.find((s) => s.id === b.drop.sticker) : null;
  return {
    fuel,
    burn: fuel > 0 ? burnPerMs(b.level) : 0,
    state: beaconState(fuel),
    level: b.level,
    stokes: b.stokes,
    nextAt: stokesFor(b.level + 1),
    levelAt: stokesFor(b.level),
    cooldown: cooldownMs(b.level),
    dropChance: dropChance(b.level),
    coldAt: coldAt(b, now),
    coldSince: fuel > 0 || !b.at ? null : b.at + b.fuel / burnPerMs(b.level),
    litSince: fuel > 0 ? b.litSince : null,
    last: b.last,
    roaring: ROARING,
    // A waiting drop shows its rarity, not who it is (as in Discord)
    drop: b.drop ? { rarity: sticker?.rarity || 'common', shiny: Boolean(b.drop.shiny) } : null,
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

/** The player's cooldown: when it ends (ms), or 0. */
async function cooldownUntil(uid, now) {
  const [ttl] = await store([['PTTL', `${lanternPrefix()}cd:${uid}`]]);
  return Number(ttl) > 0 ? now + Number(ttl) : 0;
}

async function view(uid, { test = false } = {}, now = Date.now()) {
  const [{ beacon }, me, until] = await Promise.all([
    readBeacon(),
    readPlayer(uid),
    cooldownUntil(uid, now),
  ]);
  return {
    now,
    set: LANTERN_SET,
    stickers: STICKERS.map(({ id, name, rank, rarity, image }) => ({
      id,
      name,
      rank,
      rarity,
      image: image !== false,
    })),
    beacon: beaconView(beacon, now),
    me: { ...me, cooldownUntil: until },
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
  const answer = async (extra = {}) =>
    res.status(200).json({ ...extra, ...(await view(uid, { test })) });
  try {
    await dailyCopy();
    if (req.method === 'GET') return answer();
    const action = String(req.body?.action || '');
    if (action === 'lantern-stoke') {
      const out = await stoke({ uid, name });
      if (!out.beacon) {
        return answer({ result: { onCooldown: true } });
      }
      await refreshDiscord(req);
      const { beacon: _b, ...result } = out;
      return answer({ result });
    }
    if (action === 'lantern-claim') {
      const out = await claim({ uid, name });
      if (!out.gone) await refreshDiscord(req);
      const result = out.gone
        ? { gone: true, lastClaim: out.lastClaim }
        : { ...out, sticker: out.sticker.id };
      return answer({ result });
    }
    if (action === 'lantern-test') {
      if (!test) return res.status(403).json({ error: say('api_lantern.test_denied') });
      const what = String(req.body?.what || '');
      const out = await testChange(what, { uid, value: req.body?.value });
      await refreshDiscord(req);
      return answer({ result: { test: what, ...out } });
    }
    return res.status(400).json({ error: say('api_lantern.unknown') });
  } catch (err) {
    console.error('Lantern page:', err);
    return res.status(503).json({ error: say('api_lantern.failed') });
  }
}
