// The home page's "Now" card (_includes/home_now.html; owner, 2026-12-27): who holds the
// Capitol and who takes it next, the events under way, and today's still to come (Game Time
// days), or the next one when today has none. From /api/calendar, as the calendar page; a
// signed-in member's own alliance's events too. This device's last copy shows while the fresh
// answer loads, as on the calendar. Loaded by js/home-tiles.js on the home page only.

import { capitolViews, seatName } from '/js/capitol-now.js';
import {
  markUpdating,
  offlineCopySavedAt,
  rememberLiveData,
  showLiveDataNotice,
  showSavedWhileLoading,
} from '/js/live-data-notice.js';

const DAY = 86400000;
const GT_OFFSET = 2 * 3600000; // Game Time is UTC-2: its day starts at 02:00 UTC
const ROWS = 3;
const REFRESH_MS = 10 * 60000;

const t = (key, vars) => window.t(key, vars);
const esc = (s) => window.escapeHtml(String(s));
const card = () => document.getElementById('home-now');
const dayOf = (ms) => Math.floor((ms - GT_OFFSET) / DAY);

let shown = null; // { url, data, at }
let types = null;

function duration(ms) {
  const m = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  if (!h) return t('calendar.dur_m', { m });
  if (h >= 24) return t('calendar.dur_dh', { d: Math.floor(h / 24), h: h % 24 });
  return m % 60 ? t('calendar.dur_hm', { h, m: m % 60 }) : t('calendar.dur_h', { h });
}

/** The site's own milestones in the page's language; events leaders write as written, without
 *  the "[TAG] " the server puts in front (as js/calendar-views.js shownTitle). */
function titleOf(e) {
  const { key, vars = {} } = e.i18n || {};
  const week = () =>
    Number(vars.week) === 0 ? t('common.off_week') : t('calendar.week_n', { n: vars.week });
  if (key === 'kw_battle') return t('calendar.ev_kw_title');
  if (key === 'rewards_open') return t('calendar.ev_open_title', { week: week() });
  if (key === 'rewards_close') return t('calendar.ev_close_title', { week: week() });
  const title = String(e.title || '');
  const m = /^\[([^\]]+)\]\s*/.exec(title);
  const inside = m?.[1].trim().toLowerCase();
  const scope = String(e.scope || 'global')
    .trim()
    .toLowerCase();
  return m && (inside === 'global' || inside === scope) ? title.slice(m[0].length) : title;
}

/** The event's type (_data/event_types.yml): stored, or by its name for older events. */
function typeOf(e, title) {
  types ||= JSON.parse(document.getElementById('home-now-types').textContent);
  const name = title.trim().toLowerCase();
  return (
    types.find((x) => x.id === e.event_type) ||
    types.find((x) => x.names.some((n) => String(n).toLowerCase() === name))
  );
}

function eventRow(e, now, isNext) {
  const title = titleOf(e);
  const type = typeOf(e, title);
  const lang = document.documentElement.lang || 'en';
  const live = e.s <= now;
  const href = type?.guide ? `/${lang}/guides/${type.guide}.html` : `/${lang}/calendar.html`;
  const icon = type
    ? `<svg class="ui-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${type.icon}</svg>`
    : window.uiIcon('calendar');
  const when = live
    ? t('home_now.left', { time: duration(e.e - now) })
    : t('home_now.in', { time: duration(e.s - now) });
  return (
    `<a class="now-event" data-turbo-frame="_top" href="${href}">${icon}` +
    `<span class="now-event-name">${esc(isNext ? t('home_now.next_event', { event: title }) : title)}</span>` +
    `<span class="now-event-when${live ? ' is-live' : ''}">${esc(when)}</span></a>`
  );
}

