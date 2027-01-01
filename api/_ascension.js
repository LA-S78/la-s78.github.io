// api/_ascension.js
// The Top 4 race (owner rule, 2026-11-17): NAP alliances and academies are ranked by the total
// of their Might on Alliance Duel Days 3, 4 and 5 of Kingdom War Week 1, each measured 10
// minutes before reset (23:50 GT). The four highest totals hold the Top 4 seats from the next
// 4-week cycle, once a Steward confirms (Option A's seat inheritance, docs/DECISIONS.md).
// Helpers, not an endpoint: the snapshots are taken by the every-5-minutes reminder check
// (POST /api/calendar, cron-job.org), and /api/calendar sends the results to the pages.
//
// Might comes from the Last Asylum Tracker (api/_tracker.js) as a live game lookup: the
// tracker's own copy can be days old, and an answer that repeats an earlier day's number isn't
// counted (api/_old_might.js). Stored in the Gist as ascension.json:
//   { runs: { '<week 1 Monday, GT date>': { days: { 3: { at, power: { TAG: n|null }, old: [TAG] },
//     4, 5 }, posted, posting } } }
// (old: alliances left out that day, as the tracker sent an earlier day's number; posted: when the
// results reached Discord; posting: a check's claim on sending them, so two checks never both
// post. A failed send drops the claim and the next check tries again.)

import { leadershipChannel, sendMessage } from './_discord_send.js';
import { gistJson, updateGist, isTestDeployment } from './_gist.js';
import { getCycleState, DEFAULT_CALENDAR_CONFIG } from './_cycle_clock.js';
import { trackerConfigured } from './_tracker.js';
import { measureNew, numbersBefore } from './_old_might.js';
import { ascensionButtons } from './_bot_ascension.js';
import { readRegister } from './_alliance_register.js';
import { currentTagFor } from './_rename.js';

export const ASCENSION_FILE = 'ascension.json';
export const DUEL_DAYS = [3, 4, 5]; // Wednesday, Thursday, Friday
/** Snapshots are taken between 12 and 2 minutes before reset: the 5-minute check lands twice. */
const WINDOW = { from: 12, to: 2 };
const KEEP_RUNS = 4;
/** The oldest copy of the tracker's that a race day is measured from (as the tracker's own
 *  "older than 60 minutes"). */
const RACE_COPY_MS = 60 * 60000;
const DAY_MS = 86400000;
const GT_OFFSET_MS = -2 * 3600000;

/** The NAP alliances and academies (is_nap is on unless switched off), by their exact tags. */
export function napTags(alliances = {}) {
  return Object.entries(alliances)
    .filter(([, a]) => a && a.is_nap !== false)
    .map(([tag]) => tag);
}

/** The GT date (YYYY-MM-DD) of the Monday of `now`'s week: the run's id. */
function weekId(now, dayOfWeek) {
  const gt = new Date(now + GT_OFFSET_MS - (dayOfWeek - 1) * DAY_MS);
  return gt.toISOString().slice(0, 10);
}

/**
 * Is a snapshot due now? { runId, day } on Duel Days 3–5 of Kingdom War Week 1 in the
 * minutes before reset, else null.
 */
export function snapshotDue(now, calendarConfig = {}) {
  const state = getCycleState(new Date(now), { ...DEFAULT_CALENDAR_CONFIG, ...calendarConfig });
  if (state.clockWeek !== 1 || !DUEL_DAYS.includes(state.dayOfWeekNumber)) return null;
  const minutesLeft = (Date.parse(state.nextResetUtc) - now) / 60000;
  if (minutesLeft > WINDOW.from || minutesLeft < WINDOW.to) return null;
  return { runId: weekId(now, state.dayOfWeekNumber), day: state.dayOfWeekNumber, minutesLeft };
}

/**
 * The race's standings for one run: rows best first, { tag, days: { 3, 4, 5 }, total, complete,
 * place, top4 }. Ranked by the total of the days measured so far (a provisional order until
 * Day 5); an alliance missing one of those days comes after, unranked (its total would not be
 * comparable).
 */
