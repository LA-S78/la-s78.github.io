// The planning board (owner, 2026-12-14; Season 2's map, steps 5 and 6,
// docs/STANDING-BOARD-PLAN.md).
//
// One board per season's map for the whole server (step 6a), open until a Steward closes it
// (Season 2's is always open: the server opens one when there is none, and a Steward starts it
// again instead of closing it; owner, 2026-12-31):
// alliances in other time zones drop in, take their turn and leave. Shown on the Territory map,
// in the Discord Activity and on the website (step 6d), to R4s, R5s and Stewards only (the
// server refuses everyone else, who see the regular maps; their pages don't even ask). The board lives on the server (api/_map_session.js); this page
// asks for it every few seconds (Vercel can't keep a live connection open):
//   - every 2.5 s (5 s when it isn't this alliance's turn) while things happen, slowing step by
//     step to once a minute while nothing changes;
//   - who's here is sent and fetched every 2 minutes;
//   - nothing while Discord is in the background, and nothing after 30 minutes without a tap
//     or key (a "Carry on" button starts it again), so a forgotten Activity doesn't use up the
//     free allowances.
// A turn whose time runs out moves on at the server when anyone next touches the board, so
// nobody needs to be watching. The board is shown through js/map.js (showBoard / hideBoard),
// in Planner Mode's colours; this device's own plan is left as it was and comes back when the
// board closes.
//
// Picking (step 5b, owner): the alliances' R4/R5 tap unclaimed squares for their alliance, by
// the board's rules (api/_map_session_turns.js): Rounds (NAP rank order, the same every
// round), Free pick, or Steward's call; with picks per turn, a most squares per alliance and a
// turn timer (minutes, or hours for alliances in other time zones). Stewards set the rules,
// give or skip turns, and can change any square.

import {
  showBoard,
  hideBoard,
  boardShown,
  mapSeason,
  getCityById,
  getCityOwner,
  getAllianceColor,
  cities,
  holdSquare,
  heldTerritory,
  boardLooking,
  refreshLiveMap,
  toggleFullscreen,
  mapFullscreen,
} from './map.js';
import { launchQuery, connect } from './activity-frame.js';

const tm = (key, vars) => window.t(`map_planner.${key}`, vars);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const ic = (name) => (window.uiIcon ? window.uiIcon(name, 'solo') : '');

const OPEN_MS = 2500; // Stewards, and officers whose alliance may pick now
const SLOW_MS = 5000; // everyone else while a board is open (owner: half the checks)
const QUIET_MS = 10000; // no board open
const MAX_MS = 60000; // slowest: once a minute while nothing changes (step 6a)
const SLOWER = 1.5; // each check that finds nothing new waits this much longer
const HERE_MS = 120000;
// With live updates (step 6b, Ably): a check now and then, as a safety net only
const PUSH_MS = 5 * 60 * 1000;
const PUSH_RETRY_MS = 60 * 1000; // a token that couldn't be fetched: tried again after this
const IDLE_MS = 30 * 60 * 1000;
const API = '/api/dashboard';
// Minutes when planning together, hours when alliances take their turns across time zones
const TIMERS = [0, 30, 60, 120, 180, 300, 600, 3600, 10800, 21600, 43200, 86400];

const pass = () => {
  try {
    return localStorage.getItem('auth-session') || '';
  } catch {
    return '';
  }
};
const userName = () => {
  try {
    return localStorage.getItem('auth-username') || '';
  } catch {
    return '';
  }
};
const avatar = () => {
  try {
    return localStorage.getItem('auth-avatar') || '';
  } catch {
    return '';
  }
};

// Inside the Discord Activity: the board opens the map fullscreen there (on the website it
// stays where it is on the page)
const inActivity = (() => {
  if (!document.documentElement.classList.contains('in-discord')) return false;
  return Boolean(new URLSearchParams(launchQuery()).get('instance_id'));
})();

/**
 * Whether this sign-in may see the board: R4s, R5s and Stewards (the server checks it again).
 * Members' pages never ask, so the website's many visitors cost nothing (step 6d).
 */
function mayPlan() {
  try {
    if (localStorage.getItem('auth-steward') === 'true') return true;
    return ['R4', 'R5'].includes(localStorage.getItem('auth-role'));
  } catch {
    return false;
  }
}

const state = {
  fullFor: null, // the board this page opened fullscreen for (openFullscreen)
  season: 0, // the map the board is for (the page's season)
  every: 0, // the wait before the next check (grows while nothing changes)
  rev: 0,
  liveAt: 0, // the board's `followed` that this page's live map is as new as
  joined: '', // the board this person joined (sessionId): kept for this tab
  board: null, // as the server sent it: { season, by, at, order, changes, turn, log }
  here: [],
  steward: false,
  me: { tag: '', officer: false },
  clock: 0, // server time minus this device's, for the countdown
  pending: {}, // squares sent and not yet in a board from the server: { square: tag }
  sent: {}, // the board's revision once each of them was saved: { square: rev }
  pollsSinceHere: 0,
  lastHere: 0,
  lastInput: Date.now(),
  timer: null,
  stopped: false, // not an R4, R5 or Steward, or no store: nothing more to ask
  paused: false, // away for 30 minutes
  failing: false,
  busy: false,
  setup: false, // the Steward's rules form is open (before starting, to change them, or
  // 'restart': to start the board again)
  orderTurn: '', // the turn the order was last scrolled to
  tickedFor: 0, // the deadline this page already said was up
  picking: false, // a pick on its way to the server
  used: null, // this month's use of the store (Stewards, in the start form)
  cap: 0,
  full: false, // this month's allowance is used up: nothing more is asked
  draft: null, // the open form's choices, kept when opening fails
  live: null, // live updates (Ably): { realtime, channel, closed } while connecting or connected
  pushed: false, // connected: changes arrive by themselves, checks are rare
  noPush: false, // the site has no live updates set up: checks only
  pushAfter: 0, // when to try live updates again after a failure
};

function container() {
  return document.getElementById('map-container');
}

