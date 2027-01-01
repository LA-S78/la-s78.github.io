// api/calendar.js
// GET: the calendar page's data. Also hosts: POST check-reminders, the 5-minute timed job
// (reminders, Top 4 race, Stats snapshot, Sanctuary skins, renamed alliances, Lantern colour),
// check-lantern (every minute) and save-costs (once a day, the costs card).
// Map of every endpoint: docs/API-MAP.md.
import { describeRotation, getCycleState, DEFAULT_CALENDAR_CONFIG } from './_cycle_clock.js';
import { isGistConfigured, readGist, gistJson } from './_gist.js';
import { findTag, sameTag, sanitizeAlliances } from './_alliances.js';
import { liveImages } from './_alliance_images.js';
import { resolveCohortSchedule, roundFor } from './_rotation_schedule.js';
import { describeGarrison } from './_garrison.js';
import { currentPauses, gtDayMs } from './_season_pause.js';
import { getRoleColors } from './_role_colors.js';
import { describeRewardPeriod, getRewardPeriod } from './_reward_period.js';
import { checkReminders } from './_reminders.js';
import { projectEvents, visibleEvents } from './_calendar_events.js';
import { kwBattleFields, kwBattleSettings, kwBattleStarts } from './_kw_battle.js';
import { optinAllowed, optinFor } from './_event_optins.js';
import { checkAscension, latestRace } from './_ascension.js';
import { checkStatsSnapshot } from './_stats.js';
import { flushTrackerUsage } from './_tracker.js';
import { checkSkins } from './_skins.js';
import { checkMigration } from './_migration.js';
import { checkBlacklist } from './_blacklist.js';
import { updateRegister } from './_alliance_register.js';
import { readAllianceIds } from './_alliance_ids.js';
import { timingSafeEqual } from 'node:crypto';
import { setPart, withUsage } from './_usage.js';
import { phoneAlliance } from './_phone_widgets.js';
import { mayReadAlliance } from './_calendar_access.js';

