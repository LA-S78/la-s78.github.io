// api/_phone_officers.js
// What the Android app's officers' widget shows (owner, 2026-12-29), for the R4s and R5s of the
// person's own alliance, as on the Alliance Dashboard: this week's reward chests and whether its
// list was sent (counts only), its roster and its charts. Names, never player IDs.
// Asked through api/_phone_widgets.js, which checks the phone's key and the person's rank.
import { gistJson, readGist } from './_gist.js';
import { DEFAULT_CALENDAR_CONFIG } from './_cycle_clock.js';
import { getRewardPeriod } from './_reward_period.js';
import {
  dashboardFile,
  findAllianceKey,
  readDashboard,
  rewardStatus,
  viewerAccess,
} from './_dashboard.js';
import { readAllianceIds } from './_alliance_ids.js';
import { phoneCharts } from './_phone_charts.js';
import { phoneRoster } from './_phone_roster.js';
import { readPlayerIndex } from './_stats.js';
import { isSteward } from './_stewards.js';

/** May this person's phone show it? (A Steward too, for the alliance they are in.) */
export const isOfficer = (session) => viewerAccess(session, isSteward(session.uid)).leader;

const CHESTS = ['commanders_will', 'loyal_servant', 'followers_heart']; // gold, purple, blue
const counts = (pool) => CHESTS.map((k) => Number(pool?.[k] || 0));

/** The summary for `alliance` (a tag), or null when it isn't registered. */
export async function officersSummary(
  alliance,
  {
    now = Date.now(),
    read = readGist,
    readIndex = readPlayerIndex,
    readAids = readAllianceIds,
    roster = phoneRoster,
  } = {},
) {
  const gist = await read({ timeoutMs: 5000 });
  const mapState = gistJson(gist, 'map-state.json');
  const tag = findAllianceKey(mapState.alliances, alliance);
  if (!tag) return null;
  const r = rewardStatus({
    tag,
    rewardsData: gistJson(gist, 'rewards-data.json'),
    mapState,
    nominations: gistJson(gist, 'rewards-nominations.json'),
    period: getRewardPeriod(now, {
      ...DEFAULT_CALENDAR_CONFIG,
      ...gistJson(gist, 'calendar-state.json', {}),
    }),
  });
  const p = r.period;
  const second =
    !p.kwWeek || p.result === 'lost' ? null : p.result === 'won' ? r.chests : r.chestsIfWon;
  const alliances = mapState.alliances;
  const [members, charts] = await Promise.all([
    roster(tag, { readIndex }),
    phoneCharts(readDashboard(gistJson(gist, dashboardFile(tag, alliances, gist), {}), tag), {
      tag,
      alliances,
      readIndex,
      readAids,
    }),
  ]);
  return {
    alliance: tag,
    roster: members,
    charts,
    rewards: {
      open: p.open,
      until: Date.parse(p.open ? p.closesAt : p.nextOpensAt),
      ranked: r.rank !== null,
      chests: counts(r.chests.standard),
      ...(second ? { warChests: counts(second.kingdom_war), ifWon: p.result !== 'won' } : {}),
      list: r.nomination.submitted
        ? {
            names: r.nomination.ranked,
            reserves: r.nomination.reserves,
            empty: r.nomination.unfilled,
          }
        : null,
    },
  };
}
