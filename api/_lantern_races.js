// api/_lantern_races.js
// How the Lantern's close races go, to see over time whether they're fair wherever a player is
// (owner, 2026-12-29: "do we have the data to monitor this over time to ensure it works?").
// Helpers, not an endpoint. A race is a fallen sticker, a spark or a stoke pressed as it opens
// (pressRace, api/_lantern.js); a close one had two players or more in it.
//
// Kept per UTC day, for 31 days, whether or not the engagement tracker counts:
//   <prefix>races:<day>  hash of counts, for each kind (sticker, spark, stoke):
//     <kind>:all            races, close or not
//     <kind>:close          those with two players or more
//     <kind>:turned         close ones won by a press that wasn't the first to arrive: what the
//                           press stamps changed
//     <kind>:in:<where>     players from there in close races
//     <kind>:won:<where>    close races won from there
//     <kind>:fair:<where>   what equal chances would have given them, in thousandths of a win
//                           (one of three players: 333)
// where: the continent Vercel says a page's press came from (EU, NA, AS, SA, OC, AF; ?? when it
// doesn't), or `discord`: a Discord button tells nothing about where its player is. No names or
// IDs, and only what's added up. 1 store request a race.

import { store } from './_map_session.js';
import { KEEP_DAYS, dayOf } from './_lantern_engage.js';

export const RACES = ['sticker', 'spark', 'stoke'];
export const WHERES = ['EU', 'NA', 'AS', 'SA', 'OC', 'AF', '??', 'discord'];
const DAY_MS = 24 * 3600 * 1000;
const key = (prefix, day) => `${prefix}races:${day}`;

/** Where a page's press came from: a continent. */
export function pageWhere(req) {
  const c = String(req?.headers?.['x-vercel-ip-continent'] || '').toUpperCase();
  return WHERES.includes(c) ? c : '??';
}

/** The store commands that count a race: `wheres` each player's, `won` the winner's. */
export function raceCmds(prefix, { kind, wheres, won, turned, now = Date.now() }) {
  if (!RACES.includes(kind)) return [];
  const k = key(prefix, dayOf(now));
  const add = (field, n = 1) => ['HINCRBY', k, `${kind}:${field}`, n];
  const cmds = [add('all'), ['EXPIRE', k, (KEEP_DAYS + 1) * 24 * 3600]];
  if (wheres.length < 2) return cmds;
  cmds.push(add('close'), add(`won:${won}`));
  if (turned) cmds.push(add('turned'));
  for (const where of new Set(wheres)) {
    const n = wheres.filter((w) => w === where).length;
    cmds.push(add(`in:${where}`, n), add(`fair:${where}`, Math.round((1000 * n) / wheres.length)));
  }
  return cmds;
}

/** The last `days` days added up: { <kind>: { all, close, turned, from: [{ where, in, won, fair }] } }. */
export async function readRaces(prefix, { days = 7, now = Date.now(), env = process.env } = {}) {
  const n = Math.max(1, Math.min(KEEP_DAYS, Math.trunc(Number(days)) || 7));
  const out = await store(
    Array.from({ length: n }, (_, i) => ['HGETALL', key(prefix, dayOf(now - i * DAY_MS))]),
    { env },
  );
  const sum = {};
  for (const flat of out)
    for (let i = 0; i + 1 < (flat || []).length; i += 2)
      sum[flat[i]] = (sum[flat[i]] || 0) + (Number(flat[i + 1]) || 0);
  return Object.fromEntries(
    RACES.map((kind) => {
      const of = (field) => sum[`${kind}:${field}`] || 0;
      const from = WHERES.map((where) => ({
        where,
        in: of(`in:${where}`),
        won: of(`won:${where}`),
        fair: Math.round(of(`fair:${where}`) / 100) / 10,
      })).filter((x) => x.in);
      return [kind, { all: of('all'), close: of('close'), turned: of('turned'), from }];
    }),
  );
}
