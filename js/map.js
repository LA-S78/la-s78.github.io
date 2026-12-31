/**
 * map.js - Comprehensive Map Data, Parsing, Highlighting, Label, Planner, Fullscreen, and Image Snapshot Utilities
 */

import {
  markUpdating,
  offlineCopySavedAt,
  rememberLiveData,
  showLiveDataNotice,
  showSavedWhileLoading,
} from './live-data-notice.js';
import { submitProposalWithAuth } from './auth-modal.js';
import { ambiguousTags, findTag } from './tags.js';

// Escape data before putting it into HTML (see js/escape-html.js).
const esc = (value) => window.escapeHtml(value);
// The page's language (map_planner.* in _data/<lang>/tools.yml, js/i18n.js).
const tm = (key, vars) => window.t(`map_planner.${key}`, vars);
// A buff's name in the page's language; one not known to the site shows as written.
const BUFF_KEYS = new Set([
  'research_speed',
  'troop_training_speed',
  'building_speed',
  'march_speed',
  'grain_gathering',
  'grain_output',
  'timber_gathering',
  'timber_output',
  'herb_gathering',
  'herb_output',
  'healing_speed', // Season 2
  'gathering_speed', // Season 2: every resource
]);
const buffName = (b) => (BUFF_KEYS.has(b.key) ? tm(`buff_${b.key}`) : b.name);

// Each season's map has its own plan on the device (Season 2's keys end in _s2): draftKey()
const DRAFT_STORAGE_KEY = 'la_map_planner_draft';
// '1' while Planner Mode is on, '0' once turned off, so a reload comes back to how it was (a
// saved plan alone doesn't say: turning the planner off keeps the plan, owner decision
// 2026-11-15)
const PLANNER_ON_KEY = 'la_map_planner_on';
/** The plan's key for the map shown (the alliance plan's while it's shown: allianceLook). */
const draftKey = () =>
  mapSeason() === 2
    ? `${DRAFT_STORAGE_KEY}_s2${allianceLook ? '_alliance' : ''}`
    : DRAFT_STORAGE_KEY;
/** Planner Mode's on/off key for the map shown. */
const plannerOnKey = () => (mapSeason() === 2 ? `${PLANNER_ON_KEY}_s2` : PLANNER_ON_KEY);
/**
 * Who holds what on the map shown: Season 1's territories (territory_ownership) or Season 2's
 * (season2_ownership: the shared Season 2 plan, which is our map once our server moves).
 */
const liveOwnership = (state) =>
  (mapSeason() === 2 ? state?.season2_ownership : state?.territory_ownership) || {};
// The season whose map is shown, '1' or '2' (owner, 2026-12-13; chosen with the switch above
// the map, read by the page itself before the map is drawn: _includes/map.html)
const SEASON_KEY = 'la_map_season';
// Our server's map when the choice was made: a choice lasts until our server changes maps
const SEASON_BASE_KEY = 'la_map_season_base';
// Our server's map, from the live data (api/_map_seasons.js), for the next visit's first draw
const SERVER_SEASON_KEY = 'la_map_server_season';

/** Our server's map as last told by the live data: '1' or '2'. */
export function ourSeason() {
  try {
    return localStorage.getItem(SERVER_SEASON_KEY) === '2' ? '2' : '1';
  } catch (e) {
    return '1';
  }
}

/** The map this device chose, while our server is on the map it was on then; else null. */
function chosenSeason() {
  try {
    if (localStorage.getItem(SEASON_BASE_KEY) !== ourSeason()) return null;
    const pick = localStorage.getItem(SEASON_KEY);
    return pick === '1' || pick === '2' ? pick : null;
  } catch (e) {
    return null;
  }
}

/**
 * The live data says which map our server is on: kept for the next visit, and the map moves
 * to it now unless this device chose the other one (or the address chose: ?season=, ?plan=,
 * ?mig=). Returns the season to switch to, or null.
 */
function followServerSeason(season) {
  const ours = season?.ours === 2 ? '2' : season?.ours === 1 ? '1' : null;
  if (!ours) return null;
  try {
    localStorage.setItem(SERVER_SEASON_KEY, ours);
  } catch (e) {}
  const params = new URLSearchParams(location.search);
  if (['season', 'plan', 'mig'].some((k) => params.has(k))) return null;
  const want = chosenSeason() || ours;
  return want !== String(mapSeason()) ? want : null;
}

/** The map being shown: 1 (Season 1's hand-drawn map) or 2 (Season 2's grid). */
export function mapSeason() {
  return document.getElementById('map-container')?.dataset.season === '2' ? 2 : 1;
}

export const LABEL_OVERRIDES = {
  Sky_Fortress: { rotate: 270, offsetX: -52 },
  Royal_Castle: { offsetX: -5, offsetY: -20, scale: 1.5 },
  Lionheart_Fortress: { offsetY: -35 },
  Cloudtop_Highlands: { offsetX: 28 },
  Stillwater_River: { offsetY: -30 },
  Raven_s_Roost: { offsetY: -20 },
  Bluestone_Slope: { offsetY: -35 },
  Sunspire_City: { offsetY: -20 },
  Emerald_City: { offsetY: 20, offsetX: 20 },
  Graywolf_Vale: { offsetY: -20 },
  Rose_Court: { offsetY: -20 },
  Falcon_s_Keep: { offsetY: -30, offsetX: -10 },
  Ironwall_City: { offsetY: -30, offsetX: 20 },
  Holyspring_City: { offsetY: -20 },
  Temple_of_War: { offsetY: -20 },
  Mithrall_Hall: { offsetY: -20, offsetX: 30 },
  Cliffside_Citadel: { offsetX: 10 },
  Stormgate: { offsetX: -8 },
  Goldgrain_Town: { offsetY: -20 },
  Redsoil_Wastes: { offsetX: 20 },
  Opal_Mine: { offsetY: -20 },
  Maple_Town: { offsetY: -20 },
  Irongate_Town: { offsetY: -10 },
  Stagcall_Vale: { offsetY: -10 },
  Beacon_Point: { offsetY: -20 },
  Millstone_Creek: { offsetY: -40 },
  Sandwind_Keep: { offsetY: -20 },
  Lark_Lane: { offsetY: -40 },
  Anvil_Town: { offsetY: -10 },
  Dripping_Cavern: { offsetY: -30 },
  Broken_Bridgehead: { offsetY: -25 },
  Wheatsheaf: { offsetY: -15 },
};

export const COLOR_TO_LEVEL_MAP = {
  green: 1,
  yellow: 2,
  orange: 3,
  purple: 4,
  blue: 5,
  red: 6,
  gold: 'Capitol',
};

export const LEVEL_COLORS = {
  green: '#25bb00',
  yellow: '#cece00',
  orange: '#e68e00',
  purple: '#a400af',
  blue: '#003fad',
  red: '#8f0000',
  gold: '#b29a20',
};

export const RESOURCE_PALETTE = {
  grain: '#e07a12',
  timber: '#4a2411',
  herbs: '#059669',
  march: '#facc15',
  training: '#dc2626',
  healing: '#ec4899', // Season 2
  gathering: '#0ea5e9', // Season 2: gathering speed for every resource
  research: '#7c3aed',
  building: '#ea580c',
};

export const AUTO_ALLIANCE_PALETTE = [
  '#e68e00',
  '#a400af',
  '#0070f3',
  '#25bb00',
  '#e53e3e',
  '#dd6b20',
  '#319795',
  '#d69e2e',
  '#805ad5',
  '#d53f8c',
  '#38a169',
  '#00b5d8',
];

export const CITY_LEVEL_MAP = {
  1: { level: 1, label: 'Level 1', group: 'green' },
  2: { level: 2, label: 'Level 2', group: 'yellow' },
  3: { level: 3, label: 'Level 3', group: 'orange' },
  4: { level: 4, label: 'Level 4', group: 'purple' },
  5: { level: 5, label: 'Level 5', group: 'blue' },
  6: { level: 6, label: 'Level 6', group: 'red' },
  Capitol: { level: 'Capitol', label: 'Capitol', group: 'gold' },
};

export let cities = [];
export let alliances = {};
export let mapState = {};
export let currentColorMode = 'level';
export let isPlannerActive = false;
export let isBuffDrawerOpen = false;
export let draftState = null;
// The view before Planner Mode switched to Alliances, to go back to when it's turned off
let viewBeforePlanner = null;
// In Planner Mode: showing the live map instead of the plan, to compare (editing paused)
let showingLive = false;
// In Planner Mode on Season 2: the alliance's own plan is shown and edited in place of this
// device's (Live / My plan / Alliance plan; js/map-alliance-plan.js loads and saves it). Its
// edits are kept on the device (draftKey) until saved.
let allianceLook = false;
export let DRAFT_ALLIANCE_TAGS = [];

// Cities & strongholds (owner, 2026-12-20: "a view mode that separates cities and strongholds",
// keeping alliance names readable), Season 2 only: cities are plain squares in their owner's
// colour, strongholds the same with faint stripes (owner: stripes, not frames). Its legend under the map filters: both, or
// one kind with the other greyed out and unlabelled, its names then as wide as the empty
// squares beside them allow. The filter is kept on the device.
const KIND_SHOW_KEY = 'la_map_kind_show';
const KIND_SHOWS = ['both', 'city', 'stronghold'];
let kindShow = (() => {
  try {
    const v = localStorage.getItem(KIND_SHOW_KEY);
    return KIND_SHOWS.includes(v) ? v : 'both';
  } catch (e) {
    return 'both';
  }
})();
const SVG_NS = 'http://www.w3.org/2000/svg';
const HIDDEN_FILL = '#2a2f36';
/** A Season 2 square's kind: 'stronghold' (an Excavate Stronghold) or 'city' (the rest). */
export const cityKind = (city) =>
  /stronghold/i.test(String(city?.type || '')) ? 'stronghold' : 'city';
/** Whether a square is greyed out by the Cities & strongholds filter. */
const kindHidden = (city) => kindShow !== 'both' && cityKind(city) !== kindShow;
/** The views that show alliance colours (Planner Mode keeps to these). */
const ALLIANCE_VIEWS = ['alliance', 'kind'];

export const COLOR_FALLBACKS = { unclaimed: '#2d3748', noAllianceColor: '#718096' };

export function setDraftAllianceTags(tags = []) {
  DRAFT_ALLIANCE_TAGS = tags;
}

export function getAllianceColor(tag) {
  if (!tag || tag === 'Unclaimed') return COLOR_FALLBACKS.unclaimed;

  if (alliances[tag] && alliances[tag].color) {
    return alliances[tag].color;
  }

  const rankedTags = getRankedAllianceTags();
  const rankIndex = rankedTags.indexOf(tag);
  if (rankIndex !== -1) return AUTO_ALLIANCE_PALETTE[rankIndex % AUTO_ALLIANCE_PALETTE.length];

  const allTags = Object.keys(alliances);
  const tagIndex = allTags.indexOf(tag);
  if (tagIndex !== -1) return AUTO_ALLIANCE_PALETTE[tagIndex % AUTO_ALLIANCE_PALETTE.length];

  return COLOR_FALLBACKS.noAllianceColor;
}

export function getRankedAllianceTags() {
  const ranked = Object.entries(alliances)
    .filter(
      ([_, data]) => data && data.rank !== undefined && data.rank !== null && data.rank !== '',
    )
    .sort(([_, a], [__, b]) => Number(a.rank) - Number(b.rank))
    .map(([tag]) => tag);

  if (ranked.length > 0) return ranked;
  if (DRAFT_ALLIANCE_TAGS && DRAFT_ALLIANCE_TAGS.length > 0) return DRAFT_ALLIANCE_TAGS;

  return Object.keys(alliances);
}

// The map always sits in .game-map (_includes/map.html). No "first <svg> on the page"
// fallback: on other pages that would be a footer icon.
export function getSvgRoot() {
  return document.querySelector('.game-map svg') || document.querySelector('#game-map');
}

// ==========================================================================
// RESOURCE PROFILE & PATTERN UTILITIES
// ==========================================================================

