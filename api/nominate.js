// api/nominate.js
// Nominations for the open reward period (api/_reward_period.js). An alliance saves a ranked
// list of players; the chests are worked out from it (api/_nomination_assign.js), here and
// again whenever the Kingdom War result changes what's available.
// Also hosts: handout (the King's console) and Fill from sheet (sheet-*). See docs/API-MAP.md.

import { withCurrentAlliance } from './_alliance_register.js';
import { isGistConfigured, readGist, gistJson, updateGist } from './_gist.js';
import { verifySessionToken, verifyToken } from './_tokens.js';
import { isSteward } from './_stewards.js';
import { freshSession } from './_session_fresh.js';
import { DEFAULT_CALENDAR_CONFIG } from './_cycle_clock.js';
import { describeRewardPeriod, getRewardPeriod, syncRewardPeriod } from './_reward_period.js';
import { getAllianceNominationQuota, quotaIfWon } from './_reward_quota.js';
import {
  CHEST_TYPES,
  chestCounts,
  cleanRankedList,
  rankedFromSlots,
} from './_nomination_assign.js';
import {
  buildNomination,
  handedOutFor,
  resolvePlayers,
  handedOutKey,
  kingAlliance,
  reassignAllNominations,
} from './_nominations.js';
import { inLanguage, say } from './_messages.js';
import { sameTag } from './_alliances.js'; // RâvN ≠ RÂVN; RAVN = RÂVN
import { fetchAlliance, findMember, looksLikeId, memberPictures } from './_tracker.js';
import { allianceFrame } from './_alliance_images.js';
import { fetchSheetGrid, fetchSheetTabs } from './_google_source.js';
import {
  linkFromPage,
  linkList,
  readList,
  readSavedList,
  sheetCallAllowed,
} from './_sheet_list.js';
import { dashboardFile, findAllianceKey, readDashboard } from './_dashboard.js';
import { withUsage } from './_usage.js';

function handler(req, res) {
  return inLanguage(req, () => respond(req, res));
}

