// api/_bot_lantern.js
// Keep the Lantern Lit in Discord (owner, 2026-12-14; docs/LANTERN-PLAN.md, step L1), on
// WLO's server only. The rules and the store: api/_lantern.js.
//
//   - The game's message: the beacon (its picture, oil, level, who stoked last, when it goes
//     cold) with Stoke, Claim (while a sticker waits) and My album. Posted with /lantern in
//     its channel; posting again moves it down (the old one is removed) and pins it. It's in
//     English, as every shared post.
//   - Each press answers privately (only the presser sees it, in their language): what the
//     stoke did and the XP, the sticker claimed, or the album. The message is then edited in
//     place for everyone (after the answer where Vercel allows it).
//   - The album (step R2) is a picture of the field journal, eight stickers to a spread
//     (api/_lantern_book.js), with ◀ ▶ to turn the pages; as text where it can't be drawn.
//   - /lantern on its own posts the game's message (owner, 2026-12-14): anyone may, in the
//     game's channel (it brings a buried message back down); starting it or moving it to
//     another channel is for R5s and Stewards. action:album: the album, action:profile: the
//     profile card (in the game's channel).
//   - action:wipe… (Stewards): after a confirm button, wipes the beacon, everyone's levels and
//     XP, everyone's stickers, or everything, so the numbers can be tried live and changed
//     without losing everything at once.
//   - One cooldown for everyone (owner, R1): after a stoke nobody stokes until it ends, and
//     the next stoke must be someone else's (a cold beacon can be relit by anyone).

import { InteractionResponseType } from 'discord-interactions';
import { resolveActorName, resolveUserId, sendEphemeralMessage } from './_bot_common.js';
import { resolveMemberAllianceContext } from './_bot_roles.js';
import { sendMessage } from './_discord_send.js';
import { getWaitUntil } from './_after_response.js';
import { inLocale, say, sayCount } from './_messages.js';
import { isSteward } from './_stewards.js';
import { LANTERN_SET, STICKERS, isGuest, stickerAlliance } from './_lantern_stickers.js';
import { STEPS, STEP_MS, VARIANTS, catchAt, sparkMessage } from './_lantern_sparks.js';
import { CATCH_XP, catchSpark, runRound, startRound } from './_lantern_round.js';
import { LANTERN_EMOJI, drawSparkFrame } from './_lantern_sparkpic.js';
import {
  MAX_LEVEL,
  RARITIES,
  ROARING,
  beaconState,
  burnPerMs,
  claim,
  coldAt,
  cooldownMs,
  currentStickers,
  dropRarity,
  fuelAt,
  lanternReady,
  playerLevel,
  readBeacon,
  readPlayer,
  readPost,
  readShown,
  readTheme,
  saveTheme,
  THEME_MODES,
  postPicture,
  xpPlace,
  titleFor,
  readiness,
  saveShown,
  savePost,
  stokesFor,
  stoke,
  wipe,
  dailyCopy,
} from './_lantern.js';

const API = 'https://discord.com/api/v10';
const GOLD = 0xb8975a;
const RARITY_ICON = { common: '⬜', uncommon: '🟩', rare: '🟦', epic: '🟪', relic: '🟨' };
// The message's colour says whether to stoke (owner, 2026-12-14, as the tree bot): green
// ready, orange during the shared cooldown, charcoal when the fire is out
const READY_COLOR = { ready: 0x3ba55d, busy: 0xf0812a, out: 0x5d6168 };
const READY_ICON = { ready: '🟢', busy: '🟠', out: '⚫' };

/** WLO's Discord server: the only one the game runs on. */
const wloGuild = (env = process.env) =>
  String(env.DISCORD_GUILD_ID_WLO || env.DISCORD_WLO || '').trim();

const ts = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const origin = (ctx) => `https://${ctx.resolvedHost || 'la-s78.app'}`;
const rarityName = (r) => say(`bot_lantern.rarity_${r}`);

/** A cooldown in words: "1 minute", "38 minutes", "4 hours". */
function duration(ms) {
  const min = Math.round(ms / 60000);
  if (min < 90) return sayCount('bot_lantern.minutes', min);
  return sayCount('bot_lantern.hours', Math.round((min / 60) * 10) / 10);
}

const bar = (fuel) => {
  const full = Math.round(fuel / 10);
  return '▰'.repeat(full) + '▱'.repeat(10 - full);
};

