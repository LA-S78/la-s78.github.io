// api/_season_pause.js
// Season pauses (owner, 2026-12-13, after a mock-up): between seasons Kingdom War is
// sometimes on hold, and sometimes the King is frozen. A Steward schedules a pause with
// dates (Steward tools page); one pause can hold either part or both:
//
//   kvk     Kingdom War on hold: no battle, battle reminder, Won/Lost prompt, King of Battle
//           reward, defense override or new buyout (running buyouts keep paying). The
//           Capitol still changes hands in its order. When it ends, the week clock is set so
//           that Monday is the week chosen ("resumes as": the Off-Week, a new round of the
//           rotation, or Week 1).
//   capitol The Capitol frozen: the named King holds it, with no capture and no garrison;
//           chests go out only if there is a King ("No King yet" at a server's start gives
//           none). Afterwards the rotation goes by the date, not on from where it stopped.
//
// Either part may have no end date ("until further notice"). The 28-day clock keeps running
// underneath, and the Top 4 race carries on. Kept in calendar-state.json as `season_pauses`;
// pauses that are over stay there, since a KvK hold that ended moved the clock.
// Helpers, not an endpoint.

import { findTag } from './_alliances.js';

const DAY = 86400000;
const WEEK = 7 * DAY;
export const PAUSES_KEY = 'season_pauses';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const NAME_MAX = 40;

/** 00:00 GT of a date (YYYY-MM-DD), in Unix ms; NaN when it isn't a real date. */
export function gtDayMs(date, config = {}) {
  if (!DATE_RE.test(String(date || ''))) return NaN;
  const offset = Number(config.server_tz_offset_hours ?? -2);
  const ms = Date.parse(`${date}T00:00:00Z`) - offset * 3600000;
  // 2026-02-31 parses as March: only a date that reads back the same is real
  return new Date(ms + offset * 3600000).toISOString().slice(0, 10) === date ? ms : NaN;
}

/** The GT date (YYYY-MM-DD) of a moment. */
export function gtDate(ms, config = {}) {
  const offset = Number(config.server_tz_offset_hours ?? -2);
  return new Date(ms + offset * 3600000).toISOString().slice(0, 10);
}

/** 1 = Monday ... 7 = Sunday, of a GT date. */
const weekday = (date) => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** A pause's parts as times: { start, kvkEnd, capitolEnd } (ms; Infinity = no end date). */
function span(p, config) {
  const start = gtDayMs(p.start, config);
  const end = (part) => (part ? (part.end ? gtDayMs(part.end, config) : Infinity) : null);
  return { start, kvkEnd: end(p.kvk), capitolEnd: end(p.capitol) };
}

/** When a pause is over (ms; Infinity while a part has no end date). */
export function pauseEnd(p, config = {}) {
  const s = span(p, config);
  return Math.max(s.kvkEnd ?? -Infinity, s.capitolEnd ?? -Infinity);
}

/** The stored pauses, well-formed ones only, in date order. */
export function listPauses(config = {}) {
  const raw = Array.isArray(config[PAUSES_KEY]) ? config[PAUSES_KEY] : [];
  return raw
    .filter((p) => p && typeof p === 'object' && p.id && (p.kvk || p.capitol))
    .filter((p) => Number.isFinite(gtDayMs(p.start, config)))
    .sort((a, b) => gtDayMs(a.start, config) - gtDayMs(b.start, config));
}

/**
 * What is paused at a moment: null, or { id, name, kvk, capitol } where kvk is
 * { end, resumeAs } while Kingdom War is on hold and capitol is { end, king } while the
 * Capitol is frozen (end: a GT date, or null for "until further notice"; king: a tag or null).
 */
export function pauseAt(config = {}, t = Date.now()) {
  for (const p of listPauses(config)) {
    const s = span(p, config);
    if (t < s.start) continue;
    const kvk =
      p.kvk && t < s.kvkEnd ? { end: p.kvk.end || null, resumeAs: p.kvk.resume_as || 'off' } : null;
    const capitol =
      p.capitol && t < s.capitolEnd
        ? { end: p.capitol.end || null, king: p.capitol.king || null }
        : null;
    if (kvk || capitol) return { id: p.id, name: p.name || '', kvk, capitol };
  }
  return null;
}

