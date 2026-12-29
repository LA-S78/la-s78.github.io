// api/_phone_officers.js
// What the Android app's officers' widget shows (owner, 2026-12-29): this week's reward chests
// for the person's own alliance, and whether its list was sent. For its R4s and R5s, as on the
// Alliance Dashboard. Counts only: no player's name leaves here.
// Asked through api/_phone_widgets.js, which checks the phone's key and the person's rank.
import { gistJson, readGist } from './_gist.js';
import { DEFAULT_CALENDAR_CONFIG } from './_cycle_clock.js';
import { getRewardPeriod } from './_reward_period.js';
import { findAllianceKey, rewardStatus, viewerAccess } from './_dashboard.js';
import { isSteward } from './_stewards.js';

/** May this person's phone show it? (A Steward too, for the alliance they are in.) */
export const isOfficer = (session) => viewerAccess(session, isSteward(session.uid)).leader;

const CHESTS = ['commanders_will', 'loyal_servant', 'followers_heart']; // gold, purple, blue
const counts = (pool) => CHESTS.map((k) => Number(pool?.[k] || 0));

/** The summary for `alliance` (a tag), or null when it isn't registered. */
export async function officersSummary(alliance, { now = Date.now(), read = readGist } = {}) {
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
  return {
    alliance: tag,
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
