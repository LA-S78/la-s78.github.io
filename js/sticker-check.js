/**
 * js/sticker-check.js - the Steward tools page's "Sticker art" card (owner, 2026-12-17: "a
 * table of stickers. 1 character's sticker on each row, with each row containing raw,
 * regular, shiny … to see which stickers are complete, which need shinies"; in "a contained
 * box of ~10 at a time that scrolls" rather than stretching the page).
 *
 * One row per Keep the Lantern Lit sticker, with its three pictures:
 *   Raw      images/lantern/stickers/raw/<id>.webp         the original picture the sticker was
 *            made from, as it was sent (owner, 2026-12-17: "the original image used for the
 *            sticker, before any modifications"), only re-saved as webp
 *   Regular  images/lantern/stickers/<id>.webp             the picture players see
 *   Shiny    images/lantern/stickers/shiny/<id>-shiny.webp the animated Shiny
 * A sticker is complete with all three. What's there is read from the game's own sticker list
 * (/api/dashboard?lantern=1: `image`, `shinyFx`, `raw`), and a picture that doesn't load shows
 * with a warning.
 *
 * A toggle switches to the achievements (owner, 2026-12-19: "a way to see them on the stewards
 * tool? Maybe an achievements toggle?"): the same table from the game's `achievements`, their
 * pictures in images/lantern/achievements/ (raw/ for the originals), and the Shiny for those
 * that have one to buy (shiny/<id>-shiny.webp).
 *
 *   StickerCheck.mount(el, { ask })   ask(query) -> fetch Response (the page's own helper)
 *
 * Strings: the page's `sticker_check` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`sticker_check.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const DIR = '/images/lantern/stickers/';
  const ACH_DIR = '/images/lantern/achievements/';
  const FILTERS = ['all', 'complete', 'needs_raw', 'needs_shiny', 'missing', 'tool'];
  const VIEWS = ['stickers', 'achievements'];

  /** The three pictures of a sticker, and whether each should be there. */
  const pictures = (s) =>
    s.achieve
      ? [
          { kind: 'raw', src: `${ACH_DIR}raw/${s.id}.webp`, there: true },
          { kind: 'regular', src: `${ACH_DIR}${s.id}.webp`, there: true },
          // A Shiny to buy, for some (owner, 2026-12-19): its animated picture
          s.shinyFx
            ? { kind: 'shiny', src: `${ACH_DIR}shiny/${s.id}-shiny.webp`, there: true }
            : { kind: 'shiny', none: true },
        ]
      : [
          { kind: 'raw', src: `${DIR}raw/${s.id}.webp`, there: s.raw !== false },
          { kind: 'regular', src: `${DIR}${s.id}.webp`, there: s.image !== false },
          // The animated Shiny; until there is one, its Shiny base if it has one (a still picture
          // of its own for Shiny copies, sent from the Sticker editor)
          s.shinyFx || !s.shinyBase
            ? { kind: 'shiny', src: `${DIR}shiny/${s.id}-shiny.webp`, there: Boolean(s.shinyFx) }
            : { kind: 'shiny', src: `${DIR}shiny/${s.id}-base.webp?v=${s.shinyBase}`, there: true },
          // Alt art (not counted in a sticker's state: most have none)
          { kind: 'alt', src: `${DIR}alt/${s.id}.webp`, there: Boolean(s.alt) },
        ];
  const needsRaw = (s) => s.raw === false;
  const needsShiny = (s) => s.image !== false && !s.shinyFx;
  /** missing (no picture yet) | complete | needs_raw | needs_shiny | needs_both */
  const stateOf = (s) =>
    s.achieve
      ? 'complete'
      : s.image === false
        ? 'missing'
        : needsRaw(s) && needsShiny(s)
          ? 'needs_both'
          : needsRaw(s)
            ? 'needs_raw'
            : needsShiny(s)
              ? 'needs_shiny'
              : 'complete';
  /** Whether a sticker shows under a filter (a sticker needing both shows under each). */
  const inFilter = (s, f) =>
    f === 'all' ||
    (f === 'tool'
      ? Boolean(s.tool)
      : f === 'needs_raw'
        ? needsRaw(s)
        : f === 'needs_shiny'
          ? needsShiny(s)
          : stateOf(s) === f);
  const groupOf = (s) =>
    s.achieve
      ? s.earned
        ? L('ach_earned')
        : L('ach_level', { level: s.level })
      : s.guest === 'heroes'
        ? '🦸'
        : /^era\d$/.test(s.guest || '')
          ? `⏳${s.guest.slice(3)}`
          : s.guest === 'fire'
            ? '🔥'
            : s.guest === 'extras'
              ? '🎲'
              : s.guest === 'afar'
                ? '🌍'
                : `[${s.guest || 'WLO'}]`;

  /** Whether the Sticker editor is on this tab to take an edit (not for the test Steward). */
  function canEdit(s) {
    if (s.achieve || s.image === false) return false;
    const card = document.getElementById('st-sticker-new');
    return Boolean(card && !card.hidden && window.StickerNew);
  }

  /**
   * Undo last edit, once a sticker has been edited, under its name (owner, 2026-12-19). Edit
   * itself is the sticker's picture (owner, 2026-12-23: "clicking the alt art opens the editor
   * for it… the same for the regular stickers to remove the need for an edit button"): see
   * `cell`. The Sticker editor on the same tab does the work (`sticker-edit` / `sticker-undo` /
   * `sticker-alt` events).
   */
  function editButtons(s) {
    if (!canEdit(s) || !s.edited) return '';
    return `<span class="sc-edit">
      <button type="button" class="btn btn-secondary sc-edit-btn" data-undo="${esc(s.id)}" title="${esc(L('undo_hint'))}">${ic('undo')}<span>${esc(L('undo'))}</span></button></span>`;
  }

  function mount(el, { ask, pass }) {
    let stickers = null;
    let achievements = [];
    let view = 'stickers';
    let error = '';
    let filter = 'all';
    let query = '';
    // "Work out rarities now" (owner, 2026-12-23: here, not in the game's Test panel)
    let rarityNote = { text: '', tone: 'ok' };
    let rarityBusy = false;

    // A picture that opens the Sticker editor: the regular one (to remake it), the alt (to
    // remake or replace it), or the empty alt (to add one); a small badge says so
    const editCell = (attr, s, label, hint, inner, cls = '') =>
      `<button type="button" class="sc-pic sc-pic-btn${cls}" ${attr}="${esc(s.id)}" title="${esc(hint)}" aria-label="${esc(label)}: ${esc(s.name)}">${inner}<span class="sc-pic-badge" aria-hidden="true">${ic(cls ? 'plus' : 'pencil')}</span></button>`;
    const img = (src) => `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">`;
    const cell = (p, s) =>
      p.none
        ? `<span class="sc-pic is-none" title="${esc(L(p.kind === 'alt' ? 'no_alt' : 'no_shiny_ach'))}">—</span>`
        : p.there && p.kind === 'regular' && canEdit(s)
          ? editCell('data-edit', s, L('edit'), L('edit_hint'), img(p.src))
          : p.there && p.kind === 'alt' && canEdit(s)
            ? editCell('data-altedit', s, L('alt_edit'), L('alt_edit_hint'), img(p.src))
            : p.kind === 'alt' && !p.there
              ? canEdit(s)
                ? editCell('data-alt', s, L('alt_add'), L('alt_add_hint'), '', ' is-add')
                : `<span class="sc-pic is-none" title="${esc(L('no_alt'))}">—</span>`
              : p.kind === 'shiny' && !s.achieve && !s.shinyFx && canEdit(s)
                ? // A Shiny base: added (the empty box) or replaced (its picture)
                  p.there
                  ? editCell('data-shiny', s, L('shiny_edit'), L('shiny_edit_hint'), img(p.src))
                  : editCell('data-shiny', s, L('shiny_add'), L('shiny_add_hint'), '', ' is-add')
                : p.there
                  ? `<a class="sc-pic" href="${esc(p.src)}" target="_blank" rel="noopener" title="${esc(L(`col_${p.kind}`))}: ${esc(s.name)}">${img(p.src)}</a>`
                  : `<span class="sc-pic is-missing" title="${esc(L('missing_pic'))}">${ic('minus')}</span>`;

    function rows() {
      const q = query.trim().toLowerCase();
      const list = view === 'achievements' ? achievements : stickers;
      const shown = list.filter(
        (s) => inFilter(s, filter) && (!q || s.name.toLowerCase().includes(q) || s.id.includes(q)),
      );
      if (!shown.length) return `<tr><td colspan="6" class="sc-none">${esc(L('none'))}</td></tr>`;
      return shown
        .map((s) => {
          const state = stateOf(s);
          const tone = state === 'complete' ? 'ok' : state === 'missing' ? 'bad' : 'warn';
          const icon =
            { complete: 'check', missing: 'cross', needs_shiny: 'sparkles' }[state] || 'warning';
          return `<tr data-id="${esc(s.id)}" class="is-${state}">
            <th scope="row"><span class="sc-name">${esc(s.name)}</span>${editButtons(s)}${s.tool ? `<span class="sc-tool" title="${esc(L('tool_hint_editor'))}">${esc(L('tool_badge'))}</span>` : ''}
              <span class="sc-meta">${esc(groupOf(s))}${s.achieve ? '' : ` · ${esc(L(`rarity_${s.rarity}`))}`}</span></th>
            ${pictures(s)
              .map((p) => `<td>${cell(p, s)}</td>`)
              .join('')}
            <td><span class="sc-state is-${tone}">${ic(icon, tone)}<span class="sc-state-text">${esc(L(`state_${state}`))}</span></span></td>
          </tr>`;
        })
        .join('');
    }

    function render() {
      if (!stickers) {
        el.innerHTML = `<h3>${ic('image')}${esc(L('title'))}</h3><p class="st-small">${esc(error || L('loading'))}</p>`;
        return;
      }
      const list = view === 'achievements' ? achievements : stickers;
      const counts = Object.fromEntries(
        FILTERS.map((f) => [f, list.filter((s) => inFilter(s, f)).length]),
      );
      const sizes = { stickers: stickers.length, achievements: achievements.length };
      el.innerHTML = `
        <h3>${ic('image')}${esc(L('title'))}</h3>
        <p class="st-small">${esc(L('help_pictures'))}</p>
        <div class="segmented-control sc-views" role="group" aria-label="${esc(L('view_label'))}">
          ${VIEWS.map(
            (v) =>
              `<button type="button" class="toggle-btn sc-view${v === view ? ' active' : ''}" data-view="${v}" aria-pressed="${v === view}">${esc(L(`view_${v}`))} <span class="sc-count">${sizes[v]}</span></button>`,
          ).join('')}
        </div>
        ${
          pass
            ? `<div class="sc-rarity"${view === 'achievements' ? ' hidden' : ''}>
          <button type="button" class="btn btn-secondary sc-rarity-btn"${rarityBusy ? ' disabled' : ''} title="${esc(L('rarity_hint'))}">${ic('refresh')}<span>${esc(L('rarity_now'))}</span></button>
          <span class="sc-rarity-note is-${rarityNote.tone}" role="status">${esc(rarityNote.text)}</span>
        </div>`
            : ''
        }
        <div class="sc-tools">
          <div class="sc-filters" role="group" aria-label="${esc(L('filter'))}"${view === 'achievements' ? ' hidden' : ''}>
            ${FILTERS.map(
              (f) =>
                `<button type="button" class="btn btn-secondary sc-filter${f === filter ? ' is-on' : ''}" data-filter="${f}" aria-pressed="${f === filter}">${esc(L(`filter_${f}`))} <span class="sc-count">${counts[f]}</span></button>`,
            ).join('')}
          </div>
          <input type="search" class="sc-search" placeholder="${esc(L('search'))}" aria-label="${esc(L('search'))}" value="${esc(query)}">
        </div>
        <div class="sc-scroll" tabindex="0" aria-label="${esc(L('title'))}">
          <table class="sc-table">
            <thead><tr>
              <th scope="col">${esc(L('col_sticker'))}</th>
              <th scope="col">${esc(L('col_raw'))}</th>
              <th scope="col">${esc(L('col_regular'))}</th>
              <th scope="col">${esc(L('col_shiny'))}</th>
              ${view === 'achievements' ? '' : `<th scope="col">${esc(L('col_alt'))}</th>`}
              <th scope="col">${esc(L('col_state'))}</th>
            </tr></thead>
            <tbody>${rows()}</tbody>
          </table>
        </div>`;
      wire();
    }

    // A picture that doesn't load (a file missing from the site) shows as missing
    function watchPictures() {
      el.querySelectorAll('.sc-pic img').forEach((img) =>
        img.addEventListener(
          'error',
          () => {
            const a = img.closest('.sc-pic');
            a.outerHTML = `<span class="sc-pic is-missing is-broken" title="${esc(L('broken_pic'))}">${ic('warning', 'bad')}</span>`;
          },
          { once: true },
        ),
      );
    }

    function redrawRows() {
      el.querySelector('tbody').innerHTML = rows();
      el.querySelector('.sc-scroll').scrollTop = 0;
      watchPictures();
    }

    function wire() {
      el.querySelectorAll('.sc-view').forEach((b) =>
        b.addEventListener('click', () => {
          if (b.dataset.view === view) return;
          view = b.dataset.view;
          filter = 'all';
          render();
          el.querySelector(`.sc-view[data-view="${view}"]`)?.focus();
        }),
      );
      el.querySelectorAll('.sc-filter').forEach((b) =>
        b.addEventListener('click', () => {
          filter = b.dataset.filter;
          el.querySelectorAll('.sc-filter').forEach((x) => {
            x.classList.toggle('is-on', x === b);
            x.setAttribute('aria-pressed', String(x === b));
          });
          redrawRows();
        }),
      );
      el.querySelector('.sc-search').addEventListener('input', (e) => {
        query = e.target.value;
        redrawRows();
      });
      watchPictures();
    }

    async function load() {
      try {
        // `lantern` needs a value: the server reads an empty one as no game request at all
        const r = await ask('lantern=1');
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        if (!Array.isArray(out.stickers)) throw new Error(r.statusText || 'no sticker list');
        stickers = out.stickers
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
        // In the game's order (the level ones, then the earned titles')
        achievements = (out.achievements || []).map((a) => ({
          id: a.id,
          name: a.name,
          level: a.level,
          earned: Boolean(a.earned),
          shinyFx: Boolean(a.shinyFx),
          achieve: true,
        }));
      } catch (err) {
        error = L('failed', { error: err.message });
      }
      render();
    }

    async function workOutRarities() {
      if (rarityBusy) return;
      rarityBusy = true;
      rarityNote = { text: L('rarity_working'), tone: 'ok' };
      render();
      let note;
      try {
        const r = await fetch('/api/dashboard?lantern=1', {
          method: 'POST',
          headers: { Authorization: `Bearer ${pass()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'lantern-rarity' }),
        });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        const done = out.rarity;
        note = !done
          ? { text: L('rarity_none'), tone: 'bad' }
          : {
              text:
                L('rarity_done', { n: done.players }) +
                (done.unlinked?.length
                  ? ` ${L('rarity_unlinked', { names: done.unlinked.join(', ') })}`
                  : ''),
              tone: done.unlinked?.length ? 'warn' : 'ok',
            };
      } catch (err) {
        note = { text: L('failed', { error: err.message }), tone: 'bad' };
      }
      rarityBusy = false;
      rarityNote = note;
      await load(); // (the list's rarities, as they are now)
    }

    // Edit and Undo last edit: handed to New stickers (Undo pressed twice: it can't be taken back
    // here, only by rejecting it there)
    el.addEventListener('click', (e) => {
      if (e.target.closest('.sc-rarity-btn')) return void workOutRarities();
      const btn = e.target.closest(
        'button[data-edit], button[data-undo], button[data-alt], button[data-altedit], button[data-shiny]',
      );
      if (!btn) return;
      const s = (stickers || []).find(
        (x) =>
          x.id ===
          (btn.dataset.edit ||
            btn.dataset.undo ||
            btn.dataset.alt ||
            btn.dataset.altedit ||
            btn.dataset.shiny),
      );
      if (!s) return;
      if (btn.dataset.altedit) {
        // The alt's picture remade (or replaced), by the Sticker editor's edit
        document.dispatchEvent(
          new CustomEvent('sticker-edit', {
            detail: { id: s.id, name: s.name, raw: true, alt: true },
          }),
        );
        return;
      }
      if (btn.dataset.alt || btn.dataset.shiny) {
        document.dispatchEvent(
          new CustomEvent('sticker-alt', {
            detail: {
              id: s.id,
              name: s.name,
              rank: s.rank,
              rarity: s.rarity,
              guest: s.guest,
              // (a Shiny base: made and sent like alt art, kept as the Shiny's picture)
              shiny: Boolean(btn.dataset.shiny),
            },
          }),
        );
        return;
      }
      if (btn.dataset.edit) {
        document.dispatchEvent(
          new CustomEvent('sticker-edit', {
            detail: { id: s.id, name: s.name, raw: s.raw !== false, shinyFx: Boolean(s.shinyFx) },
          }),
        );
        return;
      }
      if (!btn.classList.contains('is-sure')) {
        el.querySelectorAll('.sc-edit-btn.is-sure').forEach((b) => b.classList.remove('is-sure'));
        btn.classList.add('is-sure');
        btn.querySelector('span').textContent = L('undo_sure');
        return;
      }
      btn.classList.remove('is-sure');
      btn.querySelector('span').textContent = L('undo');
      document.dispatchEvent(
        new CustomEvent('sticker-undo', { detail: { id: s.id, name: s.name } }),
      );
    });

    render();
    load();
    return { reload: load };
  }

  window.StickerCheck = { mount, stateOf, inFilter };
})();