function draw() {
  const el = card();
  if (!el || !shown) return;
  const now = Date.now();
  const lang = document.documentElement.lang || 'en';
  const seats = capitolViews(shown.data).map(
    (v) =>
      `<span class="now-seat"><span class="now-label">${esc(
        t(
          v.noKing || v.when === 'calendar.no_capture'
            ? v.label
            : v.next
              ? 'home_now.next'
              : 'home_now.holder',
        ),
      )}</span>` +
      `<span class="now-who${v.seat.color ? ' ally-text' : ''}"${
        v.seat.color ? ` style="--ally:${esc(v.seat.color)}"` : ''
      }>${esc(seatName(v, t))}</span>` +
      `<span class="now-when">${esc(t(v.when))}</span></span>`,
  );
  // The Capitol's capture is the card's top half; all-day events have no time to count to
  const events = (shown.data.events || [])
    .filter((e) => !e.allDay && e.event_type !== 'capitol_capture')
    .map((e) => ({ ...e, s: Date.parse(e.start), e: Date.parse(e.end) }))
    .filter((e) => e.e > now)
    .sort((a, b) => a.s - b.s);
  const today = events.filter((e) => e.s <= now || dayOf(e.s) === dayOf(now));
  const rows = today.length
    ? today.slice(0, ROWS).map((e) => eventRow(e, now, false))
    : events.slice(0, 1).map((e) => eventRow(e, now, true));
  if (today.length > ROWS)
    rows.push(
      `<a class="now-more" data-turbo-frame="_top" href="/${lang}/calendar.html">${esc(
        t('home_now.more', { n: today.length - ROWS }),
      )}</a>`,
    );
  const html =
    (seats.length
      ? `<a class="now-capitol" data-turbo-frame="_top" href="/${lang}/calendar.html">${seats.join('')}</a>`
      : '') + rows.join('');
  // Only when something changed, so a focused link keeps its place
  if (el.dataset.drawn !== html || !el.children.length) el.innerHTML = html;
  el.dataset.drawn = html;
  el.dataset.empty = html ? '' : '1';
  hideIfNeeded();
}

/** Hidden while the search box is used (matching tools come first), or with nothing to say. */
function hideIfNeeded() {
  const el = card();
  if (!el) return;
  const searching = Boolean(document.getElementById('searchInput')?.value);
  el.hidden = searching || el.dataset.empty === '1';
}

async function load(url) {
  const el = card();
  let savedAt = null;
  const current = () => card() === el && el.dataset.url === url;
  const show = (data) => {
    if (!current()) return;
    shown = { url, data, at: Date.now() };
    draw();
  };
  try {
    // An alliance's events are sent only to its signed-in members (api/_calendar_access.js)
    const pass = url.includes('?alliance=') ? localStorage.getItem('auth-session') : null;
    const fresh = fetch(url, pass ? { headers: { Authorization: `Bearer ${pass}` } } : {});
    if (shown?.url === url) draw();
    else
      savedAt = await showSavedWhileLoading(url, fresh, el, async (saved) =>
        show(await saved.json()),
      );
    const res = await fresh;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const offlineAt = offlineCopySavedAt(res);
    if (!offlineAt) rememberLiveData(url, data);
    show(data);
    if (current()) showLiveDataNotice(el, { savedAt: offlineAt });
  } catch (err) {
    console.warn('Now card:', err.message);
    if (!current()) return;
    if (savedAt) showLiveDataNotice(el, { savedAt });
    else if (shown?.url !== url) {
      el.dataset.empty = '1'; // nothing to show: the tiles move up
      hideIfNeeded();
    }
  } finally {
    markUpdating(el, false);
  }
}

/** Starts the card, or loads it again for another sign-in. Safe to call at every page change. */
export function start() {
  const el = card();
  if (!el) return;
  const id = window.siteIdentity();
  const member = !['signed-out', 'expired', 'guest'].includes(id.tier);
  const url =
    '/api/calendar' + (member && id.alliance ? `?alliance=${encodeURIComponent(id.alliance)}` : '');
  const search = document.getElementById('searchInput');
  if (search && !search.dataset.nowCard) {
    search.dataset.nowCard = '1';
    search.addEventListener('input', hideIfNeeded);
  }
  if (el.dataset.url === url && !el.dataset.stale) return;
  el.dataset.url = url;
  delete el.dataset.stale;
  load(url);
}

// The times move by themselves; the data is asked for again after ten minutes in view
setInterval(() => {
  if (document.hidden || !card()) return;
  draw();
  if (shown && Date.now() - shown.at > REFRESH_MS) {
    shown.at = Date.now(); // one try each ten minutes, not one a tick
    load(shown.url);
  }
}, 20000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) draw();
});
// Kept pages (Turbo's snapshots) are drawn again when they come back
document.addEventListener('turbo:before-cache', () => {
  const el = card();
  if (el) el.dataset.stale = '1';
});
