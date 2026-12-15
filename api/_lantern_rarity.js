// api/_lantern_rarity.js
// Keep the Lantern Lit: the stickers' rarity follows the players' might (owner, 2026-12-14).
//
// Once a day, by whoever plays first, the set is ranked by might, read from the tracker's
// WLO member list (one request, matched by in-game name: no player IDs are kept): the top 10%
// are Relic, the next 15% Epic, then 25% Rare, 25% Uncommon, and the rest Common (at least one
// Relic). Each sticker's type, its player's in-game rank (R1–R5), is kept up to date the
// same way. A player the tracker doesn't list keeps the rarity and rank they had (else the
// set file's).
// Saved in the store (`rarity`); everything that shows or rolls a sticker reads it from there
// (api/_lantern.js withRarities).
//
// Changing rarity is clean: a drop keeps the rarity it fell with (and the XP follows it), a
// claimed sticker keeps the XP it gave, and albums simply show today's rarity.

import { store } from './_map_session.js';
import { lanternPrefix, withRarities } from './_lantern.js';
import { LANTERN_SET, STICKERS, memberList } from './_lantern_stickers.js';

const DAY_MS = 24 * 3600 * 1000;
// Where each rarity ends, as a share of the set ranked by might (highest first)
const BANDS = [
  ['relic', 0.1],
  ['epic', 0.25],
  ['rare', 0.5],
  ['uncommon', 0.75],
  ['common', 1],
];

/**
 * Rarities by might (pure): { rarity: { id: rarity }, might: { id: might }, rank: { id: 'R4' } }
 * for the stickers whose player is in `members` ([{ name, power, rank }], or by alliance tag:
 * { WLO: [...], PHNX: [...] }, each sticker looked up in its own alliance's list); the others
 * aren't in the result. `rank` (the sticker's type) is the in-game rank, where the tracker
 * gives one. Guests are ranked with everyone, by might.
 */
export function raritiesByMight(stickers, members, findMember) {
  const ranked = [];
  const rank = {};
  for (const s of stickers) {
    const list = Array.isArray(members) ? members : members?.[memberList(s)] || [];
    const m = findMember(s.player || s.name, list);
    if (m && Number(m.power) > 0) ranked.push({ id: s.id, might: Number(m.power) });
    const r = /\bR([1-5])\b/.exec(String(m?.rank || ''));
    if (r) rank[s.id] = `R${r[1]}`;
  }
  ranked.sort((a, b) => b.might - a.might || a.id.localeCompare(b.id));
  const n = ranked.length;
  const rarity = {};
  const might = {};
  ranked.forEach((r, i) => {
    // Bands by position: the first round(n × 10%) are Relic (at least one), and so on
    let band = BANDS[BANDS.length - 1][0];
    for (const [name, upTo] of BANDS) {
      const end = name === 'relic' ? Math.max(1, Math.round(n * upTo)) : Math.round(n * upTo);
      if (i < end) {
        band = name;
        break;
      }
    }
    rarity[r.id] = band;
    might[r.id] = r.might;
  });
  return { rarity, might, rank };
}

/**
 * Today's rarities, worked out again if a day old (or `force`): one tracker request for each
 * alliance in the set (WLO, and the guests' alliances), taken by one request at a time, at
 * most once an hour; a guest alliance that doesn't answer keeps its players' rarities. Returns the saved { at, rarity, might, rank },
 * or null if nothing changed.
 * `fetchMembers` is for tests: (tag) => [{ name, power }] or null.
 */
export async function refreshRarities({
  env = process.env,
  now = Date.now(),
  force = false,
  fetchMembers,
} = {}) {
  const p = lanternPrefix(env);
  // One look an hour at most, by one request: the lock is kept for its hour (a failed try is
  // tried again then)
  if (!force) {
    const [took] = await store([['SET', `${p}rarity-job`, '1', 'NX', 'EX', 3600]], { env });
    if (took !== 'OK') return null;
  }
  const [raw] = await store([['GET', `${p}rarity`]], { env });
  let before = null;
  try {
    before = raw ? JSON.parse(raw) : null;
  } catch {
    before = null;
  }
  if (!force && before?.at && now - before.at < DAY_MS) return null;
  const { fetchAlliance, fetchAllianceOn, findMember } = await import('./_tracker.js');
  // Each list once: 'WLO', a guest alliance's tag, or '80:7TH' for a guest on another server
  const tags = [...new Set([LANTERN_SET.alliance, ...STICKERS.map(memberList)])];
  const lists = await Promise.all(
    tags.map(async (tag) => {
      if (fetchMembers) return fetchMembers(tag);
      const [server, other] = tag.includes(':') ? tag.split(':') : [null, tag];
      return server
        ? (await fetchAllianceOn(server, other, { use: 'lantern', env }))?.alliance?.members
        : (await fetchAlliance(tag, { use: 'lantern', env }))?.members;
    }),
  );
  const members = {};
  tags.forEach((tag, i) => {
    if (Array.isArray(lists[i]) && lists[i].length) members[tag] = lists[i];
  });
  if (!members[LANTERN_SET.alliance]) return null; // tried again in an hour
  const found = raritiesByMight(STICKERS, members, findMember);
  // Players the tracker doesn't list keep yesterday's rarity (else the set file's)
  const kept = withRarities(raw);
  const rarity = {};
  const might = {};
  const rank = {};
  for (const s of kept) {
    rarity[s.id] = found.rarity[s.id] || s.rarity;
    if (found.might[s.id] || s.might) might[s.id] = found.might[s.id] || s.might;
    rank[s.id] = found.rank[s.id] || s.rank; // (the type: in-game rank, else yesterday's)
  }
  const saved = { at: now, rarity, might, rank };
  await store([['SET', `${p}rarity`, JSON.stringify(saved)]], { env });
  return saved;
}

/** Today's rarities, if a day old: after the answer where Vercel allows. */
export async function dailyRarities({ env = process.env } = {}) {
  const job = refreshRarities({ env }).catch((err) =>
    console.error('Lantern rarity:', err.message),
  );
  const { getWaitUntil } = await import('./_after_response.js');
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job);
  else await job;
}
