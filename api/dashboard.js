// api/dashboard.js — the Alliance Dashboard (portal/dashboard.html).
//
// GET  (Authorization: Bearer <login pass>) [?alliance=TAG, Stewards only]
//      The viewer's alliance dashboard, filtered here for their rank, and for leaders the
//      weekly reward and nomination status.
// POST { action: 'nominate-link' [, alliance] } (same pass): a nomination link for R5s and
//      Stewards, as /nominate gives in Discord.
// POST { action: 'save-widget' | 'delete-widget' | 'move-widget', ... [, alliance] }: leaders
//      edit their dashboard's charts and tables (api/_dashboard.js applyDashboardEdit).
// POST { action: 'load-source', source } reads a Google Sheet / Doc for the editor's preview;
//      { action: 'sync-widget', id } refreshes a saved chart from its sheet
//      (api/_google_source.js: Google hosts only).
// POST { action: 'resolve-ids', kind: 'player'|'alliance', ids } (leaders): names and pictures
//      for a chart of IDs in the editor's preview (api/_chart_labels.js; the GET adds `ids`).
//
// Rules and storage: api/_dashboard.js and docs/DECISIONS.md ("Alliance Dashboard").
// Also hosts: the Steward tools page (?steward=, api/_steward_tools.js), "My members"
// (?positions), the Caravan Rotor (caravan-*), nominate-link, planning the map together in the
// Discord Activity (?map-session, map-session-*: api/_map_session.js) and alliance plans
// (?alliance-plan=, alliance-plan-save: api/_alliance_plans.js), and Keep the Lantern Lit
// (?lantern, lantern-*: api/_lantern_page.js). See docs/API-MAP.md.

import {
  ID_PATTERN,
  allianceById,
  allianceByTag,
  onMap,
  readRegister,
  withCurrentAlliance,
} from './_alliance_register.js';
import { newCaravanKey } from './_caravan_export.js';
import { gistJson, isGistConfigured, readGist, updateGist } from './_gist.js';
import { createToken, verifySessionToken } from './_tokens.js';
import { alliancePlan, isAlliancePlanRequest } from './_alliance_plans.js';
import { isSteward } from './_stewards.js';
import { sanitizeAlliances } from './_alliances.js';
import { cachedAlliance, fetchAlliance, memberPictures } from './_tracker.js';
import { stewardTools } from './_steward_tools.js';
import { testSteward } from './_test_steward.js';
import { migrationForAlliance, migrationMap, migrationSteward } from './_migration.js';
import { blacklistSteward } from './_blacklist.js';
import { myAppearance } from './_appearance.js';
import { isMapSessionRequest, mapSession } from './_map_session.js';
import { freshSession } from './_session_fresh.js';
import { isLanternRequest, lanternPage, lanternViewerPage } from './_lantern_page.js';
import { liveViewer } from './_live_viewer.js';
import { isTestPlayer, testPlayerPage } from './_test_player.js';
import { inSandbox } from './_sandbox.js';
import { rosterSeed } from './_sandbox_seed.js';
import { settingsSet } from './_settings_check.js';
import { readPlayerIndex, readSkinMap } from './_stats.js';
import { readAllianceIds } from './_alliance_ids.js';
import { idOf, resolveIds, wantedIds } from './_chart_labels.js';
import { allianceFrame, allianceFrames, imageStatus, frameFor } from './_alliance_images.js';
import { getRoleColors } from './_role_colors.js';
import { DEFAULT_CALENDAR_CONFIG } from './_cycle_clock.js';
import { getRewardPeriod } from './_reward_period.js';
import { linkList, readSavedList, sheetCallAllowed } from './_sheet_list.js';
import {
  fetchSourceTable,
  fetchSourceTabs,
  fetchSheetTabs,
  fetchSheetGrid,
} from './_google_source.js';
import {
  applyDashboardEdit,
  chartMet,
  chartText,
  countRefresh,
  dashboardFile,
  findAllianceKey,
  readDashboard,
  refreshState,
  rewardStatus,
  viewerAccess,
  visibleDashboard,
  publicKeyRecord,
} from './_dashboard.js';
import { inLanguage, say, utcTime } from './_messages.js';
import { keepRosters } from './_phone_roster.js';
import { setPart, withUsage } from './_usage.js';
import { isUsageRequest, usageSteward } from './_usage_steward.js';
import { crashSteward, isCrashReport, isCrashRequest, takeCrash } from './_crashes.js';

