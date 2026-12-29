// api/_lantern_pool.js
// Which events the dice may bring (owner, 2026-12-29: "ideally a Steward can edit the event pool,
// enabling and disabling individual events or categories, or enabling 'seasonal mode'").
//
// Stored as what is switched OFF, so an event added later starts on: the Redis hash
// `ln:<deployment>:pool`, one field a switch ('0' = off): an event's kind, or `seasonal`. One
// field a change, so two Stewards at once don't undo each other. Nothing stored: all on.
//
// Seasonal mode (on unless switched off): a group with `scenes` waits for one of them to be the
// scene shown (by the date, or a Steward's choice). Only the dice ask: a Steward's own start, a
// rescue caravan (owed for a lost fire, not rolled) and an event already running are left alone.

import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';
import { EVENT_GROUPS } from './_lantern_events.js';

const SEASONAL = 'seasonal';
const key = (env) => `${lanternPrefix(env)}pool`;

/** The switches from the stored hash (a flat list): { seasonal, off: [kinds] } (pure). */
export function poolOf(flat) {
  const off = [];
  for (let i = 0; i + 1 < (flat || []).length; i += 2)
    if (String(flat[i + 1]) === '0') off.push(flat[i]);
  return { seasonal: !off.includes(SEASONAL), off: off.filter((k) => k !== SEASONAL) };
}

/** The kinds the dice may bring in this scene (pure). */
export function kindsFor({ seasonal, off }, theme, groups = EVENT_GROUPS) {
  return groups
    .filter((g) => !seasonal || !g.scenes || g.scenes.includes(theme))
    .flatMap((g) => g.kinds)
    .filter((k) => !off.includes(k));
}

/** Those of them that are the season's own (pure): none with seasonal mode off, when all are equal. */
export function seasonalFor(pool, theme, groups = EVENT_GROUPS) {
  if (!pool.seasonal) return [];
  return kindsFor(
    pool,
    theme,
    groups.filter((g) => g.scenes),
  );
}

/** For the Stewards' card (pure): the groups that have events, each event on or off. */
export function poolView({ seasonal, off }, groups = EVENT_GROUPS) {
  return {
    seasonal,
    groups: groups
      .filter((g) => g.kinds.length)
      .map((g) => ({
        id: g.id,
        // (one that waits for its scenes: seasonal mode's switch is shown when there is one)
        ...(g.scenes ? { seasonal: true } : {}),
        kinds: g.kinds.map((id) => ({ id, on: !off.includes(id) })),
      })),
  };
}

export async function readPool({ env = process.env } = {}) {
  const [flat] = await store([['HGETALL', key(env)]], { env });
  return poolOf(flat);
}

/**
 * A Steward's switch: `what` is an event's kind, a group's id (all of its events) or 'seasonal'.
 * False for anything else.
 */
export async function savePool(what, on, { env = process.env, groups = EVENT_GROUPS } = {}) {
  const fields =
    what === SEASONAL
      ? [SEASONAL]
      : groups.find((g) => g.id === what)?.kinds ||
        (groups.some((g) => g.kinds.includes(what)) ? [what] : []);
  if (!fields.length) return false;
  await store(
    [on ? ['HDEL', key(env), ...fields] : ['HSET', key(env), ...fields.flatMap((f) => [f, '0'])]],
    { env },
  );
  return true;
}