async function respond(req, res) {
  if (!isGistConfigured()) {
    return res.status(500).json({ error: 'Gist configuration is missing.' });
  }

  // GET: the current period and its nominations (King's page), and with ?token= one
  // alliance's own list and chest counts (nomination page)
  if (req.method === 'GET') {
    try {
      const gist = await readGist();
      const rewardsData = gistJson(gist, 'rewards-data.json');
      const mapState = gistJson(gist, 'map-state.json');
      const period = getRewardPeriod(Date.now(), calendarConfig(gist));
      // A new period nobody has used yet: the saved nominations belong to the last one.
      const current = !period.open || !rewardsData.period || rewardsData.period.id === period.id;
      const nominations = current ? gistJson(gist, 'rewards-nominations.json') : {};
      const view = current ? rewardsData : { ...rewardsData, mode: 'standard', period: null };

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      // ?pictures=1: the nominated players' pictures for the King's console, loaded after
      // its list so a slow tracker never holds it up (owner request, 2026-11-18). The same
      // for everyone and public on the tracker, so Vercel may keep it a few minutes.
      if (req.query?.pictures) {
        // One address only (2026-12-24, as /api/state?scope=tracker the day before): a
        // made-up extra (?x=1, ?x=2 …) was a new answer each time, each costing up to 30 of
        // the day's 1,000 tracker requests
        if (Object.keys(req.query).some((k) => k !== 'pictures') || req.query.pictures !== '1') {
          res.setHeader('Cache-Control', 'public, s-maxage=3600');
          res.setHeader('Location', '/api/nominate?pictures=1');
          return res.status(307).end();
        }
        const tags = Object.keys(nominations || {}).slice(0, 30);
        const found = await Promise.all(
          tags.map((tag) => fetchAlliance(tag, { timeoutMs: 3000, use: 'alliance' })),
        );
        const pictures = {};
        // Who a listed player is now, worked out here so no player ID leaves the server
        // (2026-12-23: this answer is public and used to carry every member's ID):
        // { TAG: { listed name: current name, or null for one who left } }, changes only
        const now = {};
        tags.forEach((tag, i) => {
          if (!found[i]) return;
          pictures[tag] = memberPictures(found[i], allianceFrame(gist, tag));
          const byId = new Map(found[i].members.map((m) => [String(m.uid), m.name]));
          const changed = {};
          for (const [name, uid] of Object.entries(nominations[tag]?.ids || {})) {
            const current = byId.get(String(uid));
            if (current !== name) changed[name] = current ?? null;
          }
          now[tag] = changed;
        });
        res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=600');
        return res.status(200).json({ pictures, now });
      }

      const lastReset = current ? rewardsData.lastReset || null : period.id;
      if (lastReset) {
        res.setHeader('X-Cycle-Id', Buffer.from(lastReset).toString('hex').slice(0, 12));
      }

      const body = {
        // Without the saved player IDs: this answer is public (2026-12-23). An alliance's
        // own officers get theirs below, with their signed link
        nominations: Object.fromEntries(
          Object.entries(nominations || {}).map(([tag, entry]) => {
            if (!entry || typeof entry !== 'object') return [tag, entry];
            const { ids: _ids, ...rest } = entry;
            return [tag, rest];
          }),
        ),
        lastReset,
        mode: view.mode || 'standard',
        period: describeRewardPeriod(period, rewardsData),
        wartime_buyouts: rewardsData.wartime_buyouts || [],
        // The King's checklist: chests ticked as handed out, and whose leaders may tick
        handed_out: current ? rewardsData.period?.handed_out || {} : {},
        king: current ? kingAlliance(rewardsData, period) : null,
      };

      const token = req.query?.token;
      if (token) {
        const payload = verifyToken(String(token), process.env.DISCORD_BOT_TOKEN, {
          action: 'nominate',
        });
        if (!payload) return res.status(403).json({ error: say('api_nominate.link_invalid') });
        const tag = String(payload.alliance || '').trim();
        const now = getAllianceNominationQuota(tag, view, mapState);
        const tracker = await fetchAlliance(tag, { timeoutMs: 2500, use: 'alliance' });
        body.alliance = {
          tag,
          rank: now.rank,
          chests: chestCounts(now, now.isKW),
          chestsIfWon: chestCounts(quotaIfWon(tag, view, mapState), true),
          hasBuyoutBonus: now.hasBuyoutBonus,
          isWloDeducted: now.isWloDeducted,
          ranked: nominations[tag]?.ranked || rankedFromSlots(nominations[tag]?.recipients || {}),
          submittedAt: nominations[tag]?.submittedAt || null,
          // Already handed out by the King: locked, kept whatever the list says
          handedOut: current
            ? handedOutFor(rewardsData, tag).map(({ pool, chest, name }) => ({ pool, chest, name }))
            : [],
          // The alliance's member names and pictures from the Last Asylum Tracker, for the
          // page's name check (js/name-check.js) and portraits; null without the tracker or
          // when it's slow
          members: tracker ? tracker.members.map((m) => m.name) : null,
          pictures: memberPictures(tracker, allianceFrame(gist, tag)),
          // Player IDs: the saved list's ({ name: uid }) and the members' ({ uid: name }),
          // so officers can type an ID and see who it is
          ids: nominations[tag]?.ids || {},
          players: tracker ? Object.fromEntries(tracker.members.map((m) => [m.uid, m.name])) : null,
          // The alliance's Google Sheet and where its list is, for "Fill from sheet"
          ...sheetInfo(gist, tag),
        };
        // A Steward's test link (/nominate alliance:): the page opens even when rewards are
        // closed; saving is refused below
        if (payload.test) {
          body.test = true;
          body.period = { ...body.period, open: true };
        }
      }
      return res.status(200).json(body);
    } catch (err) {
      console.error('Failed to read nominations:', err);
      return res.status(500).json({ error: err.message });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (req.body?.action === 'handout') return handleHandout(req, res);
  if (['sheet-tabs', 'sheet-grid', 'sheet-link', 'sheet-fill'].includes(req.body?.action)) {
    return sheetAction(req, res);
  }

  const { token } = req.body || {};
  const botToken = process.env.DISCORD_BOT_TOKEN;
  if (!token || !botToken) {
    return res.status(400).json({ error: 'Missing required parameters.' });
  }

  // Only links made by /nominate: other portal links (e.g. /registerbot or calendar
  // management) are signed the same way and also name an alliance.
  const payload = verifyToken(token, botToken, { action: 'nominate' });
  if (!payload) {
    return res.status(403).json({ error: say('api_nominate.token_invalid') });
  }
  const tag = String(payload.alliance || '').trim();
  if (payload.test) return res.status(409).json({ error: say('api_nominate.test_no_save') });

  // The ranked list, best first. An old page still open may send filled slots instead.
  const raw = Array.isArray(req.body.ranked)
    ? req.body.ranked
    : rankedFromSlots(req.body.nominations || {});
  const { names: typed, error } = cleanRankedList(raw);
  const refuse = (status, message) => ({ refused: { status, error: message } });
  if (error) return res.status(400).json({ error });
  // Player IDs and names are matched to the alliance's members (one cached lookup)
  const tracker = await fetchAlliance(tag, { timeoutMs: 3000, use: 'alliance' });

  try {
    // Worked out from the stored data and saved; redone on newer data if another save (e.g.
    // another alliance's list, or the Kingdom War result) lands at the same moment.
    const saved = await updateGist((gist) => {
      const rewardsData = gistJson(gist, 'rewards-data.json');
      const mapState = gistJson(gist, 'map-state.json');
      let nominationsStore = gistJson(gist, 'rewards-nominations.json');

      const period = getRewardPeriod(Date.now(), calendarConfig(gist));
      if (!period.open) {
        return refuse(
          409,
          `Rewards are closed until ${new Date(period.nextOpensAt).toUTCString()}.`,
        );
      }
      if (payload.period && payload.period !== period.id) {
        return refuse(409, 'This link is for an earlier week. Run /nominate again for a new one.');
      }
      if (syncRewardPeriod(rewardsData, mapState, period).clearNominations) nominationsStore = {};
      // The page says which saved list it was opened on (`seen`: its time, null for none).
      // Another officer's save since then is not silently replaced: the page shows theirs
      // and asks before saving over it (`replace`). An older page, sending neither, saves.
      const stored = nominationsStore[tag]?.submittedAt || null;
      if ('seen' in req.body && !req.body.replace && (req.body.seen || null) !== stored) {
        return {
          refused: { status: 409, error: say('api_nominate.list_changed'), code: 'changed' },
        };
      }

      const players = resolvePlayers(
        typed,
        tracker ? tracker.members : null,
        nominationsStore[tag],
        handedOutFor(rewardsData, tag),
        { findMember, looksLikeId },
      );
      if (players.error) {
        return refuse(
          400,
          say(`api_nominate.${players.error.key}`, { ...players.error.vars, alliance: tag }),
        );
      }
      const { names, ids } = players;
      const entry = buildNomination(
        tag,
        names,
        rewardsData,
        mapState,
        new Date().toISOString(),
        ids,
      );
      if (entry.rank > 50) return refuse(400, `[${tag}] has no rank in the standings.`);
      const chests = names.length - entry.reserves.length + entry.unfilled;
      if (chests === 0) return refuse(400, `[${tag}] has no chests this week.`);
      nominationsStore[tag] = entry;
      // Every list is sorted again from its names, so all chests match the stored result
      // even if this save had to be merged with a Kingdom War result saved at the same moment.
      nominationsStore = reassignAllNominations(nominationsStore, rewardsData, mapState);

      return {
        entry: nominationsStore[tag],
        files: {
          'rewards-nominations.json': nominationsStore,
          'rewards-data.json': rewardsData,
        },
        description: `Nominations updated: [${tag}] at ${new Date().toISOString()}`,
      };
    });
    if (saved.refused)
      return res
        .status(saved.refused.status)
        .json({ error: saved.refused.error, code: saved.refused.code });
    const { entry } = saved;

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.status(200).json({
      success: true,
      alliance: tag,
      submittedAt: entry.submittedAt,
      recipients: entry.recipients,
      reserves: entry.reserves,
      unfilled: entry.unfilled,
      hasBuyoutBonus: entry.hasBuyoutBonus,
    });
  } catch (error) {
    console.error('Failed to commit nominations:', error);
    return res.status(500).json({ error: error.message });
  }
}

/**
 * POST { action: 'handout', alliance, pool, chest, name, done } with the login pass
 * (Authorization: Bearer): ticks (done: true) or unticks a chest on the King's checklist.
 * Allowed for the R4/R5 of this period's King's alliance (kingAlliance) and Stewards. A
 * ticked chest is locked: later re-sorts keep it with that player (assignChests).
 */
async function handleHandout(req, res) {
  const botToken = process.env.DISCORD_BOT_TOKEN;
  const pass = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  const session = await freshSession(verifySessionToken(pass, botToken));
  if (!session) {
    return res.status(401).json({ error: say('api_nominate.signed_out'), code: 'login' });
  }
  const { alliance, pool, chest, name, done } = req.body || {};
  if (
    typeof alliance !== 'string' ||
    !['standard', 'kingdom_war'].includes(pool) ||
    !CHEST_TYPES.includes(chest) ||
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 60
  ) {
    return res.status(400).json({ error: say('api_nominate.invalid_chest') });
  }
  const steward = isSteward(session.uid);

  try {
    const saved = await updateGist((gist) => {
      const rewardsData = gistJson(gist, 'rewards-data.json');
      const period = getRewardPeriod(Date.now(), calendarConfig(gist));
      if (!period.open || rewardsData.period?.id !== period.id) {
        return { refused: { status: 409, error: say('api_nominate.no_period') } };
      }
      const king = kingAlliance(rewardsData, period);
      // The member's alliance as it is now (its ID in the register; plan step 1)
      const current = withCurrentAlliance(session, gist);
      const leader = ['R4', 'R5'].includes(session.role) && sameTag(current.alliance, king);
      if (!steward && !leader) {
        return {
          refused: {
            status: 403,
            error: king
              ? say('api_nominate.king_only_tag', { king })
              : say('api_nominate.king_only'),
          },
        };
      }

      const handed = { ...(rewardsData.period.handed_out || {}) };
      const key = handedOutKey(alliance, pool, chest, name);
      const nominations = gistJson(gist, 'rewards-nominations.json');
      if (done) {
        // The King ticks what the console showed: that chest is given in the game, so the
        // tick stands even if the list was re-sorted meanwhile (the lock then puts the player
        // back in that chest). Only a player who isn't on the alliance's list is refused.
        const entry = nominations[alliance];
        const listed = [
          ...(entry?.ranked || []),
          ...Object.values(entry?.recipients || {}).flatMap((p) => Object.values(p).flat()),
        ];
        const holder = listed.find((n) => n.toLowerCase() === name.trim().toLowerCase());
        if (!holder && !handed[key]) {
          return {
            refused: {
              status: 409,
              error: say('api_nominate.not_listed', { name, alliance }),
            },
          };
        }
        if (handed[key]) return { handedOut: handed }; // already ticked
        // One chest per player: a tick for another chest (from a page not yet refreshed) is replaced.
        for (const [k, h] of Object.entries(handed)) {
          if (h.alliance === alliance && h.name.toLowerCase() === holder.toLowerCase())
            delete handed[k];
        }
        handed[key] = {
          alliance,
          pool,
          chest,
          name: holder,
          by: session.name || 'Unknown',
          at: new Date().toISOString(),
        };
      } else {
        if (!handed[key]) return { handedOut: handed }; // not ticked
        delete handed[key];
      }
      rewardsData.period.handed_out = handed;
      // The lists sorted again with the lock (or without it), so the saved chests always
      // match the checklist, even if a list was re-sent at the same moment.
      const sorted = reassignAllNominations(
        nominations,
        rewardsData,
        gistJson(gist, 'map-state.json'),
      );
      return {
        handedOut: handed,
        files: { 'rewards-data.json': rewardsData, 'rewards-nominations.json': sorted },
        description: `King's checklist: ${done ? 'handed out' : 'unticked'} ${name} [${alliance}] by ${session.name}`,
      };
    });
    if (saved.refused) {
      return res.status(saved.refused.status).json({ error: saved.refused.error });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, handed_out: saved.handedOut });
  } catch (err) {
    console.error("King's checklist not saved:", err);
    return res
      .status(500)
      .json({ error: say('api_nominate.save_failed', { reason: err.message }) });
  }
}

function calendarConfig(gist) {
  return { ...DEFAULT_CALENDAR_CONFIG, ...gistJson(gist, 'calendar-state.json', {}) };
}

// ---------------------------------------------------------------------------------------
// "Fill from sheet" (owner request, 2026-11-27): the nomination list from the alliance's own
// Google Sheet. Where the list is (tab, cells, the name / player ID / score columns) is
// picked once with the sheet picker (js/sheet-list.js) and kept in the alliance's dashboard
// settings as capitolLink (api/_sheet_list.js); a Duel Tools sheet ("Capitol Ranking" tab)
// works without picking. Only fills the page's list: the leader checks it and saves as usual.
// ---------------------------------------------------------------------------------------

/** The alliance's dashboard file and settings. */
function allianceSettings(gist, tag) {
  const alliances = gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
  const key = findAllianceKey(alliances, tag);
  const file = dashboardFile(key || tag, alliances, gist);
  return { key, file, settings: readDashboard(gistJson(gist, file, {}), tag).settings || {} };
}

/** What the page needs to show the sheet picker: the sheet's address and the saved link. */
function sheetInfo(gist, tag) {
  const { settings } = allianceSettings(gist, tag);
  const url = settings.capitolLink?.url || settings.sheetUrl || settings.capitolSheet;
  const link = settings.capitolLink;
  return {
    sheetUrl: typeof url === 'string' ? url : '',
    sheetLink: link ? { tab: link.tab, gid: link.gid, range: link.range, cols: link.cols } : null,
  };
}

/** The fill as the page shows it: names (an ID when there is one) and the sheet's scores. */
function fillResult(read) {
  return {
    names: read.rows.map((r) => (r.id && looksLikeId(r.id) ? r.id : r.name)),
    scores: read.rows.map((r) => ({ name: r.name, score: r.score ?? null })),
    week: read.week || '',
  };
}

/**
 * POST { action: 'sheet-tabs' | 'sheet-grid' | 'sheet-link' | 'sheet-fill', token, … }:
 * the sheet picker's tabs and grid, linking the list, and filling from it.
 */
async function sheetAction(req, res) {
  const payload = verifyToken(String(req.body?.token || ''), process.env.DISCORD_BOT_TOKEN, {
    action: 'nominate',
  });
  if (!payload) return res.status(403).json({ error: say('api_nominate.token_invalid') });
  const tag = String(payload.alliance || '').trim();
  const body = req.body || {};
  if (!sheetCallAllowed(`nominate:${tag}`)) {
    return res.status(429).json({ error: say('api_sheets.too_many') });
  }
  try {
    if (body.action === 'sheet-tabs') {
      return res.status(200).json({ tabs: await fetchSheetTabs({ url: body.url }) });
    }
    if (body.action === 'sheet-grid') {
      return res.status(200).json({ grid: await fetchSheetGrid({ url: body.url, gid: body.gid }) });
    }
    if (body.action === 'sheet-link') {
      const read = await linkList(body.link, 'capitol', `[${tag}] nomination link`);
      const { tab, gid, range, cols } = read.link;
      // A Steward's test link changes nothing stored (Gemini's review, 2026-11-27: a test is a
      // sandbox): the page keeps the link for this visit and sends it back with each fill
      if (payload.test) {
        return res
          .status(200)
          .json({ ...fillResult(read), link: { tab, gid, range, cols }, testLink: read.link });
      }
      await updateGist((gist) => {
        const { key, file } = allianceSettings(gist, tag);
        if (!key) return {};
        const raw = gistJson(gist, file, {});
        const settings = { ...(raw.settings || {}), capitolLink: read.link };
        if (!settings.sheetUrl) settings.sheetUrl = read.link.url;
        return {
          files: { [file]: { ...raw, settings } },
          description: `Capitol sheet list linked for [${key}]`,
        };
      });
      return res.status(200).json({ ...fillResult(read), link: { tab, gid, range, cols } });
    }
    // sheet-fill: from the saved link (or a Duel Tools sheet); a test link's own, from the page
    if (payload.test && body.link) {
      const { link, error } = linkFromPage(body.link, 'capitol');
      if (error) return res.status(400).json({ error });
      return res.status(200).json(fillResult(await readList(link, 'capitol')));
    }
    const gist = await readGist();
    const read = await readSavedList(allianceSettings(gist, tag).settings, 'capitol');
    return res.status(200).json(fillResult(read));
  } catch (err) {
    return res.status(400).json({ error: err.message, code: err.code || undefined });
  }
}

// Counted for the Steward usage card (api/_usage.js)
export default withUsage('site', handler);