export function injectResourcePatterns(svgRoot) {
  if (!svgRoot) return;
  let defs = svgRoot.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svgRoot.insertBefore(defs, svgRoot.firstChild);
  }

  defs.querySelectorAll('.resource-pattern').forEach((el) => el.remove());

  const resources = ['grain', 'timber', 'herbs'];
  let patternMarkup = '';

  resources.forEach((res) => {
    const baseColor = RESOURCE_PALETTE[res];
    if (!baseColor) return;
    patternMarkup += `
      <pattern id="pat-prod-${res}" class="resource-pattern" width="10" height="10" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill="${baseColor}" />
        <line x1="0" y1="0" x2="0" y2="10" stroke="#000000" stroke-width="3.5" stroke-opacity="0.45" />
      </pattern>
    `;
  });

  defs.insertAdjacentHTML('beforeend', patternMarkup);
}

// Buffs that aren't one resource's, by the catalog's buff_type (Season 2 names them all)
const SPECIAL_BUFFS = {
  march: 'March Speed',
  training: 'Troop Training Speed',
  research: 'Research Speed',
  building: 'Building Speed',
  healing: 'Healing Speed',
  gathering: 'Gathering Speed (all resources)',
};

export function getCityResourceProfile(city) {
  const special = SPECIAL_BUFFS[city.buff_type];
  if (special && !(city.buff_type === 'gathering' && city.resource)) {
    return {
      type: 'special',
      category: city.buff_type,
      fill: RESOURCE_PALETTE[city.buff_type],
      label: special,
    };
  }
  if (city.level === 'Capitol' || city.id === 'Royal_Castle') {
    return {
      type: 'special',
      category: 'march',
      fill: RESOURCE_PALETTE.march,
      label: 'March Speed',
    };
  }

  if (city.level === 6 || city.group === 'red') {
    const buffLower = (city.buff || '').toLowerCase();
    if (city.buff_type === 'training' || buffLower.includes('train')) {
      return {
        type: 'special',
        category: 'training',
        fill: RESOURCE_PALETTE.training,
        label: 'Troop Training Speed',
      };
    }
    if (
      city.buff_type === 'research' ||
      buffLower.includes('research') ||
      buffLower.includes('tech')
    ) {
      return {
        type: 'special',
        category: 'research',
        fill: RESOURCE_PALETTE.research,
        label: 'Research Speed',
      };
    }
    return {
      type: 'special',
      category: 'building',
      fill: RESOURCE_PALETTE.building,
      label: 'Building Speed',
    };
  }

  let res = city.resource;
  const buffLower = (city.buff || '').toLowerCase();

  if (!res) {
    if (buffLower.includes('grain') || buffLower.includes('wheat') || buffLower.includes('food'))
      res = 'grain';
    else if (
      buffLower.includes('timber') ||
      buffLower.includes('wood') ||
      buffLower.includes('lumber')
    )
      res = 'timber';
    else if (buffLower.includes('herb') || buffLower.includes('medicine')) res = 'herbs';
  }

  if (!res || !RESOURCE_PALETTE[res]) {
    return { type: 'unassigned', fill: '#2d3748', label: 'Unassigned Resource' };
  }

  let isProduction = city.buff_type === 'production';
  if (!city.buff_type) {
    isProduction =
      buffLower.includes('prod') ||
      buffLower.includes('output') ||
      buffLower.includes('yield') ||
      !buffLower.includes('gather');
  }

  const fillValue = isProduction ? `url(#pat-prod-${res})` : RESOURCE_PALETTE[res];
  const modeLabel = isProduction ? 'Production Speed' : 'Gathering Speed';

  return {
    type: 'economy',
    resource: res,
    isProduction,
    fill: fillValue,
    label: `${res.charAt(0).toUpperCase() + res.slice(1)} (${modeLabel})`,
  };
}

// ==========================================================================
// BUFF EQUITY & COMBINED AGGREGATION UTILITIES
// ==========================================================================

export function parseCityBuff(city) {
  if (!city) return null;
  const rawBuff = String(city.buff || '').trim();
  const buffVal = city.buff_val;
  const buffType = String(city.buff_type || '').toLowerCase();
  const resource = String(city.resource || '').toLowerCase();

  let val = 0;
  let unit = '%';
  const numMatch = rawBuff.match(/([+-]?\d+(?:\.\d+)?)\s*(%?)/);
  if (numMatch) {
    val = parseFloat(numMatch[1]) || 0;
    if (numMatch[2]) unit = numMatch[2];
  } else if (buffVal !== undefined && buffVal !== null && buffVal !== '') {
    val = parseFloat(buffVal) || 0;
    if (String(buffVal).includes('%')) unit = '%';
  }

  const rawName = rawBuff
    .replace(/([+-]?\d+(?:\.\d+)?)\s*%?/g, '')
    .replace(/:\s*$/, '')
    .trim();
  let name = rawName;
  const lower = (rawName + ' ' + buffType + ' ' + resource).toLowerCase();

  if (lower.includes('research') || lower.includes('tech')) {
    name = 'Research Speed';
    if (!val) val = 10;
  } else if (lower.includes('heal')) {
    name = 'Healing Speed';
    if (!val) val = 10;
  } else if (lower.includes('train')) {
    name = 'Troop Training Speed';
    if (!val) val = 10;
  } else if (lower.includes('construct') || lower.includes('build')) {
    name = 'Building Speed';
    if (!val) val = 10;
  } else if (lower.includes('march') || city.id === 'Royal_Castle' || city.level === 'Capitol') {
    name = 'March Speed';
    if (!val) val = 15;
  } else if (lower.includes('grain') || lower.includes('wheat') || lower.includes('food')) {
    name = lower.includes('gather') ? 'Grain Gathering' : 'Grain Output';
    if (!val) val = 5;
  } else if (lower.includes('timber') || lower.includes('wood') || lower.includes('lumber')) {
    name = lower.includes('gather') ? 'Timber Gathering' : 'Timber Output';
    if (!val) val = 5;
  } else if (lower.includes('herb') || lower.includes('medicine')) {
    name = lower.includes('gather') ? 'Herb Gathering' : 'Herb Output';
    if (!val) val = 5;
  } else if (lower.includes('gather')) {
    // Season 2's Windmill Manors: gathering speed for every resource
    name = 'Gathering Speed';
    if (!val) val = 5;
  }

  if (!name) return null;

  return {
    key: name.toLowerCase().replace(/\s+/g, '_'),
    name: name,
    val: Math.abs(val),
    unit: unit,
  };
}

export function calculateAllianceBuffSummary() {
  const summary = {};
  const ranked = getRankedAllianceTags();

  ranked.forEach((tag) => {
    if (tag && tag !== 'Unclaimed') {
      summary[tag] = { count: 0, cities: [], buffs: [], aggregatedBuffs: [] };
    }
  });

  cities.forEach((city) => {
    const owner = getCityOwner(city.id);
    if (!owner || owner === 'Unclaimed') return;

    if (!summary[owner]) {
      summary[owner] = { count: 0, cities: [], buffs: [], aggregatedBuffs: [] };
    }

    summary[owner].count += 1;
    summary[owner].cities.push(city);
  });

  Object.keys(summary).forEach((owner) => {
    const buffMap = {};

    summary[owner].cities.forEach((city) => {
      const parsed = parseCityBuff(city);
      if (!parsed) return;

      if (!buffMap[parsed.key]) {
        buffMap[parsed.key] = {
          key: parsed.key, // to show the name in the page's language (buffName)
          name: parsed.name,
          total: 0,
          unit: parsed.unit,
          count: 0,
          cities: [],
          places: [], // { city, val }: for the list under a tapped buff (buffPlaceGroups)
        };
      }

      buffMap[parsed.key].total += parsed.val;
      buffMap[parsed.key].count += 1;
      buffMap[parsed.key].cities.push(city.name || city.id.replace(/_/g, ' '));
      buffMap[parsed.key].places.push({ city, val: parsed.val });
    });

    const aggList = Object.values(buffMap).map((b) => ({
      ...b,
      label: `${b.name} +${b.total}${b.unit}`,
    }));

    aggList.sort((a, b) => {
      const isASpecial = a.name.includes('Speed');
      const isBSpecial = b.name.includes('Speed');
      if (isASpecial && !isBSpecial) return -1;
      if (!isASpecial && isBSpecial) return 1;
      return a.name.localeCompare(b.name);
    });

    summary[owner].aggregatedBuffs = aggList;
    summary[owner].buffs = aggList.map((b) => b.label);
  });

  return summary;
}

export function renderBuffSummaryDrawer() {
  const contentEl = document.getElementById('buff-drawer-content');
  if (!contentEl) return;

  const summary = calculateAllianceBuffSummary();
  const sortedTags = Object.keys(summary).sort((a, b) => {
    const rankA = alliances[a]?.rank ?? 999;
    const rankB = alliances[b]?.rank ?? 999;
    return Number(rankA) - Number(rankB);
  });

  if (sortedTags.length === 0) {
    contentEl.innerHTML = `<div class="buff-empty">${esc(tm('no_claims'))}</div>`;
    return;
  }

  const activeOverride = document.getElementById('alliance-override')?.value.trim();

  const rows = sortedTags
    .map((tag, index) => {
      const data = summary[tag];
      const allianceColor = getAllianceColor(tag);
      const isEditing = activeOverride && findTag(sortedTags, activeOverride) === tag;

      const open =
        openBuff?.tag === tag && data.aggregatedBuffs.find((b) => b.key === openBuff.key);
      const detailId = `buff-detail-${index}`;
      const buffBadges =
        data.aggregatedBuffs && data.aggregatedBuffs.length > 0
          ? data.aggregatedBuffs
              .map(
                (b) => `
          <button type="button" class="buff-badge" data-buff-tag="${esc(tag)}" data-buff-key="${esc(b.key)}" aria-expanded="${open === b}" aria-controls="${detailId}">
            ${esc(buffName(b))} <strong>+${esc(b.total)}${esc(b.unit)}</strong>
            ${b.count > 1 ? `<span class="buff-badge-count">×${b.count}</span>` : ''}
          </button>
        `,
              )
              .join('')
          : `<span class="buff-none">${esc(tm('no_buffs'))}</span>`;
      const detail = open
        ? `<div class="buff-detail" id="${detailId}"><div class="buff-detail-title">${esc(buffName(open))}</div>${buffPlaceGroups(
            open,
          )
            .map(
              (g) =>
                `<div class="buff-detail-line"><strong>${esc(g.label)}</strong>${g.n > 1 ? ` ×${g.n}` : ''} <span class="buff-detail-total">(+${esc(g.total)}${esc(open.unit)})</span>${g.squares.length ? `: ${esc(g.squares.join(', '))}` : ''}</div>`,
            )
            .join('')}</div>`
        : '';

      // One card per alliance: its tag (in its colour) and number of cities, then its buffs
      // (they wrap, so long names in any language fit the panel; the old three-column table
      // was cut off)
      return `
      <li class="buff-row ${isEditing ? 'is-active-target' : ''}">
        <div class="buff-row-head">
          <span class="alliance-dot" style="background-color: ${esc(allianceColor)}"></span>
          <strong class="buff-row-tag ally-text" style="--ally: ${esc(allianceColor)}">[${esc(tag)}]</strong>
          <span class="city-count-pill">${esc(window.tn('map_planner.cities', data.count))}</span>
        </div>
        <div class="buff-badges-wrap">${buffBadges}</div>
        ${detail}
      </li>
    `;
    })
    .join('');

  contentEl.innerHTML = `<ul class="buff-list">${rows}</ul>`;
  if (!contentEl.dataset.buffTaps) {
    contentEl.dataset.buffTaps = '1';
    // A buff opens the list of what gives it under its alliance; tapped again, it closes
    contentEl.addEventListener('click', (e) => {
      const badge = e.target.closest('.buff-badge[data-buff-key]');
      if (!badge) return;
      const { buffTag: tag, buffKey: key } = badge.dataset;
      openBuff = openBuff?.tag === tag && openBuff.key === key ? null : { tag, key };
      renderBuffSummaryDrawer();
      contentEl
        .querySelector(
          `.buff-badge[data-buff-tag="${CSS.escape(tag)}"][data-buff-key="${CSS.escape(key)}"]`,
        )
        ?.focus();
    });
  }
}

