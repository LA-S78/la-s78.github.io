// api/_dashboard.js
// The Alliance Dashboard's data and rules (api/dashboard.js is the endpoint). Helpers, not
// an endpoint.
//
// Storage: one Gist file per alliance, `dashboard-<TAG>.json` (docs/DECISIONS.md,
// "Alliance Dashboard"): small files keep every page's Gist read fast, stay well under
// GitHub's 1 MB per-file limit, and two alliances editing at once never touch the same file.

import { getAllianceNominationQuota, quotaIfWon } from './_reward_quota.js';
import { chestCounts } from './_nomination_assign.js';
import { describeRewardPeriod } from './_reward_period.js';
import { sourceRequest, MAX_TABS } from './_google_source.js';
import { say } from './_messages.js';
import { findTag } from './_alliances.js';
import { dashboardsById, tagFile } from './_dashboard_ids.js';
import { LABEL_KINDS } from './_chart_labels.js';

/** Most bytes one alliance's dashboard file may hold (thousands of table rows). */
// 150 KB at first; 250 KB from 2026-11-23 (owner), for charts across tabs. Every Gist read
// downloads every file, so this stays well under GitHub's 1 MB per file
export const MAX_DASHBOARD_BYTES = 250 * 1024;

/** The alliance's key in map-state.json for a tag written another way, or null (findTag). */
export function findAllianceKey(alliances = {}, tag) {
  return findTag(Object.keys(alliances || {}), tag);
}

/**
 * The Gist file holding an alliance's dashboard: its letters and digits (RÂVN -> RAVN;
 * RavN for RâvN, beside RÂVN: tagSlug). `alliances` is map-state.json's list. Once a Steward
 * has moved dashboards to IDs (alliance IDs step 5, api/_dashboard_ids.js), the file is named
 * after the alliance's ID instead (`gist` tells which).
 */
export function dashboardFile(tag, alliances = {}, gist = null) {
  const key = alliances?.[tag] ? tag : findAllianceKey(alliances, tag);
  if (gist && dashboardsById(gist)) {
    const id = key ? alliances[key]?.id : null;
    if (id) return `dashboard-${id}.json`;
  }
  // (two alliances whose tags come to one name don't share the file: tagFile)
  return tagFile(key || tag, alliances, gist);
}

/**
 * The roster's Refresh button (owner, 2026-11-19): a live lookup from the game, shared by the
 * alliance's leaders, at most REFRESH_PER_DAY a day (from the 00:00 GT reset) and one every
 * REFRESH_COOLDOWN_MIN minutes, so the tracker's 1,000 requests a day are never at risk.
 * Kept in the dashboard file as settings.rosterRefresh = { day, count, lastAt }.
 */
export const REFRESH_PER_DAY = 15;
export const REFRESH_COOLDOWN_MIN = 10;

/** The game day (GT, UTC-2) of a time, as YYYY-MM-DD. */
const gameDay = (ms) => new Date(ms - 2 * 3600000).toISOString().slice(0, 10);

/** Where the alliance stands: { left, waitMinutes, lastAt }. */
export function refreshState(settings = {}, now = Date.now()) {
  const r = settings.rosterRefresh || {};
  const used = r.day === gameDay(now) ? Number(r.count) || 0 : 0;
  const last = Date.parse(r.lastAt || '');
  const waitMs = Number.isFinite(last) ? last + REFRESH_COOLDOWN_MIN * 60000 - now : 0;
  return {
    left: Math.max(0, REFRESH_PER_DAY - used),
    max: REFRESH_PER_DAY,
    waitMinutes: waitMs > 0 ? Math.ceil(waitMs / 60000) : 0,
    lastAt: Number.isFinite(last) ? r.lastAt : null,
  };
}

/** The settings after one more refresh at `now`. */
export function countRefresh(settings = {}, now = Date.now()) {
  const r = settings.rosterRefresh || {};
  const day = gameDay(now);
  const count = (r.day === day ? Number(r.count) || 0 : 0) + 1;
  return { ...settings, rosterRefresh: { day, count, lastAt: new Date(now).toISOString() } };
}

/**
 * An alliance's stored dashboard, filled in with defaults. `settings` and `tickets` are kept
 * for later features (e.g. help tickets) so they can be added without changing the format.
 */
