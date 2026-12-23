// api/verify.js (Vercel Serverless Function)
// Sign-in with Discord: the 30-day login pass. Map of every endpoint: docs/API-MAP.md.
import { createSessionToken } from './_tokens.js';
import { isSteward } from './_stewards.js';
import { findAllianceTag, findMemberAlliance, findOfficerRole } from './_officer_roles.js';
import { gistJson, isGistConfigured, readGist } from './_gist.js';
import { allianceRoleFromRoleIds } from './_alliances.js';
import { readRegister, allianceByDiscordVar, allianceByTag } from './_alliance_register.js';
import { withUsage } from './_usage.js';
import { TESTER_ROLE, mayPlayWith, readAccess, wloRolesOf } from './_lantern_access.js';

async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  // The site's login sends the page it came back to (redirectUri); the Discord Activity
  // (js/activity.js) has no page to come back to: its code is swapped without one, and the
  // Discord token goes back to it, as the Activity hands it to Discord in turn.
  const { code, redirectUri, activity } = req.body || {};
  if (!code || (!redirectUri && !activity))
    return res.status(400).json({ error: 'Missing OAuth parameters' });

  // The setting by its own name (the fallback) first; only without it, any name ending in
  // the suffix, as before (2026-12-23: the suffix came first, so a later setting whose name
  // happened to end in "R5", an alliance's role say, could have become "the R5 role")
  const findEnvVar = (suffix, fallbackValue) => {
    if (fallbackValue) return fallbackValue;
    const matchedKey = Object.keys(process.env).find((key) => key.endsWith(suffix));
    return matchedKey ? process.env[matchedKey] : fallbackValue;
  };

  const CLIENT_ID = findEnvVar('CLIENT_ID', process.env.DISCORD_CLIENT_ID);
  const CLIENT_SECRET = findEnvVar('CLIENT_SECRET', process.env.DISCORD_CLIENT_SECRET);
  const DISCORD_BOT_TOKEN = findEnvVar('BOT_TOKEN', process.env.DISCORD_BOT_TOKEN);

  const R4_ROLE_ID = findEnvVar('R4', process.env.DISCORD_R4);
  const R5_ROLE_ID = findEnvVar('R5', process.env.DISCORD_R5);
  const MEMBER_ROLE_ID = findEnvVar(
    'MEMBER_ROLE_ID',
    findEnvVar('MEMBER', process.env.DISCORD_MEMBER_ROLE_ID),
  );

  let GUILD_ID = findEnvVar('GUILD_ID', process.env.DISCORD_GUILD_ID || null);
  if (!GUILD_ID) {
    const bareKey = Object.keys(process.env).find(
      (key) =>
        key.startsWith('DISCORD_') &&
        !['CLIENT_ID', 'CLIENT_SECRET', 'BOT_TOKEN', 'R4', 'R5', 'MEMBER', 'MEMBER_ROLE_ID'].some(
          (ext) => key.endsWith(ext),
        ),
    );
    GUILD_ID = bareKey ? process.env[bareKey] : process.env.DISCORD_GUILD_ID;
  }

  try {
    // 1. Swap Code for Token
    const tokenParams = new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: 'authorization_code',
      code: code,
      ...(activity ? {} : { redirect_uri: redirectUri }),
    });

    const tokenReq = await fetch('https://discord.com/api/v10/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenParams.toString(),
    });

    if (!tokenReq.ok) throw new Error('Failed to fetch Discord access token');
    const tokenData = await tokenReq.json();

    // 2. Get User Profile
    const userReq = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userReq.ok) throw new Error('Failed to fetch user profile');
    const userData = await userReq.json();
    const { id: discordUserId, username } = userData;

    // 3. Check Alliance Server Roles & Fetch Nickname
    const guildReq = await fetch(
      `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${discordUserId}`,
      {
        headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}` },
      },
    );

    const avatarFor = (hash) =>
      hash
        ? `https://cdn.discordapp.com/avatars/${discordUserId}/${hash}.png`
        : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(discordUserId) % 5n)}.png`;

    // Keep the Lantern Lit (api/_lantern_access.js): the person's roles on WLO's server go in
    // the login pass (`wr`), so the game page checks them against the Stewards' current choice
    // of roles; and whether they may play now, for the page's link to the game. Not looked up
    // for Stewards (they always may). One Discord request, started at once, read only below.
    const steward = isSteward(discordUserId);
    const wloRoles = steward
      ? Promise.resolve(null)
      : wloRolesOf(discordUserId, { botToken: DISCORD_BOT_TOKEN });
    // napRoles: the roles sign-in already has (the NAP server's): the testers role there counts
    // too, as before this tool
    const lanternFor = async (alliance, napRoles = []) => {
      if (steward) return { wr: [], tester: false };
      const [wr, access] = await Promise.all([
        wloRoles,
        readAccess().catch((err) => {
          console.warn('Lantern access not read:', err.message);
          return null; // the defaults
        }),
      ]);
      const roles = [...(wr || [])];
      if (napRoles.map(String).includes(TESTER_ROLE) && !roles.includes(TESTER_ROLE))
        roles.push(TESTER_ROLE);
      const isWlo = String(alliance || '').toUpperCase() === 'WLO';
      // tester: may play without being WLO (the page shows the game's link for WLO anyway)
      const tester = !isWlo && mayPlayWith({ alliance, wr: roles }, false, access);
      return { wr: roles, tester };
    };
    const lanternPass = ({ wr }) => (wr.length ? { wr } : {});

    // The Gist (the registered alliances in map-state.json, and the alliance register), read
    // once and only when needed below.
    let gist = null;
    let alliances = null;
    const loadGist = async () => {
      if (gist) return gist;
      gist = { files: {} };
      if (isGistConfigured()) {
        try {
          gist = await readGist({ timeoutMs: 2500 });
        } catch (err) {
          console.warn('Alliance list unavailable:', err.message);
        }
      }
      return gist;
    };
    const loadAlliances = async () => {
      if (!alliances) alliances = gistJson(await loadGist(), 'map-state.json').alliances || {};
      return alliances;
    };

    if (guildReq.status === 404) {
      // Not in the NAP Discord: a member of an alliance that set a Member Role with
      // /registerbot, in that alliance's own server (owner, 2026-12-15)
      const outside = await findMemberAlliance({
        uid: discordUserId,
        alliances: await loadAlliances(),
        botToken: DISCORD_BOT_TOKEN,
      });
      if (outside) {
        const entry = allianceByTag(readRegister(await loadGist()), outside.tag);
        const tag = entry?.tag || outside.tag;
        // Officers there (R5, its officer roles, Administrator) get R4, as on the bot
        const officerRole = await findOfficerRole({
          uid: discordUserId,
          alliance: tag,
          alliances,
          botToken: DISCORD_BOT_TOKEN,
        });
        const role = officerRole ? 'R4' : 'member';
        const name = outside.member.nick || username;
        const lantern = await lanternFor(tag);
        const tester = lantern.tester;
        const secret = process.env.DISCORD_BOT_TOKEN || DISCORD_BOT_TOKEN;
        return res.status(200).json({
          ...(activity ? { access_token: tokenData.access_token } : {}),
          role,
          username: name,
          avatar: avatarFor(outside.member.user?.avatar || userData.avatar),
          alliance: tag,
          alliance_id: entry?.id || undefined,
          steward,
          officer: officerRole || undefined,
          alliance_source: 'member-role',
          lantern_tester: tester || undefined,
          session: secret
            ? createSessionToken(
                {
                  uid: discordUserId,
                  name,
                  role,
                  alliance: tag,
                  ...(entry?.id ? { allianceId: entry.id } : {}),
                  ...lanternPass(lantern),
                },
                secret,
              )
            : null,
        });
      }
      // A Lantern tester in no alliance: a login pass for the game alone (no alliance, no rank)
      const lantern = await lanternFor('');
      const tester = lantern.tester;
      const secret = process.env.DISCORD_BOT_TOKEN || DISCORD_BOT_TOKEN;
      return res.status(200).json({
        ...(activity ? { access_token: tokenData.access_token } : {}),
        role: 'public',
        username,
        avatar: avatarFor(userData.avatar),
        message: 'Not in alliance server.',
        ...(tester && secret
          ? {
              lantern_tester: true,
              session: createSessionToken(
                {
                  uid: discordUserId,
                  name: username,
                  role: 'public',
                  alliance: '',
                  ...lanternPass(lantern),
                },
                secret,
              ),
            }
          : {}),
      });
    }
    if (!guildReq.ok) throw new Error('Failed to fetch guild roles');

    const guildData = await guildReq.json();
    const userRoles = guildData.roles || [];

    // PRIORITY: Server Nickname, then global username
    const displayName = guildData.nick || username;
    const avatarHash = guildData.user?.avatar || userData.avatar;
    const avatarUrl = avatarFor(avatarHash);

    // --- DYNAMIC ALLIANCE SCANNER ---
    // First the alliance role IDs set in Vercel (the settings listed in _data/alliances.yml).
    const allianceRole = allianceRoleFromRoleIds(userRoles); // { tag, name } or null
    let allianceName = allianceRole?.tag || 'Independent';
    let allianceSource = allianceName === 'Independent' ? null : 'role-id'; // see alliance_source below

    // No alliance role set up in the environment: find it like the bot does, by role name
    // in the NAP server (roles only: a "[TAG]" nickname no longer counts).
    if (allianceName === 'Independent') {
      const found = await findAllianceTag({
        guildId: GUILD_ID,
        roleIds: userRoles,
        alliances: await loadAlliances(),
        botToken: DISCORD_BOT_TOKEN,
      });
      if (found) {
        allianceName = found.tag;
        allianceSource = found.via;
      }
    }

    // In NAP with no alliance role: an alliance server's Member Role, as for people outside
    // NAP (owner, 2026-12-15). A NAP alliance role, when there is one, always decides.
    let viaMemberRole = false;
    if (allianceName === 'Independent') {
      const outside = await findMemberAlliance({
        uid: discordUserId,
        alliances: await loadAlliances(),
        botToken: DISCORD_BOT_TOKEN,
      });
      if (outside) {
        allianceName = outside.tag;
        allianceSource = 'member-role';
        viaMemberRole = true;
      }
    }

    // The alliance's permanent ID and current tag, from the register (plan step 1): found by
    // its Discord role's setting (which follows the alliance through a rename) or by its tag
    // among the alliances on the map. A Discord setting whose alliance isn't on the map (renamed
    // and not linked by a Steward yet) gives no alliance: never another alliance by its tag.
    // Without a register entry, the tag stays as found and the pass has no ID.
    let allianceId = null;
    if (allianceName !== 'Independent') {
      const register = readRegister(await loadGist());
      const byRole = allianceRole ? allianceByDiscordVar(register, allianceRole.name) : null;
      const entry = byRole?.stale ? null : byRole?.entry || allianceByTag(register, allianceName);
      if (byRole?.stale) {
        allianceName = 'Independent';
        allianceSource = null;
      } else if (entry) {
        allianceName = entry.tag;
        allianceId = entry.id;
      }
    }

    // 4. Evaluate Tiers (Specific Ranks)
    let accessLevel = 'public';
    if (R5_ROLE_ID && userRoles.includes(R5_ROLE_ID)) accessLevel = 'R5';
    else if (R4_ROLE_ID && userRoles.includes(R4_ROLE_ID)) accessLevel = 'R4';
    else if (MEMBER_ROLE_ID && userRoles.includes(MEMBER_ROLE_ID)) accessLevel = 'member';
    else if (!MEMBER_ROLE_ID && userRoles.length > 0) accessLevel = 'member';
    if (viaMemberRole && accessLevel === 'public') accessLevel = 'member'; // the alliance says so

    // Officers: an alliance can name its own officer roles with /registerbot (held in the
    // alliance's own Discord server). The bot treats them like R4, so the site does too.
    let officerRole = null;
    if (accessLevel === 'member' && allianceName !== 'Independent') {
      officerRole = await findOfficerRole({
        uid: discordUserId,
        alliance: allianceName,
        alliances: await loadAlliances(),
        botToken: DISCORD_BOT_TOKEN,
      }); // null when Discord doesn't answer: stays a Member
      if (officerRole) accessLevel = 'R4';
    }

    const lantern = await lanternFor(accessLevel === 'public' ? '' : allianceName, userRoles);
    const tester = lantern.tester;

    // A signed login pass, so the server can check who is sending a proposal (the role and
    // name above are only for the page's display; the browser could edit those). A Lantern
    // tester with no alliance gets one too, for the game alone (no alliance, no rank).
    const passSecret = process.env.DISCORD_BOT_TOKEN || DISCORD_BOT_TOKEN;
    const session =
      (accessLevel !== 'public' || tester) && passSecret
        ? createSessionToken(
            {
              uid: discordUserId,
              name: displayName,
              role: accessLevel,
              alliance: accessLevel === 'public' ? '' : allianceName,
              ...(allianceId ? { allianceId } : {}),
              ...lanternPass(lantern),
            },
            passSecret,
          )
        : null;

    return res.status(200).json({
      ...(activity ? { access_token: tokenData.access_token } : {}),
      role: accessLevel,
      username: displayName,
      avatar: avatarUrl,
      alliance: allianceName,
      // The alliance's permanent ID (the register), when it has one
      alliance_id: allianceId || undefined,
      steward,
      officer: officerRole ? officerRole : undefined,
      // How the alliance was found (the pill shows it to Stewards): 'role-id' (DISCORD_<TAG>),
      // or 'role-name' (role named after the tag). 'nickname' is no longer given (2026-11-21).
      alliance_source: allianceSource || undefined,
      lantern_tester: tester || undefined,
      session,
    });
  } catch (error) {
    console.error('Handshake Error:', error.message);
    return res.status(500).json({ error: 'Failsafe connection issue.' });
  }
}

// Counted for the Steward usage card (api/_usage.js)
export default withUsage('site', handler);
