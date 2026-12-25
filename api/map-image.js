// api/map-image.js
// The territory map as a picture. Also hosts: ?card=, the calendar cards drawn for Discord
// (api/_calendar_cards.js). Map of every endpoint: docs/API-MAP.md.
import fs from 'fs';
import { Resvg } from '@resvg/resvg-js';
import rawSvg from './_map_svg.js';
import centroids from './_centroids.js';
import fontBase64 from './_font_data.js';
import rawCitiesData from './_cities_data.js';
import rawS2Svg from './_map_s2_svg.js';
import s2Squares from './_cities_s2_data.js';
import { readGist, gistJson } from './_gist.js';
import { SEASONS_FILE, seasonOf } from './_map_seasons.js';
import { SERVER } from './_server.js';
import { withUsage } from './_usage.js';

// Season 2's map (owner, 2026-12-13): ?season=2, or our server's map when not asked. Its
// squares' middles come from the picture itself (tools/season2-map/draw.mjs draws each as
// "M x y h w v h …"), so they never go out of step with it.
const S2_CENTERS = {};
for (const [, id, x, y, w, h] of String(rawS2Svg || '').matchAll(
  /<path id="(S2_[A-M]\d+)" d="M ([\d.]+) ([\d.]+) h ([\d.]+) v ([\d.]+)/g,
)) {
  S2_CENTERS[id] = { x: +x + +w / 2, y: +y + +h / 2, width: +w, height: +h };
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

const AUTO_ALLIANCE_PALETTE = [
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

const LEVEL_COLORS_BY_NUM = {
  1: '#25bb00', // Lv 1 Green
  2: '#cece00', // Lv 2 Yellow
  3: '#e68e00', // Lv 3 Orange
  4: '#a400af', // Lv 4 Purple
  5: '#003fad', // Lv 5 Blue
  6: '#8f0000', // Lv 6 Red
  7: '#b29a20', // Gold
  8: '#b29a20', // Capitol Gold
};

const RESOURCE_PALETTE = {
  grain: '#e07a12',
  timber: '#4a2411',
  herbs: '#059669',
  march: '#facc15',
  training: '#dc2626',
  research: '#7c3aed',
  building: '#ea580c',
  healing: '#ec4899', // Season 2
  gathering: '#0ea5e9', // Season 2: gathering speed for every resource
};

// Normalize city lookup catalog
const CITIES_MAP = {};
if (Array.isArray(rawCitiesData)) {
  rawCitiesData.forEach((c) => {
    if (c?.id) {
      CITIES_MAP[c.id] = c;
      CITIES_MAP[c.id.replace(/\s+/g, '_')] = c;
    }
  });
} else if (rawCitiesData && typeof rawCitiesData === 'object') {
  Object.entries(rawCitiesData).forEach(([k, v]) => {
    CITIES_MAP[k] = v;
    CITIES_MAP[k.replace(/\s+/g, '_')] = v;
  });
}

function getAllianceColor(tag, alliances = {}) {
  if (!tag || tag === 'Unclaimed') return '#2d3748';
  if (alliances[tag]?.color) return alliances[tag].color;

  const rankedTags = Object.entries(alliances)
    .filter(([_, data]) => data?.rank !== undefined && data.rank !== null && data.rank !== '')
    .sort(([_, a], [__, b]) => Number(a.rank) - Number(b.rank))
    .map(([t]) => t);

  const rankIdx = rankedTags.indexOf(tag);
  if (rankIdx !== -1) return AUTO_ALLIANCE_PALETTE[rankIdx % AUTO_ALLIANCE_PALETTE.length];

  const allTags = Object.keys(alliances);
  const tagIdx = allTags.indexOf(tag);
  if (tagIdx !== -1) return AUTO_ALLIANCE_PALETTE[tagIdx % AUTO_ALLIANCE_PALETTE.length];

  return '#718096';
}

function getCityLevelFill(cityId, city = {}) {
  if (cityId === 'Royal_Castle') return '#b29a20';
  const lvl = parseInt(city.level, 10);
  if (!isNaN(lvl) && LEVEL_COLORS_BY_NUM[lvl]) {
    return LEVEL_COLORS_BY_NUM[lvl];
  }
  const group = String(city.group || '').toLowerCase();
  const groupMap = {
    green: '#25bb00',
    yellow: '#cece00',
    orange: '#e68e00',
    purple: '#a400af',
    blue: '#003fad',
    red: '#8f0000',
    gold: '#b29a20',
  };
  return groupMap[group] || '#25bb00';
}

function getCityResourceFill(cityId, city = {}) {
  if (cityId === 'Royal_Castle' || city.level === 'Capitol') return RESOURCE_PALETTE.march;

  const buff = String(city.buff || '').toLowerCase();
  const buffType = String(city.buff_type || '').toLowerCase();
  const res = String(city.resource || '').toLowerCase();
  // Buffs that aren't one resource's, by their type (as js/map.js getCityResourceProfile)
  if (['march', 'training', 'research', 'building', 'healing'].includes(buffType))
    return RESOURCE_PALETTE[buffType];
  if (buffType === 'gathering' && !res) return RESOURCE_PALETTE.gathering;
  const combined = `${buff} ${buffType} ${res}`;

  // Special hubs without a buff type (Season 1's level 6 have theirs: above; Season 2's level
  // 6 Excavate Strongholds are resource output, so level alone no longer says it)
  if (combined.includes('research') || combined.includes('tech')) return RESOURCE_PALETTE.research;
  if (combined.includes('train')) return RESOURCE_PALETTE.training;
  if (combined.includes('construct') || combined.includes('build'))
    return RESOURCE_PALETTE.building;

  // Core 3 Resources (Grain, Timber, Herbs)
  let matchedRes = null;
  if (
    res.includes('grain') ||
    combined.includes('grain') ||
    combined.includes('wheat') ||
    combined.includes('food')
  ) {
    matchedRes = 'grain';
  } else if (
    res.includes('timber') ||
    combined.includes('timber') ||
    combined.includes('wood') ||
    combined.includes('lumber')
  ) {
    matchedRes = 'timber';
  } else if (res.includes('herb') || combined.includes('herb') || combined.includes('medicine')) {
    matchedRes = 'herbs';
  }

  if (!matchedRes) return '#2d3748';

  // Production uses the diagonal hatch pattern; Gathering uses solid color
  const isProduction =
    buffType === 'production' ||
    combined.includes('prod') ||
    combined.includes('output') ||
    combined.includes('yield') ||
    !combined.includes('gather');
  return isProduction ? `url(#pat-${matchedRes})` : RESOURCE_PALETTE[matchedRes];
}

/**
 * 100% XML-safe attribute modifier.
 * Preserves strict self-closing syntax (/>) and cleans up inline styles.
 */
function setTagFill(tagStr, fillColor) {
  if (!tagStr) return tagStr;

  const isSelfClosing = /\/>\s*$/.test(tagStr);
  let tag = tagStr.replace(/\s*\/?>\s*$/, '');

  // Strip existing standalone fill
  tag = tag.replace(/\s*\bfill=["'][^"']*["']/gi, '');

  // Update style attribute if present
  if (/\bstyle=["'][^"']*["']/i.test(tag)) {
    tag = tag.replace(/\bstyle=["']([^"']*)["']/i, (match, styleBody) => {
      let newStyle = styleBody.replace(/(?:^|;)\s*fill\s*:\s*[^;"]+/gi, '');
      newStyle = newStyle.replace(/^;+|;+$/g, '').trim();
      return newStyle ? `style="${newStyle};fill:${fillColor}"` : `style="fill:${fillColor}"`;
    });
  } else {
    tag += ` style="fill:${fillColor}"`;
  }

  // Set standalone fill attribute for maximum SVG engine compatibility
  tag += ` fill="${fillColor}"`;

  return isSelfClosing ? `${tag} />` : `${tag}>`;
}

function applyFillToTerritory(svg, cityId, fillColor) {
  const patterns = [
    cityId,
    cityId.replace(/_/g, ' '),
    cityId.replace(/_s_/g, "'s ").replace(/_/g, ' '),
    cityId.replace(/_s_/g, '&#39;s ').replace(/_/g, ' '),
    cityId.replace(/_s_/g, '&apos;s ').replace(/_/g, ' '),
  ];

  const escapeRegex = (s) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const idPattern = Array.from(new Set(patterns)).map(escapeRegex).join('|');

  // Case 1: Territory is a standalone shape (<path>, <polygon>, <rect>, <circle>)
  const leafRegex = new RegExp(
    `(<(?:path|polygon|rect|circle)\\b[^>]*?\\b(?:id|inkscape:label|label)=["'](?:${idPattern})["'][^>]*\\/?>)`,
    'i',
  );
  const leafMatch = svg.match(leafRegex);
  if (leafMatch) {
    const originalTag = leafMatch[1];
    const newTag = setTagFill(originalTag, fillColor);
    return svg.replace(originalTag, newTag);
  }

  // Case 2: Territory is a group (<g ...> ... </g>)
  const groupOpenRegex = new RegExp(
    `(<g\\b[^>]*?\\b(?:id|inkscape:label|label)=["'](?:${idPattern})["'][^>]*>)`,
    'i',
  );
  const groupMatch = svg.match(groupOpenRegex);
  if (groupMatch) {
    const openTag = groupMatch[1];
    const startIndex = svg.indexOf(openTag);
    if (startIndex !== -1) {
      let depth = 1;
      let currentIndex = startIndex + openTag.length;
      const tagRegex = /<\/?g\b[^>]*>/gi;
      tagRegex.lastIndex = currentIndex;

      let m;
      let endIndex = -1;
      while ((m = tagRegex.exec(svg)) !== null) {
        if (m[0].startsWith('</')) {
          depth--;
          if (depth === 0) {
            endIndex = m.index + m[0].length;
            break;
          }
        } else if (!m[0].endsWith('/>')) {
          depth++;
        }
      }

      if (endIndex !== -1) {
        const fullGroup = svg.substring(startIndex, endIndex);
        const updatedGroup = fullGroup.replace(
          /<(?:path|polygon|rect|circle|g)\b[^>]*\/?>/gi,
          (tag) => setTagFill(tag, fillColor),
        );
        return svg.substring(0, startIndex) + updatedGroup + svg.substring(endIndex);
      }
    }
  }

  return svg;
}

/** The map's owners and which map our server is on (both empty when the Gist can't be read). */
async function getLiveMapState() {
  if (!process.env.GIST_ID) return { mapState: null, seasons: {}, read: true };

  try {
    const gist = await readGist({ timeoutMs: 2000 });
    return {
      mapState: gistJson(gist, 'map-state.json'),
      seasons: gistJson(gist, SEASONS_FILE, {}),
      read: true,
    };
  } catch (err) {
    // render with defaults rather than fail the image (`read`: not one to keep, below)
    return { mapState: null, seasons: {}, read: false };
  }
}

// Stage font in /tmp
const FONT_PATH = '/tmp/DejaVuSans-Bold.ttf';
if (fontBase64 && fontBase64.length > 100 && !fs.existsSync(FONT_PATH)) {
  try {
    fs.writeFileSync(FONT_PATH, Buffer.from(fontBase64, 'base64'));
  } catch (err) {
    console.warn('Could not write font to /tmp:', err);
  }
}

async function handler(req, res) {
  // The cards /calendar shows in Discord (api/_calendar_cards.js) are drawn here too: the
  // site has one function left of its plan's 12, so pictures share this one. Loaded only
  // when asked for, so the map's own pictures don't load the card code (or sharp).
  if (req.query?.card) {
    const [{ serveCalendarCard }, { inLanguage }] = await Promise.all([
      import('./_calendar_cards.js'),
      import('./_messages.js'),
    ]);
    return inLanguage(req, () => serveCalendarCard(req, res));
  }
  try {
    const rawView = String(req.query.view || req.query.mode || 'level').toLowerCase();
    let view = 'level';
    if (rawView.startsWith('alliance')) view = 'alliance';
    if (rawView.startsWith('resource')) view = 'resource';

    const { mapState, seasons, read } = await getLiveMapState();
    const asked = String(req.query.season || '');
    const season = asked === '2' ? 2 : asked === '1' ? 1 : seasonOf(SERVER, seasons);
    const svg = season === 2 ? rawS2Svg : rawSvg;
    if (!svg || typeof svg !== 'string') {
      return res.status(500).json({ error: 'map_svg module failed to load.' });
    }
    const centers = season === 2 ? S2_CENTERS : centroids;
    const ownership =
      (season === 2 ? mapState?.season2_ownership : mapState?.territory_ownership) || {};
    const alliances = mapState?.alliances || {};

    let labelElements = '';
    let modifiedSvg = svg;

    // 1. Recolor each territory directly on the SVG markup
    Object.keys(centers).forEach((cityId) => {
      const city =
        season === 2
          ? s2Squares[cityId] || {}
          : CITIES_MAP[cityId] || CITIES_MAP[cityId.replace(/_/g, ' ')] || {};
      const ownerData = ownership[cityId];
      const owner = typeof ownerData === 'string' ? ownerData : ownerData?.owner || 'Unclaimed';
      const isOwned = owner && owner !== 'Unclaimed';

      let targetFill = '#2d3748';
      if (view === 'alliance') {
        targetFill = isOwned ? getAllianceColor(owner, alliances) : '#2d3748';
      } else if (view === 'resource') {
        targetFill = getCityResourceFill(cityId, city);
      } else {
        targetFill = getCityLevelFill(cityId, city);
      }

      modifiedSvg = applyFillToTerritory(modifiedSvg, cityId, targetFill);

      // 2. Render Text Labels (Alliance Names ONLY on claimed territories across ALL views)
      if (isOwned && centers[cityId]) {
        const center = centers[cityId];
        const override = LABEL_OVERRIDES[cityId] || {};
        const finalX = center.x + (override.offsetX || 0);
        const finalY = center.y + (override.offsetY || 0);

        const maxAllowedWidth = center.width * 0.75;
        const maxAllowedHeight = center.height * 0.65;
        const maxFontSizeByWidth = maxAllowedWidth / (owner.length * 0.55);
        let fontSize = Math.max(12, Math.min(48, maxFontSizeByWidth, maxAllowedHeight));
        if (override.scale) fontSize *= override.scale;

        const strokeWidth = Math.max(2, Math.round(fontSize * 0.16));
        const safeOwner = String(owner)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

        let textTag = `<text x="${finalX.toFixed(1)}" y="${finalY.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="${fontSize.toFixed(1)}px" fill="#ffffff" stroke="#000000" stroke-width="${strokeWidth}px" stroke-linejoin="round" paint-order="stroke fill">${safeOwner}</text>`;

        if (override.rotate) {
          textTag = `<g transform="rotate(${override.rotate}, ${finalX.toFixed(1)}, ${finalY.toFixed(1)})">${textTag}</g>`;
        }

        labelElements += `  ${textTag}\n`;
      }
    });

    // Stroke style without !important so Resvg parses it cleanly
    const baseStyle = `
      <style>
        path, polygon, rect, circle { stroke: #000000; stroke-width: 1.5px; stroke-linejoin: round; }
      </style>
    `;

    // Production diagonal patterns for the 3 resources (Grain, Timber, Herbs)
    const resourcePatternDefs = `
      <pattern id="pat-grain" width="10" height="10" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill="#e07a12" />
        <line x1="0" y1="0" x2="0" y2="10" stroke="#000000" stroke-width="3.5" stroke-opacity="0.45" />
      </pattern>
      <pattern id="pat-timber" width="10" height="10" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill="#4a2411" />
        <line x1="0" y1="0" x2="0" y2="10" stroke="#000000" stroke-width="3.5" stroke-opacity="0.45" />
      </pattern>
      <pattern id="pat-herbs" width="10" height="10" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill="#059669" />
        <line x1="0" y1="0" x2="0" y2="10" stroke="#000000" stroke-width="3.5" stroke-opacity="0.45" />
      </pattern>
    `;

    // Inject patterns into existing <defs> or create a clean <defs>
    if (modifiedSvg.includes('<defs')) {
      modifiedSvg = modifiedSvg.replace(/<defs[^>]*>/i, `$&${resourcePatternDefs}`);
    } else {
      modifiedSvg = modifiedSvg.replace(/<svg\b[^>]*>/i, `$&<defs>${resourcePatternDefs}</defs>`);
    }

    // Inject base stroke styles and text labels
    modifiedSvg = modifiedSvg.replace(/<svg\b[^>]*>/i, `$&${baseStyle}`);
    modifiedSvg = modifiedSvg.replace(
      /<\/svg>/i,
      `<g id="territory-labels" style="pointer-events: none;">\n${labelElements}</g>\n</svg>`,
    );

    const fontFiles = fs.existsSync(FONT_PATH) ? [FONT_PATH] : [];
    const resvg = new Resvg(modifiedSvg, {
      fitTo: { mode: 'width', value: 1200 },
      background: '#120f0d',
      font: {
        fontFiles: fontFiles,
        defaultFontFamily: 'DejaVu Sans',
        loadSystemFonts: true,
      },
    });

    const pngBuffer = resvg.render().asPng();

    // Check if the request is pinned to an immutable revision hash
    const revision = req.query.v;
    res.setHeader('Content-Type', 'image/png');

    if (!read) {
      // Drawn without the owners (the data couldn't be read in time): never kept. 2026-12-24:
      // it was kept for a year under the very address /map uses, until the next approval.
      res.setHeader('Cache-Control', 'no-store');
    } else if (revision) {
      // Edge caches for 7 days; any new map change gets a new ?v= hash and bypasses this
      res.setHeader(
        'Cache-Control',
        'public, max-age=31536000, s-maxage=31536000, stale-while-revalidate=86400, immutable',
      );
    } else {
      // Fallback for unversioned browser hits
      res.setHeader(
        'Cache-Control',
        'public, max-age=60, s-maxage=180, stale-while-revalidate=300',
      );
    }

    return res.status(200).send(pngBuffer);
  } catch (renderErr) {
    console.error('Rendering error in api/map-image:', renderErr);
    return res.status(500).json({ error: renderErr.message });
  }
}

// Counted for the Steward usage card (api/_usage.js)
export default withUsage('board', handler);