const calendarConfig = (gist) => ({
  ...DEFAULT_CALENDAR_CONFIG,
  ...gistJson(gist, 'calendar-state.json', {}),
});

function handler(req, res) {
  return inLanguage(req, () => respond(req, res));
}

async function respond(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  // A page's script broke (api/_crashes.js): anyone's page, signed in or not
  if (isCrashReport(req)) return takeCrash(req, res);
  const botToken = process.env.DISCORD_BOT_TOKEN;
  if (!botToken || !isGistConfigured()) {
    return res.status(500).json({ error: 'The server is not configured.' });
  }

  const pass = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  let session = verifySessionToken(pass, botToken);
  // The test Steward (api/_test_steward.js): the test site only, a few Steward tools actions
  // only, straight to them and nowhere else
  if (!session && testSteward(req)) {
    let gist;
    try {
      gist = await readGist({ timeoutMs: 5000 });
    } catch (err) {
      return res
        .status(503)
        .json({ error: say('api_dashboard.load_failed', { reason: err.message }) });
    }
    return stewardTools(req, res, { gist, session: testSteward(req) });
  }
  // The test player (api/_test_player.js): the test site only, in its own sandbox
  if (!session && isTestPlayer(req)) {
    return testPlayerPage(req, res, { dashboard: allianceDashboard });
  }
  // The view-only player (api/_live_viewer.js): the live site only, three read-only answers
  const viewer = session ? null : liveViewer(req);
  if (viewer) {
    if (req.query.settings) return res.status(200).json({ settings: settingsSet() });
    setPart('lantern-page');
    return lanternViewerPage(req, res, viewer);
  }
  if (!session) {
    return res.status(401).json({
      error: say('api_dashboard.signed_out'),
      code: 'login',
    });
  }
  // Its rank and alliance as they are now, checked again once a day (api/_session_fresh.js)
  session = await freshSession(session);
  const steward = isSteward(session.uid);
  const access = viewerAccess(session, steward);
  // Planning the map together in the Discord Activity (api/_map_session.js): before the Gist
  // is read, as the map checks the session every few seconds
  if (isMapSessionRequest(req)) {
    setPart('board');
    return mapSession(req, res, { session, steward });
  }
  // Keep the Lantern Lit (api/_lantern_page.js): WLO's game, also before the Gist is read
  if (isLanternRequest(req)) {
    setPart('lantern-page');
    return lanternPage(req, res, { session, steward });
  }
  // The Steward usage card (api/_usage.js): Stewards only, before the Gist is read
  if (isUsageRequest(req)) return usageSteward(req, res, { steward });
  // The page crashes card (api/_crashes.js): Stewards only
  if (isCrashRequest(req)) return crashSteward(req, res, { steward });

  let gist;
  try {
    gist = await readGist({ timeoutMs: 5000 });
  } catch (err) {
    return res
      .status(503)
      .json({ error: say('api_dashboard.load_failed', { reason: err.message }) });
  }
  // The person's own Appearance, saved to their account (api/_appearance.js): anyone signed
  // in, whatever their alliance
  if (
    (req.method === 'GET' && req.query?.me === 'appearance') ||
    (req.method === 'POST' && req.body?.action === 'save-my-appearance')
  ) {
    return myAppearance(req, res, { gist, session, secret: botToken });
  }
  // The member's alliance as it is now (its ID in the register; plan step 1)
  session = withCurrentAlliance(session, gist);
  // The register can't vouch for the pass's alliance any more (renamed, or its tag taken by
  // another alliance): sign in again rather than guess. Stewards carry on (they pick any).
  if (session.allianceStale && !steward) {
    return res.status(401).json({ error: say('api_dashboard.alliance_changed'), code: 'login' });
  }
  // The alliance's own Season 2 plan (api/_alliance_plans.js): its R4s and R5s only
  if (isAlliancePlanRequest(req)) {
    setPart('board');
    return alliancePlan(req, res, { gist, session });
  }
  // The server migration tool (api/_migration.js): Stewards only, checked in there
  if (
    (req.method === 'GET' && req.query?.steward === 'migration') ||
    (req.method === 'POST' && String(req.body?.action || '').startsWith('migration-'))
  ) {
    return migrationSteward(req, res, { gist, session });
  }
  // The blacklist's Steward extras (api/_blacklist.js): Stewards only, checked in there
  if (
    (req.method === 'GET' && req.query?.steward === 'blacklist') ||
    (req.method === 'POST' && req.body?.action === 'blacklist-refresh')
  ) {
    return blacklistSteward(req, res, { gist, session });
  }
  // The Steward tools page (portal/steward.html): Stewards only, checked in there
  if (req.method === 'GET' && req.query?.steward) return stewardTools(req, res, { gist, session });

  // Site-wide default switch/UI appearance (portal/user.html): Stewards only
  if (req.method === 'POST' && req.body?.action === 'save-site-appearance') {
    if (!steward) {
      return res.status(403).json({ error: say('api_dashboard.stewards_only') });
    }
    const ALLOWED_FX = new Set([
      'random',
      'still',
      'bubbles',
      'settle',
      'waves',
      'tide',
      'calm',
      'ripple',
      'deep',
      'caustic',
      'sweep',
      'heartbeat',
      'filament',
      'arc',
      'flame-flow',
      'smoke-flow',
      'ember-swirl',
      'flurry',
      'blizzard',
      'crystal',
      'drift',
      'radar',
      'spores',
      'static',
      'molten',
      'ashfall',
    ]);
    const ALLOWED_PAINTS = new Set([
      'random',
      'match',
      'grad',
      'light',
      'dark',
      'white',
      'plague',
      'sanctuary',
      'miasma',
      'blue',
      'blood',
      'ember',
      'smoke',
      'frost-blue',
      'silver',
      'toxic',
      'lantern',
      'phosphor',
      'void',
    ]);
    // "Seasonal" (js/theme-init.js): 'seasonal', 'seasonal-random' or 'seasonal:<choice>'
    const SEASONAL = /^seasonal(?:-random|:[a-z][a-z-]{0,30})?$/;
    const okFx = (v) => ALLOWED_FX.has(v) || (typeof v === 'string' && SEASONAL.test(v));
    const okPaint = (v) => ALLOWED_PAINTS.has(v) || (typeof v === 'string' && SEASONAL.test(v));
    const SLOTS = ['toggle', 'primary', 'nav', 'pill'];
    const scope = req.body.scope === 'individual' ? 'individual' : 'linked';
    const fx = okFx(req.body.fx) ? req.body.fx : 'still';
    const paint = okPaint(req.body.paint) ? req.body.paint : 'match';
    const rawSlots = req.body.slots && typeof req.body.slots === 'object' ? req.body.slots : {};
    const slots = {};
    for (const s of SLOTS) {
      const pair = rawSlots[s] && typeof rawSlots[s] === 'object' ? rawSlots[s] : {};
      slots[s] = {
        fx: scope === 'individual' && okFx(pair.fx) ? pair.fx : fx,
        paint: scope === 'individual' && okPaint(pair.paint) ? pair.paint : paint,
      };
    }
    const payload = {
      scope,
      fx,
      paint,
      slots,
      updatedAt: Date.now(),
      updatedBy: session.name || String(session.uid || ''),
    };
    await updateGist(
      () => ({
        files: { 'site-appearance.json': payload },
        description: `Update site appearance default (${payload.updatedBy || 'Steward'})`,
      }),
      { gist },
    );
    return res.status(200).json({ ok: true, appearance: payload });
  }

  return allianceDashboard(req, res, { gist, session, steward, access });
}

