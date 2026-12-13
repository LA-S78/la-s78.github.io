/**
 * js/alliance.js - Dynamic NAP Diplomacy, Standings Ladder & Blacklist Engine
 * Preserves exact tag capitalization (e.g., RÂVN vs RâvN vs râvn) without conflict.
 */

import { submitProposalWithAuth } from './auth-modal.js';
import {
  markUpdating,
  offlineCopySavedAt,
  rememberLiveData,
  showLiveDataNotice,
  showSavedWhileLoading,
} from './live-data-notice.js';
import { ALLIANCE_COLORS } from './alliance-defaults.js';
import { sameTag } from './tags.js';
import { allyPicMarkup, revealAllyPics } from './ally-pics.js';
import { portrait } from './player-portrait.js';

// Escape data before putting it into HTML (see js/escape-html.js).
const esc = (value) => window.escapeHtml(value);
// The page's language (alliance_planner.* / blacklist_planner.* in _data/<lang>/tools.yml).
const ta = (key, vars) => window.t(`alliance_planner.${key}`, vars);
/** An interface icon (js/ui-icons.js) for the start of a label. */
const ic = (name, tone) => (window.uiIcon ? window.uiIcon(name, tone) : '');
const tb = (key, vars) => window.t(`blacklist_planner.${key}`, vars);
const tbh = (key, html, vars) => window.th(`blacklist_planner.${key}`, html, vars);
const bold = (text) => `<strong>${esc(text)}</strong>`;

// Planner Mode (standings, top of the page) and Edit Blacklist (bottom) are separate modes,
// each with its own saved draft, so switching one on or off never touches the other.
const ALLIANCE_DRAFT_KEY = 'la_alliance_planner_draft';
const BLACKLIST_DRAFT_KEY = 'la_blacklist_draft';

// Colours for alliances with none of their own: _data/alliances.yml (via js/alliance-defaults.js)
const DEFAULT_ALLIANCE_COLORS = ALLIANCE_COLORS;

const AUTO_PALETTE = [
  '#25bb00',
  '#cece00',
  '#a400af',
  '#0070f3',
  '#e53e3e',
  '#dd6b20',
  '#d53f8c',
  '#319795',
  '#d69e2e',
  '#805ad5',
  '#38a169',
  '#00b5d8',
];

export let isAlliancePlannerActive = false;
export let isBlacklistEditing = false;
export let originalAlliances = {};
export let originalBlacklist = { players: [], alliances: [] };
export let draftAlliances = {};
export let draftBlacklist = { players: [], alliances: [] };
/** Listed players' current names and pictures, from their player IDs (api/_blacklist.js):
 *  { <listed name, lower case>: { name, tag, avatar, frame, at, missing } }. */
let blacklistSeen = {};
/** Player IDs given in this edit, sent with the proposal: { <name, lower case>: id }. */
let draftIds = {};
const idKey = (name) =>
  String(name || '')
    .trim()
    .toLowerCase();
const ID_RE = /^\d{5,15}$/;
/** Listed alliances' current tag, name and emblem, from the game's number for them:
 *  { <listed tag, lower case>: { tag, name, badge, members, at, missing } }. */
let blacklistSeenAlliances = {};
/** Alliance IDs given in this edit: { <tag, lower case>: id, or BY_TAG to find it by its tag }. */
let draftAllianceIds = {};
const AID_RE = /^\d{3,10}$/;
const BY_TAG = 'tag';
/** Stewards only (api/_blacklist.js blacklistSteward): where listed players are and when they
 *  were last online, and the Refresh's allowance. null until loaded (or not a Steward). */
let stewardBl = null;
let stewardBusy = false;
export let liveDiscordColors = {};
/** 'loading' | 'ok' | 'failed': whether the live standings and blacklist have arrived. */
let liveState = 'loading';
/** Approved alliance pictures from /api/state: { TAG: { card, wide } } (api/_alliance_images.js) */
let allianceImages = {};

/**
 * Live numbers for the standings cards (owner request, 2026-11-19): { TAG: { power, members,
 * capacity, level, badge } } from the Last Asylum Tracker (/api/state?scope=tracker), loaded
 * after the standings. Ranks never come from it: they follow the NAP's own rules.
 */
let trackerStats = {};
let trackerAsked = false;
/** Cards opened to show their details (kept while the list is drawn again) */
const openRows = new Set();

async function loadTrackerStats() {
  if (trackerAsked) return;
  trackerAsked = true;
  try {
    const res = await fetch('/api/state?scope=tracker');
    if (!res.ok) return;
    const data = await res.json();
    if (!data.stats || !Object.keys(data.stats).length) return;
    trackerStats = data.stats;
    renderStandingsHierarchy();
  } catch {
    // No live numbers: the cards show as before
  }
}

/** The tracker's numbers for a tag (letter case counts; accents don't), or null. */
function statsFor(tag) {
  return (
    trackerStats[tag] || Object.entries(trackerStats).find(([k]) => sameTag(k, tag))?.[1] || null
  );
}

/** 9474605284 → "9.47B" */
function mightText(n) {
  if (!Number.isFinite(n)) return '—';
  return n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : `${(n / 1e6).toFixed(0)}M`;
}

/** The banner behind an alliance's row: { cls, attrs } (js/ally-pics.js), '' when none. */
function bannerPic(tag) {
  // The tag as stored, or without its accents (RAVN for RÂVN). Letter case counts: RâvN
  // and RÂVN are two alliances (owner, 2026-11-17), so RâvN never borrows RÂVN's picture.
  const pics =
    allianceImages[tag] || Object.entries(allianceImages).find(([key]) => sameTag(key, tag))?.[1];
  return allyPicMarkup(pics?.wide);
}

// ============================================================================
// 1. COLOR & CASE-SENSITIVE TAG HELPERS
// ============================================================================

function resolveAllianceColor(tag, explicitColor = null, rank = null) {
  const cleanTag = String(tag || '').trim();

  // 1. Exact match in live Discord colors
  if (liveDiscordColors[cleanTag]) {
    return liveDiscordColors[cleanTag];
  }

  // 2. If tag is all-uppercase (e.g. "RAVN"), check diacritic-normalized match in liveDiscordColors (e.g. "RÂVN")
  if (cleanTag === cleanTag.toUpperCase()) {
    const stripDiacritics = (str) => str.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const normalizedTarget = stripDiacritics(cleanTag);
    const matchedDiscordKey = Object.keys(liveDiscordColors).find(
      (k) => k === k.toUpperCase() && stripDiacritics(k) === normalizedTarget,
    );
    if (matchedDiscordKey) {
      return liveDiscordColors[matchedDiscordKey];
    }
  }

  // 3. Explicit custom color (ignore generic gold default if a canonical color exists)
  if (explicitColor && explicitColor !== '#b8975a') {
    return explicitColor;
  }

  // 4. Canonical static fallback color
  if (DEFAULT_ALLIANCE_COLORS[cleanTag]) {
    return DEFAULT_ALLIANCE_COLORS[cleanTag];
  }

  // 5. Rank-based palette fallback
  if (rank !== null && rank !== undefined && !isNaN(rank) && Number(rank) > 0) {
    return AUTO_PALETTE[(Number(rank) - 1) % AUTO_PALETTE.length];
  }

  return explicitColor || '#718096';
}

// ============================================================================
// 2. DATA INITIALIZATION & LIVE SYNC
// ============================================================================

/**
 * Starts the page empty: the standings and blacklist come from the live data only (no
 * built-in snapshot; offline, sw.js answers with the last copy saved on this device).
 * Until it arrives the lists say "Loading…".
 */
export function initBootstrapData() {
  liveState = 'loading';
  originalAlliances = {};
  originalBlacklist = { players: [], alliances: [] };
  draftAlliances = {};
  draftBlacklist = { players: [], alliances: [] };
}

/** Always { players: [...], alliances: [...] } of trimmed, non-empty names, whatever came in
 *  (old saved drafts, live data, page data). A different shape made "+ Add" fail silently. */
function normaliseBlacklist(raw, fallback = { players: [], alliances: [] }) {
  // A list that is missing or not a list keeps the fallback (e.g. the live blacklist), so an
  // old saved draft never quietly proposes emptying it.
  const list = (x, keep) =>
    Array.isArray(x) ? x.map((v) => String(v ?? '').trim()).filter(Boolean) : [...(keep || [])];
  return {
    players: list(raw?.players, fallback.players),
    alliances: list(raw?.alliances, fallback.alliances),
  };
}

function saveDraftToStorage() {
  if (!isAlliancePlannerActive) return;
  try {
    localStorage.setItem(ALLIANCE_DRAFT_KEY, JSON.stringify({ alliances: draftAlliances }));
  } catch (e) {}
}

function saveBlacklistDraft() {
  if (!isBlacklistEditing) return;
  try {
    localStorage.setItem(
      BLACKLIST_DRAFT_KEY,
      JSON.stringify({ ...draftBlacklist, ids: draftIds, allianceIds: draftAllianceIds }),
    );
  } catch (e) {}
}

