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
// A check that takes something away from the pass in hand (a lower rank, another or no
// alliance, a game role gone) counts for 10 minutes only, then is asked again: Discord not
// answering one of its requests reads as "not an officer" or "no roles", and that mustn't
// stick for a day. Judged per pass, each time (someone's phone and laptop can hold different
// passes: what takes nothing from one may take a rank from the other). When Discord or the
// Gist can't be asked at all, the pass stands as it is (tried again in 5 minutes): an outage
// doesn't lock everyone out, nor sign anyone out.
import { resolveMember } from './_member.js';
import { store } from './_map_session.js';

export const CHECK_MS = 24 * 3600 * 1000;
const DOWN_MS = 10 * 60 * 1000;
const FAILED_MS = 5 * 60 * 1000;
const MEMO_MAX = 2000;

const memo = new Map(); // key → { until, at, who } (who: null = couldn't be checked)
const flying = new Map(); // key → a look-up under way (one at a time per person)
/** Forgets what this server remembers (tests). */
export const forgetFresh = () => {
  memo.clear();
  flying.clear();
};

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

/** Is this kept answer still good for this pass? */
const good = (rec, session, now, within) =>
  rec.until > now &&
  (!rec.who ||
    now - (rec.at || 0) < (takesAway(session, rec.who) ? Math.min(DOWN_MS, within) : within));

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
 * are. `within`: how old an answer may be, for what needs it fresher than a day (the officers'
 * summary on a phone, api/_phone_widgets.js).
 */
export async function freshSession(
  session,
  { env = process.env, now = Date.now(), resolve = resolveMember, within = CHECK_MS } = {},
) {
  if (!session?.uid || !session.iat || now - session.iat < within) return session;
  const key = keyFor(session.uid, env);
  const held = memo.get(key);
  if (held && good(held, session, now, within)) return apply(session, held.who);

  const keep = (rec) => {
    if (memo.size >= MEMO_MAX) memo.clear();
    memo.set(key, rec);
  };
  // What another server found
  let canStore = true;
  try {
    const [raw] = await store([['GET', key]], { env });
    const rec = raw ? JSON.parse(raw) : null;
    if (rec?.who && good(rec, session, now, within)) {
      keep(rec);
      return apply(session, rec.who);
    }
  } catch {
    canStore = false; // no store: this server's memory alone
  }

  // One look-up at a time per person: a page's first requests arrive together (and one may
  // have finished while this one read the store)
  const since = memo.get(key);
  if (since?.who && good(since, session, now, within)) return apply(session, since.who);
  let look = flying.get(key);
  if (!look) {
    look = resolve(String(session.uid), { username: session.name || '', needGist: true }).then(
      (found) => {
        const pass = found?.pass;
        return pass
          ? {
              role: pass.role,
              alliance: pass.alliance,
              ...(pass.allianceId ? { allianceId: pass.allianceId } : {}),
              ...(pass.wr?.length ? { wr: pass.wr } : {}),
            }
          : { role: 'public', alliance: '' };
      },
    );
    flying.set(key, look);
    look.then(
      () => flying.delete(key),
      () => flying.delete(key),
    );
  }
  let who;
  try {
    who = await look;
  } catch (err) {
    console.warn('Login pass not checked again:', err.message);
    keep({ until: now + FAILED_MS, who: null });
    return session;
  }
  if (takesAway(session, who))
    // (no Discord ID: server logs are read when looking for faults; owner, 2026-12-28)
    console.warn(`Login pass: less than it says (${session.role} → ${who.role})`);
  const rec = { until: now + CHECK_MS, at: now, who };
  keep(rec);
  if (canStore) {
    await store([['SET', key, JSON.stringify(rec), 'EX', String(CHECK_MS / 1000)]], {
      env,
    }).catch(() => {});
  }
  return apply(session, who);
}