/** The beacon as an embed: picture, state, oil, level, who stoked last, when it goes cold. */
function beaconEmbed(b, now, site, theme = 'classic') {
  const fuel = fuelAt(b, now);
  const state = beaconState(fuel);
  const cold = coldAt(b, now);
  const ready = readiness(b, now);
  const lines = [
    `${READY_ICON[ready]} **${say(`bot_lantern.status_${ready}`, { when: ts(b.next) })}**`,
    '',
    `**${say(`bot_lantern.state_${state}`)}**`,
    say('bot_lantern.oil', { bar: bar(fuel), n: Math.round(fuel) }),
    say('bot_lantern.level_line_shared', {
      level: b.level,
      every: duration(cooldownMs(b.level)),
    }),
    b.level >= MAX_LEVEL
      ? say('bot_lantern.top_level')
      : say('bot_lantern.next_level', { n: stokesFor(b.level + 1) - b.stokes, level: b.level + 1 }),
  ];
  if (cold) {
    lines.push(say('bot_lantern.cold_at', { when: ts(cold) }));
    if (b.litSince) lines.push(say('bot_lantern.burning_since', { when: ts(b.litSince) }));
  } else if (b.at) {
    lines.push(say('bot_lantern.cold_since', { when: ts(b.at + b.fuel / burnPerMs(b.level)) }));
  }
  if (b.last) lines.push(say('bot_lantern.last', { name: b.last.name, when: ts(b.last.at) }));
  if (fuel >= ROARING) lines.push(say('bot_lantern.roaring_bonus'));
  if (b.drop) {
    // The rarity it fell with (rarities follow might and can change from day to day)
    lines.push(
      '',
      say(b.drop.shiny ? 'bot_lantern.drop_fell_shiny' : 'bot_lantern.drop_fell', {
        rarity: rarityName(dropRarity(b.drop)),
      }),
    );
  }
  return {
    title: say('bot_lantern.title', { tag: LANTERN_SET.alliance }),
    color: READY_COLOR[ready],
    description: lines.join('\n'),
    image: { url: `${site}${postPicture(theme, state)}` },
    footer: { text: say('bot_lantern.footer') },
  };
}

/**
 * 🔥 Stoke, ✨ Claim (while a sticker waits) and 📖 My album: icons only (owner, 2026-12-15),
 * so the game's row (with 🌐 the journal and 🔄 Refresh) stays on one line, phones too.
 */
function buttons(b, now = Date.now()) {
  const row = [
    {
      type: 2,
      // Blue when it can be stoked (or relit), grey during the cooldown
      style: readiness(b, now) === 'busy' ? 2 : 1,
      custom_id: 'lantern:stoke',
      emoji: { name: '🔥' },
    },
  ];
  if (b.drop) {
    row.push({
      type: 2,
      style: 3,
      custom_id: 'lantern:claim',
      emoji: { name: b.drop.shiny ? '🌟' : '✨' },
    });
  }
  row.push({
    type: 2,
    style: 2,
    custom_id: 'lantern:album',
    emoji: { name: '📖' },
  });
  return [{ type: 1, components: row }];
}

/** The game's message for everyone (English, as every shared post). */
const gameMessage = (b, now, site, theme) =>
  inLocale('en', () => {
    const rows = buttons(b, now);
    // The page (portal/lantern.html, step L2): the beacon larger and the album as a book
    rows[0].components.push({
      type: 2,
      style: 5,
      url: `${site}/lantern.html`,
      emoji: { name: '🌐' }, // a website (Discord adds its ↗ link mark)
    });
    // Refresh (owner, 2026-12-15): anyone can bring the message up to date at once (its colour,
    // status line and picture), without waiting for the 5-minute check. Five buttons at most
    // in a row: Stoke, Claim, My album, Open the journal and this.
    rows[0].components.push({
      type: 2,
      style: 2,
      custom_id: 'lantern:refresh',
      emoji: { name: '🔄' },
    });
    return { embeds: [beaconEmbed(b, now, site, theme)], components: rows };
  });

/** The shared message brought up to date (after a stoke or a claim). Errors are logged. */
export async function refreshPost(site, env = process.env) {
  try {
    const post = await readPost({ env });
    if (!post?.channel || !post?.message) return;
    const now = Date.now();
    const [{ beacon }, theme] = await Promise.all([readBeacon({ env }), readTheme({ env, now })]);
    const res = await sendMessage(post.channel, gameMessage(beacon, now, site, theme.id), {
      messageId: post.message,
    });
    if (!res.ok) console.error('Lantern: the message could not be edited:', res.status);
    else await saveShown(shownAs(beacon, now, theme.id), { env });
  } catch (err) {
    console.error('Lantern: the message could not be edited:', err.message);
  }
}

/** What the message shows, to compare: its readiness and theme ("busy:christmas"). */
const shownAs = (b, now, theme) => `${readiness(b, now)}:${theme}`;

/**
 * The 5-minute check (POST /api/calendar, with the reminders): when the cooldown has ended or
 * the fire has gone out since the message was last edited, it's edited so its colour and
 * status line are right (nobody pressing anything doesn't change the message otherwise).
 */
export async function checkLanternPost({ site, dryRun = false, env = process.env } = {}) {
  if (!lanternReady()) return { skipped: 'no store' };
  const post = await readPost({ env });
  if (!post?.channel || !post?.message) return { skipped: 'no message' };
  const at = Date.now();
  const [{ beacon }, shown, theme] = await Promise.all([
    readBeacon({ env }),
    readShown({ env }),
    readTheme({ env, now: at }),
  ]);
  const now = shownAs(beacon, at, theme.id);
  if (now === shown) return { shown };
  if (!dryRun) await refreshPost(site, env);
  return { shown: now, was: shown, edited: !dryRun };
}

/** Runs the message's update after the answer where Vercel allows it, else before. */
async function afterAnswer(job) {
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(job());
  else await job();
}

const privately = (res, data) =>
  res.status(200).json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { ...data, flags: 64 },
  });

const levelLine = (xpTotal, gained) => {
  const now = playerLevel(xpTotal);
  const before = playerLevel(xpTotal - gained);
  const lines = [
    say('bot_lantern.your_level', { level: now.level, into: now.into, need: now.need }),
  ];
  if (now.level > before.level) lines.unshift(say('bot_lantern.level_up', { level: now.level }));
  return lines.join('\n');
};