export function readDashboard(gistFileJson, tag) {
  const d = gistFileJson && typeof gistFileJson === 'object' ? gistFileJson : {};
  return {
    alliance: tag,
    widgets: Array.isArray(d.widgets) ? d.widgets : [],
    settings: d.settings && typeof d.settings === 'object' ? d.settings : {},
    tickets: d.tickets ?? null,
    caravan: readCaravan(d.caravan),
    // The order of the page's cards (2026-11-23): see layoutOrder()
    layout: Array.isArray(d.layout)
      ? d.layout.filter((k) => typeof k === 'string' && k.length <= 40).slice(0, 80)
      : [],
    updatedAt: d.updatedAt || null,
    updatedBy: d.updatedBy || null,
  };
}

/**
 * What a viewer may see of a dashboard. Members get only what leadership marked for all
 * members; leaders (R4/R5/officers) and Stewards get everything. Enforced here, on the
 * server, so hidden parts never reach a member's browser.
 */
/** The caravan sync key as the page sees it: no hash. */
export const publicKeyRecord = (k) => ({ at: k.at, by: k.by, end: k.end });

/**
 * A chart as a member gets it: without where its numbers come from. The sheet's or Doc's
 * link opens the whole file to anyone who has it (review, 2026-12-23: a members' chart of one
 * range gave every member the officers' sheet), so members get only its kind (the page says
 * "Google Sheet · synced …") and not who last edited the chart.
 */
const memberWidget = ({ source, updatedBy: _by, ...w }) => ({
  ...w,
  ...(w.type !== 'table' && w.data ? { data: drawnData(w) } : {}),
  ...(source ? { source: { kind: source.kind } } : {}),
});

/**
 * A chart's table as a member gets it: only the columns the chart draws (its names column,
 * its number columns, a progress chart's target column), the others emptied in place so the
 * options' column numbers still hold (review, 2026-12-24: a chart of one column of a wide
 * range gave every member the whole range, the officers' notes and Duel Tools' Player ID
 * column with it). A table shows every column, so a table shared with members is sent whole.
 */
function drawnData(w) {
  const o = w.options || {};
  const drawn = new Set(
    [o.labelCol ?? 0, ...(Array.isArray(o.valueCols) ? o.valueCols : []), o.targetCol].filter(
      Number.isInteger,
    ),
  );
  const only = (row) => (Array.isArray(row) ? row.map((v, i) => (drawn.has(i) ? v : '')) : row);
  return {
    ...w.data,
    columns: only(w.data.columns),
    rows: Array.isArray(w.data.rows) ? w.data.rows.map(only) : w.data.rows,
  };
}

export function visibleDashboard(dashboard, leader) {
  const widgets = leader
    ? dashboard.widgets
    : dashboard.widgets.filter((w) => w?.visibility === 'members').map(memberWidget);
  const out = {
    alliance: dashboard.alliance,
    widgets,
    layout: dashboard.layout || [],
    updatedAt: dashboard.updatedAt,
  };
  if (leader) {
    // The caravan sync key's hash stays on the server (Gemini's review, 2026-11-27): the page
    // shows only when it was made, by whom, and its last characters
    const { caravanKey, ...settings } = dashboard.settings || {};
    out.settings = caravanKey ? { ...settings, caravanKey: publicKeyRecord(caravanKey) } : settings;
  }
  // The Caravan Rotor: leaders always; members only when leaders let them (read-only, and
  // without which officer ticked each name).
  const c = dashboard.caravan;
  if (leader) {
    // The log (for the sheet's sync) stays on the server: the page doesn't need it
    const { log: _log, ...rest } = c;
    out.caravan = rest;
  } else if (c.membersCanView) {
    out.caravan = {
      membersCanView: true,
      weekStartedAt: c.weekStartedAt,
      roster: c.roster.map(({ id, name, from, to, picked }) => ({
        id,
        name,
        from,
        to,
        picked: picked ? { at: picked.at } : null,
      })),
    };
  }
  return out;
}

/**
 * Who is looking, from the signed login pass: 'member' (sees members-only parts),
 * 'leader' (R4, R5 or an alliance officer: sees everything), 'steward' (any alliance).
 * canNominate: R5s and Stewards may open the nomination page from the dashboard (owner
 * decision); R4s and officers see the status and use /nominate in Discord.
 */
