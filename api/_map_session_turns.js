// api/_map_session_turns.js
// Whose turn it is in a planning session (api/_map_session.js; owner, 2026-12-14). Pure rules,
// no store: the handler reads the session, asks these, and saves the answer in one step.
//
// Modes (a Steward picks one, and can switch during the session):
//   rounds   the alliances take turns in NAP rank order, the same order every round (owner)
//   free     any alliance's officers pick at any time
//   steward  the Steward gives the turn to an alliance, as often as they like
// Limits (owner): picks per turn, a most squares per alliance (0: none), a turn timer in
// seconds (0: none; the turn passes on when it runs out). Only unclaimed squares can be picked.
//
// The turn's state: { mode, perTurn, max, timer, idx, round, turn: { tag, left, deadline } | null,
// done } — idx is the turn's place in the order (rounds), done when no alliance can pick.

import { SEASON2_SQUARE } from './_map_seasons.js';
import s1Cities from './_cities_data.js';

export const MODES = ['rounds', 'free', 'steward'];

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
    timer: Number(input.timer) > 0 ? int(input.timer, 30, 1800, 120) : 0,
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

const newTurn = (tag, state, now) => ({
  tag,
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
 * ('not_listed' | 'taken' | 'not_your_turn' | 'waiting' | 'max_reached' | 'done').
 */
export function pickProblem(state, tag, square, { order, live, changes, facts }) {
  if (!order.includes(tag)) return 'not_listed';
  if (ownerOf(square, live, changes) !== 'Unclaimed') return 'taken';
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
