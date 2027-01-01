// api/_lantern_events.js
// Keep the Lantern Lit: events that threaten the oil (owner, 2026-12-18; docs/LANTERN-PLAN.md,
// the oil rules' step 2). Events don't give stickers: they put the oil at risk, and the oil sets
// the drop chance. Each turns up at a 5-minute check while the fire burns, shows on the game's
// message and on the page with its own buttons, and is solved by players working together:
//   - 🌬️ A gale: for GALE_MS the oil burns three times as fast, until GALE_NEED different
//     players press 🛡️ Shield the flame. Each shield earns a little XP and coins.
//   - 🦝 An oil thief: for THIEF_MS it drains THIEF_DRAIN of oil a minute, hiding behind one of
//     THIEF_SPOTS barrels. Each player may search one barrel (the searched ones show), and the
//     one who finds it gets the reward and the stolen oil back into the beacon.
//   - 🐪 A supply caravan (step 3): a barrel of oil for sale for CARAVAN_MS. Players chip in
//     CARAVAN_CHIP coins at a time (or what they have, if less) until CARAVAN_COST is paid: then
//     CARAVAN_OIL goes into the beacon. If it leaves unpaid, everyone's coins are given back
//     (settleEvents, at the 5-minute check).
//   - 🐪 The rescue caravan (owner, 2026-12-26): when a fire of RESCUE_MIN_LEVEL or more goes
//     out, one comes at the next 5-minute check, once for that fire, for RESCUE_MS. Paid, its
//     barrel brings the fire back at the level it had (its streak kept: a plain relight starts
//     again at level 1), whether or not someone relit it meanwhile. Its price follows the
//     level it saves (rescueCost), half as much again for each one paid before it; that count
//     starts again once the fire has gained a level since, after RESCUE_EASE_MS a step at a
//     time, and when one leaves unpaid or is sent away (the level is then lost). The only
//     event that comes to a cold beacon.
//   Either caravan is sent away by CARAVAN_SKIP players (no reward, no sticker): its coins go
//   back at once, and the next event needn't wait EVENT_GAP.
//   - 🔥 The signal torches (owner, 2026-12-27: "events with interesting mechanics"): a puzzle,
//     not a threat. TORCH_N torches in a ring, some dark; lighting or dousing one also turns
//     the one on each side (the first and the last are neighbours). Each player has one press (a second once TORCH_AGAIN different
//     players have pressed), every press shows to all, and the start can always be solved in
//     TORCH_MOVES presses. All lit within TORCH_MS: TORCH_OIL of oil, and stickers shared among
//     those who pressed. Nothing is lost if they stay dark.
//   - 🌠 A shooting star (owner, 2026-12-27): for STAR_MS every player has one wish, and each
//     wish comes true at once: a little XP, and one of WISHES by chance (coins, more XP or a
//     sticker). No race, nothing to solve, no need of others, and the oil is left alone.
//   - 🍡 A marshmallow (owner, 2026-12-29: "very little reading to comprehend and contribute"):
//     it toasts over the fire, pale, golden, then brown, and catches fire at a secret moment
//     (event.until, never sent to a browser while it runs). One grab each: the browner, the
//     better (MALLOW_PAYS); nothing once it burns. The oil is left alone.
//   - 🎆 New Year's fireworks (owner, 2026-12-29; the New Year scene's): for WORKS_MS each player
//     may pick one of five colours (REWARD.rocket), and a rocket of it stands in the snow. At
//     event.until they all go up, and the colour most players picked fills the sky: those who
//     picked it get WORKS_BONUS and a chance of a sticker (settleEvents, once). A tie: all of
//     the tied colours win. The oil is left alone.
//   - ❄️ The snowball fight (owner, 2026-12-29, a friend's idea: "Toss snowballs at people before
//     they toss snowballs at the fire"; Christmas' and New Year's scenes): five frost imps, and
//     IMPS_BALLS snowballs a player, each thrown at the imp they pick. One is sent off once hit
//     impsNeed times, more with a bigger crowd. All five gone, or IMPS_MS over: everyone who
//     threw gets IMPS_PAY for each sent off, and a chance of a sticker if all were. Each one left
//     throws at the fire (IMPS_OIL, never enough to put it out).
//   - 🐉 The sleeping dragon (owner, 2026-12-29): asleep on its gold for DRAGON_MS. One take
//     each, and every take is worth more than the last (DRAGON_PAYS); it stirs as gold goes
//     (dragonStage), and the further awake, the likelier the next take wakes it (DRAGON_WAKES):
//     that one gets nothing, and it's over. The owner's idea for one player, Kek: their press
//     is a ride (readRider, a Steward's setting). The dragon flies off with them, and everyone may
//     take one safe handful of what it leaves (DRAGON_HANDFUL). The oil is left alone.
//   - 👤 Whose shadow? (owner, 2026-12-31): for SHADOW_MS a sticker's shadow stands by the fire, with
//     four names (api/_lantern_shade.js). One guess each (REWARD.shadow), nobody sees the others';
//     then it lights up, and right guesses get the cat's coins and a share of a sticker pool that
//     every guess adds to (shadowChance). The oil is left alone.
//   - 🧊 The frozen sticker (owner, 2026-12-31): a sticker in a block of ice by the fire, for
//     FROZEN_MS. No button of its own: a stoke melts it (meltIce, called by stoke), a player's first
//     by MELT_FIRST %, each later one by MELT_AGAIN. Melted, one of those who stoked gets that very
//     sticker, each as likely as the next, and all of them FROZEN_PAY. Not in time: nothing lost.
//   - 🐈 The hiding cat (owner, 2026-12-29): for CAT_MS a cat hides behind one of four things, and
//     its tail pops up now here, now there, but most behind the one it likes (catPeeks). One guess
//     each (REWARD.cat). Then it comes out, and those who guessed right get CAT_BONUS and a chance
//     of a sticker (settleEvents, once). The oil is left alone.
//   - 🎉 Crackers (owner, 2026-12-31; Christmas' and New Year's scenes): for CRACKER_MS one player holds
//     a cracker out and the next one pulls its other end: which of the two gets the bigger half is
//     chance (CRACKER_PAY; it has a paper crown in it, worn by the fire until the event ends). One
//     waits at a time, and each player pulls one. Whoever is still waiting at the end pulls theirs
//     with a villager (settleEvents, once). The oil is left alone.
//   - 🎁 The gift swap (owner, 2026-12-31; the same scenes): for SWAP_MS each player may put one gift in the
//     pile, for SWAP_COST coins, in a wrapping they choose. At the end (or as the fire goes out) the gifts are
//     opened: everyone has someone else's, with SWAP_COINS in it, so never less than they paid, and
//     once SWAP_STICKER_AT have joined one gift has a sticker too. Someone alone swaps with the
//     caravan's merchant (settleEvents, once). The oil is left alone.
// Failing costs only the oil lost meanwhile. One event at a time, none for EVENT_GAP after the
// last, and none on a cold beacon but the caravan.
//
// The event lives on the beacon (`event`), so it's saved with it (compare-and-set) and every
// read of the beacon has it: no extra store command. It stays there, over, until the next one
// (the message and the page say how it ended). Players' IDs stay on the server (names only
// are shown, as for the last stoker).
//   event  { kind: 'gale' | 'thief', at, until, end (when solved), drain (oil per ms, beyond
//          the burn: api/_lantern.js fuelAt), need, by: [{ uid, name }] (shields),
//          spot (the thief's barrel, never shown), searched: [{ uid, name, spot }], caught:
//          { name, at, stolen }, (the fireworks' by: { uid, name, c }: c their colour, and
//          settled: the favourite's pickers paid), (the snowball fight's by: { uid, name, n }: n
//          thrown; hits and gone: a number and true or false an imp; settled and oil: paid, and
//          what the fire lost), (the dragon's by: { uid, name, n }: n coins taken; woke: { uid, name };
//          rode: { name, at }; safe: [{ uid, name }], who took a handful since), (the cat's by: { uid, name, s }: s the
//          place guessed; home: where it is; peeks: a place for each time its tail pops up; settled),
//          (the crackers' by: { uid, name }, everyone who has held an end; holder: { uid, name }, who holds
//          one out now, or null; pulls: [{ at, a, b, big, gift }]: who held it, who pulled it (null: the
//          villager), which of them has the bigger half (0 or 1), the sticker in it; settled),
//          (the gift swap's by: { uid, name, w }: w the wrapping of the gift they put in; swaps: once it's
//          over, [{ to, from, w, coins }]: who opened whose (from null: the merchant's); settled),
//          paid: [{ uid, name, n }] (the caravan's coins), refunded
//          (its coins given back), kindling: { name } (who bought the damp wood dry);
//          a caravan's skip: [{ uid, name }], skipped (sent away); a rescue caravan's: rescue: true,
//          chip, step (how many were paid before it), kept (ms the lost fire had been lit) }
// On the beacon for the rescue: fell { kept, went } (a fire lost to a plain relight, its
// caravan still to come: api/_lantern.js lostFire), offered (when the fire the last rescue
// caravan came for went out), rescues, rescueAt and rescueLevel (the last one paid: its step
// + 1, when, and the level it brought back).

import {
  bestLevel,
  bestLit,
  burnOf,
  levelFor,
  whenCold,
  actOf,
  changeBeacon,
  fuelAt,
  drained,
  lostFire,
  readBeacon,
  playerKey,
  lanternPrefix,
  readForCheck,
  rollSticker,
  currentStickers,
  stickerXp,
  queueAchievements,
} from './_lantern.js';
import { newStreak } from './_lantern_miles.js';
import { STICKERS } from './_lantern_stickers.js';
import { countCmds } from './_lantern_stats.js';
import { joined } from './_lantern_results.js';
import { noteEarned, noteSpent } from './_lantern_coins.js';
import { store } from './_map_session.js';
import { alertEvent } from './_lantern_alerts.js';
import { isRider, readRider } from './_lantern_rider.js';
import { pickShadow, shadeCode } from './_lantern_shade.js';
import { PEEK_EVERY, PEEK_FIRST, PEEK_FOR, PLACES } from '../js/lantern-cat.js';

const MIN = 60 * 1000;
/**
 * A check's chance of an event, once EVENT_GAP has passed since the last one ended (owner,
 * 2026-12-19: "every 15-20 minutes"; was 10% after 90 minutes). With the 5-minute checks, the
 * next one starts about 15 to 25 minutes after the last ended.
 */
export const EVENT_CHANCE = 0.3;
export const EVENT_GAP = 15 * MIN;
export const GALE_MS = 15 * MIN;
/** The gale's extra burn: twice the beacon's own (three times in all). */
const GALE_EXTRA = 2;
export const GALE_NEED = 4;
export const THIEF_MS = 10 * MIN;
/** Oil the thief drains a minute (%). */
export const THIEF_DRAIN = 2;
export const THIEF_SPOTS = 5;
export const CARAVAN_MS = 20 * MIN;
/** The caravan's barrel: what it costs in all, a chip-in, and the oil it adds (%). */
export const CARAVAN_COST = 60;
export const CARAVAN_CHIP = 10;
export const CARAVAN_OIL = 40;
/**
 * The rescue caravan (owner, 2026-12-26; docs/DECISIONS.md): how long it waits, how long
 * without one takes a step off its price, and the most it ever costs. (The lowest level
 * worth one: api/_lantern.js RESCUE_MIN_LEVEL.)
 */
export const RESCUE_MS = 30 * MIN;
export const RESCUE_EASE_MS = 48 * 60 * MIN;
export const RESCUE_MAX = 600;
/** How many different players send a caravan away (either kind). */
export const CARAVAN_SKIP = 4;
/**
 * A rescue's price: 50 coins and 5 a level saved, half as much again for each one paid before
 * it (`step`), to the nearest 5, RESCUE_MAX at most.
 */
export const rescueCost = (level, step = 0) =>
  Math.min(RESCUE_MAX, Math.round(((50 + 5 * level) * 1.5 ** Math.max(0, step)) / 5) * 5);
/** A press's coins for a price: a twelfth, to the nearest 5 (so about 12 presses, whatever it costs). */
export const chipFor = (need) => Math.max(5, Math.round(need / 12 / 5) * 5);
/**
 * The shooting star (owner, 2026-12-27: "Keep it at 5 minutes"): how long it stays, and what a
 * wish brings on top of REWARD.wish, each with its chance (they add up to 1).
 */
export const STAR_MS = 5 * MIN;
export const WISHES = [
  { chance: 0.5, coins: 5 },
  { chance: 0.25, coins: 12 },
  { chance: 0.15, xp: 30 },
  { chance: 0.1, sticker: true },
];
/**
 * The marshmallow (owner, 2026-12-29: "Can the timer be hidden, relying on visuals and
 * guesswork"; "a window that isn't predictable … with a 30 second start buffer"). It stays pale
 * for MALLOW_WARM, then toasts at a speed of its own: golden after MALLOW_GOLDEN more, brown
 * MALLOW_BROWN after that. It catches fire at any instant between MALLOW_BURNS[0] after it
 * turned golden and MALLOW_BURNS[1] after it turned brown, so it's always golden first, and
 * brown about six times in ten. Kept on the event: `turns` (when each stage begins, from `at`).
 */
const SEC = 1000;
export const MALLOW_WARM = 30 * SEC;
export const MALLOW_GOLDEN = [40 * SEC, 80 * SEC];
export const MALLOW_BROWN = [60 * SEC, 120 * SEC];
export const MALLOW_BURNS = [15 * SEC, 120 * SEC];
/** The latest it can burn: all a page is told while it runs. */
export const MALLOW_LATEST = MALLOW_WARM + MALLOW_GOLDEN[1] + MALLOW_BROWN[1] + MALLOW_BURNS[1];
/** What a grab brings at each stage, on top of REWARD.grab (`sticker`: the chance of one). */
export const MALLOW_PAYS = [{ coins: 3 }, { coins: 8 }, { coins: 12, sticker: 0.1 }];
/** How long it's shown burning, and a late grab is told it was too late. */
const BURNING_MS = 2 * MIN;
/**
 * New Year's fireworks: how long colours can be picked, the colours in their buttons' order, what
 * the favourite's pickers get once they've flown (`sticker`: each one's chance), how many
 * rockets are drawn, and how long the show is on in Discord.
 */
