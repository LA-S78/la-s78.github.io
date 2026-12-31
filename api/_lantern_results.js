// api/_lantern_results.js
// How each event of the Lantern went (owner, 2026-12-31: "If you can pull metrics to see which are
// the most popular and successful events, that may help", then "Yes please" to this). Nothing told
// how many joined an event, only how many presses all of them had together. Helpers, not an
// endpoint. Stewards read it on Steward Tools (?lantern=engagement, js/lantern-engage.js).
//
//   <prefix>evr:<day>   list, an event each, as JSON, kept KEEP_DAYS days (UTC):
//     { kind, at, end, how, players, about, web, activity, discord }
//     how: 'solved', 'failed' or 'sent' (a caravan sent away)
//     players: how many different players took part
//     about: how many were about: those, and whoever stoked or claimed in the 15 minutes before
//     web, activity, discord: where each took part first
//
// Written once, as the event's recap is posted (api/_bot_lantern.js postRecaps): two store commands
// an event, none on a press. Only counts are kept, never a name or an ID. Where a player pressed is
// noted on the running event itself (`joined`), which holds who took part anyway and goes with it.

import { store } from './_map_session.js';
import { CROWD_MS } from './_lantern.js';

export const KEEP_DAYS = 31;
const DAY_MS = 24 * 3600 * 1000;
const VIAS = ['web', 'activity', 'discord'];
const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
export const resultsKey = (prefix, day) => `${prefix}evr:${day}`;

/** An event's press as it's saved (pure), with where the player took part (`via`; their first). */
export function joined(out, uid, via) {
  const ev = out?.beacon?.event;
  if (!ev || !VIAS.includes(via) || ev.vias?.[uid]) return out;
  return {
    ...out,
    beacon: { ...out.beacon, event: { ...ev, vias: { ...ev.vias, [uid]: via } } },
  };
}

/** Who took part in an event: their IDs, each once (sending a caravan away isn't taking part). */
const tookPart = (ev) =>
  new Set(
    [
      ...['by', 'searched', 'paid', 'presses', 'tries', 'safe'].flatMap((k) => ev[k] || []),
      ...[ev.caught, ev.rode, ev.woke, ev.kindling],
    ]
      .map((x) => x?.uid)
      .filter(Boolean)
      .map(String)
      .concat(Object.keys(ev.vias || {})),
  );

/** An ended event's line (pure). `view`: eventView's, for how it went. */
export function resultOf(b, view) {
  const ev = b.event;
  const who = tookPart(ev);
  const about = new Set(who);
  for (const c of b.crowd || []) if (c?.uid && view.ended - c.at < CROWD_MS) about.add(c.uid);
  const vias = Object.values(ev.vias || {});
  return {
    kind: ev.kind,
    at: ev.at,
    end: view.ended,
    how: ev.skipped ? 'sent' : view.result,
    players: who.size,
    about: about.size,
    ...Object.fromEntries(VIAS.map((v) => [v, vias.filter((x) => x === v).length])),
  };
}

/** Keeps how an ended event went (not a Steward's trial of one that isn't in the game). Never throws. */
export async function noteResult(prefix, b, view, { env = process.env } = {}) {
  try {
    if (b.event.trial) return;
    const key = resultsKey(prefix, dayOf(b.event.at));
    await store(
      [
        ['RPUSH', key, JSON.stringify(resultOf(b, view))],
        ['EXPIRE', key, ((KEEP_DAYS + 1) * DAY_MS) / 1000],
      ],
      { env },
    );
  } catch (err) {
    console.warn('Event results:', err.message);
  }
}

/** The last `days` days' events, newest first. */
export async function readResults(prefix, { days = 7, now = Date.now(), env = process.env } = {}) {
  const n = Math.max(1, Math.min(KEEP_DAYS, Math.trunc(Number(days)) || 7));
  const lists = await store(
    Array.from({ length: n }, (_, i) => [
      'LRANGE',
      resultsKey(prefix, dayOf(now - i * DAY_MS)),
      0,
      -1,
    ]),
    { env },
  );
  return lists
    .flatMap((l) => l || [])
    .map((x) => JSON.parse(x))
    .sort((a, b) => b.at - a.at);
}
