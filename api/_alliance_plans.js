// api/_alliance_plans.js
// Alliance plans (owner, 2026-12-14): each alliance's own plan for Season 2's map, saved on
// the server, seen and changed by that alliance's R4s and R5s only (not members, not other
// alliances; owner: "private, viewable by their R4s/R5s only"). Stewards count as anyone
// else: only an alliance they are an R4/R5 of.
//
// Stored in the Gist as alliance-plans.json, by alliance ID (so a renamed alliance keeps its
// plan), one plan per alliance per season:
//   { plans: { al_…: { s2: { changes: { S2_A1: 'WLO', S2_B2: 'Unclaimed' }, by, at } } } }
// `changes` are what the plan changes on Season 2's map, owners as tags as they were written
// (like a shared plan link: a plan is for planning now). No other endpoint sends this file,
// and the test site's copy of the live data leaves it out (api/_gist.js NOT_COPIED).
//
// Through /api/dashboard (signed in):
//   GET  ?alliance-plan=2                                → { plan: { changes, by, at } | null, tag }
//   POST { action: 'alliance-plan-save', season: 2, changes, seen, replace }
//        `seen` is the plan's `at` when the page last read it (0: none). If someone saved since,
//        nothing is saved: 409 { code: 'newer', plan } so the page can ask; `replace: true`
//        saves anyway. Empty `changes` removes the plan.

import { SEASON2_SQUARE } from './_map_seasons.js';
import { gistJson, updateGist } from './_gist.js';
import { say } from './_messages.js';
import { keyPrefix, store } from './_map_session.js';

// One save of a plan at a time, each from the Gist as it is then (2026-12-23). A save worked
// out from the Gist read at the start of the request, landing after another officer's, went
// through updateGist's repair, which puts the other save back and takes "ours" out again:
// the plan's `at` came out as the one this page had seen, so nothing looked newer and the
// other officer's plan was replaced without the question. With the store's lock the second
// save reads the first one's plan and asks. Without a store: as before.
const LOCK_MS = 12000;
const UNLOCK = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;
async function planLock(name, env = process.env) {
  const key = `${keyPrefix(env)}planlock:${name}`;
  const mine = `${Date.now()}-${Math.random()}`;
  try {
    for (let i = 0; i < 12; i++) {
      const [got] = await store([['SET', key, mine, 'NX', 'PX', String(LOCK_MS)]], { env });
      if (got) break;
      await new Promise((r) => setTimeout(r, 500));
    }
  } catch {
    return { fresh: false, release: async () => {} };
  }
  return {
    fresh: true,
    release: () => store([['EVAL', UNLOCK, 1, key, mine]], { env }).catch(() => {}),
  };
}

export const PLANS_FILE = 'alliance-plans.json';
const SEASONS = { 2: { key: 's2', square: SEASON2_SQUARE } };
/** More than the map has squares: a plan can't be bigger than the map. */
const MAX_CHANGES = 200;

/** An owner as the map writes it: a tag, or "Unclaimed". */
const validOwner = (v) =>
  typeof v === 'string' && v.length >= 1 && v.length <= 12 && !/[\u0000-\u001f<>]/.test(v);

/** Who may: an R4 or R5 whose alliance is known by its ID. Their alliance's ID, or null. */
export function planAlliance(session) {
  if (!session || !['R4', 'R5'].includes(session.role)) return null;
  return typeof session.allianceId === 'string' && session.allianceId ? session.allianceId : null;
}

/** A plan's changes as sent by a page: only real squares and owners. Null when it isn't one. */
export function cleanChanges(changes, season) {
  const spec = SEASONS[season];
  if (!spec || !changes || typeof changes !== 'object' || Array.isArray(changes)) return null;
  const out = {};
  for (const [square, owner] of Object.entries(changes)) {
    const tag = owner && typeof owner === 'object' ? owner.owner : owner;
    if (!spec.square.test(square) || !validOwner(tag)) return null;
    out[square] = tag;
  }
  return Object.keys(out).length > MAX_CHANGES ? null : out;
}

/** The alliance's plan for a season, or null. */
export function readPlan(gist, allianceId, season) {
  const spec = SEASONS[season];
  const plan = spec && gistJson(gist, PLANS_FILE, {}).plans?.[allianceId]?.[spec.key];
  if (!plan || typeof plan !== 'object' || !plan.changes) return null;
  return { changes: plan.changes, by: plan.by || '', at: Number(plan.at) || 0 };
}

/** Handles ?alliance-plan= and action 'alliance-plan-save' (api/dashboard.js). */
export async function alliancePlan(req, res, { gist, session, deps = {} }) {
  const save = deps.updateGist || updateGist;
  const now = deps.now || Date.now();
  const isGet = req.method === 'GET';
  const season = Number(isGet ? req.query?.['alliance-plan'] : req.body?.season);
  if (!SEASONS[season]) return res.status(400).json({ error: say('alliance_plan.bad') });
  const id = planAlliance(session);
  if (!id) {
    return res.status(403).json({ error: say('alliance_plan.officers_only'), code: 'officers' });
  }
  const tag = session.alliance;
  if (isGet) return res.status(200).json({ plan: readPlan(gist, id, season), tag });

  const changes = cleanChanges(req.body?.changes, season);
  if (!changes) return res.status(400).json({ error: say('alliance_plan.bad') });
  const seen = Number(req.body?.seen) || 0;
  const replace = req.body?.replace === true;
  const key = SEASONS[season].key;
  const by = String(session.name || '').slice(0, 64) || 'Someone';
  const lock = await (deps.lock || planLock)(`${id}:${season}`);
  let out;
  try {
    out = await save(
      (g) => {
        const current = readPlan(g, id, season);
        // Someone saved since this page read the plan: ask before replacing their work
        if (current && current.at !== seen && !replace) return { newer: current };
        const file = gistJson(g, PLANS_FILE, {});
        const plans = { ...(file.plans || {}) };
        const mine = { ...(plans[id] || {}) };
        if (Object.keys(changes).length) mine[key] = { changes, by, at: now };
        else delete mine[key];
        if (Object.keys(mine).length) plans[id] = mine;
        else delete plans[id];
        return {
          files: { [PLANS_FILE]: { ...file, plans } },
          description: `Alliance plan saved (${tag})`,
        };
      },
      lock.fresh ? {} : { gist },
    );
  } finally {
    await lock.release();
  }
  if (out?.newer) {
    return res.status(409).json({
      error: say('alliance_plan.newer', { name: out.newer.by }),
      code: 'newer',
      plan: out.newer,
    });
  }
  const plan = Object.keys(changes).length ? { changes, by, at: now } : null;
  return res.status(200).json({ ok: true, plan, tag });
}

/** Is this request for an alliance plan? */
export const isAlliancePlanRequest = (req) =>
  (req.method === 'GET' && req.query?.['alliance-plan'] !== undefined) ||
  (req.method === 'POST' && req.body?.action === 'alliance-plan-save');