export const WORKS_MS = 5 * MIN;
export const WORKS_COLOURS = ['gold', 'red', 'blue', 'green', 'purple'];
export const WORKS_BONUS = { coins: 10, sticker: 0.1 };
export const WORKS_ROCKETS = 18;
const WORKS_SHOW_MS = 2 * MIN;
/** How many picked each colour, and the favourites: every colour with the most (none: []). */
export function worksCount(ev) {
  const counts = WORKS_COLOURS.map((_, c) => ev.by.filter((x) => x.c === c).length);
  const most = Math.max(...counts);
  return { counts, faves: most ? counts.flatMap((n, c) => (n === most ? [c] : [])) : [] };
}
/** Events whose rewards come at their end (settleEvents), told and recapped only then. */
export const PAID_AFTER = ['works', 'imps', 'cat', 'shadow', 'cracker', 'swap'];
/** When such an event ends (the fireworks go up, the last imps throw, the cat comes out, the shadow is told, the last cracker is pulled, the gifts are opened), or 0 if none is on. */
export const settlesAt = (b, now) =>
  PAID_AFTER.includes(b?.event?.kind) && !b.event.end && now < b.event.until ? b.event.until : 0;
/**
 * The snowball fight: how long it lasts, the imps in their buttons' order (IMPS,
 * js/lantern-snow.js), a player's snowballs, what everyone who threw gets at the end for each
 * imp sent off, each one's chance of a sticker if all were, and the oil (%) each one left costs
 * (IMPS_KEEP is always left in the fire).
 */
export const IMPS_MS = 3 * MIN;
export const IMPS_COLOURS = ['red', 'blue', 'green', 'gold', 'purple'];
export const IMPS_BALLS = 3;
export const IMPS_PAY = { coins: 3, xp: 2 };
export const IMPS_STICKER = 0.1;
export const IMPS_OIL = 3;
export const IMPS_KEEP = 5;
/**
 * The hits an imp takes: one for every two players who threw. One player alone can send off
 * three of the five; two or more can always send off all, with a few snowballs to spare.
 */
export const impsNeed = (players) => Math.max(1, Math.floor(players / 2));
/** How many snowballs a player has left. */
export const ballsLeft = (ev, uid) => IMPS_BALLS - (ev.by.find((x) => x.uid === uid)?.n || 0);
/**
 * The sleeping dragon: how long it sleeps, what the first, second… take brings (the last for any
 * after it), and each one's chance of waking it: none while it's fast asleep (the first two),
 * one in five with an eye open, one in two with both. With both open a take may bring a sticker
 * too. Once Kek has ridden it off: a handful's coins, and the least time left to take one.
 */
export const DRAGON_MS = 5 * MIN;
export const DRAGON_PAYS = [3, 5, 8, 12, 17];
export const DRAGON_WAKES = [0, 0.2, 0.5];
export const DRAGON_STICKER = 0.1;
export const DRAGON_HANDFUL = 8;
export const RIDE_MS = 3 * MIN;
const AWAKE_MS = 2 * MIN; // (how long Discord shows it awake)
/** How far awake it is after `n` takes: 0 asleep, 1 one eye open, 2 both. */
export const dragonStage = (n) => (n < 2 ? 0 : n < 4 ? 1 : 2);
/** What the next take brings after `n`. */
export const dragonPay = (n) => DRAGON_PAYS[Math.min(n, DRAGON_PAYS.length - 1)];
/**
 * The hiding cat: how long it hides, its places in their buttons' order (PLACES, js/lantern-cat.js),
 * what a right guess gets once it's out (`sticker`: each one's chance), and how long Discord
 * shows it.
 */
export const CAT_MS = 3 * MIN;
export const CAT_PLACES = PLACES.map((p) => p.id);
export const CAT_BONUS = { coins: 10, sticker: 0.1 };
const CAT_SHOW_MS = 2 * MIN;
/** Whose shadow: how long it stands there (a right guess gets the cat's coins: CAT_BONUS). */
export const SHADOW_MS = 2 * MIN;
/**
 * Its stickers (owner, 2026-12-31), in %: a pool each player who guesses adds SHADOW_ADDS to, up to
 * 100, shared among the right guesses, SHADOW_MOST each at most. So the harder it was, the better a
 * right guess's chance.
 */
export const SHADOW_ADDS = 10;
export const SHADOW_MOST = 60;
/** A right guess's chance of a sticker (0–1), of `guessed` players who guessed and `right` right. */
export const shadowChance = (guessed, right) =>
  right > 0 ? Math.min(SHADOW_MOST, Math.min(100, guessed * SHADOW_ADDS) / right) / 100 : 0;
/**
 * The frozen sticker: how long it stands there, what a player's first stoke melts and each later
 * one (%), and what everyone who melted it gets once it's free. Five players free it with a stoke
 * each; two have to keep at it.
 */
export const FROZEN_MS = 20 * MIN;
export const MELT_FIRST = 20;
export const MELT_AGAIN = 5;
export const FROZEN_PAY = { coins: 10 };
/**
 * Where its tail pops up each time, a digit each: of every five, three where it is (`home`) and two
 * elsewhere, mixed. So the first one seen is right more often than not, and a few of them tell.
 */
export function catPeeks(home, rand = Math.random) {
  const times = Math.floor((CAT_MS - PEEK_FIRST - PEEK_FOR) / PEEK_EVERY) + 1;
  const mixed = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const others = PLACES.flatMap((_, i) => (i === home ? [] : [i]));
  let peeks = [];
  while (peeks.length < times)
    peeks = [...peeks, ...mixed([home, home, home, ...mixed(others).slice(0, 2)])];
  return peeks.slice(0, times).join('');
}
/** The place its tail was last seen at (before the first time: where that will be). */
export const catSeen = (ev, now) => {
  const n = Math.floor((now - ev.at - PEEK_FIRST) / PEEK_EVERY);
  return Number(ev.peeks[Math.min(ev.peeks.length - 1, Math.max(0, n))]);
};
/** The events with one guess each at a secret place (`home`): the cat's, and whose shadow it is. */
const GUESSED = ['cat', 'shadow'];
/** Those paid at the end of the fireworks (the favourite's pickers) or of a guess (the right ones). */
const wonBy = (ev) => {
  if (GUESSED.includes(ev.kind)) return ev.by.filter((x) => x.s === ev.home);
  const { faves } = worksCount(ev);
  return ev.by.filter((x) => faves.includes(x.c));
};
const bonusOf = (ev) => {
  if (ev.kind === 'shadow')
    return { ...CAT_BONUS, sticker: shadowChance(ev.by.length, wonBy(ev).length) };
  return GUESSED.includes(ev.kind) ? CAT_BONUS : WORKS_BONUS;
};
/** The stage it's at (0 pale, 1 golden, 2 brown), burnt or not. */
export const mallowStage = (ev, now) =>
  Math.max(0, ev.turns.filter((ms) => now >= ev.at + ms).length - 1);
/** When a marshmallow over the fire next changes, soonest first: golden, brown, burning. */
export const mallowChanges = (b, now) =>
  b?.event?.kind === 'mallow' && eventOn(b, now)
    ? [...b.event.turns.map((ms) => b.event.at + ms), b.event.until].filter(
        (at) => at > now && at <= b.event.until,
      )
    : [];
/** The crackers: how long they're there, and what the bigger and the smaller half hold. */
export const CRACKER_MS = 3 * MIN;
export const CRACKER_PAY = { big: { coins: 12, sticker: 0.1 }, small: { coins: 5 } };
/** The gift swap: how long the pile is there, a gift's price, and the wrappings (gifts.webp's order). */
export const SWAP_MS = 5 * MIN;
export const SWAP_COST = 5;
export const SWAP_WRAPS = ['red', 'green', 'blue', 'brown'];
/** What a gift holds (from, to: never less than it cost), and how many must join for a sticker in one. */
export const SWAP_COINS = [5, 15];
export const SWAP_STICKER_AT = 4;
export const DAMP_MS = 20 * MIN;
export const DAMP_NEED = 3;
export const KINDLING_COST = 20;
/**
 * The signal torches: how long they wait, how many there are, the fewest presses the start
 * takes, how many different players it takes before everyone has a second press, and the oil
 * (%) all of them lit adds.
 */
export const TORCH_MS = 15 * MIN;
export const TORCH_N = 5;
export const TORCH_MOVES = 3;
export const TORCH_AGAIN = 4;
export const TORCH_OIL = 20;
/**
 * Rewards: each shield; finding the thief; each chip-in to the caravan (XP only: they pay);
 * drying the wood by hand; buying the kindling. Not limited by the stoke's 10 minutes.
 */
export const REWARD = {
  shield: { xp: 10, coins: 4 },
  catch: { xp: 20, coins: 10 },
  chip: { xp: 10, coins: 0 },
  dry: { xp: 10, coins: 4 },
  kindling: { xp: 15, coins: 0 },
  torch: { xp: 10, coins: 4 },
  chest: { xp: 10, coins: 4 },
  wish: { xp: 10, coins: 0 },
  grab: { xp: 10, coins: 0 },
  rocket: { xp: 10, coins: 5 },
  hoard: { xp: 10, coins: 0 },
  cat: { xp: 10, coins: 0 },
  shadow: { xp: 10, coins: 0 },
  frozen: { xp: 10, coins: 0 }, // (a player's first stoke at it; FROZEN_PAY once it's melted)
  cracker: { xp: 10, coins: 0 }, // (each of the two, as it's pulled, with their half: CRACKER_PAY)
  swap: { xp: 10, coins: 0 }, // (as a gift is put in; its coins come at the end)
  snowball: { xp: 10, coins: 0 }, // (the first one; the rest comes at the end)
};
/**
 * A solved event's stickers (owner, 2026-12-19): 100% shared among its helpers, each rolling
 * for their own: their share of the work (even among those who shielded or dried, the kindling's
 * buyer one of them; the caravan by coins paid; the thief all the finder's), kept between
 * GIFT_MIN and GIFT_MAX, so a lone helper can't make sure of one and everyone has a chance.
 */
export const GIFT_MIN = 0.1;
export const GIFT_MAX = 0.5;
/** A helper's chance of a sticker from their share of the work (0–1). */
export const giftChance = (share) => Math.min(GIFT_MAX, Math.max(GIFT_MIN, share));
/** How long after an event ended the message and page still say how it went. */
const TOLD_MS = 30 * MIN;
export const EVENT_KINDS = [
  'gale',
  'thief',
  'caravan',
  'damp',
  'star',
  'mallow',
  'works',
  'imps',
  'dragon',
  'cat',
  'shadow',
  'frozen',
  'cracker',
  'swap',
  'torches',
  'chest',
];
/**
 * The kinds the dice may bring. The signal lanterns and the sealed chest are not among them yet (owner,
 * 2026-12-27: "start outside of the event pool, only able to be started by a steward command,
 * and giving no rewards when ran from the steward command"): a Steward's start is a trial
 * (event.trial), which gives no oil, XP, coins or stickers, and sends no phone alert.
 * In groups (owner, 2026-12-29), which Stewards switch on and off (api/_lantern_pool.js). A
 * group with `scenes: ['newyear', …]` comes only in those scenes while seasonal mode is on; its
 * words are pool_<id> and pool_<id>_note, an event's pool_<kind> (_data/en/tools.yml).
 */
export const EVENT_GROUPS = [
  {
    id: 'everyday',
    kinds: [
      'gale',
      'thief',
      'caravan',
      'damp',
      'star',
      'mallow',
      'dragon',
      'cat',
      'shadow',
      'frozen',
    ],
  },
  { id: 'winter', scenes: ['christmas', 'newyear'], kinds: ['imps', 'cracker', 'swap'] },
  { id: 'newyear', scenes: ['newyear'], kinds: ['works'] },
];
export const EVENT_POOL = EVENT_GROUPS.flatMap((g) => g.kinds);
/**
 * Switched on until a Steward switches one off. Any other event, so any added later, starts
 * switched OFF until a Steward switches it on (owner, 2026-12-29: "future added events, and
 * this one, start disabled"): don't add to this list.
 */
export const STARTS_ON = ['gale', 'thief', 'caravan', 'damp', 'star', 'mallow'];
/**
 * Events on hold (owner, 2026-12-27: "disable them and their Discord commands"): the signal
 * lanterns and the sealed chest, tried as trials and put away with known faults unfixed (the
 * list is in todo.md). They can't be started from Discord (/fire's choices are hidden and
 * answer "on hold") nor by stewardEvent; the dice never brought them (EVENT_POOL). Their code
 * and pictures stay. To bring one back: fix its faults, take it out of this list, and show its
 * choice again in .github/discord.json.
 */
export const EVENT_HOLD = ['torches', 'chest'];

const asTrial = (b, kind) =>
  EVENT_POOL.includes(kind) ? b : { ...b, event: { ...b.event, trial: true } };

/**
 * The torches after one is pressed (pure): it and the one on each side turn. They stand in a
 * ring, so the first and the last are neighbours: five in a ring can be lit from any pattern,
 * in one way only (in a row, half the patterns can't be, and only three take three presses).
 */
export const pressTorch = (lit, i) =>
  lit.map((on, k) => ([0, 1, lit.length - 1].includes(Math.abs(k - i)) ? !on : on));
/** The fewest presses that light them all (every set of torches tried: 2^TORCH_N), or Infinity. */
export function torchMoves(lit) {
  let best = Infinity;
  for (let set = 0; set < 1 << lit.length; set++) {
    let now = lit;
    let n = 0;
    for (let i = 0; i < lit.length; i++)
      if (set & (1 << i)) {
        now = pressTorch(now, i);
        n++;
      }
    if (n < best && now.every(Boolean)) best = n;
  }
  return best;
}
/**
 * The starts an event may have: every pattern that takes exactly TORCH_MOVES presses (ten of
 * them: any three of the five torches).
 */
