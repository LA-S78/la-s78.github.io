// api/_phone_widgets.js
// The Android widgets app (android/) connected to a person's sign-in, so its calendar can show
// their alliance's own events (owner, 2026-12-27). Asked through POST /api/verify with `phone`.
//
// The login pass never leaves the browser: it lasts 30 days and can act as the person. The app
// gets a key of its own instead, which can only read: the calendar, and for an R4 or R5 their
// alliance's officers' summary (api/_phone_officers.js):
//
// 1. The app makes a secret and opens /widgets.html with its SHA-256 (the "challenge").
// 2. There the signed-in person presses Connect: `link` gives a code for that challenge, good
//    once and for 5 minutes, which the page hands to the app through its own address
//    (las78widgets://). Another app that caught it couldn't use it: `claim` needs the secret.
// 3. `claim` swaps the code for the phone's key: random, kept here only as its SHA-256.
// 4. About once a day the app swaps the key for an access token (`renew`). That is where the
//    person's alliance is looked up again, and where a cancelled key stops working. The token
//    names the alliance and nothing about the person, and the calendar can check it without
//    the store: a phone asks for the calendar every half hour, and the store's free plan is
//    counted in requests.
// 5. The officers' summary (`officers`) is asked with the key itself, and the person's rank is
//    looked up each time, not once a day: a phone disconnected or an officer stepped down gets
//    nothing more. If Discord can't say, the answer is "not now", never the summary.
import crypto from 'node:crypto';
import { verifySessionToken } from './_tokens.js';
import { freshSession } from './_session_fresh.js';
import { store } from './_map_session.js';
import { isOfficer, officersSummary } from './_phone_officers.js';

const CODE_S = 5 * 60;
/** A rank looked up this lately counts as now (a phone asks about every half hour). */
export const OFFICER_MS = 20 * 60 * 1000;
const KEY_S = 180 * 24 * 3600;
export const ACCESS_MS = 24 * 3600 * 1000;
/** Phones one person can have connected; the oldest goes when another is added. */
export const MAX_PHONES = 5;
const ACCESS_LABEL = 'la-s78-phone-widgets-v1';

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('base64url');
const random = () => crypto.randomBytes(32).toString('base64url');
const isKey = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v);

function prefix(env) {
  const where =
    env.VERCEL_ENV === 'production' ? 'live' : env.VERCEL_ENV === 'preview' ? 'dev' : 'local';
  return `phone:${where}:`;
}

const botSecret = (env) => env.DISCORD_BOT_TOKEN;
function sign(data, env) {
  // A key of its own, as login passes have (api/_tokens.js): neither is ever taken for the other
  const key = crypto
    .createHmac('sha256', env.PORTAL_HMAC_SECRET || botSecret(env))
    .update(ACCESS_LABEL)
    .digest('hex');
  return crypto.createHmac('sha256', key).update(data).digest('base64url');
}

function makeAccess(alliance, env, now) {
  const data = Buffer.from(
    JSON.stringify({ kind: 'phone', alliance, exp: now + ACCESS_MS }),
  ).toString('base64url');
  return `${data}.${sign(data, env)}`;
}

/** The alliance an access token is for, or null when it isn't one, was altered or ran out. */
export function phoneAlliance(token, { env = process.env, now = Date.now() } = {}) {
  if (typeof token !== 'string' || !(env.PORTAL_HMAC_SECRET || botSecret(env))) return null;
  const [data, signature, more] = token.split('.');
  if (!data || !signature || more !== undefined) return null;
  const given = Buffer.from(signature);
  const right = Buffer.from(sign(data, env));
  if (given.length !== right.length || !crypto.timingSafeEqual(given, right)) return null;
  try {
    const p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    return p.kind === 'phone' && p.exp > now && p.alliance ? String(p.alliance) : null;
  } catch {
    return null;
  }
}

/** Whose events this person may see: their alliance's tag, or null. */
function allianceOf(session) {
  if (!session || !['member', 'R4', 'R5'].includes(session.role)) return null;
  const tag = String(session.alliance || '').trim();
  return tag && tag !== 'Independent' ? tag : null;
}

const answer = (status, body) => ({ status, body });
const refused = (status, reason) => answer(status, { error: reason });

