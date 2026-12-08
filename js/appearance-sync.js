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
const CHECK_MS = 4000;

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
    localStorage.setItem(SYNCED, JSON.stringify({ u: uid, d, at }));
  } catch {
    // not kept: the next visit compares again
  }
}

/** Puts a saved look on the device (every setting replaced, missing ones cleared). */
function apply(s) {
  try {
    for (const k of KEYS) {
      if (typeof s[k] === 'string') localStorage.setItem(k, s[k]);
      else localStorage.removeItem(k);
    }
  } catch {
    // storage refused: the device keeps its look
  }
}

/** Saves the device's look if it changed since the last sync (or always, with `force`). */
export async function push({ leaving = false, force = false } = {}) {
  const me = myPass();
  if (!me) return;
  const { s, d } = snapshot();
  if (!force && synced(me.uid)?.d === d) return;
  try {
    const res = await fetch('/api/dashboard', {
      method: 'POST',
      keepalive: leaving,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${me.pass}` },
      body: JSON.stringify({ action: 'save-my-appearance', s }),
    });
    // Refused as too big: not sent again until the look changes (the device keeps it)
    if (res.status === 413) return remember(me.uid, d, synced(me.uid)?.at || 0);
    if (!res.ok) return;
    const data = await res.json();
    remember(me.uid, d, data.at || Date.now());
  } catch {
    // offline: tried again at the next change or visit
  }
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
  // Changed here since the last sync (and not saved yet): this device's wins
  if (rec && rec.d !== local.d) {
    await push();
    return false;
  }
  // Saved elsewhere since (or never synced on this device): the account's look
  if (!rec || saved.at > (rec.at || 0)) {
    apply(saved.s);
    remember(me.uid, snapshot().d, saved.at);
    return true;
  }
  return false;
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
