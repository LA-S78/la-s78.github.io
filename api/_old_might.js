// api/_old_might.js
// Telling the tracker's old numbers from new ones (owner, 2027-01-01). From 24 December 2026 the
// Last Asylum Tracker answered a live lookup of most NAP alliances with the same numbers every
// day, and they were kept as each new day's. Helpers, not an endpoint.
//
// The cause (found the same day): since the game update of 24 December the tracker does live
// lookups only for its paid Pro plan. Other keys get its stored copy, marked `pro_required`,
// with `cached` and the copy's age (api.lastasylumtracker.com/docs). So an answer is judged by
// the tracker's own word: a live one is kept; a stored copy only if the game sent it recently
// enough for what it's used for (the Stats day: that game day; a Top 4 race day: the last hour).
// An answer that isn't kept leaves the day empty for that alliance, and the next check asks again.
//
// The days kept before this (25 to 31 December) carry no age. An alliance's Might is the sum of
// its members', counted to the last point: between two days of real numbers it had never once
// been the same (nine alliances, 25 days), so among those days one exactly as the day before is
// left out as the file is read (`withoutRepeats`); the store itself is left as it is.

import { fetchAllianceById, forgetLive } from './_tracker.js';
import { measureAlliances } from './_alliance_ids.js';

/** Each alliance's latest Might from before `day`, and its day (pure): { TAG: { day, power } }. */
export function lastKnown(summary, day) {
  const out = {};
  for (const [tag, series] of Object.entries(summary?.alliances || {})) {
    const last = Object.keys(series)
      .filter((d) => d < day && Number.isFinite(series[d]))
      .sort()
      .pop();
    if (last) out[tag] = { day: last, power: series[last] };
  }
  return out;
}

/** Every Might kept for an alliance from before `day` (pure). */
export const numbersBefore = (summary, tag, day) =>
  Object.entries(summary?.alliances?.[tag] || {})
    .filter(([d]) => d < day)
    .map(([, power]) => power);

/** A Might seen before is an old number (`before`: the numbers to compare with). */
export const isOld = (power, before) => before.some((p) => Number.isFinite(p) && p === power);

/**
 * Is a tracker answer too old to be kept (pure)? By the tracker's own word where it gives one:
 * a live lookup never is; its stored copy is when the game sent it before `notBefore` (ms).
 * With no age to go by, a Might exactly as on an earlier day is an old number.
 */
export function tooOld(a, { before = [], notBefore = 0, now = Date.now() } = {}) {
  if (a.live) return false;
  if (a.ageSeconds > 0 && notBefore) return (a.at || now) - a.ageSeconds * 1000 < notBefore;
  return isOld(a.power, before);
}

/** What the tracker said of an answer, for the log. */
const said = (a) =>
  `${a.proRequired ? 'Pro needed, ' : ''}${a.live ? 'said to be live' : `${a.ageSeconds} s old`}`;

/**
 * measureAlliances, live, but for old numbers: one the tracker marks as its stored copy from
 * before `notBefore` (or, with no age given, one that only repeats an earlier day's) is left out
 * (null). Unless the tracker said the key needs its Pro plan, it is asked for once more first,
 * by the alliance's number. `before(tag)`: its earlier numbers.
 * Returns { found: as measureAlliances, old: [tags] }.
 */
export async function measureNew(
  tags,
  options,
  { before = () => [], notBefore = 0, now = Date.now(), store, fetchImpl } = {},
) {
  const found = await measureAlliances(tags, options, { store, fetchImpl });
  const old = [];
  const seen = [];
  const test = (a, tag) => tooOld(a, { before: before(tag), notBefore, now });
  await Promise.all(
    tags.map(async (tag, i) => {
      const a = found[i];
      if (!a || !test(a, tag)) return;
      const again =
        a.aid && !a.proRequired
          ? await fetchAllianceById(a.aid, {
              fresh: true,
              timeoutMs: options.timeoutMs,
              use: options.use,
              ...(fetchImpl ? { fetchImpl } : {}),
            })
          : null;
      // (the same alliance, whatever tag it goes by in the game)
      if (again && again.aid === a.aid && !test(again, tag)) {
        found[i] = { ...again, tag };
        return;
      }
      found[i] = null;
      // (kept as a live answer for 10 minutes otherwise, so the next check would get it back)
      forgetLive(tag);
      old.push(tag);
      seen.push(`[${tag}] ${said(a)}`);
    }),
  );
  if (old.length) console.warn(`Tracker: old numbers, not kept: ${seen.join(', ')}`);
  return { found, old: tags.filter((t) => old.includes(t)) };
}

/**
 * The growth summary without the days that only repeat the one before (pure; `summary` is left
 * as it was; only days from before `summary.aged`, when old numbers weren't told as taken), and `old`: the alliances with no new number on the latest day, each with the day of
 * its last one: { …summary, old: { TAG: 'YYYY-MM-DD' } }.
 */
export function withoutRepeats(summary) {
  if (!summary?.alliances) return summary;
  const days = [...(summary.days || [])].sort();
  const latest = days[days.length - 1];
  const alliances = {};
  const members = {};
  const old = {};
  for (const [tag, series] of Object.entries(summary.alliances)) {
    const kept = {};
    let last = null;
    for (const day of Object.keys(series).sort()) {
      // (days from `aged` on were checked by the copy's age as they were taken)
      if (last && series[day] === series[last] && !(summary.aged && day >= summary.aged)) continue;
      kept[day] = series[day];
      last = day;
    }
    alliances[tag] = kept;
    const counts = summary.members?.[tag];
    if (counts)
      members[tag] = Object.fromEntries(
        Object.entries(counts).filter(([d]) => d in kept || !(d in series)),
      );
    if (last && last < latest) old[tag] = last;
  }
  return { ...summary, alliances, members: { ...summary.members, ...members }, old };
}
