// api/_phone_charts.js
// The Alliance Dashboard's charts, made small for the officers' widget on a phone
// (api/_phone_officers.js): each as the few numbers the widget draws. The rules are those of
// js/dashboard-widgets.js (which column, what order, how a number is written).
// Only names go to a phone: a player's or alliance's ID in a sheet becomes their name, or
// "Unknown".
import { idOf, wantedIds, resolveIds } from './_chart_labels.js';
import { layoutOrder } from './_dashboard.js';

const MOST = { rows: 25, points: 40, lines: 6, columns: 6 };

/** js/dashboard-widgets.js number() */
export function number(cell) {
  const text = String(cell ?? '').replace(/[\s,]/g, '');
  const part = text.match(/^(\d*\.?\d+)\/\d*\.?\d+$/);
  if (part) return Number(part[1]);
  const m = text.match(/^([-+]?\d*\.?\d+)([kmbt%])?$/i);
  if (!m) return NaN;
  return Number(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[(m[2] || '').toLowerCase()] || 1);
}

/** js/dashboard-widgets.js short(), always in English */
export function short(n) {
  if (!Number.isFinite(n)) return '–';
  const a = Math.abs(n);
  const f = (v, s) => `${(Math.round(v * 10) / 10).toLocaleString('en-GB')}${s}`;
  if (a >= 1e9) return f(n / 1e9, 'B');
  if (a >= 1e6) return f(n / 1e6, 'M');
  if (a >= 1e4) return f(n / 1e3, 'K');
  return (Math.round(n * 100) / 100).toLocaleString('en-GB');
}

const clip = (v, n = 40) =>
  String(v ?? '')
    .trim()
    .slice(0, n);
const round = (n) => Math.round(n * 1000) / 1000;
const sum = (list) => list.reduce((t, v) => t + (v > 0 ? v : 0), 0);
/** A column of IDs, by its heading; and a cell that could only be a player's (11 digits). */
const ID_COLUMN = /(^|[^\p{L}])(u|p|player |alliance )?ids?($|[^\p{L}])/iu;
const LIKE_ID = /^\d{10,12}$/;

/**
 * A colour, by the rules of js/dashboard-widgets.js paint(). The phone has the theme, so it gets
 * which colour, not what it looks like (Charts.java): 's0' to 's5' the theme's, 'd0' to 'd5' the
 * clearly different ones for four series or more, 'r0.35' red to green (options.scale), or an
 * alliance's own. `k`: which of `n` series; `name`: what it stands for.
 */
function colour(w, k, n, name, allyOf, frac) {
  const f = frac ?? (n > 1 ? k / (n - 1) : undefined);
  if (w.options?.scale && f !== undefined)
    return `r${round(Math.min(1, Math.max(0, w.options.reverse ? 1 - f : f)))}`;
  return allyOf(name) || `${n >= 4 ? 'd' : 's'}${k % 6}`;
}

/** Each row's place among them by its number, 0 to 1, ties sharing one (bySize() there). */
function places(list) {
  const known = list.filter(Number.isFinite);
  const at = (v) =>
    known.filter((x) => x < v).length + (known.filter((x) => x === v).length - 1) / 2;
  const lo = known.length ? at(Math.min(...known)) : 0;
  const hi = known.length ? at(Math.max(...known)) : 0;
  return (v) => (hi > lo ? (at(v) - lo) / (hi - lo) : 0.5);
}

/**
 * One chart for the phone, or null when it has nothing to draw. `nameOf(cell)`: see below;
 * `allyOf(name)`: the colour of the alliance a "[TAG] …" names, or ''.
 */
