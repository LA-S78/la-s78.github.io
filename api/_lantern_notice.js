// api/_lantern_notice.js
// What a player is told about their own stoke, claim or help with an event: one wording for
// Discord's private reply and the page's toast (owner, 2026-12-18: the page must say at least
// what Discord says, stickers above all, and both tersely). Lines of text, **bold** marked as
// Discord does (the page shows it bold). Times through `time`: Discord's live timestamps, or
// words for the page (pageTime).

import { SWAP_WRAPS } from './_lantern_events.js';
import { say, sayCount } from './_messages.js';
import { newAchievements, playerLevel, shinyChance } from './_lantern.js';
import {
  STICKERS,
  eraOf,
  isAfar,
  isExtra,
  isFire,
  isHero,
  stickerAlliance,
} from './_lantern_stickers.js';

/** A length of time in words: "1 minute", "38 minutes", "4 hours". */
export function duration(ms) {
  const min = Math.round(ms / 60000);
  if (min < 90) return sayCount('bot_lantern.minutes', min);
  return sayCount('bot_lantern.hours', Math.round((min / 60) * 10) / 10);
}

/** Discord's relative timestamp ("in 3 minutes", kept up to date by Discord). */
export const discordTime = (ms) => `<t:${Math.floor(ms / 1000)}:R>`;

/** The page's: "in 3 minutes" or "3 minutes ago" from now ("in a moment", "just now"). */
export function pageTime(ms, now = Date.now()) {
  if (Math.abs(ms - now) < 30 * 1000)
    return say(ms >= now ? 'bot_lantern.n_soon' : 'bot_lantern.n_just_now');
  return ms >= now
    ? say('bot_lantern.n_in', { d: duration(ms - now) })
    : say('bot_lantern.n_ago', { d: duration(now - ms) });
}

const rarityName = (r) => say(`bot_lantern.rarity_${r}`);

/** The player's level after gaining `gained` XP (marked when it went up). */
function levelLine(xpTotal, gained) {
  const now = playerLevel(xpTotal);
  const before = playerLevel(xpTotal - gained).level;
  const up = now.level > before;
  return [
    say(up ? 'bot_lantern.n_level_up' : 'bot_lantern.n_level', {
      level: now.level,
      into: now.into,
      need: now.need,
    }),
    ...achievementLines(before, now.level),
  ].join('\n');
}

/** 🏆 a line for each achievement reached between two levels (api/_lantern.js ACHIEVEMENTS). */
export const achievementLines = (from, to) =>
  newAchievements(from, to).map((a) =>
    say('bot_lantern.n_achievement', { name: say(`bot_lantern.title_${a.id}`) }),
  );

/**
 * 🏆 a line for each earned-title achievement an action brought (api/_lantern.js
 * tellAchievements: `achieved`, ids).
 */
export const earnedLines = (ids) =>
  (ids || []).map((id) =>
    say('bot_lantern.n_achievement', { name: say(`bot_lantern.title_${id}`) }),
  );

/** Only when the level went up (events: short answers). */
const levelUpLine = (xpTotal, gained) =>
  playerLevel(xpTotal).level > playerLevel(xpTotal - gained).level
    ? levelLine(xpTotal, gained)
    : null;

/** A stoke that had to wait: someone else is next, or the shared wait runs. */
export const waitNotice = (out, { time }) => [
  out.wait === 'twice'
    ? say('bot_lantern.n_wait_twice')
    : say('bot_lantern.n_wait', { when: time(out.until) }),
];

/** The daily bonus's sticker (api/_lantern.js stoke's `daily`), one line; null without one. */
export function dailyLine(daily) {
  if (!daily) return null;
  const { sticker, rarity, shiny, duplicate, xp } = daily;
  return say(duplicate ? 'bot_lantern.n_daily_dupe' : 'bot_lantern.n_daily_new', {
    name: sticker.name,
    rarity: rarityName(rarity || sticker.rarity) + (shiny ? say('bot_lantern.shiny_word') : ''),
    xp,
  });
}

/**
 * A stoke or relight (api/_lantern.js stoke); `daily: false` leaves the daily bonus out. `brief`
 * (the page, owner, 2026-12-27): without what the page shows anyway, the player's level when it
 * didn't go up (the Profile tab) and the waits (the Stoke button, Info).
 */