/** Shows or hides the blacklist's add boxes. */
function showBlacklistEditors(active) {
  document.getElementById('planner-add-player-box')?.classList.toggle('hidden', !active);
  document
    .getElementById('planner-add-blacklist-alliance-box')
    ?.classList.toggle('hidden', !active);
}

/**
 * Reopens a blacklist edit left unsent. Drafts saved before the two modes were separated
 * kept the blacklist inside the planner's draft: one with changes is moved over.
 */
function restoreBlacklistDraft(oldBundleBlacklist) {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(BLACKLIST_DRAFT_KEY) || 'null');
  } catch (e) {}
  const fromOldDraft = !saved && !!oldBundleBlacklist;
  if (fromOldDraft) saved = oldBundleBlacklist;
  if (!saved) return false;

  const previous = draftBlacklist;
  draftBlacklist = normaliseBlacklist(saved, originalBlacklist);
  draftIds = Object.fromEntries(
    Object.entries(saved.ids || {}).filter(([, id]) => ID_RE.test(String(id))),
  );
  draftAllianceIds = Object.fromEntries(
    Object.entries(saved.allianceIds || {}).filter(
      ([, id]) => id === BY_TAG || AID_RE.test(String(id)),
    ),
  );
  if (fromOldDraft && calculateBlacklistDiff().length === 0) {
    draftBlacklist = previous; // the old draft had no blacklist changes: nothing to reopen
    return false;
  }
  isBlacklistEditing = true;
  saveBlacklistDraft();
  showBlacklistEditors(true);
  renderBlacklist();
  updateAllianceProposalUI();
  return true;
}

export function checkAndRestoreAllianceDraft() {
  let saved = null;
  try {
    saved = localStorage.getItem(ALLIANCE_DRAFT_KEY);
  } catch (e) {}

  let parsed = null;
  try {
    parsed = saved ? JSON.parse(saved) : null;
  } catch (e) {}
  restoreBlacklistDraft(parsed?.blacklist);
  if (!parsed) return false;

  try {
    if (parsed.alliances && Object.keys(parsed.alliances).length > 0) {
      isAlliancePlannerActive = true;
      draftAlliances = parsed.alliances;
      if (parsed.blacklist) saveDraftToStorage(); // re-save without the old blacklist part

      // Ensure colors are resolved on restored drafts
      Object.entries(draftAlliances).forEach(([tag, data]) => {
        data.color = resolveAllianceColor(tag, data.color, data.rank);
      });

      const btnDraft = document.getElementById('btn-toggle-alliance-planner');
      if (btnDraft) {
        btnDraft.setAttribute('aria-pressed', 'true');
        btnDraft.classList.add('active');
      }

      const container = document.getElementById('alliance-container');
      const addAllianceBox = document.getElementById('planner-add-alliance-container');
      if (container) container.classList.add('planner-active');
      if (addAllianceBox) addAllianceBox.classList.remove('hidden');

      renderStandingsHierarchy();
      updateAllianceProposalUI();
      return true;
    }
  } catch (err) {
    console.warn('Could not restore alliance draft from localStorage:', err);
  }
  return false;
}

// Draws standings and blacklist data (the fresh answer, or the saved copy shown while it loads)
function applyAllianceData(data) {
  allianceImages =
    data.alliance_images && typeof data.alliance_images === 'object' ? data.alliance_images : {};
  if (
    data.alliances &&
    typeof data.alliances === 'object' &&
    Object.keys(data.alliances).length > 0
  ) {
    const normalizedLive = {};

    Object.entries(data.alliances).forEach(([tag, allyData]) => {
      const cleanTag = tag.trim();
      if (!cleanTag) return;

      const parsedRank =
        allyData.rank !== null && allyData.rank !== undefined && allyData.rank !== ''
          ? Number(allyData.rank)
          : null;

      normalizedLive[cleanTag] = {
        ...allyData,
        tag: cleanTag,
        rank: parsedRank,
        parent_tag: allyData.parent_tag ? String(allyData.parent_tag).trim() : null,
        academies: Array.isArray(allyData.academies)
          ? allyData.academies.map((a) => String(a).trim()).filter(Boolean)
          : [],
        color: resolveAllianceColor(cleanTag, allyData.color, parsedRank),
      };
    });

    originalAlliances = normalizedLive;
  }

  if (
    data.blacklist &&
    (Array.isArray(data.blacklist.players) || Array.isArray(data.blacklist.alliances))
  ) {
    originalBlacklist = normaliseBlacklist(data.blacklist);
    blacklistSeen =
      data.blacklist.seen && typeof data.blacklist.seen === 'object' ? data.blacklist.seen : {};
    blacklistSeenAlliances =
      data.blacklist.seenAlliances && typeof data.blacklist.seenAlliances === 'object'
        ? data.blacklist.seenAlliances
        : {};
  }

  if (!isAlliancePlannerActive) {
    draftAlliances = JSON.parse(JSON.stringify(originalAlliances));
    renderStandingsHierarchy();
  }
  if (!isBlacklistEditing) {
    draftBlacklist = JSON.parse(JSON.stringify(originalBlacklist));
    renderBlacklist();
  }
}

export async function fetchLiveAllianceState() {
  const container = document.getElementById('alliance-container');
  let savedAt = null;
  try {
    const fresh = Promise.all([
      fetch(`/api/state?scope=alliances&t=${Date.now()}`),
      fetch('/api/state?scope=colors', { cache: 'no-store' }),
    ]);
    // Meanwhile, this device's last copy, dimmed with "Updating…". 'saved' draws the lists
    // but keeps planning off until the fresh data is in.
    savedAt = await showSavedWhileLoading(
      '/api/state?scope=alliances',
      fresh,
      container,
      async (res) => {
        const data = await res.json();
        liveState = 'saved';
        applyAllianceData(data);
      },
    );
    // The blacklist (a section of its own) waits dimmed with the standings
    const blacklistSection = document.querySelector('.blacklist-section');
    if (savedAt) markUpdating(blacklistSection, true);
    const [stateRes, colorsRes] = await fresh;

    if (colorsRes.ok) {
      liveDiscordColors = await colorsRes.json();
    }

    if (!stateRes.ok) throw new Error(`State API returned HTTP ${stateRes.status}`);
    const data = await stateRes.json();
    // Kept for next time (shown while the page loads), unless this is already an offline copy
    if (!offlineCopySavedAt(stateRes)) rememberLiveData('/api/state?scope=alliances', data);
    liveState = 'ok';
    showLiveDataNotice(container, { savedAt: offlineCopySavedAt(stateRes) });
    applyAllianceData(data);
    loadTrackerStats();
  } catch (err) {
    console.warn('Could not fetch live alliance state:', err);
    if (savedAt) {
      // The saved copy stays (planning stays off): say how old it is instead of "failed"
      showLiveDataNotice(container, { savedAt });
    } else {
      liveState = 'failed';
      showLiveDataNotice(container, { failed: true });
      renderStandingsHierarchy();
      renderBlacklist();
    }
  } finally {
    markUpdating(container, false);
    markUpdating(document.querySelector('.blacklist-section'), false);
  }
}

// ============================================================================
// 3. LADDER REORDERING & MUTATION LOGIC
// ============================================================================

// ----------------------------------------------------------------------------
// The NAP Roster bar's stripes (owner request, 2026-11-27): one diagonal stripe per NAP
// alliance, in rank order, in its colour (plain colours, owner's choice). Kept in the browser
// (localStorage), so the bar is drawn at once on the next visit, and drawn again only when an
// alliance, its colour or its rank changes.
// ----------------------------------------------------------------------------
const STRIPES_KEY = 'nap-stripes';
let stripesShown = null;

function drawNapStripes(colors) {
  const el = document.getElementById('nap-stripes');
  if (!el || !Array.isArray(colors)) return;
  const sig = JSON.stringify(colors);
  if (sig === stripesShown) return;
  stripesShown = sig;
  el.innerHTML = `<div class="nap-stripes-row">${colors
    .map(
      (c) =>
        `<span class="nap-stripe" style="--c:${/^#[0-9a-f]{6}$/i.test(c) ? c : '#556b4f'}"></span>`,
    )
    .join('')}</div>`;
  el.classList.toggle('is-shown', colors.length > 0);
}

/** From the live standings: draw them, and keep them for the next visit. */
function updateNapStripes() {
  const colors = getSortedLadder(originalAlliances)
    .filter((a) => a.is_nap)
    .map((a) => resolveAllianceColor(a.tag, a.color, a.rank));
  drawNapStripes(colors);
  try {
    localStorage.setItem(STRIPES_KEY, JSON.stringify(colors));
  } catch {
    // Not kept: drawn again from the live standings next time
  }
}

/** The last visit's stripes, while the live standings load. */
function cachedNapStripes() {
  try {
    const kept = JSON.parse(localStorage.getItem(STRIPES_KEY) || 'null');
    // Kept before plain colours: [{ color, pic }]
    drawNapStripes(
      Array.isArray(kept) ? kept.map((x) => (typeof x === 'string' ? x : x?.color)) : null,
    );
  } catch {
    // Nothing kept yet
  }
}