// The buff whose list is open in the buff summary ({ tag, key }), kept while it redraws
let openBuff = null;

/**
 * What gives one alliance's buff, grouped: on Season 2 by building, with its squares (the
 * names repeat: "Excavate Stronghold A1", "… B2"); on Season 1 each territory on its own line
 * (its name is its own). Largest share first. [{ label, n, total, squares }]
 */
export function buffPlaceGroups(buff) {
  const groups = new Map();
  for (const { city, val } of buff.places || []) {
    const square =
      city.type && city.name.startsWith(`${city.type} `)
        ? city.name.slice(city.type.length + 1)
        : '';
    const label = square ? city.type : city.name;
    const g = groups.get(label) || { label, n: 0, total: 0, squares: [] };
    g.n += 1;
    g.total += val;
    if (square) g.squares.push(square);
    groups.set(label, g);
  }
  const bySquare = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  return [...groups.values()]
    .map((g) => ({
      ...g,
      total: Math.round(g.total * 100) / 100,
      squares: g.squares.sort(bySquare),
    }))
    .sort((a, b) => b.total - a.total || b.n - a.n || a.label.localeCompare(b.label));
}

export function toggleBuffSummaryDrawer(forceState = null) {
  const drawer = document.getElementById('buff-equity-drawer');
  const btn = document.getElementById('btn-toggle-buffs');
  if (!drawer) return;

  isBuffDrawerOpen = forceState !== null ? forceState : !isBuffDrawerOpen;

  drawer.classList.toggle('hidden', !isBuffDrawerOpen);
  drawer.setAttribute('aria-hidden', String(!isBuffDrawerOpen));

  if (btn) {
    btn.setAttribute('aria-pressed', String(isBuffDrawerOpen));
    btn.classList.toggle('active', isBuffDrawerOpen);
  }

  if (isBuffDrawerOpen) {
    renderBuffSummaryDrawer();
  }
}

// ==========================================================================
// IMAGE CAPTURE UTILITY
// ==========================================================================

export async function captureMapImage(svgRoot = null) {
  const root = svgRoot || getSvgRoot();
  if (!root) return null;

  try {
    // The whole map, whatever the reader has zoomed into (js/map-zoom.js keeps the full view)
    const full = (root.dataset.fullViewBox || '').split(' ').map(Number);
    const viewBox = full.length === 4 ? { width: full[2], height: full[3] } : root.viewBox?.baseVal;
    const width = viewBox?.width || root.clientWidth || 1000;
    const height = viewBox?.height || root.clientHeight || 800;

    const clonedSvg = root.cloneNode(true);
    if (root.dataset.fullViewBox) clonedSvg.setAttribute('viewBox', root.dataset.fullViewBox);
    clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clonedSvg.setAttribute('width', width);
    clonedSvg.setAttribute('height', height);

    let extractedCSS = '';
    try {
      for (const sheet of document.styleSheets) {
        try {
          if (sheet.href && !sheet.href.startsWith(window.location.origin)) continue;

          for (const rule of sheet.cssRules) {
            const cssText = rule.cssText.toLowerCase();
            if (
              cssText.includes('svg') ||
              cssText.includes('path') ||
              cssText.includes('polygon') ||
              cssText.includes('rect') ||
              cssText.includes('.game-map') ||
              cssText.includes('.mode-alliance') ||
              cssText.includes('text')
            ) {
              extractedCSS += rule.cssText + '\n';
            }
          }
        } catch (err) {}
      }
    } catch (err) {
      console.warn('Could not parse stylesheets for SVG capture', err);
    }

    const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    styleEl.textContent = `
      path, polygon, rect, circle { 
        stroke-linejoin: round; 
        vector-effect: non-scaling-stroke; 
        fill-opacity: 0.75 !important;
        filter: brightness(0.85); 
      }
      text.territory-label {
        font-family: system-ui, -apple-system, sans-serif;
        font-weight: bold;
        paint-order: stroke fill;
        stroke: #000000;
        stroke-width: 3px;
        fill-opacity: 1 !important; 
        opacity: 1 !important;
      }
      ${extractedCSS}
    `;
    clonedSvg.insertBefore(styleEl, clonedSvg.firstChild);

    const svgString = new XMLSerializer().serializeToString(clonedSvg);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(svgBlob);

    return await new Promise((resolve) => {
      const mapImg = new Image();

      mapImg.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        const textureImg = new Image();
        textureImg.crossOrigin = 'anonymous';
        textureImg.src = '/images/rust.jpg';

        textureImg.onload = () => {
          try {
            const pattern = ctx.createPattern(textureImg, 'repeat');
            ctx.fillStyle = pattern;
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            ctx.drawImage(mapImg, 0, 0);
            URL.revokeObjectURL(blobUrl);

            resolve(canvas.toDataURL('image/jpeg', 1));
          } catch (err) {
            console.warn('Texture tainted canvas, falling back to solid background:', err);
            try {
              ctx.fillStyle = '#1a202c';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(mapImg, 0, 0);
              resolve(canvas.toDataURL('image/jpeg', 0.8));
            } catch (fallbackErr) {
              resolve(null);
            }
          }
        };

        textureImg.onerror = () => {
          try {
            console.warn('Could not load rust texture, falling back to solid background.');
            ctx.fillStyle = '#1a202c';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(mapImg, 0, 0);
            URL.revokeObjectURL(blobUrl);
            resolve(canvas.toDataURL('image/jpeg', 0.8));
          } catch (err) {
            resolve(null);
          }
        };
      };

      mapImg.onerror = (err) => {
        console.warn('Map image render error:', err);
        URL.revokeObjectURL(blobUrl);
        resolve(null);
      };

      mapImg.src = blobUrl;
    });
  } catch (e) {
    console.warn('Failed to capture map snapshot:', e);
    return null;
  }
}

// ==========================================================================
// PLANNER MODE & DISPATCH
// ==========================================================================

/** Signed in as an alliance's R4 or R5 (the server checks again). */
export function isAllianceOfficer() {
  try {
    return (
      Boolean(localStorage.getItem('auth-session')) &&
      ['R4', 'R5'].includes(localStorage.getItem('auth-role'))
    );
  } catch (e) {
    return false;
  }
}

/** The plan's changes saved on this device: { cityId: { owner } }, or {} */
function savedPlan() {
  try {
    const plan = JSON.parse(localStorage.getItem(draftKey()) || '{}');
    return plan && typeof plan === 'object' ? plan : {};
  } catch (e) {
    return {};
  }
}

// ==========================================================================
// SHARING A PLAN AS A LINK (owner, 2026-11-29)
// ==========================================================================
// "Share plan" copies a link with the plan's changes in its address (?plan=City:TAG,…; "-"
// for Unclaimed); nothing is saved on the server. Opening it turns Planner Mode on with that
// plan, after asking if it would replace a different plan already on the device. Tags are
// kept as written in the plan (a link is for planning now, not for keeping).

/** The plan's changes: [[cityId, owner]] where the plan differs from the live map. */
function planChanges() {
  const plan = draftState ? draftState.territory_ownership || {} : savedPlan();
  const out = [];
  for (const city of cities) {
    const entry = plan[city.id];
    if (!entry) continue;
    const owner = typeof entry === 'string' ? entry : entry.owner || 'Unclaimed';
    if (owner !== (city.owner || 'Unclaimed')) out.push([city.id, owner]);
  }
  return out;
}

/** The plan's changes as { cityId: owner } (js/map-alliance-plan.js saves them). */
export const planChangesMap = () => Object.fromEntries(planChanges());

/** The plan shown, from the live map and the saved changes (this device's or the alliance's). */
function planFromSaved() {
  draftState = JSON.parse(JSON.stringify(mapState));
  draftState.territory_ownership = { ...liveOwnership(mapState), ...savedPlan() };
}

/**
 * Show the alliance's plan (js/map-alliance-plan.js): `changes` ({ cityId: owner }) replace
 * the alliance plan kept on this device, or null to keep it (changes not saved yet).
 */
export function showAlliancePlan(changes, svgRoot = null) {
  if (board || !isPlannerActive || mapSeason() !== 2) return;
  allianceLook = true;
  showingLive = false;
  if (changes) {
    const plan = Object.fromEntries(
      Object.entries(changes)
        .filter(([id]) => getCityById(id))
        .map(([id, owner]) => [id, { owner }]),
    );
    try {
      localStorage.setItem(draftKey(), JSON.stringify(plan));
    } catch (e) {}
  }
  planFromSaved();
  const root = svgRoot || getSvgRoot();
  if (root) setMapColorMode(currentColorMode, root);
  syncPlannerControls();
  updateProposalUI();
}

export const allianceLooking = () => isPlannerActive && allianceLook;

/** The link to the plan: this page, the plan in the address, and the map's section. */
export function planLink() {
  const code = planChanges()
    .map(
      ([id, owner]) =>
        `${encodeURIComponent(id)}:${owner === 'Unclaimed' ? '-' : encodeURIComponent(owner)}`,
    )
    .join(',');
  const url = new URL(window.location.href);
  url.search = '';
  const section = document.getElementById('map-container')?.closest('section[id]');
  url.hash = section ? section.id : '';
  return `${url.origin}${url.pathname}?plan=${code}${url.hash}`;
}

let shareStatusTimer = null;
function showShareStatus(text) {
  const el = document.getElementById('plan-share-status');
  if (!el) return;
  el.textContent = text;
  clearTimeout(shareStatusTimer);
  shareStatusTimer = setTimeout(() => (el.textContent = ''), 8000);
}

/** Share plan: the phone's share sheet (Discord and the rest), else copied to the clipboard. */
export async function sharePlan() {
  if (board || !planChanges().length) return;
  const link = planLink();
  try {
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: document.title, url: link });
      return;
    }
    if (await window.siteCopy(link, null, { title: tm('share_copy_prompt') })) {
      showShareStatus(tm('share_copied'));
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return; // the share sheet closed
    window.siteDialog.copy(link, { title: tm('share_copy_prompt') });
  }
}

/**
 * A plan link opened on this page: its changes become this device's plan and Planner Mode is
 * turned on (checkAndRestoreMapDraft then shows it). The link's part of the address is
 * removed either way, so reloading doesn't ask again.
 */
