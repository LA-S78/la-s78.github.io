// api/_rotation_preview.js
// The rotation preview and the rotation corrections' checks (owner, 2026-12-13, part 2 of
// season pauses). The preview plays the coming weeks forward from the saved round with the
// pauses and corrections applied (as the site will show them), and points out what a pause
// does to the rotation:
//
//   after_freeze  an alliance captures straight after holding through a freeze as King
//   in_a_row      an alliance holds two weeks running where the rotation didn't plan it (across
//                 a new round, or by a correction)
//   twice         a correction gives an alliance a second turn in a round
//   skip          an alliance gets no turn in a round: the clock moved past its week (a KvK
//                 hold that ended), or a correction gave its week to another. A week frozen
//                 for everyone doesn't count, nor an override's buyout (paid in chests), nor a
//                 turn made up by a correction within the next four weeks.
//
// Corrections themselves are stored as api/_rotation_fix.js says. Helpers, not an endpoint.

import { DEFAULT_CALENDAR_CONFIG, getCycleState, weekLabel } from './_cycle_clock.js';
import { advanceCycleState, roundFor, startsNewRound } from './_rotation_schedule.js';
import { gtDate, gtDayMs, listPauses, pauseEnd, savePause } from './_season_pause.js';
import { FIXES_KEY, listFixes } from './_rotation_fix.js';
import { findTag } from './_alliances.js';

const DAY = 86400000;
const WEEK = 7 * DAY;
const REASON_MAX = 80;
const KEEP_WEEKS = 8; // corrections are dropped this many weeks after their Friday
const SLOTS = ['downtime', 'week_1', 'week_2', 'week_3'];

/** Monday 00:00 GT of a week's clock state. */
const mondayOf = (st) => st.captureTimestamp * 1000 - (st.captureDayOfWeek - 1) * DAY;
/** When a week's capture event starts (its garrison's start hour, GT). */
function captureStart(st, config) {
  const hour = Number({ start_hour_gt: 12, ...(config.garrison || {}) }.start_hour_gt);
  return st.captureTimestamp * 1000 + hour * 3600000;
}

/**
 * The coming weeks, as the site will show them: [{ monday, friday (GT dates), clockWeek,
 * weekName, isKW, held, frozen, king, tag, planned, fixed, round, past, current, flags }] and
 * the warnings ({ kind, tag, friday, fridays?, clockWeek? }). Starts at the first week of the
 * round under way (earlier weeks of it count for skips; `past` marks weeks whose capture has
 * begun) and runs at least `weeks` weeks on, and five weeks past the end of any pause.
 */
export function previewRotation({ config: raw = {}, cycleState = {}, map = {}, now = Date.now() }) {
  const config = { ...DEFAULT_CALENDAR_CONFIG, ...raw };
  const alliances = map.alliances || {};
  const tags = Object.keys(alliances);
  const clean = (tag) => (tag ? findTag(tags, tag) || String(tag) : null);
  const at = (ms) => getCycleState(new Date(ms + 3600000), config);
  const nowState = getCycleState(new Date(now), config);
  const thisMonday = mondayOf(nowState);

  // The round under way began at most three weeks back
  let first = thisMonday;
  for (let k = 0; k < 3; k++) {
    const before = at(first - WEEK);
    if (startsNewRound(before.clockWeek, at(first).clockWeek)) break;
    first -= WEEK;
  }
  // The weeks to show: eight on, and five past the end of any pause that ends (20 at most)
  let last = thisMonday + 8 * WEEK;
  for (const p of listPauses(config)) {
    const end = pauseEnd(p, config);
    if (Number.isFinite(end) && end > now) last = Math.max(last, end + 5 * WEEK);
  }
  last = Math.min(last, thisMonday + 20 * WEEK);

  const rows = [];
  // This week's round, on this week (the saved one moves on only at Friday's reward period)
  let round = cycleState?.active_schedule
    ? { ...roundFor(cycleState, map, nowState.clockWeek), current_week: nowState.clockWeek }
    : null;
  let roundNo = 0;
  for (let monday = first; monday <= last; monday += WEEK) {
    const st = at(monday);
    const prev = rows[rows.length - 1];
    if (prev && startsNewRound(prev.clockWeek, st.clockWeek)) roundNo += 1;
    // Each coming week moves the round on as Friday's reward period will (a new round when
    // the clock goes back to the Off-Week or jumps back)
    if (round && monday > thisMonday && prev && prev.clockWeek !== st.clockWeek)
      round = advanceCycleState(round, map, st.clockWeek);
    const frozen = st.captureFrozen;
    const planned = clean(round?.active_schedule?.[st.scheduleSlot]) || null;
    const king = frozen ? clean(frozen.king) : null;
    const fix = st.fixed;
    rows.push({
      monday: gtDate(mondayOf(st), config),
      friday: gtDate(st.captureTimestamp * 1000, config),
      clockWeek: st.clockWeek,
      weekName: weekLabel(st.clockWeek),
      isKW: Boolean(st.kwWeekType),
      held: Boolean(st.kvkHeld),
      frozen: Boolean(frozen),
      king,
      tag: frozen ? king : fix ? clean(fix.tag) : planned,
      planned,
      fixed: fix ? { id: fix.id, group: fix.group, reason: fix.reason || '' } : null,
      round: roundNo,
      schedule: round?.active_schedule || null,
      past: captureStart(st, config) <= now,
      current: mondayOf(st) === thisMonday,
      flags: [],
    });
  }
  const warnings = findWarnings(rows);
  for (const r of rows) delete r.schedule;
  return { rows, warnings };
}

