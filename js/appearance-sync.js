// A person's Appearance saved to their account (owner, 2026-12-08), so it follows them to
// their other devices and into the Discord Activity. Loaded by js/main.js for anyone with a
// login pass (guests keep their look on the device only, as before).
//
// The settings are the Appearance page's (theme, its mode, custom palettes, the seasonal
// opt-out, the switches' fills and colours): what the device has is compared with what was
// last saved or loaded ('appearance-synced', for whose pass). A change is saved a few seconds
// after it's made, or as the page is left. At sign-in, and once per visit, the saved look is
// loaded: if it was saved since this device last synced and this device has nothing unsaved,
// it replaces the device's and the page reloads once to show it. A device with unsaved
// changes keeps them and saves them instead. Server side: api/_appearance.js.
//
// Never a loop (owner, 2026-12-08): a failed save waits longer each time (30 s up to 10 min;
// at once again when the look changes), a pass the server refuses stops saving until the next
// sign-in, and the page reloads for a loaded look only once it's checked to be on the device
// (a browser that refuses to store it would otherwise reload for ever). A save that fails is
// explained once a visit: on the Appearance page in its own line, elsewhere in a small notice;
// never for being offline.

const ELEMENTS = ['switch', 'toggle', 'primary', 'nav', 'pill'];
export const KEYS = [
  'site-theme',
  'site-theme-everyday',
  'theme-mode',
  'theme-seasonal',
  'theme-custom',
  'site-palettes',
  'seasonal-off',
  'season-switched',
  'switch-scope',
  'switch-fx',
  'switch-paint',
  ...ELEMENTS.flatMap((e) => [`switch-fx-${e}`, `switch-paint-${e}`]),
];
const SYNCED = 'appearance-synced'; // { u: whose pass, d: the settings as text, at: saved at }
const PULLED = 'appearance-pulled'; // sessionStorage: loaded once this visit
const RETRY = 'appearance-retry'; // sessionStorage: { d, n: failures, next: when to try again }
const REFUSED = 'appearance-refused'; // the signature of a pass the server refused
const NOTICED = 'appearance-noticed'; // sessionStorage: a failure already explained this visit
const CHECK_MS = 4000;
const WAITS = [30, 60, 120, 300, 600].map((s) => s * 1000);

function session(key, value) {
  try {
    if (value === undefined) return JSON.parse(sessionStorage.getItem(key) || 'null');
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // no session storage: retries and notices start afresh with each page
  }
  return null;
}