function takeSharedPlan(root) {
  const match = window.location.search.match(/[?&]plan=([^&#]*)/);
  if (!match) return;
  const params = new URLSearchParams(window.location.search);
  params.delete('plan');
  const rest = params.toString();
  history.replaceState(
    history.state,
    '',
    `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`,
  );

  // A plan can change each territory once, so a link far longer than that is no plan of ours
  // (Gemini's review, 2026-11-29): not read at all, rather than parsed piece by piece
  if (match[1].length > cities.length * 60 + 100) {
    showShareStatus(tm('share_invalid'));
    return;
  }
  const ids = new Set(cities.map((c) => c.id));
  const live = new Map(cities.map((c) => [c.id, c.owner || 'Unclaimed']));
  const plan = {};
  let unreadable = false;
  for (const part of match[1].split(',')) {
    if (!part) continue;
    const [rawId, rawOwner] = part.split(':');
    let id;
    let owner;
    try {
      id = decodeURIComponent(rawId || '');
      owner = rawOwner === '-' ? 'Unclaimed' : decodeURIComponent(rawOwner || '').trim();
    } catch (e) {
      unreadable = true;
      continue;
    }
    // A territory this map has, and something that looks like a tag
    if (!ids.has(id) || !owner || owner.length > 12 || /[\u0000-\u001f<>"'`]/.test(owner)) {
      unreadable = true;
      continue;
    }
    plan[id] = { owner };
  }
  const changes = Object.entries(plan).filter(([id, e]) => e.owner !== live.get(id)).length;
  if (!changes) {
    showShareStatus(tm(unreadable ? 'share_invalid' : 'share_nothing'));
    return;
  }
  // A different plan already on this device: ask before replacing it
  const mine = planChanges();
  const same = mine.length === changes && mine.every(([id, owner]) => plan[id]?.owner === owner);
  const take = () => {
    try {
      localStorage.setItem(draftKey(), JSON.stringify(plan));
      localStorage.setItem(plannerOnKey(), '1');
    } catch (e) {}
    showShareStatus(window.tn('map_planner.share_loaded', changes));
    document.getElementById('map-container')?.scrollIntoView({ block: 'start' });
  };
  if (!mine.length || same) return take();
  // The site's pop-up doesn't stop the page as confirm() did: the map loads with this
  // device's own plan meanwhile, and the shared one replaces it (drawn again) if accepted.
  window.siteDialog
    .confirm(tm('share_replace'), { ok: tm('share_replace_ok'), danger: true })
    .then((yes) => {
      if (!yes) return;
      take();
      checkAndRestoreMapDraft(root);
    });
}

// Planning together in the Discord Activity (js/map-session.js): a Steward's session shows a
// shared board in place of this device's own plan, which is kept as it was and comes back after
let board = null; // { season, changes: { cityId: tag }, canEdit, assign(cityId, tag), tap }
// During a session, the square an officer chose (js/map-session.js): it stays highlighted and in
// the card below the map, whose Pick button picks it, while hovering elsewhere only previews
let heldSquare = null;
// During a session, what the map shows (owner, 2026-12-14): the session's board, the live map,
// or this device's own plan, to compare before picking. Picks and changes only on the board.
let boardLook = 'board';
// 'mine': the live map with this device's plan on top; 'ours': with the alliance's saved plan
// (an R4/R5's Alliance plan, js/map-alliance-plan.js)
let lookOwners = null;
let boardView = null; // the view chosen during the session (Levels, Alliances, Resources)
let showCard = null; // the card's painter, from enableMapHighlighting

/** Keep this square in the card below the map (null: none), and show it there now. */
export function holdSquare(cityId) {
  heldSquare = cityId && getCityById(cityId) ? cityId : null;
  if (heldSquare) setHighlightedTerritory(heldSquare);
  showCard?.(heldSquare ? getCityById(heldSquare) : null);
}

export function heldTerritory() {
  return heldSquare;
}

/** Whether a planning session's board is shown. */
export const boardShown = () => Boolean(board);

/**
 * Shows a planning session's board (live owners with its changes on top) on its season's map,
 * moving to that map first if another is shown (the board comes back once it has loaded).
 * Called again with each new copy of the board.
 */
export function showBoard(next) {
  board = next;
  // The planner's own controls wait during a session, so they're hidden (owner: room for the
  // map); a Steward keeps the "Change to" box
  const box = document.getElementById('map-container');
  box?.classList.add('in-session');
  box?.classList.toggle('session-edit', Boolean(board.canEdit));
  if (String(mapSeason()) !== String(board.season)) {
    switchSeason(board.season, { remember: false });
    return;
  }
  if (!isPlannerActive) viewBeforePlanner = currentColorMode;
  isPlannerActive = true;
  allianceLook = false;
  showingLive = boardLook === 'live';
  draftState = JSON.parse(JSON.stringify(mapState));
  const owners = { ...liveOwnership(mapState) };
  for (const [cityId, tag] of Object.entries(board.changes || {})) owners[cityId] = { owner: tag };
  draftState.territory_ownership = owners;
  // Alliances to begin with; then whichever view was chosen (the views stay free in a session)
  currentColorMode = boardView || 'alliance';
  boardView = currentColorMode;
  const overrideInput = document.getElementById('alliance-override');
  if (overrideInput) overrideInput.disabled = !board.canEdit;
  const root = getSvgRoot();
  if (root) setMapColorMode(currentColorMode, root);
  syncPlannerControls();
  updateProposalUI();
}

/** The session is over (or left): this device's own plan and view come back. */
export function hideBoard() {
  if (!board) return;
  board = null;
  boardLook = 'board';
  lookOwners = null;
  boardView = null;
  holdSquare(null);
  document.getElementById('map-container')?.classList.remove('in-session', 'session-edit');
  isPlannerActive = false;
  showingLive = false;
  draftState = null;
  currentColorMode = viewBeforePlanner || 'level';
  viewBeforePlanner = null;
  const root = getSvgRoot();
  if (!checkAndRestoreMapDraft(root) && root) setMapColorMode(currentColorMode, root);
  syncPlannerControls();
  updateProposalUI();
}

/** How many territories the plan changes (compared with the live map). */
function planChangeCount() {
  const plan = draftState ? draftState.territory_ownership || {} : savedPlan();
  return cities.filter((city) => {
    const entry = plan[city.id];
    if (!entry) return false;
    const owner = typeof entry === 'string' ? entry : entry.owner || 'Unclaimed';
    return owner !== (city.owner || 'Unclaimed');
  }).length;
}

/**
 * Planner Mode (owner decision, 2026-11-15):
 *   - on: the map shows alliance colours (what the planner changes); the view it came from is
 *     remembered and Levels/Resources are greyed out until the planner is off, so the view
 *     buttons always match the map;
 *   - off: back to the view it came from. The plan is KEPT (saved on this device) until it is
 *     sent or "Discard" is pressed, so turning the planner off and on doesn't lose it;
 *   - Live / My plan compares the plan with the live map without leaving the planner.
 */
export function togglePlannerMode(active, svgRoot = null) {
  if (board) return; // the session's board is shown (hideBoard brings the plan back)
  const root = svgRoot || getSvgRoot();
  if (active && !isPlannerActive) viewBeforePlanner = currentColorMode;
  isPlannerActive = active;
  showingLive = false;
  allianceLook = false;

  // The tag box stays in the bar (greyed out until Planner Mode is on), so turning the
  // planner on or off doesn't shift the buttons around it (hidden meanwhile on phones)
  const overrideInput = document.getElementById('alliance-override');
  if (overrideInput) {
    overrideInput.disabled = !active;
    if (!active) overrideInput.value = '';
  }

  if (isPlannerActive) {
    // The plan: the live map with this device's saved changes on top
    // (draftState.territory_ownership is the plan of the map shown, whichever season)
    draftState = JSON.parse(JSON.stringify(mapState));
    draftState.territory_ownership = {
      ...liveOwnership(mapState),
      ...savedPlan(),
    };
    currentColorMode = ALLIANCE_VIEWS.includes(currentColorMode) ? currentColorMode : 'alliance';
  } else {
    draftState = null;
    currentColorMode = viewBeforePlanner || 'level';
    viewBeforePlanner = null;
  }
  try {
    // '0', not removed: no mark at all means a plan saved by the old version (see below)
    localStorage.setItem(plannerOnKey(), active ? '1' : '0');
  } catch (e) {}

  if (root) setMapColorMode(currentColorMode, root);
  syncPlannerControls();
  updateProposalUI();
}

/**
 * The Planner Mode button, turning it on: what to start from (owner, 2026-12-30) - this
 * device's plan when it has one, the live map, or a clean map (every territory unclaimed).
 * The last two replace the plan kept on this device, so with one there they ask first; No goes
 * back to the choice. Only the button asks: a reload or a shared plan link opens as it was.
 */
let choosingStart = false;
export async function openPlanner(svgRoot = null) {
  if (choosingStart || board || isPlannerActive) return;
  choosingStart = true;
  try {
    for (;;) {
      const season = mapSeason();
      // Without the live map (offline, first visit) what the plan changes can't be counted:
      // any plan kept here counts, so it's never replaced unasked
      const mine = planChangeCount() || (mapState.alliances ? 0 : Object.keys(savedPlan()).length);
      const from = await window.siteDialog.choose('', {
        title: tm('start_title'),
        choices: [
          ...(mine
            ? [
                {
                  value: 'plan',
                  label: tm('show_plan'),
                  hint: window.tn('map_planner.start_plan_hint', mine),
                },
              ]
            : []),
          { value: 'live', label: tm('start_live'), hint: tm('start_live_hint') },
          { value: 'clean', label: tm('start_clean'), hint: tm('start_clean_hint') },
        ],
      });
      if (!from) return;
      if (from !== 'plan' && mine) {
        const yes = await window.siteDialog.confirm(window.tn('map_planner.start_replace', mine), {
          ok: tm('start_replace_ok'),
          danger: true,
        });
        if (!yes) continue;
      }
      // Meanwhile a session's board opened, or the map moved to the other season's: its plan
      // isn't the one asked about
      if (board) return;
      if (mapSeason() !== season) continue;
      if (from !== 'plan') {
        try {
          if (from === 'live') localStorage.removeItem(draftKey());
          else {
            const clean = Object.fromEntries(cities.map((c) => [c.id, { owner: 'Unclaimed' }]));
            localStorage.setItem(draftKey(), JSON.stringify(clean));
          }
        } catch (e) {}
      }
      togglePlannerMode(true, svgRoot || getSvgRoot());
      return;
    }
  } finally {
    choosingStart = false;
  }
}

/** Live / My plan, inside Planner Mode. */
export function showLiveMap(live, svgRoot = null) {
  if (!isPlannerActive) return;
  showingLive = Boolean(live);
  // Leaving the alliance plan: this device's plan again
  if (allianceLook) {
    allianceLook = false;
    planFromSaved();
  }
  const root = svgRoot || getSvgRoot();
  if (root) setMapColorMode(currentColorMode, root);
  syncPlannerControls();
  updateProposalUI();
}

/**
 * During a session: the board, the live map, this device's plan or the alliance's (look only;
 * `ours` is the alliance plan's changes, { cityId: owner }).
 */
export function setBoardLook(look, svgRoot = null, ours = null) {
  if (!board || !['board', 'live', 'mine', 'ours'].includes(look)) return;
  if (look === 'ours' && !ours) return;
  boardLook = look;
  showingLive = look === 'live';
  if (look === 'mine') lookOwners = { ...liveOwnership(mapState), ...savedPlan() };
  else if (look === 'ours') {
    const plan = {};
    for (const [id, owner] of Object.entries(ours)) if (getCityById(id)) plan[id] = { owner };
    lookOwners = { ...liveOwnership(mapState), ...plan };
  } else lookOwners = null;
  const root = svgRoot || getSvgRoot();
  if (root) setMapColorMode(currentColorMode, root);
  syncPlannerControls();
  if (heldSquare) holdSquare(heldSquare);
  document.dispatchEvent(new CustomEvent('map:board-look', { detail: { look } }));
}

export const boardLooking = () => (board ? boardLook : null);

/** Throws the plan away (after asking), staying in Planner Mode. */
export async function discardPlan(svgRoot = null) {
  if (board) return;
  const count = planChangeCount();
  if (!count) return;
  if (
    !(await window.siteDialog.confirm(tm('discard_confirm', { n: count }), {
      ok: tm('discard_ok'),
      danger: true,
    }))
  ) {
    return;
  }
  try {
    localStorage.removeItem(draftKey());
  } catch (e) {}
  if (isPlannerActive) {
    draftState = JSON.parse(JSON.stringify(mapState));
    draftState.territory_ownership = { ...liveOwnership(mapState) };
  }
  showingLive = false;
  const root = svgRoot || getSvgRoot();
  if (root) setMapColorMode(currentColorMode, root);
  syncPlannerControls();
  updateProposalUI();
}

/** The view buttons, the planner button and the Live / My plan / Discard controls. */
export function syncPlannerControls() {
  const views = {
    level: 'btn-mode-level',
    alliance: 'btn-mode-alliance',
    resource: 'btn-mode-resource',
    kind: 'btn-mode-kind',
  };
  for (const [mode, id] of Object.entries(views)) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.classList.toggle('active', currentColorMode === mode);
    btn.setAttribute('aria-pressed', currentColorMode === mode ? 'true' : 'false');
    // Planner Mode shows alliance colours only; a session's board can be seen in any view
    const locked = isPlannerActive && !board && !ALLIANCE_VIEWS.includes(mode);
    btn.disabled = locked;
    if (locked) btn.title = tm('view_locked');
    else btn.removeAttribute('title');
  }
  const resourceLegend = document.getElementById('resource-map-legend');
  if (resourceLegend) {
    const shown = currentColorMode === 'resource';
    resourceLegend.classList.toggle('hidden', !shown);
    resourceLegend.setAttribute('aria-hidden', shown ? 'false' : 'true');
  }
  const kindLegend = document.getElementById('kind-map-legend');
  if (kindLegend) {
    const shown = currentColorMode === 'kind';
    kindLegend.classList.toggle('hidden', !shown);
    kindLegend.setAttribute('aria-hidden', shown ? 'false' : 'true');
    kindLegend.querySelectorAll('[data-kind-show]').forEach((btn) => {
      const on = btn.dataset.kindShow === kindShow;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  const count = planChangeCount();
  const btnDraft =
    document.getElementById('btn-toggle-draft') || document.querySelector('.draft-btn');
  if (btnDraft) {
    btnDraft.setAttribute('aria-pressed', isPlannerActive ? 'true' : 'false');
    btnDraft.classList.toggle('active', isPlannerActive);
    // A plan is waiting while the planner is off: the button says so
    btnDraft.classList.toggle('has-plan', !isPlannerActive && count > 0);
    if (!isPlannerActive && count > 0) btnDraft.title = tm('plan_saved', { n: count });
    else btnDraft.removeAttribute('title');
  }
  syncSeasonButtons();
  const live = document.getElementById('btn-plan-live');
  const mine = document.getElementById('btn-plan-mine');
  const sessionBtn = document.getElementById('btn-plan-board');
  if (sessionBtn) sessionBtn.hidden = !board;
  // The alliance's own plan (js/map-alliance-plan.js): Season 2, an R4/R5, outside a session
  const allianceBtn = document.getElementById('btn-plan-alliance');
  // (in a session too: the alliance's saved plan, to compare before picking)
  const allianceShown = mapSeason() === 2 && isAllianceOfficer();
  if (allianceBtn) allianceBtn.hidden = !allianceShown;
  if (!allianceShown && allianceLook) {
    allianceLook = false;
    // The sign-in lapsed with the alliance's plan shown: back to this device's own plan,
    // so the next change isn't the alliance's plan saved as one's own (2026-12-24)
    if (isPlannerActive && !board) {
      planFromSaved();
      const root = getSvgRoot();
      if (root) setMapColorMode(currentColorMode, root);
    }
  }
  const inAlliance = isPlannerActive && allianceLook && !board;
  for (const [btn, on] of board
    ? [
        [sessionBtn, boardLook === 'board'],
        [live, boardLook === 'live'],
        [mine, boardLook === 'mine'],
        [allianceBtn, boardLook === 'ours'],
      ]
    : [
        [live, showingLive],
        [mine, !showingLive && !allianceLook],
        [allianceBtn, !showingLive && allianceLook],
      ]) {
    if (!btn) continue;
    btn.disabled = !isPlannerActive;
    btn.classList.toggle('active', isPlannerActive && on);
    btn.setAttribute('aria-pressed', isPlannerActive && on ? 'true' : 'false');
  }
  // Discard and Share are this device's plan's; the alliance plan has Save (and Undo) instead
  const discard = document.getElementById('btn-discard-plan');
  if (discard) {
    discard.hidden = inAlliance;
    discard.disabled = Boolean(board) || !isPlannerActive || count === 0;
  }
  const share = document.getElementById('btn-share-plan');
  if (share) {
    share.hidden = inAlliance;
    share.disabled = Boolean(board) || !isPlannerActive || count === 0;
  }
  const allianceTools = document.getElementById('alliance-plan-tools');
  if (allianceTools) allianceTools.hidden = !inAlliance;
  const overrideInput = document.getElementById('alliance-override');
  if (overrideInput)
    overrideInput.disabled =
      !isPlannerActive || showingLive || (board && (!board.canEdit || boardLook !== 'board'));
  // A session's board takes the planner's place: its own button and the season stay put
  if (btnDraft) btnDraft.disabled = Boolean(board);
  document
    .querySelectorAll('#map-container [data-season-pick]')
    .forEach((btn) => (btn.disabled = Boolean(board)));
  // js/map-alliance-plan.js keeps its Save / Undo and its line in step
  document.dispatchEvent(new CustomEvent('map:planner-sync'));
}

/** The owner in the plan (the live owner where the plan changes nothing). */
function plannedOwner(cityId) {
  const plan = board && lookOwners ? lookOwners : draftState?.territory_ownership;
  const draftData = plan?.[cityId];
  if (draftData) return typeof draftData === 'string' ? draftData : draftData.owner || 'Unclaimed';
  const city = getCityById(cityId);
  return city ? city.owner || 'Unclaimed' : 'Unclaimed';
}

/** The owner the map shows: the plan's in Planner Mode (unless comparing with Live). */
export function getCityOwner(cityId) {
  if (isPlannerActive && !showingLive) return plannedOwner(cityId);
  const city = getCityById(cityId);
  return city ? city.owner || 'Unclaimed' : 'Unclaimed';
}

export function setDraftTerritoryOwner(cityId, newOwnerTag, svgRoot = null) {
  if (!isPlannerActive || showingLive) return;
  const root = svgRoot || getSvgRoot();
  if (board) {
    // The session's board: shown at once, sent to everyone (js/map-session.js)
    if (!board.canEdit || boardLook !== 'board') return;
    const tag = newOwnerTag || 'Unclaimed';
    board.changes = { ...board.changes, [cityId]: tag };
    draftState.territory_ownership[cityId] = { owner: tag };
    board.assign(cityId, tag);
    if (root) setMapColorMode(currentColorMode, root);
    syncPlannerControls();
    return;
  }

  // (a sign-in that lapsed with the alliance's plan shown: the device's own plan first, so
  // this change goes into it)
  syncPlannerControls();
  if (!draftState) draftState = JSON.parse(JSON.stringify(mapState));
  if (!draftState.territory_ownership) draftState.territory_ownership = {};

  draftState.territory_ownership[cityId] = { owner: newOwnerTag || 'Unclaimed' };

  // Only the plan's own changes are kept, as Share and the alliance plan keep them
  // (2026-12-24: the whole map as it stood was kept, so a territory that changed hands on
  // the live map afterwards was shown as it had been, counted as a change of the plan, and
  // sent back the old way with Submit Plan)
  try {
    localStorage.setItem(
      draftKey(),
      JSON.stringify(Object.fromEntries(planChanges().map(([id, owner]) => [id, { owner }]))),
    );
  } catch (e) {}

  if (root) {
    setMapColorMode(currentColorMode, root);
  }
  syncPlannerControls();
  updateProposalUI();
}

export function promptTerritoryAssignment(cityId, svgRoot = null) {
  if (board) {
    // An alliance's pick (js/map-session.js), else the Steward's change below; others watch
    if (board.tap?.(cityId)) return;
    if (!board.canEdit || boardLook !== 'board') return;
  }
  const root = svgRoot || getSvgRoot();

  const overrideInput = document.getElementById('alliance-override');
  if (overrideInput && overrideInput.value.trim() !== '') {
    let customOwner = overrideInput.value.trim();

    // The alliance meant (findTag: RâvN isn't RÂVN); a new tag is kept as typed. One that
    // could mean two alliances (ravn: RâvN or RÂVN) assigns nothing: type it exactly.
    const unsure = ambiguousTags(Object.keys(alliances), customOwner);
    if (unsure.length) {
      // Under the box it was typed in
      window.siteFieldError(
        overrideInput,
        tm('tag_ambiguous', { tag: customOwner, options: unsure.map((t) => `[${t}]`).join(', ') }),
      );
      return;
    }
    customOwner = findTag(Object.keys(alliances), customOwner) || customOwner;

    setDraftTerritoryOwner(cityId, customOwner, root);
    return;
  }

  const currentOwner = getCityOwner(cityId);
  const rankedTags = getRankedAllianceTags();

  const cycleList = ['Unclaimed', ...rankedTags];

  let currentIndex = cycleList.indexOf(currentOwner);
  if (currentIndex === -1) currentIndex = 0;

  const nextIndex = (currentIndex + 1) % cycleList.length;
  const newOwner = cycleList[nextIndex];

  setDraftTerritoryOwner(cityId, newOwner, root);
}

export function generateProposalPayload(authorName = 'Anonymous User') {
  if (!isPlannerActive || !draftState) return null;
  const changes = {};

  cities.forEach((city) => {
    const draftOwner = plannedOwner(city.id);
    const originalOwner = city.owner || 'Unclaimed';
    if (draftOwner !== originalOwner) {
      changes[city.id] = { from: originalOwner, to: draftOwner };
    }
  });

  return {
    type: 'map',
    submittedBy: authorName,
    timestamp: new Date().toISOString(),
    totalChanges: Object.keys(changes).length,
    changes: changes,
  };
}

export async function submitStrategyProposal() {
  // During a session, a Steward sends the session's board (step 5c): the board itself, not a
  // look at the live map or a plan
  if ((board && !board.canEdit) || !isPlannerActive || !draftState) return;
  const fromBoard = Boolean(board);
  if (fromBoard && boardLook !== 'board') setBoardLook('board');

  const payload = generateProposalPayload();
  if (!payload || payload.totalChanges === 0) {
    window.siteDialog.notice(tm('no_changes'), { tone: 'info' });
    return;
  }

  const root = getSvgRoot();
  const prevMode = currentColorMode;

  if (root) {
    setMapColorMode('level', root);
  }

  const mapImageData = await captureMapImage(root);

  if (root) {
    setMapColorMode(prevMode, root);
  }

  if (mapImageData) {
    payload.image = mapImageData;
  }

  const diffItems = Object.entries(payload.changes)
    .map(
      ([cityId, shift]) => `
    <div><strong>${esc(getCityById(cityId)?.name || cityId.replace(/_/g, ' '))}</strong>: <code>${esc(shift.from)}</code> ➔ <code>${esc(shift.to)}</code></div>
  `,
    )
    .join('');

  if (fromBoard) payload.notes = tm('board_proposal_note');
  submitProposalWithAuth({
    type: 'map',
    title: tm(mapSeason() === 2 ? 'proposal_title_s2' : 'proposal_title'),
    icon: 'map',
    payload: payload,
    diffSummaryHtml: `<div class="diff-list">${diffItems}</div>`,
    onSuccess: () => {
      // The session goes on; everyone in it sees that the board was sent (js/map-session.js)
      if (fromBoard) {
        board?.sent?.(payload.totalChanges);
        return;
      }
      try {
        localStorage.removeItem(draftKey());
      } catch (e) {}
      togglePlannerMode(false);
    },
  });
}

export function updateProposalUI(btnSubmit = null, badge = null) {
  const submitBtn =
    btnSubmit ||
    document.getElementById('btn-submit-proposal') ||
    document.querySelector('.submit-plan-btn');
  const badgeEl =
    badge ||
    document.getElementById('change-count-badge') ||
    document.querySelector('.draft-indicator');

  // Submit Plan and its count always stay in the bar, greyed out until there is something
  // to send, so nothing appears or shifts while planning (owner decision, 2026-11-13).
  // On phones they are hidden until Planner Mode is on (2026-12-27; 88-toolbars.css)
  let count = 0;
  if (isPlannerActive) {
    const payload = generateProposalPayload();
    count = payload ? payload.totalChanges : 0;
  }
  if (badgeEl) badgeEl.textContent = String(count);
  // In a session only a Steward sends (the board, as a proposal: step 5c)
  if (submitBtn) submitBtn.disabled = count === 0 || Boolean(board && !board.canEdit);

  if (isBuffDrawerOpen) renderBuffSummaryDrawer();
}

// ==========================================================================
// FULLSCREEN & CONTROLS
// ==========================================================================

export function toggleFullscreen(mapContainer = document.getElementById('map-container')) {
  if (!mapContainer) return;
  const btnFullscreen = document.getElementById('btn-toggle-fullscreen');
  const isNative = !!document.fullscreenElement;
  const isCSSFallback = mapContainer.classList.contains('is-fullscreen');
  const willBeActive = !(isNative || isCSSFallback);

  document.body.classList.toggle('map-fullscreen-active', willBeActive);

  if (willBeActive) {
    mapContainer.classList.add('is-fullscreen');
    syncFullscreenUI(true, btnFullscreen);
    if (mapContainer.requestFullscreen) mapContainer.requestFullscreen().catch(() => {});
  } else {
    mapContainer.classList.remove('is-fullscreen');
    syncFullscreenUI(false, btnFullscreen);
    if (document.fullscreenElement && document.exitFullscreen)
      document.exitFullscreen().catch(() => {});
  }
  // A planning session remembers someone leaving fullscreen (js/map-session.js)
  document.dispatchEvent(new CustomEvent('map:fullscreen', { detail: { on: willBeActive } }));
}

/** Whether the map is in fullscreen (the browser's, or the page's own when that's refused). */
export function mapFullscreen() {
  return Boolean(document.getElementById('map-container')?.classList.contains('is-fullscreen'));
}

export function syncFullscreenUI(isActive, btn = null) {
  if (!btn) btn = document.getElementById('btn-toggle-fullscreen');
  if (!btn) return;
  btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  const label = btn.querySelector('.fullscreen-label');
  if (label) label.textContent = tm(isActive ? 'exit' : 'fullscreen');
}

export function bindMapControls(svgRoot = null) {
  const btnLevel = document.getElementById('btn-mode-level');
  const btnAlliance = document.getElementById('btn-mode-alliance');
  const btnResource = document.getElementById('btn-mode-resource');
  const btnKind = document.getElementById('btn-mode-kind');
  const btnDraft =
    document.getElementById('btn-toggle-draft') || document.querySelector('.draft-btn');
  const btnSubmit =
    document.getElementById('btn-submit-proposal') || document.querySelector('.submit-plan-btn');
  const btnBuffs = document.getElementById('btn-toggle-buffs');
  const btnCloseBuffs = document.getElementById('btn-close-buffs');
  const allianceInput = document.getElementById('alliance-override');
  const mapContainer = document.getElementById('map-container');
  const btnFullscreen = document.getElementById('btn-toggle-fullscreen');

  // The view buttons (greyed out in Planner Mode except Alliances: syncPlannerControls)
  for (const [btn, mode] of [
    [btnLevel, 'level'],
    [btnAlliance, 'alliance'],
    [btnResource, 'resource'],
    [btnKind, 'kind'],
  ]) {
    if (!btn || btn.dataset.bound) continue;
    btn.dataset.bound = 'true';
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      setMapColorMode(mode, svgRoot || getSvgRoot());
      if (board) boardView = mode;
      syncPlannerControls();
    });
  }

  // Cities & strongholds: its legend picks what's shown
  document.querySelectorAll('#kind-map-legend [data-kind-show]').forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = 'true';
    btn.addEventListener('click', () => {
      kindShow = KIND_SHOWS.includes(btn.dataset.kindShow) ? btn.dataset.kindShow : 'both';
      try {
        localStorage.setItem(KIND_SHOW_KEY, kindShow);
      } catch (e) {}
      setMapColorMode('kind', svgRoot || getSvgRoot());
      syncPlannerControls();
    });
  });

  const btnLive = document.getElementById('btn-plan-live');
  const btnMine = document.getElementById('btn-plan-mine');
  const btnDiscard = document.getElementById('btn-discard-plan');
  for (const [btn, live] of [
    [btnLive, true],
    [btnMine, false],
  ]) {
    if (!btn || btn.dataset.bound) continue;
    btn.dataset.bound = 'true';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (board) setBoardLook(live ? 'live' : 'mine', svgRoot || getSvgRoot());
      else showLiveMap(live, svgRoot || getSvgRoot());
    });
  }
  const btnBoard = document.getElementById('btn-plan-board');
  if (btnBoard && !btnBoard.dataset.bound) {
    btnBoard.dataset.bound = 'true';
    btnBoard.addEventListener('click', (e) => {
      e.preventDefault();
      setBoardLook('board', svgRoot || getSvgRoot());
    });
  }
  const btnShare = document.getElementById('btn-share-plan');
  if (btnShare && !btnShare.dataset.bound) {
    btnShare.dataset.bound = 'true';
    btnShare.addEventListener('click', (e) => {
      e.preventDefault();
      sharePlan();
    });
  }
  if (btnDiscard && !btnDiscard.dataset.bound) {
    btnDiscard.dataset.bound = 'true';
    btnDiscard.addEventListener('click', (e) => {
      e.preventDefault();
      discardPlan(svgRoot || getSvgRoot());
    });
  }

  if (btnDraft && !btnDraft.dataset.bound) {
    btnDraft.dataset.bound = 'true';
    btnDraft.addEventListener('click', (e) => {
      e.preventDefault();
      if (isPlannerActive) togglePlannerMode(false, svgRoot || getSvgRoot());
      else openPlanner(svgRoot);
    });
  }

  if (btnSubmit && !btnSubmit.dataset.bound) {
    btnSubmit.dataset.bound = 'true';
    btnSubmit.addEventListener('click', (e) => {
      e.preventDefault();
      submitStrategyProposal();
    });
  }

  if (btnBuffs && !btnBuffs.dataset.bound) {
    btnBuffs.dataset.bound = 'true';
    btnBuffs.addEventListener('click', (e) => {
      e.preventDefault();
      toggleBuffSummaryDrawer();
    });
  }

  if (btnCloseBuffs && !btnCloseBuffs.dataset.bound) {
    btnCloseBuffs.dataset.bound = 'true';
    btnCloseBuffs.addEventListener('click', (e) => {
      e.preventDefault();
      toggleBuffSummaryDrawer(false);
    });
  }

  if (allianceInput && !allianceInput.dataset.bound) {
    allianceInput.dataset.bound = 'true';
    allianceInput.addEventListener('input', () => {
      if (isBuffDrawerOpen) renderBuffSummaryDrawer();
    });
  }

  // Season 1 / Season 2 (owner, 2026-12-13)
  document.querySelectorAll('#map-container [data-season-pick]').forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = 'true';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      switchSeason(btn.dataset.seasonPick);
    });
  });

  if (btnFullscreen && mapContainer && !btnFullscreen.dataset.bound) {
    btnFullscreen.dataset.bound = 'true';
    btnFullscreen.addEventListener('click', (e) => {
      e.preventDefault();
      toggleFullscreen(mapContainer);
    });

    if (!document.documentElement.dataset.fullscreenBound) {
      document.documentElement.dataset.fullscreenBound = 'true';
      // Bound once for the whole visit, so it looks the map up each time: after moving
      // between pages the map is a new element (owner, 2026-11-20: leaving fullscreen with
      // the back button or by switching apps cleared the first page's map, not the one on
      // screen, which stayed half-fullscreen and collapsed)
      document.addEventListener('fullscreenchange', () => {
        const isNativeActive = !!document.fullscreenElement;
        const current = document.getElementById('map-container');
        if (isNativeActive) {
          current?.classList.add('is-fullscreen');
          document.body.classList.add('map-fullscreen-active');
        } else {
          current?.classList.remove('is-fullscreen');
          document.body.classList.remove('map-fullscreen-active');
        }
        syncFullscreenUI(isNativeActive);
        document.dispatchEvent(
          new CustomEvent('map:fullscreen', { detail: { on: isNativeActive } }),
        );
      });
      // A page kept for the back button is never kept in fullscreen
      document.addEventListener('turbo:before-cache', () => {
        document.getElementById('map-container')?.classList.remove('is-fullscreen');
        document.body.classList.remove('map-fullscreen-active');
        syncFullscreenUI(false);
      });
    }
  }
}

