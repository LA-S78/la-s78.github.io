// api/_appearance.js
// A person's own Appearance, saved to their account (owner, 2026-12-08), so it follows them
// to their other devices and into the Discord Activity. Reached through /api/dashboard (the
// free Vercel plan allows 12 server functions; this adds none):
//   GET  ?me=appearance                 -> { appearance: { s: {key: value}, at } | null }
//   POST { action: 'save-my-appearance', s: {key: value} } -> { ok, at }
// The browser side, which settings and when: js/appearance-sync.js.
//
// Kept in the Gist as user-appearance.json: { <key>: { s, at } }, where the key is a keyed
// hash of the person's Discord ID (never the ID itself). Entries not saved for a year are
// dropped at the next save (saved, not seen: a device whose entry is gone saves it again on
// its next visit). Guests have no login pass, so nothing is kept for them.

import crypto from 'crypto';
import { gistJson, updateGist } from './_gist.js';
import { reportGistFailure } from './_gist_log.js';
import { say } from './_messages.js';

const FILE = 'user-appearance.json';
const YEAR_MS = 365 * 24 * 3600 * 1000;
const MAX_TOTAL = 4000; // characters for one person's settings, palettes included (several palettes)
// The whole file stays well under GitHub's 1 MB, past which a Gist read cuts a file short:
// a save that would go over drops the entries saved longest ago first (their devices save
// them again on their next visit, js/appearance-sync.js)
const MAX_FILE = 800000;

// The settings (localStorage keys, as js/appearance-sync.js sends them)
const ELEMENTS = ['switch', 'toggle', 'primary', 'nav', 'pill'];
const SHORT = new Set([
  'site-theme',
  'site-theme-everyday',
  'theme-mode',
  'theme-seasonal',
  'theme-custom',
  'seasonal-off',
  'season-switched',
  'switch-scope',
  'switch-fx',
  'switch-paint',
  ...ELEMENTS.flatMap((e) => [`switch-fx-${e}`, `switch-paint-${e}`]),
]);
const LONG = new Set(['site-palettes']); // the custom palettes, as JSON

/** The person's key in the file: a keyed hash of their Discord ID. */
export function appearanceKey(uid, secret) {
  return crypto
    .createHmac('sha256', String(secret))
    .update(`appearance:${uid}`)
    .digest('base64url')
    .slice(0, 32);
}

/** Only known settings, as short strings (or the palettes' JSON); null if too big. */
export function cleanSettings(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') continue;
    if (SHORT.has(key) && value.length <= 200 && !/[<>]/.test(value)) out[key] = value;
    else if (LONG.has(key) && value.length <= MAX_TOTAL) {
      try {
        if (Array.isArray(JSON.parse(value))) out[key] = value;
      } catch {
        // not the palettes' JSON: left out
      }
    }
  }
  return JSON.stringify(out).length <= MAX_TOTAL ? out : null;
}

/** Drops the entries saved longest ago (never `keep`) until the file fits MAX_FILE. */
export function trimToSize(all, keep) {
  let size = JSON.stringify(all).length;
  if (size <= MAX_FILE) return;
  const oldest = Object.entries(all)
    .filter(([k]) => k !== keep)
    .sort((a, b) => (a[1]?.at || 0) - (b[1]?.at || 0));
  for (const [k, v] of oldest) {
    if (size <= MAX_FILE) break;
    size -= JSON.stringify({ [k]: v }).length - 1;
    delete all[k];
  }
}

/** Answers ?me=appearance and 'save-my-appearance'; anything else returns false. */
export async function myAppearance(req, res, { gist, session, secret }) {
  const key = appearanceKey(session.uid, secret);
  // Cut short by GitHub (over 1 MB): not readable, and never saved over (MAX_FILE keeps it
  // from happening)
  if (gist?.files?.[FILE]?.truncated) {
    reportGistFailure('truncated', { files: [FILE] });
    return res.status(503).json({ error: 'Saved appearances are unavailable.' });
  }
  if (req.method === 'GET' && req.query?.me === 'appearance') {
    const saved = gistJson(gist, FILE, {})[key] || null;
    return res.status(200).json({ appearance: saved && { s: saved.s || {}, at: saved.at || 0 } });
  }
  if (req.method === 'POST' && req.body?.action === 'save-my-appearance') {
    const s = cleanSettings(req.body.s);
    if (!s) return res.status(413).json({ error: 'Too big to save.' });
    const at = Date.now();
    try {
      await updateGist(
        (fresh) => {
          if (fresh?.files?.[FILE]?.truncated) {
            reportGistFailure('truncated', { files: [FILE] });
            throw new Error(`${FILE} is too large to read.`);
          }
          const all = gistJson(fresh, FILE, {});
          for (const [k, v] of Object.entries(all))
            if (!v?.at || at - v.at > YEAR_MS) delete all[k];
          all[key] = { s, at };
          trimToSize(all, key);
          return { files: { [FILE]: all }, description: 'Save a person’s appearance' };
        },
        { gist },
      );
    } catch (err) {
      // Logged without the settings or whose they are; the device keeps the look and tries later
      console.error('Appearance not saved:', err.message);
      return res.status(503).json({ error: say('api_dashboard.appearance_save_failed') });
    }
    return res.status(200).json({ ok: true, at });
  }
  return false;
}