export function stokeNotice(out, { time, daily = true, brief = false }) {
  const v = {
    fuel: Math.round(out.fuel),
    added: out.added,
    xp: out.xp,
    coins: out.coins,
    total: out.coinsTotal,
    when: time(out.rewardAt),
  };
  const what = out.relit ? 'relit' : 'stoked';
  const lines = [say(`bot_lantern.n_${what}${out.rewarded ? '' : '_quiet'}`, v)];
  if (out.flared) lines.push(say('bot_lantern.n_flared'));
  if (out.damp) lines.push(say('bot_lantern.n_damp'));
  if (out.rewarded && out.boost) {
    lines.push(say('bot_lantern.n_boost', { mult: out.boost.mult, when: time(out.boost.until) }));
  }
  if (out.levelUp) {
    lines.push(
      say('bot_lantern.n_beacon_up', {
        level: out.levelUp,
        pct: Math.round(shinyChance(out.levelUp) * 1000) / 10,
      }),
    );
  }
  if (daily && out.daily) lines.push(dailyLine(out.daily));
  if (out.dropped)
    lines.push(say(`bot_lantern.n_dropped${out.beacon?.drop?.veiled ? '_veiled' : ''}`));
  // (the page tells the ice's end itself, as any event's)
  if (out.melt && !(brief && out.melt.result === 'freed')) lines.push(...meltLines(out.melt));
  const more = (out.melt?.xp || 0) + (out.melt?.gift?.xp || 0);
  if (out.rewarded || more)
    lines.push(
      (brief ? levelUpLine : levelLine)(out.xpTotal, out.xp + (out.daily?.xp || 0) + more),
    );
  lines.push(...earnedLines(out.achieved));
  if (brief) return lines.filter(Boolean);
  lines.push(
    out.rewarded
      ? say('bot_lantern.n_next_rewards', { when: time(out.next), again: time(out.rewardAt) })
      : say('bot_lantern.n_next', { when: time(out.next) }),
  );
  return lines;
}

/** What a stoke did to the frozen sticker's ice (api/_lantern_events.js payMelt). */
function meltLines({ result, first, melt, xp, coins, gift, gifts = [] }) {
  if (result === 'freed')
    return [say('bot_lantern.n_melt_free', { coins }), giftLine(gift), ...gifts.map(giftLine)];
  return [say(first ? 'bot_lantern.n_melt_first' : 'bot_lantern.n_melt', { pct: melt, xp })];
}

/** A claim (api/_lantern.js claim), or too late for one. `brief`: as stokeNotice's. */
export function claimNotice(out, { time, now = Date.now(), brief = false }) {
  if (out.veiled) return [say('bot_lantern.claim_veiled')];
  if (out.gone) {
    const last = out.lastClaim;
    return [
      last && now - last.at < 10 * 60 * 1000
        ? say('bot_lantern.too_late', { name: last.name, when: time(last.at) })
        : say('bot_lantern.nothing_to_claim'),
    ];
  }
  const { sticker, rarity, shiny, duplicate, xp, xpTotal, boost } = out;
  const lines = [
    say(duplicate ? 'bot_lantern.n_claimed_dupe' : 'bot_lantern.n_claimed_new', {
      icon: shiny ? '🌟' : '✨',
      name: sticker.name,
      rarity: rarityName(rarity || sticker.rarity) + (shiny ? say('bot_lantern.shiny_word') : ''),
      xp,
    }),
  ];
  if (boost) lines.push(say('bot_lantern.n_boost', { mult: boost.mult, when: time(boost.until) }));
  lines.push((brief ? levelUpLine : levelLine)(xpTotal, xp), ...earnedLines(out.achieved));
  return lines.filter(Boolean);
}

/** A length of days in words: "3 days". */
export const days = (n) => sayCount('bot_lantern.days', n);

/** A streak milestone's reward in words (api/_lantern_miles.js prizeOf). */
export const milePrize = ({ coins, sticker, shiny }) =>
  say(`bot_lantern.mile_prize_${shiny ? 'shiny' : sticker ? 'sticker' : 'coins'}`, { n: coins });

