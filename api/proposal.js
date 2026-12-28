// api/proposal.js
// Leaders' proposals from the web planners -> the war-room Discord channel, for a Steward
// to approve. Requires a login pass (api/_tokens.js), checks size and shape, and limits
// R4/R5 to a few proposals per day.
// Also hosts: alliance pictures (api/_alliance_images.js; /alliance-images/* via vercel.json)
// and new stickers from Steward Tools (api/_lantern_new.js: ?new_sticker=, type lantern_sticker*)
// and the game's frames and portraits (/game-art/*, api/_game_art.js). See docs/API-MAP.md.
import { sendForm } from './_discord_send.js';
import { verifySessionToken } from './_tokens.js';
import { isSteward } from './_stewards.js';
import { freshSession } from './_session_fresh.js';
import { inLanguage, say, utcTime } from './_messages.js';
import {
  isGistConfigured,
  readGist,
  gistJson,
  updateGist,
  isTestDeployment,
  TEST_PROPOSAL_FIELD,
} from './_gist.js';
import { isImageRequest, handleImageRequest } from './_alliance_images.js';
import { serveGameArt } from './_game_art.js';
import { overrideCorrected, overridesOnHold } from './_cycle_clock.js';
import { defendingAlliance } from './_rotation_schedule.js';
import { MAX_IDS, canSeal, idPatternFor, knownAsText, resolveProposalIds } from './_blacklist.js';
import s2Squares from './_cities_s2_data.js';
import { SEASON2_SQUARE, proposalSeason } from './_map_seasons.js';
import s1Cities from './_cities_data.js';
import { withUsage } from './_usage.js';
import { store } from './_map_session.js';
import { BLUEPRINT_VERSION, changeLines, proposalChanges } from './_standings_proposal.js';

const POOL_LIMITS = {
  commanders_will: 5,
  loyal_servant: 10,
  followers_heart: 20,
};

const CHEST_VALUES = {
  commanders_will: { diamonds: 8800, tickets: 44 },
  loyal_servant: { diamonds: 4400, tickets: 40 },
  followers_heart: { diamonds: 1600, tickets: 36 },
};

// Who may send proposals (owner decision): R4 and R5 leaders, and Stewards.
const PROPOSAL_ROLES = ['R4', 'R5'];
// Anti-spam (owner decision): R4/R5 may send 5 proposals per 24 hours; Stewards have no limit.
const DAILY_LIMIT = 5;
const DAY_MS = 24 * 3600 * 1000;
const LOG_FILE = 'proposal-log.json';

/** This site's address (the test site's own pictures on the test site), never another host. */
const siteOf = (req) =>
  String(req.headers?.host || '').toLowerCase() === 'dev.la-s78.app'
    ? 'https://dev.la-s78.app'
    : 'https://la-s78.app';

function handler(req, res) {
  return inLanguage(req, () => respond(req, res));
}

