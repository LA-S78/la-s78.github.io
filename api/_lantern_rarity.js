// api/_lantern_rarity.js
// Keep the Lantern Lit: the stickers' rarity follows the players' might (owner, 2026-12-14).
//
// Once a day, by the 5-minute check (whoever played first until 2026-12-17), the set is ranked
// by might, read from the tracker's WLO member list (one request): the top 10%
// are Relic, the next 15% Epic, then 25% Rare, 25% Uncommon, and the rest Common (at least one
// Relic). Each sticker's type, its player's in-game rank (R1–R5), is kept up to date the
// same way. A player the tracker doesn't list keeps the rarity and rank they had (else the
// set file's).
// Each sticker is linked to its player's in-game ID (owner, 2026-12-15: "every sticker is
// linked to an in game ID ... This allows stickers to be updated"): the set file names the
// player, and the first time that name is found in a list, their ID is kept in the store
// (`uids`, never in the repo: player IDs stay private). From then on the player is found by
// ID, in their own list or any other the job reads, so a rename or a move between those
// alliances doesn't lose them.
// Saved in the store (`rarity`); everything that shows or rolls a sticker reads it from there
// (api/_lantern.js withRarities).
//
// Changing rarity is clean: a drop keeps the rarity it fell with (and the XP follows it), a
// claimed sticker keeps the XP it gave, and albums simply show today's rarity.

import { store } from './_map_session.js';
import { lanternPrefix, withRarities } from './_lantern.js';
import { LANTERN_SET, STICKERS, isExtra, memberList } from './_lantern_stickers.js';

const DAY_MS = 24 * 3600 * 1000;
const utcDay = (ms) => Math.floor(ms / DAY_MS);
// The store and day this server last saw the rarities up to date for ('ln:live:20445'). A new
// deploy starts servers afresh, so a changed set is always looked at
let settled = '';
// Where each rarity ends, as a share of the set ranked by might (highest first)
const BANDS = [
  ['relic', 0.1],
  ['epic', 0.25],
  ['rare', 0.5],
  ['uncommon', 0.75],
  ['common', 1],
];

/**
 * Rarities by might (pure): { rarity: { id: rarity }, might: { id: might }, rank: { id: 'R4' },
 * uid: { id: player ID } } for the stickers whose player is in `members` ([{ uid, name, power,
 * rank }], or by list: { WLO: [...], PHNX: [...], '80:7TH': [...] }); the others aren't in the
 * result. A sticker with a known ID (`uids`: { id: player ID }) is found by it, in its own list
 * first, then in any other; one without, by its player's name in its own list only.
 * `rank` (the sticker's type) is the in-game rank, where the tracker gives one. Guests are
 * ranked with everyone, by might.
 */
export function raritiesByMight(stickers, members, findMember, uids = {}) {
  const ranked = [];
  const rank = {};
  const uid = {};
  const lists = Array.isArray(members) ? [members] : Object.values(members || {});
  for (const s of stickers) {
    if (isExtra(s)) continue; // not a player: nothing to look up
    const list = Array.isArray(members) ? members : members?.[memberList(s)] || [];
    const known = uids[s.id] ? String(uids[s.id]) : '';
    const byName = () => findMember(s.player || s.name, list);
    // A known ID wins; a name only counts for a list without IDs (or before the ID is learnt),
    // so someone else taking an old name never inherits the sticker
    const m = known
      ? [list, ...lists].reduce(
          (hit, l) => hit || l.find((x) => x.uid != null && String(x.uid) === known),
          null,
        ) || ((hit) => (hit && hit.uid == null ? hit : null))(byName())
      : byName();
    if (m?.uid) uid[s.id] = String(m.uid);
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
  return { rarity, might, rank, uid };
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
  // Already seen to be up to date today, by this server: nothing is asked of the store
  const today = `${p}${utcDay(now)}`;
  if (!force && settled === today) return null;
  const [raw] = await store([['GET', `${p}rarity`]], { env });
  let before = null;
  try {
    before = raw ? JSON.parse(raw) : null;
  } catch {
    before = null;
  }
  // Due once a UTC day, at the day's first look (2026-12-23: it was "24 hours since the last",
  // looked at once an hour at most, so each day's came an hour or two later than the last)
  // And at once when the set has a sticker the last look didn't know (owner, 2026-12-23: new
  // stickers kept the rarity picked in the editor until the next day; every look saves a
  // rarity for every sticker of the set, so one without is new since)
  const isNew = before?.rarity && STICKERS.some((s) => !(s.id in before.rarity));
  if (!force && before?.at && utcDay(before.at) === utcDay(now) && !isNew) {
    settled = today;
    return null;
  }
  // One try an hour at most, by one request: the lock is kept for its hour (a failed try is
  // tried again then). Taken only when due, so an earlier look can't hold up the new day's.
  if (!force) {
    const [took] = await store([['SET', `${p}rarity-job`, '1', 'NX', 'EX', 3600]], { env });
    if (took !== 'OK') return null;
  }
  const { fetchAlliance, fetchAllianceOn, findMember } = await import('./_tracker.js');
  // Each list once: 'WLO', a guest alliance's tag, or '80:7TH' for a guest on another server
  const tags = [
    ...new Set([LANTERN_SET.alliance, ...STICKERS.filter((s) => !isExtra(s)).map(memberList)]),
  ];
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
  // The players' IDs learnt so far (private, in the store only)
  const [flat] = await store([['HGETALL', `${p}uids`]], { env });
  const uids = {};
  if (Array.isArray(flat)) for (let i = 0; i < flat.length; i += 2) uids[flat[i]] = flat[i + 1];
  else Object.assign(uids, flat || {});
  const found = raritiesByMight(STICKERS, members, findMember, uids);
  const learnt = Object.entries(found.uid).filter(([id, u]) => uids[id] !== u);
  if (learnt.length) await store([['HSET', `${p}uids`, ...learnt.flat()]], { env });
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
  settled = today;
  // For the Stewards' test panel: the stickers whose player wasn't found (names, never IDs)
  const unlinked = STICKERS.filter((s) => !isExtra(s) && !found.uid[s.id]).map((s) => s.name);
  return { ...saved, unlinked };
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
