// Who holds the Capitol and who takes it next, from /api/calendar: the Discord Activity's
// menu (js/activity.js) and the home page's "Now" card (js/home-now.js) both show it.

/**
 * Up to two views, holder first, from the cycle's four weeks (status.rotation, one Capitol
 * seat a week, captured on Friday): who holds the Capitol now (this week's alliance once
 * Friday's capture is done, else last week's) and who takes it next (this week's before
 * Friday, else next week's). A view whose alliance isn't known is left out: last cycle's last
 * week (in week 1, before Friday) isn't sent, and next cycle's first is decided at its reset.
 * Each: { seat, label, when, next, isThisWeek, noKing? }; label and when are text keys.
 */
export function capitolViews(data) {
  const status = data.status || {};
  const weeks = status.rotation || [];
  const week = (n) => weeks.find((r) => r.week === n);
  const now = Number(status.currentWeekNumber);
  const captured = Boolean(status.capitolCaptured);
  const holder = captured ? week(now) : week(now - 1);
  const next = captured ? week(now + 1) : week(now);
  let views = [];
  if (holder)
    views.push({
      seat: holder,
      label: 'calendar.current_holder',
      when: 'calendar.captured_friday',
      next: false,
    });
  if (next)
    views.push({
      seat: next,
      label: 'calendar.next_holder',
      next: true,
      when:
        !captured && status.isCaptureDay ? 'calendar.captures_today' : 'calendar.captures_friday',
    });
  // The Capitol frozen (a season pause, api/_season_pause.js): one view, the King (or no
  // King yet), and no capture
  const frozen = status.pause?.capitol;
  if (frozen) {
    views = [
      {
        seat: {
          // The King as the server spells it ([BOTS] from capitolHolder)
          tag: frozen.king
            ? String(data.capitolHolder || '').replace(/^\[|\]$/g, '') || frozen.king
            : null,
          color: data.capitolHolderColor || null,
          week: now,
        },
        noKing: !frozen.king,
        label: frozen.king ? 'calendar.king_label' : 'calendar.capitol_label',
        when: 'calendar.no_capture',
        next: false,
      },
    ];
  }
  views.forEach((v) => (v.isThisWeek = v.seat.week === now));
  return views;
}

/** A view's alliance in words: its tag, "No King yet", or its rank. */
export function seatName(view, t) {
  if (view.seat.tag) return `[${view.seat.tag}]`;
  return view.noKing ? t('calendar.badge_no_king') : t('calendar.rank', { rank: view.seat.seat });
}