export function viewerAccess(session, steward) {
  const leader = steward || session.role === 'R4' || session.role === 'R5';
  return {
    tier: steward ? 'steward' : leader ? 'leader' : 'member',
    leader,
    canNominate: steward || session.role === 'R5',
  };
}

/**
 * The officers' weekly reward card: the period, set 2's state, this alliance's chests now
 * and if won, buyout changes, and whether its list was sent.
 */
export function rewardStatus({ tag, rewardsData, mapState, nominations, period }) {
  const current = !period.open || !rewardsData.period || rewardsData.period.id === period.id;
  const view = current ? rewardsData : { ...rewardsData, mode: 'standard', period: null };
  const quota = getAllianceNominationQuota(tag, view, mapState);
  const entry = current ? nominations?.[tag] : null;
  const chests = chestCounts(quota, quota.isKW);
  const count = (c) =>
    Object.values(c || {}).reduce(
      (sum, pool) => sum + Object.values(pool || {}).reduce((a, n) => a + Number(n || 0), 0),
      0,
    );
  return {
    period: describeRewardPeriod(period, rewardsData),
    rank: Number.isFinite(quota.rank) && quota.rank <= 50 ? quota.rank : null,
    chests,
    chestsIfWon: chestCounts(quotaIfWon(tag, view, mapState), true),
    totalNow: count(chests),
    hasBuyoutBonus: Boolean(quota.hasBuyoutBonus),
    isWloDeducted: Boolean(quota.isWloDeducted),
    buyoutThreat: quota.buyoutDetails?.threat || null,
    nomination: entry
      ? {
          submitted: true,
          ranked: Array.isArray(entry.ranked) ? entry.ranked.length : 0,
          reserves: Array.isArray(entry.reserves) ? entry.reserves.length : 0,
          unfilled: Number(entry.unfilled || 0),
          submittedAt: entry.submittedAt || null,
        }
      : { submitted: false },
  };
}

// ---------------------------------------------------------------------------------------
// Widgets: charts and tables leaders add to their dashboard.

/** Limits per alliance, so a giant sheet can't bloat the Gist. */
export const LIMITS = Object.freeze({
  widgets: 20,
  rows: 500,
  columns: 40, // a weekly sheet gains a column each week; the 250 KB cap still applies
  cellChars: 100,
  titleChars: 80,
  noteChars: 400,
});

export const WIDGET_TYPES = ['bar', 'line', 'pie', 'progress', 'table'];

const clip = (v, n) =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .slice(0, n);
const colIndex = (v, columns) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n < columns ? n : null;
};

/** "22,153,591" → "22153591": a number without its separators, to keep older tabs small. */
const compact = (cell) =>
  /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cell) ? cell.replace(/,/g, '') : cell;

/**
 * An older tab's rows, full width, from either form: as read from the sheet ({ rows }) or as
 * stored ({ cols, text }: the columns kept, then one line per row, cells split by tabs).
 */
export function olderRows(t, width) {
  if (Array.isArray(t.rows)) return t.rows.filter(Array.isArray);
  if (typeof t.text !== 'string' || !Array.isArray(t.cols)) return [];
  const cols = t.cols.map(Number);
  return t.text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const cells = line.split('\t');
      const row = Array(width).fill('');
      cols.forEach((c, k) => {
        if (Number.isInteger(c) && c >= 0 && c < width) row[c] = cells[k] ?? '';
      });
      return row;
    });
}

/**
 * A chart across tabs keeps the newest tab as its rows (as any chart), and the older tabs,
 * oldest first, as `older`: [{ name, cols, text }], with only the columns the chart uses (the
 * label and the numbers), numbers without separators, one line of text per row. Stored as
 * rows of cells, eight weeks of a 90-player sheet took 139 KB (the file is saved spaced out,
 * a line per cell); this way about 57 KB.
 */
/**
 * Charts that can read the same range from several tabs (2026-11-23: bar first, then pie, line
 * and table, owner request), and the views each offers besides the tab itself ('latest'):
 * totals by tab and one name by tab (along the bottom: bar, line), each name's total or average
 * over the tabs (bar, pie, table). A line chart across tabs is the unswapped kind (its rows are
 * the names); progress bars aren't (each tab has its own target). js copy: TAB_VIEWS in
 * js/dashboard-widgets.js.
 */
