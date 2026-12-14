// The alliance's own plan (owner, 2026-12-14): on Season 2's map, in Planner Mode, an
// alliance's R4s and R5s can save the plan on their device as their alliance's plan, and open
// the one saved, on any device. Private: only that alliance's R4s and R5s see it (the server
// checks: api/_alliance_plans.js). The "Alliance plan" button (shown by js/map.js
// syncPlannerControls) opens a small panel under the planner's line, over the map.

import {
  getSvgRoot,
  isAllianceOfficer,
  planChangesMap,
  replacePlan,
  syncPlannerControls,
} from './map.js';

const API = '/api/dashboard';
const esc = (v) => window.escapeHtml(v);
const tm = (key, vars) => window.t(`map_planner.${key}`, vars);

const pass = () => {
  try {
    return localStorage.getItem('auth-session') || '';
  } catch {
    return '';
  }
};

// What the panel knows: the saved plan when last read (`seen` is its time, for the server's
// "someone saved since" check), the alliance's tag, and a message after an action
const state = { plan: null, tag: '', seen: 0, loaded: false, error: '', note: '', busy: false };

async function api(method, body) {
  const init = {
    method,
    headers: { Authorization: `Bearer ${pass()}` },
    cache: 'no-store',
  };
  let url = API;
  if (method === 'GET') url += `?${new URLSearchParams(body)}`;
  else {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

/** "3 hours ago", in the page's language. */
function ago(at) {
  const s = (at - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en', {
    numeric: 'auto',
  });
  for (const [unit, size] of [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]) {
    if (Math.abs(s) >= size || unit === 'minute') return rtf.format(Math.round(s / size), unit);
  }
  return '';
}

/** Two plans' changes are the same. */
function samePlan(a, b) {
  const ka = Object.keys(a || {});
  return ka.length === Object.keys(b || {}).length && ka.every((k) => a[k] === b?.[k]);
}

const panel = () => document.getElementById('alliance-plan-panel');
const button = () => document.getElementById('btn-alliance-plan');

function render() {
  const el = panel();
  if (!el) return;
  const tag = state.tag || '';
  const mine = Object.keys(planChangesMap()).length;
  let status;
  if (state.error) status = `<p class="alliance-plan-error">${esc(state.error)}</p>`;
  else if (!state.loaded) status = `<p>${esc(tm('alliance_plan_loading'))}</p>`;
  else if (!state.plan) status = `<p>${esc(tm('alliance_plan_none', { tag }))}</p>`;
  else
    status = `<p>${esc(
      tm('alliance_plan_saved', {
        name: state.plan.by,
        when: ago(state.plan.at),
        n: Object.keys(state.plan.changes).length,
      }),
    )}</p>`;
  const off = state.busy || !state.loaded || Boolean(state.error);
  el.innerHTML = `
    ${status}
    <div class="alliance-plan-actions">
      <button type="button" class="draft-btn" data-ap="open" ${off || !state.plan ? 'disabled' : ''}>${esc(tm('alliance_plan_open'))}</button>
      <button type="button" class="draft-btn" data-ap="save" ${off || !mine ? 'disabled' : ''}>${esc(tm('alliance_plan_save', { tag }))}</button>
    </div>
    ${state.note ? `<p class="alliance-plan-note" role="status">${esc(state.note)}</p>` : ''}
    <p class="alliance-plan-private">${esc(tm('alliance_plan_private', { tag }))}</p>`;
}

async function load() {
  state.loaded = false;
  state.error = '';
  render();
  const { ok, json } = await api('GET', { 'alliance-plan': '2' }).catch(() => ({
    ok: false,
    json: {},
  }));
  if (!ok) {
    state.error = tm('alliance_plan_failed', { error: json.error || tm('alliance_plan_offline') });
  } else {
    state.plan = json.plan || null;
    state.seen = state.plan?.at || 0;
    state.tag = json.tag || '';
    state.loaded = true;
  }
  render();
}

async function openPlan() {
  const plan = state.plan;
  if (!plan) return;
  const mine = planChangesMap();
  if (Object.keys(mine).length && !samePlan(mine, plan.changes)) {
    const yes = await window.siteDialog.confirm(
      tm('alliance_plan_replace_mine', { tag: state.tag }),
      {
        ok: tm('alliance_plan_replace_ok'),
        danger: true,
      },
    );
    if (!yes) return;
  }
  replacePlan(plan.changes, getSvgRoot());
  state.note = tm('alliance_plan_opened', { tag: state.tag });
  render();
}

async function savePlan() {
  const changes = planChangesMap();
  if (!Object.keys(changes).length) return;
  const saved = state.plan;
  if (saved && !samePlan(saved.changes, changes)) {
    const yes = await window.siteDialog.confirm(
      tm('alliance_plan_replace_saved', { tag: state.tag, name: saved.by, when: ago(saved.at) }),
      { ok: tm('alliance_plan_save_over'), danger: true },
    );
    if (!yes) return;
  }
  state.busy = true;
  state.note = '';
  render();
  const send = (replace) =>
    api('POST', {
      action: 'alliance-plan-save',
      season: 2,
      changes,
      seen: state.seen,
      replace,
    }).catch(() => ({ ok: false, status: 0, json: {} }));
  let res = await send(false);
  // Someone saved since this panel read the plan: say who, and ask again
  if (res.status === 409 && res.json.code === 'newer' && res.json.plan) {
    const newer = res.json.plan;
    const yes = await window.siteDialog.confirm(
      tm('alliance_plan_newer', { tag: state.tag, name: newer.by, when: ago(newer.at) }),
      { ok: tm('alliance_plan_save_over'), danger: true },
    );
    if (yes) res = await send(true);
    else {
      state.plan = newer;
      state.seen = newer.at;
      state.busy = false;
      render();
      return;
    }
  }
  state.busy = false;
  if (res.ok) {
    state.plan = res.json.plan || null;
    state.seen = state.plan?.at || 0;
    state.note = tm('alliance_plan_done', { tag: state.tag });
  } else {
    state.note = tm('alliance_plan_failed', {
      error: res.json.error || tm('alliance_plan_offline'),
    });
  }
  render();
}

function close() {
  const el = panel();
  if (!el || el.hidden) return;
  el.hidden = true;
  button()?.setAttribute('aria-expanded', 'false');
}

function toggle() {
  const el = panel();
  const btn = button();
  if (!el || !btn) return;
  if (!el.hidden) return close();
  el.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  state.note = '';
  load();
}

function init() {
  const btn = button();
  const el = panel();
  if (!btn || !el || btn.dataset.bound) return;
  btn.dataset.bound = 'true';
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (!btn.disabled && isAllianceOfficer()) toggle();
  });
  el.addEventListener('click', (e) => {
    const action = e.target.closest('[data-ap]')?.dataset.ap;
    if (action === 'open') openPlan();
    else if (action === 'save') savePlan();
  });
  // Closes on a click elsewhere, Escape, or when the button goes (planner off, a session)
  document.addEventListener('click', (e) => {
    // (the path, not the target: the panel redraws its buttons as they're clicked)
    const path = e.composedPath();
    if (!el.hidden && !path.includes(el) && !path.includes(btn)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  new MutationObserver(() => {
    if (btn.hidden || btn.disabled) close();
  }).observe(btn, { attributes: true, attributeFilter: ['hidden', 'disabled'] });
  syncPlannerControls();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
