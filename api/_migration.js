// api/_migration.js
// The Stewards' server migration tool (owner request, 2026-12-04): two tables of players,
// **Applications** and **Blacklist**, each read from a Google Sheet the Stewards keep, with
// every player's game details from the Last Asylum Tracker beside the sheet's own columns
// (notes, accepted/rejected, anything). Helpers, not an endpoint: reached through
// /api/dashboard (?steward=migration and its POST actions), and the 5-minute check in
// api/calendar.js refreshes the tables once a day.
//
// Where things are kept:
//   Gist  migration.json   the settings, small and edited by Stewards only:
//     { tables: { applications: { link, columns, share }, blacklist: { … } } }
//     link    the sheet: { url, gid, tab, range, cols: { name, id }, extras: [i…],
//             heads: { name, id }, extraHeads: […], at, by } (cols and extras count from the
//             range's first column; heads as in api/_sheet_list.js: a later read with other
//             headings stops rather than mix up columns)
//     columns the table's columns after the name and picture, in order:
//             [{ key: 'g:power' | 'x:Notes', officers: true|false }]
//     share   who else sees it: { mode: 'none' | 'one' | 'all', alliance: 'al_…' } (officers
//             of that alliance, or of every alliance; read only, on their dashboard)
//   Blob  migration/<table>.json   the rows (private; game details are per player):
//     { sheetAt, sheetError, rows: [{ name, id, sheet: { heading: value }, p, err, at }],
//       refresh: { day, used, last }, auto: { day } }
//     p is the player as the tracker gave it (cut down), err 'not_found' | 'unavailable',
//     at when the tracker was last asked.
//   Blob  migration/usage.json     tracker requests the tool made today: { day, used }
//
// Tracker requests (1,000 a day for the whole site): at most MAX_ROWS players a table; a
// Steward's Refresh REFRESH_PER_DAY times a table a day, REFRESH_GAP_MIN apart, and a player
// read in the last FRESH_FOR_MIN isn't asked again; the daily refresh asks each player once a
// day, PER_RUN per 5-minute check, before the nightly skin collection starts; and the tool as
// a whole stops at DAILY_MAX requests a day.

import { put, get } from './_blob.js';
import { gistJson, updateGist, isTestDeployment } from './_gist.js';
import { isSteward } from './_stewards.js';
import { onMap, readRegister } from './_alliance_register.js';
import { fetchAllianceOn, fetchPlayer, trackerConfigured } from './_tracker.js';
import { fetchSourceTable, fetchSheetTabs, fetchSheetGrid } from './_google_source.js';
import { sameHeading, sheetCallAllowed } from './_sheet_list.js';
import { say } from './_messages.js';
import { doneToday, fingerprint, markDone } from './_daily_done.js';
import { SEASONS_FILE, seasonOf } from './_map_seasons.js';

export const MIGRATION_FILE = 'migration.json';
export const TABLES = ['applications', 'blacklist'];
export const MAX_ROWS = 150;
export const MAX_EXTRAS = 12;
const MAX_WIDTH = 26;
const MAX_CELL = 200;
export const REFRESH_PER_DAY = 3;
export const REFRESH_GAP_MIN = 30;
export const FRESH_FOR_MIN = 60;
export const DAILY_MAX = 400;
/** The tracker's own count: the tool stops while fewer than this are left today. */
export const KEEP_SPARE = 150;
/** Another server's alliance on the map: kept this long, and this many asked a day (all
 *  Stewards and officers together; owner, 2026-12-04). */
export const SERVER_ALLIANCE_KEEP_MS = 24 * 60 * 60 * 1000;
export const SERVER_ALLIANCES_PER_DAY = 20;
/** Lookups in one 5-minute check, and at once (as the skin collection). */
const PER_RUN = 40;
const BATCH = 8;
/** A Steward's refresh works this long, then the page asks it to carry on. */
const REQUEST_BUDGET_MS = 15000;
/** The daily refresh runs between these Game Time hours (the skins start at 20:00 GT). */
const AUTO_WINDOW = { from: 4, to: 19 };
const GT_OFFSET_MS = -2 * 3600000;

/**
 * The tracker's details a table can show. `officers`: shown to a shared alliance's officers
 * unless a Steward says otherwise. Online, last seen, VIP, position, shield and language were
 * Steward-only until now (the player lookup), so they start hidden from officers.
 */
export const GAME_FIELDS = {
  // The player's ID, and the name the sheet gives them (shown only when it isn't their game
  // name): columns of their own since 2026-12-04 (owner), no longer under the name
  id: { officers: true },
  sheetName: { officers: true },
  alliance: { officers: true },
  server: { officers: true },
  power: { officers: true },
  kills: { officers: true },
  level: { officers: true },
  mightRank: { officers: true },
  killsRank: { officers: true },
  heroesRank: { officers: true },
  history: { officers: true },
  firstSeen: { officers: true },
  vip: { officers: false },
  online: { officers: false },
  lastSeen: { officers: false },
  position: { officers: false },
  shield: { officers: false },
  language: { officers: false },
};
/** What a newly linked table shows (the rest can be added). */
const DEFAULT_GAME_COLUMNS = ['id', 'alliance', 'server', 'power', 'level', 'kills', 'history'];

