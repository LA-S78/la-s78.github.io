// api/_reward_quota.js
// How many chests an alliance may nominate this week (was _rewards_helper.js): wartime
// buyouts and the defending alliance's deductions included, the quota if the Kingdom War is won, and the safe
// weekly reset of the rewards state. Helpers, not an endpoint.

import { advanceCycleState, sameRound } from './_rotation_schedule.js';
import { sameTag } from './_alliances.js';

/**
 * Calculates the exact chest nomination quota for an alliance for the active week.
 * Automatically intercepts active Wartime Buyout installments and the defender's deductions.
 */
export function getAllianceNominationQuota(allianceTag, rewardsState = {}, mapState = {}) {
  const cleanTag = String(allianceTag || '').trim();
  const currentWeek = rewardsState.cycle_state?.current_week ?? 1;
  // Set 2 (King of Battle Reward) only after a recorded Kingdom War win (owner rule): never
  // guessed from the week number.
  const isKW = rewardsState.mode === 'kw';

  // 1. Determine Alliance Rank from map-state
  const allianceInfo = mapState.alliances?.[cleanTag];
  const rank =
    allianceInfo?.rank !== undefined && allianceInfo?.rank !== null
      ? parseInt(allianceInfo.rank, 10)
      : 99;

  // 2. Base Quota from distribution_tiers
  let baseQuota = {
    commanders_will_reg: 0,
    commanders_will_kw: 0,
    loyal_servant: 0,
    followers_heart: 0,
  };

  const tiers = rewardsState.distribution_tiers || [];
  const tier = tiers.find((t) => {
    const min = parseInt(t.min_rank ?? t.minRank, 10);
    const max = parseInt(t.max_rank ?? t.maxRank, 10);
    return !isNaN(min) && !isNaN(max) && rank >= min && rank <= max;
  });

  if (tier) {
    const rawGold = Number(tier.chests?.commanders_will || 0);
    baseQuota.commanders_will_reg = rawGold;
    baseQuota.commanders_will_kw = isKW ? rawGold : 0;
    baseQuota.loyal_servant = Number(tier.chests?.loyal_servant || 0);
    baseQuota.followers_heart = Number(tier.chests?.followers_heart || 0);
  }

  // 3. Intercept Active Wartime Buyout Installments
  const buyouts = rewardsState.wartime_buyouts || [];
  let buyoutBonus = { regular: 0, kw: 0 };
  let activeBuyoutTicket = null;
  let activeInstallmentIndex = -1;

  // Only this round's buyouts: one made during the Off-Week belongs to the coming round, and
  // pays in that round's weeks, not in the open period of the round that is ending
  const thisRound = (buyout) => sameRound(buyout, rewardsState.cycle_state);

  // Case A: Displaced Beneficiary Alliance receives bonus slots
  buyouts.forEach((buyout) => {
    if (buyout.status === 'active' && buyout.beneficiary === cleanTag && thisRound(buyout)) {
      const instIdx = (buyout.installments || []).findIndex(
        (i) =>
          Number(i.week) === Number(currentWeek) &&
          (i.status === 'pending' || i.status === 'nominated'),
      );
      if (instIdx !== -1) {
        const inst = buyout.installments[instIdx];
        buyoutBonus.regular += Number(inst.payout?.regular || 0);
        buyoutBonus.kw += Number(inst.payout?.kw || 0);
        activeBuyoutTicket = buyout;
        activeInstallmentIndex = instIdx;
      }
    }
  });

  // Case B: the defending alliance (the #1 that took the week) surrenders gold chests to fund
  // the payout. Buyouts made before it was recorded were WLO's.
  let wloDeduction = { regular: 0, kw: 0 };
  buyouts.forEach((buyout) => {
    if (
      buyout.status === 'active' &&
      sameTag(buyout.defender || 'WLO', cleanTag) &&
      thisRound(buyout)
    ) {
      const inst = (buyout.installments || []).find(
        (i) =>
          Number(i.week) === Number(currentWeek) &&
          (i.status === 'pending' || i.status === 'nominated'),
      );
      if (inst) {
        wloDeduction.regular += Number(inst.payout?.regular || 0);
        wloDeduction.kw += Number(inst.payout?.kw || 0);
      }
    }
  });

  const effectiveGoldReg = Math.max(
    0,
    baseQuota.commanders_will_reg + buyoutBonus.regular - wloDeduction.regular,
  );
  const effectiveGoldKW = Math.max(
    0,
    baseQuota.commanders_will_kw + buyoutBonus.kw - wloDeduction.kw,
  );

  return {
    allianceTag: cleanTag,
    rank,
    currentWeek,
    isKW,
    hasBuyoutBonus: buyoutBonus.regular > 0 || buyoutBonus.kw > 0,
    // (Named when only WLO could defend: true for whichever alliance is funding a buyout.)
    isWloDeducted: wloDeduction.regular > 0 || wloDeduction.kw > 0,
    buyoutDetails: activeBuyoutTicket
      ? {
          ticketId: activeBuyoutTicket.id,
          threat: activeBuyoutTicket.threat,
          installmentIndex: activeInstallmentIndex,
          bonus: buyoutBonus,
        }
      : null,
    quotas: {
      commanders_will_regular: effectiveGoldReg,
      commanders_will_kw: effectiveGoldKW,
      loyal_servant: baseQuota.loyal_servant,
      followers_heart: baseQuota.followers_heart,
    },
  };
}

