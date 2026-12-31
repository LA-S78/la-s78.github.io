// api/_usage.js
// The site counting its own use of the free plans (owner, 2026-12-18: "a usage card on the
// Stewards page", after the usage review found Upstash's monthly commands running out).
// Helpers, not an endpoint: Stewards read it on Steward Tools (js/usage-card.js, through
// /api/dashboard?usage=1).
//
// What is counted, per UTC day:
//   commands  store commands sent to Upstash (every one goes through store(), _map_session.js)
//   cpuMs     this server's CPU time (the whole process, start-up included), as Vercel's
//             "Active CPU" counts it, roughly: Vercel also counts work the site can't see
//   calls     function calls (each request to one of the api/ functions)
//   startMs   CPU spent starting servers (loading the code before their first call), and
//   starts    how many servers started; the rest of cpuMs outside the parts' calls is work
//             done after answering (pictures, Ably, saving) and between calls
// and the same per part of the site (`parts`: which function, and inside it which feature;
// a part's CPU is measured per call, so calls running at once can count some twice).
//
// Each server keeps its counts in memory and saves them every FLUSH_MS while it's busy, in
// ONE store command: its day's running totals, under its own field of the day's hash
// (`use:<day>`, field `<site>:<server>`). A server that stops loses what it counted since its
// last save, so the figures read a little low. Live and the test site share the store (and
// Vercel's project), so both are counted, side by side. A Steward can type in Upstash's real
// figure (`use:cal`) to line the card up with its own page. Vercel's and the others' costs
// come from a daily job instead (api/_costs.js; owner, 2026-12-27).

import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { getWaitUntil } from './_after_response.js';
import { COSTS_KEY, VERCEL_PLAN, readCosts } from './_costs.js';

/** The free plan's monthly limit (Upstash; the site moved to Vercel Pro on 2026-12-27). */
export const LIMITS = { commands: 500000 };
/** Upstash's pay-as-you-go price in US dollars, from the first command (looked up 2026-12-27). */
export const UPSTASH_PRICE = { per100k: 0.2 };
/** The month's spending to aim for on pay as you go, until a Steward sets another (dollars). */
const UPSTASH_TARGET = 5;
/** The parts of the site, in the card's order. */
export const PARTS = [
  'lantern-discord',
  'lantern-page',
  'check',
  'lantern-check',
  'board',
  'discord',
  'site',
];
const FLUSH_MS = 5 * 60 * 1000;
const KEEP_S = 70 * 24 * 3600;
const DAY_MS = 24 * 3600 * 1000;

const where = new AsyncLocalStorage();
const server = randomBytes(4).toString('hex');
let tally = null; // { day, commands, cpuMs, calls, startMs, starts, parts: { part: [commands, cpuMs, calls] } }
let finished = []; // earlier days' tallies not yet saved
let cpuSeen = { user: 0, system: 0 }; // the process's CPU already counted (from its start)
let savedAt = 0;
let started = false; // this server's start-up counted
let saving = false;
const expirySet = new Set(); // days whose hash expiry this server has set

