/**
 * js/crash-card.js - the Steward tools page's "Page crashes" card (owner, 2026-12-31): what broke
 * in the site's scripts on people's screens, on which page and in which browser, never whose
 * (js/crash-report.js sends it, api/_crashes.js keeps it), through /api/dashboard?crashes=1.
 *
 *   CrashCard.mount(el, { ask, pages })   ask(query) -> fetch Response (the page's own helper);
 *                                         pages: { '/lantern.html': its title, … }
 *
 * Strings: the page's `crash_card` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`crash_card.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const lang = () => document.documentElement.lang || 'en';
  const RANGES = [7, 31];
  const DAY_MS = 24 * 3600 * 1000;
  const BROWSERS = {
    chrome: 'Chrome',
    safari: 'Safari',
    firefox: 'Firefox',
    edge: 'Edge',
    samsung: 'Samsung Internet',
    opera: 'Opera',
    activity: 'Discord Activity',
  };
  const DEVICES = {
    iphone: 'iPhone',
    ipad: 'iPad',
    android: 'Android',
    windows: 'Windows',
    mac: 'Mac',
  };

  const num = (n) => Number(n || 0).toLocaleString(lang());
  const date = (at, options) => new Date(at).toLocaleString(lang(), options);
  const dayStart = (at) => new Date(at).setHours(0, 0, 0, 0);

  /** "12 minutes ago", "yesterday, 21:05", "Monday, 08:14" or "3 Dec, 08:14". */
  function when(at, now) {
    const ago = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' });
    const minutes = Math.floor((now - at) / 60000);
    if (minutes < 60) return ago.format(-Math.max(1, minutes), 'minute');
    const time = date(at, { hour: '2-digit', minute: '2-digit' });
    const days = Math.round((dayStart(now) - dayStart(at)) / DAY_MS);
    if (days < 2) return `${ago.format(-days, 'day')}, ${time}`;
    if (days < 7) return `${date(at, { weekday: 'long' })}, ${time}`;
    return `${date(at, { day: 'numeric', month: 'short' })}, ${time}`;
  }
  const langName = (code) => {
    try {
      return new Intl.DisplayNames([lang()], { type: 'language' }).of(code);
    } catch {
      return code;
    }
  };
  const placeName = (code) => {
    const [b, d] = code.split(':');
    const browser = BROWSERS[b] || L(b === 'inapp' ? 'browser_inapp' : 'browser_other');
    return L('browser_on', { browser, device: DEVICES[d] || L('device_other') });
  };

  /** Where it broke, a line each: "lantern.js, line 4211 (draw)". */
  const lines = (c) =>
    c.at.map((x) => `${x.file}, line ${x.line}${x.fn ? ` (${x.fn})` : ''}`).join('\n');
  const heading = (c) => (c.message ? `${c.name}: ${c.message}` : c.name);
  /** What to paste to Claude, in English whatever the page's language. */
  function forClaude(c) {
    const counted = (list) => list.map(([k, n]) => `${k} ${n}`).join(', ');
    return [
      'Page crash on the LA-S78 site (Steward Tools, Page crashes):',
      heading(c),
      lines(c),
      c.at[0].v ? `Version of ${c.at[0].file}: ${c.at[0].v}` : '',
      `Times: ${c.n}. First ${new Date(c.first).toISOString()}, last ${new Date(c.last).toISOString()}`,
      `Pages: ${counted(c.pages)}`,
      `Browsers: ${counted(c.where)}`,
      `Languages: ${counted(c.langs)}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  function bars(c, days) {
    const top = Math.max(4, ...c.each);
    const label = (day, i) => {
      if (days.length <= 7) return date(`${day}T12:00:00Z`, { weekday: 'short', timeZone: 'UTC' });
      return i % 10 === 0 ? date(`${day}T12:00:00Z`, { day: 'numeric', timeZone: 'UTC' }) : '';
    };
    const cells = c.each.map(
      (n, i) =>
        `<span><b>${n ? esc(num(n)) : ''}</b><i${n ? ` style="height:${Math.max(4, Math.round((n / top) * 44))}px"` : ''}></i><em>${esc(label(days[i], i))}</em></span>`,
    );
    return `<div class="cr-bars${days.length > 7 ? ' is-long' : ''}" style="--days:${days.length}">${cells.join('')}</div>`;
  }

  function mount(el, { ask, pages = {} }) {
    let data = null;
    let error = '';
    let range = 7;
    let loading = false;
    let copied = '';
    const open = new Set(); // the crashes opened, kept over a redraw
    const pageName = (p) => pages[p] || p;

    function row(c) {
      const listed = [
        ...(c.pages.length > 1 ? c.pages.map(([p, n]) => [pageName(p), n]) : []),
        ...c.where.map(([w, n]) => [placeName(w), n]),
      ].map(([what, n]) => L('counted', { what, n: num(n) }));
      listed.push(
        L('languages', { list: c.langs.map(([l, n]) => `${langName(l)} ${num(n)}`).join(', ') }),
        L('first', { when: when(c.first, data.now) }),
      );
      return `<li><details class="pt-player" data-id="${esc(c.id)}"${open.has(c.id) ? ' open' : ''}>
        <summary><span class="us-row"><span class="us-name">${esc(pageName(c.pages[0]?.[0] || ''))}</span>${c.isNew ? `<span class="us-badge us-watch">${esc(L('new'))}</span>` : ''}</span>
          <span class="pt-facts"><span>${esc(L('times', { n: num(c.n) }))}</span><span>${esc(L('last', { when: when(c.last, data.now) }))}</span></span></summary>
        <div class="pt-more cr-more">
          <h4 class="le-h">${esc(L('each_day'))}</h4>
          ${bars(c, data.days)}
          <h4 class="le-h">${esc(L('where'))}</h4>
          <ul class="st-small">${listed.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          <h4 class="le-h">${esc(L('for_claude'))}</h4>
          <pre class="cr-what">${esc(`${heading(c)}\n${lines(c)}`)}</pre>
          <div class="cr-buttons">
            <button type="button" class="btn btn-secondary cr-copy">${ic(copied === c.id ? 'check' : 'clipboard')}${esc(L(copied === c.id ? 'copied' : 'copy'))}</button>
            <button type="button" class="btn btn-secondary cr-fixed"${loading ? ' disabled' : ''}>${ic('check')}${esc(L('fixed'))}</button>
          </div>
        </div>
      </details></li>`;
    }

    function render() {
      const head = `<h3>${ic('warning')}${esc(L('title'))}</h3>`;
      if (!data) {
        el.innerHTML = `${head}<p class="st-small">${esc(error || L('loading'))}</p>`;
        return;
      }
      const off = loading ? ' disabled' : '';
      el.innerHTML = `
        ${head}
        <p class="st-small">${esc(L('help'))}</p>
        <div class="le-switch${data.on ? ' is-on' : ''}" role="status">
          <span>${ic(data.on ? 'play' : 'pause')}${esc(L(data.on ? 'state_on' : 'state_off', { days: data.keep }))}</span>
          <button type="button" class="btn btn-secondary cr-toggle"${off}>${esc(L(data.on ? 'pause' : 'resume'))}</button>
        </div>
        <div class="sc-tools">
          <div class="sc-filters" role="group" aria-label="${esc(L('range'))}">
            ${RANGES.map((r) => `<button type="button" class="btn btn-secondary sc-filter cr-range${r === range ? ' is-on' : ''}" data-range="${r}" aria-pressed="${r === range}"${off}>${esc(L('range_days', { n: r }))}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-secondary sc-filter cr-reload"${off}>${ic('refresh')}${esc(L('reload'))}</button>
        </div>
        ${error ? `<p class="st-small" role="alert">${esc(error)}</p>` : ''}
        ${data.list.length ? `<ul class="pt-list">${data.list.map(row).join('')}</ul>` : `<p class="st-small">${esc(L('none'))}</p>`}
        <p class="st-small">${esc(L('note'))}</p>`;
      const on = (what, fn) =>
        el.querySelectorAll(what).forEach((b) => b.addEventListener('click', () => fn(b)));
      const idOf = (b) => b.closest('[data-id]').dataset.id;
      on('.cr-toggle', () => load(`&set=${data.on ? 'off' : 'on'}`));
      on('.cr-reload', () => load());
      on('.cr-fixed', (b) => load(`&fixed=${idOf(b)}`));
      on('.cr-range', (b) => {
        range = Number(b.dataset.range);
        load();
      });
      on('.cr-copy', async (b) => {
        const id = idOf(b);
        try {
          await navigator.clipboard.writeText(forClaude(data.list.find((c) => c.id === id)));
        } catch {
          // Not allowed to copy: marked, to copy by hand
          window.getSelection().selectAllChildren(b.closest('.pt-more').querySelector('.cr-what'));
          return;
        }
        copied = id;
        render();
      });
      el.querySelectorAll('.pt-player').forEach((d) =>
        d.addEventListener('toggle', () => (d.open ? open.add(idOf(d)) : open.delete(idOf(d)))),
      );
    }

    let asked = 0; // only the latest answer is shown
    async function load(change = '') {
      const mine = ++asked;
      loading = true;
      copied = '';
      if (data) render();
      try {
        const r = await ask(`crashes=1&days=${range}${change}`);
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        if (!Array.isArray(out.list)) throw new Error(r.statusText || 'no data');
        if (mine !== asked) return;
        data = out;
        error = '';
      } catch (err) {
        if (mine !== asked) return;
        error = L('failed', { error: err.message });
      }
      loading = false;
      render();
    }

    render();
    load();
    return { reload: load };
  }

  window.CrashCard = { mount };
})();
