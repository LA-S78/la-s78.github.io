/**
 * js/migration.js - the server migration tool (owner request, 2026-12-04).
 *
 * Two tables of players, Applications and Blacklist, each read from a Google Sheet the
 * Stewards keep, with every player's game details from the Last Asylum Tracker beside the
 * sheet's own columns. The server does the reading and keeps the rows (api/_migration.js).
 *
 *   MigrationTool.mount(el, { post, get })   the Steward page's tool: link a sheet (the sheet
 *                                            picker, js/sheet-list.js), arrange the columns,
 *                                            refresh, search and sort
 *   MigrationTool.card(el, tables)           the dashboard's read-only card, for officers of
 *                                            an alliance a table is shared with
 *   MigrationTool.table(rows, columns)       a table's markup (read only)
 *
 * Strings: the page's `migration` and `sheet_list` sections (_data/<lang>/tools.yml).
 * Styles: _css/portal/74-migration.css.
 */
(function () {
  const L = (key, vars) => t(`migration.${key}`, vars);
  const LN = (key, n, vars) => tn(`migration.${key}`, n, { count: count(n), ...vars });
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const lang = document.documentElement.lang || undefined;
  const TABLES = ['applications', 'blacklist'];
  const FIELDS = [
    'id',
    'sheetName',
    'alliance',
    'server',
    'power',
    'kills',
    'level',
    'mightRank',
    'killsRank',
    'heroesRank',
    'history',
    'firstSeen',
    'vip',
    'online',
    'lastSeen',
    'position',
    'shield',
    'language',
  ];

  // ---- Showing values ----

  const count = (n) => (Number.isFinite(n) ? n.toLocaleString(lang) : '');
  const might = (n) => {
    if (!Number.isFinite(n) || !n) return '';
    if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
    return count(n);
  };
  const day = (v) =>
    v
      ? new Date(v).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })
      : '';
  const when = (v) =>
    v
      ? new Date(v).toLocaleString(lang, {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  /** A number in a sheet cell ("15,000,000", "15M", "45%"), for sorting; null if none. */
  function sheetNumber(v) {
    const m = /^\s*(-?[\d,.]+)\s*([kmb%]?)\s*$/i.exec(String(v ?? ''));
    if (!m) return null;
    const n = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(n)) return null;
    return n * ({ k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()] || 1);
  }

  // ---- The sheet's name against the game's ----

  // Characters that show as nothing (or a blank) but aren't spaces: often in game names
  const INVISIBLE =
    /[\u00AD\u115F\u1160\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u3164\uFEFF\uFFA0]/g;
  /** A name as it reads: no case, accents, spaces, symbols or invisible characters (as
   *  js/name-check.js foldName, plus the invisible ones). */
  const fold = (v) =>
    String(v || '')
      .replace(INVISIBLE, '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  /** null: the same; 'close': the same but for case, spaces, symbols or hidden characters;
   *  'other': a different name (including look-alike letters from another alphabet). */
  function nameDiff(a, b) {
    if (a.trim() === b.trim()) return null;
    return fold(a) && fold(a) === fold(b) ? 'close' : 'other';
  }
  /** Just the symbol (owner, 2026-12-04: an explanation was too long); a short label for
   *  screen readers and a mouse pointer. */
  function diffMark(kind) {
    const label = esc(L(kind === 'close' ? 'mark_close' : 'mark_other'));
    return ` <span class="mg-diff is-${kind}" role="img" title="${label}" aria-label="${label}">${kind === 'close' ? '≈' : '≠'}</span>`;
  }

  /** A column's title: a tracker detail's name, or the sheet's own heading. */
  const columnTitle = (key) => (key.startsWith('g:') ? L(`f_${key.slice(2)}`) : key.slice(2));

  /** One cell: { html, sort } (sort: a number, a string, or null for "nothing"). */
  function cell(row, key) {
    if (key.startsWith('x:')) {
      const v = row.sheet?.[key.slice(2)];
      if (v === undefined || v === '') return { html: '', sort: null };
      const n = sheetNumber(v);
      return { html: esc(v), sort: n ?? String(v).toLowerCase() };
    }
    const p = row.p;
    const f = key.slice(2);
    if (f === 'id')
      return row.id
        ? { html: esc(row.id), sort: Number(row.id) || row.id }
        : { html: '', sort: null };
    if (f === 'sheetName') {
      // Always the sheet's name (owner, 2026-12-04), marked when it isn't the game name
      if (!row.name) return { html: '', sort: null };
      const diff = p?.name ? nameDiff(row.name, p.name) : null;
      return {
        html: `${esc(row.name)}${diff ? diffMark(diff) : ''}`,
        sort: row.name.toLowerCase(),
      };
    }
    if (!p) return { html: '', sort: null };
    switch (f) {
      case 'alliance':
        return p.tag
          ? {
              html: `<strong>[${esc(p.tag)}]</strong> <small>${esc(p.allianceName || '')}</small>`,
              sort: p.tag.toLowerCase(),
            }
          : { html: `<small>${esc(L('no_alliance'))}</small>`, sort: '' };
      case 'server':
        return { html: esc(p.server ?? ''), sort: p.server ?? null };
      case 'power':
        return { html: esc(might(p.power)), sort: p.power || null };
      case 'kills':
        return { html: esc(count(p.kills)), sort: p.kills ?? null };
      case 'level':
      case 'vip':
        return { html: esc(p[f] ?? ''), sort: p[f] ?? null };
      case 'mightRank':
      case 'killsRank':
      case 'heroesRank': {
        const r = p.ranks?.[f.replace('Rank', '')];
        return { html: r ? `#${esc(r)}` : '', sort: r || null };
      }
      case 'history': {
        const h = (p.history || []).slice(1, 4); // the first is who they are now
        return {
          html: h
            .map(
              (x) =>
                `<span class="mg-was">${esc(x.name)}${x.tag ? ` <small>[${esc(x.tag)}]</small>` : ''}</span>`,
            )
            .join(''),
          sort: h.length || null,
        };
      }
      case 'firstSeen':
      case 'lastSeen':
        return { html: esc(day(p[f])), sort: p[f] ? Date.parse(p[f]) : null };
      case 'online':
        return p.online
          ? { html: `${ic('dot', 'ok')}<small>${esc(L('online'))}</small>`, sort: 1 }
          : { html: '', sort: 0 };
      case 'position':
        return Number.isFinite(p.x)
          ? { html: esc(`${p.x}, ${p.y}`), sort: p.x * 10000 + p.y }
          : { html: '', sort: null };
      case 'shield':
        return p.shielded ? { html: ic('shield'), sort: 1 } : { html: '', sort: 0 };
      case 'language':
        return { html: esc(p.language || ''), sort: p.language || null };
      default:
        return { html: '', sort: null };
    }
  }

  /**
   * Coordinates open the map of the player's server (owner request, 2026-12-04): a button
   * that asks first (js/map-members.js draws it). The player is named by their ID, or, for
   * officers who aren't shown IDs, by the row's place in the table (`i`: the server's order).
   */
  function positionCell(row, i) {
    const p = row.p;
    if (!p || !Number.isFinite(p.x)) return '';
    const ref = row.id ? `id=${encodeURIComponent(row.id)}` : `row=${i}`;
    return `<button type="button" class="mg-pos" data-ref="${esc(ref)}" data-name="${esc(p.name || row.name || '')}" data-server="${esc(p.server ?? '')}" data-x="${esc(p.x)}" data-y="${esc(p.y)}" title="${esc(L('map_open'))}">${ic('map')}<span>${esc(`${p.x}, ${p.y}`)}</span></button>`;
  }

  /** Coordinates pressed: ask, then the map page with the player (js/map-members.js). */
  async function openOnMap(b) {
    const tb = b.closest('[data-table]')?.dataset.table;
    if (!tb) return;
    const d = b.dataset;
    const vars = { name: d.name, x: d.x, y: d.y, server: d.server };
    const text = `${L(d.server ? 'map_confirm' : 'map_confirm_unknown', vars)}\n\n${L('map_confirm_note')}`;
    const ok = await window.siteDialog.confirm(text, {
      title: L('map_title'),
      icon: 'map',
      ok: L('map_ok'),
    });
    if (!ok) return;
    if (shown.d) leaveFull(true);
    const home = document.documentElement.lang || 'en';
    window.location.href = `/${home}/map/?mig=${encodeURIComponent(tb)}&${d.ref}${d.server ? `&server=${encodeURIComponent(d.server)}` : ''}`;
  }

  /** No ID in the sheet (officers may not be sent the ID itself: `noId` says so). */
  const noId = (row) => (row.noId !== undefined ? row.noId : !row.id);

  /**
   * The first column: picture and game name (the sheet's name when the game's isn't known),
   * and a short warning when the row has no details. The ID and the sheet's name are columns
   * of their own (owner, 2026-12-04: room for the rest).
   */
  function playerCell(row) {
    const p = row.p;
    const name = p?.name || row.name || '?';
    // Not lazy: a picture loading late in the sticky column wasn't always drawn on phones
    const pic = window.PlayerPortrait
      ? window.PlayerPortrait.portrait({ name, avatar: p?.avatar, frame: p?.frame }, 'sm').replace(
          / loading="lazy"/g,
          '',
        )
      : '';
    let note = '';
    if (noId(row))
      note = `<small class="mg-warn">${ic('warning', 'warn')}${esc(L('warn_no_id'))}</small>`;
    else if (row.err === 'not_found')
      note = `<small class="mg-warn">${ic('warning', 'warn')}${esc(L('warn_not_found'))}</small>`;
    else if (!p) note = `<small class="mg-muted">${esc(L('not_read'))}</small>`;
    return `<div class="mg-player">${pic}<span><strong>${esc(name)}</strong>${note}</span></div>`;
  }

  /**
   * A table's markup (read only): the player first, then `columns` ([{ key }]) in order.
   * `sort`: { key, dir } (key 'name' for the player); `filter`: text to search for.
   */
  function table(rows, columns, { sort = null, filter = '' } = {}) {
    const q = filter.trim().toLowerCase();
    let list = rows.map((r, i) => ({ r, i }));
    if (q) {
      list = list.filter(({ r }) =>
        [r.name, r.id, r.p?.name, r.p?.tag, ...Object.values(r.sheet || {})]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      );
    }
    if (sort) {
      const val = ({ r }) =>
        sort.key === 'name' ? (r.p?.name || r.name || '').toLowerCase() : cell(r, sort.key).sort;
      list.sort((a, b) => {
        const x = val(a);
        const y = val(b);
        // Empty cells always last
        if (x === null || x === '') return y === null || y === '' ? a.i - b.i : 1;
        if (y === null || y === '') return -1;
        const c =
          typeof x === 'number' && typeof y === 'number'
            ? x - y
            : String(x).localeCompare(String(y), lang);
        return (sort.dir === 'desc' ? -c : c) || a.i - b.i;
      });
    }
    const arrow = (key) =>
      sort && sort.key === key
        ? `<span class="mg-arrow" aria-hidden="true">${sort.dir === 'desc' ? '▼' : '▲'}</span>`
        : '';
    const aria = (key) =>
      sort && sort.key === key
        ? ` aria-sort="${sort.dir === 'desc' ? 'descending' : 'ascending'}"`
        : '';
    const head = [
      { key: 'name', title: L('player') },
      ...columns.map((c) => ({ key: c.key, title: columnTitle(c.key) })),
    ]
      .map(
        (c) =>
          `<th scope="col"${aria(c.key)}><button type="button" class="mg-sort" data-sort="${esc(c.key)}">${esc(c.title)}${arrow(c.key)}</button></th>`,
      )
      .join('');
    const body = list.length
      ? list
          .map(
            ({ r, i }) =>
              `<tr${r.err === 'not_found' || noId(r) ? ' class="is-unknown"' : ''}><th scope="row">${playerCell(r)}</th>${columns
                .map(
                  (c) =>
                    `<td>${c.key === 'g:position' ? positionCell(r, i) : cell(r, c.key).html}</td>`,
                )
                .join('')}</tr>`,
          )
          .join('')
      : `<tr><td colspan="${columns.length + 1}" class="mg-empty">${esc(q ? L('none_match') : L('no_rows'))}</td></tr>`;
    return `<div class="mg-scroll"><table class="mg-grid"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  /** Sorting by a header: first press best first for numbers (desc), A→Z for names; again flips. */
  function nextSort(sort, key, rows) {
    if (sort && sort.key === key) return { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' };
    const sample =
      key === 'name'
        ? null
        : rows.map((r) => cell(r, key).sort).find((v) => v !== null && v !== '');
    const numeric = typeof sample === 'number';
    const lowFirst = /Rank$/.test(key) || key === 'g:firstSeen';
    return { key, dir: numeric && !lowFirst ? 'desc' : 'asc' };
  }

  // ---- Fullscreen (owner, 2026-12-04): one table fills the screen, on either page ----

  // The <details class="mg-table"> shown fullscreen. Kept on the window: the listeners below
  // are wired once, by the first load of this script, and each later load (a page change
  // without a reload) had its own copy (2026-12-24: a table drawn again after a second visit
  // lost its fullscreen, with the page still locked behind it)
  const shown = (window.__mgFullShown ||= { d: null });
  const fullButton = (on) => {
    const label = esc(L(on ? 'fullscreen_exit' : 'fullscreen'));
    return `<button type="button" class="dash-icon-btn mg-full-btn" aria-pressed="${on}" title="${label}" aria-label="${label}">${ic(on ? 'minimize' : 'maximize')}</button>`;
  };
  /** Shows `d` fullscreen (the classes only: also used when the table is drawn again). */
  function markFull(d) {
    shown.d = d;
    d.open = true;
    d.classList.add('is-full');
    document.body.classList.add('mg-full-open');
    const b = d.querySelector('.mg-full-btn');
    if (b) b.outerHTML = fullButton(true);
  }
  function showFull(d) {
    if (shown.d) leaveFull();
    markFull(d);
    history.pushState({ ...(history.state || {}), mgFull: true }, '');
    if (d.requestFullscreen && !document.fullscreenElement) d.requestFullscreen().catch(() => {});
    d.querySelector('.mg-full-btn')?.focus();
  }
  /** `fromBack`: Back closed it (its history step is already gone). */
  function leaveFull(fromBack = false) {
    const d = shown.d;
    if (!d) return;
    shown.d = null;
    d.classList.remove('is-full');
    document.body.classList.remove('mg-full-open');
    const b = d.querySelector('.mg-full-btn');
    if (b) b.outerHTML = fullButton(false);
    if (document.fullscreenElement && document.exitFullscreen)
      document.exitFullscreen().catch(() => {});
    if (!fromBack && history.state?.mgFull) history.back();
    if (d.isConnected) {
      d.scrollIntoView({ block: 'nearest' });
      d.querySelector('.mg-full-btn')?.focus();
    }
  }
  // Once for the page, however often this script is loaded (page changes without a reload)
  if (!window.__mgFullWired) {
    window.__mgFullWired = true;
    document.addEventListener('click', (e) => {
      const pos = e.target.closest('.mg-pos');
      if (pos && pos.closest('.mg-grid')) return openOnMap(pos);
      const b = e.target.closest('.mg-full-btn');
      if (b) {
        const d = b.closest('details.mg-table');
        if (d) return shown.d === d ? leaveFull() : showFull(d);
      }
      // No folding a table away while it fills the screen
      if (shown.d && e.target.closest('summary') && e.target.closest('details') === shown.d)
        e.preventDefault();
    });
    window.addEventListener('popstate', () => leaveFull(true));
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && shown.d) leaveFull();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && shown.d) leaveFull();
    });
  }

  // ---- The dashboard's card (officers of an alliance a table is shared with; read only) ----

  const cardState = new WeakMap();
  // Which of the card's tables are closed, kept on this device like the Steward page's
  // (owner report, 2026-12-04: they opened again on every visit)
  const CARD_FOLD_KEY = 'dash-migration-open';
  function cardOpen() {
    try {
      return JSON.parse(localStorage.getItem(CARD_FOLD_KEY) || '{}') || {};
    } catch {
      return {};
    }
  }

  /**
   * Draws the shared tables into `el` (the card's body): [{ table, columns, rows, sheetAt }]
   * from api/_migration.js migrationForAlliance(). Search and sort are kept between draws.
   */
  function card(el, tables) {
    let st = cardState.get(el);
    if (!st) {
      st = { view: {}, tables: [] };
      cardState.set(el, st);
      el.addEventListener('input', (e) => {
        const s = e.target.closest('.mg-search');
        if (!s) return;
        const tb = s.closest('[data-table]').dataset.table;
        st.view[tb].filter = s.value;
        drawCardRows(el, st, tb);
      });
      // 'toggle' doesn't bubble: caught on the way down
      el.addEventListener(
        'toggle',
        (e) => {
          const d = e.target;
          if (!d.matches?.('details.mg-table[data-table]')) return;
          const open = cardOpen();
          open[d.dataset.table] = d.open;
          try {
            localStorage.setItem(CARD_FOLD_KEY, JSON.stringify(open));
          } catch {
            /* private mode: not remembered */
          }
        },
        true,
      );
      el.addEventListener('click', (e) => {
        const b = e.target.closest('.mg-sort');
        if (!b) return;
        const tb = b.closest('[data-table]').dataset.table;
        const d = st.tables.find((x) => x.table === tb);
        st.view[tb].sort = nextSort(st.view[tb].sort, b.dataset.sort, d.rows);
        drawCardRows(el, st, tb);
      });
    }
    st.tables = tables;
    // Drawn again while one is fullscreen (new data): the new one stays fullscreen
    const wasFull = shown.d && el.contains(shown.d) ? shown.d.dataset.table : null;
    tables.forEach((d) => (st.view[d.table] = st.view[d.table] || { sort: null, filter: '' }));
    const open = cardOpen();
    el.innerHTML = tables
      .map((d) => {
        const v = st.view[d.table];
        // Shown fullscreen: open whatever was remembered
        const shut = open[d.table] === false && wasFull !== d.table;
        return `<details class="mg-table" data-table="${esc(d.table)}"${shut ? '' : ' open'}>
          <summary class="mg-table-head"><span class="mg-table-title">${esc(L(`table_${d.table}`))}</span><small class="mg-count">${esc(LN('players', d.rows.length))}</small><span class="mg-chev" aria-hidden="true">${ic('chevron')}</span></summary>
          <div class="mg-bar"><input type="search" class="mg-search" placeholder="${esc(L('search'))}" aria-label="${esc(L('search'))}" value="${esc(v.filter)}">${fullButton(false)}</div>
          <p class="dash-muted dash-small mg-status">${esc(L('card_read', { when: when(d.sheetAt) || '—' }))}</p>
          <div class="mg-rows">${table(d.rows, d.columns, v)}</div>
        </details>`;
      })
      .join('');
    if (wasFull) {
      const d = el.querySelector(`details[data-table="${CSS.escape(wasFull)}"]`);
      if (d) markFull(d);
      else leaveFull();
    }
  }
  function drawCardRows(el, st, tb) {
    const d = st.tables.find((x) => x.table === tb);
    const box = el.querySelector(`[data-table="${CSS.escape(tb)}"] .mg-rows`);
    if (d && box) box.innerHTML = table(d.rows, d.columns, st.view[tb]);
  }

  // ---- The Steward page's tool ----

  /** Who a table is shared with, in words. */
  function shareText(share, alliances) {
    if (share?.mode === 'all') return L('shared_all');
    if (share?.mode === 'one') {
      const a = (alliances || []).find((x) => x.id === share.alliance);
      return L('shared_one', { alliance: a ? `[${a.tag}]` : '?' });
    }
    return L('shared_none');
  }

  function mount(el, { post, get }) {
    const FOLD_KEY = 'st-migration-open';
    let open = {};
    try {
      open = JSON.parse(localStorage.getItem(FOLD_KEY) || '{}') || {};
    } catch {
      open = {};
    }
    const keepOpen = () => {
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify(open));
      } catch {
        /* private mode: folds aren't remembered */
      }
    };
    let data = null;
    const view = {}; // per table: { sort, filter, settings, picker, draft, busy, note }
    TABLES.forEach(
      (tb) => (view[tb] = { sort: null, filter: '', settings: false, draft: null, note: '' }),
    );

    el.innerHTML = `
      <details class="mg-tool" data-fold="tool"${open.tool === false ? '' : ' open'}>
        <summary class="mg-tool-head"><h3>${ic('users')}${esc(L('title'))}</h3><span class="mg-chev" aria-hidden="true">${ic('chevron')}</span></summary>
        <p class="sub-text">${esc(L('intro'))}</p>
        <p class="st-small mg-usage"></p>
        ${TABLES.map(
          (tb) => `<details class="mg-table" data-fold="${tb}"${open[tb] === false ? '' : ' open'}>
            <summary class="mg-table-head"><span class="mg-table-title">${esc(L(`table_${tb}`))}</span><small class="mg-count"></small><span class="mg-chev" aria-hidden="true">${ic('chevron')}</span></summary>
            <div class="mg-body" data-table="${tb}"><p class="sub-text">${esc(L('loading'))}</p></div>
          </details>`,
        ).join('')}
      </details>`;
    el.querySelectorAll('details[data-fold]').forEach((d) =>
      d.addEventListener('toggle', () => {
        open[d.dataset.fold] = d.open;
        keepOpen();
      }),
    );
    const bodyOf = (tb) => el.querySelector(`.mg-body[data-table="${tb}"]`);

    async function load() {
      try {
        data = await get();
      } catch (err) {
        TABLES.forEach(
          (tb) =>
            (bodyOf(tb).innerHTML =
              `<p class="st-small">${ic('cross', 'bad')}${esc(err.message)}</p>`),
        );
        return;
      }
      el.querySelector('.mg-usage').textContent = data.tracker
        ? L('usage', { used: count(data.usage.used), max: count(data.usage.max) })
        : L('no_tracker');
      TABLES.forEach(render);
    }

    function render(tb) {
      const d = data.tables[tb];
      const v = view[tb];
      const body = bodyOf(tb);
      const countEl = el.querySelector(`.mg-table[data-fold="${tb}"] .mg-count`);
      countEl.textContent = d.link ? LN('players', d.rows.length) : L('not_linked');
      if (!d.link) {
        body.innerHTML = `<p class="sub-text">${esc(L('link_intro', { max: data.limits.rows }))}</p><div class="mg-picker"></div>`;
        mountPicker(tb, body.querySelector('.mg-picker'));
        return;
      }
      const r = d.refresh;
      const refreshText = r.running
        ? L('refresh_running')
        : !r.left
          ? L('refresh_none_left')
          : r.nextAt
            ? L('refresh_at', { time: when(r.nextAt) })
            : LN('refresh_left', r.left);
      const lastRead = d.rows.reduce((m, x) => (x.at && x.at > m ? x.at : m), '');
      body.innerHTML = `
        <div class="mg-bar">
          <input type="search" class="mg-search" placeholder="${esc(L('search'))}" aria-label="${esc(L('search'))}" value="${esc(v.filter)}">
          <button type="button" class="btn btn-secondary mg-refresh"${!data.tracker || !r.left || r.nextAt || v.busy ? ' disabled' : ''}>${ic('refresh')}${esc(L('refresh'))}</button>
          <button type="button" class="btn btn-secondary mg-settings-btn" aria-expanded="${v.settings}">${ic('pencil')}${esc(L('settings'))}</button>
          ${fullButton(shown.d === body.closest('details'))}
        </div>
        <p class="st-small mg-status">${esc(
          L('status', {
            tab: d.link.tab || '?',
            range: d.link.range,
            sheet: when(d.sheetAt) || '—',
            players: when(lastRead) || '—',
          }),
        )} · ${esc(refreshText)}</p>
        <p class="st-small mg-shared">${ic(d.share?.mode && d.share.mode !== 'none' ? 'users' : 'lock')}${esc(shareText(d.share, data.alliances))}</p>
        ${d.sheetError ? `<p class="st-small mg-error">${ic('warning', 'warn')}${esc(L('sheet_error', { error: d.sheetError }))}</p>` : ''}
        ${v.note ? `<p class="st-small mg-note" aria-live="polite">${esc(v.note)}</p>` : '<p class="st-small mg-note" aria-live="polite"></p>'}
        <div class="mg-settings"${v.settings ? '' : ' hidden'}></div>
        <div class="mg-rows">${table(d.rows, d.columns, v)}</div>`;
      if (v.settings) settings(tb);
    }

    // Only the rows redraw while typing, so the search box keeps its place
    const drawRows = (tb) => {
      const d = data.tables[tb];
      bodyOf(tb).querySelector('.mg-rows').innerHTML = table(d.rows, d.columns, view[tb]);
    };
    const note = (tb, text) => {
      view[tb].note = text || '';
      const n = bodyOf(tb).querySelector('.mg-note');
      if (n) n.textContent = view[tb].note;
    };

    function mountPicker(tb, box) {
      const link = data.tables[tb].link;
      window.SheetList.mount(box, {
        roles: ['name', 'id'],
        extras: data.limits.extras,
        url: link ? link.url : '',
        link,
        ask: (action, extra) => {
          if (action === 'sheet-tabs')
            return post({ action: 'migration-tabs', source: { kind: 'sheet', url: extra.url } });
          if (action === 'sheet-grid')
            return post({
              action: 'migration-grid',
              source: { kind: 'sheet', url: extra.url, gid: extra.gid },
            });
          return post({ action: 'migration-link', table: tb, link: extra.link });
        },
        onLinked: async (out) => {
          view[tb].settings = false;
          view[tb].draft = null;
          await load();
          // The players never looked up yet: asked now, not counted as a refresh
          if (out && out.missing) runRefresh(tb, 'fill');
        },
      });
    }

    /** A refresh, carried on while players are left (each request works about 15 s). */
    async function runRefresh(tb, mode) {
      const v = view[tb];
      v.busy = true;
      bodyOf(tb).querySelector('.mg-refresh')?.setAttribute('disabled', '');
      note(tb, L('looking_up'));
      try {
        let out = await post({ action: 'migration-refresh', table: tb, mode });
        for (let n = 0; out.pending > 0 && n < 30; n++) {
          note(tb, LN('looking_up_left', out.pending));
          out = await post({
            action: 'migration-refresh',
            table: tb,
            mode: mode === 'fill' ? 'fill' : 'carry',
          });
        }
        note(tb, out.pending ? LN('looking_up_stopped', out.pending) : L('looked_up'));
      } catch (err) {
        note(tb, err.message);
      }
      v.busy = false;
      await load();
    }

    // ---- Settings: the sheet and the columns ----

    function settings(tb) {
      const d = data.tables[tb];
      const v = view[tb];
      if (!v.draft) v.draft = d.columns.map((c) => ({ ...c }));
      if (!v.share) v.share = { mode: 'none', ...(d.share || {}) };
      const box = bodyOf(tb).querySelector('.mg-settings');
      const shown = new Set(v.draft.map((c) => c.key));
      const all = [
        ...FIELDS.map((f) => `g:${f}`),
        ...(d.link.extraHeads || []).map((h) => `x:${h}`),
      ];
      const hidden = all.filter((k) => !shown.has(k));
      const changed = JSON.stringify(v.draft) !== JSON.stringify(d.columns);
      box.innerHTML = `
        <section class="mg-set">
          <h4>${esc(L('sheet_title'))}</h4>
          <p class="st-small">${esc(L('sheet_now', { tab: d.link.tab || '?', range: d.link.range, by: d.link.by || '—', when: day(d.link.at) }))}</p>
          <div class="mg-set-actions">
            <button type="button" class="btn btn-secondary mg-change">${ic('table')}${esc(L('sheet_change'))}</button>
            <button type="button" class="btn btn-secondary mg-unlink">${ic('cross')}${esc(L('sheet_unlink'))}</button>
          </div>
          <div class="mg-picker" hidden></div>
        </section>
        <section class="mg-set">
          <h4>${esc(L('columns_title'))}</h4>
          <p class="st-small">${esc(L('columns_help'))}</p>
          <ol class="mg-cols">
            <li class="is-fixed"><span class="mg-col-name">${esc(L('player'))}</span><small>${esc(L('always_first'))}</small></li>
            ${v.draft
              .map(
                (c, i) => `<li data-i="${i}">
                  <span class="mg-col-name">${esc(columnTitle(c.key))}${c.key.startsWith('x:') ? ` <small>${esc(L('from_sheet'))}</small>` : ''}</span>
                  <label class="mg-officers" title="${esc(L('officers_help'))}"><input type="checkbox" class="mg-off"${c.officers ? ' checked' : ''}> ${esc(L('officers'))}</label>
                  <span class="mg-col-moves">
                    <button type="button" class="dash-icon-btn mg-up" aria-label="${esc(L('move_up'))}"${i === 0 ? ' disabled' : ''}>▲</button>
                    <button type="button" class="dash-icon-btn mg-down" aria-label="${esc(L('move_down'))}"${i === v.draft.length - 1 ? ' disabled' : ''}>▼</button>
                    <button type="button" class="dash-icon-btn mg-remove" aria-label="${esc(L('remove'))}">${ic('cross')}</button>
                  </span>
                </li>`,
              )
              .join('')}
          </ol>
          ${
            hidden.length
              ? `<label class="mg-add">${esc(L('add_column'))}
                  <select class="mg-add-select" data-site-select aria-label="${esc(L('add_pick'))}"><option value="">${esc(L('add_pick'))}</option>${hidden
                    .map(
                      (k) =>
                        `<option value="${esc(k)}">${esc(columnTitle(k))}${k.startsWith('x:') ? ` (${esc(L('from_sheet'))})` : ''}</option>`,
                    )
                    .join('')}</select></label>`
              : ''
          }
          <div class="mg-set-actions">
            <button type="button" class="btn btn-primary mg-save"${changed ? '' : ' disabled'}>${ic('save')}${esc(L('save_columns'))}</button>
            <button type="button" class="btn btn-secondary mg-undo"${changed ? '' : ' disabled'}>${esc(L('undo_columns'))}</button>
          </div>
        </section>
        ${shareSection(tb)}`;
      window.SiteSelect?.enhanceAll?.(box);
    }

    /** Sharing (owner, 2026-12-04): no one, one alliance or every alliance, per table. */
    function shareSection(tb) {
      const d = data.tables[tb];
      const sh = view[tb].share;
      const alliances = data.alliances || [];
      const changed =
        sh.mode !== (d.share?.mode || 'none') ||
        (sh.mode === 'one' && sh.alliance !== d.share?.alliance);
      const ready = sh.mode !== 'one' || Boolean(sh.alliance);
      const radio = (mode) =>
        `<label class="mg-share-opt"><input type="radio" name="mg-share-${tb}" value="${mode}"${sh.mode === mode ? ' checked' : ''}> ${esc(L(`share_${mode}`))}</label>`;
      return `<section class="mg-set mg-share">
          <h4>${esc(L('share_title'))}</h4>
          <p class="st-small">${esc(L('share_help'))}</p>
          <div class="mg-share-opts" role="radiogroup" aria-label="${esc(L('share_title'))}">
            ${radio('none')}
            <span class="mg-share-one">${radio('one')}
              <select class="mg-share-alliance" data-site-select aria-label="${esc(L('share_pick'))}"${sh.mode === 'one' ? '' : ' disabled'}>
                <option value="">${esc(L('share_pick'))}</option>
                ${alliances.map((a) => `<option value="${esc(a.id)}"${sh.alliance === a.id ? ' selected' : ''}>[${esc(a.tag)}] ${esc(a.name)}</option>`).join('')}
              </select>
            </span>
            ${radio('all')}
          </div>
          <div class="mg-set-actions">
            <button type="button" class="btn btn-primary mg-share-save"${changed && ready ? '' : ' disabled'}>${ic('save')}${esc(L('share_save'))}</button>
          </div>
        </section>`;
    }

    // ---- Events (one listener for the whole tool) ----

    el.addEventListener('input', (e) => {
      const s = e.target.closest('.mg-search');
      if (!s) return;
      const tb = s.closest('.mg-body').dataset.table;
      view[tb].filter = s.value;
      drawRows(tb);
    });

    el.addEventListener('change', (e) => {
      const body = e.target.closest('.mg-body');
      if (!body) return;
      const tb = body.dataset.table;
      const v = view[tb];
      if (e.target.name === `mg-share-${tb}` || e.target.classList.contains('mg-share-alliance')) {
        const box = body.querySelector('.mg-share');
        const mode = box.querySelector(`input[name="mg-share-${tb}"]:checked`)?.value || 'none';
        const alliance = box.querySelector('.mg-share-alliance').value;
        v.share = mode === 'one' ? { mode, alliance } : { mode };
        box.outerHTML = shareSection(tb);
        window.SiteSelect?.enhanceAll?.(body.querySelector('.mg-share'));
        return;
      }
      if (e.target.classList.contains('mg-off')) {
        v.draft[Number(e.target.closest('li').dataset.i)].officers = e.target.checked;
        settings(tb);
      } else if (e.target.classList.contains('mg-add-select') && e.target.value) {
        const key = e.target.value;
        v.draft.push({
          key,
          officers: key.startsWith('x:') || Boolean(data.fields[key.slice(2)]?.officers),
        });
        settings(tb);
      }
    });

    el.addEventListener('click', async (e) => {
      const body = e.target.closest('.mg-body');
      if (!body) return;
      const tb = body.dataset.table;
      const v = view[tb];
      const d = data.tables[tb];
      const btn = e.target.closest('button');
      if (!btn) return;

      if (btn.classList.contains('mg-sort')) {
        v.sort = nextSort(v.sort, btn.dataset.sort, d.rows);
        return drawRows(tb);
      }
      if (btn.classList.contains('mg-refresh')) return runRefresh(tb, 'refresh');
      if (btn.classList.contains('mg-settings-btn')) {
        v.settings = !v.settings;
        if (!v.settings) {
          v.draft = null;
          v.share = null;
        }
        return render(tb);
      }
      if (btn.classList.contains('mg-change')) {
        const box = body.querySelector('.mg-settings .mg-picker');
        box.hidden = !box.hidden;
        if (!box.hidden && !box.childElementCount) mountPicker(tb, box);
        return;
      }
      if (btn.classList.contains('mg-unlink')) {
        if (!confirm(L('unlink_confirm', { table: L(`table_${tb}`) }))) return;
        try {
          await post({ action: 'migration-unlink', table: tb });
          view[tb] = {
            sort: null,
            filter: '',
            settings: false,
            draft: null,
            share: null,
            note: '',
          };
          await load();
        } catch (err) {
          note(tb, err.message);
        }
        return;
      }
      const li = btn.closest('.mg-cols li[data-i]');
      if (li) {
        const i = Number(li.dataset.i);
        if (btn.classList.contains('mg-up') && i > 0)
          [v.draft[i - 1], v.draft[i]] = [v.draft[i], v.draft[i - 1]];
        if (btn.classList.contains('mg-down') && i < v.draft.length - 1)
          [v.draft[i + 1], v.draft[i]] = [v.draft[i], v.draft[i + 1]];
        if (btn.classList.contains('mg-remove')) v.draft.splice(i, 1);
        settings(tb);
        // Keep the focus on the moved column's button, for keyboard use
        const again = body.querySelector(
          `.mg-cols li[data-i="${btn.classList.contains('mg-up') ? i - 1 : btn.classList.contains('mg-down') ? i + 1 : i}"] .${[...btn.classList].find((c) => c.startsWith('mg-'))}`,
        );
        if (again && !again.disabled) again.focus();
        return;
      }
      if (btn.classList.contains('mg-undo')) {
        v.draft = null;
        return settings(tb);
      }
      if (btn.classList.contains('mg-share-save')) {
        btn.disabled = true;
        try {
          const out = await post({ action: 'migration-share', table: tb, share: v.share });
          d.share = out.share;
          v.share = null;
          note(tb, L('share_saved'));
          render(tb);
        } catch (err) {
          note(tb, err.message);
          btn.disabled = false;
        }
        return;
      }
      if (btn.classList.contains('mg-save')) {
        btn.disabled = true;
        try {
          const out = await post({ action: 'migration-columns', table: tb, columns: v.draft });
          d.columns = out.columns;
          v.draft = null;
          note(tb, L('columns_saved'));
          render(tb);
        } catch (err) {
          note(tb, err.message);
          btn.disabled = false;
        }
      }
    });

    load();
    return { reload: load };
  }

  window.MigrationTool = { mount, card, table, nextSort, columnTitle };
})();