export const TORCH_STARTS = Array.from({ length: 1 << TORCH_N }, (_, set) =>
  Array.from({ length: TORCH_N }, (_, i) => Boolean(set & (1 << i))),
).filter((lit) => torchMoves(lit) === TORCH_MOVES);
/**
 * The sealed chest (owner, 2026-12-27: "events with interesting mechanics, which the chest
 * provides"): a lock of CHEST_DIALS dials, each set to one of CHEST_SYMBOLS symbols, the code
 * hidden. A try sets all the dials and is told how many are right (not which); every try and
 * its answer shows to everyone, so the code is worked out together. Each player has one try (a
 * second once CHEST_AGAIN different players have tried). Opened within CHEST_MS: CHEST_COINS
 * to everyone who tried, and stickers shared among them. It threatens nothing.
 */
export const CHEST_MS = 15 * MIN;
export const CHEST_DIALS = 3;
export const CHEST_SYMBOLS = 4;
export const CHEST_AGAIN = 4;
export const CHEST_COINS = 20;
/** A try as the dials' numbers ('012' or [0, 1, 2]), or null if it isn't one. */
export function chestGuess(guess) {
  const list = Array.isArray(guess) ? guess : typeof guess === 'string' ? [...guess] : null;
  if (!list || list.length !== CHEST_DIALS) return null;
  const out = list.map((x) => (/^\d$/.test(String(x)) && typeof x !== 'boolean' ? Number(x) : NaN));
  return out.every((n) => Number.isInteger(n) && n >= 0 && n < CHEST_SYMBOLS) ? out : null;
}
/** How many tries a player has left: one, and a second once enough different players tried. */
export function chestLeft(ev, uid) {
  const tries = ev?.tries || [];
  const all = new Set(tries.map((x) => x.uid)).size >= CHEST_AGAIN ? 2 : 1;
  return Math.max(0, all - tries.filter((x) => x.uid === uid).length);
}
/**
 * A try at the chest's lock (pure): { beacon, result: 'wrong', right } or { beacon, result:
 * 'opened' }, or with no beacon { result: 'none' | 'spent' | 'tried' } (no event or no such
 * setting; this player has no try left; that setting was tried already, which costs nothing).
 */
export function applyChest(b, { uid, name, guess, now, rand = Math.random, stickers = STICKERS }) {
  if (!eventOn(b, now) || b.event.kind !== 'chest') return { result: 'none' };
  const ev = b.event;
  const dials = chestGuess(guess);
  if (!dials) return { result: 'none' };
  if (chestLeft(ev, uid) < 1) return { result: 'spent' };
  if (ev.tries.some((x) => x.guess.join('') === dials.join(''))) return { result: 'tried' };
  const right = dials.filter((d, i) => d === ev.code[i]).length;
  const tries = [...ev.tries, { uid, name: String(name).slice(0, 60), guess: dials, right }];
  const trial = ev.trial ? { trial: true } : {};
  if (right < ev.code.length) {
    return {
      beacon: { ...b, event: { ...ev, tries } },
      result: 'wrong',
      right,
      need: ev.code.length,
      ...trial,
    };
  }
  return {
    beacon: {
      ...b,
      // (a Steward's trial: it opens, and that's all)
      event: { ...ev, tries, end: now, ...(ev.trial ? {} : giftsOf(tries, { rand, stickers })) },
    },
    result: 'opened',
    each: ev.trial ? 0 : CHEST_COINS,
    ...trial,
  };
}

/**
 * A wish on the shooting star (pure): { beacon, result: 'wished', xp, coins, gift } (gift: the
 * sticker found, or null; saved with the wish, so the ending can tell it), or { result: 'none' |
 * 'already' } with no beacon. `rand`: which of WISHES, then the sticker.
 */
export function applyWish(b, { uid, name, now, rand = Math.random, stickers = STICKERS }) {
  if (!eventOn(b, now) || b.event.kind !== 'star') return { result: 'none' };
  const ev = b.event;
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const who = { uid, name: String(name).slice(0, 60) };
  let left = rand();
  const got = WISHES.find((w) => (left -= w.chance) < 0) || WISHES[0];
  const s = got.sticker ? rollSticker(rand, stickers) : null;
  const gift = s ? { ...who, sticker: s.id, rarity: s.rarity } : null;
  return {
    beacon: {
      ...b,
      event: { ...ev, by: [...ev.by, who], ...(gift ? { gifts: [...giftsIn(ev), gift] } : {}) },
    },
    result: 'wished',
    xp: REWARD.wish.xp + (got.xp || 0),
    coins: REWARD.wish.coins + (got.coins || 0),
    gift,
  };
}

/**
 * A grab at the marshmallow (pure): { beacon, result: 'grabbed', stage, xp, coins, gift } (gift:
 * as a wish's), or { result: 'none' | 'already' | 'burnt' } with no beacon ('burnt': it caught
 * fire a moment ago). `rand`: whether a brown one brings a sticker, then which.
 */
export function applyGrab(b, { uid, name, now, rand = Math.random, stickers = STICKERS }) {
  const ev = b?.event;
  if (ev?.kind !== 'mallow') return { result: 'none' };
  const mine = ev.by.some((x) => x.uid === uid);
  if (!eventOn(b, now)) {
    const late = now >= ev.until && now - ev.until < BURNING_MS;
    return { result: late && !mine ? 'burnt' : 'none' };
  }
  if (mine) return { result: 'already' };
  const stage = mallowStage(ev, now);
  const pay = MALLOW_PAYS[stage];
  const who = { uid, name: String(name).slice(0, 60) };
  const s = pay.sticker && rand() < pay.sticker ? rollSticker(rand, stickers) : null;
  const gift = s ? { ...who, sticker: s.id, rarity: s.rarity } : null;
  return {
    beacon: {
      ...b,
      event: {
        ...ev,
        by: [...ev.by, { ...who, stage }],
        ...(gift ? { gifts: [...giftsIn(ev), gift] } : {}),
      },
    },
    result: 'grabbed',
    stage,
    xp: REWARD.grab.xp,
    coins: REWARD.grab.coins + pay.coins,
    gift,
  };
}

/**
 * A colour picked for the fireworks (pure): { beacon, result: 'planted', colour, xp, coins }, or
 * { result: 'none' | 'already' } with no beacon. `spot`: the colour's place in WORKS_COLOURS.
 */
export function applyRocket(b, { uid, name, spot, now }) {
  if (!eventOn(b, now) || b.event.kind !== 'works') return { result: 'none' };
  const c = /^\d$/.test(String(spot)) ? Number(spot) : -1;
  if (!WORKS_COLOURS[c]) return { result: 'none' };
  const ev = b.event;
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const by = [...ev.by, { uid, name: String(name).slice(0, 60), c }];
  return {
    beacon: { ...b, event: { ...ev, by } },
    result: 'planted',
    colour: WORKS_COLOURS[c],
    ...REWARD.rocket,
  };
}

/**
 * A guess at where the cat is (pure): { beacon, result: 'guessed', place, xp, coins }, or
 * { result: 'none' | 'already' } with no beacon. `spot`: the place in CAT_PLACES.
 */
export function applyGuess(b, { uid, name, spot, now }) {
  if (!eventOn(b, now) || b.event.kind !== 'cat') return { result: 'none' };
  const s = /^\d$/.test(String(spot)) ? Number(spot) : -1;
  if (!CAT_PLACES[s]) return { result: 'none' };
  const ev = b.event;
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const by = [...ev.by, { uid, name: String(name).slice(0, 60), s }];
  return {
    beacon: { ...b, event: { ...ev, by } },
    result: 'guessed',
    place: CAT_PLACES[s],
    ...REWARD.cat,
  };
}

/**
 * A guess at whose shadow it is (pure): { beacon, result: 'guessed', pick: the name, xp, coins }, or
 * { result: 'none' | 'already' } with no beacon. `spot`: the name's place among the four.
 */
export function applyShadow(b, { uid, name, spot, now }) {
  if (!eventOn(b, now) || b.event.kind !== 'shadow') return { result: 'none' };
  const ev = b.event;
  const s = /^\d$/.test(String(spot)) ? Number(spot) : -1;
  if (!ev.four[s]) return { result: 'none' };
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const by = [...ev.by, { uid, name: String(name).slice(0, 60), s }];
  return {
    beacon: { ...b, event: { ...ev, by } },
    result: 'guessed',
    pick: ev.four[s].name,
    ...REWARD.shadow,
  };
}

/**
 * A stoke at the frozen sticker (pure): { beacon, result: 'melted' | 'freed', first, melt, xp,
 * coins } (freed: the ice is gone, and one of those who stoked has the sticker, in the event's
 * `gifts`), or { result: 'none' } with no beacon. `rand`: who.
 */
export function applyMelt(b, { uid, name, now, rand = Math.random }) {
  if (!eventOn(b, now) || b.event.kind !== 'frozen') return { result: 'none' };
  const ev = b.event;
  const first = !ev.by.some((x) => x.uid === uid);
  const by = first
    ? [...ev.by, { uid, name: String(name).slice(0, 60), n: 1 }]
    : ev.by.map((x) => (x.uid === uid ? { ...x, n: x.n + 1 } : x));
  const melt = Math.min(100, ev.melt + (first ? MELT_FIRST : MELT_AGAIN));
  const freed = melt >= 100;
  const who = freed && by[Math.min(by.length - 1, Math.floor(rand() * by.length))];
  const { sticker, rarity } = ev;
  const gifts = freed ? { gifts: [{ uid: who.uid, name: who.name, sticker, rarity }] } : {};
  return {
    beacon: { ...b, event: { ...ev, by, melt, ...(freed ? { end: now } : {}), ...gifts } },
    result: freed ? 'freed' : 'melted',
    first,
    melt,
    xp: first ? REWARD.frozen.xp : 0,
    coins: freed ? FROZEN_PAY.coins : 0,
  };
}

/**
 * A cracker pulled by its holder (`a`) and `b` (null: the villager, at the end) (pure): the event
 * after it. `rand`: whose half is the bigger, whether it has a sticker in it, then which.
 */
function pulled(ev, b, { now, rand, stickers }) {
  const a = ev.holder;
  const big = rand() < 0.5 ? 0 : 1;
  const won = [a, b][big];
  const s = won && rand() < CRACKER_PAY.big.sticker ? rollSticker(rand, stickers) : null;
  const gift = s ? { ...won, sticker: s.id, rarity: s.rarity } : null;
  return {
    ...ev,
    holder: null,
    pulls: [...ev.pulls, { at: now, a, b, big, ...(gift ? { gift } : {}) }],
    ...(gift ? { gifts: [...giftsIn(ev), gift] } : {}),
  };
}

/**
 * A cracker's end taken (pure): { beacon, result: 'held' } (this player holds one out now), or
 * { beacon, result: 'pulled', big, xp, coins, gift } (they pulled the one held out: their half, and
 * the sticker in it if it was theirs), or { result: 'none' | 'holding' | 'already' } with no beacon.
 */
export function applyCracker(b, { uid, name, now, rand = Math.random, stickers = STICKERS }) {
  if (!eventOn(b, now) || b.event.kind !== 'cracker') return { result: 'none' };
  const ev = b.event;
  if (ev.holder?.uid === uid) return { result: 'holding' };
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const who = { uid, name: String(name).slice(0, 60) };
  const by = [...ev.by, who];
  if (!ev.holder) return { beacon: { ...b, event: { ...ev, by, holder: who } }, result: 'held' };
  const event = pulled({ ...ev, by }, who, { now, rand, stickers });
  const last = event.pulls.at(-1);
  const big = last.big === 1;
  return {
    beacon: { ...b, event },
    result: 'pulled',
    big,
    xp: REWARD.cracker.xp,
    coins: CRACKER_PAY[big ? 'big' : 'small'].coins,
    gift: (big && last.gift) || null,
  };
}

/** The crackers over (pure): marked settled, whoever still held one out having pulled it with a villager. */
export function overCrackers(b, now, { rand = Math.random, stickers = STICKERS } = {}) {
  const ev = b.event;
  const event = ev.holder ? pulled(ev, null, { now, rand, stickers }) : ev;
  return { ...b, event: { ...event, settled: true } };
}

/**
 * A gift put in the pile, `spot` its wrapping (pure): { beacon, result: 'wrapped', wrap, xp, coins },
 * or { result: 'none' | 'already' } with no beacon. Its price is `swap`'s to take.
 */
export function applySwap(b, { uid, name, spot, now }) {
  const w = Number(spot);
  if (!eventOn(b, now) || b.event.kind !== 'swap' || !SWAP_WRAPS[w]) return { result: 'none' };
  const ev = b.event;
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const by = [...ev.by, { uid, name: String(name).slice(0, 60), w }];
  return { beacon: { ...b, event: { ...ev, by } }, result: 'wrapped', wrap: w, ...REWARD.swap };
}

/**
 * The gifts opened (pure): the event settled, with who has whose. They stand in a circle in a random
 * order and each has the next one's gift, so nobody has their own; someone alone, the merchant's.
 */
export function overSwap(b, now, { rand = Math.random, stickers = STICKERS } = {}) {
  const ev = b.event;
  const pick = (n) => Math.min(n - 1, Math.floor(rand() * n));
  const ring = [...ev.by];
  for (let i = ring.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [ring[i], ring[j]] = [ring[j], ring[i]];
  }
  const who = ({ uid, name }) => ({ uid, name });
  const [least, most] = SWAP_COINS;
  const swaps = ring.map((x, i) => {
    const from = ring.length > 1 ? ring[(i + 1) % ring.length] : null;
    return {
      to: who(x),
      from: from && who(from),
      w: from ? from.w : pick(SWAP_WRAPS.length),
      coins: least + pick(most - least + 1),
    };
  });
  const s = ring.length >= SWAP_STICKER_AT ? rollSticker(rand, stickers) : null;
  const gifts = s ? [{ ...swaps[pick(swaps.length)].to, sticker: s.id, rarity: s.rarity }] : [];
  // (before its time, as the fire went out: over now, so a relight doesn't bring it back)
  const early = now < ev.until ? { end: now } : {};
  return { ...b, event: { ...ev, ...early, swaps, gifts, settled: true } };
}