export const gameDay = (ms = Date.now()) => new Date(ms + GT_OFFSET_MS).toISOString().slice(0, 10);
const gtHour = (ms) => new Date(ms + GT_OFFSET_MS).getUTCHours();

// ---- Blob files ----

const blobToken = () =>
  process.env.ALLIANCE_CARD_IMAGES_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN || '';
const prefix = () => (isTestDeployment() ? 'test/migration' : 'migration');
export const rowsPath = (table) => `${prefix()}/${table}.json`;
const USAGE = () => `${prefix()}/usage.json`;
// The map of another server (owner request, 2026-12-04): each alliance's members kept a day,
// and how many alliances were looked up today, between everyone
const serverAlliancePath = (server, tag) =>
  `${prefix()}/servers/${Number(server)}/${encodeURIComponent(tag)}.json`;
const MAP_USAGE = () => `${prefix()}/map-usage.json`;

async function blobRead(path) {
  try {
    const blob = await get(path, { access: 'private', token: blobToken(), useCache: false });
    if (!blob) return null;
    return JSON.parse(await new Response(blob.stream).text());
  } catch {
    return null;
  }
}
async function blobWrite(path, data) {
  await put(path, JSON.stringify(data), {
    access: 'private',
    token: blobToken(),
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
  });
}
export const migrationStore = {
  read: blobRead,
  write: blobWrite,
  ready: () => Boolean(blobToken()),
};

const emptyRows = () => ({ sheetAt: null, sheetError: '', rows: [], refresh: {}, auto: {} });

// ---- Settings ----

export function readMigration(gist) {
  const file = gistJson(gist, MIGRATION_FILE, {}) || {};
  const tables = {};
  for (const t of TABLES) {
    const s = file.tables?.[t] || {};
    tables[t] = {
      link: s.link && s.link.url ? s.link : null,
      columns: Array.isArray(s.columns) ? s.columns : [],
      share: s.share && typeof s.share === 'object' ? s.share : { mode: 'none' },
    };
  }
  return { tables };
}