export function standings(run, tags) {
  const days = (run && run.days) || {};
  const taken = DUEL_DAYS.filter((d) => days[d]);
  const all = new Set(tags || []);
  for (const d of DUEL_DAYS) for (const t of Object.keys(days[d]?.power || {})) all.add(t);
  const rows = [...all].map((tag) => {
    const per = {};
    for (const d of DUEL_DAYS) {
      const v = days[d]?.power?.[tag];
      per[d] = Number.isFinite(v) ? v : null;
    }
    const complete = taken.length > 0 && taken.every((d) => per[d] !== null);
    return {
      tag,
      days: per,
      total: complete ? taken.reduce((s, d) => s + per[d], 0) : null,
      complete,
    };
  });
  const ranked = rows.filter((r) => r.complete).sort((a, b) => b.total - a.total);
  const rest = rows.filter((r) => !r.complete).sort((a, b) => a.tag.localeCompare(b.tag));
  ranked.forEach((r, i) => {
    r.place = i + 1;
    r.top4 = i < 4;
  });
  return [...ranked, ...rest];
}

/**
 * A run with each day's alliances under their tags now (a run kept by tag from before a
 * rename: HMDA's Day 5 shows as Arch's). Two old tags of one alliance in a day: the latest wins.
 */
function currentTags(run, register) {
  if (!run?.days) return run;
  const days = {};
  for (const [d, day] of Object.entries(run.days)) {
    if (!day?.power) {
      days[d] = day;
      continue;
    }
    const power = {};
    // Tags that are an alliance's tag now first, so an old tag never overwrites them
    const entries = Object.entries(day.power).sort(
      ([a], [b]) =>
        Number(currentTagFor(register, a) !== a) - Number(currentTagFor(register, b) !== b),
    );
    for (const [tag, v] of entries) {
      const now = currentTagFor(register, tag);
      if (!(now in power)) power[now] = v;
    }
    days[d] = { ...day, power };
  }
  return { ...run, days };
}

/** The latest run, as the pages show it: { id, taken: { 3: at… }, rows }, or null. */
export function latestRace(gist) {
  const runs = gistJson(gist, ASCENSION_FILE, { runs: {} }).runs || {};
  const id = Object.keys(runs).sort().pop();
  if (!id) return null;
  const run = currentTags(runs[id], readRegister(gist));
  const taken = {};
  for (const d of DUEL_DAYS) taken[d] = run.days?.[d]?.at || null;
  return { id, taken, finished: Boolean(taken[5]), rows: standings(run, []) };
}

/** A run's alliances left without a day because the tracker sent an earlier day's number (pure). */
export const oldInRace = (run) => [
  ...new Set(
    Object.values(run?.days || {}).flatMap((d) =>
      (d?.old || []).filter((tag) => !Number.isFinite(d.power?.[tag])),
    ),
  ),
];

/** The results message for NAP leadership, after Day 5's snapshot (`old`: oldInRace's). */
function resultsMessage(runId, rows, testNote, old = []) {
  const fmt = (n) => (n === null ? '—' : `${(n / 1e9).toFixed(2)}B`);
  const lines = rows.map((r) =>
    r.complete
      ? `${r.top4 ? '**' : ''}#${r.place} [${r.tag}]${r.top4 ? '**' : ''}  ${fmt(r.total)}  (${DUEL_DAYS.map((d) => fmt(r.days[d])).join(' · ')})`
      : `– [${r.tag}]  missing a day (${DUEL_DAYS.map((d) => fmt(r.days[d])).join(' · ')})`,
  );
  return {
    content: testNote || undefined,
    embeds: [
      {
        title: '👑 Top 4 race: Kingdom War Week 1 results',
        description:
          `Might totals of Alliance Duel Days 3–5 (week of ${runId}), measured 10 minutes before reset.\n\n` +
          `${lines.join('\n')}\n\n` +
          (old.length
            ? `⚠️ The tracker sent old numbers for ${old.map((tag) => `[${tag}]`).join(' ')}, so they're missing a day. This order can't be applied: keep the current one, or set ranks with /rank.\n\n`
            : '') +
          'Applying re-ranks the whole NAP list by these totals (academies included); the Top 4 ' +
          'take their Capitol seats from the **next** cycle. A Steward applies or keeps the current order below.',
        color: 0xd4af37,
        footer: { text: 'Might from the Last Asylum Tracker' },
        timestamp: new Date().toISOString(),
      },
    ],
    allowed_mentions: { parse: [] },
    components: ascensionButtons(runId),
  };
}

