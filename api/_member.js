// api/_member.js
// Who a Discord user is on this site: their alliance, rank and (for the game) their roles on
// WLO's server, from Discord and the Gist, with the bot's token alone. Sign-in (api/verify.js)
// uses it for a new login pass, and api/_session_fresh.js to check a pass's rank again during
// its 30 days. Moved here from verify.js unchanged (2026-12-23).
import { isSteward } from './_stewards.js';
import { findAllianceTag, findMemberAlliance, findOfficerRole } from './_officer_roles.js';
import { gistJson, isGistConfigured, readGist } from './_gist.js';
import { allianceRoleFromRoleIds } from './_alliances.js';
import { readRegister, allianceByDiscordVar, allianceByTag } from './_alliance_register.js';
import { TESTER_ROLE, mayPlayWith, readAccess, wloRolesOf } from './_lantern_access.js';

/** Sign-in's Discord settings: each by its own name first, else any name ending in it. */
export function memberSettings(env = process.env) {
  // (2026-12-23: the ending came first, so a later setting whose name happened to end in
  // "R5", an alliance's role say, could have become "the R5 role")
  const find = (suffix, own) => {
    if (own) return own;
    const key = Object.keys(env).find((k) => k.endsWith(suffix));
    return key ? env[key] : own;
  };
  let guildId = find('GUILD_ID', env.DISCORD_GUILD_ID || null);
  if (!guildId) {
    const bare = Object.keys(env).find(
      (key) =>
        key.startsWith('DISCORD_') &&
        !['CLIENT_ID', 'CLIENT_SECRET', 'BOT_TOKEN', 'R4', 'R5', 'MEMBER', 'MEMBER_ROLE_ID'].some(
          (ext) => key.endsWith(ext),
        ),
    );
    guildId = bare ? env[bare] : env.DISCORD_GUILD_ID;
  }
  return {
    clientId: find('CLIENT_ID', env.DISCORD_CLIENT_ID),
    clientSecret: find('CLIENT_SECRET', env.DISCORD_CLIENT_SECRET),
    botToken: find('BOT_TOKEN', env.DISCORD_BOT_TOKEN),
    r4: find('R4', env.DISCORD_R4),
    r5: find('R5', env.DISCORD_R5),
    memberRole: find('MEMBER_ROLE_ID', find('MEMBER', env.DISCORD_MEMBER_ROLE_ID)),
    guildId,
  };
}

/**
 * Who this Discord user is. Returns
 *   { body, pass }
 * body: what sign-in tells the page (role, username, avatar, alliance, …; for display only);
 * pass: what goes in their login pass ({ uid, name, role, alliance, allianceId?, wr? }), or
 * null for someone who gets none (in no alliance, and not a tester of the game).
 * Throws when Discord can't say whether they're in the NAP server.
 *
 * username, avatar: their Discord account's (sign-in has them from Discord; a later check
 * passes the pass's name and no picture).
 */
export async function resolveMember(
  discordUserId,
  {
    username = '',
    avatar = null,
    settings = memberSettings(),
    fetchImpl = fetch,
    // The daily re-check (api/_session_fresh.js): an unread Gist is a failed check, not an
    // answer without the alliance's ID. Sign-in carries on with what it has, as before.
    needGist = false,
  } = {},
) {
  const DISCORD_BOT_TOKEN = settings.botToken;
  const GUILD_ID = settings.guildId;

  // 3. Check Alliance Server Roles & Fetch Nickname
  const guildReq = await fetchImpl(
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
        if (needGist) throw err;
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
      return {
        body: {
          role,
          username: name,
          avatar: avatarFor(outside.member.user?.avatar || avatar),
          alliance: tag,
          alliance_id: entry?.id || undefined,
          steward,
          officer: officerRole || undefined,
          alliance_source: 'member-role',
          lantern_tester: tester || undefined,
        },
        pass: {
          uid: discordUserId,
          name,
          role,
          alliance: tag,
          ...(entry?.id ? { allianceId: entry.id } : {}),
          ...lanternPass(lantern),
        },
      };
    }
    // A Lantern tester in no alliance: a login pass for the game alone (no alliance, no rank)
    const lantern = await lanternFor('');
    const tester = lantern.tester;
    return {
      body: {
        role: 'public',
        username,
        avatar: avatarFor(avatar),
        message: 'Not in alliance server.',
        ...(tester ? { lantern_tester: true } : {}),
      },
      pass: tester
        ? {
            uid: discordUserId,
            name: username,
            role: 'public',
            alliance: '',
            ...lanternPass(lantern),
          }
        : null,
      outsider: true,
    };
  }
  if (!guildReq.ok) throw new Error('Failed to fetch guild roles');

  const guildData = await guildReq.json();
  const userRoles = guildData.roles || [];

  // PRIORITY: Server Nickname, then global username
  const displayName = guildData.nick || username;
  const avatarHash = guildData.user?.avatar || avatar;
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
  const { r4: R4_ROLE_ID, r5: R5_ROLE_ID, memberRole: MEMBER_ROLE_ID } = settings;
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

  return {
    body: {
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
    },
    // A signed login pass, so the server can check who is sending a proposal (the role and
    // name above are only for the page's display; the browser could edit those). A Lantern
    // tester with no alliance gets one too, for the game alone (no alliance, no rank).
    pass:
      accessLevel !== 'public' || tester
        ? {
            uid: discordUserId,
            name: displayName,
            role: accessLevel,
            alliance: accessLevel === 'public' ? '' : allianceName,
            ...(allianceId ? { allianceId } : {}),
            ...lanternPass(lantern),
          }
        : null,
  };
}