export function phoneChart(w, nameOf = (cell) => clip(cell), allyOf = () => '') {
  const o = w.options || {};
  const cols = w.data?.columns || [];
  const data = w.data?.rows || [];
  const label = o.labelCol ?? 0;
  const base = { title: clip(w.title, 80) };
  const tab = clip(w.data?.tab);

  if (w.type === 'table') {
    const shown = cols
      .map((c, i) => i)
      .filter((i) => i === label || !ID_COLUMN.test(cols[i]))
      .slice(0, MOST.columns);
    if (!shown.length || !data.length) return null;
    const cell = (r, i) => (i === label ? nameOf(r[i]) : LIKE_ID.test(r[i]) ? '' : clip(r[i]));
    return {
      ...base,
      type: 'table',
      sub: tab,
      columns: shown.map((i) => clip(cols[i])),
      rows: data.slice(0, MOST.rows).map((r) => shown.map((i) => cell(r, i))),
      of: data.length,
      // The rows the chart marks (its options: a column and the least to reach)
      hits: data
        .slice(0, MOST.rows)
        .map((r, i) => (number(r[o.highlightCol]) >= o.highlightMin ? i : -1))
        .filter((i) => i >= 0),
    };
  }

  const values = (o.valueCols?.length ? o.valueCols : [label === 1 ? 0 : 1]).filter(
    (c) => c < cols.length,
  );
  let names;
  let rows;
  if (o.swap && (w.type === 'line' || w.type === 'bar')) {
    // The columns are the points; the rows picked by name are the lines
    const key = (v) => String(v ?? '').trim();
    let picked = (o.rowNames || [])
      .map((n) => data.findIndex((r) => key(r[label]) === key(n)))
      .filter((i, at, all) => i >= 0 && all.indexOf(i) === at);
    if (!picked.length) picked = data.slice(0, 3).map((_, i) => i);
    names = picked.map((i) => nameOf(data[i][label]));
    rows = values.map((c) => ({
      label: clip(cols[c]),
      values: picked.map((i) => number(data[i][c])),
    }));
  } else {
    names = values.map((c) => clip(cols[c]));
    rows = data.map((r) => ({
      label: nameOf(r[label]),
      values: values.map((c) => number(r[c])),
      cells: r,
    }));
  }
  if (!names.length) return null;

  if (w.type === 'line') {
    const last = rows.slice(-MOST.points);
    const lines = names
      .map((name, k) => ({
        name,
        color: colour(w, k, names.length, name, allyOf),
        values: last.map((r) => (Number.isFinite(r.values[k]) ? r.values[k] : null)),
      }))
      .filter((l) => l.values.some((v) => v !== null));
    if (last.length < 2 || !lines.length) return null;
    return {
      ...base,
      type: 'line',
      sub: tab,
      labels: last.map((r) => r.label),
      lines: lines.slice(0, MOST.lines),
      of: lines.length,
    };
  }

  // A row: its name, its bar's length and its number; then its bar's parts, each a length and a
  // colour (LA Hub 0.8 draws the length alone, and says `sub`; later ones say `note`)
  const bars = (list, { sub, note = '', stack, keys } = {}) =>
    list.length
      ? {
          ...base,
          type: 'bars',
          sub: [clip(sub, 60), tab].filter(Boolean).join(' · '),
          note: [clip(note, 60), tab].filter(Boolean).join(' · '),
          ...(keys && { stack, keys }),
          rows: list
            .slice(0, MOST.rows)
            .map(([name, part, text, parts]) => [
              name,
              round(Math.min(1, Math.max(0, part || 0))),
              text,
              parts.map(([v, c]) => [round(Math.min(1, Math.max(0, v || 0))), c]),
            ]),
          of: list.length,
        }
      : null;
  if (w.type === 'pie') {
    let parts = rows
      .map((r) => [r.label, r.values[0]])
      .filter((p) => p[1] > 0)
      .sort((a, b) => b[1] - a[1]);
    if (parts.length > 7)
      parts = [...parts.slice(0, 6), ['Other', sum(parts.slice(6).map((p) => p[1]))]];
    const total = sum(parts.map((p) => p[1]));
    const sub = `${names[0]}, ${short(total)} in all`;
    return bars(
      parts.map(([name, v], i) => [
        name,
        v / total,
        `${Math.round((v / total) * 100)}%`,
        [[v / total, allyOf(name) || `s${i % 6}`]],
      ]),
      { sub, note: sub },
    );
  }
  if (w.type === 'progress') {
    const parts = rows
      .map((r) => {
        const target = o.targetCol !== undefined ? number(r.cells[o.targetCol]) : Number(o.target);
        return [r.label, target > 0 ? r.values[0] / target : NaN];
      })
      .filter((p) => Number.isFinite(p[1]))
      .sort((a, b) => b[1] - a[1]);
    const done = parts.filter((p) => p[1] >= 1).length;
    const sub = `${done} of ${parts.length} reached the target`;
    return bars(
      parts.map(([name, v]) => [
        name,
        v,
        `${v >= 1 ? '✓ ' : ''}${Math.round(v * 100)}%`,
        [[v, o.scale ? colour(w, 0, 1, '', allyOf, v) : v >= 1 ? 's0' : 's1']],
      ]),
      { sub, note: sub },
    );
  }
  if (w.type !== 'bar') return null;

  const many = names.length > 1;
  const stacked = ['sum', 'percent'].includes(o.stacked) ? o.stacked : '';
  let shown = rows.filter((r) => r.values.some(Number.isFinite));
  const size = (r) => (many || stacked ? sum(r.values) : r.values[0] || 0);
  if (o.order === 'desc') shown = [...shown].sort((a, b) => size(b) - size(a));
  if (o.order === 'asc') shown = shown.filter((r) => size(r) > 0).sort((a, b) => size(a) - size(b));
  if (o.limit > 0) shown = shown.slice(0, o.limit);
  // Best first, unless they stand in the sheet's order there too (upright bars that fit a phone)
  if (!stacked && !o.order && !(o.vertical && shown.length <= 8))
    shown = [...shown].sort((a, b) => (b.values[0] || 0) - (a.values[0] || 0));
  if (stacked === 'percent') shown = shown.filter((r) => size(r) > 0);
  const place = places(shown.map((r) => r.values[0]));
  const most = Math.max(
    ...shown.map((r) => (stacked ? size(r) : Math.max(...r.values.filter(Number.isFinite)))),
    0,
  );
  const n = names.length;
  const paint = (r, k) =>
    colour(
      w,
      k,
      n,
      n > 1 ? names[k] : r.label,
      allyOf,
      n === 1 && !stacked ? place(r.values[0]) : undefined,
    );
  return bars(
    shown.map((r) => {
      const whole = (stacked === 'percent' ? size(r) : most) || 1;
      const first = r.values[0] / whole;
      const text =
        stacked === 'percent'
          ? `${Math.round((first || 0) * 100)}%`
          : short(stacked ? size(r) : r.values[0]);
      const parts = r.values.map((v, k) => [v / whole, paint(r, k)]);
      return [r.label, stacked === 'sum' ? size(r) / whole : first, text, parts];
    }),
    {
      sub:
        stacked === 'percent'
          ? `${names[0]}, share`
          : stacked
            ? names.join(' + ')
            : many
              ? `${names[0]} (1 of ${n})`
              : names[0],
      note: many ? '' : names[0],
      stack: stacked || 'group',
      keys: many && names.map((name, k) => [name, colour(w, k, n, name, allyOf)]),
    },
  );
}

