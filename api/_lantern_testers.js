// api/_lantern_testers.js
// Keep the Lantern Lit's testers (owner, 2026-12-19): people with the testers role may play on
// the website's game page (and in the Activity) without being in WLO. Checked at sign-in
// (api/verify.js), which marks the login pass `tester: true`; the game page reads that
// (api/_lantern_page.js mayPlay). The role is looked for in the roles sign-in already has
// (the NAP server's), then in WLO's own server. Helpers, not an endpoint.

export const TESTER_ROLE = '1583598499767779500';

const TIMEOUT_MS = 2500;

/** Whether a Discord user has the testers role (false if Discord doesn't answer). */
export async function isLanternTester(
  uid,
  {
    roles = [],
    botToken = process.env.DISCORD_BOT_TOKEN,
    env = process.env,
    fetchImpl = fetch,
  } = {},
) {
  if (roles.map(String).includes(TESTER_ROLE)) return true;
  const wlo = String(env.DISCORD_GUILD_ID_WLO || env.DISCORD_WLO || '').trim();
  if (!wlo || !uid || !botToken) return false;
  try {
    const res = await fetchImpl(`https://discord.com/api/v10/guilds/${wlo}/members/${uid}`, {
      headers: { Authorization: `Bot ${botToken}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const member = await res.json();
    return (member.roles || []).map(String).includes(TESTER_ROLE);
  } catch {
    return false;
  }
}