function getSortedLadder(alliancesObj) {
  return Object.values(alliancesObj).sort((a, b) => {
    const rankA = a.rank !== null && a.rank !== undefined ? Number(a.rank) : 999;
    const rankB = b.rank !== null && b.rank !== undefined ? Number(b.rank) : 999;
    if (rankA !== rankB) return rankA - rankB;
    return a.tag.localeCompare(b.tag);
  });
}

export function moveAllianceRank(tag, direction) {
  if (!isAlliancePlannerActive) return;

  const ladder = getSortedLadder(draftAlliances).filter((a) => a.rank !== null);
  const currentIndex = ladder.findIndex((a) => a.tag === tag);
  if (currentIndex === -1) return;

  const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
  if (targetIndex < 0 || targetIndex >= ladder.length) return;

  const currentAlliance = ladder[currentIndex];
  const targetAlliance = ladder[targetIndex];

  const tempRank = currentAlliance.rank;
  currentAlliance.rank = targetAlliance.rank;
  targetAlliance.rank = tempRank;

  draftAlliances[currentAlliance.tag].rank = currentAlliance.rank;
  draftAlliances[targetAlliance.tag].rank = targetAlliance.rank;

  saveDraftToStorage();
  renderStandingsHierarchy();
  updateAllianceProposalUI();
}

export function setAllianceCustomColor(tag, newHexColor) {
  if (!isAlliancePlannerActive || !draftAlliances[tag]) return;
  draftAlliances[tag].color = newHexColor;
  saveDraftToStorage();
  renderStandingsHierarchy();
  updateAllianceProposalUI();
}

export function toggleNAPStatus(tag) {
  if (!isAlliancePlannerActive || !draftAlliances[tag]) return;
  draftAlliances[tag].is_nap = !draftAlliances[tag].is_nap;

  saveDraftToStorage();
  renderStandingsHierarchy();
  updateAllianceProposalUI();
}

export function unlinkAcademy(parentTag, academyTag) {
  if (!isAlliancePlannerActive) return;

  if (draftAlliances[parentTag]) {
    draftAlliances[parentTag].academies = (draftAlliances[parentTag].academies || []).filter(
      (a) => a !== academyTag,
    );
  }

  if (draftAlliances[academyTag]) {
    draftAlliances[academyTag].parent_tag = null;
    draftAlliances[academyTag].type = 'main';
  }

  saveDraftToStorage();
  renderStandingsHierarchy();
  updateAllianceProposalUI();
}

export async function linkAcademyPrompt(parentTag) {
  if (!isAlliancePlannerActive) return;

  // Alliances free to link (not this one, not already someone's academy), or a new tag
  const availableAcademies = Object.values(draftAlliances).filter(
    (a) => a.tag !== parentTag && !a.parent_tag,
  );
  const selectedInput = await window.siteDialog.ask(
    availableAcademies.length ? ta('academy_prompt', { tag: parentTag }) : ta('academy_new'),
    {
      title: ta('academy_title'),
      icon: 'academy',
      ok: ta('academy_ok'),
      choices: availableAcademies.map((a) => ({
        value: a.tag,
        label: a.name && a.name !== a.tag ? `[${a.tag}] ${a.name}` : `[${a.tag}]`,
      })),
      other: ta('academy_other'),
      placeholder: ta('academy_placeholder'),
      maxLength: 12,
    },
  );
  if (!selectedInput || !isAlliancePlannerActive) return;

  // Preserve exact case (only strip brackets/@)
  const cleanTag = selectedInput.trim().replace(/[@\[\]]/g, '');
  if (!cleanTag || cleanTag === parentTag) return;

  // If academy tag doesn't exist yet, create it as an unranked academy
  if (!draftAlliances[cleanTag]) {
    draftAlliances[cleanTag] = {
      tag: cleanTag,
      name: cleanTag,
      rank: null,
      type: 'academy',
      parent_tag: parentTag,
      academies: [],
      is_nap: true,
      color: '#718096',
    };
  } else {
    draftAlliances[cleanTag].type = 'academy';
    draftAlliances[cleanTag].parent_tag = parentTag;
  }

  if (!draftAlliances[parentTag].academies) draftAlliances[parentTag].academies = [];
  if (!draftAlliances[parentTag].academies.includes(cleanTag)) {
    draftAlliances[parentTag].academies.push(cleanTag);
  }

  saveDraftToStorage();
  renderStandingsHierarchy();
  updateAllianceProposalUI();
}

export function addContender(tag, name) {
  if (!isAlliancePlannerActive) return;

  // Strictly preserve original case (e.g., RÂVN, RâvN, râvn, HeKi)
  const cleanTag = tag.trim().replace(/[@\[\]]/g, '');
  const cleanName = name.trim() || cleanTag;

  if (!cleanTag) return false;

  // Exact case-sensitive check ONLY so RÂVN and RâvN never conflict. Shown under the tag box,
  // which keeps what was typed so it can be corrected.
  if (draftAlliances[cleanTag]) {
    const box = document.getElementById('input-new-tag');
    if (box) window.siteFieldError(box, ta('already_exists', { tag: cleanTag }));
    else window.siteDialog.notice(ta('already_exists', { tag: cleanTag }), { tone: 'warn' });
    return false;
  }

  const ladder = getSortedLadder(draftAlliances).filter((a) => a.rank !== null);
  const nextRank = ladder.length > 0 ? ladder[ladder.length - 1].rank + 1 : 1;

  draftAlliances[cleanTag] = {
    tag: cleanTag,
    name: cleanName,
    rank: nextRank,
    type: 'main',
    parent_tag: null,
    academies: [],
    is_nap: true,
    color: resolveAllianceColor(cleanTag, null, nextRank),
  };

  saveDraftToStorage();
  renderStandingsHierarchy();
  updateAllianceProposalUI();
}

export function removeContender(tag) {
  if (!isAlliancePlannerActive || !draftAlliances[tag]) return;

  // Also clean up any parent's academy references to this tag
  Object.values(draftAlliances).forEach((ally) => {
    if (Array.isArray(ally.academies)) {
      ally.academies = ally.academies.filter((a) => a !== tag);
    }
    if (ally.parent_tag === tag) {
      ally.parent_tag = null;
      ally.type = 'main';
    }
  });

  delete draftAlliances[tag];

  // Re-normalize sequential ranks for remaining ranked alliances
  const ladder = getSortedLadder(draftAlliances).filter((a) => a.rank !== null);
  ladder.forEach((item, index) => {
    item.rank = index + 1;
    draftAlliances[item.tag].rank = item.rank;
  });

  saveDraftToStorage();
  renderStandingsHierarchy();
  updateAllianceProposalUI();
}

// ============================================================================
// 4. BLACKLIST MUTATIONS
// ============================================================================

/** Adds a name to the draft blacklist, with its in-game ID if given. Returns
 *  'added', 'duplicate', 'empty' or 'inactive'. */
export function addBlacklistEntry(type, target, id = '') {
  if (!isBlacklistEditing) return 'inactive';
  const clean = String(target)
    .trim()
    .replace(/[@\[\]]/g, '');
  if (!clean) return 'empty';

  draftBlacklist = normaliseBlacklist(draftBlacklist, originalBlacklist);
  const list = type === 'players' ? draftBlacklist.players : draftBlacklist.alliances;
  // Players: any letter case. Alliances: RâvN isn't RÂVN (sameTag)
  const dup =
    type === 'players' ? (x) => x.toLowerCase() === clean.toLowerCase() : (x) => sameTag(x, clean);
  if (list.some(dup)) return 'duplicate';

  list.push(clean);
  if (type === 'players' && id) draftIds[idKey(clean)] = id;
  if (type === 'alliances' && id) draftAllianceIds[idKey(clean)] = id;
  saveBlacklistDraft();
  renderBlacklist();
  updateAllianceProposalUI();
  return 'added';
}

/** A message under the blacklist, so adding/removing never happens silently. */
function showBlacklistStatus(html, kind = 'info') {
  const section = document.querySelector('.blacklist-section');
  if (!section) return;
  let el = document.getElementById('blacklist-status');
  if (!el) {
    el = document.createElement('div');
    el.id = 'blacklist-status';
    el.setAttribute('role', 'status');
    section.after(el);
  }
  el.className = `blacklist-status ${kind}`;
  el.innerHTML = `<span>${html}</span>`;
}