/** A stoke's beacon, about to be saved, with what it melts: applyMelt's, or null (no ice). */
export function meltIce(b, { uid, name, via, now, rand }) {
  const out = applyMelt(b, { uid, name, now, rand });
  return out.beacon ? joined(out, uid, via) : null;
}

/**
 * What a saved stoke melted, paid (`out`: meltIce's): the stoker's own, and once the ice is gone
 * everyone's coins and the sticker. Returns it without the beacon, with giveGifts' answer.
 */
export async function payMelt(out, { uid, now, env }) {
  const { beacon, ...rest } = out;
  const { by } = beacon.event;
  const cmds = [
    ...(out.xp ? [['HINCRBY', playerKey(uid, env), 'xp', out.xp]] : []),
    ...(out.coins ? by.map((x) => ['HINCRBY', playerKey(x.uid, env), 'coins', out.coins]) : []),
  ];
  if (cmds.length) await store(cmds, { env });
  if (!out.coins) return rest;
  const more = { item: 'frozen', times: by.length, now, env };
  await noteEarned('event', by.length * out.coins, more);
  return { ...rest, ...(await giveGifts(beacon.event, uid, env, now)) };
}

/**
 * Gold taken from under the dragon (pure): { beacon, result: 'took', coins, xp, gift } (gift: as
 * a wish's), { beacon, result: 'woke' } (nothing for them, and it's over), { beacon, result:
 * 'rode' } (`rider`: this player is Kek; the dragon is gone, and the gold is everyone's), or
 * since that { beacon, result: 'handful', coins, xp }; or { result: 'none' | 'already' } with no
 * beacon. `rand`: whether it wakes, whether a sticker comes with it, then which.
 */
export function applyHoard(
  b,
  { uid, name, rider = false, now, rand = Math.random, stickers = STICKERS },
) {
  if (!eventOn(b, now) || b.event.kind !== 'dragon') return { result: 'none' };
  const ev = b.event;
  const who = { uid, name: String(name).slice(0, 60) };
  const { xp } = REWARD.hoard;
  if (ev.rode) {
    if (ev.safe.some((x) => x.uid === uid)) return { result: 'already' };
    const event = { ...ev, safe: [...ev.safe, who] };
    return { beacon: { ...b, event }, result: 'handful', coins: DRAGON_HANDFUL, xp };
  }
  if (rider) {
    const until = Math.max(ev.until, now + RIDE_MS);
    const event = { ...ev, until, rode: { name: who.name, at: now }, safe: [] };
    return { beacon: { ...b, event }, result: 'rode' };
  }
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const stage = dragonStage(ev.by.length);
  if (rand() < DRAGON_WAKES[stage])
    return { beacon: { ...b, event: { ...ev, end: now, woke: who } }, result: 'woke' };
  const coins = dragonPay(ev.by.length);
  const s = stage === 2 && rand() < DRAGON_STICKER ? rollSticker(rand, stickers) : null;
  const gift = s ? { ...who, sticker: s.id, rarity: s.rarity } : null;
  const event = {
    ...ev,
    by: [...ev.by, { ...who, n: coins }],
    ...(gift ? { gifts: [...giftsIn(ev), gift] } : {}),
  };
  return { beacon: { ...b, event }, result: 'took', coins, xp, gift };
}

/**
 * A snowball thrown at an imp (pure): { beacon, result: 'snowed' | 'routed' | 'cleared', left (this
 * player's snowballs), first (their first), sent (imps sent off) } (snowed: hit; routed: sent off), cleared: that was the last
 * imp, so the fight is won and settled; or { result: 'none' | 'spent' | 'away' } with no beacon
 * (away: that imp has gone already, which costs no snowball). `spot`: its place in IMPS_COLOURS.
 */
export function applySnowball(
  b,
  { uid, name, spot, now, rand = Math.random, stickers = STICKERS },
) {
  if (!eventOn(b, now) || b.event.kind !== 'imps') return { result: 'none' };
  const c = /^\d$/.test(String(spot)) ? Number(spot) : -1;
  if (!IMPS_COLOURS[c]) return { result: 'none' };
  const ev = b.event;
  const left = ballsLeft(ev, uid);
  if (left < 1) return { result: 'spent' };
  if (ev.gone[c]) return { result: 'away' };
  const first = left === IMPS_BALLS;
  const by = first
    ? [...ev.by, { uid, name: String(name).slice(0, 60), n: 1 }]
    : ev.by.map((x) => (x.uid === uid ? { ...x, n: x.n + 1 } : x));
  const hits = ev.hits.map((n, i) => n + (i === c ? 1 : 0));
  const off = hits[c] >= impsNeed(by.length);
  const gone = ev.gone.map((g, i) => g || (i === c && off));
  const sent = gone.filter(Boolean).length;
  const event = { ...ev, by, hits, gone };
  const out = { left: left - 1, first, sent };
  if (sent < gone.length)
    return { ...out, beacon: { ...b, event }, result: off ? 'routed' : 'snowed' };
  const beacon = overImps({ ...b, event: { ...event, end: now } }, now, { rand, stickers });
  return { ...out, beacon, result: 'cleared' };
}

/**
 * The snowball fight over (pure): the beacon marked settled, the oil the leftovers' snowballs
 * cost it taken, and, when none was left, the stickers those who threw found.
 */
export function overImps(b, now, { rand = Math.random, stickers = STICKERS } = {}) {
  const ev = b.event;
  const left = ev.gone.filter((g) => !g).length;
  const fuel = fuelAt(b, now);
  const oil = Math.max(0, Math.min(left * IMPS_OIL, fuel - IMPS_KEEP));
  const gifts = [];
  for (const who of left ? [] : ev.by) {
    if (!(rand() < IMPS_STICKER)) continue;
    const s = rollSticker(rand, stickers);
    gifts.push({ uid: who.uid, name: who.name, sticker: s.id, rarity: s.rarity });
  }
  return {
    ...b,
    ...(oil > 0 ? { fuel: fuel - oil, at: now } : {}),
    event: { ...ev, settled: true, oil: Math.round(oil), gifts },
  };
}

/** How many presses a player has left: one, and a second once enough different players pressed. */
export function torchLeft(ev, uid) {
  const presses = ev?.presses || [];
  const all = new Set(presses.map((x) => x.uid)).size >= TORCH_AGAIN ? 2 : 1;
  return Math.max(0, all - presses.filter((x) => x.uid === uid).length);
}

/**
 * Whether the beacon's event is running now (not solved, not run out, the fire still lit: the
 * caravan stays at a cold beacon).
 */
export function eventOn(b, now) {
  const ev = b?.event;
  return Boolean(ev && !ev.end && now < ev.until && (ev.kind === 'caravan' || fuelAt(b, now) > 0));
}

/** Whether damp wood halves the stokes now (api/_lantern.js applyStoke). */
export const dampOn = (b, now) => b?.event?.kind === 'damp' && eventOn(b, now);

/**
 * A caravan that left unpaid with coins still to give back, fireworks whose favourite's pickers
 * are still to be paid, or a guess (GUESSED) or a snowball fight still to be told and paid (waiting at a cold fire
 * too, so nothing takes their place).
 */
export const unsettled = (b, now) => {
  const ev = b?.event;
  if (ev?.kind === 'works') return Boolean(ev.by.length && !ev.settled && !eventOn(b, now));
  // (gifts put in are opened as soon as the fire is out: they were paid for)
  if (ev?.kind === 'swap')
    return !ev.settled && !eventOn(b, now) && (ev.by.length > 0 || now >= ev.until);
  if (['imps', 'cracker', ...GUESSED].includes(ev?.kind)) return !ev.settled && !eventOn(b, now);
  return Boolean(
    ev?.kind === 'caravan' && !ev.end && !ev.refunded && ev.paid?.length && !eventOn(b, now),
  );
};

/**
 * The solved event's gifts (pure): { gifts: [{ uid, name, sticker, rarity }] }, each helper in
 * `from` ({ uid, name, n }: n their part of the work, 1 if not given; a player's parts added up)
 * rolling once with giftChance of their share. `rand`: each chance, then each sticker.
 */
export function giftsOf(from, { rand = Math.random, stickers = STICKERS } = {}) {
  const people = new Map();
  for (const x of from) {
    const had = people.get(x.uid);
    const n = Number(x.n ?? 1) || 0;
    people.set(x.uid, { uid: x.uid, name: had?.name || x.name, n: (had?.n || 0) + n });
  }
  const total = [...people.values()].reduce((t, x) => t + x.n, 0);
  const gifts = [];
  for (const who of people.values()) {
    if (!(rand() < giftChance(total > 0 ? who.n / total : 0))) continue;
    const s = rollSticker(rand, stickers);
    gifts.push({ uid: who.uid, name: who.name, sticker: s.id, rarity: s.rarity });
  }
  return { gifts };
}

/** An event's gifts, old ones (a single `gift`, before 2026-12-19) too. */
const giftsIn = (ev) => ev?.gifts || (ev?.gift ? [ev.gift] : []);

/** When the last event ended (solved, run out, or 0 if none). */
const endedAt = (ev) => (ev ? Math.min(ev.end ?? ev.until, ev.until) : 0);

/**
 * A running event after the fire went cold and was relit (pure; 2026-12-24). A gale's drain was
 * set from the level it began at and kept after a relight, so a level-30 fire relit at level 1
 * went cold again in two minutes: one player could relight six times in a gale, each rewarded.
 * It now follows the relit fire's own burn. A thief's haul counts from the relight: what it
 * took before went out with the fire.
 */
export function relitEvent(ev, b, now) {
  if (!ev || ev.end || !ev.drain) return ev;
  if (ev.kind === 'gale') return { ...ev, drain: GALE_EXTRA * burnOf(b) };
  if (ev.kind === 'thief') return { ...ev, from: now };
  return ev;
}

/** A new event of this kind on the beacon (pure). `rand`: the thief's barrel, the torches'
 * start, when the marshmallow burns, the sticker in the ice. `stickers`: with today's rarities. */
export function startEvent(
  b,
  kind,
  { now, rand = Math.random, stickers = STICKERS, shadows = STICKERS },
) {
  const base = { kind, at: now };
  if (kind === 'chest') {
    const code = Array.from({ length: CHEST_DIALS }, () =>
      Math.min(CHEST_SYMBOLS - 1, Math.floor(rand() * CHEST_SYMBOLS)),
    );
    return { ...base, until: now + CHEST_MS, code, tries: [] };
  }
  if (kind === 'torches') {
    const lit =
      TORCH_STARTS[Math.min(TORCH_STARTS.length - 1, Math.floor(rand() * TORCH_STARTS.length))];
    return { ...base, until: now + TORCH_MS, lit, presses: [] };
  }
  if (kind === 'gale') {
    return {
      ...base,
      until: now + GALE_MS,
      drain: GALE_EXTRA * burnOf(b),
      need: GALE_NEED,
      by: [],
    };
  }
  if (kind === 'caravan') {
    return { ...base, until: now + CARAVAN_MS, need: CARAVAN_COST, paid: [] };
  }
  if (kind === 'star') return { ...base, until: now + STAR_MS, by: [] };
  if (kind === 'works') return { ...base, until: now + WORKS_MS, by: [] };
  if (kind === 'dragon') return { ...base, until: now + DRAGON_MS, by: [] };
  if (kind === 'cat') {
    const home = Math.floor(rand() * CAT_PLACES.length);
    return { ...base, until: now + CAT_MS, home, peeks: catPeeks(home, rand), by: [] };
  }
  if (kind === 'shadow') {
    const { four, home } = pickShadow({ rand, stickers: shadows });
    return { ...base, until: now + SHADOW_MS, four, home, code: shadeCode(four[home].id), by: [] };
  }
  if (kind === 'frozen') {
    // (one with a picture, to be seen in there)
    const { id, rarity } = rollSticker(
      rand,
      stickers.filter((s) => s.image !== false),
    );
    return { ...base, until: now + FROZEN_MS, sticker: id, rarity, melt: 0, by: [] };
  }
  if (kind === 'cracker')
    return { ...base, until: now + CRACKER_MS, by: [], holder: null, pulls: [] };
  if (kind === 'swap') return { ...base, until: now + SWAP_MS, by: [] };
  if (kind === 'imps') {
    const each = (v) => IMPS_COLOURS.map(() => v);
    return { ...base, until: now + IMPS_MS, by: [], hits: each(0), gone: each(false) };
  }
  if (kind === 'mallow') {
    const within = ([from, to]) => Math.round(from + rand() * (to - from));
    const golden = MALLOW_WARM + within(MALLOW_GOLDEN);
    const brown = golden + within(MALLOW_BROWN);
    const burns = within([golden + MALLOW_BURNS[0], brown + MALLOW_BURNS[1]]);
    return { ...base, until: now + burns, turns: [0, golden, brown], by: [] };
  }
  if (kind === 'damp') return { ...base, until: now + DAMP_MS, need: DAMP_NEED, by: [] };
  return {
    ...base,
    until: now + THIEF_MS,
    drain: THIEF_DRAIN / MIN,
    spot: Math.min(THIEF_SPOTS - 1, Math.floor(rand() * THIEF_SPOTS)),
    searched: [],
  };
}

/**
 * A cold beacon as it went, without the event whose drain put it out (pure): the same moment
 * of going cold, kept when that event is replaced by a caravan (else the oil counted without
 * the drain could show it lit again).
 */
function coldAs(b) {
  const went = whenCold(b);
  if (!went || !b.event?.drain) return b;
  return { ...b, fuel: 1, at: went - 1 / burnOf(b) };
}

/**
 * How many rescues count against the next one's price (pure), for a lost fire of this level: 0
 * after one that went unpaid, or once the fire has gained a level since the last one paid
 * (owner, 2026-12-26; never at the top level, so that one stays the hardest to keep); else
 * those paid, less one for every RESCUE_EASE_MS since.
 */
