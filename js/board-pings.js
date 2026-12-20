/**
 * js/board-pings.js - the Steward tools page's "Planning board pings" card (owner, 2026-12-14;
 * Season 2's map, step 6c).
 *
 * When an alliance's turn starts on the planning board, the bot pings the alliance's tag role
 * in one channel of the NAP Discord server, with a button that opens the board in the
 * Activity. A Steward chooses that channel here: the bot posts a short hello there first, so a
 * channel it can't post in is never saved. The server keeps it (api/_steward_tools.js,
 * /api/dashboard?steward=board-pings | board-pings-save; api/_board_pings.js sends the pings).
 *
 *   BoardPings.mount(el, { ask })   ask(query) -> fetch Response (the page's own helper)
 *
 * Strings: the page's `board_pings` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`board_pings.${key}`, vars);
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
    let data = null; // { channel, by, at, channels: [{ id, name, parent }], error }
    let busy = false;
    let error = '';
    let saved = false;

    function options() {
      const list = data.channels || [];
      const groups = [];
      for (const c of list) {
        const last = groups[groups.length - 1];
        if (last && last.parent === c.parent) last.items.push(c);
        else groups.push({ parent: c.parent, items: [c] });
      }
      const opt = (c) =>
        `<option value="${esc(c.id)}"${c.id === data.channel ? ' selected' : ''}>#${esc(c.name)}</option>`;
      // A saved channel Discord no longer lists (deleted, or hidden from the bot)
      const lost =
        data.channel && !list.some((c) => c.id === data.channel)
          ? `<option value="${esc(data.channel)}" selected>${esc(L('unknown_channel'))}</option>`
          : '';
      return `<option value=""${data.channel ? '' : ' selected'}>${esc(L('none'))}</option>${lost}${groups
        .map((g) =>
          g.parent
            ? `<optgroup label="${esc(g.parent)}">${g.items.map(opt).join('')}</optgroup>`
            : g.items.map(opt).join(''),
        )
        .join('')}`;
    }

    function render() {
      if (!data) {
        el.innerHTML = `<h3>${ic('bell')}${esc(L('title'))}</h3><p class="sub-text">${esc(error || L('loading'))}</p>`;
        return;
      }
      const current = (data.channels || []).find((c) => c.id === data.channel);
      const now = !data.channel
        ? L('now_none')
        : L('now_channel', { channel: current ? `#${current.name}` : L('unknown_channel') });
      el.innerHTML = `
        <h3>${ic('bell')}${esc(L('title'))}</h3>
        <p class="sub-text">${esc(L('help'))}</p>
        <p class="ms-now"><strong>${esc(now)}</strong></p>
        ${data.by ? `<p class="sub-text"><small>${esc(L('set_by', { name: data.by, when: when(data.at) }))}</small></p>` : ''}
        <form class="ms-form bp-form">
          <label for="bp-channel">${esc(L('channel'))}</label>
          <div class="ms-row">
            <select id="bp-channel" data-site-select${data.error ? ' disabled' : ''}>${options()}</select>
            <button type="submit" class="btn btn-primary"${busy || data.error ? ' disabled' : ''}>${esc(L('save'))}</button>
          </div>
          <p class="sub-text"><small>${esc(L('channel_help'))}</small></p>
          ${data.error ? `<p class="status-banner error">${ic('cross', 'bad')}${esc(L('no_channels'))}</p>` : ''}
          ${error ? `<p class="status-banner error">${ic('cross', 'bad')}${esc(error)}</p>` : ''}
          ${saved && !error ? `<p class="status-banner status-success" role="status">${ic('check', 'ok')}${esc(L(data.channel ? 'saved' : 'saved_none'))}</p>` : ''}
        </form>`;
      el.querySelector('.bp-form').addEventListener('submit', (e) => {
        e.preventDefault();
        save(el.querySelector('#bp-channel').value);
      });
    }

    async function load() {
      try {
        const r = await ask('steward=board-pings');
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        data = out;
        error = '';
      } catch (err) {
        error = err.message;
      }
      render();
    }

    async function save(channel) {
      if (busy || !data) return;
      busy = true;
      error = '';
      saved = false;
      render();
      try {
        const r = await ask(`steward=board-pings-save&channel=${encodeURIComponent(channel)}`);
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        data = { ...data, channel: out.channel, by: out.by, at: out.at };
        saved = true;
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

  window.BoardPings = { mount };
})();