/** The warnings for a run of weeks (previewRotation), each also flagged on its row. */
function findWarnings(rows) {
  const out = [];
  // (`mark`: false for a warning about no week in particular: it's shown, but no row flagged)
  const warn = (row, w, mark = true) => {
    if (row.past) return;
    if (mark) row.flags.push(w.kind);
    out.push(w);
  };
  rows.forEach((row, i) => {
    const prev = rows[i - 1];
    if (!prev || row.frozen || !row.tag) return;
    if (prev.frozen) {
      if (prev.king && prev.king === row.tag)
        warn(row, { kind: 'after_freeze', tag: row.tag, friday: row.friday });
    } else if (prev.tag === row.tag && (prev.round !== row.round || prev.fixed || row.fixed)) {
      warn(row, {
        kind: 'in_a_row',
        tag: row.tag,
        friday: row.friday,
        fridays: [prev.friday, row.friday],
      });
    }
  });
  // Round by round: a second turn given by a correction, and an alliance with no turn
  const rounds = [...new Set(rows.map((r) => r.round))];
  for (const n of rounds) {
    const span = rows.filter((r) => r.round === n);
    const after = rows.filter((r) => r.round > n);
    const complete = after.length > 0;
    const live = span.filter((r) => !r.frozen && r.tag);
    // A second turn, by a correction (not two weeks running: that's in_a_row)
    const byTag = new Map();
    for (const r of live) byTag.set(r.tag, [...(byTag.get(r.tag) || []), r]);
    for (const [tag, turns] of byTag) {
      if (turns.length < 2 || !turns.some((r) => r.fixed)) continue;
      const apart = turns.some((r, i) => i > 0 && rows.indexOf(r) - rows.indexOf(turns[i - 1]) > 1);
      if (!apart) continue;
      const at = turns.find((r) => r.fixed && !r.past) || turns[turns.length - 1];
      warn(at, { kind: 'twice', tag, friday: at.friday, fridays: turns.map((r) => r.friday) });
    }
    // No turn: the round's alliances, week by week
    const schedule = span[0]?.schedule;
    if (!schedule) continue;
    for (const slot of SLOTS) {
      const tag = span[0] && findIn(rows, schedule[slot]);
      if (!tag) continue;
      const clockWeek = SLOTS.indexOf(slot);
      const ofSlot = span.filter((r) => r.clockWeek === clockWeek);
      if (ofSlot.some((r) => r.frozen)) continue; // frozen for everyone
      if (live.some((r) => r.tag === tag)) continue;
      if (!ofSlot.length && !complete) continue; // its week is still to come
      // Made up by a correction within four weeks
      if (after.slice(0, 4).some((r) => r.fixed && r.tag === tag)) continue;
      const at = ofSlot.find((r) => !r.past) || ofSlot[0] || after[0];
      // Flagged on its week when another got it; a week the clock skipped has no row
      if (at) warn(at, { kind: 'skip', tag, clockWeek, friday: at.friday }, ofSlot.length > 0);
    }
  }
  return out;
}

/** A tag as the rows write it (the schedule may differ in case or accents). */
function findIn(rows, tag) {
  if (!tag) return null;
  const known = [...new Set(rows.flatMap((r) => [r.tag, r.planned, r.king]).filter(Boolean))];
  return findTag(known, tag) || String(tag).trim();
}

/** A week a correction can name: its Friday's clock state, or an error key. */
function fixableWeek(date, config, now) {
  const ms = gtDayMs(date, config);
  if (!Number.isFinite(ms)) return { error: 'fix_date' };
  const st = getCycleState(new Date(ms + 12 * 3600000), config);
  if (gtDate(st.captureTimestamp * 1000, config) !== date) return { error: 'fix_date' };
  if (captureStart(st, config) <= now) return { error: 'fix_past' };
  if (st.captureFrozen) return { error: 'fix_frozen' };
  if (st.fixed) return { error: 'fix_taken' };
  return { st };
}

