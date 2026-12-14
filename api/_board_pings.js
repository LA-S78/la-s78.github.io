// api/_board_pings.js
// Turn pings for the planning board (owner, 2026-12-14; Season 2's map, step 6c,
// docs/STANDING-BOARD-PLAN.md). When an alliance's turn starts (Rounds or Steward's call, not
// Free pick, not while paused), the bot posts in one planning channel on the NAP Discord
// server, mentioning the alliance's tag role (the NAP server's roles are a tag role plus R4/R5,
// so there is no "MIA R4" role): "@MIA, it's your pick on the Season 2 board", with the
// turn's end in each reader's own time (Discord's timestamps) and a button that opens the
// board in the Activity (or on the website, step 6d). Discord only notifies people who can see the channel, so it should
// be visible to R4s, R5s and Stewards only (docs/HOWTO.md).
//
// The channel: chosen by a Steward on the Steward tools page (?steward=board-pings), kept in the
// Gist (map-boards.json, `pings`) and copied to the store (`ping`, read when a turn starts, so
// the board's checks never read the Gist). On the test site the message goes to the test
// channel and pings nobody (api/_discord_send.js).

import { ALLIANCE_ROLE_SETTINGS, findTag } from './_alliances.js';
import { sendMessage } from './_discord_send.js';
import { isTestDeployment } from './_gist.js';
import { say } from './_messages.js';

const API = 'https://discord.com/api/v10';
/** The site's Discord app, whose Activity the button opens (as in js/activity-frame.js). */
export const ACTIVITY_APP_ID = '1524254079235391558';
const SNOWFLAKE = /^\d{15,22}$/;
/** The website the second button opens (step 6d): the test site's own board on the test site. */
const siteOrigin = () => (isTestDeployment() ? 'https://dev.la-s78.app' : 'https://la-s78.app');

/** The NAP Discord server, where the planning channel and the alliances' tag roles are. */
export const napGuild = (env = process.env) =>
  String(env.DISCORD_GUILD_ID_NAP || env.DISCORD_GUILD_ID || '').trim() || null;

/** A channel ID as a Steward may choose it, or '' (none: no pings). */
export const cleanChannel = (v) => (SNOWFLAKE.test(String(v || '').trim()) ? String(v).trim() : '');

/** The NAP server's text channels, in Discord's order: [{ id, name, parent }]. */
export async function napChannels({ env = process.env, fetchImpl = fetch } = {}) {
  const guild = napGuild(env);
  if (!guild) throw new Error('no NAP server set');
  const res = await fetchImpl(`${API}/guilds/${guild}/channels`, {
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`Discord returned HTTP ${res.status}`);
  const all = await res.json();
  const cats = new Map(all.filter((c) => c.type === 4).map((c) => [c.id, c]));
  const pos = (c) => [cats.get(c.parent_id)?.position ?? -1, c.position ?? 0];
  return all
    .filter((c) => c.type === 0) // text channels
    .sort((a, b) => {
      const [ca, pa] = pos(a);
      const [cb, pb] = pos(b);
      return ca - cb || pa - pb;
    })
    .map((c) => ({
      id: String(c.id),
      name: String(c.name || ''),
      parent: cats.get(c.parent_id)?.name || '',
    }));
}

/**
 * The alliance's tag role on the NAP server: the role ID set in Vercel (DISCORD_<NAME>, as the
 * sign-in uses), else a role named after the tag ("MIA" or "[MIA]"). Null when there's none.
 */
export async function tagRoleId(tag, { env = process.env, fetchImpl = fetch } = {}) {
  const setting = ALLIANCE_ROLE_SETTINGS[tag];
  const fromEnv = setting ? String(env[`DISCORD_${setting}`] || '').trim() : '';
  if (SNOWFLAKE.test(fromEnv)) return fromEnv;
  const guild = napGuild(env);
  if (!guild) return null;
  const res = await fetchImpl(`${API}/guilds/${guild}/roles`, {
    headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` },
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) return null;
  for (const role of await res.json()) {
    const bare = String(role.name || '')
      .trim()
      .replace(/^@/, '')
      .replace(/^\[(.*)\]$/, '$1');
    if (findTag([tag], bare) === tag) return String(role.id);
  }
  return null;
}

/** The message for a turn: the mention, the board, picks left, the end, and the button. */
export function pingMessage({ tag, roleId, season, turn, round, mode }) {
  const who = roleId ? `<@&${roleId}>` : `**${tag}**`;
  const end = turn.deadline ? Math.floor(turn.deadline / 1000) : null;
  const vars = { who, tag, season, n: turn.left, round };
  const lines = [
    say(mode === 'rounds' ? 'map_session.ping_turn_round' : 'map_session.ping_turn', vars),
    end
      ? say('map_session.ping_until', { when: `<t:${end}:f>`, left: `<t:${end}:R>` })
      : say('map_session.ping_no_limit'),
  ];
  return {
    content: lines.join('\n'),
    allowed_mentions: { parse: [], roles: roleId ? [roleId] : [] },
    components: [
      {
        type: 1,
        // The board in the Activity, or on the website (step 6d)
        components: [
          {
            type: 2,
            style: 5,
            label: say('map_session.ping_open_activity'),
            url: `https://discord.com/activities/${ACTIVITY_APP_ID}?custom_id=board-s${season}`,
          },
          {
            type: 2,
            style: 5,
            label: say('map_session.ping_open_site'),
            url: `${siteOrigin()}/alliance.html?season=${season}#nap-territory`,
          },
        ],
      },
    ],
  };
}

/**
 * Posts the ping for a turn that has just started, if a planning channel is chosen. Errors are
 * logged (a turn goes on without its ping). `deps`: { env, fetchImpl, send } for tests.
 */
export async function pingTurn({ channel, tag, season, turn, round, mode }, deps = {}) {
  if (!cleanChannel(channel) || !turn) return false;
  const env = deps.env || process.env;
  try {
    const roleId = await tagRoleId(tag, { env, fetchImpl: deps.fetchImpl || fetch }).catch(
      () => null,
    );
    const body = pingMessage({ tag, roleId, season, turn, round, mode });
    const res = await (deps.send || sendMessage)(channel, body);
    if (!res.ok) console.error('Planning board ping:', res.status);
    return res.ok;
  } catch (err) {
    console.error('Planning board ping:', err.message);
    return false;
  }
}