/** The calendar week (1..4, the settings' order) a pause's KvK resumes as. */
function resumeWeek(config, resumeAs) {
  const rotation = Array.isArray(config.capitol_rotation) ? config.capitol_rotation : [];
  const sorted = [...rotation].sort((a, b) => Number(a.week) - Number(b.week));
  const pick = resumeAs === 'week_1' ? sorted.find((w) => w.is_kw) : sorted.find((w) => !w.is_kw);
  return Number(pick?.week) || 1;
}

/**
 * The week clock's anchor at a moment: the settings' own, moved by every KvK hold that ended
 * by then so that its last Monday became the week it resumes as. Before a hold ends, and for
 * a hold with no end date, the clock runs on as it was.
 */
export function clockAnchor(config = {}, t = Date.now()) {
  let anchor = new Date(config.cycle_anchor).getTime();
  for (const p of listPauses(config)) {
    if (!p.kvk?.end) continue;
    const end = gtDayMs(p.kvk.end, config);
    // (A hold ended the day it began, by "End now", held nothing and moves nothing)
    if (!Number.isFinite(end) || end > t || end <= gtDayMs(p.start, config)) continue;
    anchor = end - (resumeWeek(config, p.kvk.resume_as) - 1) * WEEK;
  }
  return anchor;
}

/** The text and tags a Steward typed, cleaned; an error key (api_steward) when not usable. */
export function checkPause(
  input,
  { config = {}, alliances = {}, now = Date.now(), editing = null } = {},
) {
  const name = String(input?.name ?? '')
    .trim()
    .slice(0, NAME_MAX);
  const start = String(input?.start || '');
  const wantKvk = Boolean(input?.kvk);
  const wantCapitol = Boolean(input?.capitol);
  // A part that has ended is kept as it is, whatever is sent (2026-12-24: a pause of two parts
  // couldn't be edited once one had ended, its end being "in the past"; and leaving the part
  // out to get round that took the KvK hold away, which moved the week count for good)
  // (ended: from the day after its end, so "End now" can be taken back the same day; or
  // ended the day the pause began, having held nothing. 2026-12-25)
  const ended = (part) =>
    part?.end &&
    Number.isFinite(gtDayMs(part.end, config)) &&
    (gtDayMs(part.end, config) + DAY <= now || part.end <= editing.start);
  const keptKvk = editing && ended(editing.kvk) ? editing.kvk : null;
  const keptCapitol = editing && ended(editing.capitol) ? editing.capitol : null;
  if (!name) return { error: 'pause_name' };
  if (!wantKvk && !wantCapitol && !keptKvk && !keptCapitol) return { error: 'pause_parts' };
  const startMs = gtDayMs(start, config);
  if (!Number.isFinite(startMs)) return { error: 'pause_dates' };
  const today = gtDayMs(gtDate(now, config), config);
  const started = editing && gtDayMs(editing.start, config) <= now;
  // A pause that has started keeps its start; a new one starts today or later
  if (started ? start !== editing.start : startMs < today) return { error: 'pause_start' };

  const pause = { id: editing?.id || `pause_${now.toString(36)}`, name, start };
  if (keptKvk) pause.kvk = keptKvk;
  else if (wantKvk) {
    const end = input.kvk.end ? String(input.kvk.end) : null;
    const resumeAs = input.kvk.resume_as === 'week_1' ? 'week_1' : 'off';
    if (end) {
      const endMs = gtDayMs(end, config);
      // KvK comes back on a Monday, after the start and not in the past
      if (!Number.isFinite(endMs) || endMs <= startMs || endMs < today)
        return { error: 'pause_dates' };
      if (weekday(end) !== 1) return { error: 'pause_monday' };
    }
    pause.kvk = { end, resume_as: resumeAs };
  }
  if (keptCapitol) pause.capitol = keptCapitol;
  else if (wantCapitol) {
    const end = input.capitol.end ? String(input.capitol.end) : null;
    if (end) {
      const endMs = gtDayMs(end, config);
      if (!Number.isFinite(endMs) || endMs <= startMs || endMs < today)
        return { error: 'pause_dates' };
    }
    let king = null;
    if (input.capitol.king) {
      king = findTag(Object.keys(alliances), input.capitol.king);
      if (!king) return { error: 'pause_king' };
    }
    pause.capitol = { end, king };
  }
  // One pause at a time: none may overlap another
  const from = startMs;
  const to = pauseEnd(pause, config);
  const clash = listPauses(config).some(
    (p) => p.id !== pause.id && gtDayMs(p.start, config) < to && from < pauseEnd(p, config),
  );
  if (clash) return { error: 'pause_overlap' };
  return { pause };
}

