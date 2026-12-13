// api/_id_stores.js
// The Gist files that can be stored by alliance ID (docs/ALLIANCE-IDS-PLAN.md, steps 2–4), and
// the Steward's move for each (2026-11-22). Each store says how to tell its forms apart and
// how to turn one into the other; api/_gist.js uses that to give every reader the tag form
// (gistJson) and to save in the stored form (updateGist), and the Steward tools page offers
// one "Move to IDs" / "Undo the move" per store.
//
// A move is one save: the file by ID, a backup of the file as it was
// (`backup-<file>-<time>.json`) and, for the alliance list, the register. It's refused
// (nothing saved) unless, turned back into tags, the new file is exactly the old one. Running
// it again does nothing. Undo turns the file back into tags, keeping every change made since.

import {
  MAP_FILE,
  isById as mapById,
  mapView,
  byIdForm as mapByIdForm,
  byTagForm as mapByTagForm,
  countRefs as countMap,
} from './_map_state.js';
import {
  CALENDAR_FILE,
  isById as calendarById,
  calendarView,
  calendarByIdForm,
  calendarByTagForm,
  countCalendar,
} from './_calendar_ids.js';
import {
  REWARDS_FILE,
  NOMINATIONS_FILE,
  isById as rewardsById,
  rewardsView,
  rewardsByIdForm,
  nominationsView,
  nominationsByIdForm,
  countRewards,
  countNominations,
} from './_rewards_ids.js';
import {
  IMAGES_FILE,
  isById as imagesById,
  imagesView,
  imagesByIdForm,
  countImages,
} from './_images_ids.js';
import { RACE_FILE, isById as raceById, raceView, raceByIdForm } from './_race_ids.js';
import { dashboardsById, moveDashboardsToIds, moveDashboardsToTags } from './_dashboard_ids.js';

/** Keys in a fixed order, so two forms can be compared. */
const canonical = (v) =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical(v[k])]),
        )
      : v;
const sameData = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** In save order: the alliance list first (it may add alliances the others then refer to). */
export const STORES = {
  map: {
    file: MAP_FILE,
    step: 2,
    isById: mapById,
    view: mapView,
    byId: mapByIdForm,
    byTag: mapByTagForm,
    // As the move compares it: each alliance's record carries its tag
    original: (state) => ({
      ...state,
      alliances: Object.fromEntries(
        Object.entries(state.alliances || {}).map(([t, a]) => [t, { ...a, tag: t }]),
      ),
    }),
    count: (view) => countMap(view),
  },
  calendar: {
    file: CALENDAR_FILE,
    step: 3,
    isById: calendarById,
    view: calendarView,
    byId: (view, register) => calendarByIdForm(view, register),
    byTag: calendarByTagForm,
    original: (state) => state,
    count: (view, register) => countCalendar(view, register),
  },
  rewards: {
    file: REWARDS_FILE,
    step: 4,
    isById: rewardsById,
    view: rewardsView,
    byId: (view, register) => rewardsByIdForm(view, register),
    byTag: rewardsView,
    original: (state) => state,
    count: (view, register) => countRewards(view, register),
  },
  nominations: {
    file: NOMINATIONS_FILE,
    step: 4,
    // No lists yet (a new period) is a file like any other
    empty: {},
    isById: rewardsById,
    view: nominationsView,
    byId: (view, register) => nominationsByIdForm(view, register),
    byTag: nominationsView,
    original: (state) => state,
    count: (view, register) => countNominations(view, register),
  },
  pictures: {
    file: IMAGES_FILE,
    step: 5,
    empty: {},
    isById: imagesById,
    view: imagesView,
    byId: (view, register) => imagesByIdForm(view, register),
    byTag: imagesView,
    original: (state) => state,
    count: (view, register) => countImages(view, register),
  },
  // The Top 4 race (Gemini's review, 2026-11-22): moved on its next save, and by the rename
  // tool before any rename (`autoMove`), not by a Steward's button
  race: {
    file: RACE_FILE,
    step: 6,
    autoMove: true,
    isById: raceById,
    view: raceView,
    byId: (view, register) => raceByIdForm(view, register),
    byTag: raceView,
    original: (state) => state,
    count: () => ({}),
  },
  // Not one file: each alliance's dashboard file is copied to its ID's name (_dashboard_ids.js)
  dashboards: {
    step: 5,
    custom: true,
    form: (gist) => (dashboardsById(gist) ? 'id' : 'tag'),
    moveToIds: moveDashboardsToIds,
    moveToTags: moveDashboardsToTags,
  },
  // The Top 4 race's and Stats tab's Blob files (api/_stats_ids.js): moved in the Blob store,
  // with a switch in the Gist
  stats: {
    step: 6,
    custom: true,
    form: (gist) =>
      JSON.parse(gist?.files?.['alliance-id-moves.json']?.content || '{}')?.stats ? 'id' : 'tag',
    moveToIds: async ({ now } = {}) => (await import('./_stats.js')).moveStatsToIds({ now }),
    moveToTags: async ({ now } = {}) => (await import('./_stats.js')).moveStatsToTags({ now }),
  },
};

