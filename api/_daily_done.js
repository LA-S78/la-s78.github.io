// api/_daily_done.js
// "Nothing more to do today" for the 5-minute check's daily jobs (owner report, 2026-12-08:
// Vercel Blob's free monthly operations ran out). The migration refresh and the blacklist
// lookups read their files from Blob on every check from 04:00 to 19:00 GT, long after the
// day's work was done: about 700 reads a day. Once a check finds nothing it can do, the job
// notes the day here, in the Gist (read on every check anyway, and free), and the day's
// other checks skip it without touching Blob.
//
// `key` is a fingerprint of what decides the work (the linked tables, the blacklist): when a
// Steward changes it during the day, the note no longer matches and the job runs again.

import crypto from 'crypto';
import { gistJson, updateGist } from './_gist.js';

export const DONE_FILE = 'daily-jobs-done.json';

/** A short fingerprint of any JSON value. */
export const fingerprint = (value) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify(value ?? null))
    .digest('hex')
    .slice(0, 12);

/** Whether `job` already found nothing to do on `day`, with the same `key`. */
export function doneToday(gist, job, day, key = '') {
  const note = gistJson(gist, DONE_FILE, {})?.[job];
  return Boolean(note && note.day === day && note.key === key);
}

/** Notes that `job` has nothing more to do on `day` (one small Gist save a day per job). */
export async function markDone(gist, job, day, key = '', { save = updateGist } = {}) {
  if (doneToday(gist, job, day, key)) return;
  await save(
    (fresh) => {
      const all = gistJson(fresh, DONE_FILE, {}) || {};
      if (all[job]?.day === day && all[job]?.key === key) return null;
      all[job] = { day, key };
      return { files: { [DONE_FILE]: all }, description: `Daily ${job}: done for ${day}` };
    },
    { gist },
  );
}

/**
 * The Gist file without `job`'s note, for a save that gives the job new work (an approved
 * blacklist proposal with an ID): the next check runs it the same day. Null when there's no
 * note to remove (nothing to save).
 */
export function withoutDone(gist, job) {
  const all = gistJson(gist, DONE_FILE, {}) || {};
  if (!all[job]) return null;
  const { [job]: _gone, ...rest } = all;
  return rest;
}