export const TAB_VIEWS = Object.freeze({
  bar: ['weeks', 'player', 'total', 'average'],
  pie: ['total', 'average'],
  line: ['weeks', 'player'],
  table: ['total', 'average'],
});
const tabsAllowed = (type, swap) => Boolean(TAB_VIEWS[type]) && !(type === 'line' && swap);

function tabsData(source, data, columns, options, type) {
  if (!source.tabs) return {};
  // A table shows every column; a chart only its label and numbers
  const cols =
    type === 'table' ? columns.map((_, i) => i) : [options.labelCol, ...options.valueCols];
  const cell = (v) =>
    compact(
      clip(v, LIMITS.cellChars)
        .replace(/[\t\n\r]+/g, ' ')
        .trim(),
    );
  const older = (Array.isArray(data.older) ? data.older : [])
    .filter((t) => t && typeof t === 'object')
    .slice(-(MAX_TABS - 1))
    .map((t) => ({
      name: clip(t.name, 100).trim(),
      cols,
      text: olderRows(t, columns.length)
        .slice(0, LIMITS.rows)
        .map((r) => cols.map((i) => cell(r[i])))
        // A row with no numbers (a name only) isn't drawn in any view
        .filter((r) => r.slice(1).some((v) => v !== ''))
        .map((r) => r.join('\t'))
        .join('\n'),
    }));
  // Tabs that couldn't be read at the last load or sync: shown to leaders on the chart
  // (owner, 2026-11-23), until the next one
  const skipped = (Array.isArray(data.skipped) ? data.skipped : [])
    .slice(0, MAX_TABS)
    .map((n) => clip(n, 100).trim())
    .filter(Boolean);
  return { tab: clip(data.tab, 100).trim(), older, ...(skipped.length ? { skipped } : {}) };
}

/**
 * Checks a widget sent from the editor and returns { widget } (cleaned: only known fields,
 * text trimmed to the limits) or { error } (a message for the leader).
 * Shape: { id, type, title, note, visibility: 'members'|'r4_only', source: { kind: 'paste' },
 *   data: { columns: [...], rows: [[...], ...] }, options: { labelCol, valueCols, vertical,
 *   donut, target, targetCol, highlightCol, highlightMin } }
 */
