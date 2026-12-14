// Planning the map together in the Discord Activity (owner, 2026-12-14; Season 2's map, step 5).
//
// Inside the Activity only: a Steward starts a session for everyone in that Activity, and
// everyone's map shows the same board (the live map with the session's changes on top) until a
// Steward ends it. The board lives on the server (api/_map_session.js); this page asks for it
// every few seconds (Vercel can't keep a live connection open):
//   - every 2.5 s while a session runs, every 10 s while none does;
//   - who's here is sent and fetched every 20 s;
//   - nothing while Discord is in the background, and nothing after 30 minutes without a tap
//     or key (a "Carry on" button starts it again), so a forgotten Activity doesn't use up the
//     free allowances.
// The board is shown through js/map.js (showBoard / hideBoard), in Planner Mode's colours; this
// device's own plan is left as it was and comes back when the session ends.

import { showBoard, hideBoard, boardShown, mapSeason } from './map.js';
import { launchQuery } from './activity-frame.js';

const tm = (key, vars) => window.t(`map_planner.${key}`, vars);
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const ic = (name) => (window.uiIcon ? window.uiIcon(name, 'solo') : '');

const OPEN_MS = 2500;
const QUIET_MS = 10000;
const HERE_MS = 20000;
const IDLE_MS = 30 * 60 * 1000;
const API = '/api/dashboard';

