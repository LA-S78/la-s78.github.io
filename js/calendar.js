/**
 * js/calendar.js - Kingdom War & Alliance Event Timeline Controller
 * Manages operations, presets, time-conversion, and scoped perspectives.
 */

// The calendar is a regular page, so it can be reached by a full page load or by Turbo
// (footer navigation, back button). initCalendar runs on both, once per visit: each visit
// brings fresh page elements, and the ones already set up are remembered here. (Not a
// data- attribute: Turbo's back-button copy of the page would keep it.)
window.__calendarStarted = window.__calendarStarted || new WeakSet();

/**
 * The same alliance: the same letters, accents aside (RÂVN = RAVN), letter case kept (RâvN
 * and RÂVN are two alliances; owner, 2026-11-17). As js/tags.js, for this classic script.
 */
function sameAllianceTag(a, b) {
  const letters = (t) =>
    String(t || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  return Boolean(letters(a)) && letters(a) === letters(b);
}
async function initCalendar() {
  const elContent = document.getElementById('calendar-content');
  if (!elContent || window.__calendarStarted.has(elContent)) return;
  window.__calendarStarted.add(elContent);

  // Escape data before putting it into HTML (see js/escape-html.js).
  const esc = (value) => window.escapeHtml(value);
  /** An interface icon (js/ui-icons.js) for the start of a label. */
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  // The page's language (calendar.* in _data/<lang>/tools.yml, js/i18n.js).
  const t = window.t;
  // A week's name from its number, as the server's weekLabel() does (0 = Off-Week).
  const weekName = (n) => (Number(n) === 0 ? t('common.off_week') : t('common.kw_week', { n }));
  // "Rank #2" from the server (no alliance scheduled yet) in the page's language.
  const holderName = (s) => {
    const m = /^Rank #(\d+)$/.exec(String(s || ''));
    return m ? t('calendar.rank', { rank: m[1] }) : s;
  };
  /** A GT date (YYYY-MM-DD, or ms at 00:00 GT) in the page's language. */
  const gtDay = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => {
    const ms =
      typeof d === 'number'
        ? d + 2 * 3600000
        : Date.UTC(
            ...String(d)
              .split('-')
              .map((x, i) => Number(x) - (i === 1 ? 1 : 0)),
          );
    return new Date(ms).toLocaleDateString(document.documentElement.lang || undefined, {
      ...o,
      timeZone: 'UTC',
    });
  };
  /** The first capture (ms, 00:00 GT of that day) on or after a GT date: Fridays, as status says. */
  const firstCapture = (status, end) => {
    const endMs =
      Date.UTC(
        ...String(end)
          .split('-')
          .map((x, i) => Number(x) - (i === 1 ? 1 : 0)),
      ) -
      2 * 3600000;
    let at = Number(status.captureTimestamp) * 1000;
    if (!Number.isFinite(at)) return null;
    at -= (((at + 2 * 3600000) % 86400000) + 86400000) % 86400000; // that day's 00:00 GT
    while (at < endMs) at += 7 * 86400000;
    return at;
  };
  /** The hero's line under a season pause: when Kingdom War comes back, or the Capitol thaws. */
  const pauseLine = (pause, status) => {
    const name = pause.name || t('calendar.badge_hold');
    const long = (d) => gtDay(d);
    if (pause.capitol && !pause.capitol.king) {
      const first = pause.capitol.end ? firstCapture(status, pause.capitol.end) : null;
      return first
        ? t('calendar.pause_sub_no_king', { date: `${gtDay(first)}, 12:00 GT` })
        : t('calendar.pause_sub_no_king_open');
    }
    if (pause.kvk) {
      return pause.kvk.end
        ? t(
            pause.kvk.resumeAs === 'week_1'
              ? 'calendar.pause_sub_kvk_w1'
              : 'calendar.pause_sub_kvk_off',
            {
              name,
              date: long(pause.kvk.end),
            },
          )
        : t('calendar.pause_sub_kvk_open', { name });
    }
    return pause.capitol.end
      ? t('calendar.pause_sub_frozen', { name, date: long(pause.capitol.end) })
      : t('calendar.pause_sub_frozen_open', { name });
  };
  // The site's own milestones (api/calendar.js sends a key and its values): in the page's language.
  const MILESTONES = {
    capture: (v) => {
      // A week of another cycle: its seat is decided at that cycle's reset
      if (!v.who) return [t('calendar.ev_capture_title_open'), t('calendar.ev_capture_desc_open')];
      const who = holderName(v.who);
      const rank = v.rank
        ? t(v.override ? 'calendar.rank_override_schedule' : 'calendar.rank', { rank: v.rank })
        : '';
      return [
        t('calendar.ev_capture_title', { who }),
        t('calendar.ev_capture_desc', { who, rank }),
      ];
    },
    // A description a Steward wrote stays as written (api/_kw_battle.js)
    kw_battle: (v) => [t('calendar.ev_kw_title'), v.description || t('calendar.ev_kw_desc')],
    rewards_open: (v) => [
      t('calendar.ev_open_title', { week: weekName(v.week) }),
      t(v.kw ? 'calendar.ev_open_desc_kw' : 'calendar.ev_open_desc'),
    ],
    rewards_close: (v) => [
      t('calendar.ev_close_title', { week: weekName(v.week) }),
      t('calendar.ev_close_desc'),
    ],
  };

  const elLoading = document.getElementById('loading-state');
  const elError = document.getElementById('error-state');
  const elNotification = document.getElementById('action-notification');

  // 1. Parse URL Parameters & Session Context
  const urlParams = new URLSearchParams(window.location.search);
  const allianceParam = urlParams.get('alliance')?.trim() || null;
  const tokenParam = urlParams.get('token');
  // A link from /calendar in Discord that shows an alliance's events (api/_calendar_access.js)
  const viewParam = urlParams.get('view');
  const isDevPreview = urlParams.get('preview') === 'true';

  let tokenPayload = null;
  if (tokenParam) {
    try {
      const [dataStr] = tokenParam.split('.');
      const binary = atob(dataStr.replace(/-/g, '+').replace(/_/g, '/'));
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const jsonStr = new TextDecoder('utf-8').decode(bytes);
      tokenPayload = JSON.parse(jsonStr);
    } catch (e) {
      console.warn('Invalid token structure:', e);
    }
  }

  // Two ways to manage events: a link from /calendar in Discord (?token=…), or being signed in
  // on the site with Discord as an R4/R5 (your alliance's events) or a Steward (also
  // server-wide events; owner decision, 2026-11-13). The server checks either again
  // (api/manage-event.js); these only decide what the page shows.
  const viaLink = Boolean(tokenPayload && (!tokenPayload.exp || Date.now() < tokenPayload.exp));
  const loginPass = localStorage.getItem('auth-session');
  const signedInAlliance = (localStorage.getItem('auth-alliance') || '').trim();
  const signedInSteward = localStorage.getItem('auth-steward') === 'true';
  const signedInLeader = ['R4', 'R5'].includes(localStorage.getItem('auth-role'));
  const viaSignIn =
    !viaLink && Boolean(loginPass) && ((signedInLeader && signedInAlliance) || signedInSteward);
  // A Steward chooses between server events and their alliance's (kept for this tab)
  const SCOPE_KEY = 'cal-manage-scope';
  let signInScope = null;
  if (viaSignIn) {
    const chosen = sessionStorage.getItem(SCOPE_KEY);
    signInScope =
      signedInSteward && (chosen === 'global' || !signedInAlliance) ? 'global' : signedInAlliance;
  }
  const isManagementSession = viaLink || viaSignIn || isDevPreview;
  const sessionScope = viaLink
    ? tokenPayload.scope
    : viaSignIn
      ? signInScope
      : isDevPreview
        ? 'WLO'
        : null;
  const isGlobalAdmin = sessionScope?.toLowerCase() === 'global';

  /** Sends a change to api/manage-event.js with whichever proof this page has. */
  function manageEvents(body) {
    const headers = { 'Content-Type': 'application/json' };
    if (viaLink) body = { token: tokenParam, ...body };
    else {
      headers.Authorization = `Bearer ${loginPass || ''}`;
      body = { scope: sessionScope, ...body };
    }
    return fetch('/api/manage-event', { method: 'POST', headers, body: JSON.stringify(body) });
  }

  // Whose events to ask for: the scope being managed, the alliance in the address, or a
  // signed-in member's own alliance (owner, 2027-01-01: every member sees them, not only
  // R4 and R5)
  const memberAlliance =
    loginPass &&
    ['member', 'R4', 'R5'].includes(localStorage.getItem('auth-role')) &&
    signedInAlliance &&
    signedInAlliance !== 'Independent'
      ? signedInAlliance
      : null;
  const activeAlliance =
    !isGlobalAdmin && sessionScope ? sessionScope.trim() : allianceParam || memberAlliance;

  // The alliance whose R4/R5 choose server-wide events' reminders for it: a leader signed in
  // (their alliance), or a /calendar link for an alliance
  const optinAlliance =
    signedInLeader && signedInAlliance && !viaLink && !isGlobalAdmin
      ? signedInAlliance
      : viaLink && !isGlobalAdmin
        ? sessionScope
        : null;

  let allEvents = [];
  // Whether reminders have somewhere to go: { alliance, server } (api/calendar.js)
  let reminderChannels = null;
  // Set in management mode (step 6): opens the event form to edit an event
  let openEditForm = null;
  // Set in management mode too: opens the empty event form ("Add an event"), closes it
  let openAddForm = null;
  let closeEventForm = null;

  // The hints under the reminder choice: where it goes, or that it has nowhere
  // to go yet (an alliance that hasn't run /registerbot; the NAP channel not set up)
  function updateReminderHint() {
    const hint = document.getElementById('evt-reminder-hint');
    if (!hint) return;
    // Where the reminder goes: only said when there is one
    const off = document.getElementById('evt-input-notify')?.value === 'off';
    hint.hidden = off;
    // When it's posted: nothing to choose without a reminder
    const when = document.getElementById('evt-input-remind-time');
    if (when) {
      when.disabled = off;
      document.getElementById('evt-remind-time-hint').hidden = off;
    }
    if (!reminderChannels) return;
    const missing = isGlobalAdmin ? !reminderChannels.server : reminderChannels.alliance === false;
    hint.textContent = t(
      missing
        ? isGlobalAdmin
          ? 'calendar_events.reminder_no_server_channel'
          : 'calendar_events.reminder_no_channel'
        : isGlobalAdmin
          ? 'calendar_events.reminder_hint_server'
          : 'calendar_events.reminder_hint',
    );
    hint.classList.toggle('is-warning', missing);
  }

  // 2. Fetch Live Calendar Data. While the fresh answer loads, this device's last copy is
  // shown straight away, dimmed with "⏳ Updating…", as the other tools do
  // (js/live-data-notice.js); without a connection that copy stays, with a note saying how
  // old it is. After a change the leader made (useSaved: false), only the fresh answer.
  let liveData = null; // js/live-data-notice.js, loaded once
  const apply = (data) => {
    allEvents = data.events || [];
    // Season pauses under way or to come (api/_season_pause.js): the week and cycle views
    // read them with the status
    if (data.status) data.status.pauses = data.pauses || [];
    reminderChannels = data.reminderChannels || null;
    updateReminderHint();
    renderHero(
      data.status,
      data.capitolHolder,
      data.capitolHolderColor,
      data.capitolHolderImage,
      data.garrison,
    );
    renderEvents(data.status);
  };
  /** Says why an alliance's events are missing: they are for its signed-in members. */
  function showLocked(locked) {
    let el = document.getElementById('cal-locked-note');
    if (!locked || !activeAlliance) {
      el?.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'cal-locked-note';
      el.className = 'cal-status-banner cal-locked-note';
      el.setAttribute('role', 'status');
      elContent.parentNode.insertBefore(el, elContent);
    }
    el.textContent = t(loginPass ? 'calendar.alliance_locked_other' : 'calendar.alliance_locked', {
      tag: activeAlliance,
    });
  }
  async function loadCalendar({ useSaved = true } = {}) {
    const query = activeAlliance ? `?alliance=${encodeURIComponent(activeAlliance)}` : '';
    const url = `/api/calendar${query}`;
    liveData ||= await import('/js/live-data-notice.js').catch(() => null);
    let savedAt = null;
    try {
      // An alliance's events are sent only with proof: the sign-in, or the link's token
      const headers = {};
      if (activeAlliance && loginPass) headers.Authorization = `Bearer ${loginPass}`;
      if (activeAlliance && (viewParam || tokenParam))
        headers['X-Calendar-Link'] = viewParam || tokenParam;
      const fresh = fetch(url, { headers });
      if (useSaved && liveData)
        savedAt = await liveData.showSavedWhileLoading(url, fresh, elContent, async (saved) =>
          apply(await saved.json()),
        );
      const res = await fresh;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const offlineAt = liveData?.offlineCopySavedAt(res) || null;
      // Kept for next time, unless this is already the offline copy (sw.js)
      if (!offlineAt) liveData?.rememberLiveData(url, data);
      apply(data);
      showLocked(Boolean(data.allianceLocked));
      liveData?.markUpdating(elContent, false);
      liveData?.showLiveDataNotice(elContent, { savedAt: offlineAt });
    } catch (err) {
      liveData?.markUpdating(elContent, false);
      if (savedAt) {
        // The saved copy stays: say how old it is instead of "failed"
        liveData.showLiveDataNotice(elContent, { savedAt });
        return;
      }
      if (elLoading) elLoading.style.display = 'none';
      if (elError) {
        elError.style.display = 'block';
        elError.textContent = t('calendar.load_failed', { error: err.message });
      }
    }
  }

  // The garrison plan for the week's Capitol event (api/_garrison.js): who holds the Capitol
  // when, as a bar and a list, the window under way picked out from the clock (checked every
  // 15 s) with its capture percentage so far, the percentage each alliance leaves at, the
  // capturer labelled, your alliance's row outlined and labelled (js/my-alliance.js). Gone
  // once the event is over.
  const GT_MS = 2 * 3600000; // GT is UTC-2
  const gtTime = (ms) => new Date(ms - GT_MS).toISOString().slice(11, 16);
  const localTime = (ms) =>
    new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const duration = (ms) => {
    const m = Math.max(1, Math.round(ms / 60000));
    const h = Math.floor(m / 60);
    if (!h) return t('calendar.dur_m', { m });
    return m % 60 ? t('calendar.dur_hm', { h, m: m % 60 }) : t('calendar.dur_h', { h });
  };
  function renderGarrison(garrison) {
    const el = document.getElementById('hero-capitol-garrison');
    clearInterval(window.__calendarGarrisonClock);
    if (!el) return;
    const windows = Array.isArray(garrison?.windows) ? garrison.windows : [];
    if (windows.length < 2 || Date.now() >= garrison.end) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    const tagHtml = ({ tag, color }) =>
      `<span class="cal-garrison-tag${color ? ' ally-text' : ''}"${
        color ? ` style="--ally:${esc(color)}"` : ''
      }>${esc(tag)}</span>`;
    const ally = (w) => (w.color ? ` style="--ally:${esc(w.color)}"` : '');
    el.innerHTML =
      `<div class="cal-garrison-head">` +
      `<span class="cal-garrison-title">${esc(t('calendar.garrison_title'))}</span>` +
      `<span class="cal-garrison-span" title="${esc(
        t('calendar.local_time', {
          time: `${localTime(garrison.start)}–${localTime(garrison.end)}`,
        }),
      )}">${esc(t('calendar.garrison_times_gt', { from: gtTime(garrison.start), to: gtTime(garrison.end) }))}</span>` +
      `<span class="cal-garrison-status" data-garrison-status></span></div>` +
      `<div class="cal-garrison-bar" aria-hidden="true">${windows
        .map(
          (w) =>
            `<span class="cal-garrison-seg" style="flex-grow:${w.end - w.start}${
              w.color ? `;--ally:${esc(w.color)}` : ''
            }"><i></i></span>`,
        )
        .join('')}</div>` +
      `<ol class="cal-garrison-rows">${windows
        .map(
          (w) =>
            `<li class="cal-garrison-row"${ally(w)} title="${esc(
              t('calendar.local_time', { time: `${localTime(w.start)}–${localTime(w.end)}` }),
            )}"><div class="cal-garrison-line">${tagHtml(w)}` +
            // "You" shows when js/my-alliance.js marks the row as your alliance's (CSS)
            `<span class="cal-garrison-chip is-you">${esc(t('calendar.garrison_you'))}</span>` +
            (w.captures
              ? `<span class="cal-garrison-chip is-capture">${esc(t('calendar.garrison_captures'))}</span>`
              : '') +
            `<span class="cal-garrison-when">${esc(
              t('calendar.garrison_times_gt', { from: gtTime(w.start), to: gtTime(w.end) }),
            )}</span></div><div class="cal-garrison-line"><span class="cal-garrison-state"></span>` +
            `<span class="cal-garrison-target">${esc(
              w.captures
                ? t('calendar.garrison_to_full')
                : t('calendar.garrison_leave_at', { pct: w.leaveAt }),
            )}</span></div></li>`,
        )
        .join('')}</ol>`;
    el.hidden = false;

    const segs = [...el.querySelectorAll('.cal-garrison-seg')];
    const rows = [...el.querySelectorAll('.cal-garrison-row')];
    const statusEl = el.querySelector('[data-garrison-status]');
    const tick = () => {
      const now = Date.now();
      if (!el.isConnected || now >= garrison.end) {
        clearInterval(window.__calendarGarrisonClock);
        if (el.isConnected) renderGarrison(null);
        return;
      }
      const live = now >= garrison.start;
      statusEl.className = `cal-garrison-status${live ? ' is-live' : ''}`;
      statusEl.textContent = live
        ? t('calendar.garrison_live')
        : t('calendar.garrison_starts_in', { time: duration(garrison.start - now) });
      windows.forEach((w, i) => {
        const state = now >= w.end ? 'done' : now >= w.start ? 'now' : 'next';
        for (const node of [segs[i], rows[i]]) {
          node.classList.toggle('is-done', state === 'done');
          node.classList.toggle('is-now', state === 'now');
        }
        if (state === 'now') rows[i].setAttribute('aria-current', 'time');
        else rows[i].removeAttribute('aria-current');
        const fill = state === 'now' ? ((now - w.start) / (w.end - w.start)) * 100 : 0;
        segs[i].firstChild.style.width = `${fill.toFixed(1)}%`;
        // The capture percentage now (steady from 0, 100% after captureMinutes)
        const pct = Math.floor((now - w.start) / 600 / (garrison.captureMinutes || 120));
        rows[i].querySelector('.cal-garrison-state').textContent =
          state === 'done'
            ? t('calendar.garrison_done')
            : state === 'now'
              ? t('calendar.garrison_now_pct', { pct, time: duration(w.end - now) })
              : duration(w.end - w.start);
      });
    };
    tick();
    window.__calendarGarrisonClock = setInterval(tick, 15000);
    window.MyAlliance?.refresh();
  }

  // 3. Render Hero & Reset Clock
  function renderHero(status, capitolHolder, capitolHolderColor, capitolHolderImage, garrison) {
    if (elLoading) elLoading.style.display = 'none';
    if (elContent) elContent.style.display = 'block';

    // The reward period (api/_reward_period.js): Friday ~20:00 GT to Wednesday 00:00 GT,
    // named after the week it belongs to (on Monday/Tuesday, the week before).
    const rewards = status.rewards || null;
    const heroBadge = document.getElementById('hero-phase-badge');
    // A season pause (api/_season_pause.js) says so instead: the King frozen (or no King
    // yet), else Kingdom War on hold
    const pause = status.pause || null;
    const frozen = pause?.capitol || null;
    if (heroBadge && pause) {
      const [key, icon, cls] = frozen
        ? frozen.king
          ? ['calendar.badge_frozen', 'snowflake', 'badge-ice']
          : ['calendar.badge_no_king', 'crown', 'badge-ice']
        : ['calendar.badge_hold', 'pause', 'badge-hold'];
      heroBadge.innerHTML = ic(icon) + esc(t(key));
      heroBadge.className = `cal-badge ${cls}`;
      heroBadge.hidden = false;
    } else if (heroBadge && rewards) {
      // The title names the week; the badge beside it shows the rewards (hidden until known).
      const badge = !rewards.open
        ? ['calendar.badge_closed', 'badge-off']
        : rewards.result === 'won'
          ? ['calendar.badge_kob_open', 'badge-kw']
          : rewards.result === 'pending'
            ? ['calendar.badge_awaiting', 'badge-kw']
            : ['calendar.badge_open', 'badge-off'];
      const badgeIcon = {
        'calendar.badge_closed': 'lock',
        'calendar.badge_kob_open': 'swords',
        'calendar.badge_awaiting': 'hourglass',
        'calendar.badge_open': 'gift',
      }[badge[0]];
      heroBadge.innerHTML = ic(badgeIcon) + esc(t(badge[0]));
      heroBadge.className = `cal-badge ${badge[1]}`;
      heroBadge.hidden = false;
    }

    const titleEl = document.getElementById('hero-phase-title');
    const subEl = document.getElementById('hero-phase-subtitle');
    const capHolderEl = document.getElementById('hero-capitol-holder');
    const capRankEl = document.getElementById('hero-capitol-rank');
    const cycleProgressEl = document.getElementById('metric-cycle-progress');

    // "Week 1" (short, to keep the title on one line on phones) or "Off-Week"; not the
    // configured phase name, so the site always says "Off-Week".
    if (titleEl)
      titleEl.textContent =
        Number(status.clockWeek) === 0
          ? t('common.off_week')
          : t('calendar.week_n', { n: status.clockWeek });
    // No reward period in the answer: no line, rather than "Loading…" left showing
    if (subEl) subEl.hidden = !rewards && !pause;
    if (subEl && pause) {
      subEl.textContent = pauseLine(pause, status);
    } else if (subEl && rewards) {
      const set2 = t(
        !rewards.kwWeek
          ? 'calendar.set2_off_week'
          : rewards.result === 'won'
            ? 'calendar.set2_won'
            : rewards.result === 'lost'
              ? 'calendar.set2_lost'
              : 'calendar.set2_pending',
      );
      subEl.textContent = rewards.open
        ? t('calendar.rewards_open_until', { week: weekName(rewards.week), set2 })
        : t('calendar.rewards_closed');
    }

    // The holder's banner in the Capitol holder box (js/ally-pics.js, a module: loaded on
    // demand from this classic script), faded in once loaded
    const capCard = document.querySelector('.cal-capitol-card');
    if (capCard && (capitolHolderImage || capCard.classList.contains('has-ally-pic'))) {
      import('/js/ally-pics.js')
        .then(({ showAllyPic }) => showAllyPic(capCard, capitolHolderImage))
        .catch(() => {});
    }

    if (capHolderEl) {
      capHolderEl.textContent =
        frozen && !frozen.king ? t('calendar.badge_no_king') : holderName(capitolHolder);
      capHolderEl.classList.toggle('is-muted', Boolean(frozen && !frozen.king));
      // The holder's own alliance colour; without one, the CSS (theme colour) applies.
      capHolderEl.classList.toggle('ally-text', Boolean(capitolHolderColor));
      capHolderEl.style.setProperty('--ally', capitolHolderColor || '');
    }
    // The week's alliance captures the Capitol on Friday: before that the card shows who
    // is due to capture it, afterwards who holds it.
    const capLabelEl = document.getElementById('hero-capitol-label');
    if (capLabelEl) {
      capLabelEl.textContent = frozen
        ? frozen.king
          ? frozen.end
            ? t('calendar.king_until', {
                date: gtDay(frozen.end, { weekday: 'short', day: 'numeric', month: 'short' }),
              })
            : t('calendar.king_label')
          : t('calendar.capitol_label')
        : t(status.capitolCaptured ? 'calendar.current_holder' : 'calendar.next_holder');
    }
    // When the holder captures (or captured) the Capitol; no rank: the order changes every
    // Kingdom War, so a rank here was more confusing than useful (owner, 2026-11-16)
    if (capRankEl && frozen) {
      const first = frozen.king || !frozen.end ? null : firstCapture(status, frozen.end);
      capRankEl.textContent = first
        ? t('calendar.first_capture', {
            date: gtDay(first, { weekday: 'short', day: 'numeric', month: 'short' }),
          })
        : t('calendar.no_capture');
    } else if (capRankEl) {
      capRankEl.textContent = t(
        status.capitolCaptured
          ? 'calendar.captured_friday'
          : status.isCaptureDay
            ? 'calendar.captures_today'
            : 'calendar.captures_friday',
      );
    }
    renderGarrison(garrison);
    if (cycleProgressEl) {
      const weekLabel =
        status.clockWeek === 0
          ? t('common.off_week')
          : t('calendar.week_n', { n: status.clockWeek });
      cycleProgressEl.textContent = t('calendar.day_of_28', {
        day: status.cycleDay,
        week: weekLabel,
      });
    }

    // Broadcast live clock week so kvk-scheduler.js stays 100% synced
    window.__LIVE_CLOCK_WEEK__ = status.clockWeek;
    // The cycle's weeks and a season pause too (the console may load after this event: it
    // reads them from here then)
    window.__LIVE_CLOCK__ = {
      clockWeek: status.clockWeek,
      rotation: status.rotation || [],
      pause: status.pause || null,
    };
    window.dispatchEvent(
      new CustomEvent('calendar:clock-synced', { detail: window.__LIVE_CLOCK__ }),
    );

    const kwBox = document.getElementById('metric-kw-box');
    const kwCountdown = document.getElementById('metric-kw-countdown');
    if (kwBox && kwCountdown) {
      kwBox.classList.toggle('is-held', Boolean(pause?.kvk));
      if (pause?.kvk) {
        kwBox.style.opacity = '1';
        kwCountdown.textContent = pause.kvk.end
          ? t('calendar.kw_on_hold_until', {
              date: gtDay(pause.kvk.end, { day: 'numeric', month: 'short' }),
            })
          : t('calendar.kw_on_hold');
      } else if (status.isKW) {
        kwBox.style.opacity = '1';
        // The Sunday after a battle, the server sends the next one (null: none planned). The
        // date is the Game Time one: in the Americas, 00:00 GT is still the evening before.
        const kwAt =
          status.nextKwBattleAt === undefined
            ? status.kwBattleTimestamp * 1000
            : status.nextKwBattleAt;
        if (status.isKWBattleDay) kwCountdown.innerHTML = ic('flame') + esc(t('calendar.today'));
        else
          kwCountdown.textContent = kwAt
            ? gtDay(kwAt, { weekday: 'short', day: 'numeric', month: 'short' })
            : t('calendar.none_this_week');
      } else {
        kwBox.style.opacity = '0.5';
        kwCountdown.textContent = t('calendar.none_this_week');
      }
    }

    // After the reset the day's numbers are yesterday's: fetched again, once, a few seconds
    // later (not on the dot, when every open calendar would ask at the same moment)
    // (Once for each reset: an answer that is still yesterday's, such as the offline copy,
    // is not asked for again and again; kept on window as the clock is.)
    let reloadAfterReset = window.__calendarReloadedFor === status.nextResetTimestamp;
    function updateResetClock() {
      const now = Date.now();
      const diff = Math.max(0, status.nextResetTimestamp * 1000 - now);
      if (diff === 0 && !reloadAfterReset && document.getElementById('metric-reset-countdown')) {
        reloadAfterReset = true;
        window.__calendarReloadedFor = status.nextResetTimestamp;
        setTimeout(
          () => {
            if (document.getElementById('metric-reset-countdown') && navigator.onLine !== false)
              loadCalendar({ useSaved: false });
          },
          5000 + Math.random() * 25000,
        );
      }
      const hours = Math.floor(diff / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      const countdownEl = document.getElementById('metric-reset-countdown');
      if (!countdownEl) {
        // Left the calendar page: stop ticking.
        clearInterval(window.__calendarResetClock);
        return;
      }
      countdownEl.textContent = `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    // One countdown at a time, also across visits (kept on window for that reason).
    clearInterval(window.__calendarResetClock);
    updateResetClock();
    window.__calendarResetClock = setInterval(updateResetClock, 1000);
  }

  // 4. The events "at a glance" (js/calendar-views.js): a week view and a cycle view, with
  // chips for the event types and "Find an event". The chips replace the old Perspective
  // menu: an alliance's page shows the server's events and the alliance's own (its chip
  // hides or shows them).
  // Set just before a Steward's scope switch reloads the page (step 6), read once
  const SWITCHED_KEY = 'cal-scope-switched';
  let switchedScope = false;
  try {
    switchedScope = sessionStorage.getItem(SWITCHED_KEY) === '1';
    sessionStorage.removeItem(SWITCHED_KEY);
  } catch {
    /* storage blocked: the reload starts afresh */
  }
  const eventsView =
    window.CalendarViews && document.getElementById('events-timeline-container')
      ? window.CalendarViews.create(document.getElementById('events-timeline-container'), {
          t,
          tn: window.tn,
          esc,
          hasAlliance: () => Boolean(activeAlliance),
          // Back / Forward (e.g. from an event's guide): the view, week and day the reader
          // had, not today (js/calendar-views.js remember); per address, so an alliance's
          // calendar has its own
          memoryKey: `cal-place:${location.pathname}${location.search}`,
          restore: Boolean(window.__cameBack) || switchedScope,
          // A Steward who switched between server and alliance events: still editing
          startEditing: switchedScope,
          // Leaders edit and delete their own events (and Stewards server-wide ones)
          canEdit: (evt) =>
            isManagementSession &&
            evt.id &&
            // The Kingdom War battle: Stewards edit it (not delete it; api/_kw_battle.js)
            (evt.editable === 'kw_battle'
              ? sessionScope?.toLowerCase() === 'global'
              : evt.id.startsWith('evt-')) &&
            sessionScope &&
            evt.scope &&
            (evt.scope.toLowerCase() === 'global'
              ? sessionScope.toLowerCase() === 'global'
              : sameAllianceTag(evt.scope, sessionScope)),
          // Leaders get the "Edit events" button that shows Edit / Delete on their events,
          // and their management controls and event form just under it (shown while editing)
          canManage: () => isManagementSession,
          managePanel: document.getElementById('management-panel'),
          onEdit: (id, start) => openEditForm?.(id, start),
          onAdd: (date) => openAddForm?.(date),
          onStopEditing: () => closeEventForm?.(),
          onDelete: (id, info) => handleDeleteEvent(id, info),
          // An alliance's R4/R5: the opt-in under a server-wide event's time (api/_event_optins.js)
          optinFor: (e) =>
            optinAlliance &&
            e.optin &&
            e.allow_optin &&
            e.reminder === '1h' &&
            (e.e || e.s) > Date.now()
              ? e.optin
              : null,
          onOptIn: (id) => openOptinDialog(id),
        })
      : null;

  function renderEvents(status) {
    if (!eventsView) return;
    const shown = allEvents
      .filter((e) => {
        if (
          !e.scope ||
          e.scope.toLowerCase() === 'global' ||
          e.type === 'war' ||
          e.type === 'rotation'
        )
          return true;
        return Boolean(activeAlliance) && sameAllianceTag(e.scope, activeAlliance);
      })
      .map((e) => {
        // The site's own milestones in the page's language; events leaders write stay as written.
        const own = e.i18n && MILESTONES[e.i18n.key];
        if (!own) return e;
        const [title, description] = own(e.i18n.vars || {});
        return { ...e, title, description };
      });
    eventsView.render(shown, status);
  }

  // 6. Management Mode UI Setup
  if (isManagementSession) {
    const mgmtPanel = document.getElementById('management-panel');
    const mgmtScopeTag = document.getElementById('mgmt-scope-tag');
    const mgmtScopeDesc = document.getElementById('mgmt-scope-desc');
    const formHeading = document.getElementById('form-heading');

    if (mgmtPanel) mgmtPanel.style.display = 'block';

    if (isGlobalAdmin) {
      if (mgmtPanel) mgmtPanel.classList.add('scope-global');
      if (mgmtScopeTag)
        mgmtScopeTag.innerHTML = ic('crown') + esc(t('calendar_events.kingdom_admin'));
      if (mgmtScopeDesc) mgmtScopeDesc.textContent = t('calendar_events.kingdom_desc');
      if (formHeading) formHeading.textContent = t('calendar_events.kingdom_heading');
    } else {
      if (mgmtScopeTag)
        mgmtScopeTag.innerHTML =
          ic('shield') + esc(t('calendar_events.leadership', { tag: sessionScope }));
      if (mgmtScopeDesc)
        mgmtScopeDesc.textContent = t('calendar_events.leadership_desc', { tag: sessionScope });
      if (formHeading)
        formHeading.textContent = t('calendar_events.alliance_heading', { tag: sessionScope });
    }

    // A signed-in Steward with an alliance: switch between server events and the alliance's
    const scopeSwitch = document.getElementById('mgmt-scope-switch');
    if (scopeSwitch && viaSignIn && signedInSteward && signedInAlliance) {
      scopeSwitch.hidden = false;
      // Line icons (js/site-select.js): a globe for the server, a shield for the alliance
      const GLOBE =
        '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z"/>';
      const SHIELD = '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>';
      scopeSwitch.innerHTML = [
        ['global', t('calendar_events.scope_server'), GLOBE],
        [signedInAlliance, t('calendar_events.scope_alliance', { tag: signedInAlliance }), SHIELD],
      ]
        .map(
          ([value, label, icon]) =>
            `<option value="${esc(value)}" data-icon="${esc(icon)}"${value === sessionScope ? ' selected' : ''}>${esc(label)}</option>`,
        )
        .join('');
      scopeSwitch.addEventListener('change', () => {
        sessionStorage.setItem(SCOPE_KEY, scopeSwitch.value === 'global' ? 'global' : 'alliance');
        // The reload comes back as it was: editing on, the same view, week and day
        sessionStorage.setItem(SWITCHED_KEY, '1');
        window.location.reload();
      });
    }

    const formEl = document.getElementById('form-create-event');
    // Only Stewards (server-wide events) choose whether alliances can opt in
    const optinGroup = document.getElementById('group-allow-optin');
    if (optinGroup) optinGroup.hidden = !isGlobalAdmin;
    const btnCancel = document.getElementById('btn-cancel-event-form');
    const notifySelect = document.getElementById('evt-input-notify');
    const customRoleInput = document.getElementById('evt-input-role-id');
    // "Ping a specific role": a dropdown of the server's roles (owner, 2026-11-28), the ID
    // box only when those can't be read. The roles are asked for once, the first time.
    const rolePick = document.getElementById('evt-input-role-pick');
    const roleHint = document.getElementById('evt-role-pick-hint');
    let rolesAsked = null;
    const loadRoles = () =>
      (rolesAsked ||= manageEvents({ action: 'roles' })
        .then((r) => (r.ok ? r.json() : { roles: [] }))
        .then((d) => (Array.isArray(d.roles) ? d.roles : []))
        .catch(() => []));
    /** Shows the picker (or the ID box) for the current choice; `chosen`: the role to select. */
    async function showRolePicker(chosen = customRoleInput.value.trim()) {
      const isCustom = notifySelect.value === 'custom_role';
      const lockBox = (locked) => {
        customRoleInput.disabled = locked;
        customRoleInput.classList.toggle('input-locked', locked);
      };
      if (!isCustom || !rolePick) {
        if (rolePick) rolePick.hidden = true;
        if (roleHint) roleHint.hidden = true;
        customRoleInput.hidden = false;
        lockBox(!isCustom);
        if (!isCustom) customRoleInput.value = '';
        return;
      }
      if (roleHint) {
        roleHint.textContent = t('calendar_events.role_pick_loading');
        roleHint.hidden = false;
      }
      const roles = await loadRoles();
      if (notifySelect.value !== 'custom_role') return; // changed while loading
      if (!roles.length) {
        // The fallback: paste the ID, as before
        rolePick.hidden = true;
        customRoleInput.hidden = false;
        lockBox(false);
        customRoleInput.value = chosen || '';
        if (roleHint) roleHint.textContent = t('calendar_events.role_pick_unavailable');
        return;
      }
      const options = [`<option value="">${esc(t('calendar_events.role_pick_choose'))}</option>`];
      if (chosen && !roles.some((r) => r.id === chosen)) {
        options.push(
          `<option value="${esc(chosen)}">${esc(t('calendar_events.role_pick_unknown', { id: chosen }))}</option>`,
        );
      }
      for (const r of roles) options.push(`<option value="${esc(r.id)}">@${esc(r.name)}</option>`);
      rolePick.innerHTML = options.join('');
      rolePick.value = chosen || '';
      customRoleInput.value = rolePick.value;
      customRoleInput.hidden = true;
      rolePick.hidden = false;
      if (roleHint) roleHint.hidden = true;
      window.SiteSelect?.sync(rolePick);
    }
    rolePick?.addEventListener('change', () => {
      customRoleInput.value = rolePick.value;
    });
    // The event type (the site's dropdown, js/site-select.js): read and set the one picked
    const presetSelect = document.getElementById('evt-input-preset');
    const presetValue = () => presetSelect?.value || 'custom';
    const setPreset = (id) => {
      if (!presetSelect) return;
      presetSelect.value = id;
      if (presetSelect.value !== id) presetSelect.value = 'custom';
      window.SiteSelect?.sync(presetSelect);
    };
    const submitBtn = document.getElementById('btn-submit-event');

    // Presets fill the form in the page's language (event_presets.* in tools.yml), from the
    // shared list of event types (_data/event_types.yml, put in the page by calendar.html)
    const OPERATION_PRESETS = Object.fromEntries(
      (window.CalendarViews?.eventTypes().types || [])
        .filter((type) => type.preset)
        .map((type) => [
          type.id,
          {
            title: t(`event_presets.${type.id}_title`),
            color: type.color,
            duration: type.duration,
            recurrence: type.recurrence || 'none',
            description: t(`event_presets.${type.id}_desc`),
          },
        ]),
    );
    /** Dark text on a light preset colour, white on a dark one. */
    const textOn = (hex) => {
      const n = parseInt(String(hex).replace('#', ''), 16);
      const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
      return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#0b0d11' : '#ffffff';
    };

    let activePresetColor = null;
    // The event being edited (its id), or null when the form creates a new one
    let editingEventId = null;
    // An event being edited: who it pinged, kept when "No reminder" is chosen (so an older
    // event's @everyone, which marks it Mandatory, isn't lost)
    let editingNotifyTarget = null;
    const createHeading = formHeading ? formHeading.textContent : '';

    // The Kingdom War battle (api/_kw_battle.js; owner, 2026-11-28): its type, title, day,
    // time, length and repeat follow the rotation, so they're locked while it's edited
    const KW_LOCKED = [
      'evt-input-preset',
      'evt-input-title',
      'evt-input-date',
      'evt-input-time',
      'evt-input-duration',
      'evt-input-recurrence',
    ];
    function lockForKwBattle(on) {
      const note = document.getElementById('evt-kw-note');
      if (note) note.hidden = !on;
      const repeat = document.getElementById('evt-input-recurrence');
      repeat?.querySelector('option[value="kw_weeks"]')?.remove();
      if (on && repeat) {
        repeat.insertAdjacentHTML(
          'beforeend',
          `<option value="kw_weeks">${esc(t('calendar_events.kw_every_week'))}</option>`,
        );
        repeat.value = 'kw_weeks';
      }
      for (const id of KW_LOCKED) {
        const el = document.getElementById(id);
        if (!el) continue;
        el.disabled = on;
        // The site's dropdowns draw their own locked look
        if (el.tagName === 'SELECT') window.SiteSelect?.sync(el);
        else el.classList.toggle('input-locked', on);
      }
      // Its type is the Kingdom War: the type box has nothing to offer, so it's hidden
      const typeGroup = document.getElementById('evt-input-preset')?.closest('.form-group');
      if (typeGroup) typeGroup.hidden = on;
    }

    // Back to "create": heading, button and reminder default as for a new event
    function leaveEditMode() {
      lockForKwBattle(false);
      // The edited event's colour goes with it (a cancelled edit left it on the panel, and
      // the next new event was saved in it)
      resetPanelTheme();
      const allowOptin = document.getElementById('evt-input-allow-optin');
      if (allowOptin) allowOptin.checked = true;
      editingEventId = null;
      if (formHeading) formHeading.textContent = createHeading;
      if (submitBtn) submitBtn.textContent = t('calendar_events.publish');
      editingNotifyTarget = null;
      window.SiteSelect?.sync(notifySelect);
      showRolePicker('');
      const remindTime = document.getElementById('evt-input-remind-time');
      if (remindTime) {
        remindTime.value = '60';
        window.SiteSelect?.sync(remindTime);
      }
      updateReminderHint();
    }

    // `start` (ms): the repeat that was tapped. Every repeat has the event's id, so without it
    // the first one loaded was opened, usually last week's (review, 2026-12-23: its date
    // filled the form, and saving it as a one-off put the event in the past).
    openEditForm = (eventId, start) => {
      const evt =
        allEvents.find((e) => e.id === eventId && new Date(e.start).getTime() === start) ||
        allEvents.find((e) => e.id === eventId);
      if (!evt || !formEl) return;
      editingEventId = eventId;
      resetPanelTheme();
      // The event's type (stored, or matched by title for an older event), without refilling
      // the fields from it
      const type = window.CalendarViews?.typeOf(evt);
      setPreset(type && OPERATION_PRESETS[type] ? type : 'custom');
      activePresetColor = evt.color || null;
      // The occurrence shown, in Game Time (UTC-2): a repeating event continues from it
      const startGt = new Date(new Date(evt.start).getTime() - 2 * 3600000);
      document.getElementById('evt-input-title').value = String(evt.title || '').replace(
        /^\[[^\]]+\]\s*/,
        '',
      );
      document.getElementById('evt-input-date').value = startGt.toISOString().split('T')[0];
      document.getElementById('evt-input-time').value =
        evt.time_gt || startGt.toISOString().slice(11, 16);
      document.getElementById('evt-input-duration').value = evt.duration_hours || 1;
      document.getElementById('evt-input-recurrence').value = evt.recurrence || 'none';
      document.getElementById('evt-input-details').value = evt.description || '';
      // One choice for the reminder: none, or who it pings
      editingNotifyTarget = evt.notify_target || 'role';
      notifySelect.value = evt.reminder === '1h' ? editingNotifyTarget : 'off';
      // How long before (events from before the choice existed: an hour)
      const remindTime = document.getElementById('evt-input-remind-time');
      if (remindTime) {
        const m = Number(evt.reminder_minutes);
        remindTime.value =
          Number.isInteger(m) && m >= 0 && m <= 60 && m % 10 === 0 ? String(m) : '60';
        window.SiteSelect?.sync(remindTime);
      }
      updateReminderHint();
      showRolePicker(notifySelect.value === 'custom_role' ? evt.custom_role_id || '' : '');
      if (evt.editable === 'kw_battle') {
        // Its title in the page's language, its 2 hours, and the week clicked (all locked).
        // The description box holds only what a Steward wrote: left empty, the site's own
        // description stays, in each reader's language.
        document.getElementById('evt-input-title').value = t('calendar.ev_kw_title');
        document.getElementById('evt-input-duration').value = 2;
        document.getElementById('evt-input-details').value = evt.i18n?.vars?.description || '';
      }
      lockForKwBattle(evt.editable === 'kw_battle');
      const allowOptin = document.getElementById('evt-input-allow-optin');
      if (allowOptin) allowOptin.checked = evt.allow_optin !== false;
      if (formHeading) formHeading.textContent = t('calendar_events.edit_heading');
      if (submitBtn) submitBtn.innerHTML = ic('save') + esc(t('calendar_events.save_changes'));
      formEl.style.display = 'block';
      showForm();
    };

    function resetPanelTheme() {
      activePresetColor = null;
      if (!mgmtPanel || !submitBtn) return;
      mgmtPanel.style.borderLeftColor = '';
      mgmtPanel.style.background = '';
      mgmtPanel.style.boxShadow = '';
      submitBtn.style.background = '';
      submitBtn.style.borderColor = '';
      submitBtn.style.color = '';
    }

    if (presetSelect) {
      presetSelect.addEventListener('change', () => {
        const selected = OPERATION_PRESETS[presetValue()];
        if (selected) {
          document.getElementById('evt-input-title').value = selected.title;
          document.getElementById('evt-input-duration').value = selected.duration;
          document.getElementById('evt-input-recurrence').value = selected.recurrence;
          document.getElementById('evt-input-details').value = selected.description;
          activePresetColor = selected.color;

          if (mgmtPanel && submitBtn) {
            mgmtPanel.style.borderLeftColor = selected.color;
            mgmtPanel.style.background = `linear-gradient(145deg, ${selected.color}2e, var(--nav-bg))`;
            mgmtPanel.style.boxShadow = `0 4px 20px ${selected.color}22`;
            submitBtn.style.background = selected.color;
            submitBtn.style.borderColor = selected.color;
            submitBtn.style.color = textOn(selected.color);
          }
        } else {
          resetPanelTheme();
        }
      });
    }

    if (notifySelect && customRoleInput) {
      notifySelect.addEventListener('change', () => {
        updateReminderHint();
        showRolePicker('');
      });
    }

    // The form opens where it is, under "Edit events" / "Add an event". The page only moves
    // when the form's top would be out of sight (below the middle of the screen, or under the
    // site's header), and then just enough to bring those buttons to the top, so the reader
    // keeps their place: the buttons, the controls and the start of the form in view.
    function showForm() {
      const main = document.querySelector('main');
      const header = document.querySelector('header')?.getBoundingClientRect().bottom || 0;
      const top = formEl.getBoundingClientRect().top;
      if (top >= header && top <= window.innerHeight * 0.6) return;
      const anchor = formEl.closest('.ag-manage')?.querySelector('.ag-editbar') || formEl;
      if (!main) return anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
      main.scrollTo({
        top: main.scrollTop + anchor.getBoundingClientRect().top - header - 12,
        behavior: 'smooth',
      });
    }

    // "Done editing": the form closes (an edit in progress is dropped)
    closeEventForm = () => {
      formEl.style.display = 'none';
      if (editingEventId) {
        formEl.reset();
        leaveEditMode();
      }
    };

    // "Add an event" (beside "Edit events", js/calendar-views.js): the empty form, on the day
    // being looked at, 19:00 GT. It replaced the "Schedule Operation" button at the top of the
    // panel (owner, 2026-11-16), so adding and editing sit together like on the dashboard.
    openAddForm = (date) => {
      if (!formEl) return;
      if (editingEventId) {
        formEl.reset();
        leaveEditMode();
      }
      formEl.style.display = 'block';
      document.getElementById('evt-input-date').value =
        date || new Date().toISOString().split('T')[0];
      document.getElementById('evt-input-time').value = '19:00';
      showForm();
    };

    if (btnCancel && formEl) {
      btnCancel.addEventListener('click', () => {
        formEl.style.display = 'none';
        if (editingEventId) {
          formEl.reset();
          leaveEditMode();
        }
      });
    }

    if (formEl) {
      formEl.addEventListener('submit', async (e) => {
        e.preventDefault();

        const timeVal = document.getElementById('evt-input-time').value;
        const [, mm] = timeVal.split(':').map(Number);
        if (mm % 5 !== 0) {
          showNotification(t('calendar_events.bad_time'), 'error');
          return;
        }

        // "No reminder": no Discord post; the stored ping stays as it was (or the default)
        const remind = notifySelect.value !== 'off';
        const kept = editingNotifyTarget === 'custom_role' ? 'role' : editingNotifyTarget;
        const notifyTarget = remind ? notifySelect.value : kept || 'role';
        const customRoleId = customRoleInput.value.trim();

        if (notifyTarget === 'custom_role' && !/^\d{17,20}$/.test(customRoleId)) {
          const picking = rolePick && !rolePick.hidden;
          showNotification(
            t(picking ? 'calendar_events.role_pick_needed' : 'calendar_events.bad_role'),
            'error',
          );
          (picking ? rolePick : customRoleInput).focus();
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = t('calendar_events.publishing');

        const payload = {
          action: editingEventId ? 'edit' : 'create',
          eventId: editingEventId || undefined,
          eventData: {
            title: document.getElementById('evt-input-title').value,
            date: document.getElementById('evt-input-date').value,
            time_gt: timeVal,
            duration_hours: document.getElementById('evt-input-duration').value,
            recurrence: document.getElementById('evt-input-recurrence').value,
            notify_target: notifyTarget,
            custom_role_id: notifyTarget === 'custom_role' ? customRoleId : null,
            color: activePresetColor,
            // The event type picked (stored, so the calendar can filter, show its icon and
            // link its guide); none for a custom event
            event_type: OPERATION_PRESETS[presetValue()] ? presetValue() : null,
            description: document.getElementById('evt-input-details').value,
            reminder: remind ? '1h' : 'off',
            reminder_minutes: Number(document.getElementById('evt-input-remind-time')?.value ?? 60),
            // Server-wide events: whether alliances may opt in (Stewards; api/_event_optins.js)
            allow_optin: document.getElementById('evt-input-allow-optin')?.checked !== false,
          },
        };

        try {
          const res = await manageEvents(payload);
          const result = await res.json();
          if (!res.ok) throw new Error(result.error || t('calendar_events.save_failed'));

          showNotification(result.message || t('calendar_events.published'), 'success');
          formEl.reset();
          resetPanelTheme();
          showRolePicker('');
          formEl.style.display = 'none';
          leaveEditMode();
          await loadCalendar({ useSaved: false });
        } catch (err) {
          showNotification(err.message, 'error');
        } finally {
          submitBtn.disabled = false;
          submitBtn.innerHTML = editingEventId
            ? ic('save') + esc(t('calendar_events.save_changes'))
            : esc(t('calendar_events.publish'));
        }
      });
    }
  }

  // 7. Delete Event Handler
  // The confirmation before deleting, in the site's style (it was the browser's own box,
  // which named no event): the event, its day and time, a warning when it repeats (every
  // repeat goes), Cancel first, Delete in red. Resolves true for Delete.
  // An alliance's choice for a server-wide event's reminder (owner, 2026-11-28): posted in its
  // alert channel or not, and who it pings, with the alliance's own roles to pick from
  // (api/manage-event.js actions "optin" and "roles")
  let optinRoles = null;
  async function openOptinDialog(eventId) {
    const evt = allEvents.find((e) => e.id === eventId);
    if (!evt || !optinAlliance) return;
    const tag = optinAlliance;
    const now = evt.optin || { on: false, ping: 'role', role_id: null, chosen: false };
    const noChannel = reminderChannels?.alliance === false;
    let dialog = document.getElementById('cal-optin-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'cal-optin-dialog';
      dialog.className = 'auth-modal cal-confirm cal-optin';
      dialog.setAttribute('aria-labelledby', 'cal-optin-heading');
      document.body.appendChild(dialog);
    }
    const start = new Date(evt.start);
    const when = `${start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · ${new Date(start.getTime() - 2 * 3600000).toISOString().slice(11, 16)} GT`;
    const pings = ['role', 'custom_role', 'everyone', 'none'];
    const label = {
      role: 'optin_ping_role',
      custom_role: 'optin_ping_custom',
      everyone: 'optin_ping_everyone',
      none: 'optin_ping_none',
    };
    dialog.innerHTML = `
      <div class="auth-modal-frame">
        <div class="auth-modal-header">
          <div class="auth-modal-title-wrap">
            <span class="auth-modal-icon" aria-hidden="true">${ic('bell', 'solo')}</span>
            <h3 id="cal-optin-heading" class="auth-modal-title">${esc(t('calendar_events.optin_heading', { tag }))}</h3>
          </div>
        </div>
        <div class="auth-modal-body">
          <p class="cal-confirm-what"><strong>${esc(String(evt.title || '').replace(/^\[GLOBAL\]\s*/i, ''))}</strong><br><span>${esc(when)}</span></p>
          ${noChannel ? `<p class="cal-confirm-warn">${ic('warning', 'warn')}${esc(t('calendar_events.optin_no_channel', { tag }))}</p>` : ''}
          ${!now.chosen && now.on ? `<p class="cal-confirm-final">${esc(t('calendar_events.optin_from_register', { tag }))}</p>` : ''}
          <p class="cal-optin-intro">${esc(t('calendar_events.optin_intro', { tag }))}</p>
          <div class="cal-optin-pings" role="radiogroup">
            ${pings
              .map(
                (p) =>
                  `<label><input type="radio" name="cal-optin-ping" value="${p}"${now.ping === p ? ' checked' : ''}> ${esc(t(`calendar_events.${label[p]}`))}</label>`,
              )
              .join('')}
          </div>
          <div class="cal-optin-role" hidden>
            <select id="cal-optin-role" class="cal-form-select" data-site-select aria-label="${esc(t('calendar_events.role_pick'))}"></select>
            <input type="text" id="cal-optin-role-id" class="cal-optin-role-id" placeholder="e.g. 1198765432109876543" hidden />
            <small class="form-hint" id="cal-optin-role-hint" hidden></small>
          </div>
        </div>
        <div class="auth-modal-footer">
          <button type="button" class="btn-modal-cancel" data-answer="cancel">${esc(t('common.cancel'))}</button>
          ${now.on ? `<button type="button" class="btn-modal-cancel" data-answer="off">${esc(t('calendar_events.optin_stop'))}</button>` : ''}
          <button type="button" class="btn-modal-action" data-answer="on"${noChannel ? ' disabled' : ''}>${esc(t(now.on ? 'calendar_events.optin_save' : 'calendar_events.optin_save_on'))}</button>
        </div>
      </div>`;
    const roleBox = dialog.querySelector('.cal-optin-role');
    const roleSelect = dialog.querySelector('#cal-optin-role');
    const roleId = dialog.querySelector('#cal-optin-role-id');
    const roleHint = dialog.querySelector('#cal-optin-role-hint');
    const picked = () =>
      dialog.querySelector('input[name="cal-optin-ping"]:checked')?.value || 'role';
    // "A specific role": the alliance's roles (the ID box if they can't be read)
    async function showRoles() {
      roleBox.hidden = picked() !== 'custom_role';
      if (roleBox.hidden) return;
      roleHint.textContent = t('calendar_events.role_pick_loading');
      roleHint.hidden = false;
      optinRoles ||= manageEvents({ action: 'roles', scope: tag })
        .then((r) => (r.ok ? r.json() : { roles: [] }))
        .then((d) => (Array.isArray(d.roles) ? d.roles : []))
        .catch(() => []);
      const roles = await optinRoles;
      if (!roles.length) {
        roleSelect.hidden = true;
        roleId.hidden = false;
        roleId.value = now.role_id || '';
        roleHint.textContent = t('calendar_events.role_pick_unavailable');
        return;
      }
      const chosen = now.role_id || '';
      roleSelect.innerHTML = [
        `<option value="">${esc(t('calendar_events.role_pick_choose'))}</option>`,
        ...(chosen && !roles.some((r) => r.id === chosen)
          ? [
              `<option value="${esc(chosen)}">${esc(t('calendar_events.role_pick_unknown', { id: chosen }))}</option>`,
            ]
          : []),
        ...roles.map((r) => `<option value="${esc(r.id)}">@${esc(r.name)}</option>`),
      ].join('');
      roleSelect.value = chosen;
      roleSelect.hidden = false;
      roleId.hidden = true;
      roleHint.hidden = true;
      window.SiteSelect?.sync(roleSelect);
    }
    dialog.querySelector('.cal-optin-pings').addEventListener('change', showRoles);
    showRoles();
    dialog.showModal();
    const answer = await new Promise((resolve) => {
      const onClick = (e) => {
        const b = e.target.closest('[data-answer]');
        if (b) resolve(b.dataset.answer);
        else if (e.target === dialog) resolve('cancel');
      };
      const onCancel = (e) => {
        e.preventDefault();
        resolve('cancel');
      };
      dialog.addEventListener('click', onClick);
      dialog.addEventListener('cancel', onCancel, { once: true });
    });
    const ping = picked();
    const role = roleSelect.hidden ? roleId.value.trim() : roleSelect.value;
    if (answer === 'on' && ping === 'custom_role' && !/^\d{17,20}$/.test(role)) {
      showNotification(t('calendar_events.role_pick_needed'), 'error');
      dialog.close();
      return openOptinDialog(eventId);
    }
    dialog.close();
    if (answer === 'cancel') return;
    try {
      const res = await manageEvents({
        action: 'optin',
        scope: tag,
        eventId,
        optin: { on: answer === 'on', ping, role_id: ping === 'custom_role' ? role : null },
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || t('calendar_events.optin_failed'));
      showNotification(out.message || t('calendar_events.published'), 'success');
      await loadCalendar({ useSaved: false });
    } catch (err) {
      showNotification(err.message || t('calendar_events.optin_failed'), 'error');
    }
  }

  function confirmDelete({ title = '', when = '', repeat = '' } = {}) {
    let dialog = document.getElementById('cal-delete-dialog');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'cal-delete-dialog';
      dialog.className = 'auth-modal cal-confirm';
      dialog.setAttribute('aria-labelledby', 'cal-delete-heading');
      document.body.appendChild(dialog);
    }
    dialog.innerHTML = `
      <div class="auth-modal-frame">
        <div class="auth-modal-header">
          <div class="auth-modal-title-wrap">
            <span class="auth-modal-icon" aria-hidden="true">${ic('trash', 'solo')}</span>
            <h3 id="cal-delete-heading" class="auth-modal-title">${esc(t('calendar_events.delete_heading'))}</h3>
          </div>
        </div>
        <div class="auth-modal-body">
          <p class="cal-confirm-what"><strong>${esc(title)}</strong>${when ? `<br><span>${esc(when)}</span>` : ''}</p>
          ${repeat ? `<p class="cal-confirm-warn">${ic('warning', 'warn')}${esc(t('calendar_events.delete_repeats', { repeat }))}</p>` : ''}
          <p class="cal-confirm-final">${esc(t('calendar_events.delete_final'))}</p>
        </div>
        <div class="auth-modal-footer">
          <button type="button" class="btn-modal-cancel" data-answer="no" autofocus>${esc(t('common.cancel'))}</button>
          <button type="button" class="btn-modal-action is-danger" data-answer="yes">${esc(t('calendar_events.delete_confirm'))}</button>
        </div>
      </div>`;
    return new Promise((resolve) => {
      const done = (yes) => {
        dialog.removeEventListener('click', onClick);
        dialog.removeEventListener('cancel', onCancel);
        if (dialog.open) dialog.close();
        resolve(yes);
      };
      const onClick = (e) => {
        const b = e.target.closest('[data-answer]');
        if (b) done(b.dataset.answer === 'yes');
        else if (e.target === dialog) done(false); // a tap outside the box
      };
      const onCancel = (e) => {
        e.preventDefault();
        done(false); // Escape
      };
      dialog.addEventListener('click', onClick);
      dialog.addEventListener('cancel', onCancel);
      dialog.showModal();
      dialog.querySelector('[data-answer="no"]').focus();
    });
  }

  async function handleDeleteEvent(eventId, info) {
    if (!(await confirmDelete(info))) return;

    try {
      const res = await manageEvents({ action: 'delete', eventId });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || t('calendar_events.delete_failed'));

      showNotification(result.message || t('calendar_events.removed'), 'success');
      await loadCalendar({ useSaved: false });
    } catch (err) {
      showNotification(err.message, 'error');
    }
  }

  function showNotification(msg, type) {
    if (!elNotification) return;
    elNotification.textContent = msg;
    elNotification.className = `cal-notification-banner ${type}`;
    elNotification.style.display = 'block';
    setTimeout(() => {
      elNotification.style.display = 'none';
    }, 5000);
  }

  await loadCalendar();
}

// Turbo may run this file again on each visit; the listener is added only once.
if (!window.__calendarTurboListener) {
  window.__calendarTurboListener = true;
  // A footer link swaps only the page's main frame: Turbo then fires turbo:frame-render, and
  // on some routes not turbo:load (the tool stayed blank). Start on both, as js/main.js does;
  // the once-per-page guard makes the second call a no-op.
  document.addEventListener('turbo:load', () => initCalendar());
  document.addEventListener('turbo:frame-render', () => initCalendar());
}
initCalendar();