function get(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The pass and whose it is, or null (no pass, or it has expired). */
function myPass() {
  const pass = get('auth-session');
  if (!pass || pass === 'undefined' || pass === 'null') return null;
  try {
    const data = JSON.parse(atob(pass.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
    if (!data.uid || Number(data.exp) <= Date.now()) return null;
    // Refused by the server: no more tries until a new sign-in brings a new pass
    if (get(REFUSED) === pass.split('.')[1]) return null;
    return { pass, uid: String(data.uid) };
  } catch {
    return null;
  }
}

/** The device's settings, as an object and as text (keys in order). */
export function snapshot() {
  const s = {};
  for (const k of KEYS) {
    const v = get(k);
    if (v !== null) s[k] = v;
  }
  return { s, d: JSON.stringify(s) };
}

function synced(uid) {
  try {
    const rec = JSON.parse(get(SYNCED) || 'null');
    return rec && rec.u === uid ? rec : null;
  } catch {
    return null;
  }
}

function remember(uid, d, at) {
  try {
    // (the device and the account agree: a theme picked by hand is no longer unsaved.
    // 2026-12-25: the mark was taken off only after a save, and stayed for good otherwise)
    // (not one picked since `d` was read: that one is unsaved still)
    if (snapshot().d === d) localStorage.removeItem('theme-picked');
    localStorage.setItem(SYNCED, JSON.stringify({ u: uid, d, at }));
  } catch {
    // not kept: the next visit compares again
  }
}

const MAX_PALETTES = 3; // as js/palette.js

/**
 * Custom palettes ('site-palettes' text) from the account and from this device, as one list:
 * the account's first, then this device's that aren't among them (same colours and order),
 * given a free id if theirs is taken, up to three.
 */
export function mergePalettes(accountText, localText) {
  const list = (t) => {
    try {
      const l = JSON.parse(t || '[]');
      return Array.isArray(l) ? l.filter((p) => p && /^c[1-9]$/.test(p.id)) : [];
    } catch {
      return [];
    }
  };
  const same = (a, b) =>
    ['main', 'bg', 'card', 'hi', 'trim', 'order'].every((k) => (a[k] ?? null) === (b[k] ?? null));
  const out = list(accountText).slice(0, MAX_PALETTES);
  for (const p of list(localText)) {
    if (out.length >= MAX_PALETTES) break;
    if (out.some((q) => same(p, q))) continue;
    let id = p.id;
    for (let i = 1; out.some((q) => q.id === id) && i <= 9; i++) id = `c${i}`;
    out.push({ ...p, id });
  }
  return out;
}

/** Puts a saved look on the device (every setting replaced, missing ones cleared). */
function apply(s) {
  try {
    for (const k of KEYS) {
      if (typeof s[k] === 'string') localStorage.setItem(k, s[k]);
      else localStorage.removeItem(k);
    }
  } catch {
    // storage refused: checked below
  }
}

/** The text for a failure, in the page's language (_includes/structure/head.html: window.appearanceSyncText). */
function text(key) {
  const all = window.appearanceSyncText || {};
  return all.lang?.[key] || all.en?.[key] || '';
}

/**
 * Explains a failed save once a visit: on the Appearance page (#ud-sync-status) every time
 * it changes, elsewhere in a small notice. Offline isn't a failure.
 */
function explain(key) {
  const line = document.getElementById('ud-sync-status');
  if (line) {
    line.textContent = key ? text(key) : '';
    line.hidden = !key;
    return;
  }
  if (!key || session(NOTICED) || document.getElementById('appearance-sync-toast')) return;
  session(NOTICED, true);
  const toast = document.createElement('div');
  toast.id = 'appearance-sync-toast';
  toast.setAttribute('role', 'status');
  const msg = document.createElement('span');
  msg.textContent = text(key);
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.textContent = text('dismiss') || 'OK';
  ok.addEventListener('click', () => toast.remove());
  toast.append(msg, ok);
  document.body.append(toast);
  setTimeout(() => toast.remove(), 12000);
}

/** A failed save: try again later, each time later (at once if the look changes). */
function failed(d, key) {
  const was = session(RETRY);
  const n = was && was.d === d ? was.n + 1 : 1;
  session(RETRY, { d, n, next: Date.now() + WAITS[Math.min(n, WAITS.length) - 1] });
  if (key) explain(key);
}

/** Saves the device's look if it changed since the last sync (or always, with `force`). */
export async function push({ leaving = false, force = false } = {}) {
  const me = myPass();
  if (!me) return;
  const { s, d } = snapshot();
  if (!force && synced(me.uid)?.d === d) return void localStorage.removeItem('theme-picked');
  // Failed before with this same look: wait as long as the last failure said
  const retry = session(RETRY);
  if (retry && retry.d === d && Date.now() < retry.next) return;
  let res;
  try {
    res = await fetch('/api/dashboard', {
      method: 'POST',
      keepalive: leaving,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${me.pass}` },
      body: JSON.stringify({ action: 'save-my-appearance', s }),
    });
  } catch {
    // No answer: offline (said nothing; tried again later) or the site unreachable
    return failed(d, navigator.onLine === false ? null : 'failed');
  }
  if (res.status === 401) return refused(me.pass);
  // Refused as too big: not sent again until the look changes (the device keeps it)
  if (res.status === 413) {
    remember(me.uid, d, synced(me.uid)?.at || 0);
    return explain('too_big');
  }
  if (!res.ok) return failed(d, 'failed');
  const data = await res.json().catch(() => ({}));
  remember(me.uid, d, data.at || Date.now());
  session(RETRY, null);
  explain(null);
}

/** The server refused the pass: no more tries until the next sign-in, said once. */
function refused(pass) {
  try {
    localStorage.setItem(REFUSED, pass.split('.')[1]);
  } catch {
    // not kept: the next page tries once more
  }
  explain('signed_out');
}

/**
 * Loads the saved look. Returns true when it replaced the device's (the page should reload to
 * show it).
 */
export async function pull() {
  const me = myPass();
  if (!me) return false;
  let saved;
  try {
    const res = await fetch('/api/dashboard?me=appearance', {
      headers: { Authorization: `Bearer ${me.pass}` },
    });
    if (res.status === 401) {
      refused(me.pass);
      return false;
    }
    if (!res.ok) return false;
    saved = (await res.json()).appearance;
  } catch {
    return false;
  }
  const local = snapshot();
  const rec = synced(me.uid);
  // Nothing saved (yet, or no longer: unsaved for a year, or trimmed to keep the file small):
  // this device's look becomes the account's, even if this device thinks it synced it
  if (!saved) {
    await push({ force: true });
    return false;
  }
  const savedD = JSON.stringify(
    Object.fromEntries(KEYS.filter((k) => k in saved.s).map((k) => [k, saved.s[k]])),
  );
  if (savedD === local.d) {
    remember(me.uid, local.d, saved.at);
    return false;
  }
  // Changed here since the last sync (and not saved yet): this device's wins. Not when the
  // only change here is the one a season makes by itself (js/theme-init.js: its theme
  // switched on or put back) and the account was saved elsewhere since: then the account's
  // look comes, below (2026-12-24: a device not opened for a while sent its old look over
  // the account's as soon as a season began, and the palettes made since went with it)
  const newer = rec && saved.at > (rec.at || 0);
  if (rec && rec.d !== local.d && !(newer && onlySeason(rec.d, local.s))) {
    await push();
    return false;
  }
  // Never synced here, and the account holds no choices at all (saved from a device with the
  // site's default look, e.g. the Discord Activity, which has storage of its own): this
  // device's look is kept and becomes the account's
  if (!rec && Object.keys(saved.s).length === 0) {
    await push({ force: true });
    return false;
  }
  // Saved elsewhere since (or never synced on this device): the account's look. A device
  // syncing for the first time keeps its own custom palettes alongside the account's.
  if (!rec || saved.at > (rec.at || 0)) {
    const look = { ...saved.s };
    if (!rec) {
      const both = mergePalettes(saved.s['site-palettes'], local.s['site-palettes']);
      if (both.length) look['site-palettes'] = JSON.stringify(both);
    }
    const lookD = JSON.stringify(
      Object.fromEntries(KEYS.filter((k) => k in look).map((k) => [k, look[k]])),
    );
    apply(look);
    // Reload only if it's really on the device: a browser refusing to store it would
    // otherwise reload for ever
    if (snapshot().d !== lookD) return false;
    if (lookD === savedD) remember(me.uid, savedD, saved.at);
    else await push({ force: true }); // the palettes added here, saved to the account too
    return true;
  }
  return false;
}

// What a season changes by itself (js/theme-init.js)
// A theme picked by hand on this device (js/main.js chooseTheme) and not yet saved to the
// account (2026-12-25: picked while signed out or offline, it read as a season's change
// and the account's look replaced it)
const PICKED = 'theme-picked';
const SEASON_KEYS = ['theme-mode', 'theme-seasonal', 'season-switched', 'site-theme'];

/** Does the device's look differ from the one last synced only in what a season changes? */
function onlySeason(syncedText, now) {
  // (not when the theme was picked by hand here and not saved yet: that is this device's)
  if (localStorage.getItem(PICKED)) return false;
  let was;
  try {
    was = JSON.parse(syncedText) || {};
  } catch {
    return false;
  }
  return KEYS.every((k) => SEASON_KEYS.includes(k) || (was[k] ?? null) === (now[k] ?? null));
}

let started = false;

/**
 * Keeps the look in step: loads it now if `afterSignIn` or not yet this visit (reloading the
 * page if it changed), then saves changes as they happen and as the page is left.
 */
export async function start({ afterSignIn = false } = {}) {
  if (!myPass()) return;
  let first = afterSignIn;
  try {
    first ||= !sessionStorage.getItem(PULLED);
  } catch {
    first = true;
  }
  if (first) {
    const changed = await pull();
    // Marked only once done: a page left meanwhile (the login's return) loads it again
    try {
      sessionStorage.setItem(PULLED, '1');
    } catch {
      // loaded again next page
    }
    if (changed) {
      location.reload();
      return;
    }
  }
  if (started) return;
  started = true;
  // A change saved once it has settled (the same for two checks in a row)
  let last = snapshot().d;
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const now = snapshot().d;
    if (now === last) push();
    last = now;
  }, CHECK_MS);
  const leave = () => push({ leaving: true });
  addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') leave();
  });
}