const colIndex = (letters) =>
  [...letters.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** A sheet link as sent by the page, checked. Returns { link } or { error }. */
export function cleanMigrationLink(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const url = String(r.url || '')
    .trim()
    .slice(0, 500);
  if (!/^https:\/\/docs\.google\.com\/spreadsheets\//.test(url)) {
    return { error: say('api_sheets.full_link') };
  }
  const range = String(r.range || '')
    .trim()
    .toUpperCase();
  const m = /^([A-Z]{1,3})(\d{1,7}):([A-Z]{1,3})(\d{0,7})$/.exec(range);
  if (!m) return { error: say('api_sheets.list_range') };
  const width = colIndex(m[3]) - colIndex(m[1]) + 1;
  if (width < 1 || width > MAX_WIDTH) return { error: say('api_sheets.list_range') };
  const inRange = (v) => Number.isInteger(v) && v >= 0 && v < width;
  const cols = {};
  for (const role of ['name', 'id']) {
    const v = r.cols?.[role];
    if (v === null || v === undefined || v === '') continue;
    if (!inRange(Number(v))) return { error: say('api_sheets.list_range') };
    cols[role] = Number(v);
  }
  if (cols.name === undefined) return { error: say('api_sheets.list_name_needed') };
  if (cols.id === undefined) return { error: say('api_migration.id_needed') };
  const extras = [];
  for (const v of Array.isArray(r.extras) ? r.extras : []) {
    const i = Number(v);
    if (!inRange(i)) return { error: say('api_sheets.list_range') };
    if (i === cols.name || i === cols.id || extras.includes(i)) continue;
    extras.push(i);
  }
  if (extras.length > MAX_EXTRAS)
    return { error: say('api_migration.too_many_extras', { max: MAX_EXTRAS }) };
  return {
    link: {
      url,
      gid: String(r.gid || '').replace(/\D/g, ''),
      tab: String(r.tab || '')
        .trim()
        .slice(0, 100),
      range,
      cols,
      extras,
    },
  };
}

/** Headings made unique and usable as keys ("Notes", "Notes (2)"); blank → "Column N". */
function extraHeadings(columns, extras) {
  const seen = new Set();
  return extras.map((i) => {
    let base =
      String(columns[i] || '')
        .trim()
        .slice(0, 60) || `Column ${i + 1}`;
    let h = base;
    for (let n = 2; seen.has(h.toLowerCase()); n++) h = `${base} (${n})`;
    seen.add(h.toLowerCase());
    return h;
  });
}

/**
 * Reads the sheet a link points at: { rows: [{ name, id, sheet }], heads, extraHeads }.
 * Throws an Error written for the Steward (a changed sheet, no names, Google's own errors).
 */
export async function readMigrationSheet(link, { fetchTable = fetchSourceTable } = {}) {
  const data = await fetchTable({
    kind: 'sheet',
    url: link.url,
    gid: link.gid,
    sheet: link.gid ? '' : link.tab,
    range: link.range,
    headerRows: 1,
  });
  for (const role of ['name', 'id']) {
    const was = link.heads?.[role];
    if (was && !sameHeading(data.columns[link.cols[role]], was)) {
      throw Object.assign(
        new Error(say('api_sheets.list_changed', { tab: link.tab || '?', heading: was })),
        { code: 'changed' },
      );
    }
  }
  const extraHeads = extraHeadings(data.columns, link.extras || []);
  (link.extraHeads || []).forEach((was, n) => {
    if (was && extraHeads[n] !== undefined && !sameHeading(extraHeads[n], was)) {
      throw Object.assign(
        new Error(say('api_sheets.list_changed', { tab: link.tab || '?', heading: was })),
        { code: 'changed' },
      );
    }
  });
  const rows = [];
  const ids = new Set();
  for (const r of data.rows) {
    const name = String(r[link.cols.name] ?? '')
      .trim()
      .slice(0, 60);
    const id = String(r[link.cols.id] ?? '').replace(/\D/g, '');
    if (!name && !id) continue;
    const ok = id.length >= 5 && id.length <= 15;
    // A player listed twice is shown once (the first row)
    if (ok && ids.has(id)) continue;
    if (ok) ids.add(id);
    const sheet = {};
    (link.extras || []).forEach((i, n) => {
      const v = String(r[i] ?? '')
        .trim()
        .slice(0, MAX_CELL);
      // Under the heading as it was at the link: the table's columns are named by it, and a
      // heading that changed only in its digits ("Week 1" to "Week 2") is let through above
      // (2026-12-24: the cells went under the new name, and the column showed empty)
      if (v) sheet[link.extraHeads?.[n] || extraHeads[n]] = v;
    });
    rows.push({ name, id: ok ? id : '', sheet });
    if (rows.length >= MAX_ROWS) break;
  }
  if (!rows.length) {
    throw Object.assign(new Error(say('api_sheets.list_no_names', { tab: link.tab || '?' })), {
      code: 'empty',
    });
  }
  return {
    rows,
    heads: { name: data.columns[link.cols.name] || '', id: data.columns[link.cols.id] || '' },
    extraHeads,
  };
}

/**
 * The columns kept when a sheet is (re)linked: the ones still there, then new sheet ones.
 * At a first link the sheet's columns start shown to officers, as before; a column that turns
 * up at a later link starts hidden from them, for a Steward to tick (2026-12-24: a column
 * added to the sheet since, a notes column say, was shown to a shared alliance's officers
 * the moment the sheet was linked again).
 */
export function columnsAfterLink(columns, extraHeads) {
  const valid = (c) =>
    c.key.startsWith('g:') ? GAME_FIELDS[c.key.slice(2)] : extraHeads.includes(c.key.slice(2));
  const kept = (columns || []).filter(valid);
  const start = kept.length
    ? kept
    : DEFAULT_GAME_COLUMNS.map((f) => ({ key: `g:${f}`, officers: GAME_FIELDS[f].officers }));
  const have = new Set(start.map((c) => c.key));
  const added = extraHeads
    .filter((h) => !have.has(`x:${h}`))
    .map((h) => ({ key: `x:${h}`, officers: !(columns || []).length }));
  return [...start, ...added];
}

/** A column list as sent by the page, checked against what the table has. */
export function cleanColumns(raw, extraHeads) {
  const out = [];
  const seen = new Set();
  for (const c of Array.isArray(raw) ? raw : []) {
    const key = String(c?.key || '');
    const ok = key.startsWith('g:')
      ? Boolean(GAME_FIELDS[key.slice(2)])
      : key.startsWith('x:') && extraHeads.includes(key.slice(2));
    if (!ok || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, officers: c.officers === true });
    if (out.length >= Object.keys(GAME_FIELDS).length + MAX_EXTRAS) break;
  }
  return out;
}

/** A share setting as sent by the page: an unknown alliance shares with no one. */
export function cleanShare(raw, register) {
  const mode = ['none', 'one', 'all'].includes(raw?.mode) ? raw.mode : 'none';
  if (mode !== 'one') return { mode };
  const id = String(raw?.alliance || '');
  return onMap(register.alliances?.[id]) ? { mode, alliance: id } : { mode: 'none' };
}

// ---- Tracker rows ----

/** The player as kept: what the columns can show, nothing more. */
export function keptPlayer(p) {
  return {
    name: p.name,
    server: p.server,
    tag: p.tag,
    allianceName: p.allianceName,
    power: p.power,
    kills: p.kills,
    level: p.level,
    vip: p.vip,
    x: p.x,
    y: p.y,
    online: p.online,
    shielded: p.shielded,
    language: p.language,
    avatar: p.avatar,
    frame: p.frame,
    // The Sanctuary's skin, for the map of the player's server
    skin: p.skin || null,
    ranks: p.ranks,
    firstSeen: p.firstSeen,
    lastSeen: p.lastSeen,
    history: (p.history || []).slice(0, 8),
  };
}

