/**
 * js/calendar-views.js - the calendar's events "at a glance" (owner design, 2026-11-15).
 *
 * Two views over the same events, with a switch (remembered on this device):
 *   - Week: a cycle week (Monday-Sunday, Game Time) as a strip of days; ‹ › go one week back
 *     or one week ahead (keeping the weekday; the week with today opens on today).
 *   - Cycle: the cycle's four weeks as a grid (a row per week, named, with its Capitol seat,
 *     the week's "king").
 *   In both, tapping a day lists that day's events underneath (today at first) and the page
 *     stays where it is (owner, 2026-11-15: a whole week listed was too long). Today has a "Now"
 *     line; an event under way says "Happening now · ends in …", the next one "Next up · in …".
 * Chips for the event types (Server, Alliance, Kingdom War, Capitol) show or hide each type
 * (they replace the old Perspective menu), and a dropdown keeps one event type (Cheese Trap,
 * Crystal Cluster Valley…: the types on the calendar), in every view. Each event shows its
 * type's line icon and, when the type names a guide, a link to it (_data/event_types.yml).
 *
 * Days are Game Time days (UTC-2; the game resets at 00:00 GT). Times show Game Time first,
 * then the reader's own time. The events come from /api/calendar (via js/calendar.js), which
 * sends last week, the whole cycle and the week after; status.rotation names each week's seat.
 *
 * js/calendar.js calls window.CalendarViews.create(container, options) once and then
 * view.render(events, status) whenever the data changes; the view redraws itself every
 * minute so the "Now" line and the countdowns move.
 */
