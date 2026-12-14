// api/_bot_lantern.js
// Keep the Lantern Lit in Discord (owner, 2026-12-14; docs/LANTERN-PLAN.md, step L1), on
// WLO's server only. The rules and the store: api/_lantern.js.
//
//   - The game's message: the beacon (its picture, oil, level, who stoked last, when it goes
//     cold) with Stoke, Claim (while a sticker waits) and My album. Posted by an R5 or Steward
//     with /lantern action:post in the channel; posting again moves it (the old one is
//     removed) and pins it. It's in English, as every shared post.
//   - Each press answers privately (only the presser sees it, in their language): what the
//     stoke did and the XP, the sticker claimed, or the album. The message is then edited in
//     place for everyone (after the answer where Vercel allows it).
//   - /lantern on its own: the beacon privately, with the same buttons (the message may be
//     far up a busy channel); action:album: the album.
//   - action:wipe (Stewards): after a confirm button, a fresh start for everyone (beacon,
//     XP, stickers), so the numbers can be tried live and changed.
//   - One cooldown for everyone (owner, R1): after a stoke nobody stokes until it ends, and
//     the next stoke must be someone else's (a cold beacon can be relit by anyone).

import { InteractionResponseType } from 'discord-interactions';
import { resolveActorName, resolveUserId, sendEphemeralMessage } from './_bot_common.js';
import { resolveMemberAllianceContext } from './_bot_roles.js';
import { sendMessage } from './_discord_send.js';
import { getWaitUntil } from './_after_response.js';
import { inLocale, say, sayCount } from './_messages.js';
import { isSteward } from './_stewards.js';
import { LANTERN_SET, STICKERS } from './_lantern_stickers.js';
import {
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
  savePost,
  stokesFor,
  stoke,
  wipe,
  dailyCopy,
} from './_lantern.js';

const API = 'https://discord.com/api/v10';
const GOLD = 0xb8975a;
const RARITY_ICON = { common: '⬜', uncommon: '🟩', rare: '🟦', epic: '🟪', relic: '🟨' };
const STATE_COLOR = { roaring: 0xf59e0b, steady: 0xd97706, smoldering: 0x9a3412, cold: 0x57534e };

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
function beaconEmbed(b, now, site) {
  const fuel = fuelAt(b, now);
  const state = beaconState(fuel);
  const cold = coldAt(b, now);
  const lines = [
    `**${say(`bot_lantern.state_${state}`)}**`,
    say('bot_lantern.oil', { bar: bar(fuel), n: Math.round(fuel) }),
    say('bot_lantern.level_line_shared', {
      level: b.level,
      every: duration(cooldownMs(b.level)),
    }),
    say('bot_lantern.next_level', {
      n: stokesFor(b.level + 1) - b.stokes,
      level: b.level + 1,
    }),
  ];
  if (cold) {
    lines.push(say('bot_lantern.cold_at', { when: ts(cold) }));
    if (b.litSince) lines.push(say('bot_lantern.burning_since', { when: ts(b.litSince) }));
  } else if (b.at) {
    lines.push(say('bot_lantern.cold_since', { when: ts(b.at + b.fuel / burnPerMs(b.level)) }));
  }
  if (b.last) lines.push(say('bot_lantern.last', { name: b.last.name, when: ts(b.last.at) }));
  // The shared cooldown: when the next stoke opens (a cold beacon can be relit right away)
  if (cold && b.next > now) lines.push(say('bot_lantern.next_open', { when: ts(b.next) }));
  else if (cold) lines.push(say('bot_lantern.next_ready'));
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
    color: STATE_COLOR[state],
    description: lines.join('\n'),
    image: { url: `${site}/images/lantern/brazier-${state}.webp` },
    footer: { text: say('bot_lantern.footer') },
  };
}

/** Stoke, Claim (while a sticker waits) and My album. */
function buttons(b) {
  const row = [
    {
      type: 2,
      style: 1,
      custom_id: 'lantern:stoke',
      label: say('bot_lantern.btn_stoke'),
      emoji: { name: '🔥' },
    },
  ];
  if (b.drop) {
    row.push({
      type: 2,
      style: 3,
      custom_id: 'lantern:claim',
      label: say('bot_lantern.btn_claim'),
      emoji: { name: b.drop.shiny ? '🌟' : '✨' },
    });
  }
  row.push({
    type: 2,
    style: 2,
    custom_id: 'lantern:album',
    label: say('bot_lantern.btn_album'),
    emoji: { name: '📖' },
  });
  return [{ type: 1, components: row }];
}

/** The game's message for everyone (English, as every shared post). */
const gameMessage = (b, now, site) =>
  inLocale('en', () => {
    const rows = buttons(b);
    // The page (portal/lantern.html, step L2): the beacon larger and the album as a book
    rows[0].components.push({
      type: 2,
      style: 5,
      url: `${site}/lantern.html`,
      label: say('bot_lantern.btn_page'),
    });
    return { embeds: [beaconEmbed(b, now, site)], components: rows };
  });