/** The sheet's new rows, keeping each player's tracker details from before (by ID). */
export function mergeSheetRows(oldRows, sheetRows) {
  const before = new Map((oldRows || []).filter((r) => r.id).map((r) => [r.id, r]));
  return sheetRows.map((r) => {
    const was = r.id && before.get(r.id);
    return was
      ? { ...r, p: was.p || null, err: was.err || null, at: was.at || null }
      : { ...r, p: null, err: null, at: null };
  });
}

/** Today's tracker requests by this tool: { day, used }. */
async function readUsage(store, now) {
  const u = (await store.read(USAGE())) || {};
  return u.day === gameDay(now) ? u : { day: gameDay(now), used: 0 };
}

/**
 * Asks the tracker about the rows that `want` picks, BATCH at a time, until `limit` lookups,
 * `deadline`, or the day's DAILY_MAX. Changes the rows in place; returns how many were asked.
 */
export async function lookUpRows(
  rows,
  want,
  {
    limit = Infinity,
    deadline = Infinity,
    store,
    now = Date.now(),
    fetchOne = fetchPlayer,
    use = 'migration',
    // What's kept of an answer (the blacklist's alliances keep an alliance)
    pick = (f) => (f?.player ? keptPlayer(f.player) : null),
  } = {},
) {
  const started = Date.now();
  const usage = await readUsage(store, now);
  const todo = rows.filter((r) => r.id && want(r));
  let asked = 0;
  let spare = Infinity; // the tracker's requests left today, from its last answer
  for (let i = 0; i < todo.length; i += BATCH) {
    const room = Math.min(limit - asked, DAILY_MAX - usage.used, spare - KEEP_SPARE);
    if (room <= 0 || Date.now() > deadline) break;
    const batch = todo.slice(i, i + Math.min(BATCH, room));
    const found = await Promise.all(
      batch.map((r) =>
        fetchOne(r.id, { use, fresh: true }).catch(() => ({ error: 'unavailable' })),
      ),
    );
    const at = new Date(now + Date.now() - started).toISOString();
    batch.forEach((r, n) => {
      const f = found[n];
      const q = f?.quota;
      if (q && Number.isFinite(Number(q.limit)) && Number.isFinite(Number(q.used))) {
        spare = Math.min(spare, Number(q.limit) - Number(q.used));
      }
      const got = pick(f);
      if (got) {
        r.p = got;
        r.err = null;
        r.at = at;
      } else if (f?.error === 'not_found') {
        r.err = 'not_found';
        r.at = at;
      } else {
        // The tracker was busy: keep what we had, try again next time
        r.err = r.p ? r.err : 'unavailable';
      }
    });
    asked += batch.length;
    usage.used += batch.length;
  }
  if (asked) await store.write(USAGE(), usage);
  return asked;
}

const readToday = (r, now) => r.at && gameDay(Date.parse(r.at)) === gameDay(now);
const readRecently = (r, now) => r.at && now - Date.parse(r.at) < FRESH_FOR_MIN * 60000;
/** Still to be asked in a refresh started at `since`: not read since it began, and not in
 *  the hour before it either. */
const dueIn = (since) => (r) => !(r.at && Date.parse(r.at) >= since) && !readRecently(r, since);

/** A Steward's Refresh: how many are left today, and when the next one may start. */
export function refreshState(file, now = Date.now()) {
  const r = file?.refresh || {};
  const used = r.day === gameDay(now) ? r.used || 0 : 0;
  const next = r.last ? Date.parse(r.last) + REFRESH_GAP_MIN * 60000 : 0;
  return {
    left: Math.max(0, REFRESH_PER_DAY - used),
    nextAt: next > now ? new Date(next).toISOString() : null,
    running: Boolean(r.until && Date.parse(r.until) > now),
  };
}

/** How many rows a refresh started at `since` still has to ask. */
const pendingFor = (rows, since) => rows.filter((r) => r.id && dueIn(since)(r)).length;

// ---- What the pages are sent ----

/** One row as a Steward sees it: everything kept. */
const stewardRow = (r) => ({
  name: r.name,
  id: r.id,
  sheet: r.sheet || {},
  p: r.p || null,
  err: r.err || null,
  at: r.at || null,
});

/** The tracker fields a column needs (officers get only these). */
const FIELD_PARTS = {
  alliance: ['tag', 'allianceName'],
  server: ['server'],
  power: ['power'],
  kills: ['kills'],
  level: ['level'],
  mightRank: ['ranks.might'],
  killsRank: ['ranks.kills'],
  heroesRank: ['ranks.heroes'],
  history: ['history'],
  firstSeen: ['firstSeen'],
  vip: ['vip'],
  online: ['online'],
  lastSeen: ['lastSeen'],
  position: ['x', 'y'],
  shield: ['shielded'],
  language: ['language'],
};

/** One row as a shared alliance's officers see it: the name and picture, and only the
 *  columns a Steward ticked for them. */