/** Who may play: someone on WLO's server, with the store set up. An answer when not. */
function refusal(ctx) {
  const guild = ctx.interaction.guild_id;
  if (!wloGuild() || guild !== wloGuild()) return say('bot_lantern.wlo_only');
  if (!lanternReady()) return say('bot_lantern.not_ready');
  return null;
}

// --- Buttons: lantern:stoke | lantern:claim | lantern:album | lantern:book:<spread> |
// lantern:profile[:turn] ---

export async function handleLanternButton(ctx) {
  const { res, interaction, custom_id } = ctx;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const uid = resolveUserId(interaction);
  const name = resolveActorName(interaction, 'WLO');
  const site = origin(ctx);
  const action = custom_id.split(':')[1];
  try {
    await dailyCopy(); // today's copy of the albums in the Gist, by the first to play
    if (action === 'stoke') return await doStoke(ctx, { uid, name, site });
    if (action === 'claim') return await doClaim(ctx, { uid, name, site });
    if (action === 'wipe') return await doWipe(ctx, { uid, site, part: custom_id.split(':')[2] });
    if (action === 'theme') return await doTheme(ctx, { uid, site, mode: custom_id.split(':')[2] });
    if (action === 'refresh') return await doRefresh(ctx, { site });
    if (action === 'sparkgo' && custom_id === 'lantern:sparkgo:p') {
      return await doSparkPicRun(ctx, { uid, site });
    }
    if (action === 'sparkgo') return await doSparkRun(ctx, { uid });
    if (action === 'spark') return sparkCatch(ctx, custom_id);
    if (action === 'catch') return await doCatch(ctx, { uid, name, customId: custom_id });
    if (action === 'book') {
      // ◀ ▶ in the album: the same private message, turned to another spread
      const spread = Number.parseInt(custom_id.split(':')[2], 10) || 0;
      return await showAlbum(ctx, { uid, name, site }, { spread, turn: true });
    }
    if (action === 'profile') {
      // From the album: the same private message; elsewhere a new one
      const turn = custom_id.split(':')[2] === 'turn';
      return await showProfile(ctx, { uid, name, site }, { turn });
    }
    return await showAlbum(ctx, { uid, name, site });
  } catch (err) {
    console.error('Lantern:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

/**
 * 🔄 under the game's message: that message redrawn in place from the beacon as it is now
 * (Discord's own edit of the message pressed, so no extra request), and remembered as shown
 * so the 5-minute check doesn't draw it again. Pressed on an old copy of the message, the
 * current one is refreshed instead and the old one left alone.
 */
async function doRefresh(ctx, { site }) {
  const now = Date.now();
  const [{ beacon }, theme, post] = await Promise.all([
    readBeacon(),
    readTheme({ now }),
    readPost(),
  ]);
  const pressed = ctx.interaction?.message?.id;
  if (post?.message && pressed && pressed !== post.message) {
    await afterAnswer(() => refreshPost(site));
    return ctx.res.status(200).json({ type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE });
  }
  await saveShown(shownAs(beacon, now, theme.id));
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: gameMessage(beacon, now, site, theme.id),
  });
}

async function doStoke(ctx, { uid, name, site }) {
  const out = await stoke({ uid, name });
  if (out.wait === 'twice') {
    return sendEphemeralMessage(ctx.res, say('bot_lantern.wait_twice'));
  }
  if (out.wait) {
    return sendEphemeralMessage(ctx.res, say('bot_lantern.wait_cooldown', { when: ts(out.until) }));
  }
  const lines = [
    say(out.relit ? 'bot_lantern.relit' : 'bot_lantern.stoked', {
      fuel: Math.round(out.fuel),
      added: out.added,
      xp: out.xp,
    }),
  ];
  if (out.levelUp) {
    lines.push(
      say('bot_lantern.beacon_up_shared', {
        level: out.levelUp,
        every: duration(cooldownMs(out.levelUp)),
      }),
    );
  }
  if (out.dropped) lines.push(say('bot_lantern.you_dropped'));
  lines.push(say('bot_lantern.next_stoke_shared', { when: ts(out.next) }));
  lines.push(levelLine(out.xpTotal, out.xp));
  await afterAnswer(() => refreshPost(site));
  // Now and then, sparks rise (step S2): a round of its own, run after the answer
  const waitUntil = getWaitUntil();
  if (waitUntil) waitUntil(sparksAfterStoke());
  return privately(ctx.res, {
    content: lines.join('\n'),
    // A sticker that fell out can be claimed right here too
    components: out.dropped ? buttons(out.beacon) : [],
  });
}

async function doClaim(ctx, { uid, name, site }) {
  const out = await claim({ uid, name });
  if (out.gone) {
    const last = out.lastClaim;
    return sendEphemeralMessage(
      ctx.res,
      last && Date.now() - last.at < 10 * 60 * 1000
        ? say('bot_lantern.too_late', { name: last.name, when: ts(last.at) })
        : say('bot_lantern.nothing_to_claim'),
    );
  }
  const { sticker, rarity, shiny, duplicate, xp, xpTotal } = out;
  const text = say(duplicate ? 'bot_lantern.claimed_dupe' : 'bot_lantern.claimed_new', {
    icon: shiny ? '🌟' : '✨',
    name: sticker.name,
    rarity: rarityName(rarity || sticker.rarity) + (shiny ? say('bot_lantern.shiny_word') : ''),
    xp,
  });
  await afterAnswer(() => refreshPost(site));
  return privately(ctx.res, {
    embeds: [
      {
        title: `${shiny ? '🌟 ' : ''}[${stickerAlliance(sticker)}] ${sticker.name}`,
        color: GOLD,
        description: `${text}\n${levelLine(xpTotal, xp)}`,
        ...(sticker.image
          ? { thumbnail: { url: `${site}/images/lantern/stickers/${sticker.id}.webp` } }
          : {}),
      },
    ],
  });
}

/** The album's heading: level, XP, stickers held and Shiny. */
function albumEmbed(p, name, have, shiny) {
  return {
    title: say('bot_lantern.album_title', {
      name,
      tag: LANTERN_SET.alliance,
      set: LANTERN_SET.name,
    }),
    color: GOLD,
    description: [
      say('bot_lantern.album_summary', {
        level: p.level,
        into: p.into,
        need: p.need,
        have,
        total: STICKERS.length,
        shiny,
      }),
      ...(have ? [] : ['', say('bot_lantern.album_empty')]),
    ].join('\n'),
  };
}

/**
 * The album as text, rarest first: the stickers held (×2, ✦ Shiny) and ??? for the rest; a
 * guest alliance's stickers after, under their own heading.
 */
function albumText(p, stickers, embed) {
  const label = (s) => {
    const got = p.stickers[s.id];
    if (!got) return say('bot_lantern.album_missing');
    return `**${s.name}**${s.rank === 'R5' ? ' 👑' : ''}${got.shiny ? ' ✦' : ''}${got.n > 1 ? ` ×${got.n}` : ''}`;
  };
  const byRarity = (list) =>
    [...RARITIES].reverse().flatMap((r) => {
      const set = list.filter((s) => s.rarity === r);
      return set.length ? [`${RARITY_ICON[r]} ${rarityName(r)}: ${set.map(label).join(', ')}`] : [];
    });
  const rows = byRarity(stickers.filter((s) => !isGuest(s)));
  const tags = [...new Set(stickers.filter(isGuest).map(stickerAlliance))].sort();
  for (const tag of tags) {
    rows.push('', say('bot_lantern.album_guests', { tag }));
    rows.push(...byRarity(stickers.filter((s) => stickerAlliance(s) === tag)));
  }
  const [summary, ...empty] = embed.description.split('\n');
  return { ...embed, description: [summary, '', ...rows, ...empty].join('\n') };
}

/** ◀ ▶ under the book: the spread before and after (greyed at the ends); then Profile. */
function bookButtons(spread, total) {
  const profile = {
    type: 2,
    style: 2,
    custom_id: 'lantern:profile:turn',
    emoji: { name: '👤' },
    label: say('bot_lantern.btn_profile'),
  };
  if (total <= 1) return [{ type: 1, components: [profile] }];
  return [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 2,
          custom_id: `lantern:book:${spread - 1}`,
          emoji: { name: '◀️' },
          label: say('bot_lantern.btn_book_prev'),
          disabled: spread <= 0,
        },
        {
          type: 2,
          style: 2,
          custom_id: `lantern:book:${spread + 1}`,
          emoji: { name: '▶️' },
          label: say('bot_lantern.btn_book_next'),
          disabled: spread >= total - 1,
        },
        profile,
      ],
    },
  ];
}

