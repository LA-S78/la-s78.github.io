// api/_steward_tools.js
// The Steward tools page (portal/steward.html; owner request, 2026-11-20): a place of the
// Stewards' own. Reached through /api/dashboard?steward=… (no new server function), Stewards
// only (checked here, whatever the page shows):
//   ?steward=overview          what's waiting: alliance pictures to review, the Top 4 race,
//                              and today's player lookups left
//   ?steward=player&uid=<id>   one player, live from the game (any server, any alliance):
//                              one tracker request, at most LOOKUPS_PER_DAY a day between all
//                              Stewards (counted in the Gist, steward-tools.json)
//   ?steward=quota             the tracker's requests used today (costs one request itself)
//   ?steward=positions         every NAP player's Sanctuary for the territory map's "All NAP
//                              players" (from the daily snapshot or the last Refresh: free)
//   ?steward=positions&refresh=1   asks the game again for every NAP alliance (one request
//                              each), at most POSITIONS_PER_DAY a day between all Stewards
//                              and one every POSITIONS_COOLDOWN_MIN minutes
//   ?steward=folds-save&data=… which cards this Steward keeps folded (api/_steward_folds.js)
// The overview also shows the day's tracker usage without asking the tracker: the latest
// figure any of its answers gave (with its time) and what made the requests (tracker-usage.json,
// kept by api/_tracker.js).

import { gistJson, updateGist, isTestDeployment, TEST_COPY_FILE } from './_gist.js';
import { isSteward } from './_stewards.js';
import {
  readImages,
  IMAGE_KINDS,
  allianceFrames,
  applyAllianceFrames,
  imageStatus,
} from './_alliance_images.js';
import { findAllianceKey } from './_dashboard.js';
import { latestRace } from './_ascension.js';
import { fetchPlayer, fetchQuota, unsavedUsage, usageDay, USAGE_FILE } from './_tracker.js';
import { say } from './_messages.js';
import { readNapPositions, refreshNapPositions } from './_stats.js';
import { noteSkin, skinsStatus } from './_skins.js';
import {
  renamedAlliances,
  readAllianceIds,
  linkAlliance,
  relinkAlliance,
  mismatchedAlliances,
} from './_alliance_ids.js';
import { readStatsSummary } from './_stats.js';
import { fetchAlliance as fetchAllianceByTag } from './_tracker.js';
import { sanitizeAlliances } from './_alliances.js';
import { getRoleColors } from './_role_colors.js';
import { napTags } from './_ascension.js';
import {
  readRegister,
  pendingAlliances,
  answerPending,
  REGISTER_FILE,
} from './_alliance_register.js';
import {
  allianceRoster,
  renameInRegister,
  swapInRegister,
  retireInRegister,
  saveRegisterChange,
} from './_rename.js';
import { tidyList, tidyUp } from './_tidy_up.js';
import { cleanChannel, napChannels } from './_board_pings.js';
import { BOARDS_FILE, keyPrefix, store, storeConfig } from './_map_session.js';
import { sendMessage } from './_discord_send.js';
import { currentPauses, endPause, gtDate, savePause } from './_season_pause.js';
import { DEFAULT_CALENDAR_CONFIG, getCycleState } from './_cycle_clock.js';
import { roundFor } from './_rotation_schedule.js';
import { testSteward } from './_test_steward.js';
import { readFolds, saveFolds } from './_steward_folds.js';
import { settingsSet } from './_settings_check.js';
import { SEASONS_FILE, saveNewest, seasonsView } from './_map_seasons.js';
import {
  currentFixes,
  previewDraft,
  previewRotation,
  saveFix,
  undoFix,
} from './_rotation_preview.js';

export const LOOKUPS_PER_DAY = 30;
const FILE = 'steward-tools.json';
/** The game day (GT, UTC-2): the allowance starts again at the 00:00 GT reset. */
const gameDay = (ms = Date.now()) => new Date(ms - 2 * 3600000).toISOString().slice(0, 10);

/** Today's tracker usage (UTC day): { day, by: { use: n }, last: { used, limit, at } | null,
 *  pro: when the tracker last said the key needs its Pro plan for live numbers | null }. */
