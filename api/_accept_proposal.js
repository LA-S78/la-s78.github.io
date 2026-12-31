// api/_accept_proposal.js
// Saves an approved Steward proposal (rewards, map, alliance standings, Capitol override)
// to the Gist. Called directly by the Discord bot (api/interactions.js) after it has checked
// that the click came from Discord and that the clicker is a Steward. This used to be the
// public endpoint /api/accept-proposal, which took the bot token as a password; it is now an
// internal helper (files starting with "_" are not endpoints), so no token leaves the server.

import { calculateOverrideAction, defendingAlliance, roundFor } from './_rotation_schedule.js';
import {
  DEFAULT_CALENDAR_CONFIG,
  getCycleState,
  overrideCorrected,
  overridesOnHold,
} from './_cycle_clock.js';
import { isGistConfigured, gistJson, updateGist } from './_gist.js';

/**
 * Write paths never fall back to defaults when the read fails (DECISIONS.md, "Data
 * storage"): an approval saved on top of empty defaults would wipe live kingdom data. If
 * GitHub can't be read, the error propagates and the Steward sees "Failed to update ..." in
 * Discord; nothing is saved. A file's fallback is only used when the read succeeds but the
 * file doesn't exist yet. Every save goes through updateGist, so an approval and another
 * save at the same moment (a nomination, another approval) don't wipe each other out.
 */
import { BASELINE_SCHEDULES } from './_rotation_schedule.js';
import { readRegister } from './_alliance_register.js';
import { sameTag } from './_alliances.js';
import { SEASON2_SQUARE, plainTag } from './_map_seasons.js';
import s1Cities from './_cities_data.js';
import { currentTagFor, currentTagOfId } from './_rename.js';
import { LIVE_FILE, listedTarget, liveAfter, saveApprovedIds } from './_blacklist.js';
import { DONE_FILE, withoutDone } from './_daily_done.js';
import { applyStandings, legacyChanges } from './_standings_proposal.js';

/** The planning board keeps up with the live map and the NAP order (never throws). */
const tellBoard = async () => (await import('./_map_session.js')).followLiveMap();

const jsonResult = (status, json) => ({ status, json });

/**
 * @param {object} payload the proposal: { type, submittedBy, distribution | changes |
 *   alliances + blacklist | targetWeek + threatName + action, snapshotUrl }
 * @param {object} [options]
 * @param {string} [options.baseUrl] site address, used to pre-warm the map images after a map save
 * @returns {Promise<{status: number, json: object}>} the same status codes and bodies the
 *   endpoint used to send
 */