/**
 * A picture answer (the album and the profile card, step R2). Drawing takes a moment, so
 * Discord is told "thinking…" at once (privately; for a button in such an answer, an
 * in-place edit) and `draw()` follows by editing that answer: it returns { payload, webp,
 * filename }. Without Vercel's waitUntil (running locally), or if the drawing fails, `text()`
 * is sent instead.
 */
async function pictureAnswer(ctx, { turn, text, draw, what }) {
  const { res, interaction } = ctx;
  const waitUntil = interaction?.application_id && interaction?.token ? getWaitUntil() : null;
  if (!waitUntil) {
    if (turn) {
      return res.status(200).json({ type: InteractionResponseType.UPDATE_MESSAGE, data: text() });
    }
    return privately(res, text());
  }
  const webhook = `${API}/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`;
  waitUntil(
    (async () => {
      let message = null;
      try {
        const { payload, webp, filename } = await draw();
        message = new FormData();
        message.append(
          'payload_json',
          JSON.stringify({ ...payload, attachments: [{ id: 0, filename }] }),
        );
        message.append('files[0]', new Blob([webp], { type: 'image/webp' }), filename);
      } catch (err) {
        console.error(`Lantern ${what} not drawn:`, err);
      }
      try {
        const r = message
          ? await fetch(webhook, { method: 'PATCH', body: message })
          : await fetch(webhook, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(text()),
            });
        if (!r.ok) throw new Error(`Discord responded with ${r.status}`);
      } catch (err) {
        console.error(`Lantern ${what}: Discord could not be answered:`, err.message);
      }
    })(),
  );
  return res.status(200).json(
    turn
      ? { type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE }
      : {
          type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE,
          data: { flags: 64 },
        },
  );
}

/**
 * The album (step R2): the field journal as a picture of an open book, two pages and eight
 * stickers to a spread, rarest first, with the missing ones as silhouettes, ◀ ▶ to turn and
 * Profile to see the player's card. As text where it can't be drawn.
 */