/** Runs an add from one of the blacklist boxes and reports the result. */
function addFromInput(type, inputId) {
  const input = document.getElementById(inputId);
  if (!input || !input.value.trim()) return;
  const label =
    type === 'players' ? input.value.trim() : `[${input.value.trim().replace(/[[\]]/g, '')}]`;
  // The in-game ID (optional): looked up when the proposal is sent, kept private. An
  // alliance without one is looked up by its tag.
  const idInput = document.getElementById(
    type === 'players' ? 'input-new-player-id' : 'input-new-blacklist-alliance-id',
  );
  const id = (idInput?.value || '').trim();
  if (id && !(type === 'players' ? ID_RE : AID_RE).test(id)) {
    showBlacklistStatus(esc(tb(type === 'players' ? 'id_invalid' : 'aid_invalid')), 'warning');
    idInput.focus();
    return;
  }
  try {
    const result = addBlacklistEntry(type, input.value, id);
    if (result === 'added') {
      input.value = '';
      if (idInput) idInput.value = '';
      showBlacklistStatus(
        tbh('added', { name: bold(label), submit: bold(tb('submit')) }),
        'success',
      );
    } else if (result === 'duplicate') {
      showBlacklistStatus(tbh('duplicate', { name: bold(label) }), 'warning');
    } else if (result === 'inactive') {
      showBlacklistStatus(tbh('press_edit', { edit: bold(tb('edit')) }), 'warning');
    }
  } catch (err) {
    console.error('Blacklist add failed:', err);
    showBlacklistStatus(tbh('add_failed', { name: bold(label) }, { error: err.message }), 'error');
  }
}

/** Gives a listed player an in-game ID (asked in a pop-up), sent with the proposal. */
async function askPlayerId(index) {
  if (!isBlacklistEditing) return;
  const name = draftBlacklist.players[index];
  if (!name) return;
  const typed = await window.siteDialog.ask(tb('id_ask', { name }), {
    title: tb('id_title'),
    icon: 'id',
    placeholder: tb('id_placeholder'),
    maxLength: 15,
    ok: tb('id_ok'),
  });
  if (typed === null || typed === undefined) return;
  const id = String(typed).trim();
  if (!ID_RE.test(id)) {
    showBlacklistStatus(esc(tb('id_invalid')), 'warning');
    return;
  }
  draftIds[idKey(name)] = id;
  saveBlacklistDraft();
  renderBlacklist();
  updateAllianceProposalUI();
  showBlacklistStatus(tbh('id_added', { name: bold(name), submit: bold(tb('submit')) }), 'success');
}

/** Gives a listed alliance its ID (typed), or asks for it to be found by its tag. */
async function askAllianceId(index) {
  if (!isBlacklistEditing) return;
  const tag = draftBlacklist.alliances[index];
  if (!tag) return;
  const typed = await window.siteDialog.ask(tb('aid_ask', { tag: `[${tag}]` }), {
    title: tb('aid_title'),
    icon: 'id',
    choices: [{ value: BY_TAG, label: tb('aid_by_tag', { tag: `[${tag}]` }) }],
    other: tb('aid_type'),
    placeholder: tb('aid_placeholder'),
    maxLength: 10,
    ok: tb('id_ok'),
  });
  if (typed === null || typed === undefined) return;
  const id = String(typed).trim();
  if (id !== BY_TAG && !AID_RE.test(id)) {
    showBlacklistStatus(esc(tb('aid_invalid')), 'warning');
    return;
  }
  draftAllianceIds[idKey(tag)] = id;
  saveBlacklistDraft();
  renderBlacklist();
  updateAllianceProposalUI();
  showBlacklistStatus(
    tbh('aid_added', { name: bold(`[${tag}]`), submit: bold(tb('submit')) }),
    'success',
  );
}

export function removeBlacklistEntry(type, index) {
  if (!isBlacklistEditing) return;
  draftBlacklist = normaliseBlacklist(draftBlacklist, originalBlacklist);
  const list = type === 'players' ? draftBlacklist.players : draftBlacklist.alliances;
  if (index >= 0 && index < list.length) {
    const [removed] = list.splice(index, 1);
    if (type === 'players') delete draftIds[idKey(removed)];
    else delete draftAllianceIds[idKey(removed)];
    saveBlacklistDraft();
    renderBlacklist();
    updateAllianceProposalUI();
    const label = type === 'players' ? removed : `[${removed}]`;
    showBlacklistStatus(
      tbh('removed', { name: bold(label), submit: bold(tb('submit')) }),
      'success',
    );
  }
}

// ============================================================================
// 5. RENDERING & UI UPDATES
// ============================================================================

