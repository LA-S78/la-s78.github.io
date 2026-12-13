/**
 * js/map-seasons.js - the Steward tools page's "Season 2 map" card (owner, 2026-12-13).
 *
 * Season 2's map comes to servers oldest first, so a Steward sets one number: the newest
 * server on Season 2. Every server with that number or lower is drawn on Season 2's map (our
 * own, and players' servers on the migration tool's map); newer servers stay on Season 1.
 * The server keeps it (api/_map_seasons.js, through /api/dashboard?steward=map-seasons |
 * map-seasons-save).
 *
 *   MapSeasons.mount(el, { ask })   ask(query) -> fetch Response (the page's own helper)
 *
 * Strings: the page's `map_seasons` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`map_seasons.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const lang = document.documentElement.lang || undefined;
  const when = (v) =>
    v
      ? new Date(v).toLocaleString(lang, {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';

  function mount(el, { ask }) {
    let data = null; // { season2_newest, server, ours, by, at }
    let busy = false;
    let error = '';

    function render() {
      if (!data) {
        el.innerHTML = `<h2>${ic('map')}${esc(L('title'))}</h2><p class="sub-text">${esc(error || L('loading'))}</p>`;
        return;
      }
      const n = data.season2_newest;
      const now = n ? L(n === 1 ? 'now_one' : 'now_range', { n }) : L('now_none');
      const ours = L(data.ours === 2 ? 'ours_s2' : 'ours_s1', { server: data.server });
      el.innerHTML = `
        <h2>${ic('map')}${esc(L('title'))}</h2>
        <p class="sub-text">${esc(L('help'))}</p>
        <p class="ms-now"><strong>${esc(now)}</strong> ${esc(ours)}</p>
        ${data.by ? `<p class="sub-text"><small>${esc(L('set_by', { name: data.by, when: when(data.at) }))}</small></p>` : ''}
        <form class="ms-form">
          <label for="ms-newest">${esc(L('newest'))}</label>
          <div class="ms-row">
            <input id="ms-newest" type="text" inputmode="numeric" maxlength="5" autocomplete="off" value="${esc(n ?? '')}" placeholder="${esc(L('newest_placeholder'))}">
            <button type="submit" class="btn btn-primary"${busy ? ' disabled' : ''}>${esc(L('save'))}</button>
          </div>
          <p class="sub-text"><small>${esc(L('newest_help'))}</small></p>
          ${error ? `<p class="status-banner error">${ic('cross', 'bad')}${esc(error)}</p>` : ''}
        </form>`;
      el.querySelector('.ms-form').addEventListener('submit', (e) => {
        e.preventDefault();
        save(el.querySelector('#ms-newest').value.trim());
      });
    }

    async function load() {
      try {
        const r = await ask('steward=map-seasons');
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        data = out;
        error = '';
      } catch (err) {
        error = err.message;
      }
      render();
    }

    async function save(value) {
      if (busy || !data) return;
      // Our own server changing maps changes the map everyone sees: ask first
      const n = value === '' ? null : Number(value);
      const oursNext = n && Number.isInteger(n) && data.server <= n ? 2 : 1;
      if (/^\d{1,5}$/.test(value) || value === '') {
        if (oursNext !== data.ours) {
          const ok = await window.siteDialog.confirm(
            L(oursNext === 2 ? 'confirm_s2' : 'confirm_s1', { server: data.server }),
            { ok: L('save') },
          );
          if (!ok) return;
        }
      }
      busy = true;
      error = '';
      render();
      try {
        const r = await ask(`steward=map-seasons-save&newest=${encodeURIComponent(value)}`);
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        data = out;
      } catch (err) {
        error = err.message;
      }
      busy = false;
      render();
    }

    render();
    load();
    return { reload: load };
  }

  window.MapSeasons = { mount };
})();
