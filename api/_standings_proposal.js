// api/_standings_proposal.js
// A standings proposal as a short list of changes (2026-12-23).
//
// It used to be the proposer's whole alliance list, saved over the live one on approval. Two
// problems (review, 2026-12-23): the file could carry fields the Steward never saw (an
// alliance's Discord server, its member role, who its officers are), and approving a proposal
// drafted before another change undid that change (an alliance added in between was deleted).
//
// Now the server writes the proposal's file itself, from the changes the page reports and the
// values it sent for them, each checked: only a rank, a parent (academy), NAP protection, a
// colour, a new alliance, or a removal. Approval applies those to the list as it is then, so
// nothing else in an alliance's record can be touched, and what the Steward reads in Discord
// is what is saved.

import { plainTag } from './_map_seasons.js';
import { DEFAULT_FALLBACK_COLORS } from './_alliances.js';

export const BLUEPRINT_VERSION = 2;
const MAX_CHANGES = 400;
const HEX = /^#[0-9a-fA-F]{6}$/;
const GOLD = '#b8975a'; // "no colour chosen" on the page

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const cleanTag = (v) => {
  if (typeof v !== 'string') return null;
  const tag = v.trim();
  return tag.length <= 20 && plainTag(tag) ? tag : null;
};
const cleanRank = (v) => {
  if (v === null || v === undefined || v === '') return { rank: null };
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 200 ? { rank: n } : null;
};
const cleanName = (v, tag) => {
  const name = String(v ?? '')
    .replace(/[\u0000-\u001f<>@`]/g, '')
    .trim()
    .slice(0, 60);
  return name || tag;
};
/** An alliance's ID in the register (to follow a rename): short, plain; else none. */
const cleanId = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : undefined);

/**
 * The proposal's changes, checked: { changes } or { error }. `payload.alliances` is the
 * proposer's list and `payload.diff` what the page says changed in it; a change takes its
 * value from the list, and only the fields named here.
 */
export function proposalChanges(payload) {
  const list = isObj(payload?.alliances) ? payload.alliances : {};
  const has = (tag) => Object.hasOwn(list, tag) && isObj(list[tag]);
  const changes = [];
  const seen = new Set();
  for (const d of Array.isArray(payload?.diff) ? payload.diff : []) {
    const tag = cleanTag(d?.tag);
    if (!tag) continue; // (an old page's blacklist lines have no tag: they have their own proposal)
    const key = `${d.type}|${tag}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (d.type === 'removed') {
      if (has(tag)) return { error: 'removed' };
      changes.push({ op: 'remove', tag });
      continue;
    }
    if (!has(tag)) return { error: 'missing' };
    const a = list[tag];
    const id = cleanId(a.id);
    const parent =
      a.parent_tag === null || a.parent_tag === undefined || a.parent_tag === ''
        ? null
        : cleanTag(a.parent_tag);
    if (parent === tag || (a.parent_tag && !parent)) return { error: 'parent' };
    const rank = cleanRank(a.rank);
    const set = (field, value, more = {}) =>
      changes.push({ op: 'set', tag, ...(id ? { id } : {}), field, value, ...more });
    if (d.type === 'rank') {
      if (!rank) return { error: 'rank' };
      const from = cleanRank(d.from);
      set('rank', rank.rank, from ? { from: from.rank } : {});
    } else if (d.type === 'academy') set('parent_tag', parent);
    else if (d.type === 'nap') set('is_nap', a.is_nap === true);
    else if (d.type === 'color') {
      if (!HEX.test(String(a.color))) return { error: 'color' };
      set('color', String(a.color).toLowerCase());
    } else if (d.type === 'added') {
      if (!rank) return { error: 'rank' };
      changes.push({
        op: 'add',
        tag,
        record: {
          name: cleanName(a.name, tag),
          rank: rank.rank,
          parent_tag: parent,
          is_nap: a.is_nap !== false,
          color: HEX.test(String(a.color)) ? String(a.color).toLowerCase() : '#718096',
        },
      });
    }
    if (changes.length > MAX_CHANGES) return { error: 'many' };
  }
  if (!changes.length) return { error: 'none' };
  return { changes };
}

/** The changes as the lines the Stewards read in Discord. */
export function changeLines(changes) {
  const rank = (r) => (r === null || r === undefined ? 'Unranked' : `#${r}`);
  return changes.map((c) => {
    if (c.op === 'remove') return `• ➖ **[${c.tag}]**: Removed`;
    if (c.op === 'add') {
      const r = c.record;
      const parent = r.parent_tag ? `, academy of **[${r.parent_tag}]**` : '';
      return `• ➕ **[${c.tag}]** ${r.name === c.tag ? '' : `(${r.name}) `}added: \`${rank(r.rank)}\`${parent}, ${r.is_nap ? 'NAP protected' : 'external'}`;
    }
    if (c.field === 'rank')
      return `• **[${c.tag}]**: Rank ${'from' in c ? `\`${rank(c.from)}\` ➔ ` : '➔ '}\`${rank(c.value)}\``;
    if (c.field === 'parent_tag')
      return c.value
        ? `• **[${c.tag}]**: Academy of **[${c.value}]**`
        : `• **[${c.tag}]**: Independent (no parent)`;
    if (c.field === 'is_nap')
      return `• **[${c.tag}]**: NAP ${c.value ? 'protection granted' : 'protection revoked'}`;
    return `• **[${c.tag}]**: Colour \`${c.value}\``;
  });
}

