// api/_garrison.js
// The garrison plan for the week's Capitol event (owner, 2026-12-11), shown under the Capitol
// holder card on the calendar until the event is over. The server's rule: the alliance
// holding the Capitol garrisons first, the alliance due to capture it garrisons last, and
// the other Top 4 alliances garrison in between, by rank.
// Four slots for now (owner's choice, "option 2"): the event keeps its 6 hours and no
// alliance is left out. The capturer's last window is the 2 hours a capture takes to reach
// 100% (which ends the event); the other three share the first 4 hours (1h 20m each).
// All of it is calendar settings (`garrison` in calendar-state.json, defaults in
// api/_cycle_clock.js: start hour, length, slots, capture time) and can change without code.
// With three slots the same rule gives the old one: #4 sits out unless it is capturing, in
// which case #3 does (the highest-ranked of the others is kept).
// Helpers, not an endpoint.

import { DEFAULT_CALENDAR_CONFIG, describeRotation, getCycleState } from './_cycle_clock.js';
import { resolveCohortSchedule, roundFor } from './_rotation_schedule.js';

/**
 * @param {object} p
 * @param {string|null} p.holder the alliance holding the Capitol before the capture
 * @param {string|null} p.next the alliance due to capture it
 * @param {object} p.alliances map-state alliances ({ TAG: { rank } })
 * @param {number} [p.slots] how many alliances garrison (default 4)
 * @returns {string[]} tags in garrison order (empty when the capturer is not known)
 */
export function garrisonOrder({ holder, next, alliances = {}, slots = 4 }) {
  if (!next) return [];
  const same = (a, b) => String(a || '').toUpperCase() === String(b || '').toUpperCase();
  const topFour = Object.entries(alliances)
    .map(([tag, a]) => ({ tag: tag.trim(), rank: parseInt(a?.rank, 10) }))
    .filter((a) => a.rank >= 1 && a.rank <= 4)
    .sort((a, b) => a.rank - b.rank)
    .map((a) => a.tag);
  const first = holder && !same(holder, next) ? [holder] : [];
  const room = Math.max(0, Math.min(4, Number(slots) || 4) - first.length - 1);
  const others = topFour.filter((tag) => !same(tag, holder) && !same(tag, next)).slice(0, room);
  return [...first, ...others, next];
}

/**
 * How long each alliance garrisons, in minutes, in order. The last (the capturer) holds for
 * `captureHours`, the time a capture takes to reach 100%, which ends the event; the others
 * share what is left equally. (Four equal 1h 30m windows left everyone short of 100%, so
 * the event would run on: owner, 2026-12-11.) Without a capture time that fits, all equal.
 */
export function garrisonMinutes(count, eventHours = 6, captureHours = 2) {
  const total = Math.round((Number(eventHours) || 6) * 60);
  const last = Math.round((Number(captureHours) || 0) * 60);
  if (count < 1) return [];
  if (count === 1 || last <= 0 || last >= total) {
    return Array.from({ length: count }, () => Math.round(total / count));
  }
  const each = Math.round((total - last) / (count - 1));
  return [...Array.from({ length: count - 1 }, () => each), last];
}

/**
 * The calendar's garrison plan for this week's Capitol event: the order, each alliance's
 * colour and its window (start and end, Unix ms). Sent until the event is over (afterwards
 * the card names the holder); the page marks the window under way from the clock.
 * @param {object} status getCycleState() for now, with .rotation (describeRotation)
 * @param {object} config the calendar settings
 * @param {object} alliances map-state alliances with their display colours
 * @param {number} [now] Unix ms
 * @returns {{start: number, end: number, captureMinutes: number, windows: {tag: string,
 *   color: string|null, start: number, end: number, leaveAt?: number, captures?: true}[]}|null}
 *   leaveAt: the capture percentage to leave at (all but the capturer, which has captures)
 */