/**
 * The tracker's answer for an alliance; in the test player's sandbox, an invented one.
 * `heldAlliance`: only one already here, without asking.
 */
const askAlliance = (tag, options) => (inSandbox() ? rosterSeed(tag) : fetchAlliance(tag, options));
const heldAlliance = (tag) => (inSandbox() ? rosterSeed(tag) : cachedAlliance(tag));

/**
 * The Alliance Dashboard itself, once it's known who asks: the page's data, and leaders'
 * changes. Also the test player's (api/_test_player.js), with its sandbox's Gist.
 */
async function allianceDashboard(req, res, { gist, session, steward, access }) {
  const mapState = gistJson(gist, 'map-state.json');
  const alliances = mapState.alliances || {};

  // Whose dashboard: your own; Stewards may pick any alliance.
  // A link may name the alliance by its ID (?id=al_…, plan step 1) or by its tag (?alliance=).
  // Only the page's address, and only an alliance ID: a save's body has an `id` of its own
  // (the chart being deleted or refreshed), which is never an alliance.
  const askedId =
    req.method === 'GET' && ID_PATTERN.test(String(req.query?.id || '')) ? req.query.id : null;
  const byId = askedId ? allianceById(readRegister(gist), askedId) : null;
  // Only an alliance on the map: an old ID's tag may be another alliance's now
  if (askedId && !onMap(byId)) {
    return res.status(404).json({ error: say('api_dashboard.no_alliance'), code: 'no_alliance' });
  }
  const asked = byId?.tag || (req.method === 'GET' ? req.query?.alliance : req.body?.alliance);
  // A Steward's change for an alliance that isn't there any more (renamed or removed since
  // their page loaded) is refused (review, 2026-12-24: it went to the Steward's own alliance,
  // or the top-ranked one, instead)
  if (steward && asked && req.method === 'POST' && !findAllianceKey(alliances, asked)) {
    return res
      .status(404)
      .json({ error: say('api_dashboard.alliance_unknown'), code: 'no_alliance' });
  }
  const tag =
    (steward && asked && findAllianceKey(alliances, asked)) ||
    findAllianceKey(alliances, session.alliance) ||
    (steward ? firstByRank(alliances) : null);
  if (!tag) {
    return res.status(404).json({
      error: say('api_dashboard.no_alliance'),
      code: 'no_alliance',
    });
  }

  if (req.method === 'POST') {
    if (req.body?.action === 'nominate-link') {
      return nominateLink(req, res, { gist, mapState, tag, access });
    }
    return editDashboard(req, res, { gist, tag, access, session, alliances });
  }

  // The territory map's "My members" (owner request, 2026-11-19): where the leader's own
  // alliance members' Sanctuaries are. Leaders only, their own alliance only (Stewards: the
  // alliance asked for); from the roster's lookup, so no extra tracker requests.
  if (req.query?.positions) return memberPositions(res, { gist, tag, alliances, access });

  // The migration tool's coordinates (owner request, 2026-12-04): where a table's player is on
  // their server, and their alliance there, for the map page (api/_migration.js)
  if (req.query?.['migration-map']) {
    return migrationMap(req, res, {
      gist,
      steward,
      leader: access.leader,
      allianceId: allianceByTag(readRegister(gist), tag)?.id,
    });
  }

  const body = {
    viewer: { name: session.name || '', tier: access.tier, canNominate: access.canNominate },
    alliance: {
      tag,
      rank: alliances[tag]?.rank ?? null,
      // The same colour as the Alliance page and /api/state (Discord role colour first).
      color: sanitizeAlliances({ [tag]: alliances[tag] || {} }, await getRoleColors())[tag].color,
    },
    dashboard: visibleDashboard(
      readDashboard(gistJson(gist, dashboardFile(tag, alliances, gist), {}), tag),
      access.leader,
    ),
  };
  if (steward) body.alliances = allianceList(alliances);

  // The roster view (owner request, 2026-11-18): the alliance's members from the Last Asylum
  // Tracker, for leaders only (owner, 2026-11-19: the "Members can view" option was removed).
  // One lookup serves the roster and the leaders' name checks; null without the tracker or
  // when it's slow.
  const saved = readDashboard(gistJson(gist, dashboardFile(tag, alliances, gist), {}), tag);
  // The Caravan Rotor shows players' pictures too (step 2), for whoever can see it
  const caravanShown = Boolean(body.dashboard.caravan);
  let live = null;
  if (access.leader || caravanShown) {
    // After a leader's refresh, a copy older than it isn't used (the tracker has the new one)
    const refreshedAt = Date.parse(saved.settings.rosterRefresh?.lastAt || '') || 0;
    live = await askAlliance(tag, {
      timeoutMs: 2500,
      newerThan: refreshedAt,
      use: 'alliance',
    });
    if (!inSandbox()) await keepRosters([live]); // for the officers' widget on phones
    // The alliance's own avatar frame, when switched on: in place of the game's default frame
    // (or of any frame, when the leaders chose so), frameFor() in api/_frames.js
    const frame = allianceFrame(gist, tag);
    if (access.leader) {
      body.roster = rosterBody(live, frame);
      body.roster.refresh = refreshState(saved.settings);
    }
    if (access.leader) body.members = live ? live.members.map((m) => m.name) : null;
    if (caravanShown) body.pictures = memberPictures(live, frame);
  }

  // Charts of player or alliance IDs (2026-12-01): their names and pictures, from what the
  // site keeps (api/_chart_labels.js); the roster only if fetched above or already held here
  const want = wantedIds(body.dashboard.widgets);
  if (want.player.size || want.alliance.size) {
    body.ids = await chartIds(want, { gist, tag, alliances, roster: live || heldAlliance(tag) });
  }

  if (access.leader) {
    // The alliance's card pictures (api/_alliance_images.js): R4/R5 send, the R5 or a
    // Steward may take a live one down.
    body.images = {
      ...imageStatus(gist, tag),
      canRemove:
        steward || (session.role === 'R5' && findAllianceKey(alliances, session.alliance) === tag),
    };
    // The server migration tool's tables a Steward shared with this alliance (read only,
    // only the columns ticked for officers; api/_migration.js). Left out when none is.
    const allianceId = allianceByTag(readRegister(gist), tag)?.id;
    const migration = allianceId
      ? await migrationForAlliance(gist, allianceId).catch(() => [])
      : [];
    if (migration.length) body.migration = migration;
    body.rewards = rewardStatus({
      tag,
      rewardsData: gistJson(gist, 'rewards-data.json'),
      mapState,
      nominations: gistJson(gist, 'rewards-nominations.json'),
      period: getRewardPeriod(Date.now(), calendarConfig(gist)),
    });
  }
  return res.status(200).json(body);
}