export function trackerUsage(gist) {
  const day = usageDay();
  const saved = gistJson(gist, USAGE_FILE, {}).days?.[day] || {};
  const by = { ...(saved.by || {}) };
  let last = saved.last || null;
  let pro = saved.pro || null;
  // This server's own requests not saved yet
  const here = unsavedUsage();
  if (here.day === day) {
    for (const [use, n] of Object.entries(here.counts)) by[use] = (by[use] || 0) + n;
    if (here.last && usageDay(Date.parse(here.last.at)) === day) {
      if (!last || here.last.used >= last.used) last = here.last;
    }
    if (here.pro && !(pro > here.pro)) pro = here.pro;
  }
  return { day, by, last, pro };
}

export const POSITIONS_PER_DAY = 8;
export const POSITIONS_COOLDOWN_MIN = 15;

/** The map's Refresh: { left, max, waitMinutes, lastAt }. */
export function positionsRefreshState(gist, now = Date.now()) {
  const r = gistJson(gist, FILE, {}).positions || {};
  const used = r.day === gameDay(now) ? Number(r.count) || 0 : 0;
  const last = Date.parse(r.lastAt || '');
  const waitMs = Number.isFinite(last) ? last + POSITIONS_COOLDOWN_MIN * 60000 - now : 0;
  return {
    left: Math.max(0, POSITIONS_PER_DAY - used),
    max: POSITIONS_PER_DAY,
    waitMinutes: waitMs > 0 ? Math.ceil(waitMs / 60000) : 0,
    lastAt: Number.isFinite(last) ? r.lastAt : null,
  };
}

/** (exported, and `store`, for tests) */
export async function napPositions(req, res, { gist, session, store }) {
  const before = positionsRefreshState(gist);
  if (!req.query.refresh) {
    return res.status(200).json({
      ...applyAllianceFrames(await readNapPositions({ gist }), allianceFrames(gist)),
      refresh: before,
    });
  }
  if (!before.left || before.waitMinutes) {
    return res.status(429).json({
      error: say(before.left ? 'api_dashboard.positions_wait' : 'api_dashboard.positions_used', {
        minutes: before.waitMinutes,
      }),
      refresh: before,
    });
  }
  // Counted first (a slow refresh can't be started twice meanwhile)
  let refresh = before;
  try {
    await updateGist(
      (fresh) => {
        const d = gistJson(fresh, FILE, {});
        const today = gameDay();
        const count = (d.positions?.day === today ? Number(d.positions.count) || 0 : 0) + 1;
        d.positions = { day: today, count, lastAt: new Date().toISOString() };
        refresh = positionsRefreshState({ files: { [FILE]: { content: JSON.stringify(d) } } });
        return {
          files: { [FILE]: d },
          description: `NAP positions refreshed by ${session.name || 'a Steward'}`,
        };
      },
      { gist },
    );
  } catch (err) {
    console.warn('Positions refresh not counted:', err.message);
  }
  try {
    const out = applyAllianceFrames(
      await refreshNapPositions({ gist, ...(store ? { store } : {}) }),
      allianceFrames(gist),
    );
    // The tracker's saved copies, not the game's numbers (its live lookups need its Pro plan):
    // the Steward is told, and a refresh that brought nothing live isn't counted (owner,
    // 2027-01-01). The wait between two stays.
    if (out.notLive?.length && out.notLive.length >= out.asked - out.failed.length) {
      try {
        await updateGist((fresh) => {
          const d = gistJson(fresh, FILE, {});
          if (d.positions?.day !== gameDay() || !(d.positions.count > 0)) return null;
          d.positions = { ...d.positions, count: d.positions.count - 1 };
          refresh = positionsRefreshState({ files: { [FILE]: { content: JSON.stringify(d) } } });
          return { files: { [FILE]: d }, description: 'NAP positions: a refresh not counted' };
        });
      } catch (err) {
        console.warn('Positions refresh still counted:', err.message);
      }
    }
    return res.status(200).json({ ...out, refresh });
  } catch (err) {
    return res.status(502).json({ error: err.message, refresh });
  }
}