export function cleanWidget(input, { actor = '', now = new Date().toISOString() } = {}) {
  const w = input && typeof input === 'object' ? input : {};
  if (!WIDGET_TYPES.includes(w.type)) return { error: say('api_dashboard.choose_type') };
  const title = clip(w.title, LIMITS.titleChars).trim();
  if (!title) return { error: say('api_dashboard.title_needed') };

  const data = w.data && typeof w.data === 'object' ? w.data : {};
  const rawColumns = Array.isArray(data.columns) ? data.columns : [];
  const rawRows = Array.isArray(data.rows) ? data.rows : [];
  if (rawColumns.length > LIMITS.columns) {
    return {
      error: say('api_dashboard.too_many_columns', {
        max: LIMITS.columns,
        count: rawColumns.length,
      }),
    };
  }
  if (rawRows.length > LIMITS.rows) {
    return {
      error: say('api_dashboard.too_many_rows', { max: LIMITS.rows, count: rawRows.length }),
    };
  }
  const columns = rawColumns.map(
    (c, i) => clip(c, LIMITS.cellChars).trim() || say('api_dashboard.column_name', { n: i + 1 }),
  );
  if (!columns.length) return { error: say('api_dashboard.paste_first') };
  const rows = rawRows
    .filter(Array.isArray)
    .map((r) => columns.map((_, i) => clip(r[i], LIMITS.cellChars).trim()))
    .filter((r) => r.some((cell) => cell !== ''));
  if (!rows.length) return { error: say('api_dashboard.no_data_rows') };

  const o = w.options && typeof w.options === 'object' ? w.options : {};
  const options = { labelCol: colIndex(o.labelCol, columns.length) ?? 0 };
  const valueCols = (Array.isArray(o.valueCols) ? o.valueCols : [])
    .map((v) => colIndex(v, columns.length))
    .filter((v) => v !== null && v !== options.labelCol);
  // Swapped (line/bar): the columns are the points along the bottom (weeks), so any
  // number of them; the lines are rows picked by their label (up to 6, one per colour).
  const swap = (w.type === 'line' || w.type === 'bar') && Boolean(o.swap);
  options.valueCols = [...new Set(valueCols)].slice(0, swap ? LIMITS.columns : 6);
  if (swap) {
    options.swap = true;
    const names = (Array.isArray(o.rowNames) ? o.rowNames : [])
      .map((n) => clip(n, LIMITS.cellChars).trim())
      .filter(Boolean);
    options.rowNames = [...new Set(names)].slice(0, 6);
  }
  if (w.type !== 'table' && !options.valueCols.length) {
    if (columns.length < 2) return { error: say('api_dashboard.needs_numbers') };
    options.valueCols = [options.labelCol === 1 ? 0 : 1];
  }
  if (w.type === 'bar') {
    options.vertical = Boolean(o.vertical);
    // Stacked: 'sum' (totals) or 'percent' (each bar to 100%).
    if (o.stacked === 'sum' || o.stacked === 'percent') options.stacked = o.stacked;
    // The order of the bars (by their total) and how many to show (2026-11-23)
    if (o.order === 'desc' || o.order === 'asc') options.order = o.order;
    const limit = parseInt(o.limit, 10);
    if (limit > 0) options.limit = Math.min(100, limit);
    // "Compare two" for viewers (2026-11-23): ticked per chart
    if (o.compare && !swap) options.compare = true;
  }
  // scale: traffic-light colours, red (low) → yellow → green (high).
  if ((w.type === 'bar' || w.type === 'progress') && o.scale) {
    options.scale = true;
    // reverse: for numbers where low is good (deaths, losses): green (low) → red (high).
    if (o.reverse) options.reverse = true;
  }
  if (w.type === 'pie') options.donut = o.donut !== false;
  // The names column holds the game's player or alliance IDs (2026-12-01): drawn as their
  // names and pictures (api/_dashboard_ids.js). A table's is its labelCol too.
  if (LABEL_KINDS.includes(o.labelKind)) options.labelKind = o.labelKind;
  // Compare for pies and swapped line charts too (owner, 2026-11-23)
  if (o.compare && (w.type === 'pie' || (w.type === 'line' && swap))) options.compare = true;
  if (w.type === 'progress') {
    const target = Number(o.target);
    const targetCol = colIndex(o.targetCol, columns.length);
    if (targetCol !== null) options.targetCol = targetCol;
    else if (Number.isFinite(target) && target > 0) options.target = target;
    else return { error: say('api_dashboard.needs_target') };
  }
  if (w.type === 'table') {
    const hc = colIndex(o.highlightCol, columns.length);
    const min = Number(o.highlightMin);
    if (hc !== null && Number.isFinite(min))
      Object.assign(options, { highlightCol: hc, highlightMin: min });
  }

  // Where the data comes from: pasted, or a Google Sheet / Doc it can be synced from again.
  let source = { kind: 'paste' };
  let syncedAt;
  if (w.source && (w.source.kind === 'sheet' || w.source.kind === 'doc')) {
    const src = {
      kind: w.source.kind,
      url: clip(w.source.url, 500).trim(),
      ...(w.source.kind === 'sheet'
        ? {
            sheet: clip(w.source.sheet, 100).trim(),
            range: clip(w.source.range, 20).trim(),
            // Set up with the sheet preview: the range's first row is the header (2026-11-23)
            ...(w.source.headerRows === 1 ? { headerRows: 1 } : {}),
          }
        : { table: Math.max(1, Math.min(50, parseInt(w.source.table, 10) || 1)) }),
    };
    // Across tabs (2026-11-23): the same range from the newest `count` tabs whose names match
    // `pattern`; the chart types in TAB_VIEWS
    if (tabsAllowed(w.type, options.swap) && w.source.kind === 'sheet' && w.source.tabs) {
      const pattern = clip(w.source.tabs.pattern, 40).trim();
      if (pattern) {
        src.tabs = {
          pattern,
          count: Math.max(2, Math.min(MAX_TABS, parseInt(w.source.tabs.count, 10) || 8)),
        };
      }
    }
    const req = sourceRequest(src);
    if (req.error) return { error: req.error };
    source = src;
    syncedAt = !Number.isNaN(Date.parse(w.syncedAt)) ? new Date(w.syncedAt).toISOString() : now;
  }

  if (source.tabs) {
    // The view a viewer starts on (each can switch): this tab, the totals by tab, one row
    // (player) across the tabs, or each row's average across them
    if (TAB_VIEWS[w.type].includes(o.view)) options.view = o.view;
  }
  if (o.view === 'compare' && options.compare) options.view = 'compare';

  const id = /^w_[a-z0-9]{4,20}$/.test(String(w.id || ''))
    ? w.id
    : `w_${Math.random().toString(36).slice(2, 10)}`;
  return {
    widget: {
      id,
      type: w.type,
      title,
      note: clip(w.note, LIMITS.noteChars).trim(),
      visibility: w.visibility === 'members' ? 'members' : 'r4_only',
      source,
      ...(syncedAt ? { syncedAt } : {}),
      data: { columns, rows, ...tabsData(source, data, columns, options, w.type) },
      options,
      updatedAt: now,
      updatedBy: clip(actor, 60),
    },
  };
}

