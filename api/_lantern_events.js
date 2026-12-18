// api/_lantern_events.js
// Keep the Lantern Lit: events that threaten the oil (owner, 2026-12-18; docs/LANTERN-PLAN.md,
// the oil rules' step 2). Events don't give stickers: they put the oil at risk, and the oil sets
// the drop chance. Each turns up at a 5-minute check while the fire burns, shows on the game's
// message and on the page with its own buttons, and is solved by players working together:
//   - 🌬️ A gale: for GALE_MS the oil burns three times as fast, until GALE_NEED different
//     players press 🛡️ Shield the flame. Each shield earns a little XP and coins.
//   - 🦝 An oil thief: for THIEF_MS it drains THIEF_DRAIN of oil a minute, hiding behind one of
//     THIEF_SPOTS barrels. Each player may search one barrel (the searched ones show), and the
//     one who finds it gets the reward and the stolen oil back into the beacon.
// Failing costs only the oil lost meanwhile. One event at a time, none for EVENT_GAP after the
// last, and none on a cold beacon (the caravan, step 3, will be the exception).
//
// The event lives on the beacon (`event`), so it's saved with it (compare-and-set) and every
// read of the beacon has it: no extra store command. It stays there, over, until the next one
// (the message and the page say how it ended). Players' IDs stay on the server (names only
// are shown, as for the last stoker).
//   event  { kind: 'gale' | 'thief', at, until, end (when solved), drain (oil per ms, beyond
//          the burn: api/_lantern.js fuelAt), need, by: [{ uid, name }] (shields),
//          spot (the thief's barrel, never shown), searched: [{ uid, name, spot }], caught:
//          { name, at, stolen } }

import { burnOf, changeBeacon, fuelAt, drained, playerKey, lanternPrefix } from './_lantern.js';
import { store } from './_map_session.js';

const MIN = 60 * 1000;
/** A check's chance of an event, once EVENT_GAP has passed since the last one ended. */
export const EVENT_CHANCE = 0.1;
export const EVENT_GAP = 90 * MIN;
export const GALE_MS = 15 * MIN;
/** The gale's extra burn: twice the beacon's own (three times in all). */
const GALE_EXTRA = 2;
export const GALE_NEED = 4;
export const THIEF_MS = 10 * MIN;
/** Oil the thief drains a minute (%). */
export const THIEF_DRAIN = 2;
export const THIEF_SPOTS = 5;
/** Rewards: each shield; finding the thief. Not limited by the stoke's 10 minutes. */
export const REWARD = { shield: { xp: 10, coins: 2 }, catch: { xp: 20, coins: 5 } };
/** How long after an event ended the message and page still say how it went. */
const TOLD_MS = 30 * MIN;
export const EVENT_KINDS = ['gale', 'thief'];

/** Whether the beacon's event is running now (not solved, not run out, the fire still lit). */
export function eventOn(b, now) {
  const ev = b?.event;
  return Boolean(ev && !ev.end && now < ev.until && fuelAt(b, now) > 0);
}

/** When the last event ended (solved, run out, or 0 if none). */
const endedAt = (ev) => (ev ? Math.min(ev.end ?? ev.until, ev.until) : 0);

/** A new event of this kind on the beacon (pure). `rand`: the thief's barrel. */
export function startEvent(b, kind, { now, rand = Math.random }) {
  const base = { kind, at: now };
  if (kind === 'gale') {
    return {
      ...base,
      until: now + GALE_MS,
      drain: GALE_EXTRA * burnOf(b),
      need: GALE_NEED,
      by: [],
    };
  }
  return {
    ...base,
    until: now + THIEF_MS,
    drain: THIEF_DRAIN / MIN,
    spot: Math.min(THIEF_SPOTS - 1, Math.floor(rand() * THIEF_SPOTS)),
    searched: [],
  };
}

/**
 * The 5-minute check's roll (pure, for `wildDrop`'s `also`): the beacon with a new event, or
 * null. While lit, with none running and EVENT_GAP since the last; `rand`: chance, kind, barrel.
 */
export function rollEvent(b, { now, rand = Math.random }) {
  if (fuelAt(b, now) <= 0 || eventOn(b, now)) return null;
  if (b.event && now - endedAt(b.event) < EVENT_GAP) return null;
  if (!(rand() < EVENT_CHANCE)) return null;
  const kind =
    EVENT_KINDS[Math.min(EVENT_KINDS.length - 1, Math.floor(rand() * EVENT_KINDS.length))];
  return { ...b, event: startEvent(b, kind, { now, rand }) };
}

/**
 * A shield against the gale (pure): { beacon, result: 'shielded' | 'calmed', have, need } (calmed:
 * this one was the last needed), or { result: 'none' | 'already' } with no beacon.
 */
export function applyShield(b, { uid, name, now }) {
  if (!eventOn(b, now) || b.event.kind !== 'gale') return { result: 'none' };
  const ev = b.event;
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const by = [...ev.by, { uid, name: String(name).slice(0, 60) }];
  const calmed = by.length >= ev.need;
  return {
    beacon: { ...b, event: { ...ev, by, ...(calmed ? { end: now } : {}) } },
    result: calmed ? 'calmed' : 'shielded',
    have: by.length,
    need: ev.need,
  };
}