async function api(method, body) {
  const headers = { Authorization: `Bearer ${pass()}` };
  let url = API;
  const init = { method, headers, cache: 'no-store' };
  if (method === 'GET') {
    url += `?${new URLSearchParams(body)}`;
  } else {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify({ ...body, season: state.season });
  }
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

const squareName = (id) => getCityById(id)?.name || id;
const turnState = () => state.board?.turn || null;

/** The board as js/map.js shows it: { season, changes, canEdit, assign, tap }. */
// A board opens in fullscreen (owner, 2026-12-14: an Activity is for the map, and the window's
// size is anyone's guess), once per board and page, so the checks don't pull anyone back
// into it. Someone who leaves fullscreen stays out of it for that board, on this tab (also
// after the Portal and back). Fullscreen opened here closes with the board.
const EXIT_KEY = 'map-session-left-fullscreen';
const sessionId = () => (state.board ? `s${state.board.season}:${state.board.at}` : '');
function leftFullscreen() {
  try {
    return sessionStorage.getItem(EXIT_KEY) === sessionId();
  } catch {
    return false;
  }
}
// An open board waits in a strip above the map until someone joins it (owner, 2026-12-30: it took
// over the map of every R4, R5 and Steward, so it couldn't stay open for good). Kept for this
// tab, so a reload or another page and back stays on the board.
const JOIN_KEY = 'map-board-joined';
function joined() {
  const id = sessionId();
  if (!id) return false;
  if (state.joined === id) return true;
  try {
    if (sessionStorage.getItem(JOIN_KEY) === id) state.joined = id;
  } catch {
    // storage refused: this page only
  }
  return state.joined === id;
}
function setJoined(on) {
  state.joined = on ? sessionId() : '';
  try {
    if (on) sessionStorage.setItem(JOIN_KEY, state.joined);
    else sessionStorage.removeItem(JOIN_KEY);
  } catch {
    // storage refused: this page only
  }
}
/** Onto the board, or back to this person's own map (the board stays open for the rest). */
function join(on) {
  setJoined(on);
  state.setup = false;
  state.lastHere = 0;
  applyBoard();
  presence();
  render(true);
  container()
    ?.querySelector(`.map-session [data-session="${on ? 'leave' : 'join'}"]`)
    ?.focus({ preventScroll: true });
  if (!state.pushed) schedule(0); // counted among those here at once
}

function openFullscreen() {
  const id = sessionId();
  if (!inActivity || !id || state.fullFor === id) return;
  state.fullFor = id;
  if (!leftFullscreen() && !mapFullscreen()) toggleFullscreen();
}
function closeOwnFullscreen() {
  if (state.fullFor && mapFullscreen()) toggleFullscreen();
  state.fullFor = null;
}
document.addEventListener('map:fullscreen', (e) => {
  const id = sessionId();
  if (!id || state.fullFor !== id) return;
  try {
    if (e.detail?.on) sessionStorage.removeItem(EXIT_KEY);
    else sessionStorage.setItem(EXIT_KEY, id);
  } catch {
    // storage refused: this page only
  }
});

/**
 * Whether the live map changed after this page loaded it (the board says when it last saw the
 * owners change): squares accepted since are no longer among the board's changes, so they'd look
 * unclaimed on the old copy.
 */
function liveIsOld() {
  state.liveAt ||= performance.timeOrigin + state.clock;
  return (state.board?.followed || 0) > state.liveAt;
}

let refreshing = false;
function applyBoard({ loaded = false } = {}) {
  if (joined() && !loaded && liveIsOld()) {
    if (!refreshing) {
      refreshing = true;
      const followed = state.board.followed;
      refreshLiveMap()
        .then(() => {
          state.liveAt = followed;
        })
        .catch((err) => console.warn('Live map not loaded again:', err.message)) // next check
        .finally(() => {
          refreshing = false;
          applyBoard({ loaded: true });
          render();
        });
    }
    if (boardShown()) return; // as it was until the new map is here
  }
  if (!joined()) {
    if (boardShown()) {
      hideBoard();
      closeOwnFullscreen();
    }
    return;
  }
  const changes = {};
  for (const [square, c] of Object.entries(state.board.changes || {})) changes[square] = c.to;
  Object.assign(changes, state.pending);
  // sent: the Steward sent the board as a proposal (js/map.js Submit Plan): in the log for all
  const sent = (n) => stewardAction('map-session-sent', { n });
  showBoard({ season: state.board.season, changes, canEdit: state.steward, assign, tap, sent });
  openFullscreen();
  // The chosen square again, in its new colour and owner
  const held = heldTerritory();
  if (held) holdSquare(held);
}

/** A Steward's change (the Change to box, or tapping through the alliances). */
async function assign(square, tag) {
  state.pending[square] = tag;
  delete state.sent[square]; // (an earlier save's mark isn't this one's)
  const r = await api('POST', { action: 'map-session-set', square, to: tag }).catch(() => null);
  if (!r?.ok) failed(square, r);
  else saved(square, r);
  soon(300); // everyone's copy, ours included, comes from the next check (or live update)
}

/** Our square was saved: a board at that revision or later has it, or what came after it. */
function saved(square, r) {
  const rev = Number(r?.json?.rev);
  if (Number.isFinite(rev) && state.pending[square] !== undefined) state.sent[square] = rev;
}

function failed(square, r) {
  if (square) {
    delete state.pending[square];
    delete state.sent[square];
  }
  state.rev = -1; // the board again on the next check
  window.siteDialog?.notice(r?.json?.error || tm('board_failed'), { tone: 'error' });
  applyBoard();
}

/**
 * A tap on a square during a session (true: handled here). Not for Stewards (false: their
 * change, through the planner's own tap). Everyone else's tap chooses the square: it stays in
 * the card below the map, where an R4/R5 picks it with the Pick button (owner: a button in the
 * card, not a pop-up, so a mis-tap on a phone picks nothing).
 */
function tap(square) {
  if (state.steward) return false;
  holdSquare(square);
  cardAction();
  return true;
}

/** Why this square can't be picked now (null: it can), as the page sees it. */
function pickProblem(square) {
  const t = turnState();
  if (getCityOwner(square) !== 'Unclaimed') return tm('session_taken');
  if (t.paused) return tm('session_on_hold_pick');
  if (t.done) return tm('session_over');
  if (t.mode !== 'free' && !t.turn) return tm('session_waiting_line');
  if (t.mode !== 'free' && t.turn.tag !== state.me.tag)
    return tm('session_not_your_turn', { tag: t.turn.tag });
  if (t.max && (holdings()[state.me.tag] || 0) >= t.max)
    return tm('session_at_most', { tag: state.me.tag, n: t.max });
  return null;
}

/** The card's Pick button, or why not, for the chosen square (officers only). */
function cardAction() {
  const card = document.getElementById('territory-info-card');
  if (!card) return;
  let box = card.querySelector('.info-action');
  if (!box) {
    box = document.createElement('div');
    box.className = 'info-action';
    card.append(box);
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-pick], button[data-unpick]');
      if (!btn || btn.disabled) return;
      if (btn.dataset.unpick) unpick(btn.dataset.unpick);
      else pick(btn.dataset.pick);
    });
  }
  const square = heldTerritory();
  const t = turnState();
  let html = '';
  if (square && joined() && t && !state.steward && state.me.officer) {
    const look = boardLooking();
    if (look && look !== 'board') {
      html = `<span class="info-action-note">${esc(tm('board_look_pick'))}</span>`;
      if (box.innerHTML !== html) box.innerHTML = html;
      return;
    }
    const mine =
      getCityOwner(square) === state.me.tag &&
      (state.pending[square] || state.board.changes?.[square]?.to === state.me.tag);
    const problem = mine ? tm('session_picked', { tag: state.me.tag }) : pickProblem(square);
    const back = mine && mayUnpick(square);
    html = problem
      ? `<span class="info-action-note${mine ? ' is-done' : ''}">${esc(problem)}</span>${back ? `<button type="button" class="draft-btn" data-unpick="${esc(square)}"${state.picking ? ' disabled' : ''}>${esc(tm('board_take_back'))}</button>` : ''}`
      : `<button type="button" class="draft-btn info-pick" data-pick="${esc(square)}"${state.picking ? ' disabled' : ''}>${esc(tm('session_pick_for', { tag: state.me.tag }))}</button>`;
  }
  if (box.innerHTML !== html) box.innerHTML = html;
}