// ==========================================================================
// GEOMETRY & RENDERING
// ==========================================================================

function getVisualCenter(pathEl) {
  try {
    const totalLength = pathEl.getTotalLength();
    if (!totalLength) throw new Error('Zero length path');
    const samples = 32;
    let sumX = 0,
      sumY = 0;
    for (let i = 0; i < samples; i++) {
      const pt = pathEl.getPointAtLength((i / samples) * totalLength);
      sumX += pt.x;
      sumY += pt.y;
    }
    return { x: sumX / samples, y: sumY / samples };
  } catch (e) {
    const bbox = pathEl.getBBox();
    return { x: bbox.x + bbox.width / 2, y: bbox.y + bbox.height / 2 };
  }
}

export function extractCitiesFromSvg(svgRoot) {
  if (!svgRoot) return [];
  const catalog = (typeof window !== 'undefined' && window.CITY_CATALOG) || {};
  const extractedCities = [];

  Object.entries(COLOR_TO_LEVEL_MAP).forEach(([colorLabel, assignedLevel]) => {
    const colorGroup =
      svgRoot.querySelector(`g[inkscape\\:label="${colorLabel}"]`) ||
      svgRoot.querySelector(`g[label="${colorLabel}"]`) ||
      svgRoot.querySelector(`g[data-label="${colorLabel}"]`) ||
      svgRoot.querySelector(`g#${colorLabel}`) ||
      svgRoot.querySelector(`g.${colorLabel}`);

    if (!colorGroup) return;

    const children = Array.from(colorGroup.children);
    children.forEach((el, index) => {
      const elementId = el.id || el.getAttribute('inkscape:label');
      const uniqueId = elementId || `${colorLabel}_city_${index + 1}`;
      const catalogEntry = catalog[uniqueId] || {};
      const cityName =
        catalogEntry.name || el.getAttribute('inkscape:label') || uniqueId.replace(/_/g, ' ');
      const cityLevel = catalogEntry.level !== undefined ? catalogEntry.level : assignedLevel;
      const cityGroup = catalogEntry.group || colorLabel;
      const cityBuff = catalogEntry.buff || '';

      if (!el.id) el.id = uniqueId;
      el.style.fill = LEVEL_COLORS[cityGroup] || LEVEL_COLORS[colorLabel];
      if (!extractedCities.some((c) => c.id === uniqueId)) {
        extractedCities.push({
          id: uniqueId,
          name: cityName,
          type: catalogEntry.type || '', // Season 2: the building (its name is the building and square)
          level: cityLevel,
          group: cityGroup,
          buff: cityBuff,
          buff_type: catalogEntry.buff_type || '',
          resource: catalogEntry.resource || '',
          buff_val: catalogEntry.buff_val || '',
          // Season 2: the square's column and row (Cities & strongholds' wider labels)
          col: catalogEntry.col || 0,
          row: catalogEntry.row || 0,
          owner: 'Unclaimed',
          status: null,
        });
      }
    });
  });

  if (extractedCities.length === 0) {
    const layer = svgRoot.querySelector('#layer1') || svgRoot;
    const shapes = layer.querySelectorAll('[id]');
    shapes.forEach((el) => {
      const id = el.id;
      if (
        !id ||
        id === 'layer1' ||
        id.startsWith('defs') ||
        id.includes('label') ||
        id === 'territory-labels'
      )
        return;
      if (
        el.parentElement &&
        el.parentElement.id &&
        el.parentElement.id !== 'layer1' &&
        el.parentElement !== svgRoot
      )
        return;

      let group = 'green';
      for (const [col] of Object.entries(COLOR_TO_LEVEL_MAP)) {
        if (el.classList.contains(col) || el.getAttribute('fill') === LEVEL_COLORS[col]) {
          group = col;
          break;
        }
      }
      const catalogEntry = catalog[id] || {};
      extractedCities.push({
        id: id,
        name: catalogEntry.name || el.getAttribute('inkscape:label') || id.replace(/_/g, ' '),
        type: catalogEntry.type || '', // Season 2: the building (its name is the building and square)
        level:
          catalogEntry.level !== undefined ? catalogEntry.level : COLOR_TO_LEVEL_MAP[group] || 1,
        group: catalogEntry.group || group,
        buff: catalogEntry.buff || '',
        buff_type: catalogEntry.buff_type || '',
        resource: catalogEntry.resource || '',
        buff_val: catalogEntry.buff_val || '',
        owner: 'Unclaimed',
        status: null,
      });
    });
  }
  return extractedCities;
}

