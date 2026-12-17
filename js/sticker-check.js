/**
 * js/sticker-check.js - the Steward tools page's "Sticker art" card (owner, 2026-12-17: "a
 * table of stickers. 1 character's sticker on each row, with each row containing raw,
 * regular, shiny … to see which stickers are complete, which need shinies"; in "a contained
 * box of ~10 at a time that scrolls" rather than stretching the page).
 *
 * One row per Keep the Lantern Lit sticker, with its three pictures:
 *   Raw      images/lantern/stickers/shiny/<id>-base.webp  the sticker without its effects
 *   Regular  images/lantern/stickers/<id>.webp             the picture players see
 *   Shiny    images/lantern/stickers/shiny/<id>-shiny.webp the animated Shiny
 * A sticker is complete with all three. Raw and Shiny come together (a sticker's Shiny is made
 * from its raw layer and an effects layer), so most stickers either have both or neither.
 * What's there is read from the game's own sticker list (/api/dashboard?lantern: `image`,
 * `shinyFx`), and a picture that doesn't load shows as missing too.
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
  const FILTERS = ['all', 'complete', 'needs_shiny', 'missing'];

  /** The three pictures of a sticker, and whether each should be there. */
  const pictures = (s) => [
    { kind: 'raw', src: `${DIR}shiny/${s.id}-base.webp`, there: Boolean(s.shinyFx) },
    { kind: 'regular', src: `${DIR}${s.id}.webp`, there: s.image !== false },
    { kind: 'shiny', src: `${DIR}shiny/${s.id}-shiny.webp`, there: Boolean(s.shinyFx) },
  ];
  /** complete | needs_shiny (has its picture, no Shiny) | missing (no picture yet) */
  const stateOf = (s) => (s.image === false ? 'missing' : s.shinyFx ? 'complete' : 'needs_shiny');
  const groupOf = (s) =>
    s.guest === 'extras' ? '🎲' : s.guest === 'afar' ? '🌍' : `[${s.guest || 'WLO'}]`;

  function mount(el, { ask }) {
    let stickers = null;
    let error = '';
    let filter = 'all';
    let query = '';

    const cell = (p, name) =>
      p.there
        ? `<a class="sc-pic" href="${esc(p.src)}" target="_blank" rel="noopener" title="${esc(L(`col_${p.kind}`))}: ${esc(name)}"><img src="${esc(p.src)}" alt="" loading="lazy" decoding="async"></a>`
        : `<span class="sc-pic is-missing" title="${esc(L('missing_pic'))}">${ic('minus')}</span>`;

    function rows() {
      const q = query.trim().toLowerCase();
      const shown = stickers.filter(
        (s) =>
          (filter === 'all' || stateOf(s) === filter) &&
          (!q || s.name.toLowerCase().includes(q) || s.id.includes(q)),
      );
      if (!shown.length) return `<tr><td colspan="5" class="sc-none">${esc(L('none'))}</td></tr>`;
      return shown
        .map((s) => {
          const state = stateOf(s);
          const tone = state === 'complete' ? 'ok' : state === 'missing' ? 'bad' : 'warn';
          const icon = state === 'complete' ? 'check' : state === 'missing' ? 'cross' : 'sparkles';
          return `<tr data-id="${esc(s.id)}" class="is-${state}">
            <th scope="row"><span class="sc-name">${esc(s.name)}</span>
              <span class="sc-meta">${esc(groupOf(s))} · ${esc(L(`rarity_${s.rarity}`))}</span></th>
            ${pictures(s)
              .map((p) => `<td>${cell(p, s.name)}</td>`)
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
      const n = (state) => stickers.filter((s) => stateOf(s) === state).length;
      const counts = {
        all: stickers.length,
        complete: n('complete'),
        needs_shiny: n('needs_shiny'),
        missing: n('missing'),
      };
      el.innerHTML = `
        <h3>${ic('image')}${esc(L('title'))}</h3>
        <p class="st-small">${esc(L('help'))}</p>
        <div class="sc-tools">
          <div class="sc-filters" role="group" aria-label="${esc(L('filter'))}">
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
        const r = await ask('lantern');
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        stickers = (out.stickers || [])
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
      } catch (err) {
        error = L('failed', { error: err.message });
      }
      render();
    }

    render();
    load();
    return { reload: load };
  }

  window.StickerCheck = { mount, stateOf };
})();