export function rescueStep(b, now, level) {
  const paidAt = Number(b?.rescueAt) || 0;
  // (`offered` is when that fire went out: later than the last payment, nobody paid for it)
  if (!paidAt || (Number(b.offered) || 0) > paidAt) return 0;
  if (level > (Number(b.rescueLevel) || 0)) return 0;
  return Math.max(0, (Number(b.rescues) || 0) - Math.floor((now - paidAt) / RESCUE_EASE_MS));
}

/**
 * The fire a rescue caravan is owed for now (pure): { kept, went }, or null. A cold one that
 * had reached RESCUE_MIN_LEVEL and has had none yet; or one lost to a plain relight since the
 * last check (`fell`).
 */
export function rescueDue(b, now) {
  if (fuelAt(b, now) > 0) return b.fell || null;
  const lost = lostFire(b);
  return lost.fell || null;
}

/** The beacon with a rescue caravan for that fire (pure). */
function withRescue(b, { kept, went, sid }, now) {
  const step = rescueStep(b, now, levelFor(kept));
  const need = rescueCost(levelFor(kept), step);
  const { fell: _fell, ...rest } = fuelAt(b, now) > 0 ? b : coldAs(b);
  return {
    ...rest,
    offered: went,
    event: {
      kind: 'caravan',
      at: now,
      until: now + RESCUE_MS,
      need,
      chip: chipFor(need),
      paid: [],
      rescue: true,
      step,
      kept,
      sid,
      skip: [],
    },
  };
}

/**
 * The 5-minute check's roll (pure, for `wildDrop`'s `also`): the beacon with a new event, or
 * null. With none running (nor a caravan's coins still to give back): a rescue caravan if one
 * is owed (no dice, no EVENT_GAP); else, while lit and EVENT_GAP since the last, one by
 * chance. `rand`: chance, (group, if several,) kind, barrel. `groups`: the kinds that may come,
 * a list per group (`groupsFor`, api/_lantern_pool.js): each group is as likely as the next, then
 * each event in it (owner, 2026-12-29: "evenly split the dice roll between active categories").
 */
export function rollEvent(b, { now, rand = Math.random, groups = [STARTS_ON], stickers }) {
  if (eventOn(b, now) || unsettled(b, now)) return null;
  const due = rescueDue(b, now);
  if (due) return withRescue(b, due, now);
  if (!(fuelAt(b, now) > 0)) return null;
  // (a caravan sent away: no wait, that's what sending it away is for)
  if (b.event && !b.event.skipped && now - endedAt(b.event) < EVENT_GAP) return null;
  if (!groups.length || !(rand() < EVENT_CHANCE)) return null;
  const pick = (list) => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  const kind = pick(groups.length > 1 ? pick(groups) : groups[0]);
  return { ...b, event: startEvent(b, kind, { now, rand, stickers }) };
}

/**
 * A shield against the gale (pure): { beacon, result: 'shielded' | 'calmed', have, need } (calmed:
 * this one was the last needed), or { result: 'none' | 'already' } with no beacon.
 */
export function applyShield(
  b,
  { uid, name, now, kind = 'gale', rand = Math.random, stickers = STICKERS },
) {
  if (!eventOn(b, now) || b.event.kind !== kind) return { result: 'none' };
  const ev = b.event;
  if (ev.by.some((x) => x.uid === uid)) return { result: 'already' };
  const by = [...ev.by, { uid, name: String(name).slice(0, 60) }];
  const calmed = by.length >= ev.need;
  return {
    beacon: {
      ...b,
      event: { ...ev, by, ...(calmed ? { end: now, ...giftsOf(by, { rand, stickers }) } : {}) },
    },
    result: calmed ? 'calmed' : 'shielded',
    have: by.length,
    need: ev.need,
  };
}

/**
 * A torch pressed (pure): { beacon, result: 'pressed', lit (how many burn) } or { beacon,
 * result: 'lit', fuel } (all of them: TORCH_OIL goes in), or { result: 'none' | 'spent' } (no
 * event or no such torch; this player has no press left) with no beacon.
 */
export function applyTorch(b, { uid, name, spot, now, rand = Math.random, stickers = STICKERS }) {
  if (!eventOn(b, now) || b.event.kind !== 'torches') return { result: 'none' };
  const ev = b.event;
  const n = /^\d+$/.test(String(spot)) && typeof spot !== 'boolean' ? Number(spot) : NaN;
  if (!Number.isInteger(n) || n < 0 || n >= ev.lit.length) return { result: 'none' };
  if (torchLeft(ev, uid) < 1) return { result: 'spent' };
  const lit = pressTorch(ev.lit, n);
  const presses = [...ev.presses, { uid, name: String(name).slice(0, 60), spot: n }];
  if (!lit.every(Boolean)) {
    return {
      beacon: { ...b, event: { ...ev, lit, presses } },
      result: 'pressed',
      lit: lit.filter(Boolean).length,
      need: lit.length,
      ...(ev.trial ? { trial: true } : {}),
    };
  }
  // A Steward's trial: they all burn, and that's all
  if (ev.trial) {
    return {
      beacon: { ...b, event: { ...ev, lit, presses, end: now } },
      result: 'lit',
      fuel: Math.round(fuelAt(b, now)),
      trial: true,
    };
  }
  const fuel = Math.min(100, fuelAt(b, now) + TORCH_OIL);
  return {
    beacon: {
      ...b,
      fuel,
      at: now,
      event: { ...ev, lit, presses, end: now, ...giftsOf(presses, { rand, stickers }) },
    },
    result: 'lit',
    fuel: Math.round(fuel),
  };
}

/**
 * A search for the thief (pure): { beacon, result: 'caught', stolen } (the oil it took comes
 * back) or { beacon, result: 'miss' }, or { result: 'none' | 'already' | 'searched' } (no event;
 * this player searched already; that barrel was searched) with no beacon.
 */
export function applySearch(b, { uid, name, spot, now, rand = Math.random, stickers = STICKERS }) {
  if (!eventOn(b, now) || b.event.kind !== 'thief') return { result: 'none' };
  const ev = b.event;
  // (a number or its digits: `null`, '' and `true` used to count as barrel 0 or 1)
  const n = /^\d+$/.test(String(spot)) && typeof spot !== 'boolean' ? Number(spot) : NaN;
  if (!Number.isInteger(n) || n < 0 || n >= THIEF_SPOTS) return { result: 'none' };
  if (ev.searched.some((x) => x.uid === uid)) return { result: 'already' };
  if (ev.searched.some((x) => x.spot === n)) return { result: 'searched' };
  const searched = [...ev.searched, { uid, name: String(name).slice(0, 60), spot: n }];
  if (n !== ev.spot) return { beacon: { ...b, event: { ...ev, searched } }, result: 'miss' };
  // Caught: the oil it stole goes back in (the beacon measured now, the drain over)
  // (only what it took from a burning fire: not the time it lay cold, nor before a relight)
  const from = ev.from ?? ev.at;
  const until = fuelAt(b, now) > 0 ? now : Math.max(from, whenCold(b) ?? from);
  const stolen = drained(ev, from, until);
  const fuel = Math.min(100, fuelAt(b, now) + stolen);
  return {
    beacon: {
      ...b,
      fuel,
      at: now,
      event: {
        ...ev,
        searched,
        end: now,
        caught: { name: String(name).slice(0, 60), at: now, stolen: Math.round(stolen) },
        // The finder's share is all of it (GIFT_MAX); the others who searched, GIFT_MIN
        ...giftsOf(
          searched.map((x) => ({ ...x, n: x.uid === uid ? 1 : 0 })),
          { rand, stickers },
        ),
      },
    },
    result: 'caught',
    stolen: Math.round(stolen),
  };
}

/** Drying the damp wood by hand (pure): applyShield's answers, 'dried' for the last one. */
export function applyDry(b, { uid, name, now, rand, stickers }) {
  const out = applyShield(b, { uid, name, now, kind: 'damp', rand, stickers });
  return out.result === 'calmed' ? { ...out, result: 'dried' } : out;
}

/**
 * Dry kindling bought for the damp wood (pure, the coins paid already): { beacon, result:
 * 'dried' }, or { result: 'none' } (no damp wood now: the coins go back).
 */
export function applyKindling(b, { uid, name, now, rand = Math.random, stickers = STICKERS }) {
  if (!eventOn(b, now) || b.event.kind !== 'damp') return { result: 'none' };
  const kindling = { name: String(name).slice(0, 60) };
  // The gift: among those who dried it by hand and the buyer
  const gifts = giftsOf([...b.event.by, { uid, ...kindling }], { rand, stickers });
  return { beacon: { ...b, event: { ...b.event, end: now, kindling, ...gifts } }, result: 'dried' };
}

/**
 * Coins chipped in to the caravan (pure, `n` paid already): { beacon, result: 'chipped' |
 * 'bought', used, back, have, need, relit, fuel, level, rescue } (back: coins beyond what it
 * still needed, to give back; bought: this paid it off, the oil is in; rescue: the lost fire's
 * level is back), or { result: 'none', back: n }.
 */
export function applyChip(b, { uid, name, n, now, rand = Math.random, stickers = STICKERS }) {
  // (refunded: the 5-minute check gave everyone's coins back a moment before this chip landed)
  if (!eventOn(b, now) || b.event.kind !== 'caravan' || b.event.refunded)
    return { result: 'none', back: n };
  const ev = b.event;
  const had = ev.paid.reduce((t, x) => t + x.n, 0);
  const used = Math.max(0, Math.min(n, ev.need - had));
  if (!used) return { result: 'none', back: n };
  const paid = [...ev.paid, { uid, name: String(name).slice(0, 60), n: used }];
  const have = had + used;
  const out = { result: 'chipped', used, back: n - used, have, need: ev.need };
  if (have < ev.need) return { ...out, beacon: { ...b, event: { ...ev, paid } } };
  // Paid off: the barrel goes in, and a cold beacon is lit with it
  const before = fuelAt(b, now);
  const relit = before <= 0;
  const fuel = relit ? CARAVAN_OIL : Math.min(100, before + CARAVAN_OIL);
  const event = { ...ev, paid, end: now, ...giftsOf(paid, { rand, stickers }) };
  let beacon;
  if (ev.rescue) {
    // The rescue: the lost fire's streak again, whoever relit it meanwhile (a streak begun
    // since is never shortened), and the next one dearer
    const kept = Math.max(0, Number(ev.kept) || 0);
    const litSince = Math.min(now - kept, relit ? now : b.litSince || now);
    const { fell: _fell, ...rest } = b;
    // The milestones too: the lost streak's number with its hours, else the fire's own
    const back = litSince === now - kept && ev.sid;
    const streak = back ? { sid: ev.sid } : relit ? newStreak(b, now) : {};
    beacon = {
      ...rest,
      fuel,
      at: now,
      litSince,
      ...streak,
      level: levelFor(now - litSince),
      best: Math.max(bestLevel(b, now), levelFor(now - litSince)),
      bestFor: Math.max(bestLit(b, now), now - litSince),
      rescues: (Number(ev.step) || 0) + 1,
      rescueAt: now,
      rescueLevel: levelFor(kept),
      event,
    };
  } else {
    // The everyday caravan at a beacon that went cold while it waited: a plain relight, at
    // level 1 (was: its level kept, for 60 coins; the rescue caravan's now, and it follows)
    beacon = {
      ...b,
      fuel,
      at: now,
      ...(relit
        ? {
            litSince: now,
            level: 1,
            best: bestLevel(b, now),
            bestFor: bestLit(b, now),
            ...lostFire(b),
            ...newStreak(b, now),
          }
        : {}),
      event,
    };
  }
  return {
    ...out,
    beacon,
    result: 'bought',
    relit,
    fuel: Math.round(fuel),
    level: levelFor(now - beacon.litSince),
    ...(ev.rescue ? { rescue: true } : {}),
  };
}

/**
 * A press to send the caravan away (pure; either kind): { beacon, result: 'skipped' | 'sent',
 * have, need } (sent: this one was the last needed; it leaves now, as if its time ran out), or
 * { result: 'none' | 'already' } with no beacon. Never a reward nor a sticker (owner,
 * 2026-12-26): nothing is rolled here, and a caravan that left has no gifts.
 */
export function applySkip(b, { uid, name, now }) {
  const ev = b?.event;
  if (!eventOn(b, now) || ev.kind !== 'caravan' || ev.refunded) return { result: 'none' };
  const skip = ev.skip || [];
  if (skip.some((x) => x.uid === uid)) return { result: 'already' };
  const by = [...skip, { uid, name: String(name).slice(0, 60) }];
  const sent = by.length >= CARAVAN_SKIP;
  return {
    beacon: { ...b, event: { ...ev, skip: by, ...(sent ? { until: now, skipped: true } : {}) } },
    result: sent ? 'sent' : 'skipped',
    have: by.length,
    need: CARAVAN_SKIP,
  };
}

/** Who has the dragon's gold: [{ name, coins }], a take and a safe handful added up (pure). */
function hoardShares(ev) {
  const all = new Map();
  for (const x of [...ev.by, ...(ev.safe || []).map((s) => ({ ...s, n: DRAGON_HANDFUL }))]) {
    const had = all.get(x.uid);
    all.set(x.uid, { name: had?.name || x.name, coins: (had?.coins || 0) + x.n });
  }
  return [...all.values()];
}

/**
 * The event as the page and the message show it: names only, never IDs or the thief's barrel.
 * { kind, on, until, need, have, names, mine, searched: [spots], mySearch, result, caught } —
 * or null when there's none, it ended more than TOLD_MS ago, or it waits at a cold fire: a
 * relight before its time is up carries it on, so it isn't over yet (2026-12-27: it was told as
 * failed at once, and its real ending never was).
 */