async function showAlbum(ctx, { uid, name, site }, { spread = 0, turn = false } = {}) {
  const [p, stickers] = await Promise.all([readPlayer(uid), currentStickers()]);
  const have = Object.keys(p.stickers).length;
  const shiny = Object.values(p.stickers).filter((s) => s.shiny).length;
  const embed = albumEmbed(p, name, have, shiny);
  return pictureAnswer(ctx, {
    turn,
    what: 'book',
    text: () => ({ embeds: [albumText(p, stickers, embed)], components: [], attachments: [] }),
    draw: async () => {
      // Loaded only here: the drawing tools are large (as the calendar cards)
      const { bookImage } = await import('./_lantern_book.js');
      const out = await bookImage({
        stickers,
        owned: p.stickers,
        spread,
        site,
        rarityName,
        title: say('bot_lantern.book_heading', {
          tag: LANTERN_SET.alliance,
          set: LANTERN_SET.name,
        }),
        guestTitle: (tag) => say('bot_lantern.book_guests', { tag }),
        subtitle: say('bot_lantern.book_subheading', {
          name,
          have,
          total: STICKERS.length,
          shiny,
        }),
      });
      return {
        filename: 'album.webp',
        webp: out.webp,
        payload: {
          embeds: [
            {
              ...embed,
              image: { url: 'attachment://album.webp' },
              footer: {
                text: say('bot_lantern.book_spread', { n: out.spread + 1, total: out.total }),
              },
            },
          ],
          components: bookButtons(out.spread, out.total),
        },
      };
    },
  });
}