export function setMapColorMode(mode, svgRoot) {
  const root = svgRoot || getSvgRoot();
  if (!root) return;
  // Cities & strongholds is Season 2's (Season 1 has no strongholds): Alliances there
  if (mode === 'kind' && mapSeason() !== 2) mode = 'alliance';
  currentColorMode = mode;

  root.classList.toggle('mode-alliance', mode === 'alliance');
  root.classList.toggle('mode-resource', mode === 'resource');
  root.classList.toggle('mode-kind', mode === 'kind');

  injectResourcePatterns(root);

  cities.forEach((city) => {
    const el = root.getElementById(city.id);
    if (!el) return;
    const ownerTag = getCityOwner(city.id);

    let targetFill = '';
    let targetStroke = '';

    if (mode === 'alliance') {
      targetFill = getAllianceColor(ownerTag);
      targetStroke = targetFill;
    } else if (mode === 'kind') {
      // Strongholds are dark with a frame in the owner's colour (drawKindFrames)
      // Strongholds get stripes over the colour (drawKindFrames)
      targetFill = kindHidden(city) ? HIDDEN_FILL : getAllianceColor(ownerTag);
      targetStroke = '';
    } else if (mode === 'resource') {
      const profile = getCityResourceProfile(city);
      targetFill = profile.fill;
      targetStroke = profile.type === 'special' ? '#ffffff' : 'rgba(0, 0, 0, 0.6)';
    } else {
      targetFill = LEVEL_COLORS[city.group] || '#25bb00';
      targetStroke = '';
    }

    if (el.tagName.toLowerCase() === 'g') {
      const shapes = el.querySelectorAll('path, polygon, rect, circle');
      shapes.forEach((s) => {
        s.style.fill = targetFill;
        s.style.stroke = targetStroke;
      });
    } else {
      el.style.fill = targetFill;
      el.style.stroke = targetStroke;
    }
  });

  drawKindFrames(root);
  renderTerritoryLabels(root);
}