/**
 * A search for the thief (pure): { beacon, result: 'caught', stolen } (the oil it took comes
 * back) or { beacon, result: 'miss' }, or { result: 'none' | 'already' | 'searched' } (no event;
 * this player searched already; that barrel was searched) with no beacon.
 */
export function applySearch(b, { uid, name, spot, now }) {
  if (!eventOn(b, now) || b.event.kind !== 'thief') return { result: 'none' };
  const ev = b.event;
  const n = Number(spot);
  if (!Number.isInteger(n) || n < 0 || n >= THIEF_SPOTS) return { result: 'none' };
  if (ev.searched.some((x) => x.uid === uid)) return { result: 'already' };
  if (ev.searched.some((x) => x.spot === n)) return { result: 'searched' };
  const searched = [...ev.searched, { uid, name: String(name).slice(0, 60), spot: n }];
  if (n !== ev.spot) return { beacon: { ...b, event: { ...ev, searched } }, result: 'miss' };
  // Caught: the oil it stole goes back in (the beacon measured now, the drain over)
  const stolen = drained(ev, ev.at, now);
  const fuel = Math.min(100, fuelAt(b, now) + stolen);
  return {
    beacon: {
      ...b,
      fuel,
      at: now,
      event: {
        ...ev,
        searched,
        end: now,
        caught: { name: String(name).slice(0, 60), at: now, stolen: Math.round(stolen) },
      },
    },
    result: 'caught',
    stolen: Math.round(stolen),
  };
}

/**
 * The event as the page and the message show it: names only, never IDs or the thief's barrel.
 * { kind, on, until, need, have, names, mine, searched: [spots], mySearch, result, caught } —
 * or null when there's none, or it ended more than TOLD_MS ago.
 */
export function eventView(b, uid, now) {
  const ev = b?.event;
  if (!ev || !EVENT_KINDS.includes(ev.kind)) return null;
  const on = eventOn(b, now);
  if (!on && now - endedAt(ev) > TOLD_MS) return null;
  const view = {
    kind: ev.kind,
    on,
    at: ev.at,
    until: ev.until,
    // How it ended: solved, or it ran its course (or the fire went out meanwhile)
    result: on ? null : ev.end ? 'solved' : 'failed',
  };
  if (ev.kind === 'gale') {
    Object.assign(view, {
      need: ev.need,
      have: ev.by.length,
      names: ev.by.map((x) => x.name),
      mine: Boolean(uid) && ev.by.some((x) => x.uid === uid),
    });
  } else {
    Object.assign(view, {
      spots: THIEF_SPOTS,
      perMinute: THIEF_DRAIN,
      searched: ev.searched.map((x) => x.spot),
      mySearch: Boolean(uid) && ev.searched.some((x) => x.uid === uid),
      caught: ev.caught ? { name: ev.caught.name, stolen: ev.caught.stolen } : null,
    });
  }
  return view;
}

/** Rewards to a player's record: XP, coins and their name. Returns their totals. */
async function reward(uid, name, { xp, coins }, env) {
  const k = playerKey(uid, env);
  const [xpTotal, coinsTotal] = await store(
    [
      ['HINCRBY', k, 'xp', xp],
      ['HINCRBY', k, 'coins', coins],
      ['HSET', k, 'name', String(name).slice(0, 60)],
    ],
    { env },
  );
  return { xp, coins, xpTotal: Number(xpTotal), coinsTotal: Number(coinsTotal) };
}

/** A player shields the flame from the gale (applyShield), rewarded when it counts. */
export async function shield({ uid, name, now = Date.now(), env = process.env }) {
  const out = await changeBeacon((b) => applyShield(b, { uid, name, now }), { env, now });
  if (!out?.beacon) return out;
  const { beacon: _b, ...rest } = out;
  return { ...rest, ...(await reward(uid, name, REWARD.shield, env)) };
}

/** A player searches a barrel for the thief (applySearch), rewarded when they find it. */
export async function search({ uid, name, spot, now = Date.now(), env = process.env }) {
  const out = await changeBeacon((b) => applySearch(b, { uid, name, spot, now }), { env, now });
  if (!out?.beacon) return out;
  const { beacon: _b, ...rest } = out;
  return rest.result === 'caught'
    ? { ...rest, ...(await reward(uid, name, REWARD.catch, env)) }
    : rest;
}

/** A test change (the test site): an event of this kind now (`end`: the running one ends). */
export async function testEvent(
  kind,
  { env = process.env, now = Date.now(), rand = Math.random } = {},
) {
  if (lanternPrefix(env) === 'ln:live:') throw new Error('Not on the live site');
  return changeBeacon(
    (b) => {
      if (kind === 'end') {
        return b.event
          ? { beacon: { ...b, event: { ...b.event, until: Math.min(b.event.until, now) } } }
          : null;
      }
      if (!EVENT_KINDS.includes(kind)) throw new Error(`Unknown event: ${kind}`);
      if (fuelAt(b, now) <= 0) return null; // events only while lit
      // The oil measured now, so the new drain counts from here
      const lit = { ...b, fuel: fuelAt(b, now), at: now };
      return { beacon: { ...lit, event: startEvent(lit, kind, { now, rand }) } };
    },
    { env, now },
  );
}