/**
 * The dashboard's own cards (owner request, 2026-11-23). Two groups since 2026-11-27 (owner
 * request): the tools always come first, then the charts (Alliance growth and the alliance's
 * own charts); cards move only within their group.
 */
export const BUILT_INS = Object.freeze(['rewards', 'caravan', 'roster', 'migration', 'growth']);
// 'migration': the server migration tool's tables shared with the alliance (officers only)
export const TOOL_KEYS = Object.freeze(['rewards', 'caravan', 'roster', 'migration']);
export const groupOf = (key) => (TOOL_KEYS.includes(key) ? 'tools' : 'charts');

/**
 * The order of the page's cards: the tools, then the charts, each in the saved `layout`'s
 * order (built-in keys and chart ids), keeping only those that exist. A tool it doesn't name
 * goes first (in the default order); so does a chart it doesn't name (a new one), at the top
 * of the charts where it's seen. js copy: portal/dashboard.html layoutOrder().
 */
export function layoutOrder(layout, widgetIds) {
  const known = new Set([...BUILT_INS, ...widgetIds]);
  const named = [...new Set((layout || []).filter((k) => known.has(k)))];
  const charts = ['growth', ...widgetIds];
  return [
    ...TOOL_KEYS.filter((k) => !named.includes(k)),
    ...named.filter((k) => groupOf(k) === 'tools'),
    ...charts.filter((k) => !named.includes(k)),
    ...named.filter((k) => groupOf(k) === 'charts'),
  ];
}

/**
 * A chart as another save, landing in the same moment as ours, left it: the chart, if it is
 * not the one we read (`was`: its text from `chartText`), else null. `others`: the dashboard
 * file as each of those saves left it, oldest first (api/_gist.js).
 */
export const chartText = (w) => {
  const { updatedAt: _at, updatedBy: _by, ...rest } = w || {};
  return JSON.stringify(rest);
};
export function chartMet(id, was, others = []) {
  let met = null;
  for (const file of others) {
    const w = (Array.isArray(file?.widgets) ? file.widgets : []).find((x) => x?.id === id);
    if (w && chartText(w) !== was) met = w;
  }
  return met;
}

/**
 * Applies an edit to an alliance's stored dashboard (a copy is changed and returned):
 *   { action: 'save-widget', widget } adds it, or replaces the one with the same id;
 *   { action: 'delete-widget', id };  { action: 'move-widget', id, by: -1 | 1 };
 *   { action: 'move-item', key, to } (a card, built-in or chart, trades places with `to`).
 * Returns { dashboard } or { error, status }.
 */
