// api/_phone_roster.js
// The alliance roster on the officers' widget (api/_phone_officers.js). A phone asks every half
// hour, so it never asks the tracker (1,000 requests a day): it gets the member list the site
// last fetched for something else (an officer's dashboard, the Alliance page), kept here for a
// day. Without one, the Stats tab's daily list, which has no research or help.
// Kept: names, Might, Sanctuary levels, today's research and help. No player IDs.
import { store } from './_map_session.js';
import { readPlayerIndex } from './_stats.js';

const KEEP_S = 24 * 3600;
/** A list older than this was kept when it came. */
const JUST_NOW_MS = 15 * 1000;

function keyFor(tag, env) {
  const where =
    env.VERCEL_ENV === 'production' ? 'live' : env.VERCEL_ENV === 'preview' ? 'dev' : 'local';
  return `phone:${where}:roster:${tag}`;
}

/** Keeps the lists that came from the tracker just now. Never fails the request it is part of. */
export async function keepRosters(
  alliances,
  { env = process.env, now = Date.now(), run = store } = {},
) {
  const sets = alliances
    .filter((a) => a?.tag && a.members?.length && now - a.at < JUST_NOW_MS)
    .map((a) => {
      const members = a.members.map((m) => [m.name, m.power, m.level, m.tech ?? 0, m.help ?? 0]);
      const takenAt = a.at - (a.ageSeconds || 0) * 1000;
      return [
        'SET',
        keyFor(a.tag, env),
        JSON.stringify({ takenAt, members }),
        'EX',
        String(KEEP_S),
      ];
    });
  if (!sets.length) return;
  try {
    await run(sets, { env });
  } catch (err) {
    console.warn('Rosters not kept for the phones:', err.message);
  }
}

/** { takenAt, members: [[name, might, level, research, help], …] } by Might, or null. */
export async function phoneRoster(
  tag,
  { env = process.env, run = store, readIndex = readPlayerIndex } = {},
) {
  const byMight = (a, b) => b[1] - a[1];
  try {
    const [raw] = await run([['GET', keyFor(tag, env)]], { env });
    const kept = raw ? JSON.parse(raw) : null;
    if (kept) return { ...kept, members: kept.members.sort(byMight) };
  } catch {
    // the daily list, then
  }
  const index = await readIndex().catch(() => null);
  const members = Object.values(index?.players || {})
    .filter((p) => p[1] === tag)
    .map(([name, , power, , level]) => [name, power, level])
    .sort(byMight);
  return members.length ? { day: index.day, members } : null;
}