/** The quota as it would be after a Kingdom War win (for "if won" previews). */
export function quotaIfWon(allianceTag, rewardsState = {}, mapState = {}) {
  return getAllianceNominationQuota(allianceTag, { ...rewardsState, mode: 'kw' }, mapState);
}

/**
 * Marks current week's nominated buyout installments as fulfilled, archives completed tickets,
 * protects uncollected installments, updates lastReset, and advances the cycle week.
 */
export function applySafeCycleReset(
  rewardsState = {},
  requestedMode = 'standard',
  username = 'Leadership',
  mapState = null,
  targetClockWeek = null,
) {
  const currentWeek = rewardsState.cycle_state?.current_week ?? 1;

  if (!Array.isArray(rewardsState.wartime_buyouts)) rewardsState.wartime_buyouts = [];
  if (!Array.isArray(rewardsState.buyout_history)) rewardsState.buyout_history = [];

  const remainingBuyouts = [];
  let archivedCount = 0;
  let preservedCount = 0;

  rewardsState.wartime_buyouts.forEach((buyout) => {
    // A buyout of the upcoming round (made during the Off-Week) waits for its own weeks
    const inst = sameRound(buyout, rewardsState.cycle_state)
      ? (buyout.installments || []).find((i) => Number(i.week) === Number(currentWeek))
      : null;
    // Mark fulfilled if the alliance nominated their recipients for this week
    if (inst && inst.status === 'nominated') {
      inst.status = 'fulfilled';
      inst.fulfilledAt = new Date().toISOString();
    } else if (inst && inst.status === 'pending') {
      // Not collected in its week: it expires when that week's Kingdom War is over (owner,
      // 2026-12-23). It stayed "pending" for good, and the ticket paid again by accident
      // when the wheel came back to the same cycle number three rounds later.
      inst.status = 'expired';
      inst.expiredAt = new Date().toISOString();
    }

    const settled = (i) => i.status === 'fulfilled' || i.status === 'expired';
    const allDone = (buyout.installments || []).every(settled);
    if (allDone) {
      archivedCount++;
      rewardsState.buyout_history.push({
        ...buyout,
        status: (buyout.installments || []).every((i) => i.status === 'fulfilled')
          ? 'fulfilled'
          : 'expired',
        archivedAt: new Date().toISOString(),
        archivedBy: username,
      });
    } else {
      preservedCount++;
      remainingBuyouts.push(buyout);
    }
  });

  const nextCycleState = advanceCycleState(
    rewardsState.cycle_state || {},
    mapState,
    targetClockWeek,
  );
  const cycleAdvanced = nextCycleState.current_week === 0 && currentWeek >= 3;

  // The round is over: whatever of its buyouts is still open (a week nobody's period closed)
  // expires with it. One made in the Off-Week for the round to come is another round's.
  const roundOver =
    (Number(nextCycleState.macro_cycle) || 1) !==
    (Number(rewardsState.cycle_state?.macro_cycle) || 1);
  const kept = [];
  for (const buyout of remainingBuyouts) {
    if (!roundOver || !sameRound(buyout, rewardsState.cycle_state)) {
      kept.push(buyout);
      continue;
    }
    const stamp = new Date().toISOString();
    for (const i of buyout.installments || []) {
      if (i.status === 'nominated') Object.assign(i, { status: 'fulfilled', fulfilledAt: stamp });
      else if (i.status === 'pending') Object.assign(i, { status: 'expired', expiredAt: stamp });
    }
    archivedCount++;
    preservedCount--;
    rewardsState.buyout_history.push({
      ...buyout,
      status: (buyout.installments || []).every((i) => i.status === 'fulfilled')
        ? 'fulfilled'
        : 'expired',
      archivedAt: stamp,
      archivedBy: username,
    });
  }
  remainingBuyouts.length = 0;
  remainingBuyouts.push(...kept);

  rewardsState.wartime_buyouts = remainingBuyouts;
  rewardsState.cycle_state = nextCycleState;
  rewardsState.mode = requestedMode;
  rewardsState.lastReset = new Date().toISOString();
  rewardsState.lastUpdated = new Date().toISOString();
  rewardsState.updatedBy = username;

  return {
    updatedRewards: rewardsState,
    archivedCount,
    preservedCount,
    cycleAdvanced,
    nextWeek: rewardsState.cycle_state.current_week,
  };
}