/**
 * Whether this officer may take the pick back: their alliance's, in the server's copy. When
 * alliances take turns, only the latest change (the server checks the turn hasn't moved on).
 */
function mayUnpick(square) {
  const c = state.board.changes?.[square];
  if (!c?.pick || c.to !== state.me.tag || state.pending[square] !== undefined) return false;
  const t = turnState();
  if (t.paused) return false;
  const last = state.board.log?.[0];
  return t.mode === 'free' || (last?.kind === 'pick' && last.square === square);
}

const pick = (square) => officerChange('map-session-pick', square, state.me.tag);
/** The square as it was before the pick: free (only unclaimed squares can be picked). */
const unpick = (square) => officerChange('map-session-unpick', square, 'Unclaimed');

async function officerChange(action, square, to) {
  state.picking = true;
  state.pending[square] = to;
  delete state.sent[square];
  applyBoard();
  cardAction();
  const r = await api('POST', { action, square }).catch(() => null);
  state.picking = false;
  if (!r?.ok) failed(square, r);
  else saved(square, r);
  cardAction();
  soon(200);
}

async function stewardAction(action, body = {}) {
  const r = await api('POST', { action, ...body }).catch(() => null);
  if (!r?.ok) {
    window.siteDialog.notice(r?.json?.error || tm('board_failed'), { tone: 'error' });
    state.rev = -1;
  }
  soon(0);
  return r;
}

/**
 * After this page's own change: the board again soon, from a check, unless live updates are
 * connected (the server sends it to everyone, us included). A failure always checks.
 */
function soon(ms) {
  if (state.pushed && state.rev >= 0) return;
  schedule(ms);
}

async function poll() {
  state.timer = null;
  if (state.stopped || state.paused || state.full) return;
  if (document.hidden || !pass()) return;
  if (Date.now() - state.lastInput > IDLE_MS && state.board) {
    state.paused = true;
    stopPush(); // the connection closes too; Carry on opens it again
    render();
    return;
  }
  const season = state.season;
  const query = { 'map-session': 'poll', season: String(season), rev: String(state.rev) };
  if (state.wantUsage) {
    query.usage = '1';
    state.wantUsage = false;
  }
  state.pollsSinceHere += 1;
  const hereDue = state.board && Date.now() - state.lastHere >= HERE_MS;
  if (hereDue) {
    // Not joined: who's on it, without being counted among them
    query.polls = String(state.pollsSinceHere);
    query.here = joined() ? '1' : 'look';
    if (joined()) query.avatar = avatar();
  }
  let r = null;
  try {
    r = await api('GET', query);
  } catch {
    r = null;
  }
  if (season !== state.season) return; // the other season's map meanwhile: its own check
  if (r && (r.status === 401 || r.status === 403 || r.json?.code === 'no_store')) {
    // Not signed in, not an R4, R5 or Steward, or not set up: the regular maps only
    state.stopped = true;
    state.board = null;
    applyBoard();
    render();
    return;
  }
  const wasFailing = state.failing;
  state.failing = !r?.ok;
  if (r?.ok) {
    const j = r.json;
    state.steward = Boolean(j.steward);
    state.me = j.me || state.me;
    if (j.now) state.clock = j.now - Date.now();
    if (j.used !== undefined) {
      state.used = j.used;
      state.cap = j.cap || 0;
      showUse();
      if (j.full) {
        // This month's allowance is used up: nothing more is asked until the page is opened
        // again next month
        state.full = true;
        render(true);
        return;
      }
    }
    if (hereDue) {
      state.lastHere = Date.now();
      state.pollsSinceHere = 0;
      if (!state.pushed) state.here = j.here || []; // with live updates: Ably's presence
    }
    if ('board' in j || j.rev !== state.rev) state.every = 0; // something happened: quick again
    if ('board' in j) takeBoard(j);
    else state.rev = j.rev;
    if (!state.live && !state.noPush && Date.now() >= state.pushAfter) startPush();
  }
  if (r?.ok || wasFailing !== state.failing) render();
  schedule();
}