export function officerRow(r, columns) {
  const p = r.p || {};
  // The ID only when its column is shown to officers; whether there is one, always (the
  // player column's "no ID in the sheet")
  const showId = columns.some((c) => c.key === 'g:id' && c.officers);
  const out = {
    name: r.name,
    id: showId ? r.id : null,
    noId: !r.id,
    sheet: {},
    p: r.p ? { name: p.name, avatar: p.avatar, frame: p.frame } : null,
    err: r.err || null,
  };
  for (const c of columns) {
    if (!c.officers) continue;
    if (c.key.startsWith('x:')) {
      const h = c.key.slice(2);
      if (r.sheet?.[h] !== undefined) out.sheet[h] = r.sheet[h];
    } else if (r.p) {
      for (const part of FIELD_PARTS[c.key.slice(2)] || []) {
        if (part.startsWith('ranks.')) {
          out.p.ranks = out.p.ranks || {};
          out.p.ranks[part.slice(6)] = p.ranks?.[part.slice(6)] ?? null;
        } else out.p[part] = p[part];
      }
    }
  }
  return out;
}

/** Is a table shared with this alliance's officers? */
export const sharedWith = (share, allianceId) =>
  Boolean(allianceId) &&
  (share?.mode === 'all' || (share?.mode === 'one' && share.alliance === allianceId));

/**
 * The tables shared with an alliance, as its officers see them (the dashboard's card, read
 * only): [{ table, columns, rows, sheetAt, readAt }]. Empty when none is.
 */
export async function migrationForAlliance(gist, allianceId, { store = migrationStore } = {}) {
  const cfg = readMigration(gist);
  const out = [];
  for (const t of TABLES) {
    const s = cfg.tables[t];
    if (!s.link || !sharedWith(s.share, allianceId)) continue;
    const file = (await store.read(rowsPath(t))) || emptyRows();
    const columns = s.columns.filter((c) => c.officers).map((c) => ({ key: c.key }));
    out.push({
      table: t,
      columns,
      rows: (file.rows || []).map((r) => officerRow(r, s.columns)),
      sheetAt: file.sheetAt,
    });
  }
  return out;
}

/** The alliances a table can be shared with: those on the map, by tag. */
export const shareChoices = (register) =>
  Object.values(register.alliances || {})
    .filter(onMap)
    .map((a) => ({ id: a.id, tag: a.tag, name: a.name || '' }))
    .sort((a, b) => String(a.tag).localeCompare(String(b.tag)));

/** Everything the Steward page shows for the tool. */
async function stewardView(gist, store, now = Date.now()) {
  const cfg = readMigration(gist);
  const tables = {};
  for (const t of TABLES) {
    const s = cfg.tables[t];
    const file = s.link ? (await store.read(rowsPath(t))) || emptyRows() : emptyRows();
    const since = file.refresh?.since ? Date.parse(file.refresh.since) : null;
    tables[t] = {
      link: s.link,
      columns: s.columns,
      share: s.share,
      rows: (file.rows || []).map(stewardRow),
      sheetAt: file.sheetAt,
      sheetError: file.sheetError || '',
      refresh: refreshState(file, now),
      pending: since && refreshState(file, now).running ? pendingFor(file.rows || [], since) : 0,
    };
  }
  const usage = await readUsage(store, now);
  return {
    tables,
    alliances: shareChoices(readRegister(gist)),
    fields: Object.fromEntries(
      Object.entries(GAME_FIELDS).map(([k, v]) => [k, { officers: v.officers }]),
    ),
    limits: {
      rows: MAX_ROWS,
      extras: MAX_EXTRAS,
      refreshPerDay: REFRESH_PER_DAY,
      gapMin: REFRESH_GAP_MIN,
    },
    usage: { used: usage.used, max: DAILY_MAX },
    tracker: trackerConfigured(),
  };
}

// ---- The map of a player's server (owner request, 2026-12-04) ----

/** A member as the map draws them (js/map-members.js). */
const mapMember = (m, tag) => ({
  uid: String(m.uid),
  name: m.name,
  tag,
  power: m.power || 0,
  kills: m.kills ?? null,
  level: m.level ?? null,
  rank: m.rank || '',
  x: m.x,
  y: m.y,
  avatar: m.avatar || null,
  frame: m.frame || null,
});

/**
 * GET /api/dashboard?migration-map=1&table=…&id=…: where a table's player is, for the map
 * page, and their alliance's members on that server (one tracker request an alliance, kept a
 * day, SERVER_ALLIANCES_PER_DAY a day between everyone). Stewards; or the officers of an
 * alliance the table is shared with, when the Position column is shown to officers (then the
 * card has only the columns ticked for them).
 * Answers { server, season, player, alliance: { tag, name, at, members } | null, note, lookups }:
 * `season` is the map that server is on (api/_map_seasons.js), 1 or 2.
 */
