// The alliance's own plan (owner, 2026-12-14): on Season 2's map, in Planner Mode, an
// alliance's R4s and R5s get a third choice beside Live / My plan: **Alliance plan**. It shows
// the plan saved for their alliance, edited like their own; **Save for MIA** saves it for the
// alliance's other R4s and R5s, and **Undo changes** goes back to the saved one. Discard and
// Share (this device's plan's) are hidden meanwhile. Private: only that alliance's R4s and R5s
// see it (the server checks: api/_alliance_plans.js).
//
// js/map.js shows the plan (showAlliancePlan) and keeps its edits on the device until they're
// saved. This file reads and saves it, and keeps what was last read from the server (`base`,
// also on the device) to tell edits not saved yet, and for the server's "someone saved since"
// check.

import {
  allianceLooking,
  boardLooking,
  getCityById,
  getSvgRoot,
  isAllianceOfficer,
  isPlannerActive,
  planChangesMap,
  setBoardLook,
  showAlliancePlan,
} from './map.js';

const API = '/api/dashboard';
const BASE_KEY = 'la_map_alliance_base_s2';
const DRAFT_KEY = 'la_map_planner_draft_s2_alliance'; // js/map.js draftKey()
const tm = (key, vars) => window.t(`map_planner.${key}`, vars);

const fromDevice = (key) => {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
};
const pass = () => fromDevice('auth-session');
const myTag = () => fromDevice('auth-alliance');

// What the server said last: { at, by, changes, tag } (at 0: nothing saved); a save by
// someone else seen while this device had edits of its own; a message after an action
let base = readBase();
let newer = null;
let busy = false;
let note = '';

function readBase() {
  try {
    const b = JSON.parse(fromDevice(BASE_KEY) || 'null');
    return b && typeof b === 'object' && b.changes ? b : null;
  } catch {
    return null;
  }
}
function keepBase(plan, tag) {
  base = { at: plan?.at || 0, by: plan?.by || '', changes: plan?.changes || {}, tag };
  try {
    localStorage.setItem(BASE_KEY, JSON.stringify(base));
  } catch {}
}

