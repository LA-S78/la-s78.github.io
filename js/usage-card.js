/**
 * js/usage-card.js - the Steward tools page's "Free-plan usage" card (owner, 2026-12-18).
 * What the site counted of its own use against the free plans' monthly limits: Upstash's
 * store commands, Vercel's Active CPU and function calls (api/_usage.js, through
 * /api/dashboard?usage=1, Stewards only), where it's heading by the end of the month, which
 * parts of the site used it, and a form to line the counts up with Upstash's and Vercel's own
 * pages (?usage=calibrate).
 *
 *   UsageCard.mount(el, { ask })   ask(query) -> fetch Response (the page's own helper)
 *
 * Strings: the page's `usage_card` section (_data/<lang>/tools.yml).
 */
(function () {
  const L = (key, vars) => t(`usage_card.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
  const lang = () => document.documentElement.lang || 'en';
  const num = (n) => Math.round(Number(n || 0)).toLocaleString(lang());
  const DAY_MS = 24 * 3600 * 1000;
  const PARTS = [
    'lantern-discord',
    'lantern-page',
    'check',
    'lantern-check',
    'board',
    'discord',
    'site',
  ];
  // Each meter: what it counts, which cycle it follows, and how it's written
  const METERS = [
    { key: 'commands', cycle: 'upstash', cal: 'commands', show: (n) => num(n) },
    { key: 'cpuMs', cycle: 'vercel', cal: 'cpu', show: (n) => duration(n) },
    { key: 'calls', cycle: 'vercel', cal: 'calls', show: (n) => num(n) },
  ];

  /** Milliseconds as "2 h 19 min", "4 min 10 s" or "12 s". */
  function duration(ms) {
    const s = Math.round(Number(ms || 0) / 1000);
    if (s >= 3600) return L('hours', { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) });
    if (s >= 60) return L('minutes', { m: Math.floor(s / 60), s: s % 60 });
    return L('seconds', { s });
  }
  const dayMs = (day) => Date.parse(`${day}T00:00:00Z`);
  const shortDay = (ms) =>
    new Date(ms).toLocaleDateString(lang(), { day: 'numeric', month: 'short', timeZone: 'UTC' });

  /**
   * One meter's figures: used this cycle (lined up with the real figure if one was typed in
   * this cycle), today's, the daily pace, where the cycle ends up, and its state.
   */
  function meter(report, m) {
    const cycle = report.cycles[m.cycle];
    const inCycle = new Set(cycle.days);
    const days = report.days; // newest first
    const today = days[0]?.day;
    let counted = 0;
    for (const d of days) if (inCycle.has(d.day)) counted += Number(d[m.key] || 0);
    const cal = report.cal?.[m.cal];
    const lined = cal && cal.at >= dayMs(cycle.start);
    const used = lined ? cal.real + Math.max(0, counted - cal.counted) : counted;
    // The pace: the last 7 whole days that were counted, else today so far
    const whole = days.filter((d) => d.day !== today && d.calls > 0).slice(0, 7);
    const now = report.now;
    const sinceMidnight = Math.max(0.05, (now - dayMs(today)) / DAY_MS);
    const todayN = Number(days[0]?.[m.key] || 0);
    const pace = whole.length
      ? whole.reduce((s, d) => s + Number(d[m.key] || 0), 0) / whole.length
      : todayN / sinceMidnight;
    const left = cycle.length - cycle.days.length + (1 - sinceMidnight);
    const projected = used + pace * Math.max(0, left);
    const limit = report.limits[m.key];
    const state =
      used >= limit || projected > limit ? 'over' : projected > 0.8 * limit ? 'watch' : 'ok';
    // When it would pass the limit, at this pace
    let passes = null;
    if (state === 'over' && used < limit && pace > 0)
      passes = now + ((limit - used) / pace) * DAY_MS;
    const sites = { live: 0, dev: 0 };
    for (const d of days)
      if (inCycle.has(d.day))
        for (const s of ['live', 'dev']) sites[s] += Number(d.sites?.[s]?.[m.key] || 0);
    return { used, counted, todayN, pace, projected, limit, state, passes, lined, cal, sites };
  }

  function mount(el, { ask }) {
    let data = null;
    let error = '';
    let note = '';
    let busy = false;

    function bar(f) {
      const used = Math.min(100, (f.used / f.limit) * 100);
      const proj = Math.min(100, (f.projected / f.limit) * 100);
      return `<div class="us-bar" role="img" aria-label="${esc(L('bar_label', { used: Math.round(used), projected: Math.round(proj) }))}">
          <div class="us-proj us-${f.state}" style="width:${proj.toFixed(1)}%"></div>
          <div class="us-used us-${f.state}" style="width:${used.toFixed(1)}%"></div>
        </div>`;
    }

    function meterHtml(m, f) {
      const show = m.show;
      const pct = Math.round((f.used / f.limit) * 100);
      return `<div class="us-meter">
        <div class="us-row"><span class="us-name">${esc(L(`meter_${m.key}`))}</span><span class="us-badge us-${f.state}">${esc(L(`state_${f.state}`))}</span></div>
        ${bar(f)}
        <div class="us-row us-sub">
          <span>${esc(L('used', { used: show(f.used), limit: show(f.limit), pct }))} · ${esc(L('projected', { n: show(f.projected) }))}</span>
          <span>${esc(L('today', { n: show(f.todayN) }))} · ${esc(L('pace', { n: show(f.pace) }))}</span>
        </div>
        <div class="us-sub">${esc(L('sites', { live: show(f.sites.live), dev: show(f.sites.dev) }))}${f.lined ? ` · ${esc(L('lined_from', { when: shortDay(f.cal.at) }))}` : ''}</div>
      </div>`;
    }

    function partsHtml(day) {
      const rows = PARTS.filter((p) => day.parts?.[p]).map((p) => {
        const [c, cpu, calls] = day.parts[p];
        return `<tr><th scope="row">${esc(L(`part_${p}`))}</th><td class="le-n">${esc(num(c))}</td><td class="le-n">${esc(duration(cpu))}</td><td class="le-n">${esc(num(calls))}</td></tr>`;
      });
      if (!rows.length) return `<p class="st-small">${esc(L('nothing_yet'))}</p>`;
      return `${tableHtml(rows)}${outsideHtml(day)}`;
    }

    // The meter's CPU that no call's own count holds: servers starting, and work after answers
    function outsideHtml(day) {
      if (!day.starts) return '';
      const inCalls = PARTS.reduce((n, p) => n + (Number(day.parts?.[p]?.[1]) || 0), 0);
      const after = Math.max(0, (Number(day.cpuMs) || 0) - (Number(day.startMs) || 0) - inCalls);
      const each = Math.round((Number(day.startMs) || 0) / day.starts);
      return `<p class="st-small us-outside">${esc(L('outside_cpu', { starts: duration(day.startMs), n: num(day.starts), each: `${each} ms`, after: duration(after) }))}</p>`;
    }

    function tableHtml(rows) {
      return `<div class="sc-scroll le-scroll"><table class="sc-table le-table">
        <thead><tr><th scope="col">${esc(L('col_part'))}</th><th scope="col" class="le-n">${esc(L('col_commands'))}</th><th scope="col" class="le-n">${esc(L('col_cpu'))}</th><th scope="col" class="le-n">${esc(L('col_calls'))}</th></tr></thead>
        <tbody>${rows.join('')}</tbody></table></div>`;
    }

    function daysHtml(report) {
      const rows = report.days
        .slice(0, 7)
        .map(
          (d, i) =>
            `<tr><th scope="row">${esc(i === 0 ? L('day_today', { day: d.day }) : d.day)}</th><td class="le-n">${esc(num(d.commands))}</td><td class="le-n">${esc(duration(d.cpuMs))}</td><td class="le-n">${esc(num(d.calls))}</td></tr>`,
        );
      return `<div class="sc-scroll le-scroll"><table class="sc-table le-table">
        <thead><tr><th scope="col">${esc(L('col_day'))}</th><th scope="col" class="le-n">${esc(L('col_commands'))}</th><th scope="col" class="le-n">${esc(L('col_cpu'))}</th><th scope="col" class="le-n">${esc(L('col_calls'))}</th></tr></thead>
        <tbody>${rows.join('')}</tbody></table></div>`;
    }

    /** How far apart the site's count and the real figure were when last lined up. */
    function apart(report, which, label) {
      const c = report.cal?.[which];
      if (!c || !c.real) return '';
      const diff = ((c.counted - c.real) / c.real) * 100;
      const first = [...report.days].reverse().find((d) => d.calls > 0)?.day;
      const cycle = report.cycles[which === 'commands' ? 'upstash' : 'vercel'];
      const late = first && first > cycle.start;
      return `<li>${esc(
        L(late ? 'apart_late' : 'apart', {
          what: L(label),
          when: shortDay(c.at),
          pct: Math.abs(diff).toFixed(1),
          dir: L(diff < 0 ? 'fewer' : 'more'),
          since: first ? shortDay(dayMs(first)) : '',
        }),
      )}</li>`;
    }

    function render() {
      const head = `<h3>${ic('bar_chart')}${esc(L('title'))}</h3>`;
      if (!data) {
        el.innerHTML = `${head}<p class="st-small">${esc(error || L('loading'))}</p>`;
        return;
      }
      const f = Object.fromEntries(METERS.map((m) => [m.key, meter(data, m)]));
      const flags = METERS.filter((m) => f[m.key].state === 'over').map((m) => {
        const x = f[m.key];
        return `<div class="us-flag">${esc(
          x.passes
            ? L('flag_passes', {
                what: L(`meter_${m.key}`),
                n: m.show(x.projected),
                when: shortDay(x.passes),
              })
            : L('flag_over', { what: L(`meter_${m.key}`), n: m.show(x.used) }),
        )}</div>`;
      });
      const cal = data.cal || {};
      const today = data.days[0];
      el.innerHTML = `${head}
        <p class="st-small">${esc(L('help'))}</p>
        <div class="sc-tools">
          <button type="button" class="btn btn-secondary sc-filter us-reload"${busy ? ' disabled' : ''}>${ic('refresh')}${esc(L('reload'))}</button>
        </div>
        ${flags.join('')}
        ${METERS.map((m) => meterHtml(m, f[m.key])).join('')}
        <p class="st-small">${esc(L('not_counted'))}</p>
        <h4 class="le-h">${esc(L('parts_title'))}</h4>
        ${partsHtml(today)}
        <p class="st-small">${esc(L('parts_note'))}</p>
        <h4 class="le-h">${esc(L('days_title'))}</h4>
        ${daysHtml(data)}
        <h4 class="le-h">${esc(L('line_title'))}</h4>
        <p class="st-small">${esc(L('line_help'))}</p>
        <form class="us-form">
          <label>${esc(L('field_commands'))}<input name="commands" inputmode="numeric" autocomplete="off" placeholder="${esc(num(f.commands.used))}"></label>
          <label>${esc(L('field_cpu'))}<input name="cpuMin" inputmode="decimal" autocomplete="off" placeholder="${esc(Math.round(f.cpuMs.used / 60000))}"></label>
          <label>${esc(L('field_calls'))}<input name="calls" inputmode="numeric" autocomplete="off" placeholder="${esc(num(f.calls.used))}"></label>
          <label>${esc(L('field_upstash_day'))}<input name="upstashDay" inputmode="numeric" autocomplete="off" placeholder="${esc(cal.upstashDay || 1)}"></label>
          <label>${esc(L('field_vercel_day'))}<input name="vercelDay" inputmode="numeric" autocomplete="off" placeholder="${esc(cal.vercelDay || 1)}"></label>
          <button type="submit" class="btn btn-secondary"${busy ? ' disabled' : ''}>${esc(L('save'))}</button>
        </form>
        ${note ? `<p class="st-small" role="status">${esc(note)}</p>` : ''}
        <ul class="st-small us-apart">${apart(data, 'commands', 'meter_commands')}${apart(data, 'cpu', 'meter_cpuMs')}${apart(data, 'calls', 'meter_calls')}</ul>`;
      el.querySelector('.us-reload').addEventListener('click', load);
      el.querySelector('.us-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const q = new URLSearchParams({ usage: 'calibrate' });
        for (const [k, v] of new FormData(e.target))
          if (String(v).trim()) q.set(k, String(v).trim());
        if ([...q.keys()].length > 1) load(q.toString(), L('saved'));
      });
    }

    async function load(query = 'usage=1', okText = '') {
      busy = true;
      if (data) render();
      try {
        const r = await ask(typeof query === 'string' ? query : 'usage=1');
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || r.statusText);
        if (!Array.isArray(out.days)) throw new Error(r.statusText || 'no data');
        data = out;
        error = '';
        note = typeof okText === 'string' ? okText : '';
      } catch (err) {
        if (data) note = L('failed', { error: err.message });
        else error = L('failed', { error: err.message });
      }
      busy = false;
      render();
    }

    render();
    load();
    return { reload: load };
  }

  window.UsageCard = { mount, meter, duration };
})();