/**
 * A proposal sent before 2026-12-23 (the whole list in the file): the same kinds of change,
 * read from it against the list as it is now. It never removes an alliance (a list that
 * leaves one out may only be older than it), and takes nothing else from the file.
 */
export function legacyChanges(current, alliances) {
  const changes = [];
  for (const [rawTag, a] of Object.entries(isObj(alliances) ? alliances : {})) {
    const tag = cleanTag(rawTag);
    if (!tag || !isObj(a)) continue;
    const id = cleanId(a.id);
    const rank = cleanRank(a.rank);
    const parent = a.parent_tag ? cleanTag(a.parent_tag) : null;
    const now = current[tag];
    if (!now) {
      changes.push({
        op: 'add',
        tag,
        ...(id ? { id } : {}),
        record: {
          name: cleanName(a.name, tag),
          rank: rank ? rank.rank : null,
          parent_tag: parent === tag ? null : parent,
          is_nap: a.is_nap !== false,
          color: HEX.test(String(a.color)) ? String(a.color).toLowerCase() : '#718096',
        },
      });
      continue;
    }
    const set = (field, value) =>
      changes.push({ op: 'set', tag, ...(id ? { id } : {}), field, value });
    if (rank && (now.rank ?? null) !== rank.rank) set('rank', rank.rank);
    if (parent !== tag && (now.parent_tag || null) !== parent) set('parent_tag', parent);
    if (typeof a.is_nap === 'boolean' && now.is_nap !== a.is_nap) set('is_nap', a.is_nap);
    if (HEX.test(String(a.color)) && a.color !== GOLD && a.color !== now.color)
      set('color', String(a.color).toLowerCase());
  }
  return changes;
}

/**
 * The alliance list after the changes: { alliances, skipped } or { conflict: [tagA, tagB, rank] }
 * when a rank the proposal sets is held by another alliance now (the standings moved after it
 * was drafted). `nowTag(tag, id)`: the tag an alliance goes by today (a rename since the
 * draft). A change to an alliance that is gone is skipped. Nothing but the changed fields of
 * an existing alliance is touched: its Discord server, roles and channels stay as they are.
 */
export function applyStandings(current, changes, nowTag = (tag) => tag) {
  const out = {};
  for (const [tag, a] of Object.entries(current || {})) {
    out[tag] = { ...a, ...(Array.isArray(a?.academies) ? { academies: [...a.academies] } : {}) };
  }
  const skipped = [];
  const ranked = new Set();
  const unlink = (child) => {
    for (const a of Object.values(out)) {
      if (Array.isArray(a.academies)) a.academies = a.academies.filter((t) => t !== child);
    }
  };
  const link = (child, parent) => {
    unlink(child);
    out[child].parent_tag = parent;
    out[child].type = parent ? 'academy' : 'main';
    if (parent) out[parent].academies = [...(out[parent].academies || []), child];
  };
  for (const c of changes) {
    const tag = nowTag(c.tag, c.id);
    if (!tag) continue;
    if (c.op === 'remove') {
      if (!out[tag]) continue;
      delete out[tag];
      unlink(tag);
      for (const [child, a] of Object.entries(out)) if (a.parent_tag === tag) link(child, null);
      continue;
    }
    if (c.op === 'add') {
      const r = c.record;
      const old = out[tag] || {};
      const parent = r.parent_tag ? nowTag(r.parent_tag) : null;
      const color =
        r.color !== GOLD
          ? r.color
          : old.color && old.color !== GOLD
            ? old.color
            : DEFAULT_FALLBACK_COLORS[tag] || r.color;
      out[tag] = {
        ...old,
        tag,
        name: old.name || r.name,
        rank: r.rank,
        type: old.type || 'main',
        parent_tag: old.parent_tag || null,
        academies: old.academies || [],
        is_nap: r.is_nap,
        color,
      };
      if (parent && out[parent] && parent !== tag) link(tag, parent);
      else if (!parent && out[tag].parent_tag) link(tag, null);
      if (r.rank !== null) ranked.add(tag);
      continue;
    }
    if (!out[tag]) {
      skipped.push(tag);
      continue;
    }
    if (c.field === 'parent_tag') {
      const parent = c.value ? nowTag(c.value) : null;
      if (parent && (!out[parent] || parent === tag)) skipped.push(tag);
      else link(tag, parent);
    } else if (c.field === 'rank') {
      if ((out[tag].rank ?? null) !== c.value && c.value !== null) ranked.add(tag);
      out[tag].rank = c.value;
    } else if (c.field === 'is_nap') out[tag].is_nap = c.value === true;
    else if (c.field === 'color') out[tag].color = c.value;
  }
  for (const tag of ranked) {
    if (!out[tag]) continue;
    const other = Object.keys(out).find(
      (t) => t !== tag && out[t].rank !== null && Number(out[t].rank) === Number(out[tag].rank),
    );
    if (other) return { conflict: [tag, other, out[tag].rank] };
  }
  return { alliances: out, skipped };
}