export function renderStandingsHierarchy() {
  const container = document.getElementById('alliance-hierarchy-list');
  if (!container) return;

  const countBadge = document.getElementById('alliance-total-count');
  if (liveState === 'ok' || liveState === 'saved') updateNapStripes();
  else cachedNapStripes();
  if (liveState !== 'ok' && liveState !== 'saved') {
    container.innerHTML = `<div class="blacklist-empty">${esc(ta(liveState === 'failed' ? 'standings_failed' : 'loading_standings'))}</div>`;
    if (countBadge) countBadge.textContent = '…';
    return;
  }
  const activeAlliances = isAlliancePlannerActive ? draftAlliances : originalAlliances;
  // The ladder lists NAP alliances only; planner mode shows every alliance, so one can be
  // granted NAP (or have it revoked) and still be found in the list.
  const ladder = getSortedLadder(activeAlliances).filter(
    (alliance) => isAlliancePlannerActive || alliance.is_nap,
  );

  const totalNap = Object.values(activeAlliances).filter((a) => a.is_nap).length;
  if (countBadge) countBadge.textContent = ta('nap_alliances', { n: totalNap });

  const playerAlliance = (localStorage.getItem('auth-alliance') || '').trim();

  container.innerHTML =
    ladder
      .map((alliance, index) => {
        const isRanked = alliance.rank !== null && alliance.rank !== undefined;
        const isTop3 = isRanked && alliance.rank <= 3;
        const rankTier = isTop3
          ? alliance.rank === 1
            ? 'rank-gold'
            : alliance.rank === 2
              ? 'rank-silver'
              : 'rank-bronze'
          : '';
        const isSelf = playerAlliance && alliance.tag === playerAlliance;
        const displayColor = resolveAllianceColor(alliance.tag, alliance.color, alliance.rank);
        const pic = bannerPic(alliance.tag);
        const stats = statsFor(alliance.tag);
        // Outside planner mode every card is one line high; its details open with the arrow
        const compact = !isAlliancePlannerActive;
        const open = compact && openRows.has(alliance.tag);
        const hasDetails =
          Boolean(stats) || (alliance.academies || []).length > 0 || Boolean(alliance.parent_tag);

        const academyPills = (alliance.academies || [])
          .map(
            (acadTag) => `
      <span class="academy-pill" title="${esc(ta('protected_academy'))}">
        ${ic('academy')}[${esc(acadTag)}]
        ${isAlliancePlannerActive ? `<button type="button" class="btn-unlink-acad" data-action="unlink-acad" data-parent="${esc(alliance.tag)}" data-acad="${esc(acadTag)}">&times;</button>` : ''}
      </span>
    `,
          )
          .join('');

        return `
      <div class="alliance-ladder-row ${rankTier} ${isSelf ? 'highlight-alliance' : ''}${compact ? ' is-compact' : ''}${open ? ' is-open' : ''}${pic.cls}" data-tag="${esc(alliance.tag)}"${pic.attrs}>
        <div class="ladder-rank-col">
          <span class="ladder-rank-badge ${rankTier}">
            ${isRanked ? `#${esc(alliance.rank)}` : '--'}
          </span>
          ${
            isAlliancePlannerActive && isRanked
              ? `
            <div class="ladder-steppers">
              <button type="button" class="ladder-step-btn" data-action="rank-up" data-tag="${esc(alliance.tag)}" ${index === 0 ? 'disabled' : ''}>▲</button>
              <button type="button" class="ladder-step-btn" data-action="rank-down" data-tag="${esc(alliance.tag)}">▼</button>
            </div>
          `
              : ''
          }
        </div>

        <div class="ladder-identity-col">
          <div class="ladder-primary-line">
            ${
              isAlliancePlannerActive
                ? `
              <input
                type="color"
                class="alliance-color-picker"
                data-action="pick-color"
                data-tag="${esc(alliance.tag)}"
                value="${esc(displayColor.startsWith('#') ? displayColor : '#b8975a')}"
                title="${esc(ta('change_color', { tag: alliance.tag }))}"
              />
            `
                : stats && stats.badge
                  ? `<img class="ladder-badge" src="${esc(stats.badge)}" alt="" loading="lazy" decoding="async">`
                  : `
              <span class="alliance-color-indicator" style="background-color: ${esc(displayColor)}"></span>
            `
            }
            <strong class="ladder-tag ally-text" style="--ally: ${esc(displayColor)}">[${esc(alliance.tag)}]</strong>
            <span class="ladder-name">${esc(alliance.name)}</span>
            ${alliance.formerly ? `<span class="ladder-formerly">${esc(ta('formerly', { tag: alliance.formerly }))}</span>` : ''}
            ${
              alliance.parent_tag
                ? compact
                  ? `<span class="academy-child-badge" title="${esc(ta('academy_of', { tag: alliance.parent_tag }))}">${ic('academy')}</span>`
                  : `<span class="academy-child-badge">${ic('academy')}${esc(ta('academy_of', { tag: alliance.parent_tag }))}</span>`
                : ''
            }
          </div>

          ${
            compact
              ? ''
              : `<div class="ladder-sub-line">
            ${academyPills}
            ${
              isAlliancePlannerActive && !alliance.parent_tag
                ? `
              <button type="button" class="btn-link-acad-prompt" data-action="link-acad-prompt" data-parent="${esc(alliance.tag)}">${esc(ta('link_academy'))}</button>
            `
                : ''
            }
          </div>`
          }
        </div>

        <div class="ladder-status-col">
          <span class="nap-badge ${alliance.is_nap ? 'nap-active' : 'nap-inactive'}" title="${esc(ta(alliance.is_nap ? 'nap_protected' : 'external'))}">
            ${compact ? ic('shield') : ''}<span class="nap-badge-text">${esc(ta(alliance.is_nap ? 'nap_protected' : 'external'))}</span>
          </span>
          ${
            compact && hasDetails
              ? `<button type="button" class="ladder-expand" data-action="expand" data-tag="${esc(alliance.tag)}" aria-expanded="${open}" aria-controls="ladder-details-${esc(alliance.tag)}" title="${esc(ta(open ? 'hide_details' : 'show_details'))}" aria-label="${esc(ta(open ? 'hide_details' : 'show_details'))}">${ic('chevron', 'solo')}</button>`
              : compact
                ? '<span class="ladder-expand-spacer"></span>'
                : ''
          }
          ${
            isAlliancePlannerActive
              ? `
            <button type="button" class="btn-nap-toggle" data-action="toggle-nap" data-tag="${esc(alliance.tag)}">
              ${esc(ta(alliance.is_nap ? 'revoke_nap' : 'grant_nap'))}
            </button>
            <button type="button" class="btn-ladder-del" data-action="del-alliance" data-tag="${esc(alliance.tag)}" title="${esc(ta('remove_alliance'))}">&times;</button>
          `
              : ''
          }
        </div>
        ${
          open
            ? `<div class="ladder-details" id="ladder-details-${esc(alliance.tag)}">
              ${
                stats
                  ? `<span class="ladder-stat">${ic('swords')}<strong>${esc(mightText(stats.power))}</strong> ${esc(ta('stat_might'))}</span>
              <span class="ladder-stat">${ic('users')}<strong>${esc(stats.capacity ? `${stats.members}/${stats.capacity}` : String(stats.members))}</strong> ${esc(ta('stat_members'))}</span>
              ${stats.level ? `<span class="ladder-stat">${ic('trophy')}${esc(ta('stat_level', { n: stats.level }))}</span>` : ''}`
                  : ''
              }
              ${leadersHtml(stats)}
              ${alliance.parent_tag ? `<span class="academy-child-badge">${ic('academy')}${esc(ta('academy_of', { tag: alliance.parent_tag }))}</span>` : ''}
              ${academyPills}
            </div>`
            : ''
        }
      </div>
    `;
      })
      .join('') +
    // Where the live numbers and badges come from (owner: credit the tracker wherever its data shows)
    (Object.keys(trackerStats).length && !isAlliancePlannerActive
      ? `<p class="tracker-credit ladder-credit">${ic('users')}${esc(ta('tracker_credit_before'))} <a href="https://lastasylumtracker.com/" target="_blank" rel="noopener">Last Asylum Tracker</a></p>`
      : '');
  // Pictures that weren't loaded yet fade in once they are (js/ally-pics.js)
  revealAllyPics(container);
}

/** R4 titles the site renames (owner, 2026-11-23); others show as the game writes them. */
const LEADER_TITLES = ['overseer', 'militarist', 'diplomat', 'recruiter'];

/**
 * An opened card's leaders (owner request, 2026-11-23): the R5 and R4s in their frames, from
 * the tracker. One row: on phones it scrolls sideways, so the card (and its picture) grows by
 * one row only.
 */
function leadersHtml(stats) {
  const list = stats?.leaders || [];
  if (!list.length) return '';
  const label = (l) =>
    l.title
      ? LEADER_TITLES.includes(l.title)
        ? ta(`leader_${l.title}`)
        : l.title.replace(/^./, (c) => c.toUpperCase())
      : l.rank;
  return `<ul class="ladder-leaders" aria-label="${esc(ta('leaders'))}">${list
    .map(
      (l) =>
        `<li class="ladder-leader${l.rank === 'R5' ? ' is-r5' : ''}">${portrait(l, 'sm')}<span><strong>${esc(l.name)}</strong><small>${esc(l.rank === 'R5' ? 'R5' : label(l))}</small></span></li>`,
    )
    .join('')}</ul>`;
}

// ---- Stewards: position, last online, Refresh (owner request, 2026-12-05) ----

function isStewardUser() {
  try {
    return (
      Boolean(localStorage.getItem('auth-session')) &&
      localStorage.getItem('auth-steward') === 'true'
    );
  } catch {
    return false;
  }
}

/** "3 hours ago", in the page's language. */
function ago(iso) {
  const t = Date.parse(iso || '');
  if (!Number.isFinite(t)) return '';
  const s = (t - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en', {
    numeric: 'auto',
  });
  for (const [unit, size] of [
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ]) {
    if (Math.abs(s) >= size || unit === 'minute') return rtf.format(Math.round(s / size), unit);
  }
  return '';
}

/** A Steward's line on a listed player's card: coordinates (to the map) and online. */
function stewardLine(player, idx) {
  const st = stewardBl?.players?.[idKey(player)];
  if (!st || st.missing) return '';
  const parts = [];
  if (st.x !== null && st.y !== null) {
    const elsewhere = st.server && stewardBl.server && st.server !== stewardBl.server;
    const name = blacklistSeen[idKey(player)]?.name || player;
    parts.push(
      elsewhere
        ? `<span class="blacklist-pos is-elsewhere" title="${esc(tb('st_other_server', { server: st.server }))}">${ic('map')}${esc(`S${st.server} · ${st.x}, ${st.y}`)}</span>`
        : `<button type="button" class="blacklist-pos" data-action="show-on-map" data-index="${idx}" title="${esc(tb('st_show', { name }))}">${ic('map')}<span>${esc(`${st.x}, ${st.y}`)}</span></button>`,
    );
  }
  if (st.online)
    parts.push(
      `<span class="blacklist-online is-on">${ic('dot', 'ok')}${esc(tb('st_online'))}</span>`,
    );
  else if (st.lastSeen)
    parts.push(
      `<span class="blacklist-online">${esc(tb('st_last_seen', { when: ago(st.lastSeen) }))}</span>`,
    );
  return parts.length ? `<small class="blacklist-steward-line">${parts.join('')}</small>` : '';
}

/** The Steward bar under the players: the note and the Refresh button. */
function renderStewardBar() {
  const box = document.getElementById('planner-add-player-box');
  let bar = document.getElementById('blacklist-steward-bar');
  if (!stewardBl || !stewardBl.ids) {
    bar?.remove();
    return;
  }
  if (!bar && box) {
    bar = document.createElement('div');
    bar.id = 'blacklist-steward-bar';
    bar.className = 'blacklist-steward-bar';
    bar.addEventListener('click', (e) => {
      if (e.target.closest('#btn-blacklist-refresh')) loadStewardBlacklist(true);
    });
    box.after(bar);
  }
  if (!bar) return;
  const r = stewardBl.refresh || {};
  const wait = r.nextAt ? Math.ceil((Date.parse(r.nextAt) - Date.now()) / 60000) : 0;
  const note =
    wait > 0
      ? tb('st_refresh_wait', { minutes: wait })
      : tb('st_refresh_left', { left: r.left ?? 0, max: stewardBl.max ?? 3 });
  bar.innerHTML = `
    <span class="blacklist-steward-note">${ic('shield')}${esc(tb('st_note'))}</span>
    <span class="blacklist-steward-refresh">
      <button type="button" class="draft-btn" id="btn-blacklist-refresh" ${stewardBusy || !r.left || wait > 0 ? 'disabled' : ''}>${ic('refresh')}<span>${esc(tb(stewardBusy ? 'st_refreshing' : 'st_refresh'))}</span></button>
      <small>${esc(note)}</small>
    </span>`;
}

/** Loads the Steward view (or runs a Refresh), then draws the blacklist again. */
async function loadStewardBlacklist(refresh = false) {
  if (!isStewardUser() || stewardBusy) return;
  stewardBusy = refresh;
  if (refresh) renderStewardBar();
  try {
    const pass = localStorage.getItem('auth-session') || '';
    const res = await fetch(
      refresh ? '/api/dashboard' : '/api/dashboard?steward=blacklist',
      refresh
        ? {
            method: 'POST',
            headers: { Authorization: `Bearer ${pass}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'blacklist-refresh' }),
          }
        : { headers: { Authorization: `Bearer ${pass}` }, cache: 'no-store' },
    );
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    stewardBl = body;
    if (refresh) {
      showBlacklistStatus(
        esc(body.asked ? tb('st_refreshed', { n: body.asked }) : tb('st_nothing')),
        body.asked ? 'success' : 'info',
      );
      // The public names and pictures may have changed too
      if (body.asked) fetchLiveAllianceState();
    }
  } catch (err) {
    if (refresh || !stewardBl)
      showBlacklistStatus(esc(tb('st_failed', { error: err.message })), 'warning');
  } finally {
    stewardBusy = false;
    renderBlacklist();
  }
}