export function describeGarrison(status, config = {}, alliances = {}, now = Date.now()) {
  // No event while the Capitol is frozen (season pauses: the King holds it)
  if (!status || status.captureFrozen) return null;
  const rotation = Array.isArray(status.rotation) ? status.rotation : [];
  if (!rotation.length) return null;
  const settings = {
    slots: 4,
    event_hours: 6,
    capture_hours: 2,
    start_hour_gt: 12,
    ...(config.garrison || {}),
  };
  // The event on the capture day (captureTimestamp is that day's 00:00 GT)
  const start = status.captureTimestamp * 1000 + Number(settings.start_hour_gt) * 3600000;
  const end = start + (Number(settings.event_hours) || 6) * 3600000;
  if (!Number.isFinite(start) || now >= end) return null;

  const week = Number(status.currentWeekNumber);
  const weeks = rotation.map((r) => r.week);
  // Last week's alliance holds the Capitol until this week's captures it (the week before
  // the cycle's first is its last, as the rotation board shows it)
  const previousWeek = week <= Math.min(...weeks) ? Math.max(...weeks) : week - 1;
  const holder = rotation.find((r) => r.week === previousWeek)?.tag || null;
  const next = rotation.find((r) => r.week === week)?.tag || null;
  const slots = Math.min(4, Math.max(2, Number(settings.slots) || 4));
  const order = garrisonOrder({ holder, next, alliances, slots });
  // Not all the alliances known (no Top 4 ranks, e.g. the map state unreadable): no plan,
  // rather than a short order with the wrong times
  if (order.length < slots) return null;
  const minutes = garrisonMinutes(order.length, settings.event_hours, settings.capture_hours);
  // A capture fills at a steady rate, from 0 for each alliance, to 100% in capture_hours
  // (owner, 2026-12-11): the percentage an alliance reaches at the end of its window is when
  // it should leave. Never 100% (that would capture the Capitol): at most 99.
  const captureMinutes = Math.round((Number(settings.capture_hours) || 2) * 60);
  let at = start;
  const last = order.length - 1;
  const windows = order.map((tag, i) => {
    const from = at;
    at = i === last ? end : at + minutes[i] * 60000;
    const leaveAt =
      i === last ? null : Math.min(99, Math.floor(((at - from) / 60000 / captureMinutes) * 100));
    return {
      tag,
      color: alliances[tag]?.color || null,
      start: from,
      end: at,
      ...(i === last ? { captures: true } : { leaveAt }),
    };
  });
  return { start, end, captureMinutes, windows };
}

/**
 * The garrison plan from the stored state, as the calendar works it out (api/calendar.js):
 * for the Discord bot (api/_bot_garrison.js).
 * @param {object} p
 * @param {object} p.calConfig the calendar settings (defaults merged in here)
 * @param {object} p.mapState map-state.json
 * @param {object} p.rewardsState rewards-data.json (its cycle_state: the schedule)
 * @param {object} p.coloured sanitizeAlliances() of the map state's alliances (colours)
 * @param {number} [p.now] Unix ms
 * @returns {{plan: ReturnType<typeof describeGarrison>, status: object, nextStart: number}}
 *   nextStart: when the next event starts, for "no event now" (Unix ms)
 */
export function garrisonFromState({
  calConfig,
  mapState,
  rewardsState,
  coloured,
  now = Date.now(),
}) {
  const config = { ...DEFAULT_CALENDAR_CONFIG, ...calConfig };
  const status = getCycleState(new Date(now), config);
  // The round this week belongs to (it starts on the Off-Week's Monday; roundFor)
  const cycleState = roundFor(rewardsState?.cycle_state || {}, mapState, status.clockWeek);
  const plain = resolveCohortSchedule(
    Number(cycleState.macro_cycle) || 1,
    cycleState.cohort_seats,
    mapState,
  ).schedule;
  status.rotation = describeRotation(
    status,
    config,
    coloured,
    cycleState.active_schedule || null,
    plain,
  );
  const plan = describeGarrison(status, config, coloured, now);
  const startHour = Number({ start_hour_gt: 12, ...(config.garrison || {}) }.start_hour_gt);
  let nextStart = status.captureTimestamp * 1000 + startHour * 3600000;
  if (!plan && nextStart <= now) nextStart += 7 * 86400000;
  return { plan, status, nextStart };
}
