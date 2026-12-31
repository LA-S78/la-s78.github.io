/**
 * js/press-timing.js - the Steward tools page's "Press timing" card (owner, 2026-12-31: "Is there
 * a way to detect auto-clickers and/or macros?"). How quickly each player presses Claim once a
 * sticker shows, how much that varies, and when they play (api/_lantern_timing.js, through
 * /api/dashboard?lantern=timing, Stewards only). A sign to look closer, never proof.
 *
 *   PressTiming.mount(el, { ask })   ask(query) -> fetch Response (the page's own helper)
 *
 * Strings: the page's `press_timing` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`press_timing.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const lang = () => document.documentElement.lang || 'en';
  const RANGES = [7, 14];
  const END_MS = 2500; // the strip's right edge (slower presses stand there)

  const num = (n) => Number(n || 0).toLocaleString(lang());
  const secs = (ms) =>
    L('seconds', {
      n: (ms / 1000).toLocaleString(lang(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
  const thousandths = (ms) =>
    L('seconds', {
      n: (ms / 1000).toLocaleString(lang(), { minimumFractionDigits: 3, maximumFractionDigits: 3 }),
    });
  const hours = (ms) => L('hours', { n: Math.floor(ms / 3600000) });
  const dayName = (day) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(lang(), { weekday: 'short', timeZone: 'UTC' });
  const nameOf = (p) => (p.twin > 1 ? `${p.name} (${p.twin})` : p.name);
  const fact = (value, label) => `<span><b>${esc(value)}</b> ${esc(label)}</span>`;

  /** Every press as a dot, by how long it took. */
  function strip(p) {
    const dots = p.dots
      .map((ms) => `<i style="left:${Math.min(100, (ms / END_MS) * 100).toFixed(1)}%"></i>`)
      .join('');
    const axis = [0, 0.5, 1, 1.5, 2, 2.5].map((s) => `<span>${s.toLocaleString(lang())}</span>`);
    return `<div class="pt-strip" aria-hidden="true"><div>${dots}</div></div><div class="pt-axis" aria-hidden="true">${axis.join('')}</div>`;
  }

  /** What stands out, and what is worth knowing beside it. */
  function notes(p) {
    const out = [];
    if (p.signs.includes('even')) out.push(L('sign_even', { n: secs(p.varies) }));
    if (p.signs.includes('fast')) out.push(L('sign_fast', { n: secs(p.usual) }));
    if (p.signs.includes('nobreak')) out.push(L('sign_nobreak', { n: hours(p.away) }));
    if (p.signs.includes('steady')) out.push(L('sign_steady', { n: thousandths(p.how.evenly) }));
    if (p.signs.includes('script')) out.push(L('sign_script', { n: num(p.how.script) }));
    if (p.early != null) out.push(L('long_session', { early: secs(p.early), late: secs(p.late) }));
    out.push(L('fast_count', { n: num(p.fast), all: num(p.n) }));
    out.push(L('slowest', { n: secs(p.slowest) }));
    return out.map((x) => `<li>${esc(x)}</li>`).join('');
  }

  /** What their page said of how they pressed: the button's time on their screen, their clicks. */
  function how(p) {
    const h = p.how;
    const out = [];
    if (h) {
      out.push(L('how_seen', { n: secs(h.seen) }));
      if (h.rapid) {
        out.push(L('how_rapid', { n: num(h.rapid), all: num(h.n), each: secs(h.each) }));
        if (h.evenly != null) out.push(L('how_evenly', { n: thousandths(h.evenly) }));
      } else out.push(L('how_single'));
      if (h.key) out.push(L('how_key', { n: num(h.key) }));
      out.push(L(h.script ? 'how_script' : 'how_real', { n: num(h.script), all: num(h.n) }));
      if (h.untold) out.push(L('how_untold', { n: num(h.untold) }));
    } else if (p.places.some((x) => x.place === 'page')) out.push(L('how_none'));
    if (!out.length) return '';
    return `<h4 class="le-h">${esc(L('how_title'))}</h4><ul class="st-small">${out.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  }

  function hourRows(p) {
    return p.hours
      .map(({ day, on }) => {
        const n = [...on].filter((x) => x === '1').length;
        const cells = [...on].map((x) => `<i${x === '1' ? ' class="is-on"' : ''}></i>`).join('');
        return `<b>${esc(dayName(day))}</b><div class="pt-hours" role="img" aria-label="${esc(L('hours_of_day', { n }))}">${cells}</div>`;
      })
      .join('');
  }

  function row(p, i, open) {
    if (!p.enough)
      return `<li><div class="us-row"><span class="us-name">${esc(nameOf(p))}</span><span class="st-small">${esc(L('too_few', { n: num(p.n) }))}</span></div></li>`;
    const places = p.places
      .map((x) => fact(secs(x.usual), L(`place_${x.place}`, { n: num(x.n) })))
      .join('');
    return `<li><details class="pt-player" data-i="${i}"${open ? ' open' : ''}>
      <summary><span class="us-row"><span class="us-name">${esc(nameOf(p))}</span>${p.look ? `<span class="us-badge us-watch">${esc(L('look'))}</span>` : ''}</span>
        <span class="pt-facts">${fact(secs(p.usual), L('usual'))}${fact(`±${secs(p.varies)}`, L('varies'))}${p.away == null ? '' : fact(hours(p.away), L('break'))}</span>
        ${strip(p)}</summary>
      <div class="pt-more">
        <h4 class="le-h">${esc(L(p.look ? 'why' : 'details'))}</h4>
        <ul class="st-small">${notes(p)}</ul>
        ${how(p)}
        <h4 class="le-h">${esc(L('hours_title'))}</h4>
        <div class="pt-days">${hourRows(p)}<b></b><div class="pt-axis" aria-hidden="true"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div></div>
        <h4 class="le-h">${esc(L('places_title'))}</h4>
        <div class="pt-facts">${places}</div>
      </div>
    </details></li>`;
  }

  function mount(el, { ask }) {
    let data = null;
    let error = '';
    let range = 7;
    let loading = false;
    const open = new Set(); // the players opened, kept over a redraw

    function render() {
      const head = `<h3>${ic('hourglass')}${esc(L('title'))}</h3>`;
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
          <button type="button" class="btn btn-secondary pt-toggle"${off}>${esc(L(data.on ? 'pause' : 'resume'))}</button>
        </div>
        <div class="sc-tools">
          <div class="sc-filters" role="group" aria-label="${esc(L('range'))}">
            ${RANGES.map((r) => `<button type="button" class="btn btn-secondary sc-filter pt-range${r === range ? ' is-on' : ''}" data-range="${r}" aria-pressed="${r === range}"${off}>${esc(L('range_days', { n: r }))}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-secondary sc-filter pt-reload"${off}>${ic('refresh')}${esc(L('reload'))}</button>
        </div>
        ${data.players.length ? `<ul class="pt-list">${data.players.map((p, i) => row(p, i, open.has(nameOf(p)))).join('')}</ul>` : `<p class="st-small">${esc(L('none'))}</p>`}
        <p class="st-small">${esc(L('note'))}</p>`;
      el.querySelector('.pt-toggle').addEventListener('click', () => load(data.on ? 'off' : 'on'));
      el.querySelector('.pt-reload').addEventListener('click', () => load());
      el.querySelectorAll('.pt-range').forEach((b) =>
        b.addEventListener('click', () => {
          range = Number(b.dataset.range);
          load();
        }),
      );
      el.querySelectorAll('.pt-player').forEach((d) =>
        d.addEventListener('toggle', () => {
          const name = nameOf(data.players[Number(d.dataset.i)]);
          if (d.open) open.add(name);
          else open.delete(name);
        }),
      );
    }

    let asked = 0; // only the latest answer is shown
    async function load(set = '') {
      const mine = ++asked;
      loading = true;
      if (data) render();
      try {
        const r = await ask(`lantern=timing&days=${range}${set ? `&set=${set}` : ''}`);
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        if (!Array.isArray(out.players)) throw new Error(r.statusText || 'no data');
        if (mine !== asked) return;
        data = out;
        error = '';
      } catch (err) {
        if (mine !== asked) return;
        data = null;
        error = L('failed', { error: err.message });
      }
      loading = false;
      render();
    }

    render();
    load();
    return { reload: load };
  }

  window.PressTiming = { mount };
})();