export const storeForFile = (file) =>
  Object.values(STORES).find((s) => s.file && s.file === file) || null;

const backupName = (file, now, what) =>
  `backup-${file.replace(/\.json$/, '')}-${now.toISOString().slice(0, 16).replace(':', '-')}${what ? `-${what}` : ''}.json`;

/** Moves one store to IDs. Returns { moved, counts, backup } | { already: true }. */
export async function moveToIds(key, { now = new Date(), update } = {}) {
  const store = STORES[key];
  if (!store) throw new Error('Unknown store.');
  if (store.custom) return store.moveToIds({ now, update });
  const { updateGist } = await import('./_gist.js');
  const { readRegister, REGISTER_FILE } = await import('./_alliance_register.js');
  let report = null;
  await (update || updateGist)((gist) => {
    const stored = JSON.parse(gist.files?.[store.file]?.content || 'null') ?? store.empty ?? null;
    if (!stored) throw new Error(`${store.file} is missing.`);
    if (store.isById(stored)) {
      report = { already: true };
      return {};
    }
    const before = readRegister(gist);
    const converted = store.byId(stored, before, now);
    const register = converted.register || before;
    if (!sameData(store.byTag(converted.stored, register), store.original(stored))) {
      throw new Error('The moved file does not match the original: nothing was saved.');
    }
    const backup = backupName(store.file, now);
    report = { moved: true, store: key, counts: store.count(stored, register), backup };
    return {
      raw: true,
      files: {
        [store.file]: converted.stored,
        [backup]: stored,
        ...(converted.register ? { [REGISTER_FILE]: converted.register } : {}),
      },
      description: `Alliance IDs step ${store.step}: ${store.file} moved to IDs (backup: ${backup})`,
    };
  });
  return report;
}

/** Turns one store back into tags. Returns { undone, counts, backup } | { already: true }. */
export async function moveToTags(key, { now = new Date(), update } = {}) {
  const store = STORES[key];
  if (!store) throw new Error('Unknown store.');
  if (store.custom) return store.moveToTags({ now, update });
  const { updateGist } = await import('./_gist.js');
  const { readRegister } = await import('./_alliance_register.js');
  let report = null;
  await (update || updateGist)((gist) => {
    const stored = JSON.parse(gist.files?.[store.file]?.content || 'null');
    if (!store.isById(stored)) {
      report = { already: true };
      return {};
    }
    const register = readRegister(gist);
    const back = store.byTag(stored, register);
    const backup = backupName(store.file, now, 'by-id');
    report = { undone: true, store: key, counts: store.count(back, register), backup };
    return {
      raw: true,
      files: { [store.file]: back, [backup]: stored },
      description: `Alliance IDs step ${store.step} undone: ${store.file} back to tags (backup: ${backup})`,
    };
  });
  return report;
}

/** Each store's form, for the Steward page: { map: 'id' | 'tag', calendar: … }. */
export function storeForms(gist) {
  return Object.fromEntries(
    Object.entries(STORES).map(([key, s]) => [
      key,
      // A store that moves on its own counts as moved (the rename tool moves it first)
      s.autoMove
        ? 'id'
        : s.custom
          ? s.form(gist)
          : s.isById(JSON.parse(gist?.files?.[s.file]?.content || 'null'))
            ? 'id'
            : 'tag',
    ]),
  );
}
