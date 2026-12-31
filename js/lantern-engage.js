/**
 * js/lantern-engage.js - the Steward tools page's "Lantern engagement" card (owner,
 * 2026-12-17: a "temporary user tracker to measure engagement"). What players did in Keep the
 * Lantern Lit over the last 7 or 30 days, on the website, in the Discord Activity and in
 * Discord itself (api/_lantern_engage.js, through /api/dashboard?lantern=engagement, Stewards
 * only): how many different players (an estimate, no IDs are kept), each day's, the actions,
 * how often a sticker was claimed or missed and how quickly, and the busiest hours.
 *
 *   LanternEngage.mount(el, { ask })   ask(query) -> fetch Response (the page's own helper)
 *
 * Strings: the page's `lantern_engage` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`lantern_engage.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const VIAS = ['web', 'activity', 'discord'];
  const RANGES = [7, 30];
  // The table's rows: an event, and where it can happen ('open' is the page's own)
  const ROWS = [
    ['open', ['web', 'activity']],
    ['stoke', VIAS],
    ['claim', VIAS],
    ['late', VIAS],
    ['claim_time', VIAS],
    ['catch', VIAS],
    ['album', ['discord']],
    ['reroll', VIAS],
    ['shop', ['discord']],
    ['give', VIAS],
    ['buy', VIAS],
    ['share', ['discord']],
    ['stats', ['discord']],
    ['refresh', ['discord']],
    ['event', VIAS],
  ];
  const num = (n) => Number(n || 0).toLocaleString(document.documentElement.lang || 'en');

  /** Seconds or minutes, from milliseconds. */
  function span(ms) {
    if (!Number.isFinite(ms)) return '—';
    const s = ms / 1000;
    return s < 90 ? L('seconds', { n: Math.round(s) }) : L('minutes', { n: Math.round(s / 60) });
  }

  /** Milliseconds after the sticker fell ('—' when not known). */
  const after = (ms) => (Number.isFinite(ms) ? L('ms', { n: num(ms) }) : '—');
  const FROMS = {
    web: 'via_web',
    activity: 'via_activity',
    discord: 'via_discord',
    wild: 'from_wild',
  };
  const clock = (at) => new Date(at).toISOString().slice(11, 19);

  /** The drop timing log (owner, 2026-12-20): claims won on each side, timing on and off. */
  function dropSums(drops) {
    // Held stickers apart by how long the website waited after Discord's edit: the first
    // 0.1 s, then 1 s, then 0.5 s (owner, 2026-12-23), so they can be compared from one log
    const gap = (d) =>
      Number.isFinite(d.edit) ? d.told - d.edit : Number.isFinite(d.told) ? d.told : 0;
    return [
      ['drops_sum_on_200', (d) => d.held && gap(d) >= 150 && gap(d) < 350],
      ['drops_sum_on_half', (d) => d.held && gap(d) >= 350 && gap(d) < 750],
      ['drops_sum_on_1s', (d) => d.held && gap(d) >= 750],
      ['drops_sum_on', (d) => d.held && gap(d) < 150],
      ['drops_sum_off', (d) => !d.held],
    ]
      .map(([key, test]) => {
        const list = drops.filter(test);
        if (!list.length) return '';
        const won = Object.fromEntries(
          VIAS.map((v) => [v, list.filter((d) => d.win === v).length]),
        );
        const edits = list.map((d) => d.edit).filter(Number.isFinite);
        const avg = edits.length
          ? Math.round(edits.reduce((a, b) => a + b, 0) / edits.length)
          : null;
        return `<li>${esc(
          L(key, {
            n: list.length,
            web: won.web,
            activity: won.activity,
            discord: won.discord,
            edit: after(avg),
          }),
        )}</li>`;
      })
      .join('');
  }

  function dropRows(drops) {
    return drops
      .map((d) => {
        const late = VIAS.filter((v) => d.late?.[v])
          .map((v) => `${L(`via_${v}`)} ${d.late[v]}`)
          .join(', ');
        return `<tr><th scope="row">${esc(clock(d.at))}</th><td>${esc(d.from ? L(FROMS[d.from] || 'from_wild') : '—')}</td><td>${esc(L(d.held ? 'timing_on' : 'timing_off'))}</td><td class="le-n">${esc(d.editFailed ? L('edit_failed') : after(d.edit))}</td><td class="le-n">${esc(after(d.told))}</td><td>${esc(d.win ? `${L(`via_${d.win}`)} (${span(d.winMs)})` : L('won_none'))}</td><td>${esc(late || '—')}</td></tr>`;
      })
      .join('');
  }

  /** Close races won, against what equal chances would have given (api/_lantern_races.js). */
  function raceRows(races) {
    return ['sticker', 'spark', 'stoke']
      .flatMap((kind) =>
        (races[kind]?.from || []).map(
          (x) =>
            `<tr><th scope="row">${esc(L(`race_${kind}`))}</th><td>${esc(L(`where_${x.where === '??' ? 'unknown' : x.where.toLowerCase()}`))}</td><td class="le-n">${esc(num(x.in))}</td><td class="le-n">${esc(num(x.won))}</td><td class="le-n">${esc(num(x.fair))}</td></tr>`,
        ),
      )
      .join('');
  }
  const raceSums = (races) =>
    ['sticker', 'spark', 'stoke']
      .filter((kind) => races[kind]?.all)
      .map(
        (kind) =>
          `<li>${esc(L('races_sum', { kind: L(`race_${kind}`), all: num(races[kind].all), close: num(races[kind].close), turned: num(races[kind].turned) }))}</li>`,
      )
      .join('');

  /** The events by kind, the best joined first (api/_lantern_results.js). */
  function byKind(events) {
    const kinds = new Map();
    for (const e of events) {
      const k = kinds.get(e.kind) || { kind: e.kind, runs: 0, players: 0, about: 0, solved: 0 };
      k.runs += 1;
      k.players += e.players;
      k.about += e.about;
      if (e.how === 'solved') k.solved += 1;
      for (const v of VIAS) k[v] = (k[v] || 0) + (e[v] || 0);
      kinds.set(e.kind, k);
    }
    const share = (k) => (k.about ? k.players / k.about : 0);
    return [...kinds.values()].sort((a, b) => share(b) - share(a) || b.runs - a.runs);
  }

  function eventRows(events) {
    const lang = document.documentElement.lang || 'en';
    const each = (n) => n.toLocaleString(lang, { maximumFractionDigits: 1 });
    const percent = (n, of) =>
      of ? (n / of).toLocaleString(lang, { style: 'percent', maximumFractionDigits: 0 }) : '—';
    return byKind(events)
      .map(
        (k) =>
          `<tr><th scope="row">${esc(L(`kind_${k.kind}`))}</th><td class="le-n">${esc(num(k.runs))}</td><td class="le-n">${esc(each(k.players / k.runs))}</td><td class="le-n">${esc(percent(k.players, k.about))}</td><td class="le-n">${esc(percent(k.solved, k.runs))}</td>${VIAS.map((v) => `<td class="le-n">${esc(num(k[v]))}</td>`).join('')}</tr>`,
      )
      .join('');
  }

  /** The range's totals: { '<via>:<event>': n } summed over the days. */
  function totals(days) {
    const sum = {};
    for (const d of days)
      for (const [k, v] of Object.entries(d.counts || {})) sum[k] = (sum[k] || 0) + v;
    return sum;
  }

  /** The busiest hours (UTC) over the range, all surfaces: the top three with any activity. */
  function busiest(days) {
    const by = Array(24).fill(0);
    for (const d of days)
      for (const v of VIAS) (d.hours?.[v] || []).forEach((n, h) => (by[h] += n));
    return by
      .map((n, h) => ({ h, n }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n || a.h - b.h)
      .slice(0, 3)
      .map((x) => `${String(x.h).padStart(2, '0')}:00`);
  }

  function mount(el, { ask }) {
    let data = null;
    let error = '';
    let range = 7;
    let loading = false;

    function cell(sum, event, via, where) {
      if (!where.includes(via)) return '<td class="le-n is-na">—</td>';
      if (event === 'claim_time') {
        const n = sum[`${via}:claim`] || 0;
        return `<td class="le-n">${esc(n ? span((sum[`${via}:claim_ms`] || 0) / n) : '—')}</td>`;
      }
      return `<td class="le-n">${esc(num(sum[`${via}:${event}`]))}</td>`;
    }

    function render() {
      const head = `<h3>${ic('bar_chart')}${esc(L('title'))}</h3>`;
      if (!data) {
        el.innerHTML = `${head}<p class="st-small">${esc(error || L('loading'))}</p>`;
        return;
      }
      const days = data.days || [];
      const sum = totals(days);
      const p = data.players || {};
      const hours = busiest(days);
      const vias = VIAS.map((v) => `<th scope="col" class="le-n">${esc(L(`via_${v}`))}</th>`).join(
        '',
      );
      el.innerHTML = `
        ${head}
        <p class="st-small">${esc(L('help', { days: data.keep || 31 }))}</p>
        <div class="le-switch${data.on ? ' is-on' : ''}" role="status">
          <span>${ic(data.on ? 'play' : 'pause')}${esc(L(data.on ? 'state_on' : 'state_off'))}</span>
          <button type="button" class="btn ${data.on ? 'btn-secondary' : 'btn-primary'} le-toggle"${loading ? ' disabled' : ''}>${esc(L(data.on ? 'pause' : 'resume'))}</button>
        </div>
        <p class="le-push${data.push ? ' is-on' : ''}" role="status">${data.push ? ic('check', 'ok') : ic('warning', 'warn')}${esc(L(data.push ? 'push_on' : 'push_off'))}</p>
        <div class="le-switch le-hold${data.dropHold !== false ? ' is-on' : ''}" role="status">
          <span>${ic(data.dropHold !== false ? 'check' : 'pause')}${esc(L(data.dropHold !== false ? 'hold_wait_together' : 'hold_off'))}</span>
          <button type="button" class="btn btn-secondary le-hold-toggle" aria-pressed="${data.dropHold !== false}"${loading ? ' disabled' : ''}>${esc(L(data.dropHold !== false ? 'hold_turn_off' : 'hold_turn_on'))}</button>
        </div>
        ${data.devicePush ? `<p class="le-device${data.devicePush.on ? ' is-on' : ''}" role="status">${data.devicePush.on ? ic('check', 'ok') : ic('warning', 'warn')}${esc(data.devicePush.on ? L('device_on', { key: data.devicePush.key, n: data.devicePush.devices }) : L('device_off'))}</p>` : ''}
        ${data.pushKey ? `<p class="st-small le-push-key">${esc(L('push_key', { name: data.pushKey.keyName }))}${data.pushKey.odd ? ` <strong>${esc(L('push_key_odd'))}</strong>` : ''}</p>` : ''}
        <div class="sc-tools">
          <div class="sc-filters" role="group" aria-label="${esc(L('range'))}">
            ${RANGES.map(
              (r) =>
                `<button type="button" class="btn btn-secondary sc-filter le-range${r === range ? ' is-on' : ''}" data-range="${r}" aria-pressed="${r === range}">${esc(L('range_days', { n: r }))}</button>`,
            ).join('')}
          </div>
          <button type="button" class="btn btn-secondary sc-filter le-reload"${loading ? ' disabled' : ''}>${ic('refresh')}${esc(L('reload'))}</button>
        </div>
        <div class="le-tiles">
          <div class="le-tile"><span class="le-big">${esc(num(p.all))}</span><span class="le-label">${esc(L('players_all', { n: range }))}</span></div>
          ${VIAS.map(
            (v) =>
              `<div class="le-tile"><span class="le-big">${esc(num(p[v]))}</span><span class="le-label">${esc(L(`via_${v}`))}</span></div>`,
          ).join('')}
        </div>
        <h4 class="le-h">${esc(L('actions_title'))}</h4>
        <div class="sc-scroll le-scroll">
          <table class="sc-table le-table">
            <thead><tr><th scope="col">${esc(L('col_action'))}</th>${vias}</tr></thead>
            <tbody>${ROWS.map(
              ([event, where]) =>
                `<tr><th scope="row">${esc(L(`event_${event}`))}</th>${VIAS.map((v) => cell(sum, event, v, where)).join('')}</tr>`,
            ).join('')}</tbody>
          </table>
        </div>
        <p class="st-small">${esc(hours.length ? L('busiest', { hours: hours.join(', ') }) : L('busiest_none'))}</p>
        <h4 class="le-h">${esc(L('days_title'))}</h4>
        <div class="sc-scroll le-scroll">
          <table class="sc-table le-table">
            <thead><tr><th scope="col">${esc(L('col_day'))}</th><th scope="col" class="le-n">${esc(L('col_players'))}</th>${vias}</tr></thead>
            <tbody>${days
              .map(
                (d) =>
                  `<tr><th scope="row">${esc(d.day)}</th><td class="le-n">${esc(num(d.players?.all))}</td>${VIAS.map((v) => `<td class="le-n">${esc(num(d.players?.[v]))}</td>`).join('')}</tr>`,
              )
              .join('')}</tbody>
          </table>
        </div>
        <h4 class="le-h">${esc(L('results_title'))}</h4>
        <p class="st-small">${esc(L('results_help'))}</p>
        ${
          data.events?.length
            ? `<div class="sc-scroll le-scroll">
          <table class="sc-table le-table">
            <thead><tr><th scope="col">${esc(L('col_event'))}</th><th scope="col" class="le-n">${esc(L('col_runs'))}</th><th scope="col" class="le-n">${esc(L('col_joined'))}</th><th scope="col" class="le-n">${esc(L('col_share'))}</th><th scope="col" class="le-n">${esc(L('col_solved'))}</th>${vias}</tr></thead>
            <tbody>${eventRows(data.events)}</tbody>
          </table>
        </div>
        <p class="st-small">${esc(L('results_note'))}</p>`
            : `<p class="st-small">${esc(L('results_none'))}</p>`
        }
        <h4 class="le-h">${esc(L('races_title'))}</h4>
        <p class="st-small">${esc(L('races_help'))}</p>
        ${raceSums(data.races || {}) ? `<ul class="st-small le-drop-sums">${raceSums(data.races)}</ul>` : `<p class="st-small">${esc(L('races_none'))}</p>`}
        ${
          raceRows(data.races || {})
            ? `<div class="sc-scroll le-scroll">
          <table class="sc-table le-table">
            <thead><tr><th scope="col">${esc(L('col_race'))}</th><th scope="col">${esc(L('col_from'))}</th><th scope="col" class="le-n">${esc(L('col_pressed'))}</th><th scope="col" class="le-n">${esc(L('col_races_won'))}</th><th scope="col" class="le-n">${esc(L('col_fair'))}</th></tr></thead>
            <tbody>${raceRows(data.races)}</tbody>
          </table>
        </div>`
            : ''
        }
        <h4 class="le-h">${esc(L('drops_title'))}</h4>
        <p class="st-small">${esc(L('drops_help'))}</p>
        ${
          data.drops?.length
            ? `<ul class="st-small le-drop-sums">${dropSums(data.drops)}</ul>
        <div class="sc-scroll le-scroll">
          <table class="sc-table le-table le-drops">
            <thead><tr><th scope="col">${esc(L('col_fell'))}</th><th scope="col">${esc(L('col_from'))}</th><th scope="col">${esc(L('col_timing'))}</th><th scope="col" class="le-n">${esc(L('col_edit'))}</th><th scope="col" class="le-n">${esc(L('col_told'))}</th><th scope="col">${esc(L('col_won'))}</th><th scope="col">${esc(L('col_late'))}</th></tr></thead>
            <tbody>${dropRows(data.drops)}</tbody>
          </table>
        </div>`
            : `<p class="st-small">${esc(L('drops_none'))}</p>`
        }
        <p class="st-small">${esc(L('note'))}</p>`;
      el.querySelectorAll('.le-range').forEach((b) =>
        b.addEventListener('click', () => {
          range = Number(b.dataset.range);
          load();
        }),
      );
      el.querySelector('.le-reload').addEventListener('click', () => load());
      el.querySelector('.le-toggle').addEventListener('click', () => load(data.on ? 'off' : 'on'));
      el.querySelector('.le-hold-toggle').addEventListener('click', () =>
        load('', data.dropHold !== false ? 'off' : 'on'),
      );
    }

    /** The figures (set: 'on' or 'off' resumes or pauses the tracker first;
     *  hold: the same for the sticker timing, api/_lantern.js revealDrop). */
    let asked = 0; // only the latest answer is shown (two ranges pressed quickly: the first
    // one's answer could come last and show under the other's button, 2026-12-24)
    async function load(set = '', hold = '') {
      const mine = ++asked;
      loading = true;
      if (data) render();
      try {
        const r = await ask(
          `lantern=engagement&days=${range}${set ? `&set=${set}` : ''}${hold ? `&hold=${hold}` : ''}`,
        );
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        if (!Array.isArray(out.days)) throw new Error(r.statusText || 'no data');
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

  window.LanternEngage = { mount, totals, busiest };
})();