(function () {
  const GT_OFFSET_MS = -2 * 3600000; // Game Time = UTC-2
  const DAY = 86400000;
  const WEEK = 7 * DAY;
  const KINDS = ['server', 'alliance', 'war', 'rotation'];
  // The buttons that show or hide them: one "Kingdom" for the server-wide events and the
  // Kingdom War, named by its first kind (owner, 2026-12-27)
  const CHIPS = [['server', 'war'], ['alliance'], ['rotation']];
  const VIEW_KEY = 'cal-view';
  const store = {
    get(k) {
      try {
        return localStorage.getItem(k);
      } catch (e) {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch (e) {
        /* private mode: not remembered */
      }
    },
  };

  /** A date shifted to Game Time, to read with getUTC* (and format with timeZone: 'UTC'). */
  const gt = (ms) => new Date(ms + GT_OFFSET_MS);
  /** 00:00 GT of the day `ms` falls on (as a real time in ms). */
  const dayStart = (ms) => {
    const g = gt(ms);
    return Date.UTC(g.getUTCFullYear(), g.getUTCMonth(), g.getUTCDate()) - GT_OFFSET_MS;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const gtTime = (ms) => `${pad(gt(ms).getUTCHours())}:${pad(gt(ms).getUTCMinutes())}`;

  /** Which colour and chip an event belongs to. */
  /**
   * The title without the "[TAG] " or "[GLOBAL] " the server puts in front when an event is
   * saved (api/manage-event.js; Discord reminders still use it): the card's label already
   * says whose it is, and the tag made titles wrap on phones (owner, 2026-11-28). Only that
   * prefix: a title that starts with other brackets keeps them.
   */
  function shownTitle(evt) {
    const title = String(evt.title || '');
    const m = /^\[([^\]]+)\]\s*/.exec(title);
    if (!m) return title;
    const inside = m[1].trim().toLowerCase();
    const scope = String(evt.scope || 'global')
      .trim()
      .toLowerCase();
    return inside === 'global' || inside === scope ? title.slice(m[0].length) : title;
  }

  function kindOf(evt) {
    if (evt.type === 'war') return 'war';
    if (evt.type === 'rotation') return 'rotation';
    return evt.scope && String(evt.scope).toLowerCase() !== 'global' ? 'alliance' : 'server';
  }

  // ---------- the event types (_data/event_types.yml, put in the page by calendar.html) ----------
  let pool = null;
  const norm = (text) =>
    String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  /** { types, icons, byId, byTitle }: the types, the other icons, and lookups. */
  function eventTypes() {
    if (pool) return pool;
    const read = (id) => {
      try {
        return JSON.parse(document.getElementById(id)?.textContent || 'null');
      } catch (e) {
        return null;
      }
    };
    const data = read('event-types') || {};
    const names = read('event-type-names') || {}; // { lang: { <id>_title: name, ... } }
    const types = data.types || [];
    const byTitle = new Map();
    for (const type of types) {
      for (const lang of Object.values(names)) {
        const name = lang?.[`${type.id}_title`];
        if (name) byTitle.set(norm(name), type.id);
      }
      for (const old of type.match || []) byTitle.set(norm(old), type.id);
    }
    pool = {
      types,
      icons: data.icons || {},
      byId: Object.fromEntries(types.map((x) => [x.id, x])),
      byTitle,
    };
    return pool;
  }
  /**
   * An event's type: the one it stores (events made from a form preset, and the site's own
   * milestones), else the type whose name (in any language) or older name is its title
   * (without "[TAG] "), else none.
   */
  function typeOf(evt) {
    const { byId, byTitle } = eventTypes();
    if (evt.event_type && byId[evt.event_type]) return evt.event_type;
    return byTitle.get(norm(String(evt.title || '').replace(/^\[[^\]]+\]\s*/, ''))) || null;
  }
  /** A line icon (the SVG inside a 24x24 icon, from the event types file). */
  const svgIcon = (inner, cls = 'cal-ic') =>
    inner
      ? `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${inner}</svg>`
      : '';

  function create(container, opts) {
    const { t, tn, esc } = opts;
    /** An interface icon (js/ui-icons.js) for the start of a label. */
    const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
    // The page's language, in the reader's own regional style when it matches (en-GB: 16 Nov,
    // 16:30; en-US: Nov 16, 4:30 PM)
    const lang = document.documentElement.lang || 'en';
    const locale =
      (navigator.languages || [navigator.language]).find((l) => String(l).split('-')[0] === lang) ||
      lang;
    const dateText = (ms, o) => gt(ms).toLocaleDateString(locale, { ...o, timeZone: 'UTC' });
    const localTime = (ms) =>
      new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
    const duration = (ms) => {
      const m = Math.max(1, Math.round(ms / 60000));
      if (m < 60) return t('calendar.dur_m', { m });
      const h = Math.floor(m / 60);
      if (h < 24)
        return m % 60 ? t('calendar.dur_hm', { h, m: m % 60 }) : t('calendar.dur_h', { h });
      return t('calendar.dur_dh', { d: Math.floor(h / 24), h: h % 24 });
    };
    // Under a server-wide event's time, for its alliance's R4/R5 (owner, 2026-11-28): whether
    // its reminder is posted in their Discord; tapping it opens the choice (js/calendar.js)
    const optinButton = (e) => {
      const choice = opts.optinFor?.(e);
      if (!choice) return '';
      return `<button type="button" class="ag-optin${choice.on ? ' is-on' : ''}" data-event-id="${esc(e.id)}" aria-pressed="${choice.on}">${ic('bell')}${esc(t(choice.on ? 'calendar_events.optin_button_on' : 'calendar_events.optin_button_off'))}</button>`;
    };
    const KIND_LABEL = {
      // Server-wide events and the Kingdom War both say "Kingdom" (owner, 2026-11-28: room for
      // other kingdom events); the war keeps its own colour
      server: t('calendar.kind_kingdom'),
      alliance: t('calendar.kind_alliance'),
      war: t('calendar.kind_kingdom'),
      rotation: t('calendar.kind_capitol'),
    };

    /** A kind's mark, on its button and its days: a dot, or the Kingdom War's red swords. */
    const mark = (k) =>
      k === 'war'
        ? `<span class="cal-swords k-war" aria-hidden="true">${ic('swords')}</span>`
        : `<i class="cal-dot k-${k}" aria-hidden="true"></i>`;

    const SPLIT = '<!--ag-split-->'; // where the kept middle part goes, between top and list
    const state = {
      view: store.get(VIEW_KEY) === 'cycle' ? 'cycle' : 'week',
      week: 0, // -1, 0, 1: last, this, next week
      weekday: null, // the weekday last picked in the week view (0 = Monday), kept across weeks
      fromCycle: false, // just switched to the week view: show the week of the day picked
      day: null, // the day picked in the cycle view (00:00 GT, ms)
      kinds: new Set(KINDS),
      type: '', // the event type picked in the dropdown: '' all, 'other' events of no type
      // leaders: Edit / Delete shown on the cards (the "Edit events" button); on from the start
      // after a Steward's switch between server and alliance events (opts.startEditing)
      editing: Boolean(opts.startEditing),
      events: [],
      status: null,
    };

    // Coming back with Back / Forward: where the reader was (see remember)
    if (opts.restore && opts.memoryKey) {
      try {
        const was = JSON.parse(sessionStorage.getItem(opts.memoryKey) || 'null');
        if (was) {
          if (was.view === 'week' || was.view === 'cycle') state.view = was.view;
          if ([-1, 0, 1].includes(was.week)) state.week = was.week;
          if (Number.isInteger(was.weekday)) state.weekday = was.weekday;
          if (Number.isFinite(was.day)) state.day = was.day;
          if (Array.isArray(was.kinds) && was.kinds.length)
            state.kinds = new Set(
              CHIPS.filter((chip) => chip.some((k) => was.kinds.includes(k))).flat(),
            );
          if (typeof was.type === 'string') state.type = was.type;
        }
      } catch (e) {
        /* unreadable: today */
      }
    }

    // ---------- the controls (drawn once) ----------
    container.innerHTML = `
      <div class="cal-toolbar">
        <div class="segmented-control cal-view-switch" role="group" aria-label="${esc(t('calendar.view_label'))}">
          <button type="button" class="toggle-btn" data-view="week" aria-pressed="false">${esc(t('calendar.view_week'))}</button>
          <button type="button" class="toggle-btn" data-view="cycle" aria-pressed="false">${esc(t('calendar.view_cycle'))}</button>
        </div>
        <select class="cal-type-select" data-site-select aria-label="${esc(t('calendar.type_label'))}"></select>
      </div>
      <div class="cal-chips" role="group" aria-label="${esc(t('calendar.show_label'))}">
        ${CHIPS.map(
          (kinds) =>
            `<button type="button" class="cal-chip k-${kinds[0]}" data-kind="${kinds[0]}" aria-pressed="true">${kinds.map(mark).join('')}${esc(KIND_LABEL[kinds[0]])}</button>`,
        ).join('')}
      </div>
      <div class="cal-view">
        <div class="cal-view-top" aria-live="polite"></div>
        <div class="ag-manage" hidden>
          <div class="ag-editbar">
            <button type="button" class="dash-btn dash-two-labels ag-edit-toggle" aria-pressed="false"><span class="when-off">${ic('pencil')}${esc(t('calendar.edit_events'))}</span><span class="when-on">${esc(t('calendar.edit_done'))}</span></button>
            <button type="button" class="dash-btn ag-add-event" disabled>${ic('plus')}${esc(t('calendar.add_event'))}</button>
          </div>
        </div>
        <div class="cal-view-list" aria-live="polite"></div>
      </div>`;
    // The view in three parts: the week (or cycle) on top and the day's events below are
    // redrawn; between them, leaders' "Edit events" / "Add an event" and their management
    // controls and event form (opts.managePanel) stay put, so a redraw (a day picked, the
    // minute ticking over) never clears what a leader is typing.
    const viewEl = container.querySelector('.cal-view');
    const topEl = viewEl.querySelector('.cal-view-top');
    const manageEl = viewEl.querySelector('.ag-manage');
    const listEl = viewEl.querySelector('.cal-view-list');
    if (opts.managePanel) manageEl.appendChild(opts.managePanel);
    const typeSelect = container.querySelector('.cal-type-select');
    // The site's dropdown (js/site-select.js): each type with its icon
    window.SiteSelect?.enhance(typeSelect);
    typeSelect.addEventListener('change', () => {
      state.type = typeSelect.value;
      draw();
    });
    const typeName = (id) => t(`event_presets.${id}_title`);
    /** The dropdown: the types on the calendar (by name), then "Other events". */
    function fillTypes() {
      const present = new Set(state.events.map((e) => e.type || 'other'));
      const ids = [...present]
        .filter((id) => id !== 'other')
        .sort((a, b) => typeName(a).localeCompare(typeName(b), lang));
      if (present.has('other')) ids.push('other');
      if (state.type && !present.has(state.type)) state.type = '';
      const { byId, icons } = eventTypes();
      const iconOf = (id) => esc(id === 'other' ? icons.server || '' : byId[id]?.icon || '');
      typeSelect.innerHTML = [
        `<option value="">${esc(t('calendar.type_all'))}</option>`,
        ...ids.map(
          (id) =>
            `<option value="${esc(id)}" data-icon="${iconOf(id)}">${esc(id === 'other' ? t('calendar.type_other') : typeName(id))}</option>`,
        ),
      ].join('');
      typeSelect.value = state.type;
      window.SiteSelect?.sync(typeSelect);
    }

    container.querySelectorAll('[data-view]').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (state.view !== btn.dataset.view && btn.dataset.view === 'week') state.fromCycle = true;
        state.view = btn.dataset.view;
        store.set(VIEW_KEY, state.view);
        draw();
      }),
    );
    container.querySelectorAll('[data-kind]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const kinds = CHIPS.find((chip) => chip[0] === btn.dataset.kind);
        const on = state.kinds.has(kinds[0]);
        // Turning off the last one shown (signed out, there's no Alliance button) would show
        // nothing: it turns all back on instead
        const others = [...container.querySelectorAll('[data-kind]')].some(
          (b) => b !== btn && !b.hidden && state.kinds.has(b.dataset.kind),
        );
        if (on && !others) KINDS.forEach((k) => state.kinds.add(k));
        else kinds.forEach((k) => (on ? state.kinds.delete(k) : state.kinds.add(k)));
        draw();
      }),
    );
    // Clicks inside the view: week arrows, a day, Edit/Delete
    viewEl.addEventListener('click', (e) => {
      const nav = e.target.closest('[data-week-step]');
      if (nav && !nav.disabled) {
        state.week = Math.max(-1, Math.min(1, state.week + Number(nav.dataset.weekStep)));
        state.day = null; // today if it's in that week, else the same weekday (see draw)
        draw();
        return;
      }
      const dayBtn = e.target.closest('button[data-day]'); // a day in the strip or grid
      if (dayBtn) {
        // Both views list the day picked, and the page doesn't move (owner, 2026-11-15). The
        // list takes the new day's height, so a quieter day leaves no empty space (owner,
        // 2026-11-16): what's below it moves up. Only when the page would end above where the
        // reader is (scrolled to the very bottom) does the browser pull the whole page up;
        // then, and only then, the list keeps just the height that stops that.
        const scroller = document.querySelector('main') || document.scrollingElement;
        const before = scroller.scrollTop;
        state.day = Number(dayBtn.dataset.day);
        draw();
        // How much page is missing below to stay where the reader was (none, almost always);
        // checked again after adding it, as other parts can change height with the day too
        const ag = viewEl.querySelector('.ag');
        for (let i = 0; ag && i < 3; i++) {
          const short = before - (scroller.scrollHeight - scroller.clientHeight);
          if (short <= 0) break;
          ag.style.minHeight = `${ag.offsetHeight + short}px`;
        }
        if (scroller.scrollTop !== before) scroller.scrollTop = before;
        return;
      }
      if (e.target.closest('.ag-edit-toggle')) {
        state.editing = !state.editing;
        if (!state.editing) opts.onStopEditing?.(); // "Done editing": the form closes too
        draw();
        return;
      }
      const add = e.target.closest('.ag-add-event');
      if (add && !add.disabled) {
        // The form opens on the day being looked at (today if that day has passed), as
        // YYYY-MM-DD in Game Time
        const today0 = dayStart(Date.now());
        const day = state.day !== null && state.day >= today0 ? state.day : today0;
        opts.onAdd?.(gt(day).toISOString().slice(0, 10));
        return;
      }
      const edit = e.target.closest('.btn-edit-event');
      // (with the start of the repeat tapped: every repeat of an event has the same id)
      if (edit) opts.onEdit?.(edit.dataset.eventId, Number(edit.dataset.start));
      // An alliance's opt-in to a server-wide event's reminder (js/calendar.js)
      const optin = e.target.closest('.ag-optin');
      if (optin) opts.onOptIn?.(optin.dataset.eventId);
      const del = e.target.closest('.btn-delete-event');
      if (del) {
        // What the confirmation names: the event, the day and time it was tapped on, and
        // whether it repeats (deleting removes every repeat)
        const id = del.dataset.eventId;
        const start = Number(del.dataset.start);
        const ev =
          state.events.find((x) => x.id === id && x.s === start) ||
          state.events.find((x) => x.id === id);
        const day = ev ? dateText(ev.s, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
        opts.onDelete?.(id, {
          title: ev?.title || '',
          when: ev ? (ev.allDay ? day : `${day} · ${gtTime(ev.s)} GT`) : '',
          repeat:
            ev?.recurrence === '2days'
              ? t('calendar.every_2_days')
              : ev?.recurrence === 'weekly'
                ? t('calendar.weekly')
                : '',
        });
      }
    });

    // ---------- drawing ----------
    function visible(evt) {
      if (!state.kinds.has(evt.kind)) return false;
      if (!state.type) return true;
      return state.type === 'other' ? !evt.type : evt.type === state.type;
    }

    // Where the reader is (view, week, day, chips, type), kept for this tab after every draw
    // (sessionStorage, per page address). Used only when the reader comes back to the page
    // with Back / Forward (opts.restore, js/calendar.js), e.g. after opening an event's
    // guide; a new visit or a reload starts on today (owner, 2026-11-16).
    function remember() {
      if (!opts.memoryKey) return;
      try {
        sessionStorage.setItem(
          opts.memoryKey,
          JSON.stringify({
            view: state.view,
            week: state.week,
            weekday: state.weekday,
            day: state.day,
            kinds: [...state.kinds],
            type: state.type,
          }),
        );
      } catch (e) {
        /* storage blocked: Back opens on today */
      }
    }
    function draw() {
      drawView();
      remember();
    }
    function drawView() {
      if (!container.isConnected || !state.status) return;
      const now = Date.now();
      const today0 = dayStart(now);
      const status = state.status;
      // The day the status counts from is the one it was worked out on (the day before its
      // next reset), not the clock's: the page may have been open since yesterday, or be
      // showing the device's saved copy, and counting from today then put every week and
      // cycle day one day late for each day gone by (review, 2026-12-23).
      const resetMs = Number(status.nextResetTimestamp) * 1000;
      const status0 = resetMs > 0 ? dayStart(resetMs - 1) : today0;
      const cycle0 = status0 - (Number(status.cycleDay) - 1) * DAY;
      let thisWeek0 = status0 - (Number(status.dayOfWeekNumber) - 1) * DAY;
      while (today0 >= thisWeek0 + 7 * DAY) thisWeek0 += 7 * DAY; // "this week" is today's
      const rotation = status.rotation || [];
      // Season pauses (api/_season_pause.js): Kingdom War on hold, the King frozen. A part
      // covers its days from the pause's start to its end (null: until further notice).
      const pauses = status.pauses || [];
      const covering = (part, d0) =>
        pauses.find(
          (p) => p[part] && p.startMs <= d0 && (p[part].endMs == null || d0 < p[part].endMs),
        ) || null;
      const pausedOn = (d0) => ({ kvk: covering('kvk', d0), capitol: covering('capitol', d0) });
      const allyTag = (tag, color) =>
        `<span class="ally-text"${color ? ` style="--ally: ${esc(color)}"` : ''}>[${esc(tag)}]</span>`;
      const events = state.events.filter(visible);
      // (An event that began the day before and runs past midnight is on this day's list
      // too, first, with its own start time: at 00:30 today's list had nothing running.)
      const onDay = (d0) => events.filter((e) => dayStart(e.s) === d0);
      const runsInto = (d0) =>
        events.filter((e) => !e.allDay && e.s < d0 && e.e > d0 && dayStart(e.s) === d0 - DAY);
      const live = events.filter((e) => !e.allDay && e.s <= now && e.e > now);
      const next = events.find((e) => !e.allDay && e.s > now);

      container.querySelectorAll('[data-view]').forEach((b) => {
        const on = b.dataset.view === state.view;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      container.querySelectorAll('[data-kind]').forEach((b) => {
        b.setAttribute('aria-pressed', state.kinds.has(b.dataset.kind) ? 'true' : 'false');
        b.hidden = b.dataset.kind === 'alliance' && !opts.hasAlliance?.();
      });

      /** Which week of the cycle a week starting at w0 is (0-3, wrapping across cycles). */
      const slot = (w0) => {
        const i = Math.round((w0 - cycle0) / WEEK);
        return { i, seat: i >= 0 && i < 4 ? rotation[i] : null, wrapped: ((i % 4) + 4) % 4 };
      };
      // Each week as it really is or was (status.weeks, api/calendar.js): a KvK hold that
      // ends moves the clock, so a week's name can differ from its place in the cycle, and
      // its seat (the rotation row) is only known where they agree
      const info = (w0) =>
        (status.weeks || []).find((w) => Math.abs(w.start - w0) < 3 * 3600000) || null;
      const seatFor = (w0) => {
        const w = info(w0);
        if (!w) return slot(w0).seat;
        return w.row ? rotation.find((r) => r.week === w.row) || null : null;
      };
      // A week's Kingdom War on hold (its Saturday battle) and its Capitol frozen (its Friday
      // capture): from the week's own state, else from the pauses
      const heldWeek = (w0) => {
        const w = info(w0);
        if (w) return w.held;
        return Boolean(pausedOn(w0 + 5 * DAY).kvk);
      };
      const frozenWeek = (w0) => {
        const seat = seatFor(w0);
        if (seat) return seat.frozen ? { king: seat.frozen.king, color: seat.color } : null;
        const p = pausedOn(w0 + 4 * DAY).capitol;
        return p ? { king: p.capitol.king, color: p.capitol.color } : null;
      };
      const heldIc = (w0) => (heldWeek(w0) ? ic('pause') : '');
      const weekName = (w0) => {
        const w = info(w0);
        if (w?.held) return t('calendar.badge_hold');
        if (w) return w.isKW ? t('common.kw_week', { n: w.clockWeek }) : t('common.off_week');
        const r = rotation[slot(w0).wrapped];
        if (!r) return '';
        return r.isKW ? t('common.kw_week', { n: r.clockWeek }) : t('common.off_week');
      };
      const shortName = (w0) => {
        const w = info(w0);
        if (w?.held) return t('calendar.on_hold_short');
        if (w)
          return w.isKW ? t('calendar.kvk_short', { n: w.clockWeek }) : t('calendar.off_short');
        const r = rotation[slot(w0).wrapped];
        if (!r) return '';
        return r.isKW ? t('calendar.kvk_short', { n: r.clockWeek }) : t('calendar.off_short');
      };
      const { icons, byId } = eventTypes();
      const crown = svgIcon(icons.crown, 'cal-ic is-crown');
      const kingHtml = (w0, compact) => {
        const seat = seatFor(w0);
        const frozen = frozenWeek(w0);
        if (frozen) {
          const who = frozen.king
            ? allyTag(frozen.king, frozen.color)
            : esc(t('calendar.badge_no_king'));
          if (compact || !frozen.king)
            return `<span class="cal-king is-frozen">${ic('snowflake')}${who}</span>`;
          return `<span class="cal-king is-frozen">${ic('snowflake')}${who} · ${esc(t('calendar.pause_holds'))}</span>`;
        }
        // Another cycle: a past week's seat isn't sent; a coming one is decided at its reset
        // No seat: a past week shows none; a coming one is decided at its reset
        if (!seat) {
          if (w0 < thisWeek0) return '';
          return `<span class="cal-king is-unknown">${crown}${esc(t('calendar.king_unknown'))}</span>`;
        }
        const who = seat.tag
          ? `<span class="ally-text"${seat.color ? ` style="--ally: ${esc(seat.color)}"` : ''}>[${esc(seat.tag)}]</span>`
          : esc(t('calendar.rank', { rank: seat.seat }));
        // A Steward's correction of that week (api/_rotation_fix.js): ✎, with the reason
        const fixed = seat.fixed
          ? `<span class="cal-fixed" title="${esc(t('calendar.king_corrected', { reason: seat.fixed.reason }))}">${ic('pencil')}</span>`
          : '';
        if (compact) return `<span class="cal-king">${crown}${who}${fixed}</span>`;
        const when = seat.captured ? t('calendar.captured_friday') : t('calendar.captures_friday');
        return `<span class="cal-king">${crown}${who}${fixed} · ${esc(when)}</span>`;
      };
      const dots = (list) =>
        [...new Set(list.map((e) => e.kind))]
          .sort((a, b) => KINDS.indexOf(a) - KINDS.indexOf(b))
          .map(mark)
          .join('');

      const row = (e) => {
        const isLive = live.includes(e);
        const isNext = e === next;
        const past = e.e <= now;
        const badge = isLive
          ? `<span class="ag-badge is-live"><i aria-hidden="true"></i>${esc(t('calendar.happening_now', { time: duration(e.e - now) }))}</span>`
          : isNext
            ? `<span class="ag-badge is-next">${esc(t('calendar.next_up', { time: duration(e.s - now) }))}</span>`
            : '';
        const pills = [
          e.recurrence === '2days'
            ? `<span class="ag-pill">${svgIcon(icons.repeats, 'cal-ic xs')}${esc(t('calendar.every_2_days'))}</span>`
            : '',
          e.recurrence === 'weekly'
            ? `<span class="ag-pill">${svgIcon(icons.repeats, 'cal-ic xs')}${esc(t('calendar.weekly'))}</span>`
            : '',
          e.notify_target === 'everyone'
            ? `<span class="ag-pill is-must">${svgIcon(icons.mandatory, 'cal-ic xs')}${esc(t('calendar.mandatory'))}</span>`
            : '',
        ].join('');
        const type = e.type ? byId[e.type] : null;
        // The event's colour (alliance events) and its type's picture behind the card
        const styles = [
          e.kind === 'alliance' && e.color ? `--k: ${esc(e.color)}` : '',
          type?.picture ? `--pic: url('/images/events/${esc(type.picture)}')` : '',
        ].filter(Boolean);
        const color = styles.length ? ` style="${styles.join('; ')}"` : '';
        // Its type's icon (else an alliance shield or the server flag) and guide link
        const icon = svgIcon(type?.icon || (e.kind === 'alliance' ? icons.alliance : icons.server));
        const guide = type?.guide
          ? `<a class="ag-guide" href="/${esc(lang)}/guides/${esc(type.guide)}.html">${svgIcon(icons.guide, 'cal-ic xs')}${esc(t('calendar.read_guide'))}</a>`
          : '';
        // Leaders' Edit / Delete: only while "Edit events" is on (owner, 2026-11-16: a stray
        // tap while browsing deleted events too easily)
        const actions =
          state.editing && opts.canEdit?.(e)
            ? `<div class="ag-actions"><button type="button" class="btn-edit-event" data-event-id="${esc(e.id)}" data-start="${e.s}">${ic('pencil')}${esc(t('calendar.edit'))}</button>${
                // The Kingdom War battle follows the rotation: edited, never deleted
                e.editable
                  ? ''
                  : `<button type="button" class="btn-delete-event" data-event-id="${esc(e.id)}" data-start="${e.s}">${ic('trash')}${esc(t('calendar.delete'))}</button>`
              }</div>`
            : '';
        return `<li class="ag-event k-${e.kind}${type?.picture ? ' has-pic' : ''}${isLive ? ' is-live' : ''}${isNext ? ' is-next' : ''}${past ? ' is-past' : ''}"${color}>
          <div class="ag-time">${
            e.allDay
              ? `<b>${esc(t('calendar.all_day'))}</b>`
              : `<b>${gtTime(e.s)}</b><small>GT</small><span>${esc(t('calendar.local_time', { time: localTime(e.s) }))}</span>`
          }${optinButton(e)}</div>
          <div class="ag-body">${badge}
            <div class="ag-title"><span class="ag-ic">${icon}</span><span>${esc(e.title)}</span></div>
            <div class="ag-meta"><span class="ag-kind">${esc(KIND_LABEL[e.kind])}</span>${
              e.allDay
                ? ''
                : e.e - e.s >= DAY
                  ? `<span>${esc(t('calendar.until', { when: `${dateText(e.e, { weekday: 'short' })} ${gtTime(e.e)}` }))}</span>`
                  : `<span>${gtTime(e.s)}–${gtTime(e.e)} GT</span>`
            }${pills}${guide}</div>
            ${e.description ? `<div class="ag-desc">${esc(e.description)}</div>` : ''}
            ${actions}
          </div></li>`;
      };
      const dayTitle = (d0) => {
        const diff = Math.round((d0 - today0) / DAY);
        const date = dateText(d0, { weekday: 'long', day: 'numeric', month: 'short' });
        const word = {
          0: 'calendar.day_today',
          1: 'calendar.day_tomorrow',
          [-1]: 'calendar.day_yesterday',
        }[diff];
        return word ? `<b>${esc(t(word))}</b> · ${esc(date)}` : `<b>${esc(date)}</b>`;
      };
      // A paused day lists the pause first: the Capitol frozen, then Kingdom War on hold
      const pauseItem = (kind, cls, icon, endMs, title, desc) =>
        `<li class="ag-event ag-pause k-${kind} ${cls}">
          <div class="ag-time"><b>${esc(endMs == null ? t('calendar.pause_ongoing') : t('calendar.pause_until', { date: dateText(endMs, { day: 'numeric', month: 'short' }) }))}</b></div>
          <div class="ag-body"><div class="ag-title"><span class="ag-ic">${ic(icon)}</span><span>${title}</span></div>
            <div class="ag-meta"><span class="ag-kind">${esc(KIND_LABEL[kind])}</span></div>
            <div class="ag-desc">${esc(desc)}</div></div></li>`;
      const pauseItems = (d0) => {
        const { kvk, capitol } = pausedOn(d0);
        const out = [];
        if (capitol) {
          const c = capitol.capitol;
          out.push(
            pauseItem(
              'rotation',
              'is-ice',
              'snowflake',
              c.endMs,
              c.king
                ? window.th('calendar.pause_frozen_title', { who: allyTag(c.king, c.color) })
                : esc(t('calendar.badge_no_king')),
              t(c.king ? 'calendar.pause_frozen_desc' : 'calendar.pause_no_king_desc'),
            ),
          );
        }
        if (kvk) {
          out.push(
            pauseItem(
              'war',
              'is-hold',
              'pause',
              kvk.kvk.endMs,
              esc(t('calendar.pause_kvk_title', { name: kvk.name })),
              t(capitol ? 'calendar.pause_kvk_desc_frozen' : 'calendar.pause_kvk_desc'),
            ),
          );
        }
        return out;
      };
      const dayBlock = (d0) => {
        const list = [...runsInto(d0), ...onDay(d0)];
        const isToday = d0 === today0;
        const items = list.map(row);
        const paused = pauseItems(d0);
        if (isToday) {
          const at = list.findIndex((e) => !e.allDay && e.e > now);
          items.splice(
            at === -1 ? items.length : at,
            0,
            `<li class="ag-now"><span>${esc(t('calendar.now_line', { time: gtTime(now) }))}</span></li>`,
          );
        }
        const count = list.length ? esc(tn('calendar.events_count', list.length)) : '';
        return `<section class="ag-day${isToday ? ' is-today' : ''}${d0 < today0 ? ' is-pastday' : ''}" data-day="${d0}">
          <h3 class="ag-day-title"><span>${dayTitle(d0)}</span><span class="ag-count">${count}</span></h3>
          ${list.length || paused.length ? `<ol class="ag-list">${paused.join('')}${items.join('')}</ol>` : `<p class="ag-empty">${esc(t('calendar.nothing_planned'))}</p>`}
        </section>`;
      };
      const dayCell = (d0, cls) => {
        const list = onDay(d0);
        const war = list.some((e) => e.kind === 'war');
        const classes = [
          cls,
          d0 === today0 && 'is-today',
          d0 < today0 && 'is-past',
          war && 'has-war',
          (pausedOn(d0).kvk || pausedOn(d0).capitol) && 'is-paused',
          d0 === state.day && 'is-selected',
        ]
          .filter(Boolean)
          .join(' ');
        const label = `${dateText(d0, { weekday: 'long', day: 'numeric', month: 'long' })}${list.length ? ` · ${tn('calendar.events_count', list.length)}` : ''}`;
        return { classes, list, label };
      };

      let html;
      if (state.view === 'cycle') {
        if (state.day === null || state.day < cycle0 || state.day >= cycle0 + 4 * WEEK)
          state.day = today0;
        const head = [...Array(7)]
          .map((_, i) => `<span>${esc(dateText(cycle0 + i * DAY, { weekday: 'short' }))}</span>`)
          .join('');
        const rows = [0, 1, 2, 3]
          .map((w) => {
            const w0 = cycle0 + w * WEEK;
            const cells = [...Array(7)]
              .map((_, i) => {
                const d0 = w0 + i * DAY;
                const c = dayCell(d0, 'cy-day');
                return `<button type="button" class="${c.classes}" data-day="${d0}" aria-label="${esc(c.label)}"${d0 === state.day ? ' aria-current="date"' : ''}>
                  <span class="cy-num">${gt(d0).getUTCDate()}</span><span class="cal-dots">${dots(c.list)}</span></button>`;
              })
              .join('');
            const current = thisWeek0 === w0;
            const pausedRow = heldWeek(w0) || frozenWeek(w0);
            return `<div class="cy-row${current ? ' is-current' : ''}${pausedRow ? ' is-paused' : ''}">
              <div class="cy-week"><b>${heldIc(w0)}${esc(shortName(w0))}</b>${kingHtml(w0, true)}</div>
              <div class="cy-cells">${cells}</div></div>`;
          })
          .join('');
        // A pause in this cycle: named beside the dates; one with no end date gets a row
        // after the cycle saying it goes on (owner, 2026-12-13)
        const cycleEnd = cycle0 + 4 * WEEK;
        const inCycle = pauses.find((p) => {
          const ends = [p.kvk?.endMs, p.capitol?.endMs].filter((x) => x !== undefined);
          const end = ends.includes(null) ? Infinity : Math.max(...ends);
          return p.startMs < cycleEnd && end > cycle0;
        });
        let pauseNote = '';
        let untilRow = '';
        if (inCycle) {
          const ends = [inCycle.kvk?.endMs, inCycle.capitol?.endMs].filter((x) => x !== undefined);
          const open = ends.includes(null);
          pauseNote = `<span class="cal-range-pause">${ic('pause')}${esc(
            open
              ? t('calendar.pause_cycle_open', { name: inCycle.name })
              : t('calendar.pause_cycle_until', {
                  name: inCycle.name,
                  date: dateText(Math.max(...ends), {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  }),
                }),
          )}</span>`;
          const goesOn = pausedOn(cycleEnd);
          if (goesOn.kvk?.kvk.endMs === null || goesOn.capitol?.capitol.endMs === null) {
            const c = goesOn.capitol?.capitol;
            const after = c
              ? c.king
                ? window.th('calendar.pause_stays_king', { who: allyTag(c.king, c.color) })
                : esc(t('calendar.badge_no_king'))
              : esc(t('calendar.pause_keeps_rotating'));
            untilRow = `<div class="cy-row is-paused cy-until-row">
              <div class="cy-week"><b>${goesOn.kvk ? ic('pause') : ''}${esc(t('calendar.pause_next'))}</b></div>
              <div class="cy-until">… ${esc(t('calendar.pause_until_notice'))} <span>· ${after}</span></div></div>`;
          }
        }
        html = `<div class="cal-range"><b>${esc(t('calendar.this_cycle'))}</b><span>${esc(dateText(cycle0, { day: 'numeric', month: 'short' }))} – ${esc(dateText(cycle0 + 27 * DAY, { day: 'numeric', month: 'short' }))}</span>${pauseNote}</div>
          <div class="cy-grid"><div class="cy-head"><span></span><div class="cy-cells">${head}</div></div>${rows}${untilRow}</div>
          ${SPLIT}<div class="ag">${dayBlock(state.day)}</div>`;
      } else {
        // Just switched from the cycle view: the week of the day picked there, if it's one the
        // week view shows (last, this or next week); else this week
        if (state.fromCycle) {
          state.fromCycle = false;
          const off = state.day === null ? 0 : Math.floor((state.day - thisWeek0) / WEEK);
          state.week = off >= -1 && off <= 1 ? off : 0;
          if (off < -1 || off > 1) state.day = null;
        }
        const w0 = thisWeek0 + state.week * WEEK;
        // The day listed: the one picked in this week, else today (when it's in this week),
        // else the weekday picked before (moving between weeks keeps it), else Monday
        if (state.day === null || state.day < w0 || state.day >= w0 + WEEK) {
          const weekday = state.weekday ?? 0;
          state.day =
            today0 >= w0 && today0 < w0 + WEEK
              ? today0
              : w0 + Math.max(0, Math.min(6, weekday)) * DAY;
        }
        state.weekday = Math.round((state.day - w0) / DAY);
        const days = [...Array(7)].map((_, i) => w0 + i * DAY);
        const label = t(
          ['calendar.last_week', 'calendar.this_week', 'calendar.next_week'][state.week + 1],
        );
        // "Aujourd'hui" and the like are wider than a phone's day box: those languages
        // keep the weekday, and the box's colour marks today
        const todayWord = t('calendar.day_today');
        const dayName = (d0) =>
          d0 === today0 && todayWord.length <= 6 ? todayWord : dateText(d0, { weekday: 'short' });
        const strip = days
          .map((d0) => {
            const c = dayCell(d0, 'wk-day');
            return `<button type="button" class="${c.classes}" data-day="${d0}" aria-label="${esc(c.label)}">
              <span class="wk-name">${esc(dayName(d0))}</span>
              <span class="wk-num">${gt(d0).getUTCDate()}</span><span class="cal-dots">${dots(c.list)}</span>
              <span class="wk-count">${c.list.length || ''}</span></button>`;
          })
          .join('');
        html = `<div class="wk-nav">
            <button type="button" class="wk-arrow" data-week-step="-1" ${state.week <= -1 ? 'disabled' : ''} aria-label="${esc(t('calendar.prev_week'))}">‹</button>
            <div class="wk-label"><b>${esc(label)}</b>
              <span>${heldIc(w0)}${esc(weekName(w0))} · ${esc(dateText(w0, { day: 'numeric', month: 'short' }))} – ${esc(dateText(w0 + 6 * DAY, { day: 'numeric', month: 'short' }))}</span>
              ${kingHtml(w0, false)}</div>
            <button type="button" class="wk-arrow" data-week-step="1" ${state.week >= 1 ? 'disabled' : ''} aria-label="${esc(t('calendar.next_week_aria'))}">›</button>
          </div>
          <div class="wk-strip">${strip}</div>
          ${SPLIT}<div class="ag">${dayBlock(state.day)}</div>`;
      }
      const [top, list] = html.split(SPLIT);
      topEl.innerHTML = top;
      listEl.innerHTML = list;
      // Leaders' bar and panel (kept, not redrawn): shown to leaders; the panel (scope,
      // the form) only while "Edit events" is on
      manageEl.hidden = !opts.canManage?.();
      const toggle = manageEl.querySelector('.ag-edit-toggle');
      toggle.setAttribute('aria-pressed', String(state.editing));
      manageEl.querySelector('.ag-add-event').disabled = !state.editing;
      if (opts.managePanel) opts.managePanel.style.display = state.editing ? '' : 'none';
    }

    // Redraw each minute: the "Now" line, the countdowns, what is past
    const timer = setInterval(() => {
      if (!container.isConnected) clearInterval(timer);
      else draw();
    }, 60000);

    return {
      /** events: as /api/calendar sends them, already translated (title, description). */
      render(events, status) {
        state.status = status;
        state.events = (events || [])
          .map((e) => {
            const s = new Date(e.start).getTime();
            const end = new Date(e.end || e.start).getTime();
            return {
              ...e,
              title: shownTitle(e),
              s,
              e: Number.isFinite(end) ? end : s,
              kind: kindOf(e),
              type: typeOf(e),
            };
          })
          .filter((e) => Number.isFinite(e.s))
          .sort((a, b) => a.s - b.s);
        fillTypes();
        draw();
      },
    };
  }

  window.CalendarViews = { create, kindOf, eventTypes, typeOf };
})();