// A check's claim on sending the results holds for a few minutes (a send takes seconds)
const CLAIM_MS = 3 * 60000;
const claimed = (run, now) => Boolean(run.posting) && now - Date.parse(run.posting) < CLAIM_MS;
// Results that never reached Discord are tried again for this long after Day 5's snapshot
const RETRY_MS = 6 * 3600000;

/**
 * Sends the results to NAP leadership and records how it went: `posted` once Discord has
 * them (or where nothing is sent: reminders not live), the claim dropped if the send failed,
 * so the next check tries again. (They were marked posted before the send, so one Discord
 * error or timeout lost the results and their Apply button for good; review, 2026-12-23.)
 */
async function sendResults(runId, { rows, old }, now) {
  const test = isTestDeployment();
  const live = !test && process.env.REMINDERS_LIVE === 'true';
  const channelId = test ? process.env.TEST_CHANNEL_ID : leadershipChannel();
  const token = process.env.DISCORD_BOT_TOKEN;
  let outcome = 'not posted (reminders not live, or no channel)';
  let failed = false;
  if ((test || live) && channelId && token) {
    try {
      // (The test site's messages go to the test channel, pinging nobody: _discord_send.js)
      const res = await sendMessage(
        channelId,
        resultsMessage(runId, rows, test ? '🧪 Test: would go to NAP leadership' : null, old),
        { token },
      );
      failed = !res.ok;
      outcome = res.ok ? 'sent' : `Discord error ${res.status}`;
    } catch (err) {
      failed = true;
      outcome = `failed: ${err.message}`;
    }
  }
  const marked = await updateGist((fresh) => {
    const data = gistJson(fresh, ASCENSION_FILE, { runs: {} });
    const run = data.runs?.[runId];
    if (!run) return {};
    delete run.posting;
    if (!failed) run.posted = new Date(now).toISOString();
    return {
      files: { [ASCENSION_FILE]: data },
      description: failed
        ? 'Top 4 race: results not sent, to try again'
        : 'Top 4 race: results posted',
    };
  }).catch(() => null);
  // (Sent but not recorded: the claim runs out and they would go again; said in the report)
  return failed || marked ? outcome : `${outcome}, but not recorded`;
}

/** Outside the snapshot window: results of a finished race that never reached Discord. */
async function retryResults(gist, now) {
  const runs = gistJson(gist, ASCENSION_FILE, { runs: {} }).runs || {};
  const runId = Object.keys(runs).sort().pop();
  const waiting = (run) =>
    Boolean(run?.days?.[5]?.at) &&
    !run.posted &&
    !run.decision &&
    !claimed(run, now) &&
    now - Date.parse(run.days[5].at) < RETRY_MS;
  if (!runId || !waiting(runs[runId])) return { due: false };
  let post = null;
  const saved = await updateGist((fresh) => {
    const data = gistJson(fresh, ASCENSION_FILE, { runs: {} });
    const run = data.runs?.[runId];
    post = null;
    if (!waiting(run)) return {};
    run.posting = new Date(now).toISOString();
    const tags = napTags(gistJson(fresh, 'map-state.json', { alliances: {} }).alliances || {});
    post = { rows: standings(run, tags), old: oldInRace(run) };
    return {
      files: { [ASCENSION_FILE]: data },
      description: 'Top 4 race: sending the results again',
    };
  });
  if (!post || !saved) return { due: false };
  return { due: false, run: runId, retried: true, posted: await sendResults(runId, post, now) };
}