/** True when the request carries the reminder schedule's secret (compared in constant time). */
function fromReminderSchedule(req) {
  // Spaces and line breaks anywhere in the secret don't count: a pasted value can pick them
  // up (Vercel kept line breaks inside one), and the workflow strips them all the same way
  const clean = (v) => String(v || '').replace(/\s+/g, '');
  const expected = clean(process.env.REMINDER_SECRET);
  const given = clean(req.headers?.['x-reminder-secret']);
  if (!expected) return false;
  // Compared as bytes: a header with accented or emoji characters has more bytes than
  // characters, and timingSafeEqual throws on different lengths (maintainer review)
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handler(req, res) {
  // The reminder check (api/_reminders.js), called by .github/workflows/reminders.yml. It
  // lives here rather than in a function of its own: the plan allows 12 and the site uses 11.
  if (req.method === 'POST' && req.body?.action === 'check-reminders') {
    setPart('check'); // the 5-minute check, apart on the Steward usage card
    if (!process.env.REMINDER_SECRET) {
      return res.status(503).json({ error: 'REMINDER_SECRET is not set on this deployment.' });
    }
    if (!fromReminderSchedule(req)) return res.status(401).json({ error: 'Not allowed.' });
    if (!isGistConfigured()) return res.status(503).json({ error: 'No Gist on this deployment.' });
    try {
      const dryRun = req.body?.dryRun === true;
      const report = await checkReminders({ dryRun });
      // The Top 4 race's snapshots (api/_ascension.js), on the same 5-minute check; a
      // failure here never hides the reminders' report
      try {
        report.ascension = await checkAscension({
          gist: await readGist({ timeoutMs: 4000 }),
          dryRun,
        });
      } catch (err) {
        console.error('Top 4 race check failed:', err);
        report.ascension = { error: err.message };
      }
      // The Stats tab's daily snapshot (api/_stats.js), just before each reset; after the
      // race, so on race days it reuses the race's answers
      try {
        report.stats = await checkStatsSnapshot({
          gist: await readGist({ timeoutMs: 4000 }),
          dryRun,
        });
      } catch (err) {
        console.error('Stats snapshot failed:', err);
        report.stats = { error: err.message };
      }
      // The Stewards' migration tables (api/_migration.js): once a day, before the skins
      try {
        report.migration = await checkMigration({
          gist: await readGist({ timeoutMs: 4000 }),
          dryRun,
        });
      } catch (err) {
        console.error('Migration refresh failed:', err);
        report.migration = { error: err.message };
      }
      // Blacklisted players and alliances with an ID (api/_blacklist.js): once a day, after the migration
      // tables (the same daily cap)
      try {
        report.blacklist = await checkBlacklist({
          gist: await readGist({ timeoutMs: 4000 }),
          dryRun,
        });
      } catch (err) {
        console.error('Blacklist lookups failed:', err);
        report.blacklist = { error: err.message };
      }
      // Sanctuary skins for the map's game view (api/_skins.js): before the tracker's day
      // ends, with half of its spare requests
      try {
        report.skins = await checkSkins({ dryRun });
      } catch (err) {
        console.error('Skin check failed:', err);
        report.skins = { error: err.message };
      }
      // The alliance register (docs/ALLIANCE-IDS-PLAN.md, step 0): every alliance on the map
      // gets the site's own permanent ID, once, with the tracker numbers measured. Nothing
      // reads it yet; it only adds, and saves only when something changed.
      // The tracker numbers come from Blob, so once an hour (they change once a day, with the
      // Stats snapshot) or straight away when the map has alliances the register hasn't got
      // (every check read them: 288 of the free plan's Blob reads a day)
      try {
        const gistNow = await readGist({ timeoutMs: 4000 });
        const hourly = new Date().getUTCMinutes() < 5;
        const preview = await updateRegister(gistNow, {}, { dryRun: true });
        if (hourly || preview.added || preview.parked) {
          const { ids } = await readAllianceIds();
          report.register = await updateRegister(gistNow, ids, { dryRun });
        } else report.register = { note: 'checked hourly' };
      } catch (err) {
        console.error('Alliance register not updated:', err);
        report.register = { error: err.message };
      }
      // Keep the Lantern Lit: the game's message recoloured when its cooldown ends or its fire
      // goes out (green ready, orange cooldown, charcoal out); a few store reads, no Gist
      try {
        const { checkLanternPost } = await import('./_bot_lantern.js');
        const { siteOrigin } = await import('./_bot_calendar.js');
        report.lantern = await checkLanternPost({ site: siteOrigin(req.headers?.host), dryRun });
      } catch (err) {
        console.error('Lantern check failed:', err);
        report.lantern = { error: err.message };
      }
      // The requests those made, saved for the Steward tools page before this server stops
      if (!dryRun) await flushTrackerUsage().catch((err) => console.warn(err.message));
      return res.status(200).json(report);
    } catch (err) {
      console.error('Reminder check failed:', err);
      return res.status(500).json({ error: err.message || 'Reminder check failed.' });
    }
  }

  // The 1-minute Lantern check (api/_bot_lantern.js checkLanternShown): its own cron-job.org
  // job, the same secret; only the game's message, nothing else of the 5-minute check's
  if (req.method === 'POST' && req.body?.action === 'check-lantern') {
    setPart('lantern-check');
    if (!process.env.REMINDER_SECRET) {
      return res.status(503).json({ error: 'REMINDER_SECRET is not set on this deployment.' });
    }
    if (!fromReminderSchedule(req)) return res.status(401).json({ error: 'Not allowed.' });
    try {
      const { checkLanternShown } = await import('./_bot_lantern.js');
      const { siteOrigin } = await import('./_bot_calendar.js');
      return res
        .status(200)
        .json({ lantern: await checkLanternShown({ site: siteOrigin(req.headers?.host) }) });
    } catch (err) {
      console.error('Lantern check failed:', err);
      return res.status(500).json({ error: err.message || 'Lantern check failed.' });
    }
  }

  // The costs card's daily totals (api/_costs.js), from .github/workflows/costs.yml: the live
  // site only, as the test site reads the same figures and must not change them
  if (req.method === 'POST' && req.body?.action === 'save-costs') {
    if (!process.env.REMINDER_SECRET) {
      return res.status(503).json({ error: 'REMINDER_SECRET is not set on this deployment.' });
    }
    if (!fromReminderSchedule(req)) return res.status(401).json({ error: 'Not allowed.' });
    if (process.env.VERCEL_ENV === 'preview') {
      return res.status(403).json({ error: 'The live site only.' });
    }
    try {
      const { saveCosts } = await import('./_costs.js');
      await saveCosts(req.body.costs);
      return res.status(200).json({ saved: true });
    } catch (err) {
      if (err.message === 'bad costs') return res.status(400).json({ error: 'bad costs' });
      console.error('Costs not saved:', err);
      return res.status(500).json({ error: 'Costs not saved.' });
    }
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // The Android widgets app, signed in: its alliance comes from its access token, never from
  // the address (api/_phone_widgets.js). Refused before anything is read.
  const phoneToken = req.headers?.['x-phone-access'];
  const phoneTag = phoneToken ? phoneAlliance(phoneToken) : null;
  if (phoneToken && !phoneTag) return res.status(401).json({ error: 'Sign in again.' });

  let calConfig = DEFAULT_CALENDAR_CONFIG;
  let mapState = { alliances: {} };
  let rewardsState = {};
  let gist = null;

  try {
    if (isGistConfigured()) {
      gist = await readGist({ timeoutMs: 3000 });
      calConfig = { ...calConfig, ...gistJson(gist, 'calendar-state.json') };
      mapState = gistJson(gist, 'map-state.json', mapState);
      rewardsState = gistJson(gist, 'rewards-data.json', rewardsState);
    }
  } catch (err) {
    console.warn('Gist state fetch failed, utilizing defaults:', err.message);
  }

  const now = new Date();
  const currentStatus = getCycleState(now, calConfig);
  // On the Sunday after a battle, the week's own is past: the next one on the calendar (ms, or
  // null when none is planned), for "Next KW battle" in the hero card
  if (currentStatus.isKW && currentStatus.dayOfWeekNumber === 7) {
    currentStatus.nextKwBattleAt = kwBattleStarts(now.getTime(), calConfig)[0] ?? null;
  }
  // This week's reward period (api/_reward_period.js): the hero card shows it
  const rewardPeriod = getRewardPeriod(now.getTime(), calConfig);
  currentStatus.rewards = describeRewardPeriod(rewardPeriod, rewardsState);

  // currentStatus.clockWeek / scheduleSlot say which seat of the reward schedule is active
  // (see getScheduleSlot): the hero card and the 4-week console both follow them.

  const alliances = mapState.alliances || {};
  // The round this week belongs to: a new one starts with its Off-Week, on Monday, though it's
  // saved only when its reward period opens on Friday (api/_rotation_schedule.js roundFor)
  const cycleState = roundFor(rewardsState.cycle_state || {}, mapState, currentStatus.clockWeek);
  const activeSchedule = rewardsState.cycle_state ? cycleState.active_schedule || null : null;
  // The plain rotation for this cycle (the 3-cycle wheel of seats; api/_rotation_schedule.js). A
  // week is an override only when the schedule names someone else than this: the wheel moves
  // seats around, so the holder's rank is not expected to match the week's starting rank.
  const plainSchedule = resolveCohortSchedule(
    Number(cycleState.macro_cycle) || 1,
    cycleState.cohort_seats,
    mapState,
  ).schedule;
  const isOverride = (slotKey, tag) =>
    Boolean(tag && plainSchedule[slotKey] && plainSchedule[slotKey] !== tag);

  // Resolve current Capitol Holder from active_schedule first, falling back to static rank
  const currentSlotKey = currentStatus.scheduleSlot;
  // A Steward's correction of this week's holder (api/_rotation_fix.js) comes first
  const fixedNow = currentStatus.fixed
    ? findTag(Object.keys(alliances), currentStatus.fixed.tag) || currentStatus.fixed.tag
    : null;
  const scheduledHolderTag = fixedNow || activeSchedule?.[currentSlotKey]?.trim();

  let capitolHolderTag = `Rank #${currentStatus.capitolRank}`;
  let holderTag = null; // the alliance holding the Capitol, if known (for its colour)
  if (scheduledHolderTag) {
    holderTag = scheduledHolderTag;
    capitolHolderTag = `[${scheduledHolderTag}]`;
    const actualRank = alliances[scheduledHolderTag]?.rank;
    if (actualRank) {
      currentStatus.isOverrideWeek = !fixedNow && isOverride(currentSlotKey, scheduledHolderTag);
      currentStatus.holderActualRank = parseInt(actualRank, 10);
    }
  } else {
    const holderEntry = Object.entries(alliances).find(
      ([_, data]) => parseInt(data.rank, 10) === currentStatus.capitolRank,
    );
    if (holderEntry) {
      holderTag = holderEntry[0];
      capitolHolderTag = `[${holderEntry[0]}]`;
    }
  }
  // The Capitol frozen (season pauses, api/_season_pause.js): the King holds it, or nobody
  // ("No King yet", at a server's start)
  const frozenNow = currentStatus.pause?.capitol || null;
  if (frozenNow) {
    holderTag = frozenNow.king
      ? findTag(Object.keys(alliances), frozenNow.king) || frozenNow.king
      : null;
    capitolHolderTag = holderTag ? `[${holderTag}]` : null;
    currentStatus.isOverrideWeek = false;
  }
  // Same colour the rest of the site shows for this alliance (/api/state's resolution).
  const coloured = sanitizeAlliances(alliances, await getRoleColors());
  const capitolHolderColor = holderTag ? coloured[holderTag]?.color || null : null;
  // The holder's approved banner (api/_alliance_images.js), behind the hero card (owner,
  // 2026-11-17): the alliance the card names, before Friday's capture as after it.
  const holderKey = holderTag ? findTag(Object.keys(alliances), holderTag) : null;
  const capitolHolderImage =
    gist && holderKey ? liveImages(gist, alliances)[holderKey]?.wide || null : null;
  // The cycle's four weeks for the Capitol Rotation chart on the Rules page.
  currentStatus.rotation = describeRotation(
    currentStatus,
    calConfig,
    coloured,
    activeSchedule,
    plainSchedule,
  );

  // The garrison plan for this week's Capitol event (api/_garrison.js), until it's over
  const garrison = describeGarrison(currentStatus, calConfig, coloured, now.getTime());

  // 1. Generate System Milestones (Capitol Captures & War Battle Days)
  const cycleMilestones = [];

  // Every week the calendar can show (owner decision, 2026-11-15: a week view with last and
  // next week, and the whole cycle as a grid): from the week before this one (or the cycle's
  // start, if earlier) to the week after this one (or the cycle's end, if later). Each week
  // gets its Friday Capitol capture (with the alliance in this cycle's rotation; another
  // cycle's seat is decided at its reset, so none is named), its Saturday Kingdom War battle
  // (KvK weeks), and its reward period (opens Friday ~20:00 GT, closes Wednesday 00:00 GT).
  const DAY_MS = 86400 * 1000;
  const WEEK_MS = 7 * DAY_MS;
  const anchorMs = new Date(calConfig.cycle_anchor).getTime();
  const cycleMs = (Number(calConfig.cycle_length_days) || 28) * DAY_MS;
  const todayStartMs = anchorMs + Math.floor((now.getTime() - anchorMs) / DAY_MS) * DAY_MS;
  const thisWeekStartMs = todayStartMs - (currentStatus.dayOfWeekNumber - 1) * DAY_MS;
  const thisCycleStartMs = todayStartMs - (currentStatus.cycleDay - 1) * DAY_MS;
  const rangeStartMs = Math.min(thisWeekStartMs - WEEK_MS, thisCycleStartMs);
  const rangeEndMs = Math.max(thisWeekStartMs + 2 * WEEK_MS, thisCycleStartMs + cycleMs);
  const seatOf = Object.fromEntries((currentStatus.rotation || []).map((r) => [r.week, r]));
  // Each week as it really is (or was): a KvK hold that ends moves the clock (season pauses,
  // api/_season_pause.js), so a week can differ from its place in this cycle. The page names
  // weeks from this list. A week has a seat (its rotation row) only in this cycle and where
  // it's the week its place says: after the clock moves, the seats are decided at the reset.
  currentStatus.weeks = [];

  for (let weekStart = rangeStartMs; weekStart < rangeEndMs; weekStart += WEEK_MS) {
    const week = getCycleState(new Date(weekStart + 3600000), calConfig);
    const place = Math.round((weekStart - thisCycleStartMs) / WEEK_MS);
    const seat =
      place >= 0 && place * WEEK_MS < cycleMs && week.currentWeekNumber === place + 1
        ? seatOf[week.currentWeekNumber]
        : null;
    currentStatus.weeks.push({
      start: weekStart,
      clockWeek: week.clockWeek,
      isKW: Boolean(week.isKW),
      held: Boolean(week.kvkHeld),
      row: seat ? seat.week : null,
    });
    // A week outside this cycle names its alliance only when a Steward corrected it
    const who = seat
      ? seat.tag
        ? `[${seat.tag}]`
        : `Rank #${seat.seat}`
      : week.fixed
        ? `[${findTag(Object.keys(alliances), week.fixed.tag) || week.fixed.tag}]`
        : null;
    const rankLabel = seat?.rank
      ? seat.override
        ? `Rank #${seat.rank} • Override Schedule`
        : `Rank #${seat.rank}`
      : null;
    // No capture while the Capitol is frozen (season pauses)
    if (!week.captureFrozen)
      cycleMilestones.push({
        id: `sys-capture-${new Date(week.captureTimestamp * 1000).toISOString()}`,
        scope: 'global',
        title: who ? `👑 Capitol Capture — ${who}` : '👑 Capitol Capture',
        description: who
          ? `${who}${rankLabel ? ` (${rankLabel})` : ''} captures the Capitol on Friday.`
          : "This cycle's seats are decided at its reset.",
        // The site's own milestones carry a key and values, so each page can word them in its
        // language (js/calendar.js); title/description stay in English for anything else.
        i18n: {
          key: 'capture',
          vars: { who, rank: seat?.rank ?? null, override: Boolean(seat?.override) },
        },
        start: new Date(week.captureTimestamp * 1000).toISOString(),
        end: new Date((week.captureTimestamp + 86400) * 1000).toISOString(),
        type: 'rotation',
        event_type: 'capitol_capture',
        allDay: true,
      });

    // Kingdom War battle: Saturday from 12:00 GT, usually over by about 14:00 GT. Stewards
    // edit its description and reminder (api/_kw_battle.js); its timing follows the rotation.
    if (week.isKW) {
      const battleStart = week.kwBattleTimestamp * 1000 + 12 * 3600000;
      const kw = kwBattleSettings(calConfig);
      cycleMilestones.push({
        id: `sys-kw-battle-${new Date(battleStart).toISOString()}`,
        scope: 'global',
        title: '⚔️ Kingdom War Battle',
        description:
          kw.description ||
          "Starts 12:00 GT, usually over by about 14:00 GT. A win opens the King of Battle Reward chests on top of the King's Commendation.",
        // The page words it in its language, unless a Steward wrote the description
        i18n: { key: 'kw_battle', vars: { description: kw.description || null } },
        ...kwBattleFields(kw),
        start: new Date(battleStart).toISOString(),
        end: new Date(battleStart + 2 * 3600000).toISOString(),
        type: 'war',
        event_type: 'kvk_battle',
        allDay: false,
      });
    }
  }

  // Reward periods: open Friday ~20:00 GT (after the capitol event), close Wednesday 00:00 GT.
  // Every period that overlaps the weeks above.
  for (let k = -6; k <= 6; k++) {
    const p = getRewardPeriod(rewardPeriod.opensAt + k * WEEK_MS, calConfig);
    if (p.closesAt < rangeStartMs || p.opensAt >= rangeEndMs) continue;
    if (p.noKing) continue; // no King: no chests (season pauses)
    cycleMilestones.push({
      id: `sys-rewards-open-${p.id}`,
      scope: 'global',
      title: `🎁 Rewards Open — ${p.weekName}`,
      description: p.kwWeek
        ? "King's Commendation opens after the capitol event. King of Battle Reward follows if Saturday's Kingdom War is won; the King hands out after the result."
        : "King's Commendation opens after the capitol event (no Kingdom War this week).",
      i18n: { key: 'rewards_open', vars: { week: p.week, kw: p.kwWeek } },
      event_type: 'rewards_open',
      start: new Date(p.opensAt).toISOString(),
      end: new Date(p.opensAt + 3600000).toISOString(),
      type: 'rotation',
      allDay: false,
    });
    cycleMilestones.push({
      id: `sys-rewards-close-${p.id}`,
      scope: 'global',
      title: `⌛ Rewards Close — ${p.weekName}`,
      description: 'Chests expire at Wednesday 00:00 GT: hand out everything before then.',
      i18n: { key: 'rewards_close', vars: { week: p.week } },
      event_type: 'rewards_close',
      start: new Date(p.closesAt - 3600000).toISOString(),
      end: new Date(p.closesAt).toISOString(),
      type: 'rotation',
      allDay: false,
    });
  }

  // 2. Strict Privacy Filtering for Custom Events
  // Letter case counts (RâvN and RÂVN are two alliances); accents don't (sameScope)
  // An alliance's own events: only for its members, a Steward, a /calendar link or the
  // widgets app (api/_calendar_access.js). Anyone else gets the calendar without them.
  const askedAlliance = req.query?.alliance?.trim() || null;
  const allowedAlliance =
    !phoneTag && askedAlliance && (await mayReadAlliance(req, askedAlliance, { gist }))
      ? askedAlliance
      : null;
  const requestedAlliance = phoneTag || allowedAlliance;
  const allianceLocked = Boolean(!phoneTag && askedAlliance && !allowedAlliance);
  // Never kept by a shared cache, nor by the page's offline store (sw.js)
  if (requestedAlliance || req.headers?.authorization) {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  const customEvents = calConfig.custom_events || [];

  const sanitizedCustomEvents = visibleEvents(customEvents, { alliance: requestedAlliance });

  // 3. Project Recurring Events Forward Across the 28-Day Cycle Horizon
  // The same weeks as the milestones above (last week and the whole cycle, for the week and
  // cycle views), and at least four weeks ahead (api/_calendar_events.js, shared with /calendar)
  const projectedEvents = projectEvents(sanitizedCustomEvents, {
    startMs: rangeStartMs,
    endMs: Math.max(rangeEndMs, now.getTime() + 28 * 86400 * 1000),
  });

  // 4. Combine and Sort Chronologically. Server-wide events say whether alliances can opt
  // in to their reminder and, for the alliance asked about, its choice (api/_event_optins.js);
  // other alliances' choices stay here.
  const optinTag = requestedAlliance ? findTag(Object.keys(alliances), requestedAlliance) : null;
  const kwOptins = kwBattleSettings(calConfig).optins || {};
  const allEvents = [...cycleMilestones, ...projectedEvents]
    .map((evt) => {
      const isServer = String(evt.scope || 'global').toLowerCase() === 'global';
      const optins = evt.editable === 'kw_battle' ? kwOptins : evt.optins;
      // The site's own milestones (the Capitol, rewards) have no reminder; the battle has one
      const milestone =
        (evt.type === 'rotation' || evt.type === 'war') && evt.editable !== 'kw_battle';
      if (!isServer || milestone) {
        if (!('optins' in evt)) return evt;
        const { optins: _hidden, ...rest } = evt;
        return rest;
      }
      const { optins: _hidden, ...rest } = evt;
      return {
        ...rest,
        allow_optin: optinAllowed(evt),
        ...(optinTag ? { optin: optinFor({ optins }, optinTag, alliances[optinTag]) } : {}),
      };
    })
    .sort((a, b) => new Date(a.start) - new Date(b.start));

  // Whether event reminders have somewhere to go (the event form says so when they don't):
  // an alliance's registered alert channel, and the NAP Discord's channel for server events.
  // Only yes/no: the channel IDs themselves stay on the server.
  const reminderChannels = {
    alliance: requestedAlliance
      ? Object.entries(alliances).some(
          ([tag, a]) => sameTag(tag, requestedAlliance) && a?.alert_channel_id,
        )
      : null,
    server: Boolean(process.env.NAP_ALERT_CHANNEL_ID),
  };

  return res.status(200).json({
    ...(allianceLocked ? { allianceLocked: true } : {}),
    status: currentStatus,
    capitolHolder: capitolHolderTag,
    capitolHolderColor,
    capitolHolderImage,
    garrison,
    // Season pauses under way or to come (api/_season_pause.js), with their times for the
    // page's week and cycle views (ms; null: until further notice) and the King's colour
    pauses: currentPauses(calConfig, now.getTime()).map((p) => {
      const ms = (d) => (d ? gtDayMs(d, calConfig) : null);
      const king = p.capitol?.king
        ? findTag(Object.keys(alliances), p.capitol.king) || p.capitol.king
        : null;
      return {
        ...p,
        startMs: ms(p.start),
        kvk: p.kvk ? { ...p.kvk, endMs: ms(p.kvk.end) } : null,
        capitol: p.capitol
          ? {
              ...p.capitol,
              king,
              color: (king && coloured[king]?.color) || null,
              endMs: ms(p.capitol.end),
            }
          : null,
      };
    }),
    // The Top 4 race's latest results (api/_ascension.js): the Rules page shows them
    ascension: gist ? latestRace(gist) : null,
    events: allEvents,
    reminderChannels,
  });
}

// Counted for the Steward usage card (api/_usage.js)
export default withUsage('site', handler);