/** A Steward's coordinates: the NAP Territory map, showing the player (js/map-members.js). */
function showOnMap(index) {
  const player = (isBlacklistEditing ? draftBlacklist : originalBlacklist).players[index];
  const st = stewardBl?.players?.[idKey(player)];
  if (!player || !st || st.x === null) return;
  const seen = blacklistSeen[idKey(player)] || {};
  document.getElementById('nap-territory')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  window.dispatchEvent(
    new CustomEvent('map:show-player', {
      detail: {
        listed: player,
        name: seen.name || player,
        tag: seen.tag || '',
        avatar: seen.avatar || null,
        frame: seen.frame || null,
        x: st.x,
        y: st.y,
        power: st.power,
        level: st.level,
        kills: st.kills,
        skin: st.skin,
        at: st.at,
      },
    }),
  );
}

export function renderBlacklist() {
  const playersContainer = document.getElementById('blacklist-players-container');
  const alliancesContainer = document.getElementById('blacklist-alliances-container');
  const playerCountBadge = document.getElementById('blacklist-player-count');
  const allianceCountBadge = document.getElementById('blacklist-alliance-count');

  const activeBlacklist = isBlacklistEditing ? draftBlacklist : originalBlacklist;

  if (playerCountBadge) playerCountBadge.textContent = activeBlacklist.players.length;
  if (allianceCountBadge) allianceCountBadge.textContent = activeBlacklist.alliances.length;

  if (liveState !== 'ok' && liveState !== 'saved') {
    const text = esc(tb(liveState === 'failed' ? 'failed' : 'loading'));
    for (const el of [playersContainer, alliancesContainer]) {
      if (el) el.innerHTML = `<div class="blacklist-empty">${text}</div>`;
    }
    for (const el of [playerCountBadge, allianceCountBadge]) {
      if (el) el.textContent = '…';
    }
    return;
  }

  renderStewardBar();

  if (playersContainer) {
    if (activeBlacklist.players.length === 0) {
      playersContainer.innerHTML = `<div class="blacklist-empty">${esc(tb('no_players'))}</div>`;
    } else {
      playersContainer.innerHTML = activeBlacklist.players
        .map((player, idx) => {
          // With an ID: their picture, and their current name and alliance in the game
          const seen = blacklistSeen[idKey(player)];
          const pending = isBlacklistEditing && draftIds[idKey(player)];
          const pic = seen?.avatar
            ? `<img class="blacklist-avatar" src="${esc(seen.avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
            : '';
          const renamed = seen?.name && seen.name.toLowerCase() !== player.toLowerCase();
          const tag = seen?.tag ? ` [${esc(seen.tag)}]` : '';
          let sub = '';
          if (seen?.missing) sub = esc(tb('seen_missing'));
          else if (renamed)
            sub = tbh('seen_now', { name: `<strong>${esc(seen.name)}</strong>${tag}` });
          else if (seen?.name) sub = tag ? `${esc(tb('seen_same'))}${tag}` : esc(tb('seen_same'));
          if (pending) sub = esc(tb('id_pending'));
          const idBtn = isBlacklistEditing
            ? `<button type="button" class="btn-blacklist-id" data-action="id-blacklist" data-type="players" data-index="${idx}" title="${esc(tb(seen ? 'id_change' : 'id_title'))}">${ic('id')}<span>${esc(tb('id_button'))}</span></button>`
            : '';
          const st = stewardLine(player, idx);
          return `
        <div class="blacklist-item${seen ? ' has-seen' : ''}${renamed ? ' is-renamed' : ''}">
          ${pic}
          <span class="blacklist-who">
            <span class="blacklist-ign">${esc(player)}</span>
            ${sub ? `<small class="blacklist-seen">${sub}</small>` : ''}
            ${st}
          </span>
          ${idBtn}
          ${isBlacklistEditing ? `<button type="button" class="btn-blacklist-del" data-action="del-blacklist" data-type="players" data-index="${idx}">&times;</button>` : ''}
        </div>
      `;
        })
        .join('');
    }
  }

  if (alliancesContainer) {
    if (activeBlacklist.alliances.length === 0) {
      alliancesContainer.innerHTML = `<div class="blacklist-empty">${esc(tb('no_alliances'))}</div>`;
    } else {
      const origAllies = originalBlacklist.alliances || [];
      alliancesContainer.innerHTML = activeBlacklist.alliances
        .map((ally, idx) => {
          // With the game's number for it: its emblem, and its current tag and name
          const seen = blacklistSeenAlliances[idKey(ally)];
          const pending = isBlacklistEditing && draftAllianceIds[idKey(ally)];
          const isNew = isBlacklistEditing && !origAllies.includes(ally);
          const pic = seen?.badge
            ? `<img class="blacklist-avatar is-badge" src="${esc(seen.badge)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
            : '';
          const renamed = seen?.tag && seen.tag.toLowerCase() !== ally.toLowerCase();
          const name = seen?.name ? ` ${esc(seen.name)}` : '';
          let sub = '';
          if (seen?.missing) sub = esc(tb('seen_missing'));
          else if (renamed)
            sub = tbh('seen_alliance_now', { tag: `<strong>[${esc(seen.tag)}]</strong>${name}` });
          else if (seen?.tag)
            sub = esc(
              tb('seen_alliance_same', { name: seen.name || '', members: seen.members || 0 }),
            );
          if (pending) sub = esc(tb(pending === BY_TAG ? 'aid_by_tag_pending' : 'id_pending'));
          else if (isNew && !seen) sub = esc(tb('aid_by_tag_pending'));
          const idBtn = isBlacklistEditing
            ? `<button type="button" class="btn-blacklist-id" data-action="id-blacklist" data-type="alliances" data-index="${idx}" title="${esc(tb(seen ? 'aid_change' : 'aid_title'))}">${ic('id')}<span>${esc(tb('id_button'))}</span></button>`
            : '';
          return `
        <div class="blacklist-item${seen ? ' has-seen' : ''}${renamed ? ' is-renamed' : ''}">
          ${pic}
          <span class="blacklist-who">
            <span class="blacklist-ign">[${esc(ally)}]</span>
            ${sub ? `<small class="blacklist-seen">${sub}</small>` : ''}
          </span>
          ${idBtn}
          ${isBlacklistEditing ? `<button type="button" class="btn-blacklist-del" data-action="del-blacklist" data-type="alliances" data-index="${idx}">&times;</button>` : ''}
        </div>
      `;
        })
        .join('');
    }
  }
}

// ============================================================================
// 6. DIFF ENGINE & PROPOSAL SUBMISSION
// ============================================================================

/** Changes to the standings (ranks, NAP, academies, colours, added/removed alliances). */
export function calculateStandingsDiff() {
  const diff = [];

  Object.entries(draftAlliances).forEach(([tag, draft]) => {
    const orig = originalAlliances[tag];
    if (!orig) {
      diff.push({ type: 'added', tag, name: draft.name, rank: draft.rank });
      return;
    }

    if (orig.rank !== draft.rank) {
      diff.push({ type: 'rank', tag, from: orig.rank || 'Unranked', to: draft.rank || 'Unranked' });
    }

    if (orig.parent_tag !== draft.parent_tag) {
      diff.push({ type: 'academy', tag, parent: draft.parent_tag || 'Independent' });
    }

    if (orig.is_nap !== draft.is_nap) {
      diff.push({ type: 'nap', tag, status: draft.is_nap ? 'Protected' : 'Revoked' });
    }

    if (orig.color !== draft.color) {
      diff.push({ type: 'color', tag, from: orig.color, to: draft.color });
    }
  });

  Object.keys(originalAlliances).forEach((origTag) => {
    if (!draftAlliances[origTag]) {
      diff.push({ type: 'removed', tag: origTag });
    }
  });

  return diff;
}