/** A streak milestone claimed (api/_lantern_miles.js claimMile), or why it wasn't. */
export function mileNotice(out) {
  if (out.result !== 'ok') return [say(`bot_lantern.mile_${out.result}`, out)];
  const lines = [
    say('bot_lantern.n_mile', { time: days(out.day), coins: out.coins, total: out.coinsTotal }),
  ];
  if (out.sticker)
    lines.push(
      say(out.duplicate ? 'bot_lantern.n_mile_dupe' : 'bot_lantern.n_mile_new', {
        name: out.sticker.name,
        rarity: rarityName(out.rarity) + (out.shiny ? say('bot_lantern.shiny_word') : ''),
        xp: out.xp,
      }),
      levelUpLine(out.xpTotal, out.xp),
    );
  return [...lines, ...earnedLines(out.achieved)].filter(Boolean);
}

/** A sticker's tag before its name: its alliance, 🦸 a hero, ⏳ from an era, 🔥 from this game, 🎲 an extra, 🌍 from afar. */
export const tagOf = (s) =>
  isHero(s)
    ? '🦸'
    : eraOf(s)
      ? '⏳'
      : isFire(s)
        ? '🔥'
        : isExtra(s)
          ? '🎲'
          : isAfar(s)
            ? '🌍'
            : `[${stickerAlliance(s)}]`;

/**
 * A sticker's picture on the site: a Shiny of a sticker with animated effects moves (its
 * `-shiny.webp`, the effects over the sticker); a Shiny of one with a Shiny base and no
 * animation yet is that base; anything else is the still picture.
 */
export function stickerPicture(site, sticker, shiny = false) {
  const s = STICKERS.find((x) => x.id === (sticker?.id || sticker)) || sticker;
  const id = encodeURIComponent(s?.id || sticker);
  return shiny && s?.shinyFx
    ? `${site}/images/lantern/stickers/shiny/${id}-shiny.webp`
    : shiny && s?.shinyBase
      ? `${site}/images/lantern/stickers/shiny/${id}-base.webp?v=${s.shinyBase}`
      : // An edited sticker's new picture under a new address, so Discord doesn't show the old one
        `${site}/images/lantern/stickers/${id}.webp${s?.edited ? `?v=${s.edited}` : ''}`;
}

/**
 * A sticker found, as Discord shows it privately (owner, 2026-12-19: the same card for a
 * claim, a reroll, an event's gift and a spark round's finds): its name as the title, the
 * words under it, its picture beside them (moving for a Shiny with effects).
 */
export function stickerCard({ site, sticker, shiny = false, text, icon = '' }) {
  const s =
    STICKERS.find((x) => x.id === (sticker?.id || sticker)) ||
    (typeof sticker === 'object' ? sticker : { id: sticker, name: sticker });
  const lead = icon || (shiny ? '🌟' : '');
  return {
    title: `${lead ? `${lead} ` : ''}${tagOf(s)} ${s.name}`,
    color: 0xb8975a,
    ...(text ? { description: text } : {}),
    ...(s.image ? { thumbnail: { url: stickerPicture(site, s, shiny) } } : {}),
  };
}

/**
 * A sticker a helper found when an event was solved: the presser's own (new or a duplicate,
 * its XP) or someone else's.
 */
export function giftLine(gift) {
  if (!gift) return null;
  const name = STICKERS.find((s) => s.id === gift.sticker)?.name || gift.sticker;
  const rarity = rarityName(gift.rarity);
  if (!gift.mine) return say('bot_lantern.event_gift', { name: gift.name, sticker: name, rarity });
  return say(gift.duplicate ? 'bot_lantern.n_gift_dupe' : 'bot_lantern.n_gift_new', {
    sticker: name,
    rarity,
    xp: gift.xp,
  });
}

/**
 * Help with an event (api/_lantern_events.js): shield, search, dry, kindling, chip. `out`: its
 * answer; `spot`: the barrel searched (0–4). Refusals ('none', 'already', 'poor'…) too.
 */
