// api/_old_might.js
// Telling the tracker's old numbers from new ones (owner, 2027-01-01). From 24 December 2026 the
// Last Asylum Tracker answered a live lookup of most NAP alliances with the same numbers every
// day, and they were kept as each new day's. Helpers, not an endpoint.
//
// An alliance's Might is the sum of its members', counted to the last point: between two days of
// real numbers it has never once been the same (nine alliances, 25 days). So a total exactly as
// an earlier day's is that day's number sent again, whatever the tracker says of its age. Such an
// answer isn't kept: the day stays empty for that alliance, and the next check asks again.
//
// Days already kept that way are left as they are in the store; `withoutRepeats` leaves them out
// as they are read.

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
 * measureAlliances, live, but for old numbers: an answer that only repeats an earlier day's is
 * asked for once more, by the alliance's number, and left out (null) if that is old too.
 * `before(tag)`: its earlier numbers. Returns { found: as measureAlliances, old: [tags] }.
 */
export async function measureNew(tags, options, { before, store, fetchImpl } = {}) {
  const found = await measureAlliances(tags, options, { store, fetchImpl });
  const old = [];
  const seen = [];
  await Promise.all(
    tags.map(async (tag, i) => {
      const a = found[i];
      if (!a || !isOld(a.power, before(tag))) return;
      const was = a.live ? 'said to be live' : `${a.ageSeconds} s old`;
      const again = a.aid
        ? await fetchAllianceById(a.aid, {
            fresh: true,
            timeoutMs: options.timeoutMs,
            use: options.use,
            ...(fetchImpl ? { fetchImpl } : {}),
          })
        : null;
      // (the same alliance, whatever tag it goes by in the game)
      if (again && again.aid === a.aid && !isOld(again.power, before(tag))) {
        found[i] = { ...again, tag };
        return;
      }
      found[i] = null;
      // (kept as a live answer for 10 minutes otherwise, so the next check would get it back)
      forgetLive(tag);
      old.push(tag);
      seen.push(`[${tag}] ${was}`);
    }),
  );
  if (old.length) console.warn(`Tracker: old numbers sent again, not kept: ${seen.join(', ')}`);
  return { found, old: tags.filter((t) => old.includes(t)) };
}

/**
 * The growth summary without the days that only repeat the one before (pure; `summary` is left
 * as it was), and `old`: the alliances with no new number on the latest day, each with the day of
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
      if (last && series[day] === series[last]) continue;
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