/**
 * Cities & strongholds: each stronghold covered with faint dark stripes over its owner's colour
 * (owner, 2026-12-20: stripes rather than frames), so the kinds differ unowned too.
 */
function drawKindFrames(root) {
  let group = root.querySelector('#kind-frames');
  if (currentColorMode !== 'kind') {
    group?.remove();
    return;
  }
  if (!root.querySelector('#kind-stripes')) {
    let defs = root.querySelector('defs');
    if (!defs) defs = root.insertBefore(document.createElementNS(SVG_NS, 'defs'), root.firstChild);
    defs.insertAdjacentHTML(
      'beforeend',
      `<pattern id="kind-stripes" patternUnits="userSpaceOnUse" width="14" height="14" patternTransform="rotate(45)"><rect width="5" height="14" fill="#000" fill-opacity="0.3"/></pattern>`,
    );
  }
  if (!group) {
    group = document.createElementNS(SVG_NS, 'g');
    group.setAttribute('id', 'kind-frames');
    group.style.pointerEvents = 'none';
    const labels = root.querySelector('#territory-labels');
    if (labels && labels.parentNode === root) root.insertBefore(group, labels);
    else root.appendChild(group);
  }
  group.innerHTML = '';
  for (const city of cities) {
    if (cityKind(city) !== 'stronghold' || kindHidden(city)) continue;
    const el = root.getElementById(city.id);
    if (!el) continue;
    try {
      const box = el.getBBox();
      const rect = document.createElementNS(SVG_NS, 'rect');
      for (const [k, v] of Object.entries({
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
      }))
        rect.setAttribute(k, v);
      rect.setAttribute('class', 'kind-stripe');
      rect.setAttribute('fill', 'url(#kind-stripes)');
      group.appendChild(rect);
    } catch (e) {}
  }
}

/**
 * Cities & strongholds with one kind shown: how wide a name may run (in its square's widths)
 * and how far it moves sideways, by the empty (greyed-out) squares beside it: 0.68 of its own
 * square, plus 0.41 into each empty neighbour, moved toward the empty side (the map's edge
 * isn't empty, so names there grow inward).
 */
function kindLabelRoom(city) {
  if (currentColorMode !== 'kind' || kindShow === 'both' || !city.col || !city.row)
    return { room: 0.68, shift: 0 };
  const empty = (col) => {
    const c = cities.find((x) => x.col === col && x.row === city.row);
    return Boolean(c) && kindHidden(c);
  };
  const left = empty(city.col - 1) ? 0.41 : 0;
  const right = empty(city.col + 1) ? 0.41 : 0;
  return { room: 0.68 + left + right, shift: (right - left) / 2 };
}

export function renderTerritoryLabels(svgRoot) {
  const root = svgRoot || getSvgRoot();
  if (!root) return;

  let labelGroup = root.querySelector('#territory-labels');
  if (!labelGroup) {
    labelGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    labelGroup.setAttribute('id', 'territory-labels');
    labelGroup.style.pointerEvents = 'none';
    root.appendChild(labelGroup);
  }
  labelGroup.innerHTML = '';

  cities.forEach((city) => {
    const ownerTag = String(getCityOwner(city.id));
    if (!ownerTag || ownerTag === 'Unclaimed') return;
    if (currentColorMode === 'kind' && kindHidden(city)) return;

    const pathEl = root.getElementById(city.id);
    if (!pathEl) return;

    try {
      const center = getVisualCenter(pathEl);
      const bbox = pathEl.getBBox();
      if (bbox.width === 0 || bbox.height === 0) return;

      const override = LABEL_OVERRIDES[city.id] || {};
      const room = kindLabelRoom(city);
      const finalX = center.x + (override.offsetX || 0) + room.shift * bbox.width;
      const finalY = center.y + (override.offsetY || 0);

      const maxAllowedWidth = bbox.width * room.room;
      const maxAllowedHeight = bbox.height * 0.55;
      const maxFontSizeByWidth = maxAllowedWidth / (ownerTag.length * 0.65);
      let fontSize = Math.max(10, Math.min(46, maxFontSizeByWidth, maxAllowedHeight));
      if (override.scale) fontSize *= override.scale;

      const wrapperGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      wrapperGroup.setAttribute('class', 'label-wrapper');
      if (override.rotate)
        wrapperGroup.setAttribute('transform', `rotate(${override.rotate}, ${finalX}, ${finalY})`);

      const textEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      textEl.setAttribute('x', finalX);
      textEl.setAttribute('y', finalY);
      textEl.setAttribute('dy', '0.35em');
      textEl.style.transform = 'translateZ(0)';
      textEl.style.textAnchor = 'middle';
      textEl.style.fontSize = `${fontSize.toFixed(1)}px`;
      textEl.setAttribute('class', 'territory-label');
      textEl.setAttribute('data-owner', ownerTag);
      textEl.textContent = ownerTag;

      if (currentColorMode === 'alliance' || currentColorMode === 'kind') {
        textEl.style.fill = '#ffffff';
        textEl.style.stroke = '#000000';
      } else if (currentColorMode === 'resource') {
        textEl.style.fill = '#ffffff';
        textEl.style.stroke = '#000000';
      } else {
        const allianceColor = getAllianceColor(ownerTag);
        textEl.style.fill =
          allianceColor && allianceColor !== COLOR_FALLBACKS.unclaimed ? allianceColor : '#ffffff';
        textEl.style.stroke = '#000000';
      }

      wrapperGroup.appendChild(textEl);
      labelGroup.appendChild(wrapperGroup);
    } catch (e) {}
  });
}

// ==========================================================================
// TOP-LEVEL OVERLAY HIGHLIGHTING
// ==========================================================================

function getHighlightOverlay(svgRoot) {
  let overlay = svgRoot.querySelector('#highlight-overlay');
  if (!overlay) {
    overlay = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    overlay.setAttribute('id', 'highlight-overlay');
    overlay.style.pointerEvents = 'none';

    const labelGroup = svgRoot.querySelector('#territory-labels');
    if (labelGroup && labelGroup.parentNode === svgRoot) {
      svgRoot.insertBefore(overlay, labelGroup);
    } else {
      svgRoot.appendChild(overlay);
    }
  }
  return overlay;
}

export function setHighlightedTerritory(cityId, svgRoot = null) {
  const root = svgRoot || getSvgRoot();
  if (!root) return;

  const overlay = getHighlightOverlay(root);

  if (!cityId) {
    overlay.innerHTML = '';
    return;
  }

  const targetEl = root.getElementById(cityId);
  if (!targetEl) {
    overlay.innerHTML = '';
    return;
  }

  overlay.innerHTML = '';

  const clone = targetEl.cloneNode(true);
  clone.removeAttribute('id');

  const computedStyle = window.getComputedStyle(targetEl);
  const activeFill = targetEl.style.fill || computedStyle.fill || '#1a1512';

  const subShapes = clone.querySelectorAll
    ? clone.querySelectorAll('path, polygon, rect, circle')
    : [];
  const targets = subShapes.length > 0 ? Array.from(subShapes) : [clone];

  targets.forEach((shape) => {
    shape.removeAttribute('id');
    shape.style.fill = activeFill;
    shape.style.stroke = 'rgba(var(--active-theme-vivid, 255, 255, 255), 1)';
    shape.style.strokeWidth = '3px';
    shape.style.paintOrder = 'stroke fill';
    shape.style.vectorEffect = 'non-scaling-stroke';
    shape.style.filter =
      'drop-shadow(0 0 4px rgba(var(--active-theme), 1)) drop-shadow(0 0 10px rgba(var(--active-theme), 0.8)) brightness(1.25)';
    shape.style.pointerEvents = 'none';
  });

  overlay.appendChild(clone);
}

export function bringTerritoryToFront(el, svgRoot = null) {
  if (!el || !el.id) return;
  setHighlightedTerritory(el.id, svgRoot);
}

export function enableMapHighlighting(svgRoot = null) {
  const root = svgRoot || getSvgRoot();
  if (!root) return;

  const card = document.getElementById('territory-info-card');
  const cityNameEl = document.getElementById('city-name');
  const cityLevelEl = document.getElementById('city-level-badge');
  const cityOwnerEl = document.getElementById('city-owner');
  const cityBuffEl = document.getElementById('city-buff');

  function updateInfoCard(cityData) {
    if (!card) return;
    if (!cityData) {
      card.classList.add('idle');
      card.classList.remove('is-held');
      if (cityNameEl) cityNameEl.textContent = tm('tap_or_hover');
      if (cityLevelEl) cityLevelEl.textContent = tm('level_unknown');
      if (cityOwnerEl) cityOwnerEl.textContent = tm('unclaimed');
      if (cityBuffEl) cityBuffEl.textContent = tm('none');
      return;
    }
    card.classList.remove('idle');
    if (cityNameEl) cityNameEl.textContent = cityData.name || cityData.id;
    if (cityLevelEl)
      cityLevelEl.textContent =
        typeof cityData.level === 'number' ? tm('level', { n: cityData.level }) : cityData.level;
    if (cityOwnerEl) {
      const ownerTag = getCityOwner(cityData.id);
      const alliance = alliances[ownerTag];
      cityOwnerEl.textContent = alliance ? `${alliance.name} [${ownerTag}]` : ownerTag;
    }
    if (cityBuffEl) {
      const buffVal =
        cityData.buff && String(cityData.buff).trim() !== ''
          ? String(cityData.buff).trim()
          : tm('no_active_buff');
      cityBuffEl.textContent = buffVal;
    }
    card.classList.toggle('is-held', cityData.id === heldSquare);
  }
  showCard = (cityData) => {
    if (!cityData) card?.classList.remove('is-held');
    updateInfoCard(cityData);
  };

  const elements = root.querySelectorAll('path, rect, circle, polygon');
  elements.forEach((el) => {
    if (el.closest('#territory-labels') || el.closest('#highlight-overlay') || el.closest('defs'))
      return;

    if (el.dataset.bound) return;
    el.dataset.bound = 'true';

    el.style.cursor = 'pointer';

    const getTargetCity = (e) => {
      let current = e.target;
      while (current && current !== root && current !== document.body) {
        if (
          current.id &&
          current.id !== 'layer1' &&
          current.id !== 'territory-labels' &&
          current.id !== 'highlight-overlay'
        ) {
          const city = getCityById(current.id);
          if (city) return city;
        }
        const label = current.getAttribute && current.getAttribute('inkscape:label');
        if (label) {
          const city = cities.find((c) => c.name === label || c.id === label);
          if (city) return city;
        }
        current = current.parentElement;
      }
      return null;
    };

    // No territory hover while the map is being dragged (js/map-zoom.js: it made the map
    // flicker) or while "My members" is on (js/map-members.js: only the markers respond)
    const territoriesIdle = () =>
      root.classList.contains('is-panning') || root.classList.contains('members-on');

    el.addEventListener('mouseenter', (e) => {
      if (territoriesIdle()) return;
      const city = getTargetCity(e);
      const cityId = city ? city.id : el.id || e.target.id;

      setHighlightedTerritory(cityId, root);
      updateInfoCard(city);
    });

    el.addEventListener('mouseleave', () => {
      // Back to the chosen square during a session, else nothing
      const held = heldSquare ? getCityById(heldSquare) : null;
      setHighlightedTerritory(held ? heldSquare : null, root);
      updateInfoCard(held);
    });

    el.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (territoriesIdle()) return;
      const city = getTargetCity(e);
      const cityId = city ? city.id : el.id || e.target.id;

      // (in a session, a tap in any look shows the square in the card)
      if (((isPlannerActive && !showingLive) || board) && cityId) {
        promptTerritoryAssignment(cityId, root);
        if (cityId !== heldSquare) {
          setHighlightedTerritory(cityId, root);
          updateInfoCard(getCityById(cityId));
        }
      }
    });
  });
}