/**
 * All of a dashboard's charts, in the page's order. `readIndex`, `readAids`: as resolveIds
 * (api/_chart_labels.js) takes them.
 */
export async function phoneCharts(dashboard, { tag, alliances, readIndex, readAids }) {
  const all = dashboard.widgets || [];
  const order = layoutOrder(
    dashboard.layout,
    all.map((w) => w.id),
  );
  const widgets = [...all].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const ids = await resolveIds(wantedIds(widgets), { tag, readIndex, readAids, alliances });
  // As setAllianceColours and allyColour in js/dashboard-widgets.js
  const allyOf = (name) => {
    const tag = /^\s*\[([^[\]]{1,16})\]/.exec(String(name ?? ''))?.[1].trim();
    if (!tag) return '';
    const alike = Object.keys(alliances || {}).filter((t) => t.toLowerCase() === tag.toLowerCase());
    const own = alliances?.[tag] || (alike.length === 1 ? alliances[alike[0]] : null);
    return /^#[0-9a-f]{6}$/i.test(own?.color || '') ? own.color.toLowerCase() : '';
  };
  const out = [];
  for (const w of widgets) {
    const kind = w.options?.labelKind;
    const nameOf = (cell) => {
      const id = kind ? idOf(cell, kind) : '';
      if (id && kind === 'player') return clip(ids.players[id]?.name || 'Unknown');
      if (id) return ids.alliances[id] ? `[${ids.alliances[id].tag}]` : 'Unknown';
      return LIKE_ID.test(String(cell ?? '').trim()) ? 'Unknown' : clip(cell);
    };
    try {
      const chart = phoneChart(w, nameOf, allyOf);
      if (chart) out.push(chart);
    } catch (err) {
      console.warn('A chart was left out for the phones:', err.message);
    }
  }
  return out;
}