/** Changes to the blacklist, as add/remove operations. */
export function calculateBlacklistDiff() {
  const diff = [];
  const origPlayers = originalBlacklist.players || [];
  const draftPlayers = draftBlacklist.players || [];
  draftPlayers.forEach((p) => {
    const id = draftIds[idKey(p)];
    if (!origPlayers.includes(p))
      diff.push({
        type: 'blacklist',
        action: 'add',
        target: p,
        category: 'players',
        ...(id ? { id } : {}),
      });
    else if (id) diff.push({ type: 'blacklist', action: 'id', target: p, category: 'players', id });
  });
  origPlayers.forEach((p) => {
    if (!draftPlayers.includes(p))
      diff.push({ type: 'blacklist', action: 'remove', target: p, category: 'players' });
  });

  const origAllies = originalBlacklist.alliances || [];
  const draftAllies = draftBlacklist.alliances || [];
  draftAllies.forEach((a) => {
    // An alliance without an ID is looked up by its tag when sent (BY_TAG sends no ID)
    const given = draftAllianceIds[idKey(a)];
    const id = given && given !== BY_TAG ? given : null;
    if (!origAllies.includes(a))
      diff.push({
        type: 'blacklist',
        action: 'add',
        target: a,
        category: 'alliances',
        ...(id ? { id } : {}),
      });
    else if (given)
      diff.push({
        type: 'blacklist',
        action: 'id',
        target: a,
        category: 'alliances',
        ...(id ? { id } : {}),
      });
  });
  origAllies.forEach((a) => {
    if (!draftAllies.includes(a))
      diff.push({ type: 'blacklist', action: 'remove', target: a, category: 'alliances' });
  });

  return diff;
}

/**
 * The blacklist's own Edit / Submit buttons, next to the blacklist (bottom of the page). Edit
 * Blacklist is its own mode, separate from Planner Mode at the top; Submit sends the blacklist
 * changes as their own "NAP Blacklist Proposal" (the top Submit Plan sends the standings only).
 */
function ensureBlacklistControls() {
  const section = document.querySelector('.blacklist-section');
  if (!section) return;
  // A bar left in Turbo's back-button copy of the page has no listeners: replace it.
  document.getElementById('blacklist-controls')?.remove();
  const bar = document.createElement('div');
  bar.id = 'blacklist-controls';
  bar.className = 'blacklist-controls';
  bar.innerHTML = `
    <button id="btn-edit-blacklist" class="draft-btn" aria-pressed="false" type="button">
      <span class="draft-indicator"></span>
      <span class="draft-text">${esc(tb('edit'))}</span>
    </button>
    <button id="btn-submit-blacklist" class="submit-plan-btn" disabled type="button">
      ${esc(tb('submit'))} <span class="badge">0</span>
    </button>`;
  section.before(bar);
  bar
    .querySelector('#btn-edit-blacklist')
    .addEventListener('click', () => toggleBlacklistEditing(!isBlacklistEditing));
  bar
    .querySelector('#btn-submit-blacklist')
    .addEventListener('click', () => submitBlacklistProposal());
  syncBlacklistControls();
}

function syncBlacklistControls(count = 0) {
  const edit = document.getElementById('btn-edit-blacklist');
  const submit = document.getElementById('btn-submit-blacklist');
  if (edit) {
    edit.setAttribute('aria-pressed', isBlacklistEditing ? 'true' : 'false');
    edit.classList.toggle('active', isBlacklistEditing);
    edit.querySelector('.draft-text').textContent = tb(
      isBlacklistEditing ? 'stop_editing' : 'edit',
    );
  }
  if (submit) {
    submit.disabled = !isBlacklistEditing || count === 0;
    submit.querySelector('.badge').textContent = String(count);
  }
}

export function updateAllianceProposalUI() {
  const submitBtn = document.getElementById('btn-submit-alliance');
  const badgeEl = document.getElementById('alliance-change-badge');
  syncBlacklistControls(isBlacklistEditing ? calculateBlacklistDiff().length : 0);

  // Submit Plan stays in the bar, greyed out until there is something to send
  if (!isAlliancePlannerActive) {
    if (submitBtn) submitBtn.disabled = true;
    if (badgeEl) badgeEl.textContent = '0';
    return;
  }

  // The top Submit Plan sends the standings; the blacklist has its own Submit.
  const count = calculateStandingsDiff().length;

  if (badgeEl) badgeEl.textContent = String(count);

  if (submitBtn) submitBtn.disabled = count === 0;
}

export function toggleAlliancePlanner(active) {
  // Never plan from an empty page: a plan made before the live standings load would
  // propose replacing them with almost nothing.
  if (active && liveState !== 'ok') return;
  isAlliancePlannerActive = active;

  const btnDraft = document.getElementById('btn-toggle-alliance-planner');
  if (btnDraft) {
    btnDraft.setAttribute('aria-pressed', active ? 'true' : 'false');
    btnDraft.classList.toggle('active', active);
  }

  const container = document.getElementById('alliance-container');
  const addAllianceBox = document.getElementById('planner-add-alliance-container');
  if (container) container.classList.toggle('planner-active', active);
  if (addAllianceBox) addAllianceBox.classList.toggle('hidden', !active);

  if (!active) {
    try {
      localStorage.removeItem(ALLIANCE_DRAFT_KEY);
    } catch (e) {}
    draftAlliances = JSON.parse(JSON.stringify(originalAlliances));
  } else {
    saveDraftToStorage();
  }

  renderStandingsHierarchy();
  updateAllianceProposalUI();
}

/** Edit Blacklist on or off. Off drops unsent blacklist changes (like Planner Mode). */
export function toggleBlacklistEditing(active) {
  if (active && liveState !== 'ok') return; // only edit once the live blacklist is loaded
  isBlacklistEditing = active;
  showBlacklistEditors(active);
  if (!active) {
    try {
      localStorage.removeItem(BLACKLIST_DRAFT_KEY);
    } catch (e) {}
    draftBlacklist = JSON.parse(JSON.stringify(originalBlacklist));
    draftIds = {};
    draftAllianceIds = {};
  } else {
    saveBlacklistDraft();
  }
  renderBlacklist();
  updateAllianceProposalUI();
}

export async function submitAllianceProposal() {
  if (!isAlliancePlannerActive) return;

  const diff = calculateStandingsDiff();
  if (diff.length === 0) {
    window.siteDialog.notice(ta('no_changes'), { tone: 'info' });
    return;
  }

  // Standings only: blacklist changes go in their own proposal (submitBlacklistProposal).
  const payload = {
    type: 'alliance',
    timestamp: new Date().toISOString(),
    alliances: draftAlliances,
    diff: diff,
  };

  const diffHtml = diff
    .map((d) => {
      // Text in the page's language; tags, ranks and colours as HTML in their placeholders.
      const tag = `<strong>[${esc(d.tag)}]</strong>`;
      const code = (v) => `<code>${esc(v)}</code>`;
      const line = (key, html, vars) => window.th(`alliance_planner.${key}`, html, vars);
      if (d.type === 'rank')
        return `<div>${ic('updown')}${line('diff_rank', { tag, from: code(`#${d.from}`), to: code(`#${d.to}`) })}</div>`;
      if (d.type === 'academy')
        return `<div>${ic('academy')}${line('diff_academy', { tag, parent: `<strong>[${esc(d.parent)}]</strong>` })}</div>`;
      if (d.type === 'nap')
        return `<div>${ic('shield')}${line('diff_nap', { tag, status: code(ta(d.status === 'Protected' ? 'nap_status_protected' : 'nap_status_revoked')) })}</div>`;
      if (d.type === 'color')
        return `<div>${ic('palette')}${line('diff_color', { tag, color: code(d.to) })}</div>`;
      if (d.type === 'blacklist')
        return `<div>${ic('ban', 'bad')}<strong>Blacklist ${esc(d.action.toUpperCase())}</strong>: [${esc(d.target)}] (${esc(d.category)})</div>`;
      if (d.type === 'added')
        return `<div>${ic('plus', 'ok')}${line('diff_added', { added: bold(ta('added_tag', { tag: d.tag })) }, { rank: d.rank, name: d.name })}</div>`;
      if (d.type === 'removed')
        return `<div>${ic('minus', 'bad')}${line('diff_removed', { removed: bold(ta('removed_tag', { tag: d.tag })) })}</div>`;
      return `<div>${ic('pencil')}${esc(ta('diff_modified', { tag: d.tag || ta('unknown') }))}</div>`;
    })
    .join('');

  submitProposalWithAuth({
    type: 'alliance',
    title: ta('proposal_title'),
    payload: payload,
    diffSummaryHtml: `<div class="diff-list">${diffHtml}</div>`,
    onSuccess: () => {
      originalAlliances = JSON.parse(JSON.stringify(draftAlliances));
      toggleAlliancePlanner(false);
    },
  });
}

