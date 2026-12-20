// api/_lantern_access.js
// Who may play Keep the Lantern Lit on the website and in the Activity (owner, 2026-12-20: "a
// website tool for assigning which roles on the WLO server can use the website's game client").
// Helpers, not an endpoint. Stewards set it on Steward Tools (?lantern=access,
// js/lantern-access.js). Discord's own game message is not affected: anyone who can see it there
// can play there.
//
// Who may play:
//   - Stewards, always;
//   - every WLO member (their alliance at sign-in is WLO), unless a Steward turns "Everyone in
//     WLO" off (owner's choice: on by default);
//   - anyone holding one of the chosen roles on WLO's Discord server (the testers role by
//     default, as before this tool).
//
// Sign-in (api/verify.js) puts the person's roles on WLO's server in their login pass (`wr`), so
// a change here applies at once to everyone already signed in; a change to someone's Discord
// roles applies at their next sign-in. Passes from before this tool carry `tester: true`
// instead, read as holding the testers role.
//
// Stored in <prefix>access (JSON: { roles: [role IDs], everyoneWlo, by, at }), read from the
// store's one-minute memory (api/_map_session.js), so a change reaches every server within a
// minute.

import { store } from './_map_session.js';

/** The testers role (owner, 2026-12-19): the default, and what old passes' `tester` means. */
export const TESTER_ROLE = '1583598499767779500';
export const MAX_ROLES = 25;
/** The most of a person's WLO roles kept in a login pass. */
export const MAX_PASS_ROLES = 40;
const TIMEOUT_MS = 2500;
const ID = /^\d{5,25}$/;

/** The store's key (each site its own: the test site never changes live's). */
export function accessKey(env = process.env) {
  const site =
    env.VERCEL_ENV === 'production' ? 'live' : env.VERCEL_ENV === 'preview' ? 'dev' : 'local';
  return `ln:${site}:access`;
}

export const DEFAULT_ACCESS = Object.freeze({ roles: [TESTER_ROLE], everyoneWlo: true });

/** Settings as saved, cleaned (anything odd falls back to the default). */
export function cleanAccess(raw) {
  if (!raw || typeof raw !== 'object')
    return { ...DEFAULT_ACCESS, roles: [...DEFAULT_ACCESS.roles] };
  const roles = Array.isArray(raw.roles)
    ? [...new Set(raw.roles.map(String).filter((r) => ID.test(r)))].slice(0, MAX_ROLES)
    : [...DEFAULT_ACCESS.roles];
  return {
    roles,
    everyoneWlo: raw.everyoneWlo !== false,
    ...(raw.by ? { by: String(raw.by).slice(0, 60) } : {}),
    ...(raw.at ? { at: Number(raw.at) || 0 } : {}),
  };
}

export async function readAccess({ env = process.env } = {}) {
  const [raw] = await store([['GET', accessKey(env)]], { env });
  let parsed = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  return cleanAccess(parsed);
}

export async function saveAccess(
  { roles, everyoneWlo },
  { by = '', env = process.env, now = Date.now() } = {},
) {
  const next = cleanAccess({ roles, everyoneWlo, by, at: now });
  await store([['SET', accessKey(env), JSON.stringify(next)]], { env });
  return next;
}

/** The roles a login pass holds on WLO's server (old passes: `tester` is the testers role). */
export function passRoles(session) {
  const roles = Array.isArray(session?.wr) ? session.wr.map(String) : [];
  if (session?.tester === true && !roles.includes(TESTER_ROLE)) roles.push(TESTER_ROLE);
  return roles;
}

/** Whether a login may play, under these settings. */
export function mayPlayWith(session, steward, access) {
  if (steward) return true;
  if (!session) return false;
  const a = access || DEFAULT_ACCESS;
  if (a.everyoneWlo && String(session.alliance || '').toUpperCase() === 'WLO') return true;
  const mine = new Set(passRoles(session));
  return a.roles.some((r) => mine.has(r));
}

const wloGuild = (env) => String(env.DISCORD_GUILD_ID_WLO || env.DISCORD_WLO || '').trim();

/**
 * A person's roles on WLO's server: an array (empty when they're not on it), or null when
 * Discord didn't answer (sign-in then goes on without them).
 */
export async function wloRolesOf(
  uid,
  { botToken = process.env.DISCORD_BOT_TOKEN, env = process.env, fetchImpl = fetch } = {},
) {
  const guild = wloGuild(env);
  if (!guild || !uid || !botToken) return null;
  try {
    const res = await fetchImpl(`https://discord.com/api/v10/guilds/${guild}/members/${uid}`, {
      headers: { Authorization: `Bot ${botToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 404) return [];
    if (!res.ok) return null;
    const member = await res.json();
    return (member.roles || [])
      .map(String)
      .filter((r) => ID.test(r))
      .slice(0, MAX_PASS_ROLES);
  } catch {
    return null;
  }
}

/**
 * WLO server's roles, for the Steward card: [{ id, name, color, position }], highest first,
 * without @everyone and roles that belong to bots or integrations. Throws if Discord refuses.
 */
export async function listWloRoles({
  botToken = process.env.DISCORD_BOT_TOKEN,
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const guild = wloGuild(env);
  if (!guild || !botToken) throw new Error('WLO server not set up (DISCORD_GUILD_ID_WLO)');
  const res = await fetchImpl(`https://discord.com/api/v10/guilds/${guild}/roles`, {
    headers: { Authorization: `Bot ${botToken}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Discord ${res.status}`);
  const roles = await res.json();
  return (Array.isArray(roles) ? roles : [])
    .filter((r) => r && ID.test(String(r.id)) && String(r.id) !== guild && !r.managed)
    .map((r) => ({
      id: String(r.id),
      name: String(r.name || '').slice(0, 100),
      color: Number(r.color) || 0,
      position: Number(r.position) || 0,
    }))
    .sort((a, b) => b.position - a.position);
}