/** The board from the server (a check, or a live update): shown, with our own picks settled. */
function takeBoard(j) {
  const had = Boolean(state.board);
  const was = joined();
  const wasOn = sessionId();
  state.board = j.board;
  if (sessionId() !== wasOn) {
    // Another board (started again): squares on their way to the old one aren't on it
    state.pending = {};
    state.sent = {};
  }
  // Our own squares are in the server's copy now
  // …or were, and someone has changed or undone them since (2026-12-24: a square of ours
  // changed by another before our next check stayed drawn as ours for good, over the
  // board, and went into the proposal)
  for (const square of Object.keys(state.pending)) {
    const there = j.board?.changes?.[square]?.to === state.pending[square];
    const past = state.sent[square] !== undefined && Number(j.rev) >= state.sent[square];
    if (there || past) {
      delete state.pending[square];
      delete state.sent[square];
    }
  }
  if (!j.board) {
    state.pending = {};
    state.sent = {};
  }
  state.rev = j.rev;
  if (had !== Boolean(j.board)) {
    announce(tm(j.board ? 'board_opened' : 'board_closed'));
    if (j.board && !state.pushed) state.lastHere = 0; // who's here at once
    state.setup = false;
  }
  if (was !== joined()) presence(); // the board joined was closed
  applyBoard();
}

/** A token for the board's live updates, or null when the site has none set up. */
async function pushToken(season) {
  const r = await api('GET', { 'map-session': 'token', season: String(season) });
  if (r.status === 503 && r.json?.code === 'no_push') return null;
  if (!r.ok || !r.json?.token) throw new Error(r.json?.error || `token ${r.status}`);
  return r.json;
}

/** Who's here, from Ably's presence: each person once, Stewards first, then by name. */
function hereFrom(members) {
  const seen = new Map();
  for (const m of members || []) {
    const d = m.data && typeof m.data === 'object' ? m.data : {};
    const name = String(d.name || '').slice(0, 64);
    if (!name || seen.has(m.clientId)) continue;
    const pic = String(d.avatar || '');
    seen.set(m.clientId, {
      uid: m.clientId,
      name,
      // Only a Discord profile picture (others' pages say what theirs is)
      avatar:
        /^https:\/\/cdn\.discordapp\.com\/(avatars\/\d+\/\w+|embed\/avatars\/\d)\.(png|webp|gif)(\?size=\d{2,4})?$/.test(
          pic,
        )
          ? pic
          : '',
      tag: String(d.tag || '').slice(0, 12),
      steward: d.steward === true,
    });
  }
  return [...seen.values()].sort(
    (a, b) => Number(b.steward) - Number(a.steward) || a.name.localeCompare(b.name),
  );
}

/**
 * Live updates (step 6b): the board's channel on Ably, which the server publishes every change
 * to (api/_board_push.js). While connected, changes arrive by themselves and the page checks
 * only every 5 minutes; who's here is Ably's presence. If it can't connect (not set up, Ably
 * down, or the Activity's URL mapping missing), the page keeps checking as before.
 */
async function startPush() {
  if (state.live || state.noPush || state.stopped || state.paused || state.full) return;
  const live = { closed: false, season: state.season };
  state.live = live;
  const retry = () => {
    if (state.live === live) state.live = null;
    state.pushAfter = Date.now() + PUSH_RETRY_MS;
  };
  let first;
  let lib;
  try {
    first = await pushToken(live.season);
    if (!first) {
      state.noPush = true;
      state.live = null;
      return;
    }
    // Inside Discord the connection goes through the Activity's URL mapping
    // (js/activity-frame.js), set up with Discord's SDK first
    if (document.documentElement.classList.contains('in-discord')) await connect();
    lib = await import('/js/ably.js');
  } catch {
    retry();
    return;
  }
  if (live.closed || state.live !== live) return;
  const { createClient, WebSocketTransport, FetchRequest, RealtimePresence } = lib;
  let token = first.token;
  const realtime = createClient({
    plugins: { WebSocketTransport, FetchRequest, RealtimePresence },
    clientId: first.clientId,
    // The first token is the one fetched above; later ones (an hour on) from /api again
    authCallback: (_params, done) => {
      if (token) {
        done(null, token);
        token = '';
        return;
      }
      pushToken(live.season).then(
        (t) => done(null, t?.token || null),
        (err) => done(err?.message || 'token', null),
      );
    },
    echoMessages: false,
    // Inside Discord only the mapped address can be reached
    ...(document.documentElement.classList.contains('in-discord') ? { fallbackHosts: [] } : {}),
  });
  live.realtime = realtime;
  realtime.connection.on((change) => {
    if (state.live !== live) return;
    const on = change.current === 'connected';
    if (on === state.pushed) return;
    state.pushed = on;
    // Connected: checks become rare. Lost: checking again at once, as before
    schedule(on ? undefined : 0);
    render();
  });
  const channel = realtime.channels.get(first.channel);
  live.channel = channel;
  channel.subscribe('board', (msg) => {
    const d = msg.data;
    if (state.live !== live || !d || typeof d.rev !== 'number' || d.rev <= state.rev) return;
    state.every = 0;
    takeBoard(d);
    render();
  });
  // Attached afresh (not resumed): messages may have been missed, so a check catches up
  channel.on('attached', (change) => {
    if (state.live === live && !change.resumed) schedule(0);
  });
  const refreshHere = () =>
    channel.presence
      .get()
      .then((members) => {
        if (state.live !== live) return;
        state.here = hereFrom(members);
        render();
      })
      .catch(() => {});
  live.refreshHere = refreshHere;
  channel.presence.subscribe(refreshHere).catch(() => {});
  if (joined()) presence();
  else refreshHere();
}

/** Counted among those on the board only once joined (and no longer after Leave). */
function presence() {
  const live = state.live;
  if (!live?.channel) return;
  const p = live.channel.presence;
  (joined()
    ? p.enter({ name: userName(), avatar: avatar(), tag: state.me.tag, steward: state.steward })
    : p.leave()
  )
    .then(live.refreshHere)
    .catch(() => {});
}

/** Live updates off (away, another season's map): checks take over. */
function stopPush() {
  const live = state.live;
  state.live = null;
  state.pushed = false;
  if (!live) return;
  live.closed = true;
  try {
    live.realtime?.close();
  } catch {
    // already closed
  }
}