const pass = () => {
  try {
    return localStorage.getItem('auth-session') || '';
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

const instance = (() => {
  if (!document.documentElement.classList.contains('in-discord')) return '';
  return new URLSearchParams(launchQuery()).get('instance_id') || '';
})();

const state = {
  rev: 0,
  board: null, // as the server sent it: { season, by, at, changes: { square: { to, by, at } } }
  here: [],
  steward: false,
  pending: {}, // squares sent and not yet in a board from the server: { square: tag }
  pollsSinceHere: 0,
  lastHere: 0,
  lastInput: Date.now(),
  timer: null,
  stopped: false, // not in this Activity, or no store: nothing more to ask
  paused: false, // away for 30 minutes
  failing: false,
  busy: false,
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
    init.body = JSON.stringify({ ...body, instance });
  }
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

/** The board as js/map.js shows it: { season, changes: { square: tag }, canEdit, assign }. */
function applyBoard() {
  if (!state.board) {
    if (boardShown()) hideBoard();
    return;
  }
  const changes = {};
  for (const [square, c] of Object.entries(state.board.changes || {})) changes[square] = c.to;
  Object.assign(changes, state.pending);
  showBoard({ season: state.board.season, changes, canEdit: state.steward, assign });
}

async function assign(square, tag) {
  state.pending[square] = tag;
  const r = await api('POST', { action: 'map-session-set', square, to: tag }).catch(() => null);
  if (!r?.ok) {
    delete state.pending[square];
    state.rev = -1; // the board again on the next check
    window.siteDialog?.notice(r?.json?.error || tm('session_failed'), { tone: 'error' });
    applyBoard();
  }
  schedule(300); // everyone's copy, ours included, comes from the next check
}

async function poll() {
  state.timer = null;
  if (state.stopped || state.paused || document.hidden || !pass()) return;
  if (Date.now() - state.lastInput > IDLE_MS && state.board) {
    state.paused = true;
    render();
    return;
  }
  const query = { 'map-session': 'poll', instance, rev: String(state.rev) };
  state.pollsSinceHere += 1;
  const hereDue = state.board && Date.now() - state.lastHere >= HERE_MS;
  if (hereDue) {
    Object.assign(query, { here: '1', polls: String(state.pollsSinceHere), avatar: avatar() });
  }
  let r = null;
  try {
    r = await api('GET', query);
  } catch {
    r = null;
  }
  if (r && (r.status === 401 || r.status === 403 || r.json?.code === 'no_store')) {
    // Not signed in, not in this Activity (as Discord sees it), or not set up: nothing to show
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
    if (hereDue) {
      state.lastHere = Date.now();
      state.pollsSinceHere = 0;
      state.here = j.here || [];
    }
    if ('board' in j) {
      const had = Boolean(state.board);
      state.board = j.board;
      // Our own squares are in the server's copy now
      for (const square of Object.keys(state.pending)) {
        if (j.board?.changes?.[square]?.to === state.pending[square]) delete state.pending[square];
      }
      if (!j.board) state.pending = {};
      state.rev = j.rev;
      if (had !== Boolean(j.board)) {
        announce(tm(j.board ? 'session_started' : 'session_ended'));
        if (j.board) state.lastHere = 0; // who's here at once
      }
      applyBoard();
    } else {
      state.rev = j.rev;
    }
  }
  if (r?.ok || wasFailing !== state.failing) render();
  schedule();
}

function schedule(ms) {
  clearTimeout(state.timer);
  if (state.stopped || state.paused) return;
  state.timer = setTimeout(poll, ms ?? (state.board ? (state.lastHere ? OPEN_MS : 0) : QUIET_MS));
}

function announce(text) {
  const live = container()?.querySelector('.map-session-live');
  if (live) live.textContent = text;
}

async function start() {
  const season = mapSeason();
  const ok = await window.siteDialog.confirm(
    tm('session_start_confirm', { season: tm(`season_${season}`) }),
    { ok: tm('session_start') },
  );
  if (!ok) return;
  state.busy = true;
  render();
  const r = await api('POST', { action: 'map-session-start', season }).catch(() => null);
  state.busy = false;
  if (!r?.ok) {
    window.siteDialog.notice(r?.json?.error || tm('session_failed'), { tone: 'error' });
    state.rev = -1;
  } else {
    state.board = r.json.board;
    state.rev = r.json.rev;
    state.lastHere = 0;
    applyBoard();
  }
  render();
  schedule(0);
}

async function end() {
  const ok = await window.siteDialog.confirm(tm('session_end_confirm'), {
    ok: tm('session_end'),
    danger: true,
  });
  if (!ok) return;
  const r = await api('POST', { action: 'map-session-end' }).catch(() => null);
  if (!r?.ok) {
    window.siteDialog.notice(r?.json?.error || tm('session_failed'), { tone: 'error' });
  } else {
    state.board = null;
    state.pending = {};
    state.rev = r.json.rev;
    applyBoard();
  }
  render();
  schedule(0);
}

function face(p) {
  const title = `${p.name}${p.tag ? ` [${p.tag}]` : ''}`;
  const inner = p.avatar
    ? `<img src="${esc(p.avatar)}" alt="" loading="lazy" decoding="async">`
    : `<span aria-hidden="true">${esc([...(p.name || '?')][0].toUpperCase())}</span>`;
  return `<li class="map-session-face${p.steward ? ' is-steward' : ''}" title="${esc(title)}">${inner}<span class="map-session-sr">${esc(title)}</span></li>`;
}

/** The bar above the map's toolbar: start (Stewards), or the session, who's here and End. */
function render() {
  const box = container();
  if (!box) return;
  let bar = box.querySelector('.map-session');
  const show = !state.stopped && (state.board || state.steward);
  if (!show) {
    bar?.remove();
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'map-session';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', tm('session_region'));
    const anchor = box.querySelector('.map-controls') || box.firstElementChild;
    box.insertBefore(bar, anchor);
    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-session]');
      if (!btn || btn.disabled) return;
      if (btn.dataset.session === 'start') start();
      else if (btn.dataset.session === 'end') end();
      else if (btn.dataset.session === 'resume') {
        state.paused = false;
        state.lastInput = Date.now();
        render();
        schedule(0);
      }
    });
  }
  const b = state.board;
  let html;
  if (!b) {
    html = `<div class="map-session-row"><button type="button" class="draft-btn map-session-start" data-session="start"${state.busy ? ' disabled' : ''}>${ic('users')}<span>${esc(tm('session_start'))}</span></button><span class="map-session-hint">${esc(tm('session_start_hint'))}</span></div>`;
  } else {
    const faces = state.here.slice(0, 8).map(face).join('');
    const more =
      state.here.length > 8 ? `<li class="map-session-more">+${state.here.length - 8}</li>` : '';
    html = `<div class="map-session-row">
      <span class="map-session-title">${ic('users')}<strong>${esc(tm('session_title', { season: tm(`season_${b.season}`) }))}</strong></span>
      <span class="map-session-by">${esc(tm('session_by', { name: b.by?.name || '' }))}</span>
      ${state.steward ? `<button type="button" class="draft-btn map-session-end" data-session="end">${ic('cross')}<span>${esc(tm('session_end'))}</span></button>` : ''}
    </div>
    <div class="map-session-row">
      <ul class="map-session-faces" aria-label="${esc(tm('session_here', { n: state.here.length }))}">${faces}${more}</ul>
      <span class="map-session-note">${esc(state.paused ? tm('session_paused') : state.failing ? tm('session_failed') : state.steward ? tm('session_steward_note') : tm('session_watching'))}</span>
      ${state.paused ? `<button type="button" class="draft-btn" data-session="resume">${esc(tm('session_resume'))}</button>` : ''}
    </div>`;
  }
  bar.innerHTML = `${html}<span class="map-session-live map-session-sr" aria-live="polite"></span>`;
  bar.classList.toggle('is-open', Boolean(b));
  bar.classList.toggle('is-failing', state.failing);
}

function init() {
  if (!instance || !container() || !pass()) return;
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
    document.addEventListener(type, () => (state.lastInput = Date.now()), {
      passive: true,
      capture: true,
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !state.timer) schedule(0);
  });
  // The other season's map, drawn afresh in the same box: the bar goes back in
  document.addEventListener('map:restart', () => render());
  schedule(0);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