/**
 * Saves a correction into the calendar settings (changes `config` in place).
 * input: { kind: 'set', date, tag, reason } or { kind: 'swap', date, other, reason }.
 * Returns { fixes } (what was saved) or { error } (an api_dashboard key).
 */
export function saveFix(
  config,
  input,
  { cycleState = {}, map = {}, now = Date.now(), by = '' } = {},
) {
  const full = { ...DEFAULT_CALENDAR_CONFIG, ...config };
  const reason = String(input?.reason ?? '')
    .trim()
    .slice(0, REASON_MAX);
  if (!reason) return { error: 'fix_reason' };
  const kind = input?.kind === 'swap' ? 'swap' : 'set';
  const dates =
    kind === 'swap'
      ? [String(input?.date || ''), String(input?.other || '')]
      : [String(input?.date || '')];
  if (kind === 'swap' && dates[0] === dates[1]) return { error: 'fix_same' };
  for (const d of dates) {
    const w = fixableWeek(d, full, now);
    if (w.error) return w;
  }
  // Who holds those weeks now (the rotation, with the pauses)
  const { rows } = previewRotation({ config: full, cycleState, map, now });
  const holder = (d) => rows.find((r) => r.friday === d)?.tag || null;
  let tags;
  if (kind === 'swap') {
    const [a, b] = dates.map(holder);
    if (!a || !b) return { error: 'fix_date' };
    if (a === b) return { error: 'fix_same' };
    tags = [b, a];
  } else {
    const tag = findTag(Object.keys(map.alliances || {}), input?.tag);
    if (!tag) return { error: 'fix_tag' };
    if (holder(dates[0]) === tag) return { error: 'fix_same' };
    tags = [tag];
  }
  const group = `fix_${now.toString(36)}`;
  const at = new Date(now).toISOString();
  const fixes = dates.map((date, i) => ({
    id: `${group}_${i}`,
    group,
    kind,
    date,
    tag: tags[i],
    reason,
    by,
    at,
  }));
  // Corrections well past their Friday aren't needed any more
  const oldest = gtDate(now - KEEP_WEEKS * WEEK, full);
  config[FIXES_KEY] = [...listFixes(config).filter((f) => f.date >= oldest), ...fixes];
  return { fixes };
}

/** Removes a correction (both weeks of a swap); only while its Fridays are still to come. */
export function undoFix(config, group, { now = Date.now() } = {}) {
  const full = { ...DEFAULT_CALENDAR_CONFIG, ...config };
  const list = listFixes(config);
  const mine = list.filter((f) => f.group === group);
  if (!mine.length) return { error: 'fix_gone' };
  for (const f of mine) {
    const st = getCycleState(new Date(gtDayMs(f.date, full) + 12 * 3600000), full);
    if (captureStart(st, full) <= now) return { error: 'fix_past' };
  }
  config[FIXES_KEY] = list.filter((f) => f.group !== group);
  return { undone: group };
}

/**
 * The corrections still to come, a swap's two weeks together:
 * [{ group, kind, reason, by, at, weeks: [{ date, tag, was, clockWeek }] }] (`was`: the rotation's
 * alliance that week, from the preview's rows).
 */
export function currentFixes(config, rows, now = Date.now()) {
  const full = { ...DEFAULT_CALENDAR_CONFIG, ...config };
  const today = gtDate(now, full);
  const groups = new Map();
  for (const f of listFixes(config).sort((a, b) => a.date.localeCompare(b.date))) {
    if (!groups.has(f.group)) groups.set(f.group, []);
    groups.get(f.group).push(f);
  }
  return [...groups.values()]
    .filter((fs) => fs.some((f) => f.date >= today))
    .map((fs) => ({
      group: fs[0].group,
      kind: fs[0].kind || (fs.length > 1 ? 'swap' : 'set'),
      reason: fs[0].reason || '',
      by: fs[0].by || '',
      at: fs[0].at || null,
      weeks: fs.map((f) => {
        const row = rows.find((r) => r.friday === f.date);
        return {
          date: f.date,
          tag: f.tag,
          was: row?.planned || null,
          clockWeek: row ? row.clockWeek : null,
        };
      }),
    }));
}

/**
 * The preview with a draft applied, not saved: a pause (input as savePause takes it) or a
 * correction (as saveFix takes it). Returns { rows, warnings } or { error }.
 */
export function previewDraft({ config, cycleState, map, now = Date.now(), pause, fix }) {
  const draft = {
    ...config,
    season_pauses: [...(config.season_pauses || [])],
    [FIXES_KEY]: [...(config[FIXES_KEY] || [])],
  };
  if (pause) {
    const out = savePause(draft, pause, { alliances: map.alliances || {}, now });
    if (out.error) return out;
  }
  if (fix) {
    const out = saveFix(draft, fix, { cycleState, map, now });
    if (out.error) return out;
  }
  return previewRotation({ config: draft, cycleState, map, now });
}
