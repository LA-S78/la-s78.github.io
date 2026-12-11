// api/_garrison.js
// The garrison order for the week's Capitol event (owner, 2026-12-11), shown under the
// Capitol holder card on the calendar until the capture is done. The server's rule: the
// alliance holding the Capitol garrisons first, the alliance due to capture it garrisons last,
// and the other Top 4 alliances garrison in between, by rank.
// Four slots for now (owner's choice, "option 2"): the event keeps its 6 hours, shared
// equally, so no alliance is left out. Both numbers are calendar settings (`garrison` in
// calendar-state.json, defaults in api/_cycle_clock.js) and can change without code.
// With three slots the same rule gives the old one: #4 sits out unless it is capturing, in
// which case #3 does (the highest-ranked of the others is kept).
// Helpers, not an endpoint.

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
 * The calendar's garrison line: the order, each alliance's colour and the time each gets.
 * Shown only before the week's capture is done (afterwards the card names the holder).
 * @param {object} status getCycleState() for now, with .rotation (describeRotation)
 * @param {object} config the calendar settings
 * @param {object} alliances map-state alliances with their display colours
 * @returns {{order: {tag: string, color: string|null}[], minutes: number}|null}
 */
export function describeGarrison(status, config = {}, alliances = {}) {
  if (!status || status.capitolCaptured) return null;
  const rotation = Array.isArray(status.rotation) ? status.rotation : [];
  if (!rotation.length) return null;
  const week = Number(status.currentWeekNumber);
  const weeks = rotation.map((r) => r.week);
  const lastWeek = Math.max(...weeks);
  // Last week's alliance holds the Capitol until this week's captures it (the week before
  // the cycle's first is its last, as the rotation board shows it)
  const previousWeek = week <= Math.min(...weeks) ? lastWeek : week - 1;
  const holder = rotation.find((r) => r.week === previousWeek)?.tag || null;
  const next = rotation.find((r) => r.week === week)?.tag || null;
  const settings = { slots: 4, event_hours: 6, ...(config.garrison || {}) };
  const slots = Math.min(4, Math.max(2, Number(settings.slots) || 4));
  const order = garrisonOrder({ holder, next, alliances, slots });
  // Not all the alliances known (no Top 4 ranks, e.g. the map state unreadable): no line,
  // rather than a short order with the wrong times
  if (order.length < slots) return null;
  const minutes = Math.round(((Number(settings.event_hours) || 6) * 60) / slots);
  return {
    order: order.map((tag) => ({ tag, color: alliances[tag]?.color || null })),
    minutes,
  };
}