async function memberPositions(res, { gist, tag, alliances, access }) {
  if (!access.leader) {
    return res.status(403).json({ error: say('api_dashboard.positions_leaders_only') });
  }
  const settings = readDashboard(
    gistJson(gist, dashboardFile(tag, alliances, gist), {}),
    tag,
  ).settings;
  const refreshedAt = Date.parse(settings.rosterRefresh?.lastAt || '') || 0;
  const live = await fetchAlliance(tag, {
    timeoutMs: 3000,
    newerThan: refreshedAt,
    use: 'alliance',
  });
  if (!live) return res.status(502).json({ error: say('api_dashboard.positions_unavailable') });
  // Sanctuary skins collected so far (api/_skins.js), for the map's game view
  const skins = await readSkinMap().catch(() => ({}));
  const allianceFrameSetting = allianceFrame(gist, tag);
  return res.status(200).json({
    tag,
    takenAt: new Date(live.at - live.ageSeconds * 1000).toISOString(),
    members: live.members
      .filter((m) => Number.isFinite(m.x) && Number.isFinite(m.y))
      .map(({ uid, name, power, rank, x, y, avatar, kills, level, frame }) => ({
        uid,
        name,
        power,
        rank,
        x,
        y,
        avatar,
        // For the map's game view (its popup: kills, the Sanctuary level, the profile frame)
        kills,
        level,
        frame: frameFor(frame, allianceFrameSetting),
        skin: skins[String(uid)]?.[0] || null,
      })),
  });
}