/** Alliance links a day between all Stewards (each costs a tracker request, found or not). */
export const LINKS_PER_DAY = 10;

function linksLeft(gist) {
  const d = gistJson(gist, FILE, {});
  const used = d.links?.day === gameDay() ? Number(d.links.count) || 0 : 0;
  return { used, left: Math.max(0, LINKS_PER_DAY - used), max: LINKS_PER_DAY };
}

/** Counts one alliance link attempt (it asked the tracker). */
async function countLink(gist, session) {
  try {
    await updateGist(
      (fresh) => {
        const d = gistJson(fresh, FILE, {});
        const today = gameDay();
        const count = (d.links?.day === today ? Number(d.links.count) || 0 : 0) + 1;
        d.links = { day: today, count };
        return {
          files: { [FILE]: d },
          description: `Alliance link by ${session.name || 'a Steward'}`,
        };
      },
      { gist },
    );
  } catch (err) {
    console.warn('Alliance link not counted:', err.message);
  }
}

function lookupsLeft(gist) {
  const d = gistJson(gist, FILE, {});
  const used = d.lookups?.day === gameDay() ? Number(d.lookups.count) || 0 : 0;
  return { used, left: Math.max(0, LOOKUPS_PER_DAY - used), max: LOOKUPS_PER_DAY };
}

/** Renamed NAP alliances, each with its colour (Discord role colour first, as elsewhere). */
async function renamedWithColours(gist) {
  const raw = gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
  const list = await renamedAlliances(napTags(raw));
  if (!list.length) return list;
  const colours = sanitizeAlliances(raw, await getRoleColors().catch(() => ({})));
  return list.map((r) => ({ ...r, color: colours[r.tag]?.color || null }));
}

/** Tags whose game alliance changed under them, each with its colour. */
async function mismatchedWithColours(gist) {
  const raw = gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
  const list = await mismatchedAlliances(napTags(raw));
  if (!list.length) return list;
  const colours = sanitizeAlliances(raw, await getRoleColors().catch(() => ({})));
  return list.map((m) => ({ ...m, color: colours[m.tag]?.color || null }));
}

/**
 * NAP alliances the latest Top 4 race day or Stats snapshot couldn't find, with no game
 * number saved for them and not already followed as renamed: [{ tag, name, color }].
 */
async function unfoundAlliances(gist) {
  const raw = gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
  const tags = napTags(raw);
  const missing = new Set();
  const race = latestRace(gist);
  const raceDays = Object.entries(race?.taken || {})
    .filter(([, at]) => at)
    .map(([d]) => d);
  if (raceDays.length) {
    for (const row of race.rows) {
      if (tags.includes(row.tag) && raceDays.every((d) => !Number.isFinite(row.days?.[d])))
        missing.add(row.tag);
    }
  }
  const summary = await readStatsSummary().catch(() => null);
  const lastDay = summary?.days?.[summary.days.length - 1];
  if (lastDay) {
    for (const t of tags) if (!Number.isFinite(summary.alliances?.[t]?.[lastDay])) missing.add(t);
  }
  if (!missing.size) return [];
  const { ids, renamed } = await readAllianceIds();
  const colours = sanitizeAlliances(raw, await getRoleColors().catch(() => ({})));
  return [...missing]
    .filter((t) => !ids[t]?.aid && !renamed[t])
    .map((t) => ({ tag: t, name: raw[t]?.name || '', color: colours[t]?.color || null }));
}