export function eventView(b, uid, now) {
  const ev = b?.event;
  if (!ev || !EVENT_KINDS.includes(ev.kind)) return null;
  const on = eventOn(b, now);
  if (!on && (now < endedAt(ev) || now - endedAt(ev) > TOLD_MS)) return null;
  const view = {
    kind: ev.kind,
    on,
    at: ev.at,
    until: ev.until,
    // How it ended: solved, or its time ran out
    result: on ? null : ev.end ? 'solved' : 'failed',
    // When it ended (the page tells a fresh ending once, as a notice)
    ended: on ? null : endedAt(ev),
    // The stickers helpers found (names only)
    gifts: giftsIn(ev).map((g) => ({
      name: g.name,
      sticker: g.sticker,
      rarity: g.rarity,
      mine: Boolean(uid) && g.uid === uid,
    })),
  };
  if (ev.kind === 'gale') {
    Object.assign(view, {
      need: ev.need,
      have: ev.by.length,
      names: ev.by.map((x) => x.name),
      mine: Boolean(uid) && ev.by.some((x) => x.uid === uid),
    });
  } else if (ev.kind === 'star') {
    const have = ev.by.length;
    Object.assign(view, {
      // Nothing to solve: it went well if anyone wished
      result: on ? null : have ? 'solved' : 'failed',
      have,
      mine: Boolean(uid) && ev.by.some((x) => x.uid === uid),
      // (each finder is told at once; everyone else once it's over)
      gifts: on ? [] : view.gifts,
    });
  } else if (ev.kind === 'mallow') {
    const have = ev.by.length;
    const got = uid ? ev.by.find((x) => x.uid === uid) : null;
    Object.assign(view, {
      // When it burns is a secret until it does: only the latest it could be is told
      until: on ? ev.at + MALLOW_LATEST : ev.until,
      result: on ? null : have ? 'solved' : 'failed',
      have,
      // When it starts toasting and when each stage begins (the page browns it by them, with no
      // timer shown), and what a grab in each brings
      warm: ev.at + MALLOW_WARM,
      turns: ev.turns.map((ms) => ev.at + ms),
      stage: mallowStage(ev, now),
      pays: MALLOW_PAYS.map((p) => ({ coins: p.coins, sticker: Boolean(p.sticker) })),
      // The stage this player grabbed theirs at, counted from 1 (0: not yet)
      mine: got ? got.stage + 1 : 0,
      // Who grabbed at each stage, once it's over
      grabs: on
        ? []
        : MALLOW_PAYS.map((_, i) => ev.by.filter((x) => x.stage === i).map((x) => x.name)),
      burning: !on && now - ev.until < BURNING_MS && fuelAt(b, now) > 0,
      gifts: on ? [] : view.gifts,
    });
  } else if (ev.kind === 'works') {
    const { counts, faves } = worksCount(ev);
    const got = uid ? ev.by.find((x) => x.uid === uid) : null;
    Object.assign(view, {
      result: on ? null : ev.by.length ? 'solved' : 'failed',
      have: ev.by.length,
      colours: WORKS_COLOURS,
      counts,
      // The rockets in the snow, in the order they were put there (each a colour's place)
      rockets: ev.by.slice(0, WORKS_ROCKETS).map((x) => x.c),
      // The colour this player picked, counted from 1 (0: not yet)
      mine: got ? got.c + 1 : 0,
      bonus: WORKS_BONUS.coins,
      // Once they've flown: the favourites, and who picked them
      faves: on ? [] : faves,
      names: on ? [] : ev.by.filter((x) => faves.includes(x.c)).map((x) => x.name),
      flying: !on && ev.by.length > 0 && now - ev.until < WORKS_SHOW_MS,
    });
  } else if (ev.kind === 'cat') {
    const got = uid ? ev.by.find((x) => x.uid === uid) : null;
    const right = wonBy(ev);
    Object.assign(view, {
      result: on ? null : right.length ? 'solved' : 'failed',
      have: ev.by.length,
      places: CAT_PLACES,
      peeks: ev.peeks,
      // Where its tail was last seen: Discord's picture
      seen: catSeen(ev, now),
      // The place this player guessed, counted from 1 (0: not yet)
      mine: got ? got.s + 1 : 0,
      bonus: CAT_BONUS.coins,
      // Once it's out: where it was, and who guessed right
      home: on ? null : ev.home,
      names: on ? [] : right.map((x) => x.name),
      out: !on && now - endedAt(ev) < CAT_SHOW_MS,
    });
  } else if (ev.kind === 'shadow') {
    const got = uid ? ev.by.find((x) => x.uid === uid) : null;
    const right = wonBy(ev);
    Object.assign(view, {
      result: on ? null : right.length ? 'solved' : 'failed',
      have: ev.by.length,
      choices: ev.four.map((x) => x.name),
      // The outline's picture, whose name tells nothing (api/_lantern_shade.js)
      code: ev.code,
      // The name this player guessed, counted from 1 (0: not yet)
      mine: got ? got.s + 1 : 0,
      bonus: CAT_BONUS.coins,
      // Once its time is up: whose it was, and who guessed right
      home: on ? null : ev.home,
      sticker: on ? null : ev.four[ev.home].id,
      names: on ? [] : right.map((x) => x.name),
      out: !on && now - endedAt(ev) < CAT_SHOW_MS,
    });
  } else if (ev.kind === 'frozen') {
    Object.assign(view, {
      have: ev.by.length,
      // How much of the ice is gone (%), and the sticker in it: seen better and better
      melt: ev.melt,
      sticker: ev.sticker,
      names: ev.by.map((x) => x.name),
      mine: Boolean(uid) && ev.by.some((x) => x.uid === uid),
      coins: FROZEN_PAY.coins,
      out: Boolean(ev.end) && now - ev.end < CAT_SHOW_MS,
    });
  } else if (ev.kind === 'cracker') {
    const last = ev.pulls.at(-1);
    const crowned = ev.pulls.map((p) => [p.a, p.b][p.big]?.name || null);
    const own = uid && ev.pulls.find((p) => p.a.uid === uid || p.b?.uid === uid);
    const big = own && [own.a, own.b][own.big]?.uid === uid;
    Object.assign(view, {
      // Nothing to solve: it went well if any was pulled
      result: on ? null : last ? 'solved' : 'failed',
      have: ev.by.length,
      // Who holds one out now (their name), how many have been pulled, and the last: who held it,
      // who pulled it (null: the villager) and which of them has the bigger half
      holder: ev.holder?.name || null,
      pulled: ev.pulls.length,
      last: last ? { names: [last.a.name, last.b?.name || null], big: last.big } : null,
      // Who wears a crown, by cracker (null: the villager has it)
      crowns: crowned,
      names: on ? [] : crowned.filter(Boolean),
      coins: CRACKER_PAY.big.coins,
      // This player: 0 not yet, 1 holding one out, 2 theirs is pulled, and what they got
      mine: !uid ? 0 : ev.holder?.uid === uid ? 1 : own ? 2 : 0,
      got: own
        ? {
            big,
            coins: CRACKER_PAY[big ? 'big' : 'small'].coins,
            xp: REWARD.cracker.xp,
            villager: !own.b,
            sticker: (big && own.gift?.sticker) || null,
          }
        : null,
      // (each finder is told at once; everyone else once it's over)
      gifts: on ? [] : view.gifts,
    });
  } else if (ev.kind === 'swap') {
    const swaps = ev.swaps || [];
    const own = uid && swaps.find((x) => x.to.uid === uid);
    Object.assign(view, {
      // Nothing to solve: it went well if anyone put a gift in
      result: on ? null : ev.by.length ? 'solved' : 'failed',
      have: ev.by.length,
      cost: SWAP_COST,
      wraps: SWAP_WRAPS,
      // The gifts in the pile, in the order they were put there (each a wrapping's place)
      pile: ev.by.map((x) => x.w),
      // The wrapping this player chose, counted from 1 (0: none yet)
      mine: uid ? (ev.by.find((x) => x.uid === uid)?.w ?? -1) + 1 : 0,
      // Once they're open: who has whose (from null: the merchant's), and this player's own
      opened: swaps.map((x) => ({
        name: x.to.name,
        from: x.from?.name || null,
        w: x.w,
        coins: x.coins,
      })),
      got: own ? { from: own.from?.name || null, w: own.w, coins: own.coins } : null,
    });
  } else if (ev.kind === 'imps') {
    const need = impsNeed(ev.by.length);
    const sent = ev.gone.filter(Boolean).length;
    Object.assign(view, {
      // It went well if anyone was sent off
      result: on ? null : sent ? 'solved' : 'failed',
      have: ev.by.length,
      colours: IMPS_COLOURS,
      // Each one's hits so far, the hits still needed (0: sent off), and this player's snowballs
      hits: ev.hits,
      need: ev.gone.map((g, i) => (g ? 0 : Math.max(1, need - ev.hits[i]))),
      left: uid ? ballsLeft(ev, uid) : IMPS_BALLS,
      balls: IMPS_BALLS,
      sent,
      coins: sent * IMPS_PAY.coins,
      // Once it's over: who threw, and the oil the ones left cost the fire
      names: on ? [] : ev.by.map((x) => x.name),
      oil: on ? 0 : (ev.oil ?? 0),
    });
  } else if (ev.kind === 'dragon') {
    const n = ev.by.length;
    const safe = ev.safe || [];
    Object.assign(view, {
      // It went well if anyone has gold from it, unless it woke
      result: on ? null : !ev.woke && n + safe.length ? 'solved' : 'failed',
      have: n,
      stage: dragonStage(n),
      pay: ev.rode ? DRAGON_HANDFUL : dragonPay(n),
      // What this player took (0: nothing yet), and whether they have their safe handful
      mine: uid ? ev.by.find((x) => x.uid === uid)?.n || 0 : 0,
      safe: safe.length,
      mySafe: Boolean(uid) && safe.some((x) => x.uid === uid),
      rode: ev.rode ? { name: ev.rode.name, at: ev.rode.at } : null,
      woke: ev.woke ? { name: ev.woke.name, mine: Boolean(uid) && ev.woke.uid === uid } : null,
      awake: !on && Boolean(ev.woke) && now - endedAt(ev) < AWAKE_MS,
      // Once it's over: who has gold, and how much in all
      takers: on ? [] : hoardShares(ev),
      gifts: on ? [] : view.gifts,
    });
  } else if (ev.kind === 'damp') {
    Object.assign(view, {
      need: ev.need,
      have: ev.by.length,
      names: ev.by.map((x) => x.name),
      mine: Boolean(uid) && ev.by.some((x) => x.uid === uid),
      cost: KINDLING_COST,
      kindling: ev.kindling?.name || null,
    });
  } else if (ev.kind === 'chest') {
    Object.assign(view, {
      // Every try and its answer, for everyone; the code only once it's over
      dials: CHEST_DIALS,
      symbols: CHEST_SYMBOLS,
      tries: ev.tries.map((x) => ({ name: x.name, guess: x.guess, right: x.right })),
      names: [...new Set(ev.tries.map((x) => x.name))],
      left: uid ? chestLeft(ev, uid) : 0,
      again: CHEST_AGAIN,
      coins: CHEST_COINS,
      trial: Boolean(ev.trial),
      code: on ? null : ev.code,
    });
  } else if (ev.kind === 'torches') {
    Object.assign(view, {
      // Nothing is hidden: which burn, how few presses the start took, who has pressed
      lit: ev.lit,
      moves: TORCH_MOVES,
      presses: ev.presses.length,
      names: [...new Set(ev.presses.map((x) => x.name))],
      left: uid ? torchLeft(ev, uid) : 0,
      again: TORCH_AGAIN,
      oil: TORCH_OIL,
      trial: Boolean(ev.trial),
    });
  } else if (ev.kind === 'caravan') {
    // Each payer once, in the order they first chipped in
    const names = [...new Set(ev.paid.map((x) => x.name))];
    Object.assign(view, {
      need: ev.need,
      have: ev.paid.reduce((t, x) => t + x.n, 0),
      chip: ev.chip || CARAVAN_CHIP,
      oil: CARAVAN_OIL,
      names,
      mine: uid ? ev.paid.filter((x) => x.uid === uid).reduce((t, x) => t + x.n, 0) : 0,
      refunded: Boolean(ev.refunded),
      // Who would send it away (each once)
      skip: (ev.skip || []).length,
      skipNeed: CARAVAN_SKIP,
      mySkip: Boolean(uid) && (ev.skip || []).some((x) => x.uid === uid),
      skipped: Boolean(ev.skipped),
      // The rescue caravan: the level it brings back
      ...(ev.rescue ? { rescue: true, level: levelFor(ev.kept) } : {}),
    });
  } else {
    Object.assign(view, {
      spots: THIEF_SPOTS,
      perMinute: THIEF_DRAIN,
      searched: ev.searched.map((x) => x.spot),
      mySearch: Boolean(uid) && ev.searched.some((x) => x.uid === uid),
      caught: ev.caught ? { name: ev.caught.name, stolen: ev.caught.stolen } : null,
    });
  }
  return view;
}

/** Rewards to a player's record: XP, coins (from an event of this `kind`) and their name. Returns their totals. */
async function reward(uid, name, { xp, coins }, env, kind) {
  const k = playerKey(uid, env);
  const [xpTotal, coinsTotal] = await store(
    [
      ['HINCRBY', k, 'xp', xp],
      ['HINCRBY', k, 'coins', coins],
      ['HSET', k, 'name', String(name).slice(0, 60)],
    ],
    { env },
  );
  await noteEarned('event', coins, { item: kind, env });
  return { xp, coins, xpTotal: Number(xpTotal), coinsTotal: Number(coinsTotal) };
}

// Takes ARGV[1] coins from a player (KEYS[1]) if they have them. 1: paid; 0: too few (with
// their coins).
const PAY_SCRIPT = `
local coins = tonumber(redis.call('HGET', KEYS[1], 'coins') or '0')
if coins < tonumber(ARGV[1]) then return {0, coins} end
redis.call('HINCRBY', KEYS[1], 'coins', -tonumber(ARGV[1]))
return {1, coins - tonumber(ARGV[1])}`;