/** The month's use, in the start form if it's open (without redrawing what's being filled in). */
function showUse() {
  const form = container()?.querySelector('form[data-session-form="start"]');
  if (!form || state.used === null || !state.cap) return;
  let line = form.querySelector('.map-session-use');
  if (!line) {
    line = document.createElement('p');
    line.className = 'map-session-hint map-session-use';
    form.append(line);
  }
  line.textContent = tm('board_month_use', {
    n: Math.min(100, Math.round((state.used / state.cap) * 100)),
  });
}

/**
 * The turn order is one line that scrolls sideways (owner: ten alliances took three rows on a
 * phone): back where it was, unless the turn moved on, when the alliance whose turn it is
 * comes into view. A fade at an edge says there's more.
 */
function scrollOrder(bar, scrolled) {
  const ol = bar.querySelector('.map-session-order');
  if (!ol) return;
  const turnTag = turnState()?.turn?.tag || '';
  const on = ol.querySelector('.is-turn');
  if (on && turnTag !== state.orderTurn) {
    ol.scrollLeft = on.offsetLeft - (ol.clientWidth - on.offsetWidth) / 2;
  } else {
    ol.scrollLeft = scrolled;
  }
  state.orderTurn = turnTag;
  const edges = () => {
    ol.classList.toggle('more-left', ol.scrollLeft > 2);
    ol.classList.toggle('more-right', ol.scrollLeft + ol.clientWidth < ol.scrollWidth - 2);
  };
  edges();
  ol.addEventListener('scroll', edges, { passive: true });
}

/** Whether this page should check often: Stewards, and officers whose alliance may pick now. */
function busy() {
  const t = turnState();
  if (!joined()) return false;
  if (state.steward) return true;
  if (!t || t.done || !state.me.officer) return false;
  return t.mode === 'free' || t.turn?.tag === state.me.tag;
}

/**
 * The next check: soon while things happen, each check that finds nothing new waiting longer,
 * up to a minute (step 6a: a board left open for days costs next to nothing while it's quiet).
 */
function schedule(ms) {
  clearTimeout(state.timer);
  if (state.stopped || state.paused || state.full) return;
  if (ms === undefined && state.pushed) {
    ms = PUSH_MS;
  } else if (ms === undefined) {
    const base = !state.board ? QUIET_MS : busy() ? OPEN_MS : SLOW_MS;
    state.every = state.every ? Math.min(MAX_MS, state.every * SLOWER) : base;
    ms = state.board && !state.lastHere ? 0 : state.every;
  } else {
    state.every = 0; // asked for now (a pick, a Steward's change): quick again after
  }
  state.timer = setTimeout(poll, ms);
}

function announce(text) {
  const live = container()?.querySelector('.map-session-live');
  if (live) live.textContent = text;
}

/** The rules form's values. */
function formSettings(form) {
  const v = (name) => form.querySelector(`[name="ms-${name}"]`)?.value;
  return {
    mode: v('mode'),
    from: v('from'),
    perTurn: Number(v('per-turn')) || 1,
    max: Number(v('max')) || 0,
    timer: Number(v('timer')) || 0,
    ping: !!form.querySelector('[name="ms-ping"]')?.checked,
  };
}

async function start(form) {
  const { from, ...settings } = formSettings(form);
  state.draft = { ...settings, from }; // kept if opening fails, so the form isn't reset
  state.busy = true;
  render(true);
  const r = await api('POST', { action: 'map-session-start', settings, from }).catch(() => null);
  state.busy = false;
  if (!r?.ok) {
    window.siteDialog.notice(r?.json?.error || tm('board_failed'), { tone: 'error' });
    state.rev = -1;
  } else {
    state.board = r.json.board;
    state.rev = r.json.rev;
    setJoined(true); // whoever opens it is on it
    presence();
    state.lastHere = 0;
    state.setup = false;
    applyBoard();
  }
  render(true);
  schedule(0);
}

/** Season 2's board, which never closes: a new one in its place, for everyone. */
async function restart(form) {
  const { from, ...settings } = formSettings(form);
  const ok = await window.siteDialog.confirm(tm('board_restart_confirm'), {
    ok: tm('board_restart'),
    danger: true,
  });
  if (!ok) return;
  const r = await api('POST', { action: 'map-session-restart', settings, from }).catch(() => null);
  if (!r?.ok) {
    window.siteDialog.notice(r?.json?.error || tm('board_failed'), { tone: 'error' });
    state.rev = -1;
  } else {
    takeBoard(r.json);
    setJoined(true); // whoever starts it is on it
    presence();
    state.lastHere = 0;
    state.setup = false;
    applyBoard();
  }
  render(true);
  schedule(0);
}

async function end() {
  const ok = await window.siteDialog.confirm(tm('board_close_confirm'), {
    ok: tm('board_close'),
    danger: true,
  });
  if (!ok) return;
  const r = await api('POST', { action: 'map-session-end' }).catch(() => null);
  if (!r?.ok) {
    window.siteDialog.notice(r?.json?.error || tm('board_failed'), { tone: 'error' });
  } else {
    state.board = null;
    state.pending = {};
    state.sent = {};
    state.rev = r.json.rev;
    applyBoard();
  }
  render(true);
  schedule(0);
}

/** One person in "N here": picture (or initial), name, alliance, and Steward. */
function person(p) {
  const pic = p.avatar
    ? `<img src="${esc(p.avatar)}" alt="" loading="lazy" decoding="async">`
    : `<span aria-hidden="true">${esc([...(p.name || '?')][0].toUpperCase())}</span>`;
  return `<li class="map-session-person"><span class="map-session-face${p.steward ? ' is-steward' : ''}">${pic}</span><span>${esc(p.name)}${p.tag ? ` <span class="map-session-held">[${esc(p.tag)}]</span>` : ''}</span>${p.steward ? `<span class="map-session-badge">${esc(tm('session_steward'))}</span>` : ''}</li>`;
}

const timerLabel = (sec) =>
  !sec
    ? tm('session_timer_off')
    : sec < 60
      ? tm('session_seconds', { n: sec })
      : sec < 3600
        ? tm('session_minutes', { n: sec / 60 })
        : tm('session_hours', { n: sec / 3600 });