// ==========================================================================
// STATE MANAGEMENT & INITIALIZATION
// ==========================================================================

/**
 * After the map loads: back into Planner Mode if it was on when the page was left (its plan
 * comes back with it). A plan saved before 2026-11-15 has no "on" mark; it always meant the
 * planner was on. Returns true when the planner was turned on.
 */
export function checkAndRestoreMapDraft(svgRoot = null) {
  const root = svgRoot || getSvgRoot();
  takeSharedPlan(root);
  let on = null;
  try {
    on = localStorage.getItem(plannerOnKey());
  } catch (e) {}
  const hasPlan = Object.keys(savedPlan()).length > 0;
  if (on === '1' || (on === null && hasPlan)) {
    if (isPlannerActive) {
      // Already on (this visit): just lay the plan over the fresh live map
      isPlannerActive = false;
      const keep = viewBeforePlanner;
      const keepAlliance = allianceLook;
      togglePlannerMode(true, root);
      viewBeforePlanner = keep;
      if (keepAlliance) showAlliancePlan(null, root); // the alliance plan stays shown
    } else {
      togglePlannerMode(true, root);
      viewBeforePlanner = 'level';
    }
    return true;
  }
  syncPlannerControls();
  return false;
}

export function applyMapState(state, svgRoot = null, autoRender = true) {
  if (!state) return;
  mapState = state;

  // The live data is the only source (no built-in snapshot; offline, sw.js answers with
  // the last copy saved on this device).
  alliances = {};
  Object.entries(state.alliances || {}).forEach(([tag, data]) => {
    alliances[tag] = { ...data };
  });

  // Start every territory unclaimed, so an earlier copy's owners (the saved copy shown while
  // the fresh one loads) don't linger where the fresh data has none
  cities.forEach((city) => {
    city.owner = 'Unclaimed';
    city.status = null;
  });

  const ownership = liveOwnership(state);
  if (ownership) {
    Object.entries(ownership).forEach(([cityId, data]) => {
      const city = getCityById(cityId);
      if (city) {
        if (typeof data === 'string') {
          city.owner = data;
        } else if (typeof data === 'object' && data !== null) {
          city.owner = data.owner || 'Unclaimed';
          city.status = data.status || null;
        }
      }
    });
  }

  const root = svgRoot || getSvgRoot();

  if (root && autoRender) {
    setMapColorMode(currentColorMode, root);
  }

  if (isBuffDrawerOpen) renderBuffSummaryDrawer();
}

export function getCityById(id) {
  return cities.find((city) => city.id === id);
}

/** Where the live-data notice goes: above the map. */
function noticeAnchor(root) {
  return document.getElementById('map-container') || root;
}

// Counts the maps drawn in the box (switchSeason): a load for a map no longer shown changes nothing
let mapGeneration = 0;

export async function loadLiveMapState(svgRoot = null) {
  const root = svgRoot || getSvgRoot();
  const container = noticeAnchor(root);
  const generation = mapGeneration;
  let savedAt = null;
  let moveTo = null; // our server's map, when it isn't the one shown (followServerSeason)

  try {
    const fresh = Promise.all([
      fetch(`/api/state?scope=map&t=${Date.now()}`),
      fetch('/api/state?scope=colors'),
    ]);
    // Meanwhile, this device's last copy of the map, dimmed with "Updating…"
    savedAt = await showSavedWhileLoading('/api/state?scope=map', fresh, container, async (res) => {
      applyMapState(await res.json(), root, false);
      if (root) {
        setMapColorMode(currentColorMode, root);
        root.classList.add('map-loaded');
      }
    });
    const [stateRes, colorsRes] = await fresh;

    if (stateRes.ok) {
      const liveState = await stateRes.json();
      moveTo = followServerSeason(liveState.season);
      // Kept for next time (shown while the page loads), unless this is already an offline copy
      if (!offlineCopySavedAt(stateRes)) rememberLiveData('/api/state?scope=map', liveState);
      applyMapState(liveState, root, false);
      showLiveDataNotice(noticeAnchor(root), { savedAt: offlineCopySavedAt(stateRes) });
    } else {
      throw new Error(`Map State API returned HTTP ${stateRes.status}`);
    }

    if (colorsRes.ok) {
      const discordColors = await colorsRes.json();
      Object.entries(discordColors).forEach(([tag, hexColor]) => {
        if (!alliances[tag]) alliances[tag] = { name: tag };
        alliances[tag].color = hexColor;
      });
    }
  } catch (err) {
    console.warn('Could not fetch live map data:', err);
    // The saved copy, if one is showing, stays: say how old it is instead of "failed"
    showLiveDataNotice(noticeAnchor(root), savedAt ? { savedAt } : { failed: true });
  } finally {
    markUpdating(container, false);
    if (root) {
      // A session's board, else this device's plan, over the fresh live map
      const restored = board ? (showBoard(board), true) : checkAndRestoreMapDraft(root);
      if (!restored) {
        setMapColorMode(currentColorMode, root);
      }
      requestAnimationFrame(() => {
        root.classList.add('map-loaded');
      });
    }
    if (isBuffDrawerOpen) renderBuffSummaryDrawer();
    // Our server is on the other map: show that one (set up afresh, loads its own data)
    if (moveTo && !board && generation === mapGeneration) switchSeason(moveTo, { remember: false });
  }
}

/** The live map again, under a planning board that has just heard it changed. */
export async function refreshLiveMap() {
  const generation = mapGeneration;
  const res = await fetch(`/api/state?scope=map&t=${Date.now()}`);
  if (!res.ok) throw new Error(`Map State API returned HTTP ${res.status}`);
  const liveState = await res.json();
  if (generation !== mapGeneration) return; // the other season's map meanwhile: it loaded its own
  const before = alliances; // with Discord's colours (/api/state?scope=colors)
  applyMapState(liveState, getSvgRoot(), false);
  for (const [tag, a] of Object.entries(before)) {
    if (!alliances[tag]) alliances[tag] = a;
    else if (a.color) alliances[tag].color = a.color;
  }
  if (!offlineCopySavedAt(res)) rememberLiveData('/api/state?scope=map', liveState);
}

export function initializeMapData(svgRoot) {
  const root = svgRoot || getSvgRoot();
  if (!root) return cities;

  cities = extractCitiesFromSvg(root);

  renderTerritoryLabels(root);

  bindMapControls(root);
  enableMapHighlighting(root);

  loadLiveMapState(root);

  return cities;
}

// The map's controls bar on a narrower desktop window: when the planner part (tag box,
// Planner Mode, Submit) would wrap onto a second line, Buff Summary and Fullscreen drop to
// their icons (.is-compact) to make room. If even that doesn't keep it on one line, the
// names come back (the bar has two lines anyway). Measured rather than set by width, so a language
// whose words fit keeps the names. Phones have their own two-row layout
// (_css/style/88-toolbars.css).
let toolbarWatcher = null;
function fitMapToolbar(bar) {
  const left = bar.querySelector('.control-group.left');
  const right = bar.querySelector('.control-group.right');
  bar.classList.remove('is-compact');
  if (!left || !right || window.matchMedia('(max-width: 599px)').matches) return;
  const wraps = () => right.getBoundingClientRect().top > left.getBoundingClientRect().top + 4;
  if (!wraps()) return;
  bar.classList.add('is-compact');
  // Still two lines even with icons (a narrow window): then the names may as well stay
  if (wraps()) bar.classList.remove('is-compact');
}

function watchMapToolbar(container) {
  const bar = container.querySelector('.map-controls');
  if (!bar) return;
  toolbarWatcher?.disconnect();
  let lastWidth = 0;
  toolbarWatcher = new ResizeObserver(() => {
    const width = Math.round(bar.getBoundingClientRect().width);
    if (width === lastWidth) return; // only a change of window width calls for a new fit
    lastWidth = width;
    fitMapToolbar(bar);
  });
  toolbarWatcher.observe(bar);
  document.fonts?.ready.then(() => fitMapToolbar(bar));
}

/** The season switch shows the map being shown. */
function syncSeasonButtons() {
  const season = String(mapSeason());
  document.querySelectorAll('#map-container [data-season-pick]').forEach((btn) => {
    const on = btn.dataset.seasonPick === season;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

/**
 * Shows the other season's map, in place (no page load, so the Alliance page keeps its
 * scroll). The map's box is drawn afresh from the copy the page kept before anything ran
 * (_includes/map.html: window.MAP_PRISTINE, pickMapSeason) and set up again; the zoom and
 * "My members" set themselves up on 'map:restart'. The choice is remembered on the device.
 */
export function switchSeason(season, { remember = true } = {}) {
  const want = season === '2' || season === 2 ? '2' : '1';
  const old = document.getElementById('map-container');
  if (!old || !window.MAP_PRISTINE || !window.pickMapSeason || String(mapSeason()) === want) return;
  if (remember) {
    try {
      localStorage.setItem(SEASON_KEY, want);
      localStorage.setItem(SEASON_BASE_KEY, ourSeason());
    } catch (e) {}
    // An address's ?season= only chooses on arrival
    const url = new URL(location.href);
    if (url.searchParams.has('season')) {
      url.searchParams.delete('season');
      history.replaceState(history.state, '', url);
    }
  }
  // The map's box stays and only what's in it is drawn afresh: the box may be in fullscreen,
  // which a new box would leave (owner, 2026-12-13)
  mapGeneration += 1;
  old.innerHTML = window.MAP_PRISTINE;
  window.pickMapSeason(old, want);
  startedMaps.delete(old);
  // Planner Mode belongs to the map that was shown (its "on" mark stays on the device)
  isPlannerActive = false;
  showingLive = false;
  allianceLook = false;
  draftState = null;
  if (viewBeforePlanner) currentColorMode = viewBeforePlanner;
  viewBeforePlanner = null;
  if (isBuffDrawerOpen) isBuffDrawerOpen = false;
  openBuff = null;
  initMap();
  if (old.classList.contains('is-fullscreen')) syncFullscreenUI(true);
  document.dispatchEvent(new CustomEvent('map:restart'));
}

// initMap runs on every page's turbo:load. It sets up the map only where there is one, once
// per visit: each visit (also the back button's copy of the page) brings a fresh container.
const startedMaps = new WeakSet();
export function initMap() {
  const container = document.getElementById('map-container');
  if (!container || startedMaps.has(container)) return;
  startedMaps.add(container);
  // A fresh container can be Turbo's back-button copy of the page, which keeps the data-bound
  // marks of the controls wired up last time. Clear them so the controls are wired up again.
  container.querySelectorAll('[data-bound]').forEach((el) => el.removeAttribute('data-bound'));
  watchMapToolbar(container);
  const svgRoot = getSvgRoot();
  if (svgRoot) {
    initializeMapData(svgRoot);
  } else {
    bindMapControls();
  }
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initMap);
  } else {
    initMap();
  }
  // A footer link swaps only the page's main frame: Turbo then fires turbo:frame-render, and
  // on some routes not turbo:load (the tool stayed blank). Start on both, as js/main.js does;
  // the once-per-page guard makes the second call a no-op.
  document.addEventListener('turbo:load', initMap);
  document.addEventListener('turbo:frame-render', initMap);
}
