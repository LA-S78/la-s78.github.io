// api/_dashboard_ids.js
// Alliance dashboards by alliance ID (docs/ALLIANCE-IDS-PLAN.md, step 5, 2026-11-22).
//
// Each alliance's dashboard is its own Gist file, named after its tag: `dashboard-<slug>.json`
// (tagSlug: RÂVN → RAVN, RâvN → RavN). The move copies every one to `dashboard-<ID>.json` in a
// single save and switches the site over (alliance-id-moves.json: { dashboards: true }); from
// then on api/_dashboard.js dashboardFile() names the ID file. The tag files are left exactly
// as they were: they are the backup (removed in the tidy-up, step 8). Undo copies the ID files
// back onto the tag files (so edits made since are kept) and switches back.
//
// Needs the alliance list moved first (step 2): the alliance's ID comes from it.

import { tagSlug } from './_alliances.js';

export const MOVES_FILE = 'alliance-id-moves.json';

const parse = (gist, name) => JSON.parse(gist?.files?.[name]?.content || 'null');

/** Is the site reading dashboards by ID? */
export const dashboardsById = (gist) => Boolean(parse(gist, MOVES_FILE)?.dashboards);

/** The alliance list (tag form, with ids once it is stored by ID). */
async function alliancesOf(gist) {
  const { gistJson } = await import('./_gist.js');
  return gistJson(gist, 'map-state.json', { alliances: {} }).alliances || {};
}

/**
 * The dashboard file named after an alliance's tag. Two alliances whose tags come to the same
 * file name (review, 2026-12-24: БИБА and any other tag with no Latin letters are both
 * "UNKNOWN"; W.L.O and WLO are both "WLO") no longer share one file, each reading and
 * overwriting the other's officers' charts: the file stays with the alliance it names (its
 * `alliance`; unnamed or absent, the first of them by tag), and each of the others has its
 * own, `dashboard-<slug>-<its ID>.json`. An alliance alone on its name is as before.
 * `tag`: the alliance's key in `alliances` (map-state.json's list).
 */
export function tagFile(tag, alliances = {}, gist = null) {
  const tags = Object.keys(alliances || {});
  const slug = tagSlug(tag, tags);
  const plain = `dashboard-${slug}.json`;
  const sharing = tags.filter((t) => t !== tag && tagSlug(t, tags) === slug);
  const ownOf = (t) =>
    `dashboard-${slug}-${alliances[t]?.id || [...String(t)].map((c) => c.codePointAt(0).toString(16)).join('-')}.json`;
  const has = (name) => Boolean(gist?.files?.[name]?.content);
  // An alliance that has had its own file keeps it, the other gone or renamed too
  // (2026-12-25: alone on the name again, it was given the other's file)
  if (gist && has(ownOf(tag))) return ownOf(tag);
  if (!sharing.length || !gist) return plain;
  let named = null;
  try {
    named = parse(gist, plain)?.alliance;
  } catch {
    named = null;
  }
  const all = [tag, ...sharing];
  // (a file naming none of them, after a rename, or naming nobody: with the first of those
  // that have no file of their own)
  const keeper = all.includes(named) ? named : all.filter((t) => !has(ownOf(t))).sort()[0];
  return keeper === tag ? plain : ownOf(tag);
}

/** [{ tag, from: tag file, to: ID file }] for every alliance with an ID. */
function pairs(alliances, gist) {
  return Object.entries(alliances)
    .filter(([, a]) => a?.id)
    .map(([tag, a]) => ({
      tag,
      from: tagFile(tag, alliances, gist),
      to: `dashboard-${a.id}.json`,
    }));
}

export async function moveDashboardsToIds({ now = new Date(), update } = {}) {
  const { updateGist } = await import('./_gist.js');
  let report = null;
  await (update || updateGist)(async (gist) => {
    if (dashboardsById(gist)) {
      report = { already: true };
      return {};
    }
    const alliances = await alliancesOf(gist);
    const list = pairs(alliances, gist);
    if (!list.length || list.length !== Object.keys(alliances).length) {
      throw new Error('Move the alliance list to IDs first.');
    }
    const files = {};
    for (const p of list) {
      const data = parse(gist, p.from);
      if (data) files[p.to] = data;
    }
    files[MOVES_FILE] = {
      ...(parse(gist, MOVES_FILE) || {}),
      dashboards: true,
      dashboards_at: now.toISOString(),
    };
    report = {
      moved: true,
      store: 'dashboards',
      counts: { dashboards: Object.keys(files).length - 1 },
      backup: 'dashboard-<tag>.json',
    };
    return {
      raw: true,
      files,
      description: `Alliance IDs step 5: ${report.counts.dashboards} dashboards copied to dashboard-<ID>.json (the tag files are kept as the backup)`,
    };
  });
  return report;
}

export async function moveDashboardsToTags({ update } = {}) {
  const { updateGist } = await import('./_gist.js');
  let report = null;
  await (update || updateGist)(async (gist) => {
    if (!dashboardsById(gist)) {
      report = { already: true };
      return {};
    }
    const files = {};
    for (const p of pairs(await alliancesOf(gist), gist)) {
      const data = parse(gist, p.to);
      if (data) files[p.from] = data;
    }
    const moves = { ...(parse(gist, MOVES_FILE) || {}) };
    delete moves.dashboards;
    delete moves.dashboards_at;
    files[MOVES_FILE] = moves;
    report = {
      undone: true,
      store: 'dashboards',
      counts: { dashboards: Object.keys(files).length - 1 },
      backup: 'dashboard-<ID>.json',
    };
    return {
      raw: true,
      files,
      description: `Alliance IDs step 5 undone: ${report.counts.dashboards} dashboards copied back to dashboard-<tag>.json`,
    };
  });
  return report;
}