export async function acceptProposal(payload, { baseUrl = 'https://la-s78.app' } = {}) {
  const {
    type,
    distribution,
    changes,
    alliances: newAlliances,
    blacklist: newBlacklist,
    standings,
    diff,
    submittedBy,
    snapshotUrl,
  } = payload || {};

  if (!isGistConfigured()) {
    return { status: 500, json: { error: 'Gist environment variables missing on server' } };
  }

  // Fallback: If legacy interaction dispatch omitted type, infer 'map' if changes are present
  const resolvedType = type || (changes ? 'map' : null);

  try {
    switch (resolvedType) {
      // ======================================================================
      // 1. REWARD DISTRIBUTION PROPOSAL ACCEPTANCE
      // ======================================================================
      case 'rewards': {
        if (!Array.isArray(distribution)) {
          return jsonResult(400, { error: 'Invalid distribution data provided' });
        }

        await updateGist((gist) => ({
          files: {
            'rewards-data.json': {
              ...gistJson(gist, 'rewards-data.json', {}),
              distribution_tiers: distribution,
              lastUpdated: new Date().toISOString(),
              updatedBy: submittedBy || 'Discord Admin',
            },
          },
          description: `Rewards updated by ${submittedBy || 'Admin'} at ${new Date().toISOString()}`,
        }));
        return jsonResult(200, { success: true, message: 'Rewards distribution updated in Gist!' });
      }

      // ======================================================================
      // 2. MAP TERRITORY PROPOSAL ACCEPTANCE
      // ======================================================================
      case 'map': {
        if (!changes || typeof changes !== 'object') {
          return jsonResult(400, { error: 'Invalid territory changes payload.' });
        }

        const revision = Date.now().toString(36);
        await updateGist((gist) => {
          const currentState = gistJson(gist, 'map-state.json', {
            alliances: {},
            territory_ownership: {},
          });

          if (!currentState.territory_ownership) {
            currentState.territory_ownership = {};
          }

          // A change made before a rename names the old tag: the alliance's tag now (step 7).
          // Season 2's squares (S2_A1 … S2_M13) are the shared Season 2 plan's.
          const register = readRegister(gist);
          Object.entries(changes).forEach(([cityId, change]) => {
            // (checked when sent; a file from before that check is held to the same rule)
            const known = SEASON2_SQUARE.test(cityId) || Object.hasOwn(s1Cities, cityId);
            if (!known || !plainTag(change?.to)) return;
            const key = SEASON2_SQUARE.test(cityId) ? 'season2_ownership' : 'territory_ownership';
            if (!currentState[key] || typeof currentState[key] !== 'object') currentState[key] = {};
            currentState[key][cityId] = {
              owner: currentTagFor(register, change.to),
              updatedAt: new Date().toISOString(),
            };
          });

          if (snapshotUrl) {
            currentState.lastSnapshotUrl = snapshotUrl;
          }

          currentState.revision = revision;
          currentState.lastUpdated = new Date().toISOString();
          currentState.updatedBy = submittedBy || 'Discord Admin';

          return {
            files: { 'map-state.json': currentState },
            description: `Map updated by ${submittedBy || 'Admin'} at ${new Date().toISOString()}`,
          };
        });

        await tellBoard();

        // Pre-warm Edge CDN for all 3 perspectives (capped to 1.8s timeout), of the map the
        // changes were on (/map asks for its season: api/_bot_map.js)
        const season = Object.keys(changes).some((id) => SEASON2_SQUARE.test(id)) ? 2 : 1;
        await Promise.allSettled(
          ['level', 'alliance', 'resource'].map((view) =>
            fetch(`${baseUrl}/api/map-image?view=${view}&season=${season}&v=${revision}&ext=.png`, {
              headers: { 'User-Agent': 'WarRoom-Prewarmer' },
              signal: AbortSignal.timeout(1800),
            }),
          ),
        ).catch(() => {});

        return jsonResult(200, { success: true, revision, message: 'Live map updated in Gist!' });
      }

      // ======================================================================
      // 3. ALLIANCE & NAP STANDINGS PROPOSAL ACCEPTANCE
      // ======================================================================
      case 'alliance': {
        const hasList = newAlliances && typeof newAlliances === 'object';
        if (!Array.isArray(standings) && !hasList) {
          return jsonResult(400, { error: 'Invalid alliance data provided' });
        }

        const revision = Date.now().toString(36);
        let conflict = null;
        await updateGist((gist) => {
          const currentState = gistJson(gist, 'map-state.json', {
            alliances: {},
            territory_ownership: {},
            blacklist: {},
          });

          const previousAlliances = currentState.alliances || {};
          // A proposal drafted before a rename (step 7): an alliance it names by its old tag
          // (or carries the ID of) is the one with that ID now
          const register = readRegister(gist);
          const nowTag = (tag, id) =>
            (id && currentTagOfId(register, id)) || currentTagFor(register, String(tag).trim());

          // Its changes, applied to the list as it is now (api/_standings_proposal.js): only a
          // rank, a parent, NAP protection, a colour, a new alliance or a removal. Every other
          // part of an alliance's record (its Discord server, roles, channels) stays as it is,
          // and an alliance the proposal never knew of is kept. A proposal sent before
          // 2026-12-23 carries the whole list: read as the same kinds of change, no removals.
          const changes = Array.isArray(standings)
            ? standings
            : legacyChanges(previousAlliances, newAlliances);
          const applied = applyStandings(previousAlliances, changes, nowTag);
          if (applied.conflict) {
            conflict = applied.conflict;
            return {}; // nothing is saved
          }
          const mergedAlliances = applied.alliances;

          currentState.alliances = mergedAlliances;

          // Proposals sent before blacklist proposals existed still carry the whole blacklist.
          if (newBlacklist) {
            currentState.blacklist = newBlacklist;
          }

          currentState.revision = revision;
          currentState.lastUpdated = new Date().toISOString();
          currentState.updatedBy = submittedBy || 'Discord Admin';

          return {
            files: { 'map-state.json': currentState },
            description: `Alliances & NAP updated by ${submittedBy || 'Admin'} at ${new Date().toISOString()}`,
          };
        });

        if (conflict) {
          const [a, b, rank] = conflict;
          return jsonResult(409, {
            error: `The standings changed after this proposal was drafted: [${a}] and [${b}] would both hold rank #${rank}. Reject it and ask for a new one.`,
          });
        }
        await tellBoard();

        return jsonResult(200, {
          success: true,
          revision,
          message: 'Alliance standings updated in Gist!',
        });
      }

      // ======================================================================
      // 3B. NAP BLACKLIST PROPOSAL ACCEPTANCE
      // ======================================================================
      // Applies the proposal's add/remove changes to the blacklist as it is now, so two
      // blacklist proposals approved one after the other don't undo each other.
      case 'blacklist': {
        if (!Array.isArray(diff) || diff.length === 0) {
          return jsonResult(400, { error: 'Invalid blacklist changes provided' });
        }

        const revision = Date.now().toString(36);
        let listedAfter = { players: [], alliances: [] };
        await updateGist((gist) => {
          const currentState = gistJson(gist, 'map-state.json', {
            alliances: {},
            territory_ownership: {},
          });

          const clean = (list) =>
            Array.isArray(list) ? list.map((v) => String(v ?? '').trim()).filter(Boolean) : [];
          const blacklist = {
            players: clean(currentState.blacklist?.players),
            alliances: clean(currentState.blacklist?.alliances),
          };

          for (const change of diff) {
            const category = ['players', 'alliances'].includes(change?.category)
              ? change.category
              : null;
            const target = listedTarget(change?.target);
            if (!category || !target) continue;
            const same = (entry) => entry.toLowerCase() === target.toLowerCase();
            if (change.action === 'add') {
              if (!blacklist[category].some(same)) blacklist[category].push(target);
            } else if (change.action === 'remove') {
              blacklist[category] = blacklist[category].filter((entry) => !same(entry));
            }
          }

          currentState.blacklist = blacklist;
          currentState.revision = revision;
          currentState.lastUpdated = new Date().toISOString();
          currentState.updatedBy = submittedBy || 'Discord Admin';
          listedAfter = blacklist;

          // A new ID to look up: the blacklist's "done for today" goes (api/_daily_done.js), so
          // the next 5-minute check looks it up the same day (a name already listed doesn't
          // change the blacklist itself, which the note's fingerprint follows)
          const doneNote = diff.some((d) => d?.sid) ? withoutDone(gist, 'blacklist') : null;
          return {
            files: {
              'map-state.json': currentState,
              // Current names and pictures (api/_blacklist.js), no IDs
              [LIVE_FILE]: liveAfter(diff, blacklist, gistJson(gist, LIVE_FILE, {})),
              ...(doneNote ? { [DONE_FILE]: doneNote } : {}),
            },
            description: `Blacklist updated by ${submittedBy || 'Admin'} at ${new Date().toISOString()}`,
          };
        });

        // The players' IDs, kept privately (after the save: the change above may run twice)
        let idsNote = '';
        try {
          if (!(await saveApprovedIds(diff, listedAfter)))
            idsNote = ' IDs not kept: no Blob store.';
        } catch (err) {
          console.error('Blacklist IDs not saved:', err);
          idsNote = ' IDs not kept (storage error).';
        }

        return jsonResult(200, {
          success: true,
          revision,
          message: `Blacklist updated in Gist!${idsNote}`,
        });
      }

      // ======================================================================
      // 4. CAPITOL DEFENSE OVERRIDE (MODEL 1: SWAP OR INSTALLMENT BUYOUT)
      // ======================================================================
      case 'override': {
        const { targetWeek, threatName, action: declaredAction, displacedAlly } = payload || {};
        if (!targetWeek || !threatName) {
          return jsonResult(400, { error: 'Missing targetWeek or threatName' });
        }
        if (![1, 2].includes(Number(targetWeek))) {
          return jsonResult(400, { error: 'A defense override is for Week 1 or Week 2.' });
        }

        const { result } = await updateGist((gist) => {
          const rewardsState = gistJson(gist, 'rewards-data.json', {});
          // No overrides while Kingdom War is on hold (season pauses)
          const calendar = gistJson(gist, 'calendar-state.json', {});
          if (overridesOnHold(calendar, Number(targetWeek))) {
            throw new Error(
              'Kingdom War is on hold (season pause): no defense overrides until it is back.',
            );
          }
          // Nor for a week a Steward corrected: the correction would hide it (api/_rotation_fix.js)
          if (overrideCorrected(calendar, Number(targetWeek))) {
            throw new Error(
              'A Steward corrected who holds that week (or Week 3): undo the correction on Steward Tools first.',
            );
          }

          const mapForRound = gistJson(gist, 'map-state.json', {});
          // The round this week belongs to: during the Off-Week, before Friday's reward period
          // saves it, the upcoming round (roundFor). An override there is kept as that round
          // (next_round), adopted when it's saved; the saved round stays for last week's period.
          const stored = rewardsState.cycle_state || {
            macro_cycle: 1,
            current_week: 1,
            override_count: 0,
            active_schedule: { ...BASELINE_SCHEDULES[1] },
          };
          const clockWeek = getCycleState(new Date(), {
            ...DEFAULT_CALENDAR_CONFIG,
            ...calendar,
          }).clockWeek;
          const round = rewardsState.cycle_state
            ? roundFor(stored, mapForRound, clockWeek)
            : stored;
          const { upcoming, ...cycleState } = round;

          // Force override_count to at least 1 if the UI explicitly declared a buyout
          if (
            declaredAction === 'buyout' &&
            (!cycleState.override_count || cycleState.override_count === 0)
          ) {
            cycleState.override_count = 1;
          }

          // The #1 alliance defends (it was always WLO, written into the code)
          const defender = defendingAlliance(mapForRound);
          const result = calculateOverrideAction(
            cycleState,
            Number(targetWeek),
            threatName,
            defender,
          );

          // What was proposed is what is approved (2026-12-23): a swap (no chests) proposed
          // before another override was approved would now be a buyout (4 gold chests), with
          // the message above the button still saying "Calendar Swap"
          if (declaredAction === 'swap' && result.action !== 'swap') {
            throw new Error(
              'Another override was approved since this one was proposed: it would now be a buyout, not a swap. Reject it and propose it again.',
            );
          }

          // Nor a different alliance moved than the one the message names (2026-12-24: the
          // name shown to the Stewards came from the proposer's page, so a schedule changed
          // since, a new round or another override, moved or bought out someone else)
          if (displacedAlly && !sameTag(displacedAlly, result.displacedAlliance)) {
            throw new Error(
              `Week ${Number(targetWeek)} is now [${result.displacedAlliance}]'s, not [${displacedAlly}]'s as this proposal says. Reject it and propose it again.`,
            );
          }

          // Apply state updates
          const changed = {
            ...cycleState,
            override_count: result.nextOverrideCount,
            active_schedule: result.newSchedule,
          };
          rewardsState.cycle_state = upcoming ? { ...stored, next_round: changed } : changed;

          if (result.action === 'buyout' && result.buyoutTicket) {
            if (!rewardsState.wartime_buyouts) rewardsState.wartime_buyouts = [];
            rewardsState.wartime_buyouts.push(result.buyoutTicket);
          }

          rewardsState.lastUpdated = new Date().toISOString();
          rewardsState.updatedBy = submittedBy || 'Discord Admin';

          return {
            result,
            files: { 'rewards-data.json': rewardsState },
            description: `Override Week ${targetWeek} (${result.action}) by ${submittedBy || 'Admin'}`,
          };
        });

        return jsonResult(200, {
          success: true,
          action: result.action,
          message: result.summary,
          newSchedule: result.newSchedule,
        });
      }

      default:
        return jsonResult(400, {
          error: `Unsupported proposal acceptance type: "${resolvedType || 'unknown'}". Supported types: "rewards", "map", "alliance", "blacklist", "override".`,
        });
    }
  } catch (error) {
    console.error('Accept proposal error:', error);
    return jsonResult(500, { error: error.message });
  }
}