/** The rules form: mode, picks per turn, most squares, turn timer, turn pings in Discord. */
function rulesForm(t, { starting, again = false }) {
  const first = { mode: mapSeason() === 2 ? 'free' : 'rounds', perTurn: 1, max: 0, timer: 120 };
  const s = t || state.draft || first;
  const opt = (value, label, on) =>
    `<option value="${value}"${on ? ' selected' : ''}>${esc(label)}</option>`;
  // Opening: from the live map, or carrying on from the last closed board's copy
  const from =
    starting || again
      ? `<label><span>${esc(tm('board_from'))}</span>
      <select name="ms-from">
        ${opt('live', tm('board_from_live'), s.from !== 'copy')}
        ${opt('copy', tm('board_from_copy'), s.from === 'copy')}
      </select></label>`
      : '';
  return `<form class="map-session-rules" data-session-form="${starting ? 'start' : again ? 'restart' : 'settings'}">
    ${from}
    <label><span>${esc(tm('session_mode'))}</span>
      <select name="ms-mode">
        ${opt('rounds', tm('session_mode_rounds'), s.mode === 'rounds')}
        ${opt('free', tm('session_mode_free'), s.mode === 'free')}
        ${opt('steward', tm('session_mode_steward'), s.mode === 'steward')}
      </select></label>
    <label><span>${esc(tm('session_per_turn'))}</span>
      <input name="ms-per-turn" type="number" min="1" max="10" value="${esc(s.perTurn)}" inputmode="numeric"></label>
    <label><span>${esc(tm('session_max'))}</span>
      <input name="ms-max" type="number" min="0" max="169" value="${esc(s.max || '')}" placeholder="${esc(tm('session_no_limit'))}" inputmode="numeric"></label>
    <label><span>${esc(tm('session_timer'))}</span>
      <select name="ms-timer">${TIMERS.map((sec) => opt(sec, timerLabel(sec), sec === s.timer)).join('')}</select></label>
    <label class="map-session-check"><input name="ms-ping" type="checkbox"${s.ping !== false ? ' checked' : ''}><span>${esc(tm('board_ping'))}</span></label>
    <div class="map-session-rules-buttons">
      <button type="submit" class="draft-btn map-session-go"${state.busy ? ' disabled' : ''}>${esc(tm(starting ? 'board_open_now' : again ? 'board_restart' : 'session_apply'))}</button>
      <button type="button" class="draft-btn" data-session="cancel">${esc(tm('session_cancel'))}</button>
    </div>
    <p class="map-session-hint">${esc(tm(starting ? 'board_rules_open_hint' : again ? 'board_restart_hint' : 'session_rules_hint', { season: tm(`season_${mapSeason()}`) }))}</p>
    ${starting && state.used !== null && state.cap ? `<p class="map-session-hint map-session-use">${esc(tm('board_month_use', { n: Math.min(100, Math.round((state.used / state.cap) * 100)) }))}</p>` : ''}
  </form>`;
}

/** Squares each alliance holds on the board (for "at its most" in the order). */
function holdings() {
  const held = {};
  for (const c of cities) {
    const owner = getCityOwner(c.id);
    if (owner && owner !== 'Unclaimed') held[owner] = (held[owner] || 0) + 1;
  }
  return held;
}

function countdown(t) {
  if (t?.paused) return '';
  const deadline = t?.turn?.deadline;
  if (!deadline) return '';
  const left = Math.max(0, Math.ceil((deadline - (Date.now() + state.clock)) / 1000));
  const two = (n) => String(n).padStart(2, '0');
  // Long turns: hours too (23:59:59)
  if (left >= 3600)
    return `${Math.floor(left / 3600)}:${two(Math.floor(left / 60) % 60)}:${two(left % 60)}`;
  return `${Math.floor(left / 60)}:${two(left % 60)}`;
}

/** Whose turn it is, in words. */
function turnLine(t) {
  if (!t) return '';
  if (t.paused) return tm('session_on_hold_line');
  if (t.done) return tm('session_over');
  if (t.mode === 'free') return tm('session_free_line');
  if (!t.turn) return tm('session_waiting_line');
  const vars = { tag: t.turn.tag, n: t.turn.left, round: t.round };
  if (!state.steward && t.turn.tag === state.me.tag && state.me.officer)
    return tm('session_your_turn', vars);
  return tm(t.mode === 'rounds' ? 'session_turn_round' : 'session_turn', vars);
}

function logLine(e) {
  const vars = { tag: e.tag || '', by: e.by || '', square: e.square ? squareName(e.square) : '' };
  if (e.kind === 'settings') vars.mode = tm(`session_mode_${e.mode}`);
  if (e.n !== undefined) vars.n = e.n;
  if (e.kind === 'landed') return tm('board_log_landed', vars);
  if (e.kind === 'lost') {
    vars.owner = e.owner || '';
    return tm(e.tag === 'Unclaimed' ? 'board_log_lost_freed' : 'board_log_lost', vars);
  }
  if (e.kind === 'unpick') return tm('board_log_unpick', vars);
  if (e.kind === 'undo' && e.was === 'unpick') return tm('board_log_unpick_undone', vars);
  return tm(`session_log_${e.kind}`, vars);
}

/** "5 minutes ago", in the page's language. */
function ago(at) {
  const rtf = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en', {
    numeric: 'auto',
    style: 'short',
  });
  const min = Math.round((at - (Date.now() + state.clock)) / 60000);
  if (min > -1) return rtf.format(0, 'minute');
  if (min > -60) return rtf.format(min, 'minute');
  if (min > -1440) return rtf.format(Math.round(min / 60), 'hour');
  return rtf.format(Math.round(min / 1440), 'day');
}

/** The strip over the normal map while a board is open and this person isn't on it. */
function strip(b, t, mineNow) {
  const last = b.log?.[0];
  // Whose turn it is when alliances take turns, else the latest change
  const news = state.full
    ? tm('board_month_reached')
    : state.failing
      ? tm('board_failed')
      : t && (t.mode !== 'free' || t.paused || t.done)
        ? turnLine(t)
        : last
          ? `${logLine(last)} ${last.at ? ago(last.at) : ''}`
          : turnLine(t);
  return `<div class="map-session-row map-session-strip${mineNow && t.mode !== 'free' ? ' is-mine' : ''}">
    <span class="map-session-strip-text">
      <span class="map-session-strip-head">${ic('users')}<strong>${esc(tm('board_name'))}</strong><span class="map-session-strip-here">${esc(tm('session_here_count', { n: state.here.length }))}</span></span>
      <span class="map-session-strip-news" title="${esc(news)}">${esc(news)}</span>
      <span class="map-session-timer">${esc(countdown(t))}</span>
    </span>
    <button type="button" class="draft-btn map-session-join" data-session="join" title="${esc(tm('board_join_help'))}">${esc(tm('board_join'))}</button>
  </div>`;
}