/** The shared message brought up to date (after a stoke or a claim). Errors are logged. */
export async function refreshPost(site, env = process.env) {
  try {
    const post = await readPost({ env });
    if (!post?.channel || !post?.message) return;
    const { beacon } = await readBeacon({ env });
    const res = await sendMessage(post.channel, gameMessage(beacon, Date.now(), site), {
      messageId: post.message,
    });
    if (!res.ok) console.error('Lantern: the message could not be edited:', res.status);
  } catch (err) {
    console.error('Lantern: the message could not be edited:', err.message);
  }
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

// --- Buttons: lantern:stoke | lantern:claim | lantern:album ---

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
    if (action === 'wipe') return await doWipe(ctx, { uid, site });
    return await showAlbum(ctx, { uid, name, site });
  } catch (err) {
    console.error('Lantern:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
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
        title: `${shiny ? '🌟 ' : ''}[${LANTERN_SET.alliance}] ${sticker.name}`,
        color: GOLD,
        description: `${text}\n${levelLine(xpTotal, xp)}`,
        ...(sticker.image
          ? { thumbnail: { url: `${site}/images/lantern/stickers/${sticker.id}.webp` } }
          : {}),
      },
    ],
  });
}

/** The album as text, rarest first: the stickers held (×2, ✦ Shiny) and ??? for the rest. */
async function showAlbum(ctx, { uid, name }) {
  const [p, stickers] = await Promise.all([readPlayer(uid), currentStickers()]);
  const have = Object.keys(p.stickers).length;
  const shiny = Object.values(p.stickers).filter((s) => s.shiny).length;
  const rows = [...RARITIES].reverse().flatMap((r) => {
    const set = stickers.filter((s) => s.rarity === r);
    if (!set.length) return [];
    const names = set.map((s) => {
      const got = p.stickers[s.id];
      if (!got) return say('bot_lantern.album_missing');
      return `**${s.name}**${s.rank === 'R5' ? ' 👑' : ''}${got.shiny ? ' ✦' : ''}${got.n > 1 ? ` ×${got.n}` : ''}`;
    });
    return [`${RARITY_ICON[r]} ${rarityName(r)}: ${names.join(', ')}`];
  });
  return privately(ctx.res, {
    embeds: [
      {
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
          '',
          ...rows,
          ...(have ? [] : ['', say('bot_lantern.album_empty')]),
        ].join('\n'),
      },
    ],
  });
}

// --- /lantern [action: album | post] ---

export async function handleLanternCommand(ctx) {
  const { res, interaction, options, member, botToken } = ctx;
  const refused = refusal(ctx);
  if (refused) return sendEphemeralMessage(res, refused);
  const action = options?.find((o) => o.name === 'action')?.value || 'show';
  const uid = resolveUserId(interaction);
  const name = resolveActorName(interaction, 'WLO');
  const site = origin(ctx);
  try {
    if (action === 'album') return await showAlbum(ctx, { uid, name, site });
    if (action === 'post') {
      const c = await resolveMemberAllianceContext({
        guildId: interaction.guild_id,
        member,
        alliances: {},
        botToken,
      });
      if (!c.isR5 && !c.isGuildAdmin && !isSteward(uid)) {
        return sendEphemeralMessage(res, say('bot_lantern.post_denied'));
      }
      return await postHere(ctx, site);
    }
    if (action === 'wipe') {
      if (!isSteward(uid)) return sendEphemeralMessage(res, say('bot_lantern.wipe_denied'));
      return privately(res, {
        content: say('bot_lantern.wipe_ask'),
        components: [
          {
            type: 1,
            components: [
              {
                type: 2,
                style: 4,
                custom_id: 'lantern:wipe',
                label: say('bot_lantern.btn_wipe'),
                emoji: { name: '🧹' },
              },
            ],
          },
        ],
      });
    }
    // The beacon privately, with the buttons, and the player's level
    const [{ beacon }, p] = await Promise.all([readBeacon(), readPlayer(uid)]);
    const now = Date.now();
    return privately(res, {
      content: say('bot_lantern.your_level', { level: p.level, into: p.into, need: p.need }),
      embeds: [beaconEmbed(beacon, now, site)],
      components: buttons(beacon),
    });
  } catch (err) {
    console.error('Lantern:', err);
    return sendEphemeralMessage(res, say('bot_lantern.failed'));
  }
}

/** A Steward confirmed the wipe: everything goes, the message shows a new beacon. */
async function doWipe(ctx, { uid, site }) {
  if (!isSteward(uid)) return sendEphemeralMessage(ctx.res, say('bot_lantern.wipe_denied'));
  const players = await wipe();
  console.log(`Lantern: wiped by a Steward (${players} players cleared)`);
  await afterAnswer(() => refreshPost(site));
  // The question is replaced by the answer, so the button can't be pressed twice
  return ctx.res.status(200).json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: { content: say('bot_lantern.wiped', { players }), components: [] },
  });
}

/** Posts the game's message in this channel, removes the old one, pins the new one. */
async function postHere(ctx, site) {
  const channel = ctx.interaction.channel_id;
  const token = process.env.DISCORD_BOT_TOKEN;
  const auth = { Authorization: `Bot ${token}` };
  const { beacon } = await readBeacon();
  const sent = await sendMessage(channel, gameMessage(beacon, Date.now(), site));
  if (!sent.ok) return sendEphemeralMessage(ctx.res, say('bot_lantern.post_failed'));
  const message = (await sent.json()).id;
  const old = await readPost();
  await savePost({ channel, message });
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