/**
 * Saves a pause into the calendar settings (changes `config` in place): a new one, or an
 * edit of one not over yet. Returns { pause } or { error }.
 */
export function savePause(config, input, { alliances = {}, now = Date.now(), by = '' } = {}) {
  const list = Array.isArray(config[PAUSES_KEY]) ? config[PAUSES_KEY] : [];
  const editing = input?.id ? list.find((p) => p.id === input.id) : null;
  if (input?.id && !editing) return { error: 'pause_gone' };
  if (editing && pauseEnd(editing, config) <= now) return { error: 'pause_over' };
  const out = checkPause(input, { config, alliances, now, editing });
  if (out.error) return out;
  const stamp = new Date(now).toISOString();
  const pause = editing
    ? {
        ...editing,
        ...out.pause,
        kvk: out.pause.kvk,
        capitol: out.pause.capitol,
        updated_by: by,
        updated_at: stamp,
      }
    : { ...out.pause, created_by: by, created_at: stamp };
  if (!pause.kvk) delete pause.kvk;
  if (!pause.capitol) delete pause.capitol;
  config[PAUSES_KEY] = [...list.filter((p) => p.id !== pause.id), pause];
  return { pause };
}

/**
 * Ends a pause now (changes `config` in place). One that hasn't started is removed; one under
 * way ends today: the freeze at once, KvK from the next Monday (today, if it's Monday), since
 * the week clock moves on Mondays. Returns { ended: 'removed' | 'ended' } or { error }.
 */
export function endPause(config, id, { now = Date.now(), by = '' } = {}) {
  const list = Array.isArray(config[PAUSES_KEY]) ? config[PAUSES_KEY] : [];
  const p = list.find((x) => x.id === id);
  if (!p) return { error: 'pause_gone' };
  if (gtDayMs(p.start, config) > now) {
    config[PAUSES_KEY] = list.filter((x) => x.id !== id);
    return { ended: 'removed' };
  }
  if (pauseEnd(p, config) <= now) return { error: 'pause_over' };
  const today = gtDate(now, config);
  const todayMs = gtDayMs(today, config);
  const ended = { ...p, updated_by: by, updated_at: new Date(now).toISOString() };
  if (p.kvk && span(p, config).kvkEnd > now) {
    const monday = gtDate(todayMs + ((8 - weekday(today)) % 7) * DAY, config);
    // A hold that started today, a Monday, ends the same day (nothing was held)
    ended.kvk = { ...p.kvk, end: monday > p.start ? monday : p.start };
  }
  if (p.capitol && span(p, config).capitolEnd > now) {
    ended.capitol = { ...p.capitol, end: today };
  }
  config[PAUSES_KEY] = list.map((x) => (x.id === id ? ended : x));
  return { ended: 'ended', pause: ended };
}

/** The pauses a page shows: under way or to come (not the ones that are over). */
export function currentPauses(config = {}, now = Date.now()) {
  return listPauses(config)
    .filter((p) => pauseEnd(p, config) > now)
    .map((p) => ({
      id: p.id,
      name: p.name || '',
      start: p.start,
      started: gtDayMs(p.start, config) <= now,
      kvk: p.kvk ? { end: p.kvk.end || null, resume_as: p.kvk.resume_as || 'off' } : null,
      capitol: p.capitol ? { end: p.capitol.end || null, king: p.capitol.king || null } : null,
    }));
}