// Takes up to ARGV[1] coins from a player (KEYS[1]): what they have, if less. {taken, left}.
const PAY_UP_TO_SCRIPT = `
local coins = tonumber(redis.call('HGET', KEYS[1], 'coins') or '0')
local n = math.max(0, math.min(coins, tonumber(ARGV[1])))
if n > 0 then redis.call('HINCRBY', KEYS[1], 'coins', -n) end
return {n, coins - n}`;

/** Up to `n` coins paid (owner, 2026-12-26: "give what you have"): { n, coins } (taken, left). */
async function payUpTo(uid, n, env) {
  const [[took, coins]] = await store([['EVAL', PAY_UP_TO_SCRIPT, 1, playerKey(uid, env), n]], {
    env,
  });
  return { n: Number(took) || 0, coins: Number(coins) || 0 };
}

/** Coins paid for an event: { paid, coins } (coins: what they have after, or have if poor). */
async function pay(uid, n, env) {
  const [[ok, coins]] = await store([['EVAL', PAY_SCRIPT, 1, playerKey(uid, env), n]], { env });
  return { paid: Number(ok) === 1, coins: Number(coins) || 0 };
}

/**
 * Everyone's gifts with their IDs, on the solving press's answer for the server's own use (to
 * tell each finder privately in Discord: api/_bot_lantern.js tellWinners). A symbol key, so it
 * travels through the answer's spreads but never into JSON (the page's answer).
 */
export const WINNERS = Symbol('winners');

/**
 * The solved event's gifts into their finders' albums (the event saved with them already, by
 * the one press that solved it): XP as a claim's, counted as stickers. Returns what the presser
 * is told: { gift: their own { name, sticker, rarity, mine, xp, duplicate } or null, gifts:
 * everyone else's { name, sticker, rarity, mine: false }, [WINNERS] }.
 */
async function giveGifts(ev, uid, env, now) {
  const out = { gift: null, gifts: [], [WINNERS]: [] };
  for (const g of giftsIn(ev)) {
    const k = playerKey(g.uid, env);
    const [count] = await store([['HINCRBY', k, `c:${g.sticker}`, 1]], { env });
    const xp = stickerXp(g.rarity, { duplicate: Number(count) > 1 });
    await store(
      [
        ['HINCRBY', k, 'xp', xp],
        ['HSET', k, 'name', g.name],
        ...countCmds(lanternPrefix(env), g.uid, 'stickers', 1, now),
      ],
      { env },
    );
    // A new kind could bring an achievement: told with their next stoke or claim
    if (Number(count) === 1) await queueAchievements(g.uid, { env });
    const one = { name: g.name, sticker: g.sticker, rarity: g.rarity, mine: g.uid === uid };
    out[WINNERS].push({ ...one, uid: g.uid, mine: false, xp, duplicate: Number(count) > 1 });
    if (one.mine) out.gift = { ...one, xp, duplicate: Number(count) > 1 };
    else out.gifts.push(one);
  }
  return out;
}

/** Coins given back (a caravan that left, or a payment that came too late). */
async function payBack(uid, n, env) {
  if (!(n > 0)) return;
  await store([['HINCRBY', playerKey(uid, env), 'coins', n]], { env });
}

/**
 * A player's wish on the shooting star (applyWish), theirs at once: { result: 'none' | 'already' }
 * or { result: 'wished', ...the reward, gift }.
 */