/** The player's Discord picture: their server one, else their own, else Discord's default. */
export function avatarUrl(interaction) {
  const member = interaction?.member || {};
  const user = member.user || interaction?.user || {};
  const id = String(user.id || '');
  const ok = (h) => typeof h === 'string' && /^(a_)?[0-9a-f]{16,64}$/.test(h);
  if (!/^\d{1,25}$/.test(id)) return null;
  if (ok(member.avatar) && /^\d{1,25}$/.test(String(interaction.guild_id || ''))) {
    return `https://cdn.discordapp.com/guilds/${interaction.guild_id}/users/${id}/avatars/${member.avatar}.png?size=256`;
  }
  if (ok(user.avatar))
    return `https://cdn.discordapp.com/avatars/${id}/${user.avatar}.png?size=256`;
  return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`;
}

/**
 * The profile card (step R2, after the tree bot's): the banner, level and XP bar, the
 * player's Discord picture, name and title, their stokes, relights, stickers and Shiny, and
 * their place in WLO by XP. Album goes back to the book. As text where it can't be drawn.
 */
async function showProfile(ctx, { uid, name, site }, { turn = false } = {}) {
  const [p, place] = await Promise.all([readPlayer(uid), xpPlace(uid)]);
  const have = Object.keys(p.stickers).length;
  const shiny = Object.values(p.stickers).filter((s) => s.shiny).length;
  const player = { ...p, have, total: STICKERS.length, shiny };
  const heading = say('bot_lantern.profile_heading', { name, tag: LANTERN_SET.alliance });
  const buttonsRow = [
    {
      type: 1,
      components: [
        {
          type: 2,
          style: 2,
          custom_id: 'lantern:book:0',
          emoji: { name: '📖' },
          label: say('bot_lantern.btn_album_short'),
        },
      ],
    },
  ];
  return pictureAnswer(ctx, {
    turn,
    what: 'profile',
    text: () => {
      return {
        embeds: [
          {
            title: heading,
            color: GOLD,
            description: [
              `**${say(`bot_lantern.profile_title_${titleFor(p.level)}`)}**`,
              `${say('bot_lantern.profile_level', { level: p.level })} · ${say('bot_lantern.profile_xp', { into: p.into, need: p.need })}`,
              `${say('bot_lantern.profile_stokes')}: **${p.stokes}** · ${say('bot_lantern.profile_relights')}: **${p.relights}**`,
              `${say('bot_lantern.profile_stickers')}: **${have}/${STICKERS.length}** · ${say('bot_lantern.profile_shiny')}: **${shiny}**`,
              place.place
                ? say('bot_lantern.profile_place', place)
                : say('bot_lantern.profile_unplaced'),
            ].join('\n'),
          },
        ],
        components: buttonsRow,
        attachments: [],
      };
    },
    draw: async () => {
      const { profileImage } = await import('./_lantern_profile.js');
      const out = await profileImage({
        player,
        name,
        avatarUrl: avatarUrl(ctx.interaction),
        place,
        site,
        say,
      });
      return {
        filename: 'profile.webp',
        webp: out.webp,
        payload: {
          embeds: [{ title: heading, color: GOLD, image: { url: 'attachment://profile.webp' } }],
          components: buttonsRow,
        },
      };
    },
  });
}

// --- /lantern [action: album | wipe…] ---

/** What each wipe is called in the replies (api/_lantern.js wipe). */
const WIPE_KEYS = {
  all: { ask: 'wipe_ask_all', btn: 'btn_wipe', done: 'wiped' },
  beacon: { ask: 'wipe_ask_beacon', btn: 'btn_wipe_beacon', done: 'wiped_beacon' },
  xp: { ask: 'wipe_ask_xp', btn: 'btn_wipe_xp', done: 'wiped_xp' },
  stickers: { ask: 'wipe_ask_stickers', btn: 'btn_wipe_stickers', done: 'wiped_stickers' },
};
const REPOST_MS = 2 * 60 * 1000; // the message can be brought down again after 2 minutes

const messageLink = (guild, post) =>
  `https://discord.com/channels/${guild}/${post.channel}/${post.message}`;

/**
 * /lantern on its own posts the game's message here (moving it down the channel, as it gets
 * buried), for anyone in the game's channel (owner, 2026-12-14). Starting it, or moving it to
 * another channel, is for R5s and Stewards; elsewhere, players are pointed to its channel.
 * action:album shows the player's album, action:profile their card; action:wipe… (Stewards) asks before wiping a part.
 */
export async function handleLanternCommand(ctx) {
  const { res, interaction, options, member, botToken } = ctx;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const action = options?.find((o) => o.name === 'action')?.value || 'post';
  const uid = resolveUserId(interaction);
  const name = resolveActorName(interaction, 'WLO');
  const site = origin(ctx);
  try {
    if (action === 'theme') {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.theme_denied'));
      return privately(res, themeChoice(await readTheme()));
    }
    if (action === 'sparks') {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.spark_test_denied'));
      const waitUntil = getWaitUntil();
      const post = await readPost();
      if (!post?.channel) return sendEphemeralMessage(res, say('bot_lantern.spark_round_no_post'));
      const round = waitUntil ? await startRound({ channel: post.channel, force: true }) : null;
      if (!round) return sendEphemeralMessage(res, say('bot_lantern.spark_round_busy'));
      waitUntil(runRound(round));
      return sendEphemeralMessage(res, say('bot_lantern.spark_round_started'));
    }
    if (action === 'sparkpic') {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.spark_test_denied'));
      return await doSparkPicPost(ctx, { site });
    }
    if (action === 'sparktest') {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.spark_test_denied'));
      return res.status(200).json({
        type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
        data: sparkTest(-1),
      });
    }
    if (action.startsWith('wipe')) {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.wipe_denied'));
      const part = action === 'wipe' ? 'all' : action.slice('wipe-'.length);
      const keys = WIPE_KEYS[part];
      if (!keys) return sendEphemeralMessage(res, say('bot_lantern.failed'));
      return privately(res, {
        content: say(`bot_lantern.${keys.ask}`),
        components: [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 4,
                custom_id: `lantern:wipe:${part}`,
                label: say(`bot_lantern.${keys.btn}`),
                emoji: { name: '🧹' },
              },
            ],
          },
        ],
      });
    }
    // The game's channel: the one its message is in (Stewards may use /lantern anywhere)
    const post = await readPost();
    const here = interaction.channel_id;
    const steward = isSteward(uid);
    const elsewhere = Boolean(post?.channel) && post.channel !== here;
    const pointThere = () =>
      sendEphemeralMessage(res, say('bot_lantern.use_channel', { channel: `<#${post.channel}>` }));
    if (action === 'album' || action === 'profile') {
      if (elsewhere && !steward) return pointThere();
      if (action === 'profile') return await showProfile(ctx, { uid, name, site });
      return await showAlbum(ctx, { uid, name, site });
    }
    // Posting: anyone in the game's channel; starting it, or moving it: R5s and Stewards
    if (!post?.channel || elsewhere) {
      const c = steward
        ? { isR5: true }
        : await resolveMemberAllianceContext({
            guildId: interaction.guild_id,
            member,
            alliances: {},
            botToken,
          });
      if (!c.isR5 && !c.isGuildAdmin) {
        return elsewhere
          ? pointThere()
          : sendEphemeralMessage(res, say('bot_lantern.post_first_denied'));
      }
    } else if (post.at && Date.now() - post.at < REPOST_MS) {
      // Just posted: point to it rather than move it again
      return sendEphemeralMessage(
        res,
        say('bot_lantern.post_recent', { link: messageLink(interaction.guild_id, post) }),
      );
    }
    return await postHere(ctx, site);
  } catch (err) {
    console.error('Lantern:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

/** A Steward confirmed a wipe (`part`: api/_lantern.js wipe); the message shows the beacon. */
/** The theme picker (Stewards): Automatic, Classic, Christmas, New Year; the current one green. */
function themeChoice(theme, done = false) {
  const named = say(`bot_lantern.theme_${theme.id}`);
  return {
    content: [
      done
        ? say('bot_lantern.theme_set', { theme: named })
        : say('bot_lantern.theme_now', { theme: named }),
      theme.mode === 'auto'
        ? say('bot_lantern.theme_auto_note')
        : say('bot_lantern.theme_fixed_note'),
    ].join('\n'),
    components: [
      {
        type: 1,
        components: THEME_MODES.map((mode) => ({
          type: 2,
          style: mode === theme.mode ? 3 : 2,
          custom_id: `lantern:theme:${mode}`,
          label: say(`bot_lantern.theme_${mode}`),
          emoji: { name: { auto: '📅', classic: '🔥', christmas: '🎄', newyear: '🎆' }[mode] },
        })),
      },
    ],
  };
}

/** A Steward picks the theme: saved, the game's message redrawn, the picker shows it. */
async function doTheme(ctx, { uid, site, mode }) {
  if (!isSteward(uid)) return sendEphemeralMessage(ctx.res, say('bot_lantern.theme_denied'));
  if (!THEME_MODES.includes(mode)) return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  await saveTheme(mode);
  console.log(`Lantern: theme set to ${mode} by a Steward`);
  await afterAnswer(() => refreshPost(site));
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: themeChoice(await readTheme(), true),
  });
}

