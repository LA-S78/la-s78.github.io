// api/_chart_labels.js
// Player and alliance IDs on the dashboard's charts (owner request, 2026-12-01). A chart's
// names column can be set to hold the game's player IDs (66507513934) or alliance IDs (60959)
// (options.labelKind, api/_dashboard.js cleanWidget); the charts then show each one's name and
// picture (a player's portrait in their frame, an alliance's badge) instead of the number.
//
// The two kinds of number are separate counters in the game (players are 11 digits today,
// alliances 5), so they don't clash, but the chart says which it holds rather than guessing.
//
// Only from what the site already keeps (owner: "use if available, skip if not, not worth a
// tracker request"):
//   players:   this alliance's roster (only when the page fetched it anyway, for leaders or
//              the Caravan Rotor, or a copy this server already holds), then the Stats tab's
//              daily NAP player index (a Blob file, up to a day old)
//   alliances: the game numbers the Stats tab remembers for NAP alliances
//              (api/_alliance_ids.js), with their names from the alliance list. The page adds
//              badges from the public alliance stats it can already read.
// An ID found nowhere is drawn as the number.

import { frameFor } from './_frames.js';

export const LABEL_KINDS = Object.freeze(['player', 'alliance']);
/** At most this many IDs are looked up for one dashboard (a sheet of 1,000 rows each). */
const MAX_IDS = 2000;

/**
 * A cell as an ID, or ''. Sheets often show long numbers with thousands separators
 * (66,507,513,934) or spaces, so those are dropped first.
 */
export function idOf(cell, kind) {
  const digits = String(cell ?? '')
    .trim()
    .replace(/[\s,.'’_]/g, '');
  if (kind === 'player') return /^\d{5,15}$/.test(digits) ? digits : '';
  if (kind === 'alliance') return /^\d{1,9}$/.test(digits) ? digits : '';
  return '';
}

/** The label cells of a widget (its rows, older tabs and picked row names). */
function labelCells(w) {
  const o = w.options || {};
  const label = Number.isInteger(o.labelCol) ? o.labelCol : 0;
  const out = [];
  for (const r of w.data?.rows || []) out.push(r?.[label]);
  for (const t of w.data?.older || []) {
    // Older tabs are kept as text: one line per row, the columns in t.cols order
    const at = Array.isArray(t?.cols) ? t.cols.indexOf(label) : -1;
    if (at < 0 || typeof t.text !== 'string') continue;
    for (const line of t.text.split('\n')) out.push(line.split('\t')[at]);
  }
  for (const n of o.rowNames || []) out.push(n);
  return out;
}

/** The IDs the widgets use, by kind: { player: Set, alliance: Set }. */
export function wantedIds(widgets) {
  const want = { player: new Set(), alliance: new Set() };
  for (const w of widgets || []) {
    const kind = w?.options?.labelKind;
    if (!LABEL_KINDS.includes(kind)) continue;
    for (const cell of labelCells(w)) {
      const id = idOf(cell, kind);
      if (id && want[kind].size < MAX_IDS) want[kind].add(id);
    }
  }
  return want;
}

/**
 * Names and pictures for the IDs: { players: { uid: { name, tag, rank, avatar, frame } },
 * alliances: { aid: { tag, name } } }. Only IDs that were found are listed.
 *   roster:     this alliance's members from the tracker (fetchAlliance), or null
 *   tag:        this alliance's tag; ownFrame its avatar frame setting (allianceFrame)
 *   readIndex:  () => the Stats player index { players: { uid: [name, tag, …, avatar, frame] } }
 *   readAids:   () => readAllianceIds() ({ ids: { TAG: { aid } } })
 *   alliances:  the site's alliance list (map-state), for names
 *   frames:     every alliance's frame setting by tag (allianceFrames)
 */
export async function resolveIds(
  want,
  { roster = null, tag = '', ownFrame = null, readIndex, readAids, alliances = {}, frames = {} },
) {
  const out = { players: {}, alliances: {} };
  if (want.player.size) {
    const left = new Set(want.player);
    for (const m of roster?.members || []) {
      const uid = String(m.uid || '');
      if (!left.has(uid)) continue;
      out.players[uid] = {
        name: m.name,
        tag,
        rank: String(m.rank || '').split(/\s*·\s*/)[0] || null,
        avatar: m.avatar || null,
        frame: frameFor(m.frame, ownFrame) || null,
      };
      left.delete(uid);
    }
    if (left.size && readIndex) {
      const index = await readIndex().catch(() => null);
      const all = index?.players || {};
      for (const uid of left) {
        const row = all[uid];
        if (!row) continue;
        const [name, ptag, , , , avatar, frame] = row;
        out.players[uid] = {
          name,
          tag: ptag || null,
          rank: null,
          avatar: avatar || null,
          frame: frameFor(frame, frames[ptag] || null) || null,
        };
      }
    }
  }
  if (want.alliance.size && readAids) {
    const file = await readAids().catch(() => null);
    for (const [t, rec] of Object.entries(file?.ids || {})) {
      const aid = String(rec?.aid ?? '');
      if (!want.alliance.has(aid)) continue;
      // The site's tag (an alliance renamed in the game keeps its site tag until a Steward
      // renames it), its name from the alliance list or as the game last gave it
      out.alliances[aid] = { tag: t, name: alliances[t]?.name || rec.name || '' };
    }
  }
  return out;
}