/**
 * One request. `pass`: the login pass from the page (link, cancel-all). Returns
 * { status, body }; a problem's body is { error: <reason> }.
 */
export async function phoneWidgets(
  body,
  pass,
  {
    env = process.env,
    now = Date.now(),
    run = store,
    fresh = freshSession,
    summary = officersSummary,
  } = {},
) {
  if (!(env.PORTAL_HMAC_SECRET || botSecret(env))) return refused(503, 'not_set_up');
  const at = prefix(env);
  const ask = (commands) => run(commands, { env });

  if (body.phone === 'link' || body.phone === 'cancel-all') {
    const signedIn = verifySessionToken(pass, botSecret(env));
    if (!signedIn) return refused(401, 'sign_in');
    const mine = `${at}of:${signedIn.uid}`;
    if (body.phone === 'cancel-all') {
      const [keys] = await ask([['ZRANGE', mine, '0', '-1']]);
      await ask([['DEL', mine, ...(keys || []).map((k) => `${at}key:${k}`)]]);
      return answer(200, { cancelled: (keys || []).length });
    }
    if (!isKey(body.challenge)) return refused(400, 'bad_request');
    const session = await fresh(signedIn, { env });
    if (!allianceOf(session)) return refused(403, 'no_alliance');
    const code = random();
    const who = {
      uid: session.uid,
      name: session.name,
      role: session.role,
      alliance: session.alliance,
      ...(session.allianceId ? { allianceId: session.allianceId } : {}),
      iat: signedIn.iat, // when the rank was last known from a sign-in (freshSession)
    };
    await ask([
      [
        'SET',
        `${at}code:${sha256(code)}`,
        JSON.stringify({ challenge: body.challenge, who }),
        'EX',
        String(CODE_S),
      ],
    ]);
    return answer(200, { code });
  }

  if (body.phone === 'claim') {
    if (!isKey(body.code) || !isKey(body.secret)) return refused(400, 'bad_request');
    // Read and removed in one step: a code works once
    const [raw] = await ask([['GETDEL', `${at}code:${sha256(body.code)}`]]);
    const held = raw ? JSON.parse(raw) : null;
    if (!held || held.challenge !== sha256(body.secret)) return refused(401, 'code');
    const key = random();
    const mine = `${at}of:${held.who.uid}`;
    const [, , , keys] = await ask([
      ['SET', `${at}key:${sha256(key)}`, JSON.stringify(held.who), 'EX', String(KEY_S)],
      ['ZADD', mine, String(now), sha256(key)],
      ['EXPIRE', mine, String(KEY_S)],
      ['ZRANGE', mine, '0', '-1'],
    ]);
    const old = (keys || []).slice(0, -MAX_PHONES);
    if (old.length)
      await ask([
        ['DEL', ...old.map((k) => `${at}key:${k}`)],
        ['ZREM', mine, ...old],
      ]);
    const alliance = allianceOf(held.who);
    return answer(200, { key, alliance, access: makeAccess(alliance, env, now), lasts: ACCESS_MS });
  }

  if (['renew', 'cancel', 'officers'].includes(body.phone)) {
    if (!isKey(body.key)) return refused(400, 'bad_request');
    const id = sha256(body.key);
    const [raw] = await ask([['GET', `${at}key:${id}`]]);
    const who = raw ? JSON.parse(raw) : null;
    if (body.phone === 'cancel') {
      if (who)
        await ask([
          ['DEL', `${at}key:${id}`],
          ['ZREM', `${at}of:${who.uid}`, id],
        ]);
      return answer(200, { cancelled: who ? 1 : 0 });
    }
    if (!who) return refused(401, 'sign_in'); // cancelled, or half a year old
    if (body.phone === 'officers') {
      const session = await fresh(who, { env, within: OFFICER_MS });
      if (!session.checked && now - who.iat >= OFFICER_MS) return refused(503, 'not_checked');
      const own = allianceOf(session);
      if (!own || !isOfficer(session)) return refused(403, 'officers_only');
      const found = await summary(own);
      return found ? answer(200, found) : refused(403, 'officers_only');
    }
    const alliance = allianceOf(await fresh(who, { env }));
    if (!alliance) return refused(403, 'no_alliance');
    return answer(200, { alliance, access: makeAccess(alliance, env, now), lasts: ACCESS_MS });
  }

  return refused(400, 'bad_request');
}
