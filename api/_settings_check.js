// api/_settings_check.js
// Which of the site's settings (Vercel's environment variables) this deployment has, by name
// (owner, 2026-12-28): so a setting missing on live or on the test site is found without
// anyone opening Vercel. Only true or false for each name: never a value, its length or any
// part of it. Read by the view-only player on the live site (api/_live_viewer.js,
// /api/dashboard?settings=1), and on Steward Tools' endpoint by Stewards and, on the test
// site, the test Steward (?steward=settings). Add a new setting's name here. Alliances' own
// role settings (DISCORD_<NAME>) aren't listed. Helpers, not an endpoint.

export const SETTINGS = [
  // Discord
  'DISCORD_BOT_TOKEN',
  'DISCORD_CLIENT_ID',
  'DISCORD_CLIENT_SECRET',
  'DISCORD_PUBLIC_KEY',
  'DISCORD_GUILD_ID',
  'DISCORD_GUILD_ID_NAP',
  'DISCORD_GUILD_ID_OWNER',
  'DISCORD_GUILD_ID_WLO',
  'DISCORD_MEMBER_ROLE_ID',
  'DISCORD_R4',
  'DISCORD_R5',
  'DISCORD_CHANNEL_ID_NAP_LEADERSHIP',
  'DISCORD_WEBHOOK_CHANNEL_ID',
  'NAP_ALERT_CHANNEL_ID',
  'REWARDS_CHANNEL_ID',
  'WAR_ROOM_CHANNEL_ID',
  // Signing in and Stewards
  'AUTHORIZED_USER_ID',
  'STEWARD_USER_IDS',
  'PORTAL_HMAC_SECRET',
  // The data and picture stores
  'GIST_ID',
  'GIST_TOKEN',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
  'UPSTASH_REDIS_REST_URL',
  'UPSTASH_REDIS_REST_TOKEN',
  'BLOB_READ_WRITE_TOKEN',
  'ALLIANCE_CARD_IMAGES_READ_WRITE_TOKEN',
  // The test site
  'TEST_GIST_ID',
  'TEST_GIST_TOKEN',
  'TEST_CHANNEL_ID',
  'TEST_STEWARD_KEY',
  'TEST_PLAYER_KEY',
  'SANDBOX_GIST_ID',
  'TRACKER_ON_TEST',
  'VERCEL_AUTOMATION_BYPASS_SECRET',
  'LIVE_VIEWER_KEY',
  // Timed jobs
  'REMINDER_SECRET',
  'REMINDERS_LIVE',
  // Keep the Lantern Lit
  'LANTERN_STEWARD_TOOLS',
  'LANTERN_PIC_KEY',
  'LANTERN_REROLL_ON',
  'LANTERN_DAILY_OFF',
  // Other services
  'ABLY_API_KEY',
  'ANTHROPIC_API_KEY',
  'TRANSLATE_MONTHLY_CENTS',
  'VAPID_PUBLIC_KEY',
  'VAPID_PRIVATE_KEY',
  'KOFI_VERIFICATION_TOKEN',
  'KOFI_CURRENCY',
  'LAT_API_KEY',
  'STATS_ID_SECRET',
];

/** { <name>: whether this deployment has it (a blank one counts as missing) }. */
export function settingsSet(env = process.env) {
  return Object.fromEntries(
    SETTINGS.map((name) => [name, Boolean(String(env[name] || '').trim())]),
  );
}
