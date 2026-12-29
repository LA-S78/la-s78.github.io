// api/_lantern_pool.js
// Which events the dice may bring (owner, 2026-12-29: "ideally a Steward can edit the event pool,
// enabling and disabling individual events or categories, or enabling 'seasonal mode'").
//
// Stored in the Redis hash `ln:<deployment>:pool`, one field a switch ('1' = on, '0' = off): an
// event's kind, `seasonal` or `split`. One field a change, so two Stewards at once don't undo each other.
// Nothing stored for an event: on if it's in STARTS_ON, else off, so one added later starts off.
//
// Seasonal mode (on unless switched off): a group with `scenes` waits for one of them to be the
// scene shown (by the date, or a Steward's choice). Only the dice ask: a Steward's own start, a
// rescue caravan (owed for a lost fire, not rolled) and an event already running are left alone.
//
// Split between categories (on unless switched off; owner, 2026-12-29: "adding a toggle - roll all
// events equally, or roll between categories"): on, each group is as likely as the next, however
// few events it has; off, each event is.

import { store } from './_map_session.js';
import { lanternPrefix } from './_lantern.js';
import { EVENT_GROUPS, STARTS_ON } from './_lantern_events.js';

const SEASONAL = 'seasonal';
const SPLIT = 'split';
const MODES = [SEASONAL, SPLIT];
const key = (env) => `${lanternPrefix(env)}pool`;

/** The switches from the stored hash (a flat list): { seasonal, split, off: [kinds] } (pure). */
export function poolOf(flat, groups = EVENT_GROUPS) {
  const set = new Map();
  for (let i = 0; i + 1 < (flat || []).length; i += 2) set.set(flat[i], String(flat[i + 1]));
  const on = (k) => (set.has(k) ? set.get(k) !== '0' : MODES.includes(k) || STARTS_ON.includes(k));
  return {
    seasonal: on(SEASONAL),
    split: on(SPLIT),
    off: groups.flatMap((g) => g.kinds).filter((k) => !on(k)),
  };
}

/**
 * What the dice may bring in this scene (pure): the kinds switched on, a list per group. A group
 * with none on, or waiting for its scene, is left out, so it takes no share of the dice.
 * Not split between groups: all in one list, each event as likely as the next.
 */
export function groupsFor({ seasonal, split, off }, theme, groups = EVENT_GROUPS) {
  const lists = groups
    .filter((g) => !seasonal || !g.scenes || g.scenes.includes(theme))
    .map((g) => g.kinds.filter((k) => !off.includes(k)))
    .filter((kinds) => kinds.length);
  return split || lists.length < 2 ? lists : [lists.flat()];
}

/** For the Stewards' card (pure): the groups that have events, each event on or off. */
export function poolView({ seasonal, split, off }, groups = EVENT_GROUPS) {
  return {
    seasonal,
    split,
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
 * A Steward's switch: `what` is an event's kind, a group's id (all of its events), 'seasonal' or
 * 'split'.
 * False for anything else.
 */
export async function savePool(what, on, { env = process.env, groups = EVENT_GROUPS } = {}) {
  const fields = MODES.includes(what)
    ? [what]
    : groups.find((g) => g.id === what)?.kinds ||
      (groups.some((g) => g.kinds.includes(what)) ? [what] : []);
  if (!fields.length) return false;
  await store([['HSET', key(env), ...fields.flatMap((f) => [f, on ? '1' : '0'])]], { env });
  return true;
}
