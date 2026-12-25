// api/_map_session_turns.js
// Whose turn it is in a planning session (api/_map_session.js; owner, 2026-12-14). Pure rules,
// no store: the handler reads the session, asks these, and saves the answer in one step.
//
// Modes (a Steward picks one, and can switch during the session):
//   rounds   the alliances take turns in NAP rank order, the same order every round (owner)
//   free     any alliance's officers pick at any time
//   steward  the Steward gives the turn to an alliance, as often as they like
// Limits (owner): picks per turn, a most squares per alliance (0: none), a turn timer in
// seconds (0: none; the turn passes on when it runs out): minutes when people plan together,
// up to a day on the standing board (step 6a). Only unclaimed squares can be picked.
//
// The turn's state: { mode, perTurn, max, timer, idx, round, turn: { tag, left, deadline, rest }
// | null, done, paused } — idx is the turn's place in the order (rounds), done when no alliance
// can pick. Paused (a Steward, 2026-12-14): no picks, and the turn's timer stops (`rest`: the
// milliseconds it had left, given back on Resume).

import { SEASON2_SQUARE } from './_map_seasons.js';
import s1Cities from './_cities_data.js';

export const MODES = ['rounds', 'free', 'steward'];
/** The longest turn: a day (the standing board, step 6a: alliances in other time zones). */
export const MAX_TIMER = 24 * 3600;
/** Turns run out in one go at most this many at a time (the next touch carries on). */
const RUN_OUT_MAX = 200;

const COLS = 'ABCDEFGHIJKLM';
const S2_SQUARES = [...COLS].flatMap((c) =>
  Array.from({ length: 13 }, (_, i) => `S2_${c}${i + 1}`),
);
const S1_SQUARES = Object.keys(s1Cities);

/** Every square of that season's map. */
export const allSquares = (season) => (season === 2 ? S2_SQUARES : S1_SQUARES);
export const isS2Square = (s) => SEASON2_SQUARE.test(s);

const int = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

/** A Steward's choices, kept within sensible bounds. */
export function cleanSettings(input = {}) {
  return {
    mode: MODES.includes(input.mode) ? input.mode : 'rounds',
    perTurn: int(input.perTurn, 1, 10, 1),
    max: int(input.max, 0, 169, 0),
    timer: Number(input.timer) > 0 ? int(input.timer, 30, MAX_TIMER, 120) : 0,
    // Ping each alliance in the NAP server's planning channel when its turn starts (step 6c)
    ping: input.ping !== false && input.ping !== 'false',
  };
}

/** A square's owner on the board: the session's change, else the live map's. */
export function ownerOf(square, live = {}, changes = {}) {
  if (changes[square]) return changes[square].to || 'Unclaimed';
  return live[square] || 'Unclaimed';
}

/** What the board looks like now: { holdings(tag), unclaimed (count) }. */
export function boardFacts(season, live = {}, changes = {}) {
  const held = {};
  let unclaimed = 0;
  for (const square of allSquares(season)) {
    const owner = ownerOf(square, live, changes);
    if (owner === 'Unclaimed') unclaimed += 1;
    else held[owner] = (held[owner] || 0) + 1;
  }
  return { holdings: (tag) => held[tag] || 0, unclaimed };
}

/** Whether this alliance may still pick at all (under its most squares, squares left). */
export function canTake(tag, state, facts) {
  return facts.unclaimed > 0 && (!state.max || facts.holdings(tag) < state.max);
}

// started: when this turn began, which tells a new turn from the same one (a ping per turn)
const newTurn = (tag, state, now) => ({
  tag,
  started: now,
  left: state.perTurn,
  deadline: state.timer ? now + state.timer * 1000 : null,
});

/** The next turn in Rounds, from the current place in the order; done when nobody can pick. */
function nextInRounds(state, order, facts, now) {
  const n = order.length;
  for (let step = 1; step <= n; step++) {
    const pos = state.idx + step;
    const tag = order[pos % n];
    if (canTake(tag, state, facts)) {
      return {
        ...state,
        idx: pos % n,
        round: state.round + (pos >= n ? 1 : 0), // past the last alliance: the next round
        turn: newTurn(tag, state, now),
        done: false,
      };
    }
  }
  return { ...state, turn: null, done: true };
}

/** The state when a session starts or its mode changes. */
export function firstTurn(settings, order, facts, now) {
  const state = { ...cleanSettings(settings), idx: -1, round: 1, turn: null, done: false };
  if (state.mode === 'rounds') return nextInRounds(state, order, facts, now);
  if (state.mode === 'free') return { ...state, done: facts.unclaimed === 0 };
  return state; // steward: waits for the Steward to give the turn
}

/** The turn is used up, skipped or timed out: the next one (Rounds), else none. */
export function advance(state, order, facts, now) {
  if (state.mode === 'rounds') return nextInRounds(state, order, facts, now);
  return { ...state, turn: null, done: state.mode === 'free' ? facts.unclaimed === 0 : false };
}

/**
 * A finished board that has room again (a Steward freed a square, or raised the most squares):
 * picking goes on (2026-12-23: it stayed "done" until the mode was switched away and back).
 * Rounds carry on from their place in the order. Any other state comes back as it is.
 */
export function reopen(state, order, facts, now) {
  if (!state.done) return state;
  if (state.mode === 'rounds') return nextInRounds(state, order, facts, now);
  if (state.mode === 'free') return { ...state, done: facts.unclaimed === 0 };
  return state;
}