/**
 * The bar above the map's toolbar: start (Stewards), or the session and its turns. Not redrawn
 * while the Steward is filling in the rules form (unless `force`).
 */
function render(force = false) {
  const box = container();
  if (!box) return;
  let bar = box.querySelector('.map-session');
  const show = !state.stopped && (state.board || state.steward);
  if (!show) {
    bar?.remove();
    cardAction();
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'map-session';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', tm('session_region'));
    const anchor = box.querySelector('.map-controls') || box.firstElementChild;
    box.insertBefore(bar, anchor);
    bar.addEventListener('click', onClick);
    bar.addEventListener('submit', onSubmit);
    // What happened and who's here open in the same place: one at a time
    bar.addEventListener(
      'toggle',
      (e) => {
        if (!e.target.open || !e.target.matches?.('details[data-keep]')) return;
        for (const d of bar.querySelectorAll('details[data-keep][open]')) {
          if (d !== e.target) d.open = false;
        }
      },
      true,
    );
  }
  if (!force && state.setup && bar.querySelector('form')) return;
  const b = state.board;
  const t = b?.turn;
  const mineNow =
    t &&
    !t.done &&
    !t.paused &&
    !state.steward &&
    state.me.officer &&
    (t.mode === 'free' || t.turn?.tag === state.me.tag);
  let html;
  if (!b && state.full) {
    html = `<div class="map-session-row"><span class="map-session-note">${esc(tm('board_month_reached'))}</span></div>`;
  } else if (!b) {
    html = state.setup
      ? rulesForm(null, { starting: true })
      : `<div class="map-session-row"><button type="button" class="draft-btn map-session-start" data-session="start"${state.busy ? ' disabled' : ''}>${ic('users')}<span>${esc(tm('session_start'))}</span></button><span class="map-session-hint">${esc(tm('board_open_hint'))}</span></div>`;
  } else if (!joined()) {
    html = strip(b, t, mineNow);
  } else {
    // Who's here: a count that opens the list (owner: the faces' initials said nothing)
    const people = state.here.length
      ? `<details class="map-session-log map-session-people" data-keep="people"><summary>${ic('users')}<span>${esc(tm('session_here_count', { n: state.here.length }))}</span></summary><ul>${state.here.map(person).join('')}</ul></details>`
      : '';
    const held = holdings();
    // Every alliance with its squares (2/3); in Rounds and Steward's call, whose turn it is
    // (a Steward taps one to give it the turn)
    const order = t
      ? `<ol class="map-session-order" aria-label="${esc(tm('session_order'))}">${(b.order || [])
          .map((tag) => {
            const on = t.mode !== 'free' && t.turn?.tag === tag;
            const full = t.max && (held[tag] || 0) >= t.max;
            const chip = `<span class="map-session-dot" style="background:${esc(getAllianceColor(tag))}"></span>${esc(tag)}<span class="map-session-held">${held[tag] || 0}${t.max ? `/${t.max}` : ''}</span>`;
            const cls = `map-session-chip${on ? ' is-turn' : ''}${full ? ' is-full' : ''}`;
            return state.steward && t.mode !== 'free'
              ? `<li><button type="button" class="${cls}" data-session="give" data-tag="${esc(tag)}" title="${esc(tm('session_give', { tag }))}"${on ? ' aria-current="true"' : ''}>${chip}</button></li>`
              : `<li class="${cls}"${on ? ' aria-current="true"' : ''}>${chip}</li>`;
          })
          .join('')}</ol>`
      : '';
    // What happened: opens over the map, so the map doesn't move
    const log = (b.log || []).length
      ? `<details class="map-session-log" data-keep="log"><summary>${esc(tm('session_log', { n: b.log.length }))}</summary><ol>${b.log
          .map((e) => `<li>${esc(logLine(e))}</li>`)
          .join('')}</ol></details>`
      : '';
    const season = tm(`season_${b.season}`);
    const about = `${tm('session_title', { season })} · ${b.by?.name ? tm('board_by', { name: b.by.name }) : tm('board_always')}`;
    const note = state.full
      ? tm('board_month_reached')
      : state.paused
        ? tm('session_paused')
        : state.failing
          ? tm('board_failed')
          : '';
    // Two rows (owner, 2026-12-14: room for the map): whose turn it is, with the Steward's
    // buttons; then the alliances, who's here and what happened
    html = `<div class="map-session-row map-session-turn${mineNow ? ' is-mine' : ''}${state.steward ? '' : ' is-officer'}">
      <span class="map-session-title" title="${esc(about)}">${ic('users')}<strong>${esc(season)}</strong>${state.pushed ? `<span class="map-session-live-dot" title="${esc(tm('board_live_on'))}"><span class="map-session-sr">${esc(tm('board_live_on'))}</span></span>` : ''}<span class="map-session-sr">${esc(about)}</span></span>
      <strong class="map-session-mode">${esc(tm(`session_mode_${t?.mode || 'rounds'}`))}</strong>
      <span class="map-session-turn-text">${esc(turnLine(t))}</span>
      <span class="map-session-timer">${esc(countdown(t))}</span>
      ${
        state.steward
          ? `<span class="map-session-buttons"><button type="button" class="draft-btn map-session-icon-btn" data-session="undo" title="${esc(tm('session_undo_help'))}"${state.board?.undo ? '' : ' disabled'}>${ic('undo')}<span>${esc(tm('session_undo'))}</span></button>${
              t?.paused
                ? `<button type="button" class="draft-btn map-session-icon-btn is-on" data-session="hold-off" title="${esc(tm('session_hold_off_help'))}">${ic('play')}<span>${esc(tm('session_hold_off'))}</span></button>`
                : `<button type="button" class="draft-btn map-session-icon-btn" data-session="hold" title="${esc(tm('session_hold_help'))}">${ic('pause')}<span>${esc(tm('session_hold'))}</span></button>`
            }${t?.turn ? `<button type="button" class="draft-btn" data-session="skip">${esc(tm('session_skip'))}</button>` : ''}<button type="button" class="draft-btn" data-session="rules" aria-expanded="${state.setup === true}">${esc(tm('session_rules'))}</button>${
              b.season === 2
                ? `<button type="button" class="draft-btn map-session-end" data-session="restart" aria-expanded="${state.setup === 'restart'}" title="${esc(tm('board_restart'))}">${ic('refresh')}<span>${esc(tm('board_restart'))}</span></button>`
                : `<button type="button" class="draft-btn map-session-end" data-session="end" title="${esc(tm('board_close'))}">${ic('cross')}<span>${esc(tm('board_close'))}</span></button>`
            }</span>`
          : ''
      }
      <button type="button" class="draft-btn map-session-leave" data-session="leave" title="${esc(tm('board_leave_help'))}">${esc(tm('board_leave'))}</button>
    </div>
    ${state.setup && state.steward ? rulesForm(t, { starting: false, again: state.setup === 'restart' }) : ''}
    <div class="map-session-row map-session-meta">
      ${order}
      <span class="map-session-more-row">
        ${note ? `<span class="map-session-note">${esc(note)}</span>` : ''}
        ${state.paused ? `<button type="button" class="draft-btn" data-session="resume">${esc(tm('session_resume'))}</button>` : ''}
        ${people}
        ${log}
      </span>
    </div>`;
  }
  // Kept across redraws: an open list, and where the order was scrolled to
  const open = [...bar.querySelectorAll('details[data-keep][open]')].map((d) => d.dataset.keep);
  const scrolled = bar.querySelector('.map-session-order')?.scrollLeft || 0;
  bar.innerHTML = `${html}<span class="map-session-live map-session-sr" aria-live="polite"></span>`;
  for (const keep of open)
    bar.querySelector(`details[data-keep="${keep}"]`)?.setAttribute('open', '');
  scrollOrder(bar, scrolled);
  bar.classList.toggle('is-open', Boolean(b) && joined());
  cardAction();
  bar.classList.toggle('is-failing', state.failing);
}