async function doWipe(ctx, { uid, site, part }) {
  if (!isSteward(uid)) return sendEphemeralMessage(ctx.res, say('bot_lantern.wipe_denied'));
  const known = WIPE_KEYS[part] ? part : 'all';
  const players = await wipe({ part: known });
  console.log(`Lantern: ${known} wiped by a Steward (${players} players)`);
  await afterAnswer(() => refreshPost(site));
  // The question is replaced by the answer, so the button can't be pressed twice
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: { content: say(`bot_lantern.${WIPE_KEYS[known].done}`, { players }), components: [] },
  });
}

// --- The spark round (api/_lantern_round.js, step S2) ---

/** After a stoke: maybe a round, in the game's channel. Errors are logged. */
async function sparksAfterStoke() {
  try {
    const post = await readPost();
    const round = await startRound({ channel: post?.channel });
    if (round) await runRound(round);
  } catch (err) {
    console.error('Spark round:', err.message);
  }
}

/** 🏮 in a round (lantern:catch:<round>:<col>): privately, what the lantern caught. */
async function doCatch(ctx, { uid, name, customId }) {
  const [, , roundId, col] = customId.split(':');
  const out = await catchSpark({ roundId, col: Number(col), uid, name });
  if (out.result === 'taken') {
    return sendEphemeralMessage(ctx.res, say('bot_lantern.spark_taken', { name: out.by }));
  }
  if (out.result !== 'caught') {
    return sendEphemeralMessage(ctx.res, say(`bot_lantern.spark_${out.result}_round`));
  }
  const lines = [say('bot_lantern.spark_caught_you', { xp: CATCH_XP })];
  if (out.shiny) {
    lines.push(
      say('bot_lantern.spark_shiny_you', {
        sticker: out.shiny.sticker.name,
        rarity: rarityName(out.shiny.rarity),
        xp: out.shiny.xp,
      }),
    );
  }
  lines.push(levelLine(out.xpTotal, out.xp));
  return sendEphemeralMessage(ctx.res, lines.join('\n'));
}

// --- The spark round's layout test (api/_lantern_sparks.js) ---

/** The test message at a step (-1 before a run, STEPS when over). */
function sparkTest(step, seed = 0, start = 0) {
  const header =
    step < 0
      ? say('bot_lantern.spark_test_header')
      : step >= STEPS
        ? say('bot_lantern.spark_test_over')
        : say('bot_lantern.spark_test_running', { step: step + 1, steps: STEPS });
  return sparkMessage({ seed, start, step, header, run: say('bot_lantern.spark_test_run') });
}

/**
 * ▶ Run (Stewards): a new round shown at once, then edited every STEP_MS after the answer
 * (Discord's own edit of the message pressed, through the press's token). Without Vercel's
 * waitUntil (tests) only the first step is shown.
 */
async function doSparkRun(ctx, { uid }) {
  if (!isSteward(uid)) return sendEphemeralMessage(ctx.res, say('bot_lantern.spark_test_denied'));
  const { application_id: app, token } = ctx.interaction;
  const seed = Math.floor(Math.random() * 2 ** 31);
  const start = Date.now();
  const waitUntil = getWaitUntil();
  if (waitUntil && app && token) {
    const url = `${API}/webhooks/${app}/${token}/messages/@original`;
    const send = (body) =>
      fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(2500),
      }).catch(() => null);
    waitUntil(
      (async () => {
        for (let step = 1; step <= STEPS; step++) {
          const wait = start + step * STEP_MS - Date.now();
          if (wait > 0) await new Promise((r) => setTimeout(r, wait));
          let sent = await send(sparkTest(step, seed, start));
          if (sent?.status === 429) {
            // Discord asked to slow down: once more after the wait it names
            const after = Number((await sent.json().catch(() => ({}))).retry_after) || 1;
            await new Promise((r) => setTimeout(r, Math.min(after, 2) * 1000));
            sent = await send(sparkTest(step, seed, start));
          }
          if (sent && !sent.ok) console.warn('Spark test edit:', step, sent.status);
        }
      })(),
    );
  }
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: sparkTest(0, seed, start),
  });
}

// --- The picture version of the test (api/_lantern_sparkpic.js): the round drawn on the
// beacon's scene, in the classic layout (picture, then buttons), coloured lanterns ---

const PIC_STEPS = STEPS;

/** The picture test's message at a step (-1 before a run): embed, picture, buttons. */
function sparkPicMessage({ step, seed = 0, start = 0, filename, drawnMs = null }) {
  const running = step >= 0 && step < PIC_STEPS;
  const header =
    step < 0
      ? say('bot_lantern.spark_pic_header')
      : step >= PIC_STEPS
        ? say('bot_lantern.spark_test_over')
        : say('bot_lantern.spark_test_running', { step: step + 1, steps: PIC_STEPS });
  return {
    embeds: [
      {
        color: 0xf0812a,
        description: header,
        image: { url: `attachment://${filename}` },
        ...(drawnMs !== null
          ? { footer: { text: say('bot_lantern.spark_pic_drawn', { ms: drawnMs }) } }
          : {}),
      },
    ],
    components: [
      {
        type: 1,
        components: LANTERN_EMOJI.map((emoji, col) => ({
          type: 2,
          style: 2,
          custom_id: `lantern:spark:p:${col}:${seed}:${start}`,
          emoji: { name: emoji },
        })),
      },
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 3,
            custom_id: 'lantern:sparkgo:p',
            label: say('bot_lantern.spark_test_run'),
            emoji: { name: '▶️' },
            disabled: running,
          },
        ],
      },
    ],
    attachments: [{ id: 0, filename }],
  };
}