/** The Steward gives the turn to an alliance (Steward's call, or a jump in Rounds). */
export function giveTurn(state, tag, order, now) {
  const idx = order.indexOf(tag);
  if (idx < 0 || state.mode === 'free') return null;
  return {
    ...state,
    idx: state.mode === 'rounds' ? idx : state.idx,
    turn: newTurn(tag, state, now),
    done: false,
  };
}

/**
 * Turns whose time ran out since the board was last touched (step 6a: nobody needs to be
 * watching; whoever touches it next moves it on). Each ran-out turn ends at its deadline and
 * the next one starts there, so a 6-hour turn that nobody took still ends on time. Returns
 * { state, ran: [{ tag, at }] } (ran: empty when nothing ran out).
 */
export function runOut(state, order, facts, now) {
  let s = state;
  const ran = [];
  while (!s.paused && s.turn?.deadline && now >= s.turn.deadline) {
    if (ran.length >= RUN_OUT_MAX) {
      // Away for very long: the turn starts afresh now
      s = { ...s, turn: { ...s.turn, deadline: now + s.timer * 1000 } };
      break;
    }
    ran.push({ tag: s.turn.tag, at: s.turn.deadline });
    s = advance(s, order, facts, s.turn.deadline);
  }
  return { state: s, ran };
}

/**
 * The turn to tell an alliance about (step 6c: a ping in Discord), or null: a turn that has
 * just started, in Rounds or Steward's call, not paused (Resume tells the turn it starts again).
 */
export function turnToPing(before, after, { resumed = false } = {}) {
  const t = after?.turn;
  if (!t || after.paused || after.done || after.mode === 'free' || after.ping === false)
    return null;
  if (!resumed && before?.turn && before.turn.started === t.started && before.turn.tag === t.tag)
    return null;
  return t;
}

/** New limits mid-session: the same mode keeps its place; another mode starts afresh. */
export function changeSettings(state, settings, order, facts, now) {
  const next = cleanSettings(settings);
  if (next.mode !== state.mode) return firstTurn(next, order, facts, now);
  const out = { ...state, ...next };
  if (out.turn) {
    out.turn = {
      ...out.turn,
      left: Math.min(out.turn.left, next.perTurn),
      deadline: next.timer ? now + next.timer * 1000 : null,
    };
  }
  return out;
}

/**
 * Whether this alliance may pick this square now: null, or why not
 * ('not_listed' | 'taken' | 'paused' | 'not_your_turn' | 'waiting' | 'max_reached' | 'done').
 */
export function pickProblem(state, tag, square, { order, live, changes, facts }) {
  if (!order.includes(tag)) return 'not_listed';
  if (ownerOf(square, live, changes) !== 'Unclaimed') return 'taken';
  if (state.paused) return 'paused';
  if (state.done) return 'done';
  if (state.mode !== 'free') {
    if (!state.turn) return 'waiting';
    if (state.turn.tag !== tag) return 'not_your_turn';
  }
  if (state.max && facts.holdings(tag) >= state.max) return 'max_reached';
  return null;
}

/** After a pick (facts already include it): one pick fewer, and the next turn once used up. */
export function afterPick(state, tag, order, facts, now) {
  if (state.mode === 'free') return { ...state, done: facts.unclaimed === 0 };
  const left = state.turn.left - 1;
  if (left > 0 && canTake(tag, state, facts)) return { ...state, turn: { ...state.turn, left } };
  return advance({ ...state, turn: { ...state.turn, left: 0 } }, order, facts, now);
}

/** Paused: no picks, and the turn's timer stops with what it had left. */
export function pauseTurn(state, now) {
  if (state.paused) return state;
  const turn = state.turn
    ? {
        ...state.turn,
        deadline: null,
        rest: state.turn.deadline ? Math.max(0, state.turn.deadline - now) : null,
      }
    : null;
  return { ...state, paused: true, turn };
}

/** Resumed: picks again, the turn's timer going on from where it stopped. */
export function resumeTurn(state, now) {
  if (!state.paused) return state;
  const { paused: _p, ...rest } = state;
  if (!state.turn) return { ...rest, turn: null };
  const { rest: left, ...turn } = state.turn;
  return {
    ...rest,
    turn: { ...turn, deadline: left !== null && left !== undefined ? now + left : null },
  };
}

/** A turn change made while paused (Skip, give, Rules) stays paused, its timer full. */
export const keepPause = (before, next, now) =>
  before.paused ? pauseTurn({ ...next, paused: false }, now) : next;

/**
 * Where the turns stand, without the timer or the pause: undoing a pick gives the turn back
 * only if this hasn't changed since (api/_map_session.js, Undo).
 */
export function turnKey(state) {
  const t = state?.turn;
  return JSON.stringify([
    state?.mode,
    state?.perTurn,
    state?.max,
    state?.timer,
    state?.idx,
    state?.round,
    Boolean(state?.done),
    t ? t.tag : null,
    t ? t.left : null,
  ]);
}

/** The turn before an undone pick, with a fresh timer (and paused if the session is). */
export function turnBack(before, current, now) {
  const turn = before.turn
    ? { ...before.turn, deadline: before.timer ? now + before.timer * 1000 : null }
    : null;
  if (turn) delete turn.rest;
  const { paused: _p, ...state } = before;
  return keepPause(current, { ...state, turn }, now);
}