export function applyDashboardEdit(stored, edit, { actor = '', now } = {}) {
  const d = {
    ...stored,
    widgets: [...(stored.widgets || [])],
  };
  if (edit.action === 'save-widget') {
    const { widget, error } = cleanWidget(edit.widget, { actor, now });
    if (error) return { error, status: 400 };
    const at = d.widgets.findIndex((w) => w.id === widget.id);
    // Changed by someone else (or synced) since the editor opened it: said, not overwritten
    // (2026-12-24: the last to save silently replaced the other's chart). The editor sends
    // the `updatedAt` it opened; it leaves it out to replace the chart all the same.
    const opened = edit.widget?.updatedAt;
    if (at >= 0 && opened && d.widgets[at].updatedAt && d.widgets[at].updatedAt !== opened) {
      return {
        error: say('api_dashboard.chart_changed', {
          name: d.widgets[at].updatedBy || say('api_dashboard.chart_changed_someone'),
        }),
        status: 409,
        code: 'chart_changed',
      };
    }
    if (at >= 0) d.widgets[at] = widget;
    else if (d.widgets.length >= LIMITS.widgets) {
      return {
        error: say('api_dashboard.too_many_widgets', { max: LIMITS.widgets }),
        status: 400,
      };
    } else d.widgets.push(widget);
  } else if (edit.action === 'sync-data') {
    // Fresh data from the widget's Google Sheet / Doc (fetched by api/dashboard.js).
    const at = d.widgets.findIndex((w) => w.id === edit.id);
    if (at < 0) return { error: say('api_dashboard.chart_removed'), status: 404 };
    const { widget, error } = cleanWidget(
      { ...d.widgets[at], data: edit.data, syncedAt: now || new Date().toISOString() },
      { actor, now },
    );
    if (error)
      return { error: say('api_dashboard.sheet_unusable', { reason: error }), status: 400 };
    d.widgets[at] = widget;
  } else if (String(edit.action || '').startsWith('caravan-')) {
    const result = applyCaravanEdit(d.caravan, edit, { actor, now });
    if (result.error) return { error: result.error, status: 400 };
    d.caravan = result.caravan;
  } else if (edit.action === 'delete-widget') {
    const before = d.widgets.length;
    d.widgets = d.widgets.filter((w) => w.id !== edit.id);
    if (d.widgets.length === before)
      return { error: say('api_dashboard.chart_already_removed'), status: 404 };
    d.layout = (d.layout || []).filter((k) => k !== edit.id);
  } else if (edit.action === 'move-widget' || edit.action === 'move-item') {
    // Two cards trade places in the page's order (move-item: { key, to }, both a built-in
    // card or a chart id; the page sends the card shown next to it). move-widget ({ id, by })
    // is the older form: the card next to it in the order.
    const order = layoutOrder(
      d.layout,
      d.widgets.map((w) => w.id),
    );
    const key = edit.action === 'move-item' ? edit.key : edit.id;
    const at = order.indexOf(key);
    if (at < 0) return { error: say('api_dashboard.chart_removed'), status: 404 };
    const to =
      edit.action === 'move-item' ? order.indexOf(edit.to) : at + (Number(edit.by) < 0 ? -1 : 1);
    // Tools stay above charts: a card only trades places within its own group
    const sameGroup = to >= 0 && to < order.length && groupOf(order[to]) === groupOf(key);
    if (sameGroup && to !== at) [order[at], order[to]] = [order[to], order[at]];
    d.layout = order;
  } else {
    return { error: say('api_dashboard.unknown_change'), status: 400 };
  }
  d.updatedAt = now || new Date().toISOString();
  d.updatedBy = String(actor).slice(0, 60);
  // As saved (api/_gist.js fileText: without spaces, since 2026-11-23)
  const bytes = Buffer.byteLength(JSON.stringify(d));
  if (bytes > MAX_DASHBOARD_BYTES) {
    return {
      error: say('api_dashboard.too_big', {
        size: Math.round(bytes / 1024),
        max: MAX_DASHBOARD_BYTES / 1024,
      }),
      status: 413,
    };
  }
  return { dashboard: d };
}

// ---------------------------------------------------------------------------------------
// Caravan Rotor: R4s pick who gets each caravan, by who is available, not a fixed queue.
// { membersCanView, weekStartedAt, roster: [{ id, name, from, to, picked: { at, by } | null }],
//   log: [{ name, at, by, week }] }
// log (2026-11-27): every pick, kept through "New week" (newest last, CARAVAN_LIMITS.log at
// most), so the alliance's sheet can take the picks (api/_caravan_export.js) even after
// the rotor moved on. An undo takes its pick back out of the log.
// from/to: an optional Game Time (UTC-2) window, "HH:MM"; to may be empty (a single time).

export const CARAVAN_LIMITS = Object.freeze({ roster: 100, nameChars: 40, log: 400 });

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function readCaravan(c) {
  const v = c && typeof c === 'object' ? c : {};
  return {
    membersCanView: Boolean(v.membersCanView),
    weekStartedAt: v.weekStartedAt || null,
    roster: (Array.isArray(v.roster) ? v.roster : []).filter((p) => p && p.id && p.name),
    log: (Array.isArray(v.log) ? v.log : []).filter((e) => e && e.name && e.at),
  };
}

