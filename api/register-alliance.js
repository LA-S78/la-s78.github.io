// api/register-alliance.js
// /registerbot's portal: links an alliance's Discord server. Also hosts: lookup (the server's
// channels and roles for the form). Map of every endpoint: docs/API-MAP.md.
import { mayChangeDiscord } from './_discord_send.js';
import { isGistConfigured, readGist, gistJson, updateGist } from './_gist.js';
import { verifyToken } from './_tokens.js';
import { ALLIANCE_COMMANDS_SCHEMA } from './_bot_schema.js'; // one list, shared with the bot
import { checkServerAccess, checkTargetServer, serverChoices } from './_registerbot_checks.js';
import { isSteward } from './_stewards.js';
import { inLanguage, say } from './_messages.js';
import { withUsage } from './_usage.js';

function handler(req, res) {
  return inLanguage(req, () => respond(req, res));
}

async function respond(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const {
    token,
    guildId,
    delegatedRoles,
    alert_channel_id,
    alert_role_id,
    member_role_id,
    officer_channel_id,
    alliance_color,
    server_event_alerts,
  } = req.body || {};

  const botToken = process.env.DISCORD_BOT_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  if (!token || !guildId || !botToken || !clientId || !isGistConfigured()) {
    return res.status(400).json({ error: 'Missing required configuration or parameters.' });
  }

  if (!/^\d{17,20}$/.test(String(guildId).trim())) {
    return res.status(400).json({ error: say('api_register.guild_id_format') });
  }

  const payload = verifyToken(token, botToken, { action: 'register' });
  if (!payload || payload.action !== 'register' || !payload.alliance) {
    return res.status(403).json({
      error: say('api_register.token_invalid'),
    });
  }

  const cleanGuildId = String(guildId).trim();

  // --- The portal's lists to pick from (owner, 2026-11-28): the server's text channels and
  //     roles, for the same person and link that may register it. Its Refresh asks again
  //     after channels or roles are made in Discord. Nothing is saved.
  if (req.body?.action === 'lookup') {
    try {
      const access = await checkServerAccess({
        guildId: cleanGuildId,
        uid: payload.uid || null,
        steward: Boolean(payload.uid && isSteward(payload.uid)),
        botToken,
      });
      if (!access.ok) return res.status(access.status).json({ error: access.error });
      const channelsRes = await access.get(`/guilds/${cleanGuildId}/channels`);
      if (!channelsRes.ok) {
        return res.status(502).json({
          error: say('api_register.channels_check_failed', { status: channelsRes.status }),
        });
      }
      return res.status(200).json(serverChoices(access.guild, await channelsRes.json()));
    } catch (err) {
      return res
        .status(502)
        .json({ error: say('api_register.discord_unreachable', { reason: err.message }) });
    }
  }
  const cleanRoles = Array.isArray(delegatedRoles)
    ? delegatedRoles
        .map((r) =>
          String(r)
            .replace(/[@\[\]]/g, '')
            .trim()
            .toLowerCase()
            .slice(0, 40),
        )
        .filter(Boolean)
        .slice(0, 20)
    : [];

  // Validate Operations Alert Channel ID
  const rawAlertChannel = String(alert_channel_id || '').trim();
  if (!rawAlertChannel || !/^\d{17,20}$/.test(rawAlertChannel)) {
    return res.status(400).json({
      error: say('api_register.alert_channel_needed'),
    });
  }
  const cleanChannelId = rawAlertChannel;

  // Validate Optional Default Alert Role ID
  let cleanRoleId = null;
  if (alert_role_id) {
    const rawRoleId = String(alert_role_id).trim();
    if (!/^\d{17,20}$/.test(rawRoleId)) {
      return res.status(400).json({
        error: say('api_register.alert_role_format'),
      });
    }
    cleanRoleId = rawRoleId;
  }

  // Optional Member Role: its holders in this server sign in as the alliance's members,
  // when they aren't in the NAP Discord (verify.js). Never @everyone (the server's own ID).
  let cleanMemberRoleId = null;
  if (member_role_id) {
    const raw = String(member_role_id).trim();
    if (!/^\d{17,20}$/.test(raw) || raw === cleanGuildId) {
      return res.status(400).json({ error: say('api_register.member_role_format') });
    }
    cleanMemberRoleId = raw;
  }

  // Officer Ticket Intake Channel: switched off on the form (owner, 2026-11-28; nothing posts
  // tickets to it yet). Optional: one sent is checked and saved, else any saved one is kept.
  const rawOfficerChannel = String(officer_channel_id || '').trim();
  if (rawOfficerChannel && !/^\d{17,20}$/.test(rawOfficerChannel)) {
    return res.status(400).json({
      error: say('api_register.officer_channel_needed'),
    });
  }
  const cleanOfficerChannelId = rawOfficerChannel || null;

  // Validate Alliance Identity Color (Hex)
  let cleanColor = '#B8975A';
  if (alliance_color) {
    const rawColor = String(alliance_color).trim().toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(rawColor)) {
      return res.status(400).json({
        error: say('api_register.color_format'),
      });
    }
    cleanColor = rawColor;
  }

  // 1. The server: bot present, the person registering may manage it (Administrator or
  //    Manage Server; Stewards may register for an alliance), channels and role are in it.
  const check = await checkTargetServer({
    guildId: cleanGuildId,
    uid: payload.uid || null,
    steward: Boolean(payload.uid && isSteward(payload.uid)),
    alertChannelId: cleanChannelId,
    officerChannelId: cleanOfficerChannelId,
    alertRoleId: cleanRoleId,
    memberRoleId: cleanMemberRoleId,
    delegatedRoles: cleanRoles,
    botToken,
  }).catch((err) => ({
    ok: false,
    status: 502,
    error: say('api_register.discord_unreachable', { reason: err.message }),
  }));
  if (!check.ok) return res.status(check.status).json({ error: check.error });

  // 2. Fetch Current Gist State & Check for Guild ID Collisions
  let currentState = {};
  try {
    currentState = gistJson(await readGist(), 'map-state.json');
  } catch (err) {
    console.error('Failed to retrieve Gist state:', err);
    return res.status(500).json({ error: `Failed to read kingdom state: ${err.message}` });
  }

  const alliances = currentState.alliances || {};

  // Conflict Guard: Ensure this Discord Server isn't already claimed by another alliance
  const existingClaim = Object.entries(alliances).find(
    ([tag, data]) =>
      data?.guild_id && String(data.guild_id).trim() === cleanGuildId && tag !== payload.alliance,
  );

  if (existingClaim) {
    return res.status(409).json({
      error: say('api_register.already_linked', { guild: cleanGuildId, tag: existingClaim[0] }),
    });
  }

  // 3. Deploy Guild Slash Commands Instantly (never from the test site: it would change a
  // real alliance's Discord server; _discord_send.js)
  const deployUrl = `https://discord.com/api/v10/applications/${clientId}/guilds/${cleanGuildId}/commands`;
  const deployRes = mayChangeDiscord()
    ? await fetch(deployUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(ALLIANCE_COMMANDS_SCHEMA),
      })
    : { ok: true };

  if (!deployRes.ok) {
    const errText = await deployRes.text();
    console.error('Failed to register guild commands:', errText);
    return res.status(500).json({ error: say('api_register.deploy_failed') });
  }

  // 4. Persist Guild Mapping, Alert Config, Ticket Channel & Color to GitHub Gist
  // Re-read and saved safely (updateGist): the slash-command step above can take a while,
  // and other saves may have landed meanwhile.
  try {
    await updateGist((gist) => {
      const state = gistJson(gist, 'map-state.json');
      if (!state.alliances) state.alliances = {};
      if (!state.alliances[payload.alliance]) state.alliances[payload.alliance] = {};

      const allianceRecord = state.alliances[payload.alliance];
      allianceRecord.guild_id = cleanGuildId;
      allianceRecord.delegated_roles = cleanRoles;
      allianceRecord.alert_channel_id = cleanChannelId;
      allianceRecord.alert_role_id = cleanRoleId;
      allianceRecord.member_role_id = cleanMemberRoleId;
      // Opt-in: reminders of server-wide (Steward) events also go to this alert channel
      allianceRecord.server_event_alerts = server_event_alerts === true;
      if (cleanOfficerChannelId) allianceRecord.officer_channel_id = cleanOfficerChannelId;
      allianceRecord.color = cleanColor;

      state.lastUpdated = new Date().toISOString();
      // (a new colour is a new picture: /map's pictures are kept by this, api/_bot_map.js)
      state.revision = Date.now().toString(36);

      return {
        files: { 'map-state.json': state },
        description: `Server, alerts, and ticket routing registered for [${payload.alliance}] at ${new Date().toISOString()}`,
      };
    });

    return res.status(200).json({
      success: true,
      alliance: payload.alliance,
      guildId: cleanGuildId,
      delegatedRoles: cleanRoles,
      alertChannelId: cleanChannelId,
      alertRoleId: cleanRoleId,
      memberRoleId: cleanMemberRoleId,
      officerChannelId: cleanOfficerChannelId,
      allianceColor: cleanColor,
      serverName: check.serverName,
      warnings: check.warnings,
    });
  } catch (gistErr) {
    console.error('Failed to commit alliance registration:', gistErr);
    return res.status(500).json({
      error: say('api_register.save_failed', { reason: gistErr.message }),
    });
  }
}

// Counted for the Steward usage card (api/_usage.js)
export default withUsage('site', handler);