export async function migrationMap(
  req,
  res,
  {
    gist,
    steward,
    leader,
    allianceId,
    store = migrationStore,
    fetchAlliance = fetchAllianceOn,
    now = Date.now(),
  },
) {
  const table = String(req.query?.table || '');
  const id = String(req.query?.id || '');
  // Officers who aren't shown the IDs link by the row's place in the table instead (the
  // dashboard's rows come in the file's order: migrationForAlliance)
  const place = req.query?.row !== undefined ? Number(req.query.row) : NaN;
  if (!TABLES.includes(table))
    return res.status(400).json({ error: say('api_migration.no_table') });
  if (!store.ready()) return res.status(503).json({ error: say('api_migration.no_store') });
  const s = readMigration(gist).tables[table];
  const officer =
    !steward &&
    leader &&
    sharedWith(s.share, allianceId) &&
    s.columns.some((c) => c.key === 'g:position' && c.officers);
  if (!s.link || (!steward && !officer))
    return res.status(403).json({ error: say('api_migration.map_not_allowed') });

  const file = (await store.read(rowsPath(table))) || emptyRows();
  const rows = file.rows || [];
  // Officers not shown the IDs can't ask by one either (it would say whether a guessed ID is
  // in the table, and whose): only by the row's place
  const showId = steward || s.columns.some((c) => c.key === 'g:id' && c.officers);
  const row =
    id && showId
      ? rows.find((r) => r.id === id)
      : !id && Number.isInteger(place)
        ? rows[place]
        : null;
  // Officers: only what the Steward shows them (officerRow), as on their dashboard
  const p = row?.p ? (steward ? row.p : officerRow(row, s.columns).p) : null;
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y))
    return res.status(404).json({ error: say('api_migration.map_no_position') });
  const server = Number(row.p.server) || null;
  // Officers not shown the IDs get none: not the player's, and not their alliance's members'
  // below (each has a stand-in, which the map only uses to tell them apart)
  const player = {
    uid: showId ? row.id : 'player',
    name: p.name || row.name,
    tag: p.tag || '',
    allianceName: p.allianceName || '',
    power: p.power ?? null,
    kills: p.kills ?? null,
    level: p.level ?? null,
    x: p.x,
    y: p.y,
    avatar: p.avatar || null,
    frame: p.frame || null,
    // The Sanctuary's skin from the daily lookup (a picture only, so officers get it too)
    skin: row.p.skin || null,
    at: row.at || null,
  };

  // Their alliance on that server: kept a day; else asked, within the day's share
  let alliance = null;
  let note = player.tag ? '' : 'no_alliance';
  const usage = await store.read(MAP_USAGE());
  const today = usage?.day === gameDay(now) ? usage : { day: gameDay(now), used: 0 };
  if (player.tag && server) {
    const path = serverAlliancePath(server, player.tag);
    const kept = await store.read(path);
    const fresh = kept && now - Date.parse(kept.at) < SERVER_ALLIANCE_KEEP_MS;
    if (fresh && kept.missing) note = 'alliance_not_found';
    else if (fresh) alliance = kept;
    else if (!trackerConfigured()) note = 'no_tracker';
    else {
      const toolUsage = await readUsage(store, now);
      if (today.used >= SERVER_ALLIANCES_PER_DAY || toolUsage.used >= DAILY_MAX) {
        note = 'lookups_used';
        if (kept && !kept.missing) alliance = kept; // yesterday's, better than none
      } else {
        const got = await fetchAlliance(server, player.tag, { use: 'migration' });
        today.used += 1;
        toolUsage.used += 1;
        await store.write(MAP_USAGE(), today);
        await store.write(USAGE(), toolUsage);
        const at = new Date(now).toISOString();
        if (got.alliance) {
          alliance = {
            at,
            server,
            tag: got.alliance.tag,
            name: got.alliance.name,
            members: got.alliance.members
              .filter((m) => Number.isFinite(m.x) && Number.isFinite(m.y))
              .map((m) => mapMember(m, got.alliance.tag)),
          };
          await store.write(path, alliance);
        } else if (got.error === 'not_found') {
          note = 'alliance_not_found';
          await store.write(path, { at, missing: true });
        } else {
          note = 'alliance_unavailable';
          if (kept && !kept.missing) alliance = kept;
        }
      }
    }
  }
  // Officers see the members only as the player's alliance column allows (the tag is shown)
  if (alliance && !steward && !player.tag) alliance = null;
  // Members who are in a table too have their skin from its daily lookup (no extra request):
  // every table for Stewards, the tables shared with them for officers
  let members = alliance?.members || [];
  if (members.length) {
    const skins = new Map();
    const config = readMigration(gist).tables;
    for (const t of TABLES) {
      if (!steward && (!config[t]?.link || !sharedWith(config[t].share, allianceId))) continue;
      const f = t === table ? file : (await store.read(rowsPath(t))) || emptyRows();
      for (const r of f.rows || []) if (r.id && r.p?.skin) skins.set(String(r.id), r.p.skin);
    }
    members = members.map((m) => (skins.has(m.uid) ? { ...m, skin: skins.get(m.uid) } : m));
  }
  return res.status(200).json({
    // The server number as the table shows it (officers: when its column is shown to them)
    server: steward || p.server != null ? server : null,
    // Which map to draw them on: also sent when the number isn't (it only says "on or
    // before the newest server on Season 2")
    season: seasonOf(server, gistJson(gist, SEASONS_FILE, {})),
    player,
    alliance: alliance
      ? {
          tag: alliance.tag,
          name: alliance.name,
          at: alliance.at,
          // (other applicants are often in the same alliance: their IDs were sent here until
          // 2026-12-23, when only the player's own was left out)
          // Officers shown the ID column get the player's own ID and no one else's
          // (2026-12-24: they got every member's, people who are in no table)
          members: steward
            ? members
            : showId
              ? members.map((m, i) =>
                  String(m.uid) === String(row.id) ? m : { ...m, uid: `m${i + 1}` },
                )
              : members
                  .filter((m) => String(m.uid) !== String(row.id))
                  .map((m, i) => ({ ...m, uid: `m${i + 1}` })),
        }
      : null,
    note,
    lookups: { used: today.used, max: SERVER_ALLIANCES_PER_DAY },
  });
}