/** A Game Time like "8", "20", "20:30", "2030" as "HH:MM"; '' when empty; null when invalid. */
export function gameTime(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{1,2})(?::?(\d{2}))?$/);
  if (!m) return null;
  const t = `${m[1].padStart(2, '0')}:${m[2] || '00'}`;
  return HHMM.test(t) ? t : null;
}

/** Applies a Caravan Rotor change (actions starting "caravan-"); { caravan } or { error }. */
export function applyCaravanEdit(
  stored,
  edit,
  { actor = '', now = new Date().toISOString() } = {},
) {
  const c = readCaravan(stored);
  const roster = c.roster.map((p) => ({ ...p }));
  const find = () => roster.findIndex((p) => p.id === edit.id);
  const person = () => {
    const name = clip(edit.name, CARAVAN_LIMITS.nameChars).trim();
    if (!name) return { error: say('api_dashboard.player_name_needed') };
    const from = gameTime(edit.from);
    const to = gameTime(edit.to);
    if (from === null || to === null) return { error: say('api_dashboard.time_format') };
    if (to && !from) return { error: say('api_dashboard.start_time_needed') };
    return { name, from, to };
  };
  switch (edit.action) {
    case 'caravan-add': {
      if (roster.length >= CARAVAN_LIMITS.roster && !roster.some((x) => x.id === edit.id)) {
        return { error: say('api_dashboard.rotor_full', { max: CARAVAN_LIMITS.roster }) };
      }
      const p = person();
      if (p.error) return p;
      const newId = /^p_[a-z0-9]{4,20}$/.test(String(edit.id || ''))
        ? edit.id
        : `p_${Math.random().toString(36).slice(2, 10)}`;
      if (roster.some((x) => x.id === newId)) break; // already added (this save, repeated)
      if (roster.some((x) => x.name.toLowerCase() === p.name.toLowerCase())) {
        return { error: say('api_dashboard.already_in_rotor', { name: p.name }) };
      }
      roster.push({ id: newId, ...p, picked: null });
      break;
    }
    case 'caravan-edit': {
      const at = find();
      if (at < 0) return { error: say('api_dashboard.player_removed') };
      const p = person();
      if (p.error) return p;
      if (roster.some((x, i) => i !== at && x.name.toLowerCase() === p.name.toLowerCase())) {
        return { error: say('api_dashboard.already_in_rotor', { name: p.name }) };
      }
      Object.assign(roster[at], p);
      break;
    }
    case 'caravan-remove': {
      const at = find();
      if (at >= 0) roster.splice(at, 1);
      break;
    }
    case 'caravan-pick':
    case 'caravan-unpick': {
      const at = find();
      if (at < 0) return { error: say('api_dashboard.player_removed') };
      // Picking someone already picked keeps the first pick (two officers tapping at once).
      if (edit.action === 'caravan-pick' && !roster[at].picked) {
        roster[at].picked = { at: now, by: clip(actor, 60) };
        c.log = [
          ...c.log,
          { name: roster[at].name, at: now, by: clip(actor, 60), week: c.weekStartedAt },
        ].slice(-CARAVAN_LIMITS.log);
      }
      if (edit.action === 'caravan-unpick' && roster[at].picked) {
        // The log's entry for this pick goes too (the latest for this name this week)
        const pickedAt = roster[at].picked.at;
        const name = roster[at].name.toLowerCase();
        let drop = -1;
        c.log.forEach((e, i) => {
          if (e.name.toLowerCase() === name && (e.at === pickedAt || e.week === c.weekStartedAt))
            drop = i;
        });
        if (drop >= 0) c.log = c.log.filter((_, i) => i !== drop);
        roster[at].picked = null;
      }
      break;
    }
    case 'caravan-new-week':
      roster.forEach((p) => (p.picked = null));
      c.weekStartedAt = now;
      break;
    case 'caravan-visibility':
      c.membersCanView = Boolean(edit.membersCanView);
      break;
    default:
      return { error: say('api_dashboard.unknown_change') };
  }
  return { caravan: { ...c, roster } };
}
