// _scripts/collect_costs.mjs
// The costs card's daily job (.github/workflows/costs.yml; owner, 2026-12-27): asks Vercel,
// Cloudflare and Ably what this month has cost or used, and sends the live site only the totals
// (api/_costs.js). The keys stay on GitHub. The repository is public and so is this job's log:
// print which services worked and an HTTP status, NEVER an amount, a name, an ID or an answer.
//
//   VERCEL_BILLING_TOKEN or VERCEL_TOKEN, VERCEL_ORG_ID    Vercel: a token for the whole team
//   CLOUDFLARE_BILLING_TOKEN, CLOUDFLARE_ACCOUNT_ID         Cloudflare: "Billing Read" only
//   ABLY_STATS_TOKEN                                        Ably: "Read Stats" only
//   REMINDER_SECRET                                         to send the totals to the site
// A service whose key is missing is reported as not connected.

import { pathToFileURL } from 'node:url';

const DAY_MS = 24 * 3600 * 1000;
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const midnight = (ms) => Date.parse(day(ms));

/** A request's body as text; throws with the status only. */
async function ask(url, { token, ...options }, fetcher) {
  const res = await fetcher(url, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, ...options.headers },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** The calendar month around `now`: used when a company lists no charges to go by. */
function calendarMonth(now) {
  const d = new Date(now);
  const at = (add) => day(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + add, 1));
  return { start: at(0), end: at(1) };
}

/**
 * Charges (one per product and day, the FOCUS format both companies use) as the current
 * billing month's total and its days, by `field`. Only whole days: `through` is the last.
 */
export function monthOf(rows, field, now, through) {
  const use = rows.filter((r) => r.ChargeCategory === 'Usage');
  const current = use.find(
    (r) => Date.parse(r.BillingPeriodStart) <= now && Date.parse(r.BillingPeriodEnd) > now,
  );
  let period;
  if (current)
    period = {
      start: day(Date.parse(current.BillingPeriodStart)),
      end: day(Date.parse(current.BillingPeriodEnd)),
    };
  else {
    // A new month with nothing charged yet starts where the last one ended
    const ends = use.map((r) => Date.parse(r.BillingPeriodEnd)).filter(Number.isFinite);
    const last = Math.max(...ends);
    if (ends.length && last <= now && now - last < 31 * DAY_MS) {
      const next = new Date(last);
      next.setUTCMonth(next.getUTCMonth() + 1);
      period = { start: day(last), end: day(next.getTime()) };
    } else period = calendarMonth(now);
  }
  const days = new Map();
  let cost = 0;
  for (const r of use) {
    const d = day(Date.parse(r.ChargePeriodStart));
    if (d > through) continue;
    const n = Number(r[field] ?? 0);
    if (!Number.isFinite(n)) throw new Error('unexpected answer');
    days.set(d, (days.get(d) || 0) + n);
    if (d >= period.start && d < period.end) cost += n;
  }
  // Corrections can take a day a hair below nothing
  const list = [...days].sort().map(([d, n]) => [d, Math.max(0, n)]);
  return { ...period, through, cost: Math.max(0, cost), days: list };
}

/** Vercel: the use its plan's $20 goes towards, before that credit (EffectiveCost). */
export async function vercel(env, now, fetcher = fetch) {
  const token = env.VERCEL_BILLING_TOKEN || env.VERCEL_TOKEN;
  if (!token) return { off: true };
  const url = new URL('https://api.vercel.com/v1/billing/charges');
  url.searchParams.set('from', new Date(midnight(now) - 32 * DAY_MS).toISOString());
  url.searchParams.set('to', new Date(now).toISOString());
  if (env.VERCEL_ORG_ID) url.searchParams.set('teamId', env.VERCEL_ORG_ID);
  const text = await ask(url, { token }, fetcher);
  const rows = text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
  // Its days start at midnight in Los Angeles: 07:00 UTC in summer, 08:00 in winter
  return monthOf(rows, 'EffectiveCost', now, day(now - 8 * 3600 * 1000 - DAY_MS));
}

/** Cloudflare: what is really charged, past its free amounts (BilledCost). */
export async function cloudflare(env, now, fetcher = fetch) {
  const token = env.CLOUDFLARE_BILLING_TOKEN;
  if (!token || !env.CLOUDFLARE_ACCOUNT_ID) return { off: true };
  const account = encodeURIComponent(env.CLOUDFLARE_ACCOUNT_ID.trim());
  const text = await ask(
    `https://api.cloudflare.com/client/v4/accounts/${account}/billable/usage`,
    {
      token,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // 31 days is the most it answers for
      body: JSON.stringify({
        Metric: 'cost',
        Granularity: 'DAILY',
        TimePeriod: {
          From: new Date(midnight(now) - 30 * DAY_MS).toISOString(),
          To: new Date(midnight(now) + DAY_MS).toISOString(),
        },
      }),
    },
    fetcher,
  );
  const answer = JSON.parse(text);
  if (!answer.success || !Array.isArray(answer.result)) throw new Error('unexpected answer');
  return monthOf(answer.result, 'BilledCost', now, day(now - DAY_MS));
}

/** Ably: this calendar month's messages and the most connections at once. */
export async function ably(env, now, fetcher = fetch) {
  const token = env.ABLY_STATS_TOKEN;
  if (!token) return { off: true };
  const api = 'https://control.ably.net/v1';
  const me = JSON.parse(await ask(`${api}/me`, { token }, fetcher));
  if (!me?.account?.id) throw new Error('unexpected answer');
  const account = encodeURIComponent(me.account.id);
  const stats = JSON.parse(
    await ask(`${api}/accounts/${account}/stats?unit=month&limit=1`, { token }, fetcher),
  );
  if (!Array.isArray(stats)) throw new Error('unexpected answer');
  // Empty months are left out, and so is a zero
  const month = stats.find((s) => String(s.intervalId).startsWith(day(now).slice(0, 7)));
  return {
    messages: Number(month?.entries?.['messages.all.all.count'] || 0),
    peak: Number(month?.entries?.['connections.all.peak'] || 0),
  };
}

export async function collect(env, now = Date.now(), fetcher = fetch, log = console.log) {
  const out = {};
  for (const [name, get] of Object.entries({ vercel, cloudflare, ably })) {
    try {
      out[name] = await get(env, now, fetcher);
      log(`${name}: ${out[name].off ? 'not connected (no key)' : 'collected'}`);
    } catch (err) {
      out[name] = { failed: true };
      // Our own words only: a parsing error can quote the answer
      const why = /^(HTTP \d+|unexpected answer)$/.test(err.message) ? err.message : err.name;
      log(`::warning::${name}: not collected (${why})`);
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const secret = String(process.env.REMINDER_SECRET || '').replace(/\s+/g, '');
  if (!secret) {
    console.log('::error::The REMINDER_SECRET secret is not set (Settings → Secrets → Actions).');
    process.exit(1);
  }
  const costs = await collect(process.env);
  const res = await fetch('https://la-s78.app/api/calendar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-reminder-secret': secret },
    body: JSON.stringify({ action: 'save-costs', costs }),
    signal: AbortSignal.timeout(40_000),
  });
  console.log(
    res.ok ? 'Sent to the site.' : `::error::The site refused them (HTTP ${res.status}).`,
  );
  if (!res.ok) process.exit(1);
}