// ---- The Steward page's requests ----

const saveSettings = (gist, table, change, who) =>
  updateGist(
    (g) => {
      const file = gistJson(g, MIGRATION_FILE, {}) || {};
      const tables = { ...(file.tables || {}) };
      tables[table] = change({ ...(tables[table] || {}) });
      return {
        files: { [MIGRATION_FILE]: { ...file, tables } },
        description: `Migration tool: ${table} (${who || 'Steward'})`,
      };
    },
    { gist },
  );

/**
 * GET ?steward=migration, and POST { action: 'migration-…', table, … } from the Steward page.
 * Stewards only. Returns the response.
 */
export async function migrationSteward(
  req,
  res,
  { gist, session, store = migrationStore, fetchTable, fetchOne, save = saveSettings },
) {
  if (!isSteward(session.uid)) {
    return res.status(403).json({ error: say('api_dashboard.stewards_only') });
  }
  if (!store.ready()) return res.status(503).json({ error: say('api_migration.no_store') });
  if (req.method === 'GET') return res.status(200).json(await stewardView(gist, store));

  const body = req.body || {};
  const who = session.name || String(session.uid || '');

  // The sheet picker's preview (nothing saved), with the sheets' light limit
  if (body.action === 'migration-tabs' || body.action === 'migration-grid') {
    if (!sheetCallAllowed('migration'))
      return res.status(429).json({ error: say('api_sheets.too_many') });
    try {
      return res
        .status(200)
        .json(
          body.action === 'migration-tabs'
            ? { tabs: await fetchSheetTabs(body.source || {}) }
            : { grid: await fetchSheetGrid(body.source || {}) },
        );
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  const table = String(body.table || '');
  if (!TABLES.includes(table))
    return res.status(400).json({ error: say('api_migration.no_table') });
  const cfg = readMigration(gist).tables[table];

  if (body.action === 'migration-link') {
    if (!sheetCallAllowed('migration'))
      return res.status(429).json({ error: say('api_sheets.too_many') });
    const { link, error } = cleanMigrationLink(body.link);
    if (error) return res.status(400).json({ error });
    let read;
    try {
      read = await readMigrationSheet(link, { fetchTable });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
    const saved = {
      ...link,
      heads: read.heads,
      extraHeads: read.extraHeads,
      at: new Date().toISOString(),
      by: who,
    };
    const columns = columnsAfterLink(cfg.columns, read.extraHeads);
    const file = (await store.read(rowsPath(table))) || emptyRows();
    file.rows = mergeSheetRows(file.rows, read.rows);
    file.sheetAt = new Date().toISOString();
    file.sheetError = '';
    await store.write(rowsPath(table), file);
    await save(gist, table, (s) => ({ ...s, link: saved, columns }), who);
    return res
      .status(200)
      .json({ ok: true, missing: file.rows.filter((r) => r.id && !r.at).length });
  }

  if (body.action === 'migration-unlink') {
    await save(gist, table, (s) => ({ ...s, link: null, share: { mode: 'none' } }), who);
    await store.write(rowsPath(table), emptyRows());
    return res.status(200).json({ ok: true });
  }

  if (!cfg.link) return res.status(400).json({ error: say('api_migration.link_first') });

  if (body.action === 'migration-columns') {
    const columns = cleanColumns(body.columns, cfg.link.extraHeads || []);
    await save(gist, table, (s) => ({ ...s, columns }), who);
    return res.status(200).json({ ok: true, columns });
  }

  if (body.action === 'migration-share') {
    const share = cleanShare(body.share, readRegister(gist));
    await save(gist, table, (s) => ({ ...s, share }), who);
    return res.status(200).json({ ok: true, share });
  }

  // Refresh: the sheet again, then the tracker for each player not read in the last hour.
  // `fill` (after linking): only players never read, not counted as a refresh.
  // `carry` (the page, while one runs): goes on with the refresh already started.
  if (body.action === 'migration-refresh') {
    if (!trackerConfigured())
      return res.status(503).json({ error: say('api_migration.no_tracker') });
    const now = Date.now();
    const file = (await store.read(rowsPath(table))) || emptyRows();
    const state = refreshState(file, now);
    const mode =
      body.mode === 'fill' ? 'fill' : body.mode === 'carry' && state.running ? 'carry' : 'refresh';
    if (mode === 'refresh') {
      if (!state.left)
        return res
          .status(429)
          .json({ error: say('api_migration.refresh_used', { count: REFRESH_PER_DAY }) });
      if (state.nextAt)
        return res.status(429).json({
          error: say('api_migration.refresh_wait', {
            minutes: Math.ceil((Date.parse(state.nextAt) - now) / 60000),
          }),
        });
      try {
        const read = await readMigrationSheet(cfg.link, { fetchTable });
        file.rows = mergeSheetRows(file.rows, read.rows);
        file.sheetAt = new Date(now).toISOString();
        file.sheetError = '';
      } catch (err) {
        // The sheet couldn't be read: the players are refreshed as they were
        file.sheetError = err.message;
      }
      const used = file.refresh?.day === gameDay(now) ? file.refresh.used || 0 : 0;
      file.refresh = {
        day: gameDay(now),
        used: used + 1,
        last: new Date(now).toISOString(),
        since: new Date(now).toISOString(),
        until: new Date(now + 10 * 60000).toISOString(),
      };
    }
    const since = mode === 'fill' ? Infinity : Date.parse(file.refresh.since);
    const want = mode === 'fill' ? (r) => !r.at : dueIn(since);
    await lookUpRows(file.rows, want, { deadline: now + REQUEST_BUDGET_MS, store, now, fetchOne });
    const pending = file.rows.filter((r) => r.id && want(r)).length;
    if (!pending && file.refresh) file.refresh.until = null;
    await store.write(rowsPath(table), file);
    return res.status(200).json({ ok: true, pending, sheetError: file.sheetError || '' });
  }

  return res.status(400).json({ error: say('api_migration.no_table') });
}

// ---- The daily refresh (the 5-minute check, api/calendar.js) ----

/** Is it time for the daily refresh (04:00–19:00 GT, before the nightly skins)? */
export const migrationDue = (now = Date.now()) => {
  const h = gtHour(now);
  return h >= AUTO_WINDOW.from && h < AUTO_WINDOW.to;
};

/**
 * Once a day each linked table reads its sheet again and asks the tracker about each player
 * (PER_RUN a check, players not read today first). Returns a short report.
 */
export async function checkMigration({
  gist,
  now = Date.now(),
  dryRun = false,
  store = migrationStore,
  fetchTable,
  fetchOne,
  save = updateGist,
} = {}) {
  if (!migrationDue(now)) return { due: false };
  if (!trackerConfigured()) return { due: true, error: 'LAT_API_KEY is not set' };
  if (!store.ready()) return { due: true, error: 'No Blob store on this deployment' };
  const cfg = readMigration(gist);
  // Done for today (api/_daily_done.js): no Blob reads until tomorrow, or until a Steward
  // links or changes a table
  const day = gameDay(now);
  const key = fingerprint(TABLES.map((t) => cfg.tables[t].link));
  if (doneToday(gist, 'migration', day, key)) return { due: true, note: 'done for today' };
  const report = { due: true, tables: {} };
  let room = PER_RUN;
  let didSomething = false;
  for (const t of TABLES) {
    const link = cfg.tables[t].link;
    if (!link) continue;
    const file = await store.read(rowsPath(t));
    // Not read (Blob unavailable): nothing is written over
    if (!file) {
      report.tables[t] = { error: 'rows not read' };
      didSomething = true; // not done: tried again on the next check
      continue;
    }
    const today = gameDay(now);
    let changed = false;
    if (file.auto?.day !== today) {
      changed = true;
      try {
        const read = await readMigrationSheet(link, { fetchTable });
        file.rows = mergeSheetRows(file.rows, read.rows);
        file.sheetAt = new Date(now).toISOString();
        file.sheetError = '';
      } catch (err) {
        file.sheetError = err.message;
      }
      file.auto = { day: today };
    }
    const want = (r) => !readToday(r, now) && !readRecently(r, now);
    const left = file.rows.filter((r) => r.id && want(r)).length;
    if (dryRun) {
      report.tables[t] = { left, note: 'dry run' };
      continue;
    }
    const asked =
      room > 0 ? await lookUpRows(file.rows, want, { limit: room, store, now, fetchOne }) : 0;
    room -= asked;
    // Saved only when something changed (it was saved on every check, about 180 Blob writes
    // a day, most of the free plan's advanced operations)
    if (changed || asked) await store.write(rowsPath(t), file);
    didSomething ||= changed || asked > 0;
    report.tables[t] = { asked, left: left - asked };
  }
  // Nothing it could do (all read today, the day's allowance used, or no table linked): the
  // rest of today's checks skip it
  if (!dryRun && !didSomething) {
    await markDone(gist, 'migration', day, key, { save }).catch((err) =>
      console.warn('Migration: done-for-today note not saved:', err.message),
    );
    report.note = 'done for today';
  }
  return report;
}