export function eventNotice(kind, out, { spot } = {}) {
  const r = out?.result || 'none';
  if (r === 'none') return [say('bot_lantern.event_over')];
  if (kind === 'melt') return meltLines(out);
  if (r === 'poor' && kind === 'chip') return [say('bot_lantern.chip_poor')];
  if (r === 'poor') return [say('bot_lantern.event_poor', { cost: out.cost, coins: out.coins })];
  if (r === 'already') {
    const who =
      {
        shield: 'gale',
        dry: 'damp',
        search: 'thief',
        skip: 'rescue',
        wish: 'star',
        grab: 'mallow',
        rocket: 'works',
        hoard: 'dragon',
        cat: 'cat',
        shadow: 'shadow',
        cracker: 'cracker',
        swap: 'swap',
      }[kind] || 'gale';
    return [say(`bot_lantern.${who}_already`)];
  }
  if (r === 'held') return [say('bot_lantern.n_cracker_held')];
  if (r === 'holding') return [say('bot_lantern.cracker_holding')];
  if (r === 'woke') return [say('bot_lantern.dragon_caught')];
  if (r === 'rode') return [say('bot_lantern.dragon_ride')];
  if (r === 'burnt') return [say('bot_lantern.mallow_burnt')];
  if (r === 'away') return [say('bot_lantern.imps_away')];
  if (r === 'spent' && kind === 'snowball') return [say('bot_lantern.imps_spent')];
  if (r === 'spent')
    return [say(kind === 'chest' ? 'bot_lantern.chest_spent' : 'bot_lantern.torches_spent')];
  if (r === 'tried') return [say('bot_lantern.chest_tried')];
  if (r === 'searched') return [say('bot_lantern.thief_searched')];
  if (r === 'miss') return [say('bot_lantern.thief_miss', { n: Number(spot) + 1 })];
  const v = {
    xp: out.xp,
    coins: out.coins,
    total: out.coinsTotal,
    have: out.have ?? out.lit,
    need: out.need,
    right: out.right,
    each: out.each,
    n: kind === 'search' ? out.stolen : out.used,
    cost: out.cost,
    fuel: out.fuel,
    level: out.level,
    left: out.left,
    pick: out.pick,
  };
  const key =
    {
      shield: r === 'calmed' ? 'n_gale_calmed' : 'n_gale_shield',
      search: 'n_thief_caught',
      torch: `${r === 'lit' ? 'n_torches_lit' : 'n_torch'}${out.trial ? '_trial' : ''}`,
      chest: `${r === 'opened' ? 'n_chest_opened' : 'n_chest_wrong'}${out.trial ? '_trial' : ''}`,
      dry: r === 'dried' ? 'n_dried' : 'n_dry',
      kindling: 'n_kindling',
      grab: out.gift
        ? 'n_grab_sticker'
        : ['n_grab_pale', 'n_grab_golden', 'n_grab_brown'][out.stage],
      hoard: r === 'handful' ? 'n_handful' : out.gift ? 'n_hoard_sticker' : 'n_hoard',
      rocket: `n_rocket_${out.colour}`,
      cat: `n_cat_${out.place}`,
      shadow: 'n_shadow',
      swap: `n_swap_${SWAP_WRAPS[out.wrap]}`,
      cracker: out.big ? 'n_cracker_big' : 'n_cracker_small',
      snowball: `n_snow_${{ snowed: 'hit', routed: 'sent' }[r] || r}`,
      wish: out.gift ? 'n_wish_sticker' : out.coins ? 'n_wish_coins' : 'n_wish_xp',
      chip:
        r !== 'bought'
          ? 'n_chip'
          : out.rescue
            ? 'n_rescue_bought'
            : out.relit
              ? 'n_caravan_relit2'
              : 'n_caravan_bought',
      skip: r === 'sent' ? 'n_rescue_sent' : 'n_rescue_skip',
    }[kind] || 'n_gale_shield';
  return [
    say(`bot_lantern.${key}`, v),
    // (the first snowball's; the last one's is in its own words)
    kind === 'snowball' && r !== 'cleared' && out.xp ? say('bot_lantern.n_snow_xp', v) : '',
    giftLine(out.gift),
    ...(out.gifts || []).map(giftLine),
    levelUpLine(out.xpTotal + (out.gift?.mine ? out.gift.xp : 0), out.xp + (out.gift?.xp || 0)),
  ].filter(Boolean);
}