export async function wish({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applyWish(b, { uid, name, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: actOf('wish', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out || { result: 'none' };
  return {
    result: out.result,
    ...(await reward(uid, name, { xp: out.xp, coins: out.coins }, env, out.beacon.event.kind)),
    // (theirs only: the event holds everyone's so far)
    ...(await giveGifts({ gifts: out.gift ? [out.gift] : [] }, uid, env, now)),
  };
}

/**
 * A player's grab at the marshmallow (applyGrab), theirs at once: { result: 'none' | 'already' |
 * 'burnt' } or { result: 'grabbed', stage, ...the reward, gift }.
 */
export async function grab({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applyGrab(b, { uid, name, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: actOf('grab', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out || { result: 'none' };
  return {
    result: out.result,
    stage: out.stage,
    ...(await reward(uid, name, { xp: out.xp, coins: out.coins }, env, out.beacon.event.kind)),
    ...(await giveGifts({ gifts: out.gift ? [out.gift] : [] }, uid, env, now)),
  };
}

/**
 * A player's colour for the fireworks (applyRocket): { result: 'none' | 'already' } or
 * { result: 'planted', colour, ...the reward }.
 */
export async function rocket({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  spot,
  now = Date.now(),
  env = process.env,
}) {
  const out = await changeBeacon(
    (b) => joined(applyRocket(b, { uid, name, spot, now }), uid, via),
    {
      env,
      now,
      act: actOf('rocket', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out || { result: 'none' };
  return {
    result: out.result,
    colour: out.colour,
    ...(await reward(uid, name, { xp: out.xp, coins: out.coins }, env, out.beacon.event.kind)),
  };
}

/**
 * A player's guess at where the cat is (applyGuess): { result: 'none' | 'already' } or
 * { result: 'guessed', place, ...the reward }.
 */
export async function guess({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  spot,
  now = Date.now(),
  env = process.env,
}) {
  const out = await changeBeacon((b) => joined(applyGuess(b, { uid, name, spot, now }), uid, via), {
    env,
    now,
    act: actOf('guess', { name, avatar, uid, tab }),
  });
  if (!out?.beacon) return out || { result: 'none' };
  return {
    result: out.result,
    place: out.place,
    ...(await reward(uid, name, { xp: out.xp, coins: out.coins }, env, out.beacon.event.kind)),
  };
}

/** A player's guess at whose shadow it is (applyShadow): as `guess`, with `pick` for the place. */
export async function shadow({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  spot,
  now = Date.now(),
  env = process.env,
}) {
  const out = await changeBeacon(
    (b) => joined(applyShadow(b, { uid, name, spot, now }), uid, via),
    { env, now, act: actOf('shadow', { name, avatar, uid, tab }) },
  );
  if (!out?.beacon) return out || { result: 'none' };
  return {
    result: out.result,
    pick: out.pick,
    ...(await reward(uid, name, { xp: out.xp, coins: out.coins }, env, out.beacon.event.kind)),
  };
}

/**
 * A player's press at the dragon's gold (applyHoard): { result: 'none' | 'already' | 'woke' |
 * 'rode' } or { result: 'took' | 'handful', ...the reward, gift }.
 */
export async function hoard({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const [stickers, rider] = await Promise.all([
    currentStickers({ env }),
    // (not known just now: they take gold as anyone does)
    readRider({ env }).catch(() => ''),
  ]);
  const out = await changeBeacon(
    (b) =>
      joined(
        applyHoard(b, { uid, name, rider: isRider(rider, uid), now, rand, stickers }),
        uid,
        via,
      ),
    {
      env,
      now,
      act: (o) => actOf(o.result === 'took' ? 'hoard' : o.result, { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out || { result: 'none' };
  const { result } = out;
  if (result === 'woke' || result === 'rode') return { result };
  return {
    result,
    ...(await reward(uid, name, { xp: out.xp, coins: out.coins }, env, out.beacon.event.kind)),
    ...(await giveGifts({ gifts: out.gift ? [out.gift] : [] }, uid, env, now)),
  };
}

/** The two who pulled the last cracker paid, and its sticker given, but for `but`'s XP and coins. */
async function payCracker(ev, { now, env, but = null }) {
  const { a, b, big, gift } = ev.pulls.at(-1);
  for (const [i, who] of [a, b].entries()) {
    if (!who || who.uid === but) continue;
    const { coins } = CRACKER_PAY[i === big ? 'big' : 'small'];
    await reward(who.uid, who.name, { xp: REWARD.cracker.xp, coins }, env, ev.kind);
  }
  return giveGifts({ gifts: gift ? [gift] : [] }, but, env, now);
}

/**
 * A player's end of a cracker (applyCracker): { result: 'none' | 'holding' | 'already' | 'held' } or
 * { result: 'pulled', big, ...the reward, gift } (whoever held it is paid with it).
 */
export async function cracker({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applyCracker(b, { uid, name, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: (o) => actOf(o.result === 'held' ? 'cracker' : 'cracked', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out || { result: 'none' };
  const { event } = out.beacon;
  if (out.result === 'held') return { result: 'held' };
  return {
    result: out.result,
    big: out.big,
    ...(await reward(uid, name, { xp: out.xp, coins: out.coins }, env, event.kind)),
    ...(await payCracker(event, { now, env, but: uid })),
  };
}

/**
 * A player's gift for the pile (applySwap), paid for first: { result: 'poor', coins, cost } |
 * { result: 'none' | 'already' } | { result: 'wrapped', wrap, cost, ...the reward }.
 */
export async function swap({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  spot,
  now = Date.now(),
  env = process.env,
}) {
  // (looked at before anything is paid: a second press costs nothing, even for a moment)
  const { beacon: seen } = await readBeacon({ env });
  const first = applySwap(seen, { uid, name, spot, now });
  if (!first.beacon) return first;
  const paid = await pay(uid, SWAP_COST, env);
  if (!paid.paid) return { result: 'poor', coins: paid.coins, cost: SWAP_COST };
  const out = await changeBeacon((b) => joined(applySwap(b, { uid, name, spot, now }), uid, via), {
    env,
    now,
    act: actOf('swap', { name, avatar, uid, tab }),
  }).catch(async (err) => {
    await payBack(uid, SWAP_COST, env);
    throw err;
  });
  if (!out?.beacon) {
    await payBack(uid, SWAP_COST, env);
    return out || { result: 'none' };
  }
  await noteSpent('event', SWAP_COST, { item: 'swap', now, env });
  return {
    result: out.result,
    wrap: out.wrap,
    cost: SWAP_COST,
    ...(await reward(uid, name, REWARD.swap, env, out.beacon.event.kind)),
  };
}

/** Every opened gift's coins paid, and the sticker given, the event marked settled already. */
async function paySwap(ev, { now, env }) {
  if (ev.swaps.length) {
    await store(
      ev.swaps.map((x) => ['HINCRBY', playerKey(x.to.uid, env), 'coins', x.coins]),
      { env },
    );
    const all = ev.swaps.reduce((t, x) => t + x.coins, 0);
    await noteEarned('event', all, { item: ev.kind, times: ev.swaps.length, now, env });
  }
  await giveGifts(ev, null, env, now);
}

/**
 * A player's snowball (applySnowball): { result: 'none' | 'spent' | 'away' } or { result: 'snowed' |
 * 'routed' | 'cleared', left, sent, ...the reward } (cleared: the whole fight's, with the gifts, as
 * everyone who threw is paid then).
 */
export async function snowball({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  spot,
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applySnowball(b, { uid, name, spot, now, rand, stickers }), uid, via),
    { env, now, act: actOf('snowball', { name, avatar, uid, tab }) },
  );
  if (!out?.beacon) return out || { result: 'none' };
  const { beacon, first, ...rest } = out;
  const got = { xp: first ? REWARD.snowball.xp : 0, coins: 0 };
  if (out.result !== 'cleared')
    return { ...rest, ...(await reward(uid, name, got, env, beacon.event.kind)) };
  got.xp += out.sent * IMPS_PAY.xp;
  got.coins += out.sent * IMPS_PAY.coins;
  const mine = await reward(uid, name, got, env, beacon.event.kind);
  return { ...rest, ...mine, ...(await payImps(beacon.event, { now, env, but: uid })) };
}

/** A player shields the flame from the gale (applyShield), rewarded when it counts. */
export async function shield({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applyShield(b, { uid, name, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: (o) => actOf(o.result === 'calmed' ? 'calmed' : 'shield', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out;
  const { beacon, ...rest } = out;
  return {
    ...rest,
    ...(await reward(uid, name, REWARD.shield, env, beacon.event.kind)),
    ...(rest.result === 'calmed' ? await giveGifts(beacon.event, uid, env, now) : {}),
  };
}

/** A player searches a barrel for the thief (applySearch), rewarded when they find it. */
export async function search({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  spot,
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applySearch(b, { uid, name, spot, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: (o) => actOf(o.result === 'caught' ? 'caught' : 'search', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out;
  const { beacon, ...rest } = out;
  return rest.result === 'caught'
    ? {
        ...rest,
        ...(await reward(uid, name, REWARD.catch, env, beacon.event.kind)),
        ...(await giveGifts(beacon.event, uid, env, now)),
      }
    : rest;
}

/** A player presses a signal torch (applyTorch): rewarded each press, the stickers when all burn. */
export async function torch({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  spot,
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applyTorch(b, { uid, name, spot, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: (o) => actOf(o.result === 'lit' ? 'torchlit' : 'torch', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out;
  const { beacon, ...rest } = out;
  if (rest.trial) return rest; // (a Steward's trial: nothing earned)
  return {
    ...rest,
    ...(await reward(uid, name, REWARD.torch, env, beacon.event.kind)),
    ...(rest.result === 'lit' ? await giveGifts(beacon.event, uid, env, now) : {}),
  };
}

/**
 * A player tries the chest's lock (applyChest): rewarded each try; opened, CHEST_COINS to
 * everyone who tried and the stickers. Nothing in a Steward's trial.
 */
export async function chest({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  guess,
  spot,
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) =>
      joined(applyChest(b, { uid, name, guess: guess ?? spot, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: (o) => actOf(o.result === 'opened' ? 'chestopen' : 'chest', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out;
  const { beacon, ...rest } = out;
  if (rest.trial) return rest;
  const earned = await reward(uid, name, REWARD.chest, env, beacon.event.kind);
  if (rest.result !== 'opened') return { ...rest, ...earned };
  // The chest's coins, to each who tried (the opener too)
  const who = [...new Set(beacon.event.tries.map((x) => x.uid))];
  await store(
    who.map((id) => ['HINCRBY', playerKey(id, env), 'coins', CHEST_COINS]),
    { env },
  );
  await noteEarned('event', who.length * CHEST_COINS, { item: 'chest', times: who.length, env });
  return {
    ...rest,
    ...earned,
    coinsTotal: earned.coinsTotal + CHEST_COINS,
    ...(await giveGifts(beacon.event, uid, env, now)),
  };
}

/** A player helps dry the damp wood (applyDry), rewarded when it counts. */
export async function dry({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applyDry(b, { uid, name, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: (o) => actOf(o.result === 'dried' ? 'dried' : 'dry', { name, avatar, uid, tab }),
    },
  );
  if (!out?.beacon) return out;
  const { beacon, ...rest } = out;
  return {
    ...rest,
    ...(await reward(uid, name, REWARD.dry, env, beacon.event.kind)),
    ...(rest.result === 'dried' ? await giveGifts(beacon.event, uid, env, now) : {}),
  };
}

/**
 * A player buys dry kindling for the damp wood: KINDLING_COST coins. { result: 'poor', coins,
 * cost } | { result: 'none' } (no damp wood now; nothing paid) | { result: 'dried', cost, ...the
 * reward }.
 */
export async function kindling({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const paid = await pay(uid, KINDLING_COST, env);
  if (!paid.paid) return { result: 'poor', coins: paid.coins, cost: KINDLING_COST };
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => joined(applyKindling(b, { uid, name, now, rand, stickers }), uid, via),
    {
      env,
      now,
      act: actOf('kindling', { name, avatar, uid, tab }),
    },
  ).catch(async (err) => {
    await payBack(uid, KINDLING_COST, env);
    throw err;
  });
  if (!out?.beacon) {
    await payBack(uid, KINDLING_COST, env);
    return { result: 'none' };
  }
  await noteSpent('event', KINDLING_COST, { item: 'kindling', now, env });
  return {
    result: 'dried',
    cost: KINDLING_COST,
    ...(await reward(uid, name, REWARD.kindling, env, out.beacon.event.kind)),
    ...(await giveGifts(out.beacon.event, uid, env, now)),
  };
}

/**
 * A player chips in to the caravan: its chip (CARAVAN_CHIP, a rescue caravan's own), or all
 * they have if that's less (applyChip; any beyond what it still needs come back). { result:
 * 'poor', coins, cost } (no coins at all) | { result: 'none' } | { result: 'chipped' |
 * 'bought', used, have, need, relit, fuel, ...the reward }.
 */
export async function chipIn({
  uid,
  name,
  avatar = '',
  tab = '',
  via = '',
  now = Date.now(),
  env = process.env,
  rand,
}) {
  const { beacon: seen } = await readBeacon({ env });
  if (!eventOn(seen, now) || seen.event.kind !== 'caravan') return { result: 'none' };
  const chip = seen.event.chip || CARAVAN_CHIP;
  const paid = await payUpTo(uid, chip, env);
  if (!paid.n) return { result: 'poor', coins: paid.coins, cost: chip };
  const stickers = await currentStickers({ env });
  let out;
  try {
    out = await changeBeacon(
      (b) => {
        const o = applyChip(b, { uid, name, n: paid.n, now, rand, stickers });
        // (no beacon: nothing saved, `back` still told)
        return o.beacon ? joined(o, uid, via) : { ...o, beacon: null };
      },
      {
        env,
        now,
        act: (o) => actOf(o.result === 'bought' ? 'bought' : 'chip', { name, avatar, uid, tab }),
      },
    );
  } catch (err) {
    await payBack(uid, paid.n, env);
    throw err;
  }
  await payBack(uid, out?.back ?? paid.n, env);
  if (!out?.beacon) return { result: 'none' };
  const { beacon, back: _back, ...rest } = out;
  // (counted once it's bought: one that leaves gives the coins back)
  if (rest.result === 'bought') {
    const { paid: chips } = beacon.event;
    const all = chips.reduce((t, x) => t + x.n, 0);
    await noteSpent('event', all, { item: 'caravan', times: chips.length, now, env });
  }
  return {
    ...rest,
    ...(await reward(uid, name, REWARD.chip, env, beacon.event.kind)),
    ...(rest.result === 'bought' ? await giveGifts(beacon.event, uid, env, now) : {}),
  };
}

/**
 * A player presses to send the caravan away (applySkip): no reward, no sticker. With the last press needed it
 * leaves, and the coins chipped in go back at once (settleEvents).
 */
export async function skipCaravan({ uid, name, now = Date.now(), env = process.env }) {
  const out = await changeBeacon((b) => applySkip(b, { uid, name, now }), { env, now });
  if (!out?.beacon) return out || { result: 'none' };
  const { beacon: _beacon, ...rest } = out;
  if (rest.result === 'sent') await settleEvents({ now: now + 1, env });
  return rest;
}

// Takes ARGV[1] XP back from a player (KEYS[1]), down to 0 at the lowest.
const XP_BACK_SCRIPT = `
local xp = tonumber(redis.call('HGET', KEYS[1], 'xp') or '0')
local left = math.max(0, xp - tonumber(ARGV[1]))
redis.call('HSET', KEYS[1], 'xp', left)
return left`;

/**
 * The fireworks once they've flown, or the cat once it's out (pure): the beacon marked settled,
 * with the stickers the favourite's pickers, or the right guesses, found; or null (not yet, no
 * fireworks picked, or settled already).
 */
export function flownWorks(b, now, { rand = Math.random, stickers = STICKERS } = {}) {
  const ev = b?.event;
  if (!['works', ...GUESSED].includes(ev?.kind) || now < ev.until || !unsettled(b, now))
    return null;
  const gifts = [];
  const { sticker: chance } = bonusOf(ev);
  for (const who of wonBy(ev)) {
    if (!(rand() < chance)) continue;
    const s = rollSticker(rand, stickers);
    gifts.push({ uid: who.uid, name: who.name, sticker: s.id, rarity: s.rarity });
  }
  return { ...b, event: { ...ev, settled: true, gifts } };
}

/** The favourite's pickers, or the right guesses, paid, the event marked settled already. How many were (at least 1: told even so). */
async function payWorks(ev, { now, env }) {
  const won = wonBy(ev);
  if (won.length) {
    const { coins } = bonusOf(ev);
    await store(
      won.map((x) => ['HINCRBY', playerKey(x.uid, env), 'coins', coins]),
      { env },
    );
    const more = { item: ev.kind, times: won.length, now, env };
    await noteEarned('event', won.length * coins, more);
  }
  await giveGifts(ev, null, env, now);
  return Math.max(1, won.length);
}

/**
 * Everyone who threw in the snowball fight paid, the event marked settled already, but the
 * player `but` (paid with the press that won it). Returns what giveGifts tells that player.
 */
async function payImps(ev, { now, env, but = null }) {
  const sent = ev.gone.filter(Boolean).length;
  const others = sent ? ev.by.filter((x) => x.uid !== but) : [];
  if (others.length) {
    await store(
      others.flatMap((x) => [
        ['HINCRBY', playerKey(x.uid, env), 'coins', sent * IMPS_PAY.coins],
        ['HINCRBY', playerKey(x.uid, env), 'xp', sent * IMPS_PAY.xp],
      ]),
      { env },
    );
    const more = { item: ev.kind, times: others.length, now, env };
    await noteEarned('event', others.length * sent * IMPS_PAY.coins, more);
  }
  return giveGifts(ev, but, env, now);
}

/**
 * The 5-minute check, before the roll, and the moment fireworks go up or a snowball fight ends
 * (api/_bot_lantern.js followEvent; an open page's check too, api/_lantern_page.js): the
 * favourite's pickers are paid (payWorks), or those who threw (payImps), or a caravan that left unpaid
 * gives everyone's coins back (marked first, so only once). Returns how many coins went back or
 * players were paid (0: none).
 */
export async function settleEvents({ now = Date.now(), env = process.env, rand } = {}) {
  const stickers = await currentStickers({ env });
  const out = await changeBeacon(
    (b) => {
      if (!unsettled(b, now)) return null;
      // (a fire gone cold may be relit before the fight's time is up: it goes on then)
      if (['imps', 'cracker', ...GUESSED].includes(b.event.kind) && now < b.event.until)
        return null;
      const beacon = ['works', ...GUESSED].includes(b.event.kind)
        ? flownWorks(b, now, { rand, stickers })
        : b.event.kind === 'imps'
          ? overImps(b, now, { rand, stickers })
          : b.event.kind === 'cracker'
            ? overCrackers(b, now, { rand, stickers })
            : b.event.kind === 'swap'
              ? overSwap(b, now, { rand, stickers })
              : { ...b, event: { ...b.event, refunded: true } };
      return beacon && { beacon, waited: Boolean(b.event.holder) };
    },
    { env, now },
  );
  if (!out?.beacon) return 0;
  if (['works', ...GUESSED].includes(out.beacon.event.kind))
    return payWorks(out.beacon.event, { now, env });
  if (out.beacon.event.kind === 'imps') {
    await payImps(out.beacon.event, { now, env });
    return 1; // (told even when nobody threw: the fire lost oil)
  }
  if (out.beacon.event.kind === 'cracker') {
    if (out.waited) await payCracker(out.beacon.event, { now, env });
    return 1; // (told even when nobody was waiting)
  }
  if (out.beacon.event.kind === 'swap') {
    await paySwap(out.beacon.event, { now, env });
    return 1; // (told even when nobody joined)
  }
  const owed = new Map();
  const chips = new Map();
  for (const x of out.beacon.event.paid) {
    owed.set(x.uid, (owed.get(x.uid) || 0) + x.n);
    chips.set(x.uid, (chips.get(x.uid) || 0) + 1);
  }
  // With the coins, the XP each chip earned goes back (2026-12-23: it was kept, so chipping
  // in to a caravan nobody finished was XP for nothing, every time); never below nothing
  await store(
    [...owed].flatMap(([uid, n]) => [
      ['HINCRBY', playerKey(uid, env), 'coins', n],
      ['EVAL', XP_BACK_SCRIPT, 1, playerKey(uid, env), chips.get(uid) * REWARD.chip.xp],
    ]),
    { env },
  );
  return [...owed.values()].reduce((t, n) => t + n, 0);
}

/** The beacon with a new event of this kind, its oil measured now (pure; a cold one as it was). */
function withEvent(b, kind, now, rand, stickers) {
  // A caravan at a cold beacon is the rescue caravan, whatever level the fire had; at a lit
  // one that a plain relight just lost too
  if (kind === 'caravan') {
    const cold = !(fuelAt(b, now) > 0);
    const went = cold ? whenCold(b) : null;
    const due =
      rescueDue(b, now) ||
      (cold
        ? { kept: went && b.litSince ? Math.max(0, went - b.litSince) : 0, went: went || now }
        : null);
    if (due) return withRescue(b, due, now);
  }
  // The oil measured now, so the new drain counts from here (a cold one left as it went)
  const lit = fuelAt(b, now) > 0 ? { ...b, fuel: fuelAt(b, now), at: now } : coldAs(b);
  return { ...lit, event: startEvent(lit, kind, { now, rand, stickers }) };
}

/**
 * A test change (the test site): an event of this kind now, unless one is running (`end`: the
 * running one ends first).
 */
export async function testEvent(
  kind,
  { env = process.env, now = Date.now(), rand = Math.random } = {},
) {
  if (lanternPrefix(env) === 'ln:live:') throw new Error('Not on the live site');
  const stickers = kind === 'frozen' ? await currentStickers({ env }) : undefined;
  const out = await changeBeacon(
    (b) => {
      if (kind === 'end') {
        return b.event
          ? { beacon: { ...b, event: { ...b.event, until: Math.min(b.event.until, now) } } }
          : null;
      }
      if (!EVENT_KINDS.includes(kind)) throw new Error(`Unknown event: ${kind}`);
      // Events only while lit, but the caravan; never over a running one (owner, 2026-12-19:
      // "ensure events don't collide") nor a caravan's coins still to give back
      if (kind !== 'caravan' && fuelAt(b, now) <= 0) return null;
      if (eventOn(b, now) || unsettled(b, now)) return null;
      return { beacon: asTrial(withEvent(b, kind, now, rand, stickers), kind) };
    },
    { env, now },
  );
  // Phone alerts, as for any event (so they can be tried on the test site); none for a trial
  if (kind !== 'end' && out?.beacon && !out.beacon.event.trial)
    await alertEvent(lanternPrefix(env), out.beacon.event, { env, now });
  return out;
}

/**
 * A Steward's /fire choice (owner, 2026-12-18), on any site: an event of this kind now, with no
 * dice and no EVENT_GAP, or `end`: the running one ends now, as if its time ran out (a caravan's
 * coins then go back at the next 5-minute check). Never over a running event nor a caravan's
 * coins still to give back, nor during a spark round (owner, 2027-01-01). Returns
 * { result: 'started' | 'ended' | 'busy' | 'round' | 'cold' | 'none' }.
 */
export async function stewardEvent(
  kind,
  { env = process.env, now = Date.now(), rand = Math.random } = {},
) {
  if (kind !== 'end' && !EVENT_KINDS.includes(kind)) throw new Error(`Unknown event: ${kind}`);
  if (EVENT_HOLD.includes(kind)) return { result: 'hold' };
  if (kind !== 'end' && (await readForCheck({ env, now })).round) return { result: 'round' };
  let why = null;
  const stickers = kind === 'frozen' ? await currentStickers({ env }) : undefined;
  const out = await changeBeacon(
    (b) => {
      if (kind === 'end') {
        if (!eventOn(b, now)) return (why = 'none'), null;
        return { beacon: { ...b, event: { ...b.event, until: now } } };
      }
      if (eventOn(b, now) || unsettled(b, now)) return (why = 'busy'), null;
      if (kind !== 'caravan' && fuelAt(b, now) <= 0) return (why = 'cold'), null;
      return { beacon: asTrial(withEvent(b, kind, now, rand, stickers), kind) };
    },
    { env, now },
  );
  if (kind !== 'end' && out?.beacon && !out.beacon.event.trial)
    await alertEvent(lanternPrefix(env), out.beacon.event, { env, now });
  return { result: out?.beacon ? (kind === 'end' ? 'ended' : 'started') : why };
}