function onClick(e) {
  const btn = e.target.closest('button[data-session]');
  if (!btn || btn.disabled) return;
  const what = btn.dataset.session;
  if (what === 'join' || what === 'leave') join(what === 'join');
  else if (what === 'start' || what === 'rules') {
    state.setup = what === 'start' ? true : state.setup !== true;
    if (what === 'start') {
      // How much of the month is used, for the form (on the next check, at once)
      state.wantUsage = true;
      schedule(0);
    }
    render(true);
    if (state.setup) container()?.querySelector('.map-session select')?.focus();
  } else if (what === 'cancel') {
    state.setup = false;
    render(true);
  } else if (what === 'restart') {
    state.setup = state.setup === 'restart' ? false : 'restart';
    render(true);
    if (state.setup) container()?.querySelector('.map-session select')?.focus();
  } else if (what === 'end') end();
  else if (what === 'skip') stewardAction('map-session-skip');
  else if (what === 'undo' || what === 'hold' || what === 'hold-off') {
    // Undo takes back the latest pick or change (pressed again: the one before); Pause stops
    // picks and the timer until Resume. One at a time: the button waits for the answer.
    btn.disabled = true;
    const action = { undo: 'undo', hold: 'pause', 'hold-off': 'resume' }[what];
    stewardAction(`map-session-${action}`);
  } else if (what === 'give') stewardAction('map-session-give', { tag: btn.dataset.tag });
  else if (what === 'resume') {
    state.paused = false;
    state.lastInput = Date.now();
    render(true);
    schedule(0);
  }
}

async function onSubmit(e) {
  const form = e.target.closest('form[data-session-form]');
  if (!form) return;
  e.preventDefault();
  if (form.dataset.sessionForm === 'start') return start(form);
  if (form.dataset.sessionForm === 'restart') return restart(form);
  const settings = formSettings(form);
  state.setup = false;
  render(true);
  await stewardAction('map-session-settings', { settings });
}

/**
 * Every second: the countdown, and a check soon after a turn's time is up (the server passes
 * it on when touched; once per deadline).
 */
function tick() {
  const t = turnState();
  const el = container()?.querySelector('.map-session-timer');
  if (el) el.textContent = countdown(t);
  const deadline = t?.turn?.deadline;
  if (!deadline || t.paused || state.tickedFor === deadline || state.stopped || document.hidden)
    return;
  if (Date.now() + state.clock > deadline + 500) {
    state.tickedFor = deadline;
    // Spread out a little: the first page's check passes the turn on, the rest read it
    schedule(Math.random() * 1500);
  }
}

/** The page shows the other season's map: that season's board, if one is open. */
function followSeason() {
  const season = mapSeason() === 2 ? 2 : 1;
  if (season === state.season) return;
  state.season = season;
  state.board = null;
  state.pending = {};
  state.sent = {};
  state.rev = -1;
  state.setup = false;
  state.lastHere = 0;
  state.here = [];
  stopPush(); // the other board's channel, on the next check
  applyBoard();
  schedule(0);
}

/**
 * Someone tapped or typed: they're here, so checks are quick again (a board left alone slows
 * to once a minute; whoever comes back to it sees changes within seconds).
 */
function awake() {
  state.lastInput = Date.now();
  if (state.paused && !joined()) {
    // Not on the board: nothing to carry on with, so its strip just wakes up
    state.paused = false;
    schedule(0);
    return;
  }
  if (state.timer && !state.pushed && state.every > SLOW_MS * 2) schedule(SLOW_MS);
}

function init() {
  if (!container() || !pass() || !mayPlan()) return;
  state.season = mapSeason() === 2 ? 2 : 1;
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
    document.addEventListener(type, awake, { passive: true, capture: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !state.timer) schedule(0);
  });
  // The other season's map, drawn afresh in the same box: the bar goes back in
  document.addEventListener('map:restart', () => {
    followSeason();
    render(true);
  });
  // Session / Live / My plan (js/map.js): the card's Pick button only on the session's board
  document.addEventListener('map:board-look', () => cardAction());
  setInterval(tick, 1000);
  schedule(0);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
