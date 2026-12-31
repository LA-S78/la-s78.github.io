// api/_steward_folds.js
// Which cards each Steward keeps folded on the Steward tools page (owner, 2026-12-28), so it's
// the same on their every device. Reached through /api/dashboard (no new server function):
//   GET ?steward=overview                       its `folds`: { <card>: true (open) | false }
//   GET ?steward=folds-save&data={"race":false} keeps those cards' state; the others stay
// The page's side: js/steward-folds.js.
//
// Kept in the store (Upstash), one hash per Steward, named by a keyed hash of their Discord ID
// (never the ID itself, as api/_appearance.js); a field per card, so two devices changing
// different cards at once both keep theirs. Helpers, not an endpoint.

import { appearanceKey } from './_appearance.js';
import { keyPrefix, store } from './_map_session.js';

/** The cards (data-fold in portal/steward.html) and the migration card's two tables. */
export const FOLDS = [
  'roster',
  'pending',
  'pauses',
  'rotation',
  'race',
  'map-seasons',
  'board-pings',
  'lookup',
  'migration',
  'migration-applications',
  'migration-blacklist',
  'stickers',
  'sticker-new',
  'lantern-access',
  'engage',
  'press-timing',
  'coins',
  'costs',
  'crashes',
  'key-maker',
  'quota',
];

const keyOf = (uid) =>
  `${keyPrefix()}steward-folds:${appearanceKey(uid, process.env.DISCORD_BOT_TOKEN)}`;

/** Only known cards, each open (true) or folded (false). */
export function cleanFolds(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of FOLDS) if (typeof raw[id] === 'boolean') out[id] = raw[id];
  return out;
}

/** The Steward's choices, or null when the store can't say (the page uses its own copy). */
export async function readFolds(uid) {
  try {
    const [flat] = await store([['HGETALL', keyOf(uid)]]);
    const out = {};
    for (let i = 0; i < (flat || []).length; i += 2) out[flat[i]] = flat[i + 1] === '1';
    return cleanFolds(out);
  } catch {
    return null;
  }
}

/** Keeps the cards in `text` (JSON). False when there's none to keep. */
export async function saveFolds(uid, text) {
  let raw = null;
  try {
    raw = JSON.parse(String(text || ''));
  } catch {
    // not JSON: nothing to keep
  }
  const fields = Object.entries(cleanFolds(raw)).flatMap(([id, open]) => [id, open ? '1' : '0']);
  if (!fields.length) return false;
  await store([['HSET', keyOf(uid), ...fields]]);
  return true;
}
