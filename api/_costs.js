// api/_costs.js
// The daily cost totals on Steward Tools' costs card (owner, 2026-12-27).
// Helpers, not an endpoint: .github/workflows/costs.yml collects them once a day with keys that
// stay on GitHub (_scripts/collect_costs.mjs) and sends only the totals here, through POST
// /api/calendar { action: 'save-costs' }. Stewards read them with the card's other figures
// (api/_usage.js usageReport).
//
// Kept under one key, `use:costs`:
//   { at, vercel, cloudflare, ably }    at: when the job last reported (ms)
// and for each service:
//   { off: true }                       no key for it on GitHub yet
//   { at, start, end, through, cost, days: [[day, dollars]] }   vercel, cloudflare: the billing
//                               month, its cost up to `through` (the last whole day), recent days
//   { at, messages, peak }              ably: the calendar month
//   ... with failed: true               the last try failed; the figures are the last good ones
// Only these numbers and dates are ever kept: anything else in the request is dropped, so an
// account's name or ID can't end up here.

export const COSTS_KEY = 'use:costs';
/** Vercel Pro: the monthly fee, and the use it includes (US dollars). */
export const VERCEL_PLAN = { fee: 20, included: 20 };
const SERVICES = ['vercel', 'cloudflare', 'ably'];
const MAX_DAYS = 40;

const isDay = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v));
const amount = (v, max) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max)
    throw new Error('bad costs');
  return v;
};
const dollars = (v) => Math.round(amount(v, 1e6) * 1e4) / 1e4;

/** One service's report, checked: only the known fields; throws on anything malformed. */
function cleanService(name, raw) {
  if (!raw || typeof raw !== 'object') throw new Error('bad costs');
  if (raw.off === true) return { off: true };
  if (raw.failed === true) return { failed: true };
  if (name === 'ably')
    return {
      messages: Math.round(amount(raw.messages, 1e12)),
      peak: Math.round(amount(raw.peak, 1e9)),
    };
  if (![raw.start, raw.end, raw.through].every(isDay) || raw.end <= raw.start)
    throw new Error('bad costs');
  if (!Array.isArray(raw.days) || raw.days.length > MAX_DAYS) throw new Error('bad costs');
  const days = raw.days.map((d) => {
    if (!Array.isArray(d) || !isDay(d[0])) throw new Error('bad costs');
    return [d[0], dollars(d[1])];
  });
  const { start, end, through } = raw;
  return { start, end, through, cost: dollars(raw.cost), days };
}

/** What to keep: the new report, with a failed service's last good figures carried over. */
export function mergeCosts(old, body, now = Date.now()) {
  const out = { at: now };
  for (const name of SERVICES) {
    const next = cleanService(name, body?.[name]);
    const last = old?.[name];
    if (next.off) out[name] = next;
    else if (next.failed) out[name] = last?.at ? { ...last, failed: true } : { failed: true };
    else out[name] = { ...next, at: now };
  }
  return out;
}

const parse = (raw) => {
  try {
    return JSON.parse(raw || 'null') || null;
  } catch {
    return null;
  }
};
export const readCosts = parse;

/** Saves the daily report (throws 'bad costs' when it isn't one). */
export async function saveCosts(body, { env = process.env, now = Date.now() } = {}) {
  const { store } = await import('./_map_session.js');
  mergeCosts(null, body, now); // refused before the store is touched
  const [raw] = await store([['GET', COSTS_KEY]], { env });
  await store([['SET', COSTS_KEY, JSON.stringify(mergeCosts(parse(raw), body, now))]], { env });
}
