// api/_lantern_rider.js
// Who rides the sleeping dragon (an event, api/_lantern_events.js; owner, 2026-12-29: "could Kek
// (a top player) have a unique interaction to ride the dragon?").
//
// The game knows its players by their Discord accounts only: a sticker is linked to an in-game ID,
// and nothing ties that to an account. So a Steward says once which player is Kek, from the names
// of those who have played, in the Stewards' card. Their ID is kept in the store
// (`ln:<deployment>:rider`), so a new name doesn't matter, and never goes to a page: Stewards get
// names, and a number to tell two of the same name apart.

import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';

const key = (env) => `${lanternPrefix(env)}rider`;

/** The rider's ID, or ''. */
export async function readRider({ env = process.env } = {}) {
  const [uid] = await store([['GET', key(env)]], { env });
  return String(uid || '');
}
export const isRider = (rider, uid) => Boolean(rider) && String(uid) === rider;

/** Everyone who has played: [{ uid, name, xp, n }], by name; `n`: 1, 2… among those who share it. */
async function players(env) {
  const p = `${lanternPrefix(env)}p:`;
  const uids = new Set();
  let cursor = '0';
  do {
    const [[next, found]] = await store([['SCAN', cursor, 'MATCH', `${p}*`, 'COUNT', 500]], {
      env,
    });
    cursor = String(next);
    for (const k of found || []) uids.add(k.slice(p.length));
  } while (cursor !== '0');
  const ids = [...uids].sort();
  if (!ids.length) return [];
  const rows = await store(
    ids.map((uid) => ['HMGET', p + uid, 'name', 'xp']),
    { env },
  );
  const seen = new Map();
  return ids
    .map((uid, i) => ({ uid, name: String(rows[i]?.[0] || ''), xp: Number(rows[i]?.[1]) || 0 }))
    .filter((x) => x.name)
    .map((x) => {
      const n = (seen.get(x.name) || 0) + 1;
      seen.set(x.name, n);
      return { ...x, n };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.n - b.n);
}

/** For the Stewards' card: every player's { name, xp, n } and which is the rider (or null). */
export async function riderChoices({ env = process.env } = {}) {
  const [all, rider] = await Promise.all([players(env), readRider({ env })]);
  const pick = ({ name, xp, n }) => ({ name, xp, n });
  const now = all.find((x) => isRider(rider, x.uid));
  return { players: all.map(pick), rider: now ? pick(now) : null };
}

/** A Steward's choice, by name and number (no name: nobody). False if there's no such player. */
export async function saveRider({ name = '', n = 1 } = {}, { env = process.env } = {}) {
  if (!name) return await store([['DEL', key(env)]], { env }), true;
  const who = (await players(env)).find((x) => x.name === name && x.n === Number(n));
  if (!who) return false;
  await store([['SET', key(env), who.uid]], { env });
  return true;
}
