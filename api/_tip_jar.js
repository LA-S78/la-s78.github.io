// api/_tip_jar.js
// The tip jar (owner, 2026-12-21): tips on Ko-fi fill a lantern on the Support page
// (support.html, js/support.js). Ko-fi tells us about each tip with a webhook
// (POST /api/proposal?kofi=1); we check Ko-fi's verification token and add ONLY the amount
// to that month's total. Never the tipper's name, email or message (owner's privacy rule).
//
// Tiers, in order (owner, 2026-12-21): £5 the Discord bot, £20 the website, £20 development
// (AI tools; was £40 until the owner lowered it, 2026-12-21); the lantern is full at their sum. A surplus carries over (owner): what is over
// the goal in one month starts the next month's lantern.
//
// Store (Upstash, store() in _map_session.js), prefix tj:<live|dev|local>:
//   months  hash YYYY-MM -> pence received that month (kept: a few bytes a month)
//   seen:<transaction id>  set once, 90 days, so Ko-fi's retries are not counted twice
//
// Vercel settings: KOFI_VERIFICATION_TOKEN (Sensitive; from Ko-fi's API page), and
// optionally KOFI_CURRENCY (default GBP; tips in another currency are not counted).
import { timingSafeEqual } from 'node:crypto';
import { store } from './_map_session.js';

export const TIERS = [
  { key: 'bot', pence: 500 },
  { key: 'site', pence: 2000 },
  { key: 'dev', pence: 2000 },
];
export const GOAL = TIERS.reduce((sum, t) => sum + t.pence, 0);
// Ko-fi's payment kinds counted as tips (a one-off tip, or a monthly one)
const COUNTED = new Set(['Donation', 'Subscription']);
const SEEN_SECONDS = 90 * 24 * 3600;
const COUNT_ONCE =
  "if redis.call('SET', KEYS[1], '1', 'NX', 'EX', ARGV[1]) then " +
  "redis.call('HINCRBY', KEYS[2], ARGV[2], ARGV[3]) return 1 end return 0";
const MAX_PENCE = 1000000; // £10,000: anything bigger is a mistake, not a tip

export function tipPrefix(env = process.env) {
  if (env.VERCEL_ENV === 'production') return 'tj:live:';
  if (env.VERCEL_ENV === 'preview') return 'tj:dev:';
  return 'tj:local:';
}

const monthOf = (now) => new Date(now).toISOString().slice(0, 7);
function nextMonth(m) {
  const [y, mo] = m.split('-').map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
}

/** "12.50" -> 1250 pence, or null when it isn't an amount. */
export function toPence(amount) {
  const s = String(amount ?? '').trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/**
 * This month's lantern from every month's tips: what came in, what carried over from earlier
 * months, how full it is (at most GOAL) and what is already carried into next month.
 */
export function jarState(months, now = Date.now()) {
  const current = monthOf(now);
  const known = Object.keys(months || {})
    .filter((m) => /^\d{4}-\d{2}$/.test(m) && m <= current)
    .sort();
  let carry = 0;
  let m = known[0] || current;
  for (; m < current; m = nextMonth(m)) {
    carry = Math.max(0, carry + (Number(months[m]) || 0) - GOAL);
  }
  const received = Number(months?.[current]) || 0;
  const total = carry + received;
  return {
    month: current,
    goal: GOAL,
    tiers: TIERS,
    carried: carry,
    received,
    filled: Math.min(GOAL, total),
    surplus: Math.max(0, total - GOAL),
  };
}

/** The lantern now, for the page. */
export async function readJar({ env = process.env, now = Date.now() } = {}) {
  const [flat] = await store([['HGETALL', `${tipPrefix(env)}months`]], { env, now });
  const months = {};
  for (let i = 0; Array.isArray(flat) && i < flat.length; i += 2) months[flat[i]] = flat[i + 1];
  return jarState(months, now);
}

function sameSecret(given, expected) {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(String(expected || ''));
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/** Ko-fi's webhook body: a form with one field, data, holding the tip as JSON. */
function kofiData(body) {
  let raw = body;
  if (typeof raw === 'string') raw = Object.fromEntries(new URLSearchParams(raw));
  const data = raw && typeof raw === 'object' ? raw.data : null;
  if (typeof data !== 'string' || data.length > 20000) return null;
  try {
    const parsed = JSON.parse(data);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * A tip from Ko-fi: { status, json }. Ko-fi only needs a 200 to stop retrying; anything
 * not counted is still answered 200 (with why), except a wrong token (403).
 */
export async function receiveTip(body, { env = process.env, now = Date.now() } = {}) {
  if (!env.KOFI_VERIFICATION_TOKEN) return { status: 503, json: { error: 'not_set_up' } };
  const tip = kofiData(body);
  if (!tip) return { status: 400, json: { error: 'bad_request' } };
  if (!sameSecret(tip.verification_token, env.KOFI_VERIFICATION_TOKEN))
    return { status: 403, json: { error: 'forbidden' } };
  if (!COUNTED.has(tip.type)) return { status: 200, json: { counted: false, why: 'type' } };
  const currency = String(env.KOFI_CURRENCY || 'GBP').toUpperCase();
  if (String(tip.currency || '').toUpperCase() !== currency)
    return { status: 200, json: { counted: false, why: 'currency' } };
  const pence = toPence(tip.amount);
  if (!pence || pence > MAX_PENCE) return { status: 200, json: { counted: false, why: 'amount' } };
  const id = String(tip.kofi_transaction_id || '').slice(0, 100);
  if (!/^[\w-]{4,100}$/.test(id)) return { status: 400, json: { error: 'bad_request' } };
  const p = tipPrefix(env);
  // Marked seen and added in one step, so a failure can't mark a tip seen but leave it uncounted
  const [fresh] = await store(
    [['EVAL', COUNT_ONCE, 2, `${p}seen:${id}`, `${p}months`, SEEN_SECONDS, monthOf(now), pence]],
    { env, now },
  );
  if (Number(fresh) !== 1) return { status: 200, json: { counted: false, why: 'repeat' } };
  return { status: 200, json: { counted: true } };
}

/** The routes on /api/proposal: GET ?tip_jar=1 (the lantern) and POST ?kofi=1 (Ko-fi). */
export async function handleTipJar(req, res) {
  try {
    if (req.method === 'POST') {
      const out = await receiveTip(req.body);
      if (out.status !== 200) console.warn('Ko-fi webhook refused:', out.json.error);
      res.setHeader('Cache-Control', 'no-store');
      return res.status(out.status).json(out.json);
    }
    const jar = await readJar();
    // Shared by everyone: the CDN answers for a minute, so page views cost the store little
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=60');
    return res.status(200).json(jar);
  } catch (err) {
    console.error('Tip jar failed:', err.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'unavailable' });
  }
}
