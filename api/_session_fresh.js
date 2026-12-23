// api/_session_fresh.js
// A login pass's rank, checked again during its 30 days (owner, 2026-12-23: "re-checking
// with Discord, so long as the user isn't required to renew it daily, and it's an automatic
// check"). A pass carries the alliance, rank and game roles it was given at sign-in, and was
// trusted as it stood until it ran out: a demoted or removed R4 kept R4 access for up to a
// month. Now every endpoint that acts on a pass's rank or alliance passes it through
// freshSession() first.
//
// How: a pass less than a day old is taken as it is (sign-in was the check). An older one is
// looked up again with the bot's token (api/_member.js, the same code sign-in uses) at most
// once a day per person; the answer is kept in the store (and in this server's memory, so a
// page that asks every few seconds costs no store request each time), and replaces the
// pass's alliance, rank and roles for this request. The pass itself isn't reissued: nothing
// changes for the person, nobody signs in again, and what the page shows of their rank is
// as it was (Refresh Access, or signing in again, updates that).
//
// A check that takes something away (a lower rank, another or no alliance, a game role gone)
// is kept for 10 minutes only, then asked again: Discord not answering one of its requests
// reads as "not an officer" or "no roles", and that mustn't stick for a day. When Discord
// can't be asked at all, the pass stands as it is (tried again in 5 minutes): an outage
// doesn't lock everyone out.
import { resolveMember } from './_member.js';
import { store } from './_map_session.js';

export const CHECK_MS = 24 * 3600 * 1000;
const DOWN_MS = 10 * 60 * 1000;
const FAILED_MS = 5 * 60 * 1000;
const MEMO_MAX = 2000;

const memo = new Map(); // key → { until, who } (who: null = couldn't be checked)
/** Forgets what this server remembers (tests). */
export const forgetFresh = () => memo.clear();

function keyFor(uid, env) {
  const where =
    env.VERCEL_ENV === 'production' ? 'live' : env.VERCEL_ENV === 'preview' ? 'dev' : 'local';
  return `auth:${where}:fresh:${uid}`;
}

const RANK = { public: 0, member: 1, R4: 2, R5: 3 };
/** Does the check give less than the pass says? */
function takesAway(session, who) {
  if ((RANK[who.role] ?? 0) < (RANK[session.role] ?? 0)) return true;
  const same =
    session.allianceId && who.allianceId
      ? String(session.allianceId) === String(who.allianceId)
      : String(session.alliance || '') === String(who.alliance || '');
  if (!same) return true;
  const now = new Set((who.wr || []).map(String));
  return (session.wr || []).some((r) => !now.has(String(r)));
}

function apply(session, who) {
  if (!who) return session;
  const { allianceId: _a, wr: _w, ...rest } = session;
  return {
    ...rest,
    role: who.role,
    alliance: who.alliance,
    ...(who.allianceId ? { allianceId: who.allianceId } : {}),
    ...(who.wr?.length ? { wr: who.wr } : {}),
    checked: true,
  };
}

/**
 * A verified pass with its alliance, rank and game roles as they are now (see above).
 * null stays null; a pass under a day old, and one that can't be checked, come back as they
 * are.
 */
export async function freshSession(
  session,
  { env = process.env, now = Date.now(), resolve = resolveMember } = {},
) {
  if (!session?.uid || !session.iat || now - session.iat < CHECK_MS) return session;
  const key = keyFor(session.uid, env);
  const held = memo.get(key);
  if (held && held.until > now) return apply(session, held.who);

  const keep = (rec) => {
    if (memo.size >= MEMO_MAX) memo.clear();
    memo.set(key, rec);
  };
  // What another server found
  let canStore = true;
  try {
    const [raw] = await store([['GET', key]], { env });
    const rec = raw ? JSON.parse(raw) : null;
    if (rec?.who && rec.until > now) {
      keep(rec);
      return apply(session, rec.who);
    }
  } catch {
    canStore = false; // no store: this server's memory alone
  }

  let who;
  try {
    const found = await resolve(String(session.uid), { username: session.name || '' });
    const pass = found?.pass;
    who = pass
      ? {
          role: pass.role,
          alliance: pass.alliance,
          ...(pass.allianceId ? { allianceId: pass.allianceId } : {}),
          ...(pass.wr?.length ? { wr: pass.wr } : {}),
        }
      : { role: 'public', alliance: '' };
  } catch (err) {
    console.warn('Login pass not checked again:', err.message);
    keep({ until: now + FAILED_MS, who: null });
    return session;
  }
  const down = takesAway(session, who);
  if (down)
    console.warn(
      `Login pass: less than it says for ${session.uid} (${session.role} → ${who.role})`,
    );
  const rec = { until: now + (down ? DOWN_MS : CHECK_MS), who };
  keep(rec);
  if (canStore) {
    const seconds = Math.ceil((rec.until - now) / 1000);
    await store([['SET', key, JSON.stringify(rec), 'EX', String(seconds)]], { env }).catch(
      () => {},
    );
  }
  return apply(session, who);
}