async function api(method, body) {
  const init = { method, headers: { Authorization: `Bearer ${pass()}` }, cache: 'no-store' };
  let url = API;
  if (method === 'GET') url += `?${new URLSearchParams(body)}`;
  else {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  try {
    const res = await fetch(url, init);
    return { ok: res.ok, status: res.status, json: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, status: 0, json: {} };
  }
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

/** The saved plan's changes that still change the live map (as planChangesMap() counts). */
function savedChanges() {
  const out = {};
  for (const [id, owner] of Object.entries(base?.changes || {})) {
    const city = getCityById(id);
    if (city && owner !== (city.owner || 'Unclaimed')) out[id] = owner;
  }
  return out;
}

function same(a, b) {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/** Edits not saved for the alliance yet (while the alliance plan is shown). */
const unsaved = () => Boolean(base) && !same(planChangesMap(), savedChanges());

const failed = (json) =>
  tm('alliance_plan_failed', { error: json.error || tm('alliance_plan_offline') });

/**
 * Alliance plan pressed: read the saved plan, then show it (or the edits kept from before).
 * During a planning session (js/map-session.js) it's only looked at, as the saved plan, to
 * compare before picking (owner, 2026-12-14): picks happen on Session.
 */
async function show() {
  if (busy || !isPlannerActive || !isAllianceOfficer()) return;
  busy = true;
  sync();
  const { ok, json } = await api('GET', { 'alliance-plan': '2' });
  busy = false;
  if (!ok) {
    sync();
    window.siteDialog.notice(failed(json), { tone: 'bad' });
    return;
  }
  const plan = json.plan || null;
  if (boardLooking()) {
    sync();
    if (!plan) {
      window.siteDialog.notice(tm('alliance_plan_none', { tag: json.tag }), { tone: 'info' });
      return;
    }
    setBoardLook('ours', getSvgRoot(), plan.changes);
    return;
  }
  note = '';
  // Edits kept on this device, for this alliance: shown as they were, and a save made since
  // is mentioned rather than loaded over them
  if (fromDevice(DRAFT_KEY) && base && base.tag === json.tag) {
    showAlliancePlan(null, getSvgRoot());
    if (unsaved()) {
      newer = plan && plan.at !== base.at ? plan : null;
      sync();
      return;
    }
  }
  keepBase(plan, json.tag);
  newer = null;
  showAlliancePlan(plan?.changes || {}, getSvgRoot());
}

async function save() {
  if (busy || !allianceLooking() || !unsaved()) return;
  const changes = planChangesMap();
  busy = true;
  note = '';
  sync();
  const send = (replace) =>
    api('POST', { action: 'alliance-plan-save', season: 2, changes, seen: base.at, replace });
  let res = await send(false);
  // Someone saved since this device read the plan: say who, and ask
  if (res.status === 409 && res.json.code === 'newer' && res.json.plan) {
    const theirs = res.json.plan;
    const yes = await window.siteDialog.confirm(
      tm('alliance_plan_newer', { tag: base.tag, name: theirs.by, when: ago(theirs.at) }),
      { ok: tm('alliance_plan_save_over'), danger: true },
    );
    if (!yes) {
      newer = theirs;
      busy = false;
      sync();
      return;
    }
    res = await send(true);
  }
  busy = false;
  if (res.ok) {
    keepBase(res.json.plan, res.json.tag || base.tag);
    newer = null;
    note = tm('alliance_plan_done', { tag: base.tag });
  } else note = failed(res.json);
  sync();
}

/** Undo changes: back to the plan saved for the alliance (read again: it may be newer). */
async function undo() {
  if (busy || !allianceLooking() || !unsaved()) return;
  const yes = await window.siteDialog.confirm(tm('alliance_plan_undo_confirm'), {
    ok: tm('alliance_plan_undo'),
    danger: true,
  });
  if (!yes) return;
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {}
  await show();
}

/** Save / Undo and the line beside them, whenever js/map.js redraws its controls. */
function sync() {
  const saveBtn = document.getElementById('btn-alliance-save');
  const undoBtn = document.getElementById('btn-alliance-undo');
  const status = document.getElementById('alliance-plan-status');
  document.getElementById('btn-plan-alliance')?.classList.toggle('is-busy', busy);
  if (!saveBtn || !status || !allianceLooking()) return;
  const tag = base?.tag || myTag();
  saveBtn.textContent = tag ? tm('alliance_plan_save', { tag }) : tm('alliance_plan_save_short');
  const edits = unsaved();
  saveBtn.disabled = busy || !edits;
  if (undoBtn) {
    undoBtn.hidden = !edits;
    undoBtn.disabled = busy;
  }
  let text = note;
  if (!text) {
    if (edits) text = tm('alliance_plan_unsaved');
    else if (base?.at) text = tm('alliance_plan_saved', { name: base.by, when: ago(base.at) });
    else text = tm('alliance_plan_none', { tag });
  }
  if (edits && newer && !note) {
    text += ` ${tm('alliance_plan_newer_note', { name: newer.by, when: ago(newer.at) })}`;
  }
  status.textContent = text;
}

// The three buttons are inside the map's box, which is drawn afresh when the season is
// switched (js/map.js switchSeason) and replaced on a Turbo visit back to the page; this
// module is loaded once. So they are bound again each time a map starts (review, 2026-12-23:
// after a switch to Season 2, or leaving the page and coming back, Alliance plan, Save and
// Undo did nothing until a reload), and the document's listener only once.
let lastSeen = '';
let watching = false;
function init() {
  const button = document.getElementById('btn-plan-alliance');
  if (!button) return;
  if (!button.dataset.bound) {
    button.dataset.bound = 'true';
    button.addEventListener('click', (e) => {
      e.preventDefault();
      if (!button.disabled && !allianceLooking() && boardLooking() !== 'ours') show();
    });
    document.getElementById('btn-alliance-save')?.addEventListener('click', save);
    document.getElementById('btn-alliance-undo')?.addEventListener('click', undo);
  }
  if (!watching) {
    watching = true;
    // A message ("Saved for MIA.") stays until the plan is edited or another view is chosen
    document.addEventListener('map:planner-sync', () => {
      const now = `${allianceLooking()}|${JSON.stringify(planChangesMap())}`;
      if (now !== lastSeen && !busy) note = '';
      lastSeen = now;
      sync();
    });
  }
  sync();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
for (const event of ['turbo:load', 'turbo:frame-render', 'map:restart']) {
  document.addEventListener(event, init);
}