/** Names and pictures for chart IDs (api/_chart_labels.js), from what the site already keeps. */
function chartIds(want, { gist, tag, alliances, roster }) {
  return resolveIds(want, {
    roster,
    tag,
    ownFrame: allianceFrame(gist, tag),
    // (the test player's sandbox has its invented roster only: these two hold real names)
    readIndex: inSandbox() ? null : () => readPlayerIndex(),
    readAids: inSandbox() ? null : () => readAllianceIds(),
    alliances,
    frames: allianceFrames(gist),
  });
}

/** The roster card's data from a tracker lookup (leaders only; null fields when there is none). */
function rosterBody(live, frame = null) {
  return {
    members: live
      ? frame
        ? live.members.map((m) => ({ ...m, frame: frameFor(m.frame, frame) }))
        : live.members
      : null,
    power: live ? live.power : null,
    ageSeconds: live ? live.ageSeconds : null,
    // When the game sent this copy: daily numbers count from the 00:00 GT reset
    takenAt: live ? new Date(live.at - live.ageSeconds * 1000).toISOString() : null,
  };
}

/**
 * The roster's Refresh button (leaders): a live lookup from the game, within the alliance's
 * daily allowance and cooldown (api/_dashboard.js refreshState). Counted only when it worked.
 */
async function refreshRoster(res, { gist, tag, alliances, session }) {
  const file = dashboardFile(tag, alliances, gist);
  const before = refreshState(readDashboard(gistJson(gist, file, {}), tag).settings);
  if (!before.left) return res.status(429).json({ error: say('api_dashboard.refresh_limit') });
  if (before.waitMinutes) {
    return res
      .status(429)
      .json({ error: say('api_dashboard.refresh_wait', { n: before.waitMinutes }) });
  }
  const live = await askAlliance(tag, { fresh: true, timeoutMs: 6000, use: 'alliance' });
  if (!live) return res.status(502).json({ error: say('api_dashboard.refresh_failed') });
  if (!inSandbox()) await keepRosters([live]);
  // The tracker's saved copy, not the game's numbers (its live lookups need its Pro plan): the
  // leader is told, and it isn't counted as one of the day's refreshes (owner, 2027-01-01)
  if (!inSandbox() && !live.live) {
    const roster = rosterBody(live, allianceFrame(gist, tag));
    roster.refresh = before;
    roster.notLive = true;
    return res.status(200).json({ roster, members: live.members.map((m) => m.name) });
  }
  let settings = null;
  try {
    await updateGist(
      (fresh) => {
        const stored = readDashboard(gistJson(fresh, file, {}), tag);
        stored.settings = countRefresh(stored.settings);
        settings = stored.settings;
        return {
          files: { [file]: stored },
          description: `Dashboard [${tag}]: roster refreshed by ${session.name || 'a leader'}`,
        };
      },
      { gist },
    );
  } catch (err) {
    // The lookup worked: the leader still gets it, the count just wasn't saved
    console.warn(`Roster refresh [${tag}] not counted:`, err.message);
  }
  const stored = readDashboard(gistJson(gist, file, {}), tag).settings;
  const roster = rosterBody(live, allianceFrame(gist, tag));
  roster.refresh = refreshState(settings || countRefresh(stored));
  return res.status(200).json({ roster, members: live.members.map((m) => m.name) });
}

