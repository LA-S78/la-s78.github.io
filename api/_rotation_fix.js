// api/_rotation_fix.js
// Rotation corrections (owner, 2026-12-13, part 2 of season pauses): after a pause the
// rotation can give an alliance two turns in a row, or none in a round. A Steward corrects it
// on Steward Tools by naming who captures the Capitol on a coming Friday ("Set holder"), or by
// swapping two coming Fridays' holders ("Swap two weeks", two corrections saved together).
// A correction only changes who holds the Capitol that week (and so who is King and hands
// out that period's chests); the rotation itself, overrides and buyouts go on as they were,
// and no chests change hands.
//
// Kept in calendar-state.json as `rotation_fixes`: { id, group, date, tag, reason, by, at },
// `date` the Friday (GT date) of the capture, `tag` an alliance tag. One correction per
// Friday. They stay after their Friday has passed (that period's King is read from them) and
// are dropped some weeks later. The checks and the preview are in api/_rotation_preview.js.
// Helpers, not an endpoint.

import { gtDate } from './_season_pause.js';

export const FIXES_KEY = 'rotation_fixes';

/** The stored corrections, well-formed ones only. */
export function listFixes(config = {}) {
  const raw = Array.isArray(config[FIXES_KEY]) ? config[FIXES_KEY] : [];
  return raw.filter(
    (f) => f && typeof f === 'object' && f.id && /^\d{4}-\d{2}-\d{2}$/.test(f.date) && f.tag,
  );
}

/**
 * The correction for the week whose capture is at `captureMs` (any moment of that Friday,
 * GT), or null: { id, group, date, tag, reason, by, at }.
 */
export function fixAt(config = {}, captureMs) {
  if (!Number.isFinite(captureMs)) return null;
  const date = gtDate(captureMs, config);
  return listFixes(config).find((f) => f.date === date) || null;
}
