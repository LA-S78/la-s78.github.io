// api/_board_follow.js
// The planning board keeping up with the live map (owner, 2026-12-30; the permanent board, part
// 2, docs/DECISIONS.md). Pure rules, no store: api/_map_session.js (followLiveMap) reads the
// board and the live map, asks this, and saves the answer in one step.
//
// A board keeps the live map's owners and the alliances' NAP order as it last saw them. When
// they have changed since:
//   - a planned square that now belongs to who it was planned for is no longer a change;
//   - a planned square that went to someone else on the live map: the live map wins, the plan
//     for it is dropped, and What happened says so (one that was only freed stays planned);
//   - the order follows the NAP ranks, and the turn stays with its alliance (it passes on when
//     that alliance has left the order, or may pick no more);
//   - a renamed alliance's squares, turn and place in the order take its new tag.

import { advance, boardFacts, canTake, keepPause, reopen } from './_map_session_turns.js';

const FREE = 'Unclaimed';
const LOST_LINES = 20; // squares named in What happened, at most
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ownersDiffer = (a, b) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((s) => (a[s] || '') !== (b[s] || ''));

/** The turn on today's order and board; the same object when nothing about it changed. */
function turnNow(t, oldOrder, order, facts, now) {
  if (!t) return t;
  if (t.mode === 'free') {
    const done = facts.unclaimed === 0;
    return Boolean(t.done) === done ? t : { ...t, done };
  }
  let next = t;
  const tag = t.turn?.tag;
  const stays = tag && order.includes(tag) && canTake(tag, t, facts);
  if (t.mode === 'rounds') {
    // Its place in the order: its alliance's, or that of the nearest one before it still there
    let idx = -1;
    for (let i = Math.min(t.idx, oldOrder.length - 1); i >= 0 && idx < 0; i--)
      idx = order.indexOf(oldOrder[i]);
    next = { ...t, idx };
  }
  if (tag && !stays) next = keepPause(t, advance(next, order, facts, now), now);
  else if (t.done) next = keepPause(t, reopen(next, order, facts, now), now);
  return same(next, t) ? t : next;
}

/**
 * What a board becomes on the live map as it is now, or null when nothing has changed.
 * @param {object} board { meta, changes, turn } as stored
 * @param {object} map { live, order, tagNow } (tagNow: a tag's current one after a rename)
 * @returns {null | { meta, turn, gone, renamed, log, stale, noUndo }} gone: squares no longer
 *   changes; renamed: { square: change } to save again; log: entries, oldest first; stale:
 *   squares whose Undo entries no longer make sense; noUndo: none of them do
 */
export function followMap({ meta, changes, turn }, map, now) {
  const tagNow = (tag) => (!tag || tag === FREE ? tag : map.tagNow?.(tag) || tag);
  const order = map.order || [];
  const live = map.live || {};
  const oldOrder = (meta.order || []).map(tagNow);
  const oldLive = Object.fromEntries(
    Object.entries(meta.live || {}).map(([s, tag]) => [s, tagNow(tag)]),
  );
  const moved = ownersDiffer(oldLive, live);
  const left = {};
  const renamed = {};
  const gone = [];
  const lost = [];
  let landed = 0;
  for (const [square, c] of Object.entries(changes)) {
    const to = tagNow(c.to);
    const owner = live[square] || FREE;
    if (owner === to) {
      gone.push(square);
      if (moved.includes(square)) landed += 1;
    } else if (moved.includes(square) && owner !== FREE) {
      gone.push(square);
      lost.push({ kind: 'lost', by: '', at: now, square, tag: to, owner });
    } else {
      left[square] = to === c.to ? c : { ...c, to };
      if (to !== c.to) renamed[square] = left[square];
    }
  }
  const facts = boardFacts(meta.season, live, left);
  const named =
    turn?.turn && tagNow(turn.turn.tag) !== turn.turn.tag
      ? { ...turn, turn: { ...turn.turn, tag: tagNow(turn.turn.tag) } }
      : turn;
  const nextTurn = turnNow(named, oldOrder, order, facts, now);
  const nextMeta = { ...meta, order, live };
  // When the owners last changed: pages load the live map again (js/map-session.js)
  if (moved.length) nextMeta.followed = now;
  if (same(nextMeta, meta) && !gone.length && nextTurn === turn && !Object.keys(renamed).length)
    return null;
  const log = lost.slice(-LOST_LINES);
  if (landed) log.push({ kind: 'landed', by: '', at: now, n: landed });
  return {
    meta: nextMeta,
    turn: nextTurn,
    gone,
    renamed,
    log,
    stale: [...new Set([...gone, ...moved])],
    // Undo gives a turn back by its place in the order, and squares by the tag as it was
    noUndo:
      !same(oldOrder, meta.order || []) ||
      Object.keys(renamed).length > 0 ||
      (turn?.mode !== 'free' && !same(oldOrder, order)),
  };
}
