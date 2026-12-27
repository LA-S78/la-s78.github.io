/**
 * js/usage-card.js - the Steward tools page's "Costs" card (owner, 2026-12-27; "Free-plan
 * usage" from 2026-12-18 until then). What the site's services cost this month and where the
 * month is heading: Vercel's and Cloudflare's costs and Ably's use, collected once a day
 * (api/_costs.js), Upstash's commands as the site counts them (api/_usage.js), priced if it's
 * on pay as you go, and links for Claude and Gemini. Then the last 7 days, which parts of the
 * site used what today, and a form for Upstash's plan and to line the count up with its own
 * page (?usage=calibrate). All through
 * /api/dashboard?usage=1, Stewards only.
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
  const COST_PAGES = {
    claude: 'https://platform.claude.com/spending/cost',
    gemini: 'https://aistudio.google.com/usage',
  };
  const STALE_MS = 3 * DAY_MS; // the daily job skipping a day is normal, three isn't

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

  const money = (n) =>
    new Intl.NumberFormat(lang(), {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'narrowSymbol',
    }).format(n);
  const dayTime = (ms) =>
    new Date(ms).toLocaleString(lang(), {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  const stateOf = (projected, limit) =>
    projected > limit ? 'over' : projected > 0.8 * limit ? 'watch' : 'ok';

  /**
   * Upstash's figures: used this month (lined up with the real figure if one was typed in
   * this month), where the month ends up at the last days' pace, and its state.
   */
  function meter(report) {
    const cycle = report.cycles.upstash;
    const inCycle = new Set(cycle.days);
    const days = report.days; // newest first
    const today = days[0]?.day;
    let counted = 0;
    const sites = { live: 0, dev: 0 };
    for (const d of days) {
      if (!inCycle.has(d.day)) continue;
      counted += Number(d.commands || 0);
      for (const s of ['live', 'dev']) sites[s] += Number(d.sites?.[s]?.commands || 0);
    }
    const cal = report.cal?.commands;
    const lined = cal && cal.at >= dayMs(cycle.start);
    const used = lined ? cal.real + Math.max(0, counted - cal.counted) : counted;
    // The pace: the last 7 whole days that were counted, else today so far
    const whole = days.filter((d) => d.day !== today && d.calls > 0).slice(0, 7);
    const now = report.now;
    const sinceMidnight = Math.max(0.05, (now - dayMs(today)) / DAY_MS);
    const pace = whole.length
      ? whole.reduce((s, d) => s + Number(d.commands || 0), 0) / whole.length
      : Number(days[0]?.commands || 0) / sinceMidnight;
    const left = cycle.length - cycle.days.length + (1 - sinceMidnight);
    const projected = used + pace * Math.max(0, left);
    const limit = report.limits.commands;
    const state = used >= limit ? 'over' : stateOf(projected, limit);
    // When it would pass the limit, at this pace
    let passes = null;
    if (state === 'over' && used < limit && pace > 0)
      passes = now + ((limit - used) / pace) * DAY_MS;
    // Pay as you go has no limit to pass, only a price: the whole month's commands, so the month
    // the plan changed in can read high
    const price = report.cal?.upstashPlan === 'payg' ? report.prices.upstash.per100k : null;
    const payg = price && { price, ...towards(report.targets.upstash) };
    function towards(target) {
      const cost = (used / 1e5) * price;
      const projectedCost = (projected / 1e5) * price;
      const past = cost >= target ? 'over' : stateOf(projectedCost, target);
      const daily = (pace / 1e5) * price;
      return {
        cost,
        projectedCost,
        target,
        state: past,
        passes: past === 'over' && cost < target ? now + ((target - cost) / daily) * DAY_MS : null,
      };
    }
    return { used, projected, limit, state, passes, lined, cal, sites, payg };
  }

  /** Where a service's month (api/_costs.js) ends up, at its last 7 whole days' pace. */
  function projectCost(s) {
    const last = dayMs(s.through);
    const first = s.days.length ? dayMs(s.days[0][0]) : last;
    const span = Math.min(7, Math.max(1, Math.round((last - first) / DAY_MS) + 1));
    const from = last - (span - 1) * DAY_MS;
    const recent = s.days.reduce((n, [d, v]) => n + (dayMs(d) >= from ? v : 0), 0);
    const left = Math.max(0, Math.round((dayMs(s.end) - last) / DAY_MS) - 1);
    return s.cost + (recent / span) * left;
  }

  function mount(el, { ask }) {
    let data = null;
    let error = '';
    let note = '';
    let busy = false;

    const badge = (state) =>
      `<span class="us-badge us-${state}">${esc(L(`state_${state}`))}</span>`;

    function bar({ used, projected, limit, state }) {
      const u = Math.min(100, (used / limit) * 100);
      const p = Math.min(100, (projected / limit) * 100);
      return `<div class="us-bar" role="img" aria-label="${esc(L('bar_label', { used: Math.round(u), projected: Math.round(p) }))}">
          <div class="us-proj us-${state}" style="width:${p.toFixed(1)}%"></div>
          <div class="us-used us-${state}" style="width:${u.toFixed(1)}%"></div>
        </div>`;
    }

    /** One service: its name, what's on the right (a cost, a plan or a link), and the rest. */
    const row = (name, right, rest) =>
      `<li><div class="us-row"><span class="us-name">${name}</span>${right}</div>${rest}</li>`;
    const cost = (text, state) =>
      `<span class="us-cost">${state ? badge(state) : ''}${esc(text)}</span>`;
    const sub = (text) => `<div class="us-sub">${esc(text)}</div>`;

    /** Whether a collected service has figures; if not, `missing` is its row. */
    const has = (s) => Boolean(s && s.at);
    function missing(name, s) {
      if (s?.failed) return row(name, '', sub(L('costs_failed')));
      if (s?.off) return row(name, cost(L('not_connected')), sub(L('not_connected_help')));
      return row(name, '', sub(L('costs_never')));
    }
    const old = (s) => (s.failed ? sub(L('costs_old', { when: dayTime(s.at) })) : '');

    function vercelHtml(v) {
      return row(
        'Vercel',
        cost(money(v.total), v.state),
        `${bar(v)}${sub(L('vercel_used', { used: money(v.used), included: money(v.limit), projected: money(v.projected) }))}${old(v)}`,
      );
    }

    function cloudflareHtml(c) {
      const free = c.projected < 0.005;
      return row(
        'Cloudflare',
        cost(money(c.cost), free ? 'ok' : 'watch'),
        `${sub(free ? L('cloudflare_none') : L('cloudflare_charged', { projected: money(c.projected) }))}${old(c)}`,
      );
    }

    function upstashHtml(f) {
      const pct = Math.round((f.used / f.limit) * 100);
      const use = f.payg
        ? `${bar({ used: f.payg.cost, projected: f.payg.projectedCost, limit: f.payg.target, state: f.payg.state })}${sub(
            L('upstash_payg', {
              pct: Math.round((f.payg.cost / f.payg.target) * 100),
              target: money(f.payg.target),
              projected: money(f.payg.projectedCost),
            }),
          )}${sub(L('upstash_estimate', { used: num(f.used), price: money(f.payg.price) }))}`
        : `${bar(f)}${sub(L('upstash_used', { used: num(f.used), limit: num(f.limit), pct, projected: num(f.projected) }))}`;
      return row(
        'Upstash',
        f.payg
          ? cost(L('about_cost', { cost: money(f.payg.cost) }), f.payg.state)
          : cost(L('free_plan'), f.state),
        `${use}
        ${sub(`${L('sites', { live: num(f.sites.live), dev: num(f.sites.dev) })}${f.lined ? ` · ${L('lined_from', { when: shortDay(f.cal.at) })}` : ''}`)}`,
      );
    }

    const ablyHtml = (a) =>
      row(
        'Ably',
        cost(L('free_plan')),
        `${sub(L('ably_used', { messages: num(a.messages), peak: num(a.peak) }))}${old(a)}`,
      );

    const linkHtml = (name, url, text) =>
      row(
        name,
        `<a href="${url}" target="_blank" rel="noopener noreferrer">${esc(L(text))}</a>`,
        sub(L('not_collected')),
      );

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

    /** The last 7 days: each company's cost once it's in, and Upstash's commands. */
    function daysHtml(report) {
      const costs = report.costs || {};
      const at = (s, day) => {
        if (!has(s) || day > s.through) return '–';
        return money(s.days.find(([d]) => d === day)?.[1] || 0);
      };
      const rows = report.days
        .slice(0, 7)
        .map(
          (d, i) =>
            `<tr><th scope="row">${esc(i === 0 ? L('day_today', { day: shortDay(dayMs(d.day)) }) : shortDay(dayMs(d.day)))}</th><td class="le-n">${esc(at(costs.vercel, d.day))}</td><td class="le-n">${esc(at(costs.cloudflare, d.day))}</td><td class="le-n">${esc(num(d.commands))}</td></tr>`,
        );
      return `<div class="sc-scroll le-scroll"><table class="sc-table le-table">
        <thead><tr><th scope="col">${esc(L('col_day'))}</th><th scope="col" class="le-n">${esc(L('col_vercel'))}</th><th scope="col" class="le-n">Cloudflare</th><th scope="col" class="le-n">${esc(L('col_upstash'))}</th></tr></thead>
        <tbody>${rows.join('')}</tbody></table></div>`;
    }

    /** How far apart the site's count and the real figure were when last lined up. */
    function apart(report) {
      const c = report.cal?.commands;
      if (!c || !c.real) return '';
      const diff = ((c.counted - c.real) / c.real) * 100;
      const first = [...report.days].reverse().find((d) => d.calls > 0)?.day;
      const late = first && first > report.cycles.upstash.start;
      return `<p class="st-small">${esc(
        L(late ? 'apart_late' : 'apart', {
          what: L('meter_commands'),
          when: shortDay(c.at),
          pct: Math.abs(diff).toFixed(1),
          dir: L(diff < 0 ? 'fewer' : 'more'),
          since: first ? shortDay(dayMs(first)) : '',
        }),
      )}</p>`;
    }

    /** The month's total, when Vercel's is in; a company not in it is named. */
    function totalHtml(v, c, payg) {
      if (!v) return '';
      const out = [...(c ? [] : ['Cloudflare']), 'Claude', 'Gemini'];
      const list = new Intl.ListFormat(lang(), { type: 'conjunction' }).format(out);
      const now = v.total + (c?.cost || 0) + (payg?.cost || 0);
      const end = v.totalEnd + (c?.projected || 0) + (payg?.projectedCost || 0);
      return `<div class="us-total">
          <div><span>${esc(L('month_so_far'))}</span><strong>${esc(money(now))}</strong></div>
          <div><span>${esc(L('month_expected'))}</span><strong>${esc(money(end))}</strong></div>
        </div>
        <p class="st-small">${esc(L(payg ? 'costs_note_payg' : 'costs_note', { list }))}</p>`;
    }

    function render() {
      const head = `<h3>${ic('coins')}${esc(L('costs_title'))}</h3>`;
      if (!data) {
        el.innerHTML = `${head}<p class="st-small">${esc(error || L('loading'))}</p>`;
        return;
      }
      // A redraw keeps the sections open that were
      const open = new Set([...el.querySelectorAll('details[open]')].map((d) => d.dataset.part));
      if (!el.querySelector('details')) open.add('days');
      const more = (part, title, html) =>
        `<details class="us-more" data-part="${part}"${open.has(part) ? ' open' : ''}><summary>${esc(title)}</summary>${html}</details>`;

      const costs = data.costs || {};
      const f = meter(data);
      let v = null;
      if (has(costs.vercel)) {
        const { fee, included } = data.plan;
        const used = costs.vercel.cost;
        const projected = projectCost(costs.vercel);
        v = {
          ...costs.vercel,
          used,
          projected,
          limit: included,
          state: stateOf(projected, included),
          total: fee + Math.max(0, used - included),
          totalEnd: fee + Math.max(0, projected - included),
        };
      }
      const c = has(costs.cloudflare)
        ? { ...costs.cloudflare, projected: projectCost(costs.cloudflare) }
        : null;

      const flags = [];
      if (costs.at && data.now - costs.at > STALE_MS)
        flags.push(L('costs_stale', { when: dayTime(costs.at) }));
      if (v?.state === 'over')
        flags.push(L('vercel_over', { n: money(v.projected), included: money(v.limit) }));
      if (f.payg?.state === 'over')
        flags.push(
          f.payg.passes
            ? L('upstash_passes', {
                n: money(f.payg.projectedCost),
                target: money(f.payg.target),
                when: shortDay(f.payg.passes),
              })
            : L('upstash_over', { n: money(f.payg.cost), target: money(f.payg.target) }),
        );
      if (f.state === 'over' && !f.payg)
        flags.push(
          f.passes
            ? L('flag_passes', {
                what: L('meter_commands'),
                n: num(f.projected),
                when: shortDay(f.passes),
              })
            : L('flag_over', { what: L('meter_commands'), n: num(f.used) }),
        );
      const cal = data.cal || {};
      el.innerHTML = `${head}
        <p class="st-small">${esc(costs.at ? L('costs_updated', { when: dayTime(costs.at) }) : L('costs_never'))}</p>
        ${totalHtml(v, c, f.payg)}
        ${flags.map((text) => `<div class="us-flag">${esc(text)}</div>`).join('')}
        <ul class="us-list">
          ${v ? vercelHtml(v) : missing('Vercel', costs.vercel)}
          ${c ? cloudflareHtml(c) : missing('Cloudflare', costs.cloudflare)}
          ${upstashHtml(f)}
          ${has(costs.ably) ? ablyHtml(costs.ably) : missing('Ably', costs.ably)}
          ${linkHtml('Claude', COST_PAGES.claude, 'open_cost')}
          ${linkHtml('Gemini', COST_PAGES.gemini, 'open_usage')}
        </ul>
        ${more('days', L('days_title'), daysHtml(data))}
        ${more('parts', L('parts_title'), `${partsHtml(data.days[0])}<p class="st-small">${esc(L('parts_cpu_note'))}</p>`)}
        ${more(
          'line',
          L('upstash_form_title'),
          `<p class="st-small">${esc(L('line_upstash_help'))} ${esc(L('upstash_plan_help'))}</p>
        <form class="us-form">
          <label>${esc(L('field_upstash_plan'))}<select name="upstashPlan">
            <option value="free">${esc(L('free_plan'))}</option>
            <option value="payg"${f.payg ? ' selected' : ''}>${esc(L('payg_plan'))}</option>
          </select></label>
          ${f.payg ? `<label>${esc(L('field_upstash_target'))}<input name="upstashTarget" inputmode="decimal" autocomplete="off" placeholder="${esc(f.payg.target)}"></label>` : ''}
          <label>${esc(L('field_commands'))}<input name="commands" inputmode="numeric" autocomplete="off" placeholder="${esc(num(f.used))}"></label>
          <label>${esc(L('field_upstash_day'))}<input name="upstashDay" inputmode="numeric" autocomplete="off" placeholder="${esc(cal.upstashDay || 1)}"></label>
          <button type="submit" class="btn btn-secondary"${busy ? ' disabled' : ''}>${esc(L('save'))}</button>
        </form>
        ${apart(data)}`,
        )}
        ${note ? `<p class="st-small" role="status">${esc(note)}</p>` : ''}
        <div class="sc-tools">
          <button type="button" class="btn btn-secondary sc-filter us-reload"${busy ? ' disabled' : ''}>${ic('refresh')}${esc(L('reload'))}</button>
        </div>`;
      el.querySelector('.us-reload').addEventListener('click', load);
      el.querySelector('.us-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const q = new URLSearchParams({ usage: 'calibrate' });
        const plan = f.payg ? 'payg' : 'free';
        for (const [k, val] of new FormData(e.target))
          if (String(val).trim() && !(k === 'upstashPlan' && val === plan))
            q.set(k, String(val).trim());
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
