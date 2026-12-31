/**
 * js/coins-card.js - the Steward tools page's "Coins" card (owner, 2026-12-31): the Lantern's coins
 * earned and spent, each day, by where they came from and what they went on, and what players hold
 * now, for everyone together (api/_lantern_coins.js, through /api/dashboard?lantern=coins).
 *
 *   CoinsCard.mount(el, { ask })   ask(query) -> fetch Response (the page's own helper)
 *
 * Strings: the page's `coins_card` section, and the events' names from `lantern_engage`
 * (_data/<lang>/tools.yml); names of what's sold come from the server.
 */
(function () {
  const L = (key, vars) => t(`coins_card.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const lang = () => document.documentElement.lang || 'en';
  const RANGES = [7, 31];
  const num = (n) => Number(n || 0).toLocaleString(lang());
  const date = (day, options) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(lang(), { timeZone: 'UTC', ...options });

  /** A share as a percentage, never "0%" for something. */
  function share(n, of) {
    const show = (x) => x.toLocaleString(lang(), { style: 'percent', maximumFractionDigits: 0 });
    if (!n || !of) return show(0);
    return n / of < 0.01 ? `<${show(0.01)}` : show(n / of);
  }

  /** What an item is called: the server's name, or the page's own words. */
  function itemName(source, x) {
    if (x.name) return x.name;
    if (source !== 'event') return L(`${source}_${x.id}`);
    return x.id === 'kindling' ? L('event_kindling') : t(`lantern_engage.kind_${x.id}`);
  }

  /** The axis's top: the next round number (1, 2 or 5, and noughts) with an even half. */
  function axisTop(most) {
    const ten = 10 ** Math.floor(Math.log10(Math.max(most, 10)));
    return [1, 2, 4, 6, 8, 10].map((x) => x * ten).find((x) => x >= most);
  }

  function chart(days) {
    const top = axisTop(Math.max(...days.flatMap((d) => [d.earned, d.spent])));
    const bar = (n, cls) =>
      `<i class="${cls}" style="height:${((n / top) * 100).toFixed(1)}%"></i>`;
    const label = (d, i) => {
      if (days.length <= 7) return date(d.day, { weekday: 'short' });
      return i % 10 === 0 && i < days.length - 1
        ? date(d.day, { day: 'numeric', month: 'short' })
        : '';
    };
    const told = (d) =>
      L('day_told', {
        day: date(d.day, { weekday: 'short', day: 'numeric', month: 'short' }),
        earned: num(d.earned),
        spent: num(d.spent),
      });
    const columns = days
      .map(
        (d, i) =>
          `<button type="button" class="co-day" data-told="${esc(told(d))}" aria-label="${esc(told(d))}"><span class="co-pair">${bar(d.earned, 'is-earned')}${bar(d.spent, 'is-spent')}</span><em>${esc(label(d, i))}</em></button>`,
      )
      .join('');
    return `<div class="co-key"><span><i class="is-earned"></i>${esc(L('earned'))}</span><span><i class="is-spent"></i>${esc(L('spent'))}</span></div>
      <div class="co-chart${days.length > 7 ? ' is-long' : ''}">
        <div class="co-grid" aria-hidden="true"><b>${esc(num(top))}</b><b>${esc(num(top / 2))}</b><b>0</b></div>
        <div class="co-days" style="--days:${days.length}">${columns}</div>
      </div>
      <p class="st-small co-told" role="status">${esc(L('day_hint'))}</p>`;
  }

  function list(side, rows, open) {
    const total = rows.reduce((n, r) => n + r.coins, 0);
    const most = Math.max(1, ...rows.map((r) => r.coins));
    const line = (name, coins, end) =>
      `<span class="us-row"><span>${esc(name)}</span><span><b>${esc(num(coins))}</b> ${end}</span></span>`;
    return rows
      .map((r) => {
        const name = L(
          side === 'spent' && r.source === 'event' ? 'spent_events' : `${side}_${r.source}`,
        );
        if (!r.coins) return `<li class="co-zero">${line(name, 0, '')}</li>`;
        const head = `${line(name, r.coins, `<span class="co-share">${esc(share(r.coins, total))}</span>`)}
          <span class="co-bar"><i class="is-${side}" style="width:${((r.coins / most) * 100).toFixed(1)}%"></i></span>
          <span class="co-times">${esc(L('times', { n: num(r.times) }))}</span>`;
        if (!r.items.length) return `<li>${head}</li>`;
        const key = `${side}-${r.source}`;
        const items = r.items
          .map(
            (x) =>
              `<li>${line(itemName(r.source, x), x.coins, `· ${esc(L('times', { n: num(x.times) }))}`)}</li>`,
          )
          .join('');
        return `<li><details data-key="${esc(key)}"${open.has(key) ? ' open' : ''}><summary>${head}</summary><ul class="co-items">${items}</ul></details></li>`;
      })
      .join('');
  }

  function mount(el, { ask }) {
    let data = null;
    let error = '';
    let range = 7;
    let loading = false;
    const open = new Set(); // the rows opened, kept over a redraw

    function figures() {
      const sum = (rows) => rows.reduce((n, r) => n + r.coins, 0);
      const earned = sum(data.earned);
      const spent = sum(data.spent);
      const tile = (key, n) => `<div><span>${esc(L(key))}</span><b>${esc(num(n))}</b></div>`;
      const tiles = `<div class="co-tiles">${tile('earned', earned)}${tile('spent', spent)}${tile('held', data.held.total)}${tile('typical', data.held.typical)}</div>`;
      if (!earned && !spent) return `${tiles}<p class="st-small">${esc(L('none'))}</p>`;
      const rate = earned
        ? `<p>${esc(L('rate', { n: num(Math.round((spent / earned) * 100)) }))}</p>`
        : '';
      return `${tiles}${rate}
        <h4 class="le-h">${esc(L('each_day'))}</h4>
        ${chart(data.days)}
        <div class="co-two">
          <div><h4 class="le-h">${esc(L('earned_from'))}</h4><ul class="co-list">${list('earned', data.earned, open)}</ul></div>
          <div><h4 class="le-h">${esc(L('spent_on'))}</h4><ul class="co-list">${list('spent', data.spent, open)}</ul></div>
        </div>`;
    }

    function render() {
      const head = `<h3>${ic('coins')}${esc(L('title'))}</h3>`;
      if (!data) {
        el.innerHTML = `${head}<p class="st-small">${esc(error || L('loading'))}</p>`;
        return;
      }
      const off = loading ? ' disabled' : '';
      el.innerHTML = `
        ${head}
        <p class="st-small">${esc(L('help'))}</p>
        <div class="sc-tools">
          <div class="sc-filters" role="group" aria-label="${esc(L('range'))}">
            ${RANGES.map((r) => `<button type="button" class="btn btn-secondary sc-filter co-range${r === range ? ' is-on' : ''}" data-range="${r}" aria-pressed="${r === range}"${off}>${esc(L('range_days', { n: r }))}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-secondary sc-filter co-reload"${off}>${ic('refresh')}${esc(L('reload'))}</button>
        </div>
        ${error ? `<p class="st-small" role="alert">${esc(error)}</p>` : ''}
        ${figures()}
        <p class="st-small">${esc(L('note', { days: data.keep }))}</p>`;
      el.querySelector('.co-reload').addEventListener('click', load);
      el.querySelectorAll('.co-range').forEach((b) =>
        b.addEventListener('click', () => {
          range = Number(b.dataset.range);
          load();
        }),
      );
      el.querySelectorAll('.co-day').forEach((b) => {
        const tell = () => {
          el.querySelector('.co-told').textContent = b.dataset.told;
          el.querySelectorAll('.co-day').forEach((x) => x.classList.toggle('is-told', x === b));
        };
        for (const what of ['click', 'focus', 'pointerenter']) b.addEventListener(what, tell);
      });
      el.querySelectorAll('details[data-key]').forEach((d) =>
        d.addEventListener('toggle', () =>
          d.open ? open.add(d.dataset.key) : open.delete(d.dataset.key),
        ),
      );
    }

    let asked = 0; // only the latest answer is shown
    async function load() {
      const mine = ++asked;
      loading = true;
      if (data) render();
      try {
        const r = await ask(`lantern=coins&days=${range}`);
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        if (!Array.isArray(out.earned)) throw new Error(r.statusText || 'no data');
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

  window.CoinsCard = { mount };
})();