/**
 * Leaders' edits to their alliance's dashboard (Stewards: any alliance): save, delete or move
 * a chart or table. Saved with updateGist, so edits made at the same moment are all kept.
 */
/** A chart's table from its sheet or Doc: one range, or the same range across tabs. */
const readSource = (source) =>
  source?.kind === 'sheet' && source.tabs?.pattern
    ? fetchSourceTabs(source)
    : fetchSourceTable(source);

async function editDashboard(req, res, { gist, tag, access, session, alliances }) {
  if (!access.leader) {
    return res.status(403).json({ error: say('api_dashboard.leaders_only') });
  }
  const body = req.body || {};
  const file = dashboardFile(tag, alliances, gist);

  if (body.action === 'roster-refresh') {
    return refreshRoster(res, { gist, tag, alliances, session });
  }

  // The editor's preview of a chart of IDs (2026-12-01): names and pictures for the IDs typed
  // or loaded, before it's saved. Nothing is asked of the tracker.
  if (body.action === 'resolve-ids') {
    const kind = body.kind === 'alliance' ? 'alliance' : 'player';
    const want = { player: new Set(), alliance: new Set() };
    for (const cell of (Array.isArray(body.ids) ? body.ids : []).slice(0, 2000)) {
      const id = idOf(cell, kind);
      if (id) want[kind].add(id);
    }
    const ids = await chartIds(want, { gist, tag, alliances, roster: heldAlliance(tag) });
    return res.status(200).json({ ids });
  }

  // Sheet requests, a light limit per alliance (Gemini's review, 2026-11-27)
  const SHEET_ACTIONS = [
    'sheet-tabs',
    'sheet-grid',
    'caravan-suggest',
    'caravan-link',
    'load-source',
    'sync-widget',
  ];
  if (SHEET_ACTIONS.includes(body.action) && !sheetCallAllowed(`dashboard:${tag}`)) {
    return res.status(429).json({ error: say('api_sheets.too_many') });
  }

  // The sheet preview (2026-11-23): a sheet's tabs, and one tab's grid (nothing is saved)
  if (body.action === 'sheet-tabs' || body.action === 'sheet-grid') {
    try {
      const out =
        body.action === 'sheet-tabs'
          ? { tabs: await fetchSheetTabs(body.source || {}) }
          : { grid: await fetchSheetGrid(body.source || {}) };
      return res.status(200).json(out);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  // The sheet sync key (R5s and Stewards): made once, shown once, stored as a hash
  if (body.action === 'caravan-key-create' || body.action === 'caravan-key-revoke') {
    return caravanKey(res, {
      gist,
      tag,
      access,
      session,
      file,
      create: body.action === 'caravan-key-create',
    });
  }
  // The alliance sheet's suggested caravan players (its "Caravan Bank" tab, Duel Tools)
  if (body.action === 'caravan-suggest' || body.action === 'caravan-link') {
    const link = body.action === 'caravan-link' ? body.link || {} : null;
    return caravanSuggest(res, { gist, tag, file, session, link });
  }

  // Read a Google Sheet / Doc for the editor's preview (nothing is saved).
  if (body.action === 'load-source') {
    try {
      const data = await readSource(body.source || {});
      return res.status(200).json({ data, syncedAt: new Date().toISOString() });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  // Sync a saved chart from its sheet: fetched first, then saved like any other edit.
  let edit = body;
  // A new chart or rotor player gets its id here, once: a save may be worked out again after
  // a clash (updateGist), and must then replace the same item rather than add a second one.
  const newId = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  if (body.action === 'save-widget' && !/^w_[a-z0-9]{4,20}$/.test(String(body.widget?.id || ''))) {
    edit = { ...body, widget: { ...(body.widget || {}), id: newId('w') } };
  }
  if (body.action === 'caravan-add') edit = { ...body, id: newId('p') };
  if (body.action === 'sync-widget') {
    const widget = readDashboard(gistJson(gist, file, {}), tag).widgets.find(
      (w) => w.id === body.id,
    );
    if (!widget) return res.status(404).json({ error: say('api_dashboard.chart_removed') });
    if (!['sheet', 'doc'].includes(widget.source?.kind)) {
      return res.status(400).json({ error: say('api_dashboard.not_linked') });
    }
    try {
      edit = { action: 'sync-data', id: body.id, data: await readSource(widget.source) };
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  } else if (body.action === 'sync-data') {
    return res.status(400).json({ error: say('api_dashboard.unknown_change') }); // only after a fetch, above
  }

  // A chart being saved, as it stood when this save first read it (see below)
  let chartWas;
  // (and the other's chart, once met: kept for every later run of this save. 2026-12-25: a
  // third save landing as the refusal was written ran it again, the other's save was no
  // longer among those met, and ours went in over it)
  let chartOf;
  try {
    const out = await updateGist(
      (fresh, { others } = {}) => {
        const stored = readDashboard(gistJson(fresh, file, {}), tag);
        // Two leaders saving one chart in the same moment (2026-12-25): the one whose save
        // meets the other's is run again on the two merged, where `updatedAt` is the old one
        // (and where both changed one value, ours), so the check on that let it through.
        // The chart as first read is kept; at a second run the other saves are looked at
        // themselves, and a chart of theirs that isn't the one read is put back and said.
        if (edit.action === 'save-widget' && edit.widget?.updatedAt) {
          const at = stored.widgets.findIndex((w) => w.id === edit.widget.id);
          const met =
            (chartWas === undefined ? null : chartMet(edit.widget.id, chartWas, others?.[file])) ||
            chartOf;
          chartOf = met || undefined;
          if (met && at >= 0) {
            const widgets = [...stored.widgets];
            widgets[at] = met;
            return {
              refused: {
                error: say('api_dashboard.chart_changed', {
                  name: met.updatedBy || say('api_dashboard.chart_changed_someone'),
                }),
                status: 409,
                code: 'chart_changed',
              },
              files: { [file]: { ...stored, widgets } },
              description: `Dashboard [${tag}]: a chart saved by two at once, the first kept`,
            };
          }
          if (chartWas === undefined) chartWas = chartText(stored.widgets[at]);
        }
        const result = applyDashboardEdit(stored, edit, { actor: session.name || '' });
        if (result.error) return { refused: result };
        return {
          dashboard: result.dashboard,
          files: { [file]: result.dashboard },
          description: `Dashboard [${tag}]: ${edit.action} by ${session.name || 'a leader'}`,
        };
      },
      { gist },
    );
    if (out.refused) {
      return res.status(out.refused.status).json({
        error: out.refused.error,
        ...(out.refused.code ? { code: out.refused.code } : {}),
      });
    }
    return res.status(200).json({ dashboard: visibleDashboard(out.dashboard, true) });
  } catch (err) {
    console.error('Dashboard not saved:', err);
    return res
      .status(500)
      .json({ error: say('api_dashboard.save_failed', { reason: err.message }) });
  }
}

/** A nomination link (as /nominate gives in Discord), for R5s and Stewards. */
function nominateLink(req, res, { gist, mapState, tag, access }) {
  if (!access.canNominate) {
    return res.status(403).json({
      error: say('api_dashboard.r5_only_nominate'),
    });
  }
  const period = getRewardPeriod(Date.now(), calendarConfig(gist));
  if (!period.open) {
    return res.status(409).json({
      error: say('api_dashboard.rewards_closed', { when: utcTime(period.nextOpensAt) }),
    });
  }
  const rank = Number(mapState.alliances?.[tag]?.rank);
  if (!Number.isFinite(rank) || rank < 1 || rank > 50) {
    return res.status(409).json({ error: say('api_dashboard.no_rank', { tag }) });
  }
  const token = createToken(
    {
      action: 'nominate', // /api/nominate only accepts links made for nominating
      alliance: tag,
      rank,
      period: period.id,
      exp: Math.min(Date.now() + 24 * 3600 * 1000, period.closesAt),
    },
    process.env.DISCORD_BOT_TOKEN,
  );
  return res.status(200).json({ url: `/nominate.html?token=${token}` });
}

/**
 * The alliances a Steward can switch between, in the Alliance page's standings order (owner,
 * 2026-11-17): NAP alliances (`is_nap`, on unless switched off) by rank, then by tag, the
 * academies (RâvN, Ghst) among them; then the alliances outside the NAP, in the same order.
 */
function allianceList(alliances) {
  const rank = (a) => (Number.isFinite(Number(a?.rank)) && a.rank !== null ? Number(a.rank) : null);
  const byRank = (x, y) => (x.rank ?? 999) - (y.rank ?? 999) || x.tag.localeCompare(y.tag);
  const list = Object.entries(alliances)
    .filter(([, a]) => a)
    .map(([tag, a]) => ({ tag, rank: rank(a), nap: a.is_nap !== false }));
  return [...list.filter((x) => x.nap).sort(byRank), ...list.filter((x) => !x.nap).sort(byRank)];
}

function firstByRank(alliances) {
  return allianceList(alliances)[0]?.tag || null;
}

// ---------------------------------------------------------------------------------------
// The Caravan Rotor and the alliance's Google Sheet (owner request, 2026-11-27)
// ---------------------------------------------------------------------------------------

/** Keeps a setting in the alliance's dashboard file (no-op when it's already so). */
async function saveSetting(file, tag, key, value, who) {
  return updateGist((g) => {
    const raw = gistJson(g, file, {});
    if (JSON.stringify(raw.settings?.[key] ?? null) === JSON.stringify(value ?? null)) return {};
    const settings = { ...(raw.settings || {}) };
    if (value === null) delete settings[key];
    else settings[key] = value;
    return {
      files: { [file]: { ...raw, settings } },
      description: `Dashboard [${tag}]: ${key} by ${who || 'a leader'}`,
    };
  });
}

async function caravanKey(res, { gist, tag, access, session, file, create }) {
  if (!access.canNominate) {
    return res.status(403).json({ error: say('api_dashboard.caravan_key_r5') });
  }
  if (!create) {
    await saveSetting(file, tag, 'caravanKey', null, session.name);
    return res.status(200).json({ revoked: true });
  }
  const entry = allianceByTag(readRegister(gist), tag);
  if (!entry) return res.status(409).json({ error: say('api_dashboard.no_alliance') });
  const { key, record } = newCaravanKey(entry.id, session.name);
  await saveSetting(file, tag, 'caravanKey', record, session.name);
  return res.status(200).json({ key, record: publicKeyRecord(record) });
}

/**
 * The alliance sheet's caravan suggestions: from the list linked with the sheet picker
 * (settings.caravanLink, api/_sheet_list.js), else a Duel Tools sheet's "Caravan Bank".
 * POST { action: 'caravan-link', link } links the list (read once to check it) and answers
 * like 'caravan-suggest'.
 */
async function caravanSuggest(res, { gist, tag, file, session, link }) {
  const settings = readDashboard(gistJson(gist, file, {}), tag).settings || {};
  let read;
  try {
    read = link
      ? await linkList(link, 'caravan', session.name)
      : await readSavedList(settings, 'caravan');
  } catch (err) {
    return res.status(400).json({ error: err.message, code: err.code || undefined });
  }
  if (link) {
    await updateGist((g) => {
      const raw = gistJson(g, file, {});
      const next = { ...(raw.settings || {}), caravanLink: read.link };
      if (!next.sheetUrl) next.sheetUrl = read.link.url;
      return {
        files: { [file]: { ...raw, settings: next } },
        description: `Dashboard [${tag}]: caravan sheet list linked by ${session.name || 'a leader'}`,
      };
    });
  }
  const saved = link ? read.link : settings.caravanLink;
  return res.status(200).json({
    names: read.rows.slice(0, 20).map((r) => ({ name: r.name, balance: r.points ?? null })),
    link: saved ? { tab: saved.tab, gid: saved.gid, range: saved.range, cols: saved.cols } : null,
    url: saved?.url || settings.sheetUrl || '',
  });
}

// Counted for the Steward usage card (api/_usage.js)
export default withUsage('site', handler);