const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (now) => {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
/** Where this deployment is: live, dev (the test site) or local. */
export const siteOf = (env = process.env) =>
  env.VERCEL_ENV === 'production' ? 'live' : env.VERCEL_ENV === 'preview' ? 'dev' : 'local';

/** Today's tally (a new day's starts fresh; the old one waits to be saved). */
function today(now = Date.now()) {
  const day = dayOf(now);
  if (tally?.day !== day) {
    if (tally) finished.push(tally);
    tally = { day, commands: 0, cpuMs: 0, calls: 0, startMs: 0, starts: 0, parts: {} };
  }
  return tally;
}
const partOf = (t, part) => (t.parts[part] ||= [0, 0, 0]);
/** The process's CPU since it was last counted, added to today's. */
function sweepCpu(now) {
  const c = process.cpuUsage();
  const ms = (c.user - cpuSeen.user + c.system - cpuSeen.system) / 1000;
  cpuSeen = c;
  if (ms > 0) today(now).cpuMs += ms;
}

/** Store commands sent (called by store()). */
export function countCommands(n, now = Date.now()) {
  if (!n) return;
  const t = today(now);
  t.commands += n;
  partOf(t, where.getStore()?.part || 'site')[0] += n;
}

/** Names the part of the site the current call belongs to (once it knows, e.g. a Lantern button). */
export function setPart(part) {
  const ctx = where.getStore();
  if (ctx && PARTS.includes(part)) ctx.part = part;
}

/**
 * An api/ function counted: its call, its CPU and its store commands (also those made after
 * it answers), under `part` unless it names a narrower one with setPart().
 */
export function withUsage(part, handler) {
  return async function counted(req, res) {
    const ctx = { part };
    const c0 = process.cpuUsage();
    if (!started) {
      // Everything before the first call is the server starting (loading the code)
      started = true;
      const t = today();
      t.startMs += (c0.user + c0.system) / 1000;
      t.starts += 1;
    }
    return where.run(ctx, async () => {
      try {
        return await handler(req, res);
      } finally {
        try {
          const now = Date.now();
          const d = process.cpuUsage(c0);
          const t = today(now);
          t.calls += 1;
          const p = partOf(t, ctx.part);
          p[1] += (d.user + d.system) / 1000;
          p[2] += 1;
          sweepCpu(now);
          saveSoon({ now });
        } catch (err) {
          console.warn('Usage not counted:', err.message);
        }
      }
    });
  };
}

/** The store command that saves this server's tallies (exported for tests). */
export function saveCommands({ env = process.env } = {}) {
  const site = siteOf(env);
  const cmds = [];
  for (const t of [...finished, tally].filter(Boolean)) {
    const key = `use:${t.day}`;
    const parts = Object.fromEntries(
      Object.entries(t.parts).map(([k, v]) => [k, v.map((n) => Math.round(n))]),
    );
    cmds.push([
      'HSET',
      key,
      `${site}:${server}`,
      JSON.stringify({
        commands: t.commands,
        cpuMs: Math.round(t.cpuMs),
        calls: t.calls,
        startMs: Math.round(t.startMs || 0),
        starts: t.starts || 0,
        parts,
      }),
    ]);
    if (!expirySet.has(t.day)) cmds.push(['EXPIRE', key, KEEP_S]);
  }
  return cmds;
}

/**
 * Saves this server's counts if FLUSH_MS have passed (or a day ended), after the answer where
 * Vercel allows; off outside Vercel unless USAGE_SAVE=1 (tests), so other tests' counts of
 * store commands stay as they were.
 */
export function saveSoon({ env = process.env, now = Date.now(), force = false } = {}) {
  const waitUntil = getWaitUntil();
  if (!waitUntil && env.USAGE_SAVE !== '1') return null;
  if (saving || (!force && !finished.length && now - savedAt < FLUSH_MS)) return null;
  saving = true;
  savedAt = now;
  // Its own commands are counted as "everything else", whichever call set it off
  const job = where.run({ part: 'site' }, async () => {
    try {
      const { store, storeConfig } = await import('./_map_session.js');
      if (!storeConfig(env)) return;
      sweepCpu(now);
      const cmds = saveCommands({ env });
      const days = [...finished, tally].filter(Boolean).map((t) => t.day);
      await store(cmds, { env });
      days.forEach((d) => expirySet.add(d));
      finished = [];
    } catch (err) {
      console.warn('Usage not saved:', err.message);
    } finally {
      saving = false;
    }
  });
  if (waitUntil) waitUntil(job);
  return job;
}

/** Forgets this server's counts (tests). */
export function forgetUsage() {
  tally = null;
  finished = [];
  savedAt = 0;
  saving = false;
  expirySet.clear();
  started = false;
}

// --- Reading it back (Stewards) ---

export const CAL_KEY = 'use:cal';
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** The days of the cycle that started on `startDay` (1–28) and contains `now`, oldest first. */
export function cycleDays(startDay, now = Date.now()) {
  const d = new Date(now);
  const s = Math.min(28, Math.max(1, Math.trunc(num(startDay)) || 1));
  let y = d.getUTCFullYear();
  let m = d.getUTCMonth();
  if (d.getUTCDate() < s) m -= 1;
  const start = Date.UTC(y, m, s);
  const end = Date.UTC(y, m + 1, s);
  const days = [];
  for (let t = start; t < end; t += DAY_MS) days.push(dayOf(t));
  const sofar = days.filter((x) => x <= dayOf(now));
  return { start: dayOf(start), length: days.length, days: sofar };
}

/** One day's hash summed: totals and parts, overall and for each site. */
function sumDay(raw) {
  const out = { commands: 0, cpuMs: 0, calls: 0, startMs: 0, starts: 0, parts: {}, sites: {} };
  const list = Array.isArray(raw)
    ? raw.filter((_, i) => i % 2 === 0).map((k, i) => [k, raw[i * 2 + 1]])
    : Object.entries(raw || {});
  for (const [field, json] of list) {
    let v;
    try {
      v = JSON.parse(json);
    } catch {
      continue;
    }
    const site = String(field).split(':')[0];
    const s = (out.sites[site] ||= { commands: 0, cpuMs: 0, calls: 0 });
    for (const k of ['commands', 'cpuMs', 'calls']) {
      out[k] += num(v[k]);
      s[k] += num(v[k]);
    }
    out.startMs += num(v.startMs);
    out.starts += num(v.starts);
    for (const [p, arr] of Object.entries(v.parts || {})) {
      const o = (out.parts[p] ||= [0, 0, 0]);
      for (let i = 0; i < 3; i++) o[i] += num(arr?.[i]);
    }
  }
  return out;
}

/**
 * The card's figures: { days: [{ day, commands, cpuMs, calls, parts, sites }] (newest first,
 * Upstash's month and the last 7 days), cal, cycles: { upstash }, limits, prices,
 * targets, costs, plan }.
 * `cal.upstashPlan` is 'payg' once a Steward has said so; anything else is the free plan.
 */
export async function usageReport({ env = process.env, now = Date.now() } = {}) {
  const { store } = await import('./_map_session.js');
  const [calRaw, costsRaw] = await store(
    [
      ['GET', CAL_KEY],
      ['GET', COSTS_KEY],
    ],
    { env },
  );
  let cal = {};
  try {
    cal = JSON.parse(calRaw || '{}') || {};
  } catch {
    cal = {};
  }
  const cycles = { upstash: cycleDays(cal.upstashDay, now) };
  const want = new Set(cycles.upstash.days);
  for (let i = 0; i < 7; i++) want.add(dayOf(now - i * DAY_MS));
  const days = [...want].sort().reverse();
  const raw = await store(
    days.map((d) => ['HGETALL', `use:${d}`]),
    { env },
  );
  return {
    now,
    days: days.map((day, i) => ({ day, ...sumDay(raw[i]) })),
    cal,
    cycles,
    limits: LIMITS,
    prices: { upstash: UPSTASH_PRICE },
    targets: { upstash: num(cal.upstashTarget) || UPSTASH_TARGET },
    costs: readCosts(costsRaw),
    plan: VERCEL_PLAN,
  };
}

/**
 * Lines the card up with Upstash's real figure, typed in by a Steward (blank ones keep the
 * last): the month's commands, the day its month starts, which plan it's on and the
 * month's target spending (these change what the card shows; the plan also sets the planning
 * board's monthly limit, boardCaps in api/_map_session.js). Kept with what the site had
 * counted by then, so the card can add on from there and say how far apart they were.
 */
export async function calibrate(body, { env = process.env, now = Date.now() } = {}) {
  const { store } = await import('./_map_session.js');
  const report = await usageReport({ env, now });
  const cal = { ...report.cal };
  const given = (v) => v !== undefined && v !== null && String(v).trim() !== '';
  const whole = (v, max) => {
    const n = Number(String(v).replace(/[\s,]/g, ''));
    if (!Number.isFinite(n) || n < 0 || n > max) throw new Error('bad number');
    return n;
  };
  if (given(body?.upstashPlan)) {
    if (!['free', 'payg'].includes(body.upstashPlan)) throw new Error('bad number');
    cal.upstashPlan = body.upstashPlan;
  }
  if (given(body?.upstashTarget)) {
    const target = Math.round(whole(body.upstashTarget, 10000) * 100) / 100;
    if (!target) throw new Error('bad number');
    cal.upstashTarget = target;
  }
  if (given(body?.upstashDay)) cal.upstashDay = Math.max(1, Math.round(whole(body.upstashDay, 28)));
  if (given(body?.commands)) {
    const days = new Set(cycleDays(cal.upstashDay, now).days);
    const counted = report.days.reduce((n, d) => n + (days.has(d.day) ? num(d.commands) : 0), 0);
    cal.commands = { real: whole(body.commands, 1e9), counted, at: now };
  }
  await store([['SET', CAL_KEY, JSON.stringify(cal)]], { env });
  return usageReport({ env, now });
}