/**
 * Takes the snapshot when one is due (called by the reminder check). Measures every NAP
 * alliance not measured yet for that day (a failed lookup is tried again on the next check
 * inside the window), saves it, and after Day 5 posts the results to NAP leadership once.
 * Returns a short report for the check's answer.
 */
export async function checkAscension({ gist, now = Date.now(), dryRun = false } = {}) {
  const calendarConfig = gistJson(gist, 'calendar-state.json', {});
  const due = snapshotDue(now, calendarConfig);
  if (!due) return dryRun ? { due: false } : retryResults(gist, now);
  if (!trackerConfigured()) return { due: true, error: 'LAT_API_KEY is not set' };

  const tags = napTags(gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {});
  const stored = gistJson(gist, ASCENSION_FILE, { runs: {} });
  const done = stored.runs?.[due.runId]?.days?.[due.day]?.power || {};
  const todo = tags.filter((t) => !Number.isFinite(done[t]));
  const report = { due: true, run: due.runId, day: due.day, measured: {}, failed: [], old: [] };

  if (todo.length) {
    // By tag, or by the game's number for an alliance renamed in the game (it's still measured
    // under the site's tag; api/_alliance_ids.js)
    // Compared with the Stats tab's earlier days and this race's (its own only, if those can't
    // be read)
    const summary = await import('./_stats.js')
      .then((stats) => stats.readStatsSummary())
      .catch(() => null);
    const today = new Date(now + GT_OFFSET_MS).toISOString().slice(0, 10);
    const race = Object.entries(stored.runs?.[due.runId]?.days || {})
      .filter(([d]) => Number(d) < due.day)
      .map(([, d]) => d.power || {});
    const { found, old } = await measureNew(
      todo,
      { fresh: true, timeoutMs: 6000, use: 'automation' },
      {
        before: (tag) => [
          ...numbersBefore(summary, tag, today),
          ...race.map((power) => power[tag]),
        ],
        // Ranks are decided on it: only what the game sent within the hour
        notBefore: now - RACE_COPY_MS,
        now,
      },
    );
    report.old = old;
    todo.forEach((tag, i) => {
      if (found[i]) report.measured[tag] = found[i].power;
      else report.failed.push(tag);
    });
  }
  if (dryRun) return { ...report, note: 'dry run: nothing saved or posted' };

  // Day 5 complete (or its window ending): the results go to NAP leadership, once
  const lastChance = due.minutesLeft < 7;
  let post = null;
  const saved = await updateGist((fresh) => {
    const data = gistJson(fresh, ASCENSION_FILE, { runs: {} });
    data.runs = data.runs || {};
    const run = (data.runs[due.runId] = data.runs[due.runId] || { days: {} });
    const day = (run.days[due.day] = run.days[due.day] || { at: null, power: {} });
    for (const tag of tags) if (!(tag in day.power)) day.power[tag] = null;
    for (const [tag, power] of Object.entries(report.measured)) day.power[tag] = power;
    const old = [...new Set([...(day.old || []), ...report.old])].filter(
      (tag) => !Number.isFinite(day.power[tag]),
    );
    if (old.length) day.old = old;
    else delete day.old;
    day.at = day.at || new Date(now).toISOString();
    const missing = tags.filter((t) => !Number.isFinite(day.power[t]));
    post = null; // (this function can run again on a save conflict)
    if (due.day === 5 && !run.posted && !claimed(run, now) && (!missing.length || lastChance)) {
      run.posting = new Date(now).toISOString();
      post = { rows: standings(run, tags), old: oldInRace(run) };
    }
    // Only the latest runs are kept
    for (const old of Object.keys(data.runs).sort().slice(0, -KEEP_RUNS)) delete data.runs[old];
    return {
      files: { [ASCENSION_FILE]: data },
      description: `Top 4 race: Day ${due.day} snapshot (${Object.keys(report.measured).length} alliances)`,
    };
  });
  report.saved = Boolean(saved);

  if (post && saved) report.posted = await sendResults(due.runId, post, now);
  return report;
}