/** ?steward=link&tag=HMDA&now=Arch: the alliance the site calls `tag` is `now` in the game. */
async function linkRenamed(req, res, { gist, session }) {
  const raw = gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
  const tag = String(req.query.tag || '').trim();
  const now = String(req.query.now || '')
    .trim()
    .replace(/^\[|\]$/g, '')
    .slice(0, 24);
  if (!napTags(raw).includes(tag) || !now) {
    return res.status(400).json({ error: say('api_dashboard.link_bad') });
  }
  if (now === tag) return res.status(400).json({ error: say('api_dashboard.link_same') });
  // Another alliance the site already has: not this one under a new name
  if (Object.keys(raw).includes(now)) {
    return res.status(409).json({ error: say('api_dashboard.link_taken', { tag: `[${now}]` }) });
  }
  // At most LINKS_PER_DAY a day: a stuck page or repeated typos can't use up requests
  const before = linksLeft(gist);
  if (!before.left) {
    return res.status(429).json({ error: say('api_dashboard.links_used'), links: before });
  }
  const found = await fetchAllianceByTag(now, { fresh: true, timeoutMs: 7000, use: 'steward' });
  await countLink(gist, session);
  const links = { ...before, used: before.used + 1, left: before.left - 1 };
  if (!found) {
    return res
      .status(404)
      .json({ error: say('api_dashboard.link_not_found', { tag: `[${now}]` }), links });
  }
  if (!found.aid) return res.status(502).json({ error: say('api_dashboard.player_unavailable') });
  await linkAlliance(tag, found);
  return res.status(200).json({ linked: { tag, now: found.tag, name: found.name }, links });
}

/** The longest alliance name kept (the game's are shorter). */
const NAME_MAX = 40;

/**
 * The Steward page's season pauses card: the pauses under way or to come, today's GT date,
 * the alliances a King can be (by rank, with colours) and who holds the Capitol now.
 */
async function pausesView(gist) {
  const state = gistJson(gist, 'calendar-state.json', {});
  const config = { ...DEFAULT_CALENDAR_CONFIG, ...state };
  const map = gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
  const rewards = gistJson(gist, 'rewards-data.json', {});
  const now = Date.now();
  const status = getCycleState(new Date(now), config);
  const slot = status.scheduleSlot;
  // The holder now: the King while frozen, else this week's scheduled alliance once it has
  // captured, else last week's (the one holding it until Friday). This week's alliance comes
  // from the round the week belongs to (a new one starts on the Off-Week's Monday, roundFor);
  // last week's from the saved round, which moves on only at Friday's reward period.
  const stored = rewards.cycle_state || {};
  const thisRound = roundFor(stored, { alliances: map }, status.clockWeek).active_schedule || {};
  const order = ['week_1', 'week_2', 'week_3', 'downtime'];
  const prev = order[(order.indexOf(slot) + 3) % 4];
  // (A Steward's correction of either week's holder comes first: api/_rotation_fix.js)
  const lastWeek = getCycleState(new Date(now - 7 * 86400000), config);
  const holder = status.pause?.capitol
    ? status.pause.capitol.king
    : (status.capitolCaptured
        ? status.fixed?.tag || thisRound[slot]
        : lastWeek.fixed?.tag || stored.active_schedule?.[prev]) || null;
  const coloured = sanitizeAlliances(map, await getRoleColors().catch(() => ({})));
  // The coming weeks as the site will show them, with ⚠️ doubles and skips, and the
  // corrections to come (api/_rotation_preview.js)
  const preview = previewRotation({ config, cycleState: stored, map: { alliances: map }, now });
  return {
    today: gtDate(now, config),
    pauses: currentPauses(config, now),
    rotation: preview,
    fixes: currentFixes(config, preview.rows, now),
    holder,
    alliances: Object.entries(coloured)
      .map(([tag, a]) => ({ tag, rank: parseInt(a?.rank, 10) || null, color: a?.color || null }))
      .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)),
  };
}