/** Sends the blacklist changes as their own proposal ("NAP Blacklist Proposal" in Discord). */
export async function submitBlacklistProposal() {
  if (!isBlacklistEditing) return;

  const diff = calculateBlacklistDiff();
  if (diff.length === 0) {
    showBlacklistStatus(esc(tb('no_changes')), 'warning');
    return;
  }

  const diffHtml = diff
    .map((d) => {
      const label = bold(d.category === 'alliances' ? `[${d.target}]` : d.target);
      const what = tb(d.category === 'alliances' ? 'what_alliance' : 'what_player');
      // The ID itself isn't repeated here: it's checked and kept private when sent
      const ally = d.category === 'alliances';
      const withId = d.id
        ? ` <small>(${esc(tb(ally ? 'diff_with_aid' : 'diff_with_id'))})</small>`
        : '';
      if (d.action === 'id') {
        const key = ally ? (d.id ? 'diff_aid' : 'diff_aid_tag') : 'diff_id';
        return `<div>${ic('id')}${tbh(key, { name: label })}</div>`;
      }
      return d.action === 'add'
        ? `<div>${ic('ban', 'bad')}${tbh('diff_add', { add: bold(tb('add_word')), name: label }, { what })}${withId}</div>`
        : `<div>${ic('check', 'ok')}${tbh('diff_remove', { remove: bold(tb('remove_word')), name: label }, { what })}</div>`;
    })
    .join('');

  submitProposalWithAuth({
    type: 'blacklist',
    title: tb('proposal_title'),
    icon: 'ban',
    payload: { type: 'blacklist', timestamp: new Date().toISOString(), diff },
    diffSummaryHtml: `<div class="diff-list">${diffHtml}</div>`,
    onSuccess: () => {
      originalBlacklist = JSON.parse(JSON.stringify(draftBlacklist));
      toggleBlacklistEditing(false);
      showBlacklistStatus(esc(tb('sent')), 'success');
    },
  });
}

// ============================================================================
// 7. EVENT DELEGATION & MOUNT
// ============================================================================

// Runs on every page's turbo:load. Sets up the alliance page only where it is shown, once per
// visit: each visit (also the back button's copy of the page) brings a fresh container.
const startedAlliancePages = new WeakSet();
export function bindAllianceControls() {
  const container = document.getElementById('alliance-container');
  if (!container || startedAlliancePages.has(container)) return;
  startedAlliancePages.add(container);
  // A fresh container can be Turbo's back-button copy of the page, which keeps the data-bound
  // marks of the controls wired up last time. Clear them so the controls are wired up again.
  // The blacklist controls are in their own section of the page, outside the container.
  for (const area of [container, document.querySelector('.blacklist-section')]) {
    area?.querySelectorAll('[data-bound]').forEach((el) => el.removeAttribute('data-bound'));
  }
  // A blacklist message left in that copy of the page belongs to the previous visit.
  document.getElementById('blacklist-status')?.remove();
  ensureBlacklistControls();

  initBootstrapData();

  // Strip any lingering inline uppercase transform on #input-new-tag
  const tagInputEl = document.getElementById('input-new-tag');
  if (tagInputEl) {
    tagInputEl.style.textTransform = 'none';
  }

  const btnPlanner = document.getElementById('btn-toggle-alliance-planner');
  if (btnPlanner && !btnPlanner.dataset.bound) {
    btnPlanner.dataset.bound = 'true';
    btnPlanner.addEventListener('click', () => toggleAlliancePlanner(!isAlliancePlannerActive));
  }

  const btnSubmit = document.getElementById('btn-submit-alliance');
  if (btnSubmit && !btnSubmit.dataset.bound) {
    btnSubmit.dataset.bound = 'true';
    btnSubmit.addEventListener('click', () => submitAllianceProposal());
  }

  const hierarchyList = document.getElementById('alliance-hierarchy-list');
  if (hierarchyList && !hierarchyList.dataset.bound) {
    hierarchyList.dataset.bound = 'true';

    hierarchyList.addEventListener('click', (e) => {
      // A card's details (live numbers, academies): opened and closed outside planner mode
      const expandBtn = e.target.closest('[data-action="expand"]');
      if (expandBtn) {
        const tag = expandBtn.dataset.tag;
        if (openRows.has(tag)) openRows.delete(tag);
        else openRows.add(tag);
        // The list is drawn afresh: the card tapped stays where it was on screen, rather than
        // the page jumping (owner report, 2026-11-27)
        const card = () =>
          [...hierarchyList.querySelectorAll('[data-action="expand"]')].find(
            (b) => b.dataset.tag === tag,
          );
        const before = expandBtn.getBoundingClientRect().top;
        renderStandingsHierarchy();
        const after = card()?.getBoundingClientRect().top;
        if (Number.isFinite(after) && Math.abs(after - before) > 1)
          window.scrollBy(0, after - before);
        return;
      }
      if (!isAlliancePlannerActive) return;

      const upBtn = e.target.closest('[data-action="rank-up"]');
      if (upBtn) {
        moveAllianceRank(upBtn.dataset.tag, 'up');
        return;
      }

      const downBtn = e.target.closest('[data-action="rank-down"]');
      if (downBtn) {
        moveAllianceRank(downBtn.dataset.tag, 'down');
        return;
      }

      const unlinkBtn = e.target.closest('[data-action="unlink-acad"]');
      if (unlinkBtn) {
        unlinkAcademy(unlinkBtn.dataset.parent, unlinkBtn.dataset.acad);
        return;
      }

      const linkPromptBtn = e.target.closest('[data-action="link-acad-prompt"]');
      if (linkPromptBtn) {
        linkAcademyPrompt(linkPromptBtn.dataset.parent);
        return;
      }

      const napToggleBtn = e.target.closest('[data-action="toggle-nap"]');
      if (napToggleBtn) {
        toggleNAPStatus(napToggleBtn.dataset.tag);
        return;
      }

      const delAllianceBtn = e.target.closest('[data-action="del-alliance"]');
      if (delAllianceBtn) {
        removeContender(delAllianceBtn.dataset.tag);
        return;
      }
    });

    hierarchyList.addEventListener('change', (e) => {
      if (!isAlliancePlannerActive) return;
      const colorInput = e.target.closest('[data-action="pick-color"]');
      if (colorInput) {
        setAllianceCustomColor(colorInput.dataset.tag, colorInput.value);
      }
    });
  }

  const btnAddAlliance = document.getElementById('btn-add-alliance');
  if (btnAddAlliance && !btnAddAlliance.dataset.bound) {
    btnAddAlliance.dataset.bound = 'true';
    btnAddAlliance.addEventListener('click', () => {
      const tagInput = document.getElementById('input-new-tag');
      const nameInput = document.getElementById('input-new-name');
      if (tagInput && nameInput && addContender(tagInput.value, nameInput.value) !== false) {
        tagInput.value = '';
        nameInput.value = '';
      }
    });
  }

  const btnAddPlayer = document.getElementById('btn-add-blacklist-player');
  if (btnAddPlayer && !btnAddPlayer.dataset.bound) {
    btnAddPlayer.dataset.bound = 'true';
    btnAddPlayer.addEventListener('click', () => addFromInput('players', 'input-new-player'));
  }

  const btnAddBlacklistAlly = document.getElementById('btn-add-blacklist-alliance');
  if (btnAddBlacklistAlly && !btnAddBlacklistAlly.dataset.bound) {
    btnAddBlacklistAlly.dataset.bound = 'true';
    btnAddBlacklistAlly.addEventListener('click', () =>
      addFromInput('alliances', 'input-new-blacklist-alliance'),
    );
  }

  // Enter (or "Go" on a phone keyboard) in a blacklist box adds the entry, like "+ Add".
  for (const [inputId, type, from] of [
    ['input-new-player', 'players'],
    ['input-new-player-id', 'players', 'input-new-player'],
    ['input-new-blacklist-alliance', 'alliances'],
    ['input-new-blacklist-alliance-id', 'alliances', 'input-new-blacklist-alliance'],
  ]) {
    const input = document.getElementById(inputId);
    if (input && !input.dataset.bound) {
      input.dataset.bound = 'true';
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addFromInput(type, from || inputId);
        }
      });
    }
  }

  document.querySelectorAll('.blacklist-card-list').forEach((list) => {
    if (list.dataset.bound) return;
    list.dataset.bound = 'true';
    list.addEventListener('click', (e) => {
      const mapBtn = e.target.closest('[data-action="show-on-map"]');
      if (mapBtn) {
        showOnMap(parseInt(mapBtn.dataset.index, 10));
        return;
      }
      if (!isBlacklistEditing) return;
      const idBtn = e.target.closest('[data-action="id-blacklist"]');
      if (idBtn) {
        const index = parseInt(idBtn.dataset.index, 10);
        if (idBtn.dataset.type === 'alliances') askAllianceId(index);
        else askPlayerId(index);
        return;
      }
      const delBtn = e.target.closest('[data-action="del-blacklist"]');
      if (delBtn) {
        removeBlacklistEntry(delBtn.dataset.type, parseInt(delBtn.dataset.index, 10));
      }
    });
  });

  renderStandingsHierarchy();
  renderBlacklist();

  fetchLiveAllianceState().then(() => {
    if (liveState === 'ok') loadStewardBlacklist();
    // A saved plan only makes sense next to the live data it was made from.
    if (liveState === 'ok') checkAndRestoreAllianceDraft();
  });
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', bindAllianceControls);
  } else {
    bindAllianceControls();
  }
  // A footer link swaps only the page's main frame: Turbo then fires turbo:frame-render, and
  // on some routes not turbo:load (the tool stayed blank). Start on both, as js/main.js does;
  // the once-per-page guard makes the second call a no-op.
  document.addEventListener('turbo:load', bindAllianceControls);
  document.addEventListener('turbo:frame-render', bindAllianceControls);
}