async function respond(req, res) {
  // Alliance images (api/_alliance_images.js) and our copies of the game's frames and
  // default portraits (api/_game_art.js) share this endpoint.
  const gameArt = req.method === 'GET' && req.query?.game_art;
  // The lantern's Discord picture during an event (api/_lantern_eventpic.js, /lantern-pic/*),
  // loaded only when asked for: drawing pictures needs more code than the rest of this endpoint
  const lanternPic = req.method === 'GET' && req.query?.lantern_pic;
  if (gameArt || lanternPic || isImageRequest(req)) {
    try {
      const out = lanternPic
        ? await (
            await import('./_lantern_eventpic.js')
          ).serveLanternPic(String(lanternPic), {
            site: siteOf(req),
          })
        : gameArt
          ? await serveGameArt(String(gameArt))
          : await handleImageRequest(req);
      if (out.image) {
        res.setHeader('Content-Type', out.contentType);
        res.setHeader('Cache-Control', out.cache);
        if (out.cdnCache) res.setHeader('Vercel-CDN-Cache-Control', out.cdnCache);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(out.status).send(out.image);
      }
      res.setHeader('Cache-Control', 'no-store');
      return res.status(out.status).json(out.json);
    } catch (err) {
      console.error('Alliance images failed:', err);
      return res.status(500).json({ error: say('api_alliance_images.failed') });
    }
  }

  // The Lantern's stored fires through the site (/lantern-fire/*, api/_lantern_store.js)
  if (req.method === 'GET' && req.query?.lantern_fire) {
    const { passStoredFire } = await import('./_lantern_store.js');
    return passStoredFire(String(req.query.lantern_fire), res);
  }

  // The tip jar (api/_tip_jar.js): the lantern's total, and Ko-fi's webhook for each tip
  if ((req.method === 'GET' && req.query?.tip_jar) || (req.method === 'POST' && req.query?.kofi)) {
    const { handleTipJar } = await import('./_tip_jar.js');
    return handleTipJar(req, res);
  }

  // New stickers from Steward Tools (api/_lantern_new.js), loaded only when asked for
  if (
    (req.method === 'GET' && req.query?.new_sticker) ||
    (req.method === 'POST' && String(req.body?.type || '').startsWith('lantern_sticker'))
  ) {
    const { handleNewSticker } = await import('./_lantern_new.js');
    return handleNewSticker(req, res, {
      verify: (token) => verifySessionToken(token, process.env.DISCORD_BOT_TOKEN),
      isSteward,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const botToken = process.env.DISCORD_BOT_TOKEN;
  if (!botToken) {
    return res.status(500).json({ error: 'Bot token missing from server configuration.' });
  }

  // 1. Who is sending: the signed login pass from /api/verify (never the name the page sends).
  const authHeader = String(req.headers?.authorization || '');
  const session = await freshSession(
    verifySessionToken(authHeader.replace(/^Bearer\s+/i, ''), botToken),
  );
  if (!session) {
    return res.status(401).json({
      error: say('api_proposals.login_required'),
      code: 'login_required',
    });
  }
  const steward = isSteward(session.uid);
  if (!steward && !PROPOSAL_ROLES.includes(session.role)) {
    return res.status(403).json({ error: say('api_proposals.leaders_only'), code: 'not_allowed' });
  }

  // 2. Size and shape.
  const payload = req.body || {};
  const problem = validateProposal(payload);
  if (problem) {
    return res.status(problem.status).json({ error: problem.error, code: 'invalid' });
  }

  // 3. Daily limit (Stewards have none). Fails closed: if the log can't be read, nothing is sent.
  let log = null;
  // One of a person's proposals at a time (2026-12-24: several sent together each read the
  // log before any was counted, so all went out however many the limit allowed). Without the
  // store, as before.
  const sending = `proposal:sending:${session.uid}`;
  let held = false;
  if (!steward) {
    try {
      const [got] = await store([['SET', sending, '1', 'NX', 'PX', '20000']]);
      if (got !== 'OK') {
        return res.status(429).json({ error: say('api_proposals.limit_check_failed') });
      }
      held = true;
    } catch (err) {
      if (err.code !== 'no_store') console.warn('Proposal turn not kept:', err.message);
    }
  }
  const release = () => (held ? store([['DEL', sending]]).catch(() => {}) : null);
  if (!steward) {
    try {
      log = await readProposalLog();
    } catch (err) {
      console.error('Proposal log could not be read:', err.message);
      await release();
      return res.status(503).json({
        error: say('api_proposals.limit_check_failed'),
      });
    }
    const mine = log.entries.filter((e) => e.uid === session.uid);
    if (mine.length >= DAILY_LIMIT) {
      const nextAt = Math.floor((Math.min(...mine.map((e) => e.at)) + DAY_MS) / 1000);
      await release();
      return res.status(429).json({
        error: say('api_proposals.daily_limit', { max: DAILY_LIMIT, when: utcTime(nextAt * 1000) }),
        code: 'daily_limit',
        nextAt,
      });
    }
  }

  // 4. Send it to Discord, with the verified name (and a Discord mention, which doesn't ping
  // inside an embed) as the submitter.
  const submitter = { name: session.name, uid: session.uid };
  let result;
  try {
    result = await dispatchProposal(payload, botToken, submitter);
  } catch (err) {
    await release();
    throw err;
  }

  // 5. Count it only once it has actually been sent. If the log can't be saved, the proposal
  // has still gone out; it just isn't counted.
  if (log && result.status === 200) {
    try {
      // Added to the log as stored when saving (updateGist): a proposal from someone else at
      // the same moment must not drop this entry, or the daily limit could be dodged.
      const entry = { uid: session.uid, at: Date.now() };
      await updateGist((gist) => ({
        files: { [LOG_FILE]: { entries: [...recentEntries(gist), entry] } },
        description: `Proposal by ${session.name}`,
      }));
    } catch (err) {
      console.error('Proposal sent, but the proposal log could not be saved:', err.message);
    }
  }
  await release();
  return res.status(result.status).json(result.json);
}

/** The proposal log, keeping only the last 24 hours. Throws if the Gist can't be read. */
async function readProposalLog() {
  if (!isGistConfigured()) return { entries: [] };
  return { entries: recentEntries(await readGist({ timeoutMs: 4000 })) };
}

/** The proposal log's entries from the last 24 hours. */
function recentEntries(gist) {
  const stored = gistJson(gist, LOG_FILE, { entries: [] });
  const since = Date.now() - DAY_MS;
  return Array.isArray(stored.entries)
    ? stored.entries.filter((e) => e && e.uid && Number(e.at) > since)
    : [];
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const shortText = (v, max) =>
  v === undefined || v === null || (typeof v === 'string' && v.length <= max);
const smallInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/**
 * Rejects proposals that are too big or the wrong shape. Limits are generous: they stop
 * spam and malformed data, not normal use. Returns { status, error } or null.
 */
export function validateProposal(payload) {
  if (!isObj(payload)) return { status: 400, error: 'Invalid proposal.' };
  if (Buffer.byteLength(JSON.stringify(payload)) > 3.5 * 1024 * 1024) {
    return { status: 413, error: say('api_proposals.too_large') };
  }
  if (!shortText(payload.notes, 500))
    return { status: 400, error: say('api_proposals.notes_limit') };

  const type = payload.type || (payload.changes ? 'map' : null);
  const bad = (what) => ({ status: 400, error: `Invalid ${what}.` });
  if (type === 'rewards') {
    const d = payload.distribution;
    if (!Array.isArray(d) || d.length > 50) return bad('reward tiers');
    for (const tier of d) {
      if (!isObj(tier) || !smallInt(tier.min_rank, 1, 1000) || !smallInt(tier.max_rank, 1, 1000)) {
        return bad('reward tier ranks');
      }
      if (!isObj(tier.chests) || !Object.values(tier.chests).every((n) => smallInt(n, 0, 1000))) {
        return bad('reward tier chests');
      }
    }
  } else if (type === 'map') {
    const c = payload.changes;
    if (!isObj(c) || Object.keys(c).length > 1000) return bad('map changes');
    // (squares of one season's map, and plain short tags: api/_map_seasons.js)
    if (!proposalSeason(c, s1Cities)) return bad('map change');
    if (payload.image !== undefined && payload.image !== null) {
      if (typeof payload.image !== 'string' || !payload.image.startsWith('data:image/'))
        return bad('map image');
      if (payload.image.length > 3 * 1024 * 1024)
        return { status: 413, error: say('api_proposals.image_too_large') };
    }
  } else if (type === 'alliance') {
    const a = payload.alliances;
    if (!isObj(a) || Object.keys(a).length > 200) return bad('alliances');
    if (Object.keys(a).some((tag) => tag.length > 20)) return bad('alliance tag');
    const b = payload.blacklist;
    if (b !== undefined && b !== null) {
      if (!isObj(b)) return bad('blacklist');
      for (const list of [b.players, b.alliances]) {
        if (list === undefined) continue;
        if (!Array.isArray(list) || list.length > 1000 || !list.every((x) => shortText(x, 64))) {
          return bad('blacklist');
        }
      }
    }
    if (
      payload.diff !== undefined &&
      (!Array.isArray(payload.diff) || payload.diff.length > 2000)
    ) {
      return bad('change list');
    }
  } else if (type === 'blacklist') {
    const d = payload.diff;
    if (!Array.isArray(d) || d.length === 0 || d.length > 200) return bad('blacklist changes');
    for (const c of d) {
      if (
        !isObj(c) ||
        !['add', 'remove', 'id'].includes(c.action) ||
        !['players', 'alliances'].includes(c.category) ||
        typeof c.target !== 'string' ||
        !c.target.trim() ||
        c.target.length > 64
      ) {
        return bad('blacklist change');
      }
      // An in-game ID (optional; 'id' gives one to a player or alliance already listed; an
      // alliance's 'id' without one asks for it to be found by its tag)
      if (c.id !== undefined && !idPatternFor(c.category).test(String(c.id))) {
        return bad('ID');
      }
      if (c.action === 'id' && c.category === 'players' && c.id === undefined) {
        return bad('player ID');
      }
    }
    if (d.filter((c) => c.id !== undefined).length > MAX_IDS) return bad('IDs');
  } else if (type === 'override') {
    // Weeks 1 and 2 only (2026-12-23): the swap moves the week's alliance to Week 3, so
    // "Week 3" undid itself and "Week 4" wiped Week 3's holder
    if (!smallInt(Number(payload.targetWeek), 1, 2) || !shortText(payload.threatName, 64)) {
      return bad('defense override');
    }
    if (![undefined, null, 'swap', 'buyout'].includes(payload.action))
      return bad('defense override');
    if (!shortText(payload.displacedAlly, 20) || !shortText(payload.action, 20))
      return bad('defense override');
  }
  return null;
}

/** Adds the test marker to a proposal's message on a test deployment (dev.la-s78.app). */
function markTest(embed) {
  if (!isTestDeployment()) return embed;
  return {
    ...embed,
    title: `🧪 TEST · ${embed.title}`,
    fields: [
      ...(embed.fields || []),
      {
        name: TEST_PROPOSAL_FIELD,
        value:
          "Sent from the test site (test data). It can't be approved and changes nothing live.",
        inline: false,
      },
    ],
  };
}

/** Where a proposal posts: the given channel, or TEST_CHANNEL_ID on a test deployment. */
function proposalChannel(liveChannelId) {
  if (!isTestDeployment()) return liveChannelId;
  if (!process.env.TEST_CHANNEL_ID) {
    throw new Error('Test proposals need TEST_CHANNEL_ID (a Discord channel for tests).');
  }
  return process.env.TEST_CHANNEL_ID;
}

/**
 * Posts one proposal to Discord. Returns { status, json } (the endpoint's reply).
 * @param {{name: string, uid: string}} submitter verified sender, from the login pass
 */
const result = (status, json) => ({ status, json });

export async function dispatchProposal(payload, botToken, submitter) {
  const nowUnix = Math.floor(Date.now() / 1000);
  const submitterValue = `\`${submitter.name}\` (<@${submitter.uid}>)`;

  // Fallback: If legacy map.js didn't specify type, infer 'map' from 'changes'
  const type = payload.type || (payload.changes ? 'map' : null);

  try {
    switch (type) {
      // ======================================================================
      // 1. REWARDS DISTRIBUTION PROPOSAL
      // ======================================================================
      case 'rewards': {
        const { notes, timestamp, distribution } = payload;

        if (!Array.isArray(distribution) || distribution.length === 0) {
          return result(400, { error: 'Invalid distribution payload.' });
        }

        const totals = { commanders_will: 0, loyal_servant: 0, followers_heart: 0 };
        distribution.forEach((tier) => {
          const count = Math.max(1, tier.max_rank - tier.min_rank + 1);
          totals.commanders_will += (tier.chests?.commanders_will || 0) * count;
          totals.loyal_servant += (tier.chests?.loyal_servant || 0) * count;
          totals.followers_heart += (tier.chests?.followers_heart || 0) * count;
        });

        if (
          totals.commanders_will > POOL_LIMITS.commanders_will ||
          totals.loyal_servant > POOL_LIMITS.loyal_servant ||
          totals.followers_heart > POOL_LIMITS.followers_heart
        ) {
          return result(400, {
            error: say('api_proposals.pool_limits', {
              gold: totals.commanders_will,
              gold_max: POOL_LIMITS.commanders_will,
              purple: totals.loyal_servant,
              purple_max: POOL_LIMITS.loyal_servant,
              blue: totals.followers_heart,
              blue_max: POOL_LIMITS.followers_heart,
            }),
          });
        }

        const tierFields = distribution.map((tier) => {
          const isSingle = tier.min_rank === tier.max_rank;
          const rankRange = isSingle
            ? `Rank ${tier.min_rank}`
            : `Rank ${tier.min_rank}–${tier.max_rank}`;
          const count = Math.max(1, tier.max_rank - tier.min_rank + 1);

          const d =
            tier.chests.commanders_will * CHEST_VALUES.commanders_will.diamonds +
            tier.chests.loyal_servant * CHEST_VALUES.loyal_servant.diamonds +
            tier.chests.followers_heart * CHEST_VALUES.followers_heart.diamonds;

          const t =
            tier.chests.commanders_will * CHEST_VALUES.commanders_will.tickets +
            tier.chests.loyal_servant * CHEST_VALUES.loyal_servant.tickets +
            tier.chests.followers_heart * CHEST_VALUES.followers_heart.tickets;

          return {
            name: `🏆 ${rankRange} (${count}${count === 1 ? ' Alliance' : ' Alliances'})`,
            value: `🟡 ×${tier.chests.commanders_will} | 🟣 ×${tier.chests.loyal_servant} | 🔵 ×${tier.chests.followers_heart}\n💎 **${d.toLocaleString()}** Diamonds | 🎫 **${t.toLocaleString()}** Tickets *(base)*`,
            inline: false,
          };
        });

        const poolUsage = `🟡 Gold: **${totals.commanders_will}**/${POOL_LIMITS.commanders_will}  |  🟣 Purple: **${totals.loyal_servant}**/${POOL_LIMITS.loyal_servant}  |  🔵 Blue: **${totals.followers_heart}**/${POOL_LIMITS.followers_heart}`;
        const submitTimestamp = timestamp
          ? Math.floor(new Date(timestamp).getTime() / 1000)
          : nowUnix;

        const embed = {
          title: '👑 Alliance Reward Distribution Proposal',
          color: 0xb8975a,
          description: notes ? `*"${notes}"*` : '*No additional notes provided.*',
          fields: [
            { name: '👤 Submitter', value: submitterValue, inline: true },
            { name: '⏱️ Submitted', value: `<t:${submitTimestamp}:R>`, inline: true },
            { name: '📊 Pool Capacity', value: poolUsage, inline: false },
            ...tierFields,
            { name: '⚖️ Status', value: '⏳ **Pending Leadership Review**', inline: false },
          ],
          footer: { text: 'Last Asylum Rewards Proposal' },
          timestamp: new Date().toISOString(),
        };

        const components = [
          {
            type: 1,
            components: [
              {
                type: 2,
                custom_id: 'approve_reward_proposal',
                label: 'Approve Plan',
                style: 3,
                emoji: { name: '✅' },
              },
              {
                type: 2,
                custom_id: 'reject_reward_proposal',
                label: 'Reject Plan',
                style: 4,
                emoji: { name: '❌' },
              },
            ],
          },
        ];

        const formData = new FormData();
        formData.append('payload_json', JSON.stringify({ embeds: [markTest(embed)], components }));

        const jsonBlob = new Blob([JSON.stringify(distribution)], {
          type: 'application/octet-stream',
        });
        formData.append('files[0]', jsonBlob, 'reward-blueprint.dat');

        const channelId = proposalChannel(
          process.env.REWARDS_CHANNEL_ID || process.env.WAR_ROOM_CHANNEL_ID,
        );
        const discordRes = await sendForm(channelId, formData, { token: botToken });

        if (!discordRes.ok) {
          const errorText = await discordRes.text();
          throw new Error(`Discord API Error: ${discordRes.status} - ${errorText}`);
        }

        return result(200, { success: true, message: 'Reward proposal dispatched!' });
      }

      // ======================================================================
      // 2. MAP TERRITORY PROPOSAL
      // ======================================================================
      case 'map': {
        const { notes, changes, image } = payload;
        // Counted here: the sender's own figure isn't shown (2026-12-23)
        const totalChanges = Object.keys(changes || {}).length;

        if (!changes || totalChanges === 0) {
          return result(400, { error: say('api_proposals.no_changes') });
        }

        // Season 2's squares (S2_C4) by their name ("Village C4"): a plan on Season 2's map
        const season2 = Object.keys(changes).some((id) => SEASON2_SQUARE.test(id));
        const placeName = (id) =>
          SEASON2_SQUARE.test(id) ? s2Squares[id]?.name || id : id.replace(/_/g, ' ');
        // As many whole lines as the field holds, then how many more there are (a list cut
        // mid-line read as complete)
        const lines = Object.entries(changes).map(
          ([cityId, shift]) =>
            `• **${placeName(cityId)}**: \`${shift.from ?? 'Unclaimed'}\` ➔ \`${shift.to}\``,
        );
        let shown = 0;
        let length = 0;
        while (shown < lines.length && length + lines[shown].length + 1 <= 960) {
          length += lines[shown].length + 1;
          shown++;
        }
        const changeList =
          lines.slice(0, shown).join('\n') +
          (shown < lines.length
            ? `\n*…and ${lines.length - shown} more (all in the attached file)*`
            : '');

        const embed = {
          title: season2 ? '⚔️ New Season 2 Map Proposal' : '⚔️ New Map Strategy Proposal',
          color: 0x3b82f6,
          description: notes ? `*"${notes}"*` : '*No additional notes provided.*',
          fields: [
            { name: '👤 Submitter', value: submitterValue, inline: true },
            { name: '⏱️ Submitted', value: `<t:${nowUnix}:R>`, inline: true },
            { name: '🗺️ Total Shifts', value: `\`${totalChanges} territories\``, inline: true },
            { name: '⚖️ Status', value: '⏳ **Pending Leadership Review**', inline: false },
            {
              name: 'Proposed Shifts',
              value: changeList,
            },
          ],
          footer: { text: 'Last Asylum Map Proposal' },
          timestamp: new Date().toISOString(),
        };

        if (image) {
          embed.image = { url: 'attachment://map_preview.jpg' };
        }

        const components = [
          {
            type: 1,
            components: [
              {
                type: 2,
                custom_id: 'approve_proposal',
                label: 'Approve Map',
                style: 3,
                emoji: { name: '✅' },
              },
              {
                type: 2,
                custom_id: 'reject_proposal',
                label: 'Reject Map',
                style: 4,
                emoji: { name: '❌' },
              },
            ],
          },
        ];

        const formData = new FormData();
        formData.append('payload_json', JSON.stringify({ embeds: [markTest(embed)], components }));

        const jsonBlob = new Blob([JSON.stringify(changes)], { type: 'application/octet-stream' });
        formData.append('files[0]', jsonBlob, 'strategy-blueprint.dat');

        if (image) {
          const base64Data = image.replace(/^data:image\/\w+;base64,/, '');
          const imageBuffer = Buffer.from(base64Data, 'base64');
          const imageBlob = new Blob([imageBuffer], { type: 'image/jpeg' });
          formData.append('files[1]', imageBlob, 'map_preview.jpg');
        }

        const channelId = proposalChannel(process.env.WAR_ROOM_CHANNEL_ID);
        const discordRes = await sendForm(channelId, formData, { token: botToken });

        if (!discordRes.ok) {
          const errorText = await discordRes.text();
          throw new Error(`Discord API Error: ${discordRes.status} - ${errorText}`);
        }

        return result(200, { success: true, message: 'Map proposal dispatched!' });
      }

      // ======================================================================
      // 3. ALLIANCE & NAP STANDINGS PROPOSAL
      // ======================================================================
      case 'alliance': {
        const { notes, alliances } = payload;

        if (!alliances || typeof alliances !== 'object') {
          return result(400, { error: 'Invalid alliance payload.' });
        }

        // The proposal is its changes, each checked, and nothing else from the list sent
        // (api/_standings_proposal.js): the lines below are exactly what approval saves.
        // (Blacklist changes have their own proposal type, 'blacklist'.)
        const checked = proposalChanges(payload);
        if (checked.error) {
          return result(400, {
            error:
              checked.error === 'none'
                ? 'No standings changes to propose.'
                : 'Invalid standings changes. Reload the page and try again.',
          });
        }
        const lines = changeLines(checked.changes);
        let shiftSummary = '';
        let shown = 0;
        for (const line of lines) {
          if (shown >= 15 || shiftSummary.length + line.length > 940) break;
          shiftSummary += `${shown ? '\n' : ''}${line}`;
          shown++;
        }
        if (lines.length > shown) {
          shiftSummary += `\n*...and ${lines.length - shown} more changes (all in the attached file)*`;
        }

        const totalAlliances = Object.keys(alliances).length;

        const embed = {
          title: '👑 NAP Roster & Alliance Standings Proposal',
          color: 0xb8975a,
          description: notes ? `*"${notes}"*` : '*No additional notes provided.*',
          fields: [
            { name: '👤 Submitter', value: submitterValue, inline: true },
            { name: '⏱️ Submitted', value: `<t:${nowUnix}:R>`, inline: true },
            {
              name: '📊 Total Registered',
              value: `\`${totalAlliances} Alliances\``,
              inline: false,
            },
            {
              name: '📝 Proposed Modifications',
              value: shiftSummary.substring(0, 1024),
              inline: false,
            },
            { name: '⚖️ Status', value: '⏳ **Pending Leadership Review**', inline: false },
          ],
          footer: { text: 'Last Asylum Diplomacy Engine' },
          timestamp: new Date().toISOString(),
        };

        const components = [
          {
            type: 1,
            components: [
              {
                type: 2,
                custom_id: 'approve_alliance_proposal',
                label: 'Approve Standings',
                style: 3,
                emoji: { name: '✅' },
              },
              {
                type: 2,
                custom_id: 'reject_alliance_proposal',
                label: 'Reject',
                style: 4,
                emoji: { name: '❌' },
              },
            ],
          },
        ];

        const formData = new FormData();
        formData.append('payload_json', JSON.stringify({ embeds: [markTest(embed)], components }));

        // The file holds the checked changes only, never the list as sent
        const blueprintData = { v: BLUEPRINT_VERSION, changes: checked.changes };
        const jsonBlob = new Blob([JSON.stringify(blueprintData)], {
          type: 'application/octet-stream',
        });
        formData.append('files[0]', jsonBlob, 'diplomacy-blueprint.dat');

        const channelId = proposalChannel(process.env.WAR_ROOM_CHANNEL_ID);
        const discordRes = await sendForm(channelId, formData, { token: botToken });

        if (!discordRes.ok) {
          const errorText = await discordRes.text();
          throw new Error(`Discord API Error: ${discordRes.status} - ${errorText}`);
        }

        return result(200, { success: true, message: 'Alliance proposal dispatched to Discord!' });
      }

      // ======================================================================
      // 3B. NAP BLACKLIST PROPOSAL (add/remove players and alliances)
      // ======================================================================
      case 'blacklist': {
        const { notes } = payload;
        // Player IDs are looked up first, so Discord shows who they are, never the ID
        // (api/_blacklist.js); without a key to seal them with, they're left out
        const withIds = canSeal()
          ? payload.diff
          : payload.diff.filter((d) => d.action !== 'id').map(({ id, ...d }) => d);
        const { diff, notes: known } = await resolveProposalIds(withIds);
        const lines = withIds
          .map((d, i) => {
            const target = d.category === 'alliances' ? `[${d.target}]` : d.target;
            const what = d.category === 'alliances' ? 'alliance' : 'player';
            const as = knownAsText(known[i], d.category);
            if (d.action === 'id') {
              // An ID that couldn't be used is left out of the proposal
              if (!['found', 'unchecked'].includes(known[i]?.state)) return null;
              return `• 🔎 **ID for** ${what} \`${target}\`${as}`;
            }
            return d.action === 'add'
              ? `• ⚠️ **Add** ${what} \`${target}\`${as}`
              : `• ✅ **Remove** ${what} \`${target}\``;
          })
          .filter(Boolean);
        if (diff.length === 0) {
          return result(400, {
            error: withIds.some((d) => d.category === 'alliances' && !d.id)
              ? 'That alliance wasn’t found in the game by its tag.'
              : 'The ID given isn’t in the game.',
          });
        }
        let changes = lines.slice(0, 20).join('\n');
        if (lines.length > 20) changes += `\n*...and ${lines.length - 20} more changes*`;

        const embed = {
          title: '🚫 NAP Blacklist Proposal',
          color: 0xef4444,
          description: notes ? `*"${notes}"*` : '*No additional notes provided.*',
          fields: [
            { name: '👤 Submitter', value: submitterValue, inline: true },
            { name: '⏱️ Submitted', value: `<t:${nowUnix}:R>`, inline: true },
            { name: '📝 Proposed Changes', value: changes.substring(0, 1024), inline: false },
            { name: '⚖️ Status', value: '⏳ **Pending Leadership Review**', inline: false },
          ],
          footer: { text: 'Last Asylum Diplomacy Engine' },
          timestamp: new Date().toISOString(),
        };

        const components = [
          {
            type: 1,
            components: [
              {
                type: 2,
                custom_id: 'approve_blacklist_proposal',
                label: 'Approve Blacklist',
                style: 3,
                emoji: { name: '✅' },
              },
              {
                type: 2,
                custom_id: 'reject_blacklist_proposal',
                label: 'Reject',
                style: 4,
                emoji: { name: '❌' },
              },
            ],
          },
        ];

        const formData = new FormData();
        formData.append('payload_json', JSON.stringify({ embeds: [markTest(embed)], components }));
        // Only the changes: on approval they are applied to the blacklist as it is then.
        // Player IDs only sealed (api/_blacklist.js): anyone in the channel can open this file
        const blueprintData = {
          diff: diff.map(({ action, category, target, sid, seen }) => ({
            action,
            category,
            target,
            ...(sid ? { sid } : {}),
            ...(seen ? { seen } : {}),
          })),
        };
        formData.append(
          'files[0]',
          new Blob([JSON.stringify(blueprintData)], { type: 'application/octet-stream' }),
          'blacklist-blueprint.dat',
        );

        const channelId = proposalChannel(process.env.WAR_ROOM_CHANNEL_ID);
        const discordRes = await sendForm(channelId, formData, { token: botToken });

        if (!discordRes.ok) {
          const errorText = await discordRes.text();
          throw new Error(`Discord API Error: ${discordRes.status} - ${errorText}`);
        }

        return result(200, { success: true, message: 'Blacklist proposal dispatched to Discord!' });
      }

      // ======================================================================
      // 4. CAPITOL DEFENSE OVERRIDE PROPOSAL
      // ======================================================================
      case 'override': {
        const { notes, targetWeek, threatName, displacedAlly, action } = payload;

        if (!targetWeek || !threatName) {
          return result(400, { error: say('api_proposals.week_and_threat') });
        }
        // No overrides while Kingdom War is on hold (season pauses); and the #1 alliance
        // defends (it was always WLO, written into the code)
        let defender = 'WLO';
        try {
          const gist = await readGist({ timeoutMs: 4000 });
          if (overridesOnHold(gistJson(gist, 'calendar-state.json', {}), Number(targetWeek))) {
            return result(409, { error: say('api_proposals.kvk_on_hold') });
          }
          // Nor for a week a Steward corrected (api/_rotation_fix.js): the correction would hide it
          const corrected = overrideCorrected(
            gistJson(gist, 'calendar-state.json', {}),
            Number(targetWeek),
          );
          if (corrected) {
            return result(409, {
              error: say('api_proposals.week_corrected', {
                week:
                  corrected.clockWeek === 0
                    ? say('api_proposals.off_week_name')
                    : say('api_proposals.week_name', { n: corrected.clockWeek }),
              }),
            });
          }
          defender = defendingAlliance(gistJson(gist, 'map-state.json', {})) || defender;
        } catch (err) {
          console.warn('Override check skipped:', err.message);
        }

        const isBuyout = action === 'buyout';
        const title = isBuyout
          ? '🛡️ Wartime Buyout Declaration (Double Threat)'
          : '⚔️ Matchup Threat Override Declaration';

        const descriptionText = isBuyout
          ? `**Second Threat Override this cycle.** [${defender}] will defend Week ${targetWeek} against **${threatName}**.\n**[${displacedAlly}]** receives a material buyout of **2 Regular Gold + 2 KW Gold** chests across 2 installments.`
          : `[${defender}] will step into **Week ${targetWeek}** for kingdom defense against **${threatName}**.\n**[${displacedAlly}]** is promoted to **Week 3 (Finale Week)** (2 King chests + Buff Item). [${defender}] chest cost: 0.`;

        const embed = {
          title,
          color: isBuyout ? 0xef4444 : 0xb8975a,
          description: notes ? `*"${notes}"*\n\n${descriptionText}` : descriptionText,
          fields: [
            { name: '👤 Declared By', value: submitterValue, inline: true },
            { name: '⏱️ Submitted', value: `<t:${nowUnix}:R>`, inline: true },
            {
              name: '🎯 Defense Target',
              value: `Week ${targetWeek} vs \`${threatName}\``,
              inline: true,
            },
            {
              name: '🛡️ Displaced Holder',
              value: `**[${displacedAlly || 'Ally'}]**`,
              inline: true,
            },
            {
              name: '📦 Settlement Model',
              value: isBuyout ? '💰 2-Installment Buyout' : '⇄ Calendar Swap (0 Chest Cost)',
              inline: true,
            },
            { name: '⚖️ Status', value: '⏳ **Pending Leadership Review**', inline: false },
          ],
          footer: { text: 'Last Asylum NAP Council' },
          timestamp: new Date().toISOString(),
        };

        const components = [
          {
            type: 1,
            components: [
              {
                type: 2,
                custom_id: 'approve_override_proposal',
                label: 'Approve Defense Override',
                style: 3,
                emoji: { name: '✅' },
              },
              {
                type: 2,
                custom_id: 'reject_override_proposal',
                label: 'Reject Override',
                style: 4,
                emoji: { name: '❌' },
              },
            ],
          },
        ];

        const formData = new FormData();
        formData.append('payload_json', JSON.stringify({ embeds: [markTest(embed)], components }));

        // Blueprint file attachment (Read by api/interactions.js upon approval)
        const blueprintData = {
          targetWeek: Number(targetWeek),
          threatName,
          displacedAlly,
          action,
        };
        const jsonBlob = new Blob([JSON.stringify(blueprintData)], {
          type: 'application/octet-stream',
        });
        formData.append('files[0]', jsonBlob, 'override-blueprint.dat');

        const channelId = proposalChannel(process.env.WAR_ROOM_CHANNEL_ID);
        const discordRes = await sendForm(channelId, formData, { token: botToken });

        if (!discordRes.ok) {
          const errorText = await discordRes.text();
          throw new Error(`Discord API Error: ${discordRes.status} - ${errorText}`);
        }

        return result(200, { success: true, message: 'Defense override proposal dispatched!' });
      }

      default:
        return result(400, {
          error: `Unsupported proposal type: "${type || 'unknown'}". Supported types: "rewards", "map", "alliance", "blacklist", "override".`,
        });
    }
  } catch (error) {
    console.error('Failed to dispatch proposal:', error);
    return result(500, { error: error.message || 'Internal server error' });
  }
}

// Counted for the Steward usage card (api/_usage.js)
export default withUsage('site', handler);