export async function stewardTools(req, res, { gist, session }) {
  // The test Steward (api/_test_steward.js) is checked on the request itself, not trusted from
  // the session: the test site, its key, and an allowlisted action
  const test = Boolean(testSteward(req));
  if (!isSteward(session.uid) && !test) {
    return res.status(403).json({ error: say('api_dashboard.stewards_only') });
  }
  const what = String(req.query.steward);

  // The test Steward's page: the test Gist's own records only, nothing fetched from Discord,
  // the game tracker or the picture store, and no tools that would reach them
  if (what === 'overview' && test) {
    return res.status(200).json({
      testSteward: true,
      pending: [],
      race: null,
      lookups: lookupsLeft(gist),
      usage: trackerUsage(gist),
      skins: null,
      renamed: [],
      unfound: [],
      links: linksLeft(gist),
      mismatched: [],
      newTags: [],
      roster: [],
      tidy: null,
      testCopy: gistJson(gist, TEST_COPY_FILE, null)?.copiedAt || '',
    });
  }

  if (what === 'overview') {
    const images = readImages(gist);
    const pending = Object.values(images.pending)
      .sort((a, b) => a.at - b.at)
      .map((p) => ({
        id: p.id,
        tag: p.tag,
        kind: p.kind,
        label: IMAGE_KINDS[p.kind]?.label || p.kind,
        by: p.name,
        at: p.at,
      }));
    const race = latestRace(gist);
    return res.status(200).json({
      pending,
      // Which cards this Steward keeps folded (api/_steward_folds.js)
      folds: await readFolds(session.uid),
      race: race
        ? {
            id: race.id,
            taken: race.taken,
            finished: race.finished,
            top: race.rows.filter((r) => r.complete).slice(0, 6),
            missing: race.rows.filter((r) => !r.complete).map((r) => r.tag),
          }
        : null,
      lookups: lookupsLeft(gist),
      usage: trackerUsage(gist),
      // The nightly Sanctuary skin collection (api/_skins.js): is it keeping up?
      skins: await skinsStatus().catch(() => null),
      // NAP alliances renamed in the game, still measured by their game number meanwhile,
      // with the alliance's colour (as on the rest of the site)
      renamed: await renamedWithColours(gist).catch(() => []),
      // NAP alliances the game didn't find, with no number to follow: a Steward can link them
      unfound: await unfoundAlliances(gist).catch(() => []),
      links: linksLeft(gist),
      // A tag that now answers with a different game alliance (safeguard 4)
      mismatched: await mismatchedWithColours(gist).catch(() => []),
      // Alliances new on the map while others are off it: same alliance, or new? (plan step 1)
      newTags: pendingAlliances(readRegister(gist)),
      // Every alliance with its tag history, for the rename tool (step 7; retired ones too)
      roster: allianceRoster(readRegister(gist)),
      // The moves' backups, for the tidy-up (alliance IDs step 8)
      tidy: await tidyList(gist).catch(() => null),
      // On the test site: when its data was last copied from the live site (/devupdate)
      testCopy: isTestDeployment() ? gistJson(gist, TEST_COPY_FILE, null)?.copiedAt || '' : null,
    });
  }

  // Which settings this deployment has: names, never values (api/_settings_check.js)
  if (what === 'settings') return res.status(200).json({ settings: settingsSet() });

  // The cards this Steward folded or opened: ?steward=folds-save&data={"<card>":true|false}
  if (what === 'folds-save') {
    try {
      const kept = await saveFolds(session.uid, req.query.data);
      return res.status(kept ? 200 : 400).json({ ok: kept });
    } catch (err) {
      // The page keeps its own copy and sends it again next time
      console.error('Folds not saved:', err.message);
      return res.status(503).json({ ok: false });
    }
  }

  // Alliance settings (owner request, 2026-11-23): one alliance's name, colour and pictures,
  // for the Steward page's settings once one is picked (?steward=alliance&id=al_…)
  if (what === 'alliance') {
    const a = readRegister(gist).alliances[String(req.query.id || '')];
    const map = gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
    const key = a && findAllianceKey(map, a.tag);
    if (!key) return res.status(404).json({ error: say('api_dashboard.alliance_unknown') });
    return res.status(200).json({
      alliance: {
        id: a.id,
        tag: key,
        name: map[key]?.name || a.name || '',
        rank: map[key]?.rank ?? null,
        color: sanitizeAlliances({ [key]: map[key] || {} }, await getRoleColors())[key].color,
      },
      images: { ...imageStatus(gist, key), canRemove: true },
    });
  }
  // The alliance's full name (?steward=name&id=al_…&name=…): kept in the alliance list
  if (what === 'name') {
    const name = String(req.query.name || '')
      .replace(/\p{Cc}/gu, '')
      .trim()
      .slice(0, NAME_MAX);
    if (!name) return res.status(400).json({ error: say('api_dashboard.name_bad') });
    const id = String(req.query.id || '');
    let tag = null;
    await updateGist((g) => {
      const register = readRegister(g);
      const a = register.alliances[id];
      const map = gistJson(g, 'map-state.json', { alliances: {} });
      const key = a && findAllianceKey(map.alliances || {}, a.tag);
      if (!key) return {};
      tag = key;
      if (map.alliances[key].name === name && a.name === name) return {};
      map.alliances[key] = { ...map.alliances[key], name };
      // The register's copy too (the Steward page's list and passes read it)
      register.alliances[id] = { ...a, name };
      return {
        files: {
          [REGISTER_FILE]: register,
          'map-state.json': { ...map, lastUpdated: new Date().toISOString() },
        },
        description: `Alliance name for [${key}] by ${session.name || 'a Steward'}`,
      };
    });
    if (!tag) return res.status(404).json({ error: say('api_dashboard.alliance_unknown') });
    return res.status(200).json({ ok: true, tag, name });
  }

  if (what === 'positions') return napPositions(req, res, { gist, session });
  if (what === 'link') return linkRenamed(req, res, { gist, session });
  // A Steward's answer for an alliance new on the map: ?steward=newtag&id=al_…&same=al_… (or
  // no `same`: a new alliance)
  // Alliance IDs step 8: the tidy-up (the moves' backups deleted)
  if (what === 'tidy') {
    try {
      const out = await tidyUp(gist);
      if (out.error) {
        return res.status(409).json({ error: say(`api_dashboard.${out.error}`, out.vars || {}) });
      }
      return res.status(200).json(out);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
  // The rename tool (alliance IDs step 7): rename, swap two tags, retire or bring back
  if (['rename', 'swap', 'retire', 'unretire'].includes(what)) {
    const q = req.query || {};
    const by = session.name || 'a Steward';
    const change =
      what === 'rename'
        ? (r) => renameInRegister(r, String(q.id || ''), String(q.to || ''))
        : what === 'swap'
          ? (r) => swapInRegister(r, String(q.a || ''), String(q.b || ''))
          : (r) => retireInRegister(r, String(q.id || ''), what === 'retire');
    const out = await saveRegisterChange(change, `Alliance ${what} by ${by}`);
    if (out?.error) {
      return res.status(409).json({ error: say(`api_dashboard.${out.error}`, out.vars || {}) });
    }
    return res.status(200).json({ ok: true, changed: out?.changed || [] });
  }
  if (what === 'newtag') {
    const ok = await answerPending(
      String(req.query.id || ''),
      String(req.query.same || '') || null,
    );
    return ok
      ? res.status(200).json({ answered: req.query.id })
      : res.status(409).json({ error: say('api_dashboard.pending_gone') });
  }
  // Safeguard 4: the alliance the tag answers with now is the one the site means after all
  if (what === 'relink') {
    const raw = gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
    const tag = String(req.query.tag || '').trim();
    if (!napTags(raw).includes(tag))
      return res.status(400).json({ error: say('api_dashboard.link_bad') });
    const done = await relinkAlliance(tag);
    return done
      ? res.status(200).json({ relinked: tag })
      : res.status(409).json({ error: say('api_dashboard.relink_none') });
  }

  // Which servers are on Season 2's map (api/_map_seasons.js; owner, 2026-12-13):
  // ?steward=map-seasons | ?steward=map-seasons-save&newest=<server number, or empty>
  if (what === 'map-seasons') {
    const saved = gistJson(gist, SEASONS_FILE, {});
    return res
      .status(200)
      .json({ ...seasonsView(saved), by: saved.by || null, at: saved.at || null });
  }
  if (what === 'map-seasons-save') {
    const out = saveNewest(req.query.newest, { by: session.name || 'a Steward' });
    if (out.error) return res.status(400).json({ error: say(`api_dashboard.${out.error}`) });
    await updateGist(
      () => ({
        files: { [SEASONS_FILE]: out.saved },
        description: `Season 2 map: newest server set to ${out.saved.season2_newest ?? 'none'} by ${out.saved.by}`,
      }),
      { gist },
    );
    return res
      .status(200)
      .json({ ok: true, ...seasonsView(out.saved), by: out.saved.by, at: out.saved.at });
  }

  // The planning board's turn pings (api/_board_pings.js; step 6c): the NAP server's planning
  // channel. ?steward=board-pings | ?steward=board-pings-save&channel=<channel ID, or empty>
  if (what === 'board-pings') {
    const saved = gistJson(gist, BOARDS_FILE, {}).pings || {};
    let channels = [];
    let error = null;
    try {
      channels = await napChannels();
    } catch (err) {
      error = err.message;
    }
    return res.status(200).json({
      channel: cleanChannel(saved.channel),
      by: saved.by || null,
      at: saved.at || null,
      channels,
      error,
    });
  }
  if (what === 'board-pings-save') {
    const channel = cleanChannel(req.query.channel);
    if (req.query.channel && !channel) {
      return res.status(400).json({ error: say('map_session.board_ping_bad_channel') });
    }
    if (channel) {
      // A channel of the NAP server, where the bot can post: it says hello there first
      const known = await napChannels().catch(() => []);
      if (!known.some((c) => c.id === channel)) {
        return res.status(400).json({ error: say('map_session.board_ping_bad_channel') });
      }
      const sent = await sendMessage(channel, {
        content: say('map_session.board_ping_here'),
        allowed_mentions: { parse: [] },
      }).catch(() => null);
      if (!sent?.ok) {
        return res.status(409).json({ error: say('map_session.board_ping_no_post') });
      }
    }
    const pings = { channel, by: session.name || 'a Steward', at: new Date().toISOString() };
    await updateGist(
      (fresh) => {
        const file = gistJson(fresh, BOARDS_FILE, {});
        return {
          files: { [BOARDS_FILE]: { ...file, pings } },
          description: `Planning board pings: channel ${channel ? 'chosen' : 'removed'} by ${pings.by}`,
        };
      },
      { gist },
    );
    // The store's copy, which open boards read when a turn starts
    if (storeConfig()) {
      const key = `${keyPrefix()}ping`;
      await store([channel ? ['SET', key, channel] : ['DEL', key]]).catch((err) =>
        console.error('Planning board pings:', err.message),
      );
    }
    return res.status(200).json({ ok: true, ...pings });
  }

  // Season pauses (api/_season_pause.js; owner, 2026-12-13): the list, and a save or an end.
  // ?steward=pauses | ?steward=pause-save&data=<JSON> | ?steward=pause-end&id=pause_…
  if (what === 'pauses') return res.status(200).json(await pausesView(gist));
  if (what === 'pause-save' || what === 'pause-end') {
    let input = null;
    if (what === 'pause-save') {
      try {
        input = JSON.parse(String(req.query.data || ''));
      } catch {
        return res.status(400).json({ error: say('api_dashboard.pause_parts') });
      }
    }
    const by = session.name || 'a Steward';
    let out = null;
    await updateGist(
      (fresh) => {
        const state = gistJson(fresh, 'calendar-state.json', { custom_events: [] });
        const config = { ...DEFAULT_CALENDAR_CONFIG, ...state };
        const alliances = gistJson(fresh, 'map-state.json', { alliances: {} }).alliances || {};
        out =
          what === 'pause-save'
            ? savePause(config, input, { alliances, by })
            : endPause(config, String(req.query.id || ''), { by });
        if (out.error) return null;
        state.season_pauses = config.season_pauses;
        return {
          files: { 'calendar-state.json': state },
          description: `Season pause ${what === 'pause-save' ? 'saved' : 'ended'} by ${by}`,
        };
      },
      { gist },
    );
    if (out?.error) return res.status(409).json({ error: say(`api_dashboard.${out.error}`) });
    return res.status(200).json({ ok: true, ...(out || {}) });
  }

  // The rotation preview with a draft pause or correction, not saved:
  // ?steward=rotation-preview&data={"pause":{…}} | {"fix":{…}}
  if (what === 'rotation-preview') {
    let input = null;
    try {
      input = JSON.parse(String(req.query.data || ''));
    } catch {
      return res.status(400).json({ error: say('api_dashboard.fix_date') });
    }
    const state = gistJson(gist, 'calendar-state.json', {});
    const out = previewDraft({
      config: { ...DEFAULT_CALENDAR_CONFIG, ...state },
      cycleState: gistJson(gist, 'rewards-data.json', {}).cycle_state || {},
      map: gistJson(gist, 'map-state.json', { alliances: {} }),
      pause: input?.pause || null,
      fix: input?.fix || null,
    });
    if (out.error) return res.status(409).json({ error: say(`api_dashboard.${out.error}`) });
    return res.status(200).json(out);
  }

  // Rotation corrections (api/_rotation_fix.js): a save, or an undo of one (both weeks of a
  // swap). ?steward=fix-save&data=<JSON> | ?steward=fix-undo&group=fix_…
  if (what === 'fix-save' || what === 'fix-undo') {
    let input = null;
    if (what === 'fix-save') {
      try {
        input = JSON.parse(String(req.query.data || ''));
      } catch {
        return res.status(400).json({ error: say('api_dashboard.fix_date') });
      }
    }
    const by = session.name || 'a Steward';
    let out = null;
    await updateGist(
      (fresh) => {
        const state = gistJson(fresh, 'calendar-state.json', { custom_events: [] });
        const config = { ...DEFAULT_CALENDAR_CONFIG, ...state };
        out =
          what === 'fix-save'
            ? saveFix(config, input, {
                cycleState: gistJson(fresh, 'rewards-data.json', {}).cycle_state || {},
                map: gistJson(fresh, 'map-state.json', { alliances: {} }),
                by,
              })
            : undoFix(config, String(req.query.group || ''));
        if (out.error) return null;
        state.rotation_fixes = config.rotation_fixes;
        return {
          files: { 'calendar-state.json': state },
          description: `Rotation correction ${what === 'fix-save' ? 'saved' : 'undone'} by ${by}`,
        };
      },
      { gist },
    );
    if (out?.error) return res.status(409).json({ error: say(`api_dashboard.${out.error}`) });
    return res.status(200).json({ ok: true, ...(out || {}) });
  }

  if (what === 'quota') {
    const quota = await fetchQuota();
    return res.status(200).json({ quota, usage: trackerUsage(gist) });
  }

  if (what === 'player') {
    const before = lookupsLeft(gist);
    if (!before.left) {
      return res.status(429).json({ error: say('api_dashboard.lookups_used'), lookups: before });
    }
    const found = await fetchPlayer(req.query.uid, { use: 'steward' });
    if (found.error) {
      return res.status(found.error === 'not_found' ? 404 : 502).json({
        error: say(
          found.error === 'not_found'
            ? 'api_dashboard.player_not_found'
            : 'api_dashboard.player_unavailable',
        ),
        lookups: before,
      });
    }
    // The map's game view keeps their skin (no extra request)
    try {
      await noteSkin(found.player);
    } catch (err) {
      console.warn('Skin not kept:', err.message);
    }
    // Counted once it worked (a failed lookup doesn't use up the day's allowance)
    let lookups = { ...before, used: before.used + 1, left: before.left - 1 };
    try {
      await updateGist(
        (fresh) => {
          const d = gistJson(fresh, FILE, {});
          const today = gameDay();
          const count = (d.lookups?.day === today ? Number(d.lookups.count) || 0 : 0) + 1;
          d.lookups = { day: today, count };
          lookups = {
            used: count,
            left: Math.max(0, LOOKUPS_PER_DAY - count),
            max: LOOKUPS_PER_DAY,
          };
          return {
            files: { [FILE]: d },
            description: `Steward lookup by ${session.name || 'a Steward'}`,
          };
        },
        { gist },
      );
    } catch (err) {
      console.warn('Steward lookup not counted:', err.message);
    }
    return res.status(200).json({
      player: applyAllianceFrames(found.player, allianceFrames(gist)),
      quota: found.quota,
      lookups,
      usage: trackerUsage(gist),
    });
  }

  return res.status(400).json({ error: 'Unknown request.' });
}
