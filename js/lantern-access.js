/**
 * js/lantern-access.js - the Steward tools page's "Who may play" card (owner, 2026-12-20: "a
 * website tool for assigning which roles on the WLO server can use the website's game client").
 * Keep the Lantern Lit on the website and in the Discord Activity: every WLO member (a switch,
 * on by default), plus anyone holding one of the roles ticked here on WLO's Discord server.
 * Stewards always may. Discord's own game message isn't affected.
 * (api/_lantern_access.js, through /api/dashboard?lantern=access, Stewards only.)
 *
 *   LanternAccess.mount(el, { ask, pass })   ask(query) -> fetch Response (GET);
 *                                            pass() -> the login pass (for the POST)
 *
 * Strings: the page's `lantern_access` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`lantern_access.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const hex = (n) => (n ? `#${Number(n).toString(16).padStart(6, '0')}` : '');

  function mount(el, { ask, pass }) {
    let data = null; // { access: { roles, everyoneWlo, by, at }, roles: [...] | { error } }
    let error = '';
    let busy = false;
    let note = ''; // after a save
    // What was ticked when Save was pressed: shown until it's saved or the list is loaded again
    // (2026-12-24: a save that failed drew the saved choice again, and the ticks were lost)
    let draft = null;

    /** What the form holds now (only roles the server listed, plus ones saved before). */
    function chosen() {
      return {
        everyoneWlo: el.querySelector('.la-everyone input')?.checked !== false,
        roles: [...el.querySelectorAll('.la-role input:checked')].map((i) => i.value),
      };
    }

    function roleRows() {
      const listed = Array.isArray(data.roles) ? data.roles : [];
      const saved = new Set((draft || data.access).roles);
      // Roles chosen before that Discord no longer lists (deleted, or Discord didn't answer)
      const missing = data.access.roles
        .filter((id) => !listed.some((r) => r.id === id))
        .map((id) => ({ id, name: L('role_unknown', { id }), color: 0, gone: true }));
      return [...listed, ...missing]
        .map(
          (r) => `<li class="la-role${r.gone ? ' is-gone' : ''}">
            <label class="site-switch"><input type="checkbox" role="switch" value="${esc(r.id)}"${saved.has(r.id) ? ' checked' : ''}${busy ? ' disabled' : ''}>
              <span class="la-dot" style="${r.color ? `background:${hex(r.color)}` : ''}" aria-hidden="true"></span>
              <span class="la-name">${esc(r.name)}</span></label>
          </li>`,
        )
        .join('');
    }

    function render() {
      const head = `<h3>${ic('users')}${esc(L('title'))}</h3>`;
      if (!data) {
        el.innerHTML = `${head}<p class="st-small">${esc(error || L('loading'))}</p>`;
        return;
      }
      const a = { ...data.access, ...(draft || {}) };
      const listError = Array.isArray(data.roles) ? '' : data.roles?.error || '';
      el.innerHTML = `
        ${head}
        <p class="st-small">${esc(L('help'))}</p>
        <div class="le-switch la-everyone-row${a.everyoneWlo ? ' is-on' : ''}">
          <label class="site-switch la-everyone"><input type="checkbox" role="switch"${a.everyoneWlo ? ' checked' : ''}${busy ? ' disabled' : ''}> ${esc(L('everyone'))}</label>
        </div>
        <p class="st-small">${esc(L('roles_help'))}</p>
        ${listError ? `<p class="st-small la-error" role="alert">${ic('warning', 'warn')}${esc(L('roles_failed', { error: listError }))}</p>` : ''}
        <ul class="la-roles">${roleRows()}</ul>
        <div class="la-actions">
          <button type="button" class="btn btn-primary la-save"${busy ? ' disabled' : ''}>${esc(L('save'))}</button>
          <button type="button" class="btn btn-secondary la-reload"${busy ? ' disabled' : ''}>${esc(L('reload'))}</button>
          <span class="st-small la-note" role="status">${esc(note)}</span>
        </div>
        ${a.at ? `<p class="st-small la-last">${esc(L('last', { by: a.by || '—', when: new Date(a.at).toLocaleString(document.documentElement.lang || 'en') }))}</p>` : ''}
        <p class="st-small">${esc(L('note'))}</p>`;
      el.querySelector('.la-save').addEventListener('click', save);
      el.querySelector('.la-reload').addEventListener('click', () => load());
      el.querySelector('.la-everyone input').addEventListener('change', (e) =>
        el.querySelector('.la-everyone-row').classList.toggle('is-on', e.target.checked),
      );
    }

    async function save() {
      const body = chosen();
      // Nobody but Stewards: ask first
      if (!body.everyoneWlo && !body.roles.length && !window.confirm(L('confirm_none'))) return;
      busy = true;
      note = '';
      draft = body;
      render();
      try {
        const r = await fetch('/api/dashboard', {
          method: 'POST',
          headers: { Authorization: `Bearer ${pass()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'lantern-access', ...body }),
        });
        const out = await r.json().catch(() => ({}));
        if (!r.ok || !out.access) throw new Error(out.error || r.statusText);
        data = out;
        draft = null;
        note = L('saved');
      } catch (err) {
        note = L('save_failed', { error: err.message });
      }
      busy = false;
      render();
    }

    async function load() {
      draft = null;
      busy = true;
      note = '';
      if (data) render();
      try {
        const r = await ask('lantern=access');
        const out = await r.json().catch(() => ({}));
        if (!r.ok || !out.access) throw new Error(out.error || r.statusText);
        data = out;
        error = '';
      } catch (err) {
        data = null;
        error = L('failed', { error: err.message });
      }
      busy = false;
      render();
    }

    render();
    load();
    return { reload: load };
  }

  window.LanternAccess = { mount };
})();