/** Draws a step and edits the message the interaction token belongs to. Returns the response. */
async function sendSparkPic(interaction, { site, theme, step, seed = 0, start = 0 }) {
  const t = Date.now();
  const webp = await drawSparkFrame({ site, theme, seed, step, steps: PIC_STEPS });
  const filename = `sparks-${Math.max(step, 0)}-${seed}.webp`;
  const body = new FormData();
  body.append(
    'payload_json',
    JSON.stringify(sparkPicMessage({ step, seed, start, filename, drawnMs: Date.now() - t })),
  );
  body.append('files[0]', new Blob([webp], { type: 'image/webp' }), filename);
  const url = `${API}/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`;
  return fetch(url, { method: 'PATCH', body, signal: AbortSignal.timeout(4000) });
}

/** /lantern action:sparkpic: "thinking…" at once, then the first picture (no sparks). */
async function doSparkPicPost(ctx, { site }) {
  const { interaction, res } = ctx;
  const waitUntil = interaction.application_id && interaction.token ? getWaitUntil() : null;
  if (!waitUntil) return sendEphemeralMessage(res, say('bot_lantern.failed'));
  const theme = (await readTheme()).id;
  waitUntil(
    sendSparkPic(interaction, { site, theme, step: -1 })
      .then((r) => !r.ok && console.warn('Spark picture test:', r.status))
      .catch((err) => console.warn('Spark picture test:', err.message)),
  );
  return res
    .status(200)
    .json({ type: InteractionResponseType.DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE });
}

/** ▶ Run under the picture test (Stewards): a picture every STEP_MS, after the answer. */
async function doSparkPicRun(ctx, { uid, site }) {
  if (!isSteward(uid)) return sendEphemeralMessage(ctx.res, say('bot_lantern.spark_test_denied'));
  const { interaction } = ctx;
  const waitUntil = interaction.application_id && interaction.token ? getWaitUntil() : null;
  if (!waitUntil) return sendEphemeralMessage(ctx.res, say('bot_lantern.failed'));
  const theme = (await readTheme()).id;
  const seed = Math.floor(Math.random() * 2 ** 31);
  const start = Date.now();
  waitUntil(
    (async () => {
      for (let step = 0; step <= PIC_STEPS; step++) {
        const wait = start + step * STEP_MS - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        try {
          const sent = await sendSparkPic(interaction, { site, theme, step, seed, start });
          if (!sent.ok) console.warn('Spark picture edit:', step, sent.status);
        } catch (err) {
          console.warn('Spark picture edit:', step, err.message);
        }
      }
    })(),
  );
  return ctx.res.status(200).json({ type: InteractionResponseType.DEFERRED_UPDATE_MESSAGE });
}

/** 🏮 lantern:spark:<variant>:<col>:<seed>:<start>: privately, caught or not. */
function sparkCatch(ctx, customId) {
  const [, , key, col, seed, start] = customId.split(':');
  const result = catchAt(Number(seed), Number(start), Number(col), Date.now());
  if (key === 'p' && (result === 'caught' || result === 'missed')) {
    const lantern = LANTERN_EMOJI[Number(col)] || '🏮';
    return sendEphemeralMessage(ctx.res, say(`bot_lantern.spark_pic_${result}`, { lantern }));
  }
  const variant = VARIANTS[key]?.name || '?';
  return sendEphemeralMessage(
    ctx.res,
    say(`bot_lantern.spark_${result}`, { col: Number(col) + 1, variant }),
  );
}

/** Posts the game's message in this channel, removes the old one, pins the new one. */
async function postHere(ctx, site) {
  const channel = ctx.interaction.channel_id;
  const token = process.env.DISCORD_BOT_TOKEN;
  const auth = { Authorization: `Bot ${token}` };
  const now = Date.now();
  const [{ beacon }, theme] = await Promise.all([readBeacon(), readTheme({ now })]);
  const sent = await sendMessage(channel, gameMessage(beacon, now, site, theme.id));
  if (!sent.ok) return sendEphemeralMessage(ctx.res, say('bot_lantern.post_failed'));
  const message = (await sent.json()).id;
  const old = await readPost();
  await savePost({ channel, message, at: Date.now() });
  await saveShown(shownAs(beacon, now, theme.id));
  if (old?.channel && old?.message && old.message !== message) {
    await fetch(`${API}/channels/${old.channel}/messages/${old.message}`, {
      method: 'DELETE',
      headers: auth,
      signal: AbortSignal.timeout(3000),
    }).catch(() => null);
  }
  const pinned = await fetch(`${API}/channels/${channel}/pins/${message}`, {
    method: 'PUT',
    headers: auth,
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  return sendEphemeralMessage(
    ctx.res,
    say('bot_lantern.posted', { pinned: pinned?.ok ? say('bot_lantern.posted_pinned') : '' }),
  );
}
