// js/lantern.js
// Keep the Lantern Lit (portal/lantern.html; docs/LANTERN-PLAN.md, step L2): WLO's beacon and
// sticker album, in the Discord Activity and on the website. The game is the one in Discord
// (api/_lantern_page.js through /api/dashboard): the same beacon, and the player's own
// XP and album (the cooldown is shared by everyone).
//
// - The beacon is checked every 30 seconds while the page is in view (not while it's hidden),
//   and after every stoke or claim; with Ably, every stoke, sticker falling and claim (here or
//   in Discord) is told at once too, so a waiting sticker shows as soon as Discord's. Between
//   checks the oil burns down here, from the server's numbers, so the bar moves without asking.
// - Tap the brazier or Stoke to stoke; a waiting sticker shows over the brazier, tap it to
//   claim. What happened shows under the button (and is read out by screen readers).
// - The album: the open field journal, sorted by rank (officers on the first page, members on
//   the second) or by rarity (rarest first, step R3; the choice is remembered on this device),
//   with silhouettes for the stickers not found yet; tap a sticker to see it larger.
// - The profile card (step R3): the banner, the player's Discord picture (kept by the sign-in),
//   name, title, level and XP, stokes, relights, stickers, Shiny and place in WLO by XP (the
//   place is asked for on the first look and after the player's own stokes and claims only).
// - Embers rise over the brazier, more as it burns brighter; none for people who ask their
//   device for less motion.
// - Coins (steps S3, S4a): the player's coins and booster on the profile card; the shop (the
//   Hearth's shared upgrades and the Ember Market's boosters, as Discord's 🛒) under it; a
//   spare copy of its kind (never the last plain copy or the last Shiny) can be rerolled from
//   the sticker's own view, or burned there for coins (press twice); a sticker with alt art
//   can have it unlocked there (spares and coins, press twice) and shown in the album.
// - Spark rounds (step S4b): when one runs (started by a stoke here or in Discord), five
//   lanterns appear over the brazier and sparks rise towards them, drawn here from the round's
//   seed (js/lantern-sparks.js), smoothly; press a lantern (or 1–5) as a spark reaches it.
//   Catches show at once through Ably (the server sends each one; js/ably.js is only loaded
//   then); without it the page asks every 2 s while a round runs. At the end the player is
//   told what they caught.
// - In the background: for 10 minutes after the tab is hidden, an event or a round starting
//   flashes the tab's title (and shows a notification, for players who turned "Alert me" on).

import { ALLIANCE_COLORS } from './alliance-defaults.js';
import { COLS, ROWS, STEP_MS, sparks as roundSparks } from './lantern-sparks.js';
import {
  ROCKET_H,
  ROCKET_SHOWN,
  SCENE_H,
  SCENE_W,
  WORKS_RGB,
  burstAt,
  rocketAt,
  show as worksShow,
  standing,
  trailAt,
} from './lantern-fireworks.js';
import {
  LEAP,
  OUT,
  PEEK_FOR,
  PLACES,
  PLACES_NEAR,
  outAt,
  paintCat,
  paintTail,
  peekAt,
  rustleAt,
} from './lantern-cat.js';
import {
  AWAKE,
  DRAGON,
  DRAGON_NEAR,
  DROPS,
  POCKET,
  RIDE,
  RIDE_AFTER,
  breathAt,
  dropAt,
  paintRider,
  rideAt,
  smooth,
  startleAt,
} from './lantern-dragon.js';
import {
  BURST,
  CRACK,
  ICE,
  ICE_ROOM,
  INSIDE,
  iceBlur,
  iceColour,
  iceLift,
  paintIce,
} from './lantern-ice.js';
import {
  DEEP,
  FLAME,
  FLIGHT,
  IMPS,
  IMP_H,
  IMP_W,
  LEAVE,
  READY,
  REEL,
  ballAt,
  boxOf,
  headOf,
  hopAt,
  lastThrows,
  leanAt,
  leaveAt,
  reelAt,
} from './lantern-snow.js';

const API = '/api/dashboard';
// The same, by way of the stamp that says when a press was made (middleware.js): for races
const PRESS_API = '/api/press';
const RACED = ['lantern-claim', 'lantern-catch', 'lantern-stoke'];
// How often the page asks the server: every 30 seconds without the live news, every 5 minutes
// with it (the news brings stokes, drops and rounds as they happen: the check only catches
// anything missed). After 30 minutes with no touch, key or mouse it stops asking until the
// player is back (owner, 2026-12-17: the free store's monthly commands)
// The Test panel's buttons on the live site (api/_lantern.js LIVE_TESTS)
// Events on hold (owner, 2026-12-27; EVENT_HOLD, api/_lantern_events.js): not offered to test
const ON_HOLD = ['torches', 'chest'];
const LIVE_TESTS = [
  'sparks',
  'gale',
  'thief',
  'caravan',
  'damp',
  'star',
  'mallow',
  'works',
  'imps',
  'dragon',
  'cat',
  'shadow',
  'frozen',
  'cracker',
  'swap',
  'torches',
  'chest',
  'end',
  'wipe',
];
const CHECK_MS = 30 * 1000;
const CHECK_LIVE_MS = 5 * 60 * 1000;
const IDLE_MS = 30 * 60 * 1000;
const t = (key, vars) => window.t(`lantern.${key}`, vars);
const tn = (key, n, vars) => window.tn(`lantern.${key}`, n, vars);
const $ = (id) => document.getElementById(id);
// The line to the Support page: in the Discord Activity (its pages come through
// *.discordsays.com) to the site itself, so it opens in the browser (js/activity-frame.js)
if (/\.discordsays\.com$/.test(location.hostname) && $('ln-support-link'))
  $('ln-support-link').href = $('ln-support-link').dataset.siteHref;
const esc = (s) => window.escapeHtml?.(s) ?? String(s ?? '');
const ic = (name) => (window.uiIcon ? window.uiIcon(name) : '');
const RANK_ORDER = { relic: 0, epic: 1, rare: 2, uncommon: 3, common: 4 };
const TYPE_ORDER = { R5: 0, R4: 1, R3: 2, R2: 3, R1: 4 };
const SORT_KEY = 'lantern-sort';
const FOLD_KEY = 'lantern-open';
const SEEN_KEY = 'lantern-seen'; // { who, ids: { <sticker>: 1, or 2 with its Shiny } }
const STAMPS_KEY = 'lantern-stamps'; // { who, ids: [stamp] }: the earned stamps seen here
const TAB_KEY = 'lantern-tab';
const STEWARD_KEY = 'lantern-steward'; // '1': the Stewards' card is open
// The tabs under the game (owner, 2026-12-18), in order; the album first
// (the Fire tab's streak and facts are under the profile card since 2027-01-01)
const TABS = ['album', 'me', 'ranking', 'shop', 'style'];
// The Shop's tab holds the Shop and the Wandering Trader, one at a time (owner, 2026-12-27)
const SHOP_KEY = 'lantern-shop';
// Themes (owner, 2026-12-15): each has its own four brazier pictures and, but for Classic, a
// scene behind the brazier (_css/portal/77-lantern.css). The server says which is on.
const THEMES = ['classic', 'courtyard', 'christmas', 'newyear'];
// The scenes that stand Classic's plain brazier in them (SCENES in api/_lantern.js)
const PLAIN_BRAZIER = ['classic', 'courtyard'];
// Flame colours (2026-12-18, api/_lantern_flames.js): the brazier burns in the last stoker's
// colour, from pictures made once (images/lantern/flames/<look>/); gold is the painted one.
// Black burns over a colour (2026-12-22): the looks named <colour>-black
const COLOUR_IDS = [
  'red',
  'blue',
  'green',
  'violet',
  'pink',
  'teal',
  'copper',
  'ice',
  'rainbow',
  'white',
];
// The rainbow (2026-12-25): its embers are every colour (hsl, in the embers' loop), its swatch a wheel
const isRainbow = (look) => String(look || '').startsWith('rainbow');
const FLAME_IDS = [...COLOUR_IDS, ...['gold', ...COLOUR_IDS].map((c) => `${c}-black`)];
// Starfire burns over a colour too (2026-12-27): 'starfire' with its own sky, '<colour>-starfire'
// in the colour's (where the server says that colour's pictures are made), each with '-black'
const STAR_LOOK = new RegExp(`^(?:(gold|${COLOUR_IDS.join('|')})-)?starfire(-black)?$`);
const isFlame = (look) => FLAME_IDS.includes(look) || STAR_LOOK.test(String(look || ''));
const isDark = (look) => String(look || '').endsWith('-black');
/** The look a colour ('' : gold) makes with Starfire and Black switched over it. */
const lookOf = (id, { dark = false, star = false, match = false } = {}) =>
  star
    ? `${match ? `${id || 'gold'}-` : ''}starfire${dark ? '-black' : ''}`
    : dark
      ? `${id || 'gold'}-black`
      : id || '';
const brazierSrc = (theme, st, flame = '', shape = '') =>
  (st !== 'cold' && shapeSrc(shape, theme, st)) ||
  `${isFlame(flame) ? `${flamesBase()}/${flame}/` : '/images/lantern/'}${PLAIN_BRAZIER.includes(theme) ? '' : `${theme}/`}brazier-${st}.webp`;

// The coloured braziers come from the picture store outside the site (owner, 2026-12-27), in a
// folder named after the pictures (picture_flames, _config.yml; _scripts/store_flames.mjs), and
// the fire shapes from theirs. A picture that fails, or hasn't begun to arrive in time, is asked
// for through the site (/lantern-fire/<name>, api/_lantern_store.js), for a network that blocks
// the store's address; should that fail too, the gold brazier stands in. The real one still
// takes its place whenever it arrives. With no store, the site's own copies are used. Gold and
// the scenes' light are always the site's.
const SITE_FLAMES = '/images/lantern/flames';
const STORE_SLOW_MS = 8000;
let storeFailed = false;
function flamesBase() {
  const folder = $('ln-app').dataset.lnStoreFlames;
  const base = folder ? storeBase() : '';
  return base ? `${base}/lantern/flames/${folder}` : SITE_FLAMES;
}
/** A stored picture's address through the site, or '' for any other picture. */
const siteCopy = (src) => {
  const [, file] =
    String(src || '').match(/\/lantern\/((?:flames\/[0-9a-f]{10}|[a-z]+\/v\d+)\/.+)$/) || [];
  return file ? `/lantern-fire/${file.replaceAll('/', '.')}` : '';
};
/** Where to ask for a picture now: through the site once the store has failed in this visit. */
const reach = (src) => (storeFailed && siteCopy(src)) || src;
/** The gold brazier for a coloured one at the site's address, or '' for any other picture. */
const goldFor = (src) => {
  const [, theme = '', file] =
    String(src || '').match(
      /^\/(?:lantern-fire\/[a-z]+\.\w+\.|images\/lantern\/flames\/)[a-z-]+[./](?:([a-z]+)[./])?(brazier-[a-z]+\.webp)$/,
    ) || [];
  return file ? `/images/lantern/${theme ? `${theme}/` : ''}${file}` : '';
};
/** A picture didn't come: the site's address and no more asking the store, then the gold one. */
function fromSite(img) {
  const was = img.getAttribute('src');
  const src = siteCopy(was);
  if (src) storeFailed = true;
  if (src || goldFor(was)) loadLayer(img, src || goldFor(was));
}
/** Fetches a brazier's picture; one that hasn't begun to arrive in time gives way to the next. */
function loadLayer(img, src = reach(img.dataset.src)) {
  if (!siteCopy(src) && !goldFor(src)) return void (img.src = src);
  const coming = whenItComes(img, src);
  img.src = src;
  setTimeout(() => {
    if (img.getAttribute('src') === src && !coming.naturalWidth) fromSite(img);
  }, STORE_SLOW_MS);
}
/**
 * The same picture, asked for beside the brazier's own (one download): the brazier's still has
 * the size of the fire before it, so only this one tells whether it has begun to arrive. Should
 * it come after another has stood in for it, it goes on the brazier if that's still its fire.
 */
function whenItComes(img, src) {
  const want = img.dataset.src;
  const coming = new Image();
  coming.referrerPolicy = img.referrerPolicy;
  coming.onload = () => {
    if (src === want) storeFailed = false;
    const now = img.getAttribute('src');
    if (img.dataset.src === want && now && now !== src && now !== want) img.src = src;
  };
  coming.src = src;
  return coming;
}
/** Back on the page or online: the fire on show is asked of the store again if it had failed. */
function retryStore() {
  const img = document.querySelector('.ln-layer.is-on');
  if (storeFailed && !document.hidden && siteCopy(img?.dataset.src))
    whenItComes(img, img.dataset.src);
}
// The embers' colours (bright, middle, dying) for each flame
const EMBERS = {
  '': ['#fde68a', '#fb923c', '#b45309'],
  red: ['#fee2e2', '#f87171', '#b91c1c'],
  blue: ['#e0f2fe', '#38bdf8', '#0369a1'],
  green: ['#dcfce7', '#4ade80', '#15803d'],
  violet: ['#f3e8ff', '#c084fc', '#7e22ce'],
  pink: ['#fce7f3', '#f472b6', '#be185d'],
  teal: ['#ccfbf1', '#2dd4bf', '#0f766e'],
  copper: ['#ffe4d6', '#f4622a', '#9a3412'],
  ice: ['#ecfeff', '#a5f3fc', '#22a3b8'],
  rainbow: ['#fdf4ff', '#e879f9', '#7c3aed'],
  starfire: ['#eef2ff', '#a78bfa', '#4338ca'],
  white: ['#ffffff', '#e5e7eb', '#9ca3af'],
  // (the storm's own colour: its swatch)
  indigo: ['#eef2ff', '#818cf8', '#3730a3'],
  // Black: white sparks over dark smoke (smoke() below)
  black: ['#ffffff', '#cbd5e1', '#0b0b0f'],
};
// A look's embers: its colour's, or under black the colour's sparks dying to smoke's black
// (Starfire: its own sky's, or in a colour that colour's)
const embersOf = (look) => {
  const dark = isDark(look);
  let key = dark ? look.slice(0, -6) : look || '';
  if (key.endsWith('-starfire')) key = key.slice(0, -9);
  if (key === 'gold') key = '';
  const c = EMBERS[key];
  if (!dark) return c || EMBERS[''];
  // (the colour's middle and deep shades: its palest is nearly white, and read as white
  // sparks against the black flame)
  return c && key !== 'white' ? [c[1], c[2], EMBERS.black[2]] : EMBERS.black;
};
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const state = {
  data: null, // the last answer: { now, set, stickers, beacon, me }
  skew: 0, // the server's clock minus this one's
  got: 0, // when (here) the last answer came
  busy: false,
  sent: '', // 'stoke' or 'claim' while that press is being answered (showSent)
  timer: 0,
  failed: 0,
  input: Date.now(), // the player's last touch, key or mouse move
  paused: false, // checks stopped while nobody's there
  place: null, // the player's place in WLO ({ place, of }), from the last answer that had it
  sort: 'type',
  dupes: false, // the album shows only stickers with a spare copy (not kept: a filter left on
  // would hide most of the album next time)
  // The album narrowed (owner, 2026-12-26; not kept either): one part of it ('' all), owned only
  cat: '',
  owned: false,
  // The album's sections open on this device (the rest are folded to their heading)
  open: new Set(['one']),
  // New stickers: not seen yet, and those marked "New" (until the page is left, or opened)
  unseen: new Set(),
  marked: new Set(),
  tab: 'album',
  stampYear: '', // the stamp book's year shown ('' all)
  book: 'stickers', // the Album tab's side: 'stickers' or 'stamps'
  stampCounts: null, // how many players have each stamp (sent with the page's first look and stokes)
  board: { stat: 'stickers', range: 'week' }, // the leaderboard on show
  shop: 'shop', // the Shop tab's side: 'shop' or 'trader'
  // The spark round on show: { id, seed, start, steps, caught: Set, scores, list (its sparks),
  // mine: { n, xp, coins, shiny: [] }, blockedUntil, over }; null when none
  round: null,
};

function stored(key) {
  try {
    const v = localStorage.getItem(key);
    return v && v !== 'undefined' && v !== 'null' ? v : '';
  } catch {
    return '';
  }
}

async function api(method, body, { place = false, what = '1' } = {}) {
  const init = {
    method,
    headers: { Authorization: `Bearer ${stored('auth-session')}` },
    cache: 'no-store',
  };
  // `via`: the Activity or the website, for the engagement tracker (api/_lantern_engage.js)
  const via = document.documentElement.classList.contains('in-discord') ? 'activity' : 'web';
  let url = `${API}?lantern=${what}${place ? '&place=1' : ''}&via=${via}`;
  if (method === 'POST') {
    url = RACED.includes(body?.action) ? PRESS_API : API;
    init.headers['Content-Type'] = 'application/json';
    // Their Discord picture with what others see in the live feed (stokes, claims, help with an
    // event; the server passes on only their own)
    const shown =
      /^lantern-(stoke|claim|shield|search|chip|dry|kindling|wish|grab|rocket|snowball|hoard|cat|cracker|swap|burn|merge|mile)$/.test(
        body?.action || '',
      );
    init.body = JSON.stringify({
      ...body,
      via,
      ...(shown ? { avatar: avatar(), tab: FEED_TAB } : {}),
    });
  }
  const sent = Date.now();
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (method === 'GET') setClock(json.now, sent);
  return { ok: res.ok, status: res.status, json };
}

// --- Time in words ---

const lang = () => document.documentElement.lang || 'en';
const serverNow = () => Date.now() + state.skew;

/**
 * The server's clock minus this one's, closely, for a sticker shown on every page at once
 * (takeBeacon). `skew` is late by the time an answer takes to get here, which is the very thing
 * to leave out: here the answer's time is set against the middle of its trip, and the
 * quickest trip of the last few is the one believed.
 */
const clock = { trips: [], off: 0 };
const CLOCK_TRIPS = 8;
function setClock(now, sent) {
  if (typeof now !== 'number') return;
  const got = Date.now();
  clock.trips.push({ took: got - sent, off: now - (got + sent) / 2 });
  clock.trips = clock.trips.slice(-CLOCK_TRIPS);
  clock.off = clock.trips.reduce((a, b) => (b.took < a.took ? b : a)).off;
}

/**
 * The server's time by that clock. The plain one until it has an answer to go by, or when they
 * are far apart (the device's own clock was changed since those trips).
 */
const exactNow = () =>
  clock.trips.length && Math.abs(clock.off - state.skew) < 2000
    ? Date.now() + clock.off
    : serverNow();

/** "in 3 minutes" / "5 minutes ago", in the page's language. */
function relative(ms) {
  const diff = ms - serverNow();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' });
  if (abs < 45 * 1000) return rtf.format(Math.round(diff / 1000), 'second');
  if (abs < 90 * 60 * 1000) return rtf.format(Math.round(diff / 60000), 'minute');
  if (abs < 36 * 3600 * 1000) return rtf.format(Math.round(diff / 3600000), 'hour');
  return rtf.format(Math.round(diff / 86400000), 'day');
}

/** A length of time: "38 minutes", "3 hours", "2 days". */
function length(ms, { days = true } = {}) {
  const unit = (n, u) =>
    new Intl.NumberFormat(lang(), { style: 'unit', unit: u, unitDisplay: 'long' }).format(n);
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 90) return unit(min, 'minute');
  const h = Math.round(min / 60);
  if (h < 48 || !days) return unit(h, 'hour');
  return unit(Math.round(h / 24), 'day');
}

// --- The beacon ---

const fuelNow = () => {
  const b = state.data?.beacon;
  if (!b) return 0;
  const at = Date.now();
  // A gale's or a thief's extra drain, until it stops (its server time, on this clock)
  const drainTo = Math.min(at, (b.drainUntil || 0) - (state.skew || 0));
  const extra = b.drain ? Math.max(0, drainTo - state.got) * b.drain : 0;
  return Math.max(0, b.fuel - (at - state.got) * b.burn - extra);
};
const stateOf = (fuel) =>
  fuel <= 0
    ? 'cold'
    : fuel < 40
      ? 'smoldering'
      : fuel < (state.data?.beacon.roaring || 90)
        ? 'steady'
        : 'roaring';
const rarityName = (r) => t(`rarity_${r}`);

/** The parts that change with time: oil, state, the button and the countdowns. */
function tick() {
  const d = state.data;
  if (!d) return;
  const b = d.beacon;
  const fuel = fuelNow();
  const now = stateOf(fuel);
  const n = Math.round(fuel);
  const frame = $('ln-app');
  frame.dataset.state = now;
  document.querySelectorAll('.ln-layer').forEach((img) => {
    const on = img.dataset.state === now;
    if (on && !img.getAttribute('src')) loadLayer(img);
    img.classList.toggle('is-on', on);
  });
  $('ln-state').textContent = t(`state_${now}`);
  // The drop chance now (owner, 2026-12-19: the percentage, as in Discord), while it burns
  const chance = b.dropChances?.[now];
  $('ln-bonus').hidden = !chance;
  if (chance) {
    $('ln-bonus-text').textContent = t('drop_pct', {
      n: Math.round((chance + favourNow()) * 1000) / 10,
    });
  }
  drawNext(b, fuel);
  drawMallow();
  drawWorks();
  $('ln-oil').textContent = t('oil', { n });
  const fill = $('ln-fill');
  fill.style.width = `${Math.min(100, fuel)}%`;
  fill.classList.toggle('is-low', fuel > 0 && fuel < 25);
  drawTip(fuel);
  $('ln-track').setAttribute('aria-valuenow', String(n));
  $('ln-track').setAttribute('aria-valuetext', t('oil', { n }));
  if (fuel > 0 && b.litSince) {
    $('ln-burn').textContent = t('burning_for', { time: length(serverNow() - b.litSince) });
  } else if (b.coldSince) {
    $('ln-burn').textContent = t('cold_for', { time: length(serverNow() - b.coldSince) });
  } else $('ln-burn').textContent = fuel > 0 ? '' : t('never_lit');
  $('ln-cold').textContent = fuel > 0 ? relative(serverNow() + fuel / b.burn) : t(`state_cold`);
  $('ln-brazier').setAttribute('aria-label', t('brazier_label', { state: t(`state_${now}`), n }));
  // The button: stoke, or when the next stoke opens (one cooldown for everyone, and never the
  // same player twice in a row, unless the beacon has gone cold)
  const lit = fuel > 0;
  const until = lit && b.next > exactNow() ? b.next : 0;
  // (the button opens then, not at the next of the ticks a second apart)
  clearTimeout(state.opens);
  if (until && until - exactNow() < 1500) state.opens = setTimeout(tick, until - exactNow() + 1);
  const twice = lit && Boolean(b.last?.mine);
  // (practising, only the ice is stoked)
  const wait = Boolean(until) || twice || Boolean(prac.real && !practiceMelts());
  const stokeBtn = $('ln-stoke');
  // (how much of the wait is over, which the button fills with; all of it while others must stoke)
  const since = Math.max(b.last?.at || 0, b.next - (b.cooldown || 0));
  const over = until ? (serverNow() - since) / Math.max(1, b.next - since) : 0;
  stokeBtn.style.setProperty('--ln-over', `${Math.round(Math.min(1, Math.max(0, over)) * 100)}%`);
  stokeBtn.disabled = Boolean(wait) || state.busy;
  $('ln-brazier').disabled = Boolean(wait) || state.busy;
  $('ln-stoke-text').textContent =
    state.sent === 'stoke'
      ? t('press_sent')
      : until
        ? t('stoke_wait', { when: relative(until) })
        : twice
          ? t('stoke_others')
          : lit
            ? // Damp wood: half the oil
              t('stoke_now', {
                n: b.event?.on && b.event.kind === 'damp' ? b.stokeFuel / 2 : b.stokeFuel,
              })
            : t('relight_now', { n: b.relightFuel });
  // (Discord's small window has room for a clock only: _css/portal/78-lantern-small.css)
  const secs =
    until && state.sent !== 'stoke' ? Math.max(0, Math.ceil((until - exactNow()) / 1000)) : 0;
  $('ln-stoke-text').dataset.short = secs
    ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
    : '';
  drawDaily(lit);
  drawMiles();
  if (b.last)
    $('ln-last').textContent = t('fact_last_value', {
      name: b.last.name,
      when: relative(b.last.at),
    });
  embers.level = now === 'roaring' ? 1 : now === 'steady' ? 0.55 : now === 'smoldering' ? 0.18 : 0;
  embers.start?.();
  if (prac.real) drawReal();
}

/**
 * The flame at the end of the oil (images/lantern/bar/tip-<look>, made by _scripts/lantern_bar.py):
 * the ordinary flame in the fire's look, red when the oil is low as the bar is. None for a player
 * who wants less motion (77-lantern.css), and none on a dead fire.
 */
function drawTip(fuel) {
  const tip = $('ln-tip');
  const none = fuel <= 0 || calm();
  if (tip.hidden !== none) tip.hidden = none;
  if (none) return;
  const look = $('ln-app').dataset.lnFlame || '';
  const src = `/images/lantern/bar/tip-${fuel < 25 ? 'red' : isFlame(look) ? look : 'fire'}.webp`;
  if (tip.getAttribute('src') !== src) tip.src = src;
  tip.style.setProperty('--at', `${Math.min(100, fuel)}%`);
}

/**
 * Today's sticker, under Stoke (owner, 2026-12-27): ready (the next stoke gives it), ready once
 * the player's stokes earn rewards again, or collected and when the next day starts (UTC). As
 * the server's dailyState (api/_lantern.js); a cold fire's relight always earns rewards.
 */
function drawDaily(lit) {
  const me = state.data.me;
  const line = $('ln-daily');
  line.hidden = typeof me?.daily !== 'string';
  if (line.hidden) return;
  const now = serverNow();
  const today = new Date(now).toISOString().slice(0, 10);
  const done = me.daily === today;
  const wait = !done && lit && me.rewardAt > now;
  line.dataset.state = done ? 'done' : wait ? 'wait' : 'ready';
  const words = done
    ? t('daily_done', { when: relative(Date.parse(`${today}T00:00:00Z`) + 24 * 3600 * 1000) })
    : wait
      ? t('daily_wait', { when: relative(me.rewardAt) })
      : t('daily_ready');
  // (only when it changes: this runs every second)
  const text = `${done ? '✅' : '🎁'} ${words}`;
  if (line.textContent !== text) line.textContent = text;
}

/** The Fire tab's two Steward parts: each there while it has something in it. */
function drawStewards() {
  for (const id of ['ln-stew-all', 'ln-stew-test'])
    $(id).hidden = !$(id).querySelector('.ln-theme-row:not([hidden]), .ln-test:not([hidden])');
  // (one card round both, folded: owner, 2026-12-29)
  $('ln-steward').hidden = !$('ln-steward').querySelector('.ln-stew:not([hidden])');
}

/**
 * The Stewards' event switches (api/_lantern_pool.js): each group of events folds, with a switch
 * for all of it. Drawn anew only when the groups change, so an open one stays open.
 */
function drawPool() {
  const pool = state.data.pool;
  $('ln-pool').hidden = !pool;
  if (!pool) return;
  const home = $('ln-pool-groups');
  const sig = JSON.stringify(pool.groups.map((g) => [g.id, g.kinds.map((k) => k.id)]));
  if (home.dataset.sig !== sig) {
    home.dataset.sig = sig;
    home.replaceChildren(...pool.groups.map(poolGroup));
  }
  let on = 0;
  let all = 0;
  for (const g of pool.groups) {
    const n = g.kinds.filter((k) => k.on).length;
    on += n;
    all += g.kinds.length;
    $(`ln-pool-n-${g.id}`).textContent = `${n}/${g.kinds.length}`;
    home.querySelector(`[data-pool="${g.id}"]`).checked = n > 0;
    for (const k of g.kinds) home.querySelector(`[data-pool="${k.id}"]`).checked = k.on;
  }
  $('ln-pool-count').textContent = t('pool_count', { n: on, total: all });
  const season = $('ln-pool-season');
  season.hidden = !pool.groups.some((g) => g.seasonal);
  season.querySelector('input').checked = pool.seasonal;
  $('ln-pool-season-note').textContent = t(
    pool.seasonal ? 'pool_seasonal_on' : 'pool_seasonal_off',
  );
  const split = $('ln-pool-split');
  split.hidden = pool.groups.length < 2;
  split.querySelector('input').checked = pool.split;
  $('ln-pool-split-note').textContent = t(pool.split ? 'pool_split_on' : 'pool_split_off');
}

/** One group of events in the Stewards' card. */
function poolGroup(g) {
  const el = (tag, cls, text) => {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text) x.textContent = text;
    return x;
  };
  const toggle = (id, name) => {
    const label = el('label', 'site-switch');
    const box = el('input');
    box.type = 'checkbox';
    box.setAttribute('role', 'switch');
    box.setAttribute('aria-label', name);
    box.dataset.pool = id;
    label.append(box);
    return label;
  };
  const card = el('details', 'ln-pool-group');
  const head = el('summary');
  const name = el('span', 'ln-pool-name');
  name.append(el('b', '', t(`pool_${g.id}`)), el('small', '', t(`pool_${g.id}_note`)));
  const count = el('small', 'ln-pool-n');
  count.id = `ln-pool-n-${g.id}`;
  const arrow = el('span', 'ln-pool-arrow');
  arrow.innerHTML = ic('chevron');
  head.append(arrow, name, count);
  const list = el('ul');
  for (const k of g.kinds) {
    const row = el('li');
    const label = toggle(k.id, t(`pool_${k.id}`));
    label.prepend(el('span', '', t(`pool_${k.id}`)));
    row.append(label);
    list.append(row);
  }
  card.append(head, list);
  // (beside the fold, not in it: a switch inside a summary is a button in a button)
  const wrap = el('div', 'ln-pool-card');
  wrap.append(card, toggle(g.id, t(`pool_${g.id}`)));
  return wrap;
}

/** A Steward switches an event, a group, seasonal mode or the split, for everyone. */
async function setPool(box) {
  box.disabled = true;
  try {
    const { ok, json } = await api('POST', {
      action: 'lantern-pool',
      what: box.dataset.pool,
      on: box.checked,
    });
    if (!ok || !json.beacon) {
      box.checked = !box.checked;
      return say([json.error || t('failed')], 'bad');
    }
    take(json);
  } catch {
    box.checked = !box.checked;
    say([t('failed')], 'bad');
  } finally {
    box.disabled = false;
  }
}

/** Everything else, after each answer from the server. */
function draw() {
  const d = state.data;
  // The player's level
  const me = d.me;
  $('ln-me-level').textContent = String(me.level);
  $('ln-me-xp').textContent = t('my_xp', { into: me.into, need: me.need, next: me.level + 1 });
  $('ln-xp-fill').style.width = `${Math.round((me.into / me.need) * 100)}%`;
  drawProfile();
  drawShop();
  drawAlbum();
  drawStamps();
  $('ln-test').hidden = !d.test;
  // On the live site its buttons are real: they stand with what affects everyone, and say so
  const live = d.test === 'live';
  const home = $(live ? 'ln-stew-all' : 'ln-stew-test');
  if ($('ln-test').parentElement !== home)
    home.insertBefore($('ln-test'), home.querySelector('.ln-wip'));
  $('ln-test-title').textContent = t(live ? 'live_title' : 'test_title');
  $('ln-test-note').textContent = t(live ? 'live_note' : 'test_note');
  $('ln-test-wipe-all').textContent = t(live ? 'live_wipe' : 'test_wipe');
  // On the live site (Steward tools turned on) only rounds, events and wipes
  for (const b of $('ln-test').querySelectorAll('[data-test]'))
    b.hidden =
      ON_HOLD.includes(b.dataset.test) ||
      (d.test === 'live' && !LIVE_TESTS.includes(b.dataset.test));
  readTrial();
  drawPool();
  drawStewards();
  drawTabs();
  drawFire();
  // Opened on the Ranking tab: its board, once the game is in
  if (state.tab === 'ranking' && !boards.size) loadBoard();
}

/**
 * What the beacon's news changes: the fire's facts, the figures around it, a waiting sticker,
 * the event and the flame's colour. The live news draws only this (2026-12-23: every stoke
 * anywhere rebuilt the album and the shop too, on every open page, taking the keyboard's
 * place with them); the page's own answers draw everything (draw).
 */
function drawFire() {
  const d = state.data;
  const b = d.beacon;
  $('ln-ribbon').textContent = t('ribbon', {
    tag: d.set.alliance,
    set: d.set.name,
    level: b.level,
  });
  $('ln-best').textContent = b.bestFor > 0 ? length(b.bestFor, { days: false }) : '—';
  $('ln-last').textContent = b.last
    ? t('fact_last_value', { name: b.last.name, when: relative(b.last.at) })
    : '—';
  const pct = (x) => Math.round(x * 1000) / 10;
  const rewardAt = d.me?.rewardAt > serverNow() ? d.me.rewardAt : 0;
  $('ln-hint').textContent = [
    t('hint_oil', {
      every: length(b.rewardEvery),
      chance: pct(b.dropChance ? b.dropChance + favourNow() : 0),
      shiny: pct(b.shinyChance + luckyNow()),
    }),
    rewardAt ? t('hint_reward_wait', { when: relative(rewardAt) }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  drawCrowd();
  // A waiting sticker
  const drop = $('ln-drop');
  const had = !drop.hidden;
  drop.hidden = !b.drop;
  if (b.drop) {
    drop.dataset.rarity = b.drop.rarity;
    drop.classList.toggle('is-shiny', b.drop.shiny);
    $('ln-drop-title').textContent = t(b.drop.shiny ? 'drop_heading_shiny' : 'drop_heading', {
      rarity: rarityName(b.drop.rarity),
    });
    if (!had) {
      presses.shown = performance.now();
      announce(t('drop_announce'));
    }
  }
  // The event's buttons are made again: the keyboard's place among them is kept
  const at = document.activeElement?.closest?.('#ln-event-acts [data-ev]');
  drawEvent();
  if (at && !at.isConnected) {
    const again = [...document.querySelectorAll('#ln-event-acts [data-ev]')].find(
      (x) => x.dataset.ev === at.dataset.ev && x.dataset.spot === at.dataset.spot,
    );
    if (again && !again.disabled) again.focus({ preventScroll: true });
  }
  drawTheme();
  tick();
}

// --- The album ---

// How long a name's longest word is, in small letters (a capital or a Cyrillic letter is about
// 1.35 of one): its size in the album goes by it (.ln-name)
const longestWord = (name) =>
  Math.max(
    ...name
      .split(/[\s-]+/)
      .map((w) => w.length + 0.35 * (w.match(/[\p{Lu}\p{Script=Cyrillic}]/gu) || []).length),
  );
const crown =
  '<svg class="ln-crown" viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14h20l-2-10-5 5-3-7-3 7-5-5z" fill="currentColor"/></svg>';
const shield =
  '<svg class="ln-shape" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 6 88 20v28c0 24-17 38-38 46C29 86 12 72 12 48V20z" fill="currentColor"/></svg>';

/** The rarities on a page, as "Relic – Rare" (rarest first), or one name. */
function rarityRange(list) {
  if (!list.length) return '';
  const first = rarityName(list[0].rarity);
  const last = rarityName(list[list.length - 1].rarity);
  return first === last ? first : t('rarity_range', { from: first, to: last });
}

// The outlines of stickers not found yet are masks, and a browser fetches every mask on the page
// at once (it has no lazy loading for them): each is given its picture only as it nears the
// screen. One fetched before is drawn at once, so a redraw doesn't blink.
const outlined = new Set();
const outline = (src) =>
  !outliner || outlined.has(src)
    ? `<span class="ln-sil" style="--sil:url('${src}')"></span>`
    : `<span class="ln-sil is-waiting" data-sil="${src}"></span>`;
const outliner =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        (seen) => {
          for (const { target, isIntersecting } of seen) {
            if (!isIntersecting) continue;
            outliner.unobserve(target);
            outlined.add(target.dataset.sil);
            target.style.setProperty('--sil', `url('${target.dataset.sil}')`);
            target.classList.remove('is-waiting');
          }
        },
        // (scrollMargin: the page scrolls inside <main>, which rootMargin doesn't reach into)
        { rootMargin: '400px 0px', scrollMargin: '400px 0px' },
      )
    : null;

/** A section's heading: its name, how many are held, and the arrow that folds it. */
const foldHead = (title, have, all) =>
  `<button type="button" class="ln-page-meta ln-fold" style="--have:${all ? have / all : 0}"><span>${esc(title)}</span><span class="ln-fold-n">${esc(t('guests_count', { have, all }))}</span>${ic('chevron')}</button>`;

// The book's two pages lie side by side on a wide screen, so they fold only when stacked
const stacked = window.matchMedia('(max-width: 640px)');

/** Each section open or folded, as the player left it; all open while the album is narrowed. */
function drawFolds() {
  const narrowed = state.dupes || state.owned || !!state.cat;
  for (const part of document.querySelectorAll('.ln-journal [data-part]')) {
    const id = part.dataset.part;
    const fixed = narrowed || (part.classList.contains('ln-page') && !stacked.matches);
    const open = fixed || state.open.has(id);
    const head = part.querySelector('.ln-fold');
    head.disabled = fixed;
    head.setAttribute('aria-expanded', String(open));
    part.classList.toggle('is-folded', !open);
    part.classList.toggle('is-fresh', !!part.querySelector('.ln-slot.is-unseen'));
  }
  if (outliner) {
    outliner.disconnect();
    document.querySelectorAll('.ln-journal .ln-sil.is-waiting').forEach((x) => outliner.observe(x));
  }
}

function toggleFold(id) {
  if (state.open.has(id)) state.open.delete(id);
  else state.open.add(id);
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify([...state.open]));
  } catch {
    // (private windows: the choice lasts this visit)
  }
  drawFolds();
}

// --- New stickers (owner, 2026-12-27): a first copy, or a first Shiny one, is marked "New" and
// its section has a dot until the player has seen it: in view for a second, or opened. Each
// device remembers what was seen on it; the first visit, everything held counts as seen. ---

const SEEN_MS = 1000;
const kindOf = (got) => (got.shiny ? 2 : 1);

function readSeen() {
  try {
    const seen = JSON.parse(stored(SEEN_KEY) || 'null');
    if (seen?.ids && seen.who === stored('auth-username')) return seen.ids;
  } catch {
    // (begun again)
  }
  return null;
}
function saveSeen(ids) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ who: stored('auth-username'), ids }));
  } catch {
    // (private windows: nothing is remembered)
  }
}

/** Which held stickers this device hasn't shown yet (one lost since, by a wipe, is forgotten). */
function findUnseen(mine) {
  const held = Object.entries(mine).filter(([, got]) => got?.n > 0);
  const seen = readSeen();
  const ids = Object.fromEntries(
    held
      .filter(([id]) => !seen || seen[id])
      .map(([id, got]) => [id, seen ? Math.min(seen[id], kindOf(got)) : kindOf(got)]),
  );
  if (!seen || JSON.stringify(ids) !== JSON.stringify(seen)) saveSeen(ids);
  state.unseen = new Set(
    held.filter(([id, got]) => (ids[id] || 0) < kindOf(got)).map(([id]) => id),
  );
  for (const id of state.unseen) state.marked.add(id);
}

/** Seen: remembered, and its section's dot goes with the last one. `opened`: its mark too. */
function markSeen(id, opened = false) {
  const slot = document
    .querySelector(`.ln-slot-btn[data-id="${CSS.escape(id)}"]`)
    ?.closest('.ln-slot');
  if (opened && state.marked.delete(id)) slot?.querySelector('.ln-new')?.remove();
  if (!state.unseen.delete(id)) return;
  const got = state.data.me.stickers?.[id];
  if (got) saveSeen({ ...readSeen(), [id]: kindOf(got) });
  slot?.classList.remove('is-unseen');
  drawFolds();
}

const looking = new Map(); // a slot in view -> its second's timer
const looker =
  'IntersectionObserver' in window
    ? new IntersectionObserver(
        (list) => {
          for (const { target, isIntersecting } of list) {
            clearTimeout(looking.get(target));
            looking.delete(target);
            if (isIntersecting && !document.hidden)
              looking.set(
                target,
                setTimeout(() => {
                  if (document.hidden) return;
                  looker.unobserve(target);
                  markSeen(target.querySelector('.ln-slot-btn').dataset.id);
                }, SEEN_MS),
              );
          }
        },
        { threshold: 0.6 },
      )
    : null;

/** Watches the unseen stickers on show (after a redraw, or back on the page). */
function watchUnseen() {
  for (const timer of looking.values()) clearTimeout(timer);
  looking.clear();
  looker?.disconnect();
  for (const slot of document.querySelectorAll('.ln-journal .ln-slot.is-unseen'))
    looker?.observe(slot);
}

function drawAlbum() {
  const d = state.data;
  const mine = d.me.stickers || {};
  findUnseen(mine);
  const byRarity = (a, b) =>
    RANK_ORDER[a.rarity] - RANK_ORDER[b.rarity] ||
    (TYPE_ORDER[a.rank] ?? 9) - (TYPE_ORDER[b.rank] ?? 9) ||
    a.name.localeCompare(b.name);
  const byType = (a, b) =>
    (TYPE_ORDER[a.rank] ?? 9) - (TYPE_ORDER[b.rank] ?? 9) ||
    RANK_ORDER[a.rarity] - RANK_ORDER[b.rarity] ||
    a.name.localeCompare(b.name);
  // Only a spare of its kind counts (as reroll and burn): never the last plain or last Shiny copy
  const spareOf = (s) => {
    const got = mine[s.id];
    const shinies = got?.shiny || 0;
    return !!got && (got.n - shinies >= 2 || shinies >= 2);
  };
  // One part of the album (state.cat: '' all, 'own' the set's pages, a guest group, 'eras' both
  // eras, 'achieve'), only what's owned, only spares: each narrows the others
  const inCat = (s) =>
    !state.cat ||
    state.cat === (s.guest || 'own') ||
    (state.cat === 'eras' && /^era\d$/.test(s.guest || ''));
  const shown = (s) => inCat(s) && (!state.dupes || spareOf(s)) && (!state.owned || !!mine[s.id]);
  const narrowed = state.dupes || state.owned || !!state.cat;
  drawCats();
  $('ln-owned').setAttribute('aria-pressed', String(state.owned));
  drawFilterBtn();
  const spareCount = d.stickers.filter(spareOf).length;
  $('ln-dupes').setAttribute('aria-pressed', String(state.dupes));
  $('ln-dupes-n').textContent = spareCount ? String(spareCount) : '';
  $('ln-dupes-none').hidden = !state.dupes || spareCount > 0;
  // Guests (players from other alliances) have their own book below, never on these pages
  const own = d.stickers.filter((s) => !s.guest && shown(s));
  let pageOne;
  let pageTwo;
  if (state.sort === 'rarity') {
    // Rarest first, the book split in half
    const list = [...own].sort(byRarity);
    const half = Math.ceil(list.length / 2);
    pageOne = list.slice(0, half);
    pageTwo = list.slice(half);
    $('ln-page-1').textContent = t('page_rarity', { n: 'I', rarities: rarityRange(pageOne) });
    $('ln-page-2').textContent = t('page_rarity', { n: 'II', rarities: rarityRange(pageTwo) });
  } else {
    // Officers (R5, R4) on the first page, members on the second, by rank then rarity
    const list = [...own].sort(byType);
    pageOne = list.filter((s) => s.rank === 'R5' || s.rank === 'R4');
    pageTwo = list.filter((s) => s.rank !== 'R5' && s.rank !== 'R4');
    $('ln-page-1').textContent = t('page_one');
    $('ln-page-2').textContent = t('page_two');
  }
  for (const btn of document.querySelectorAll('.ln-sort-btn')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.sort === state.sort));
  }
  const list = d.stickers;
  const have = list.filter((s) => mine[s.id]).length;
  const shiny = list.filter((s) => mine[s.id]?.shiny).length;
  $('ln-journal-title').textContent = t('journal_title', { tag: d.set.alliance, set: d.set.name });
  $('ln-collected').textContent = t('collected', { have, all: list.length, shiny });
  const slot = (s) => {
    const got = mine[s.id];
    // Not found yet: the sticker's outline only, drawn as a mask (owner, 2026-12-16: on phones,
    // a long press on a darkened picture offered the picture itself, and its name)
    const src = `/images/lantern/stickers/${encodeURIComponent(s.id)}.webp`;
    const pic = !s.image
      ? shield
      : got
        ? `<img src="${altShown(s, got) ? altSrc(s) : shinyStill(s, got.shiny) ? shinySrc(s) : src}" alt="" loading="lazy" decoding="async">`
        : `${outline(src)}`;
    const name = got ? esc(s.name) : t('missing');
    const fresh = state.marked.has(s.id) && got;
    const label = got
      ? `${s.name}, ${rarityName(s.rarity)}${got.shiny ? `, ${t('shiny_word')}` : ''}${fresh ? `, ${t('new_word')}` : ''}`
      : `${t('missing')}, ${rarityName(s.rarity)}`;
    return `<li class="ln-slot${got ? ' is-owned' : ''}${got?.shiny ? ' is-shiny' : ''}${state.unseen.has(s.id) ? ' is-unseen' : ''}">
      <button type="button" class="ln-slot-btn" data-id="${esc(s.id)}" aria-label="${esc(label)}"${got ? '' : ' disabled'}>
        <span class="ln-art">${pic}${got?.n > 1 ? `<span class="ln-count">${esc(t('owned_count', { n: got.n }))}</span>` : ''}${got?.shiny ? `<span class="ln-star">${ic('sparkles')}</span>` : ''}${fresh ? `<span class="ln-new">${esc(t('new_word'))}</span>` : ''}</span>
        <span class="ln-crown-row">${s.rank === 'R5' ? crown : ''}</span>
        <span class="ln-name" style="--n:${got ? longestWord(s.name) : 3}">${name}</span>
        <span class="ln-rarity ln-r-${esc(s.rarity)}">${esc(rarityName(s.rarity))}</span>
      </button>
    </li>`;
  };
  $('ln-grid-1').innerHTML = pageOne.map(slot).join('');
  $('ln-grid-2').innerHTML = pageTwo.map(slot).join('');
  // Filtered: a page with nothing on it is left out (and the book, if both are empty)
  $('ln-grid-1').closest('.ln-page').hidden = narrowed && !pageOne.length;
  $('ln-grid-2').closest('.ln-page').hidden = narrowed && !pageTwo.length;
  document.querySelector('.ln-cover').hidden = narrowed && !pageOne.length && !pageTwo.length;
  // Each guest alliance: a loose leaf of its own, in the chosen order
  // (guest alliances in tag order, then the guests from other servers, Heroes, then Odds & ends)
  const LAST = GROUP_LAST;
  const tags = [...new Set(d.stickers.filter((s) => s.guest && shown(s)).map((s) => s.guest))].sort(
    (a, b) => (LAST[a] || 0) - (LAST[b] || 0) || a.localeCompare(b),
  );
  const guests = $('ln-guests');
  guests.hidden = !tags.length;
  guests.innerHTML = tags
    .map((tag) => {
      const set = d.stickers
        .filter((s) => s.guest === tag && shown(s))
        .sort(state.sort === 'rarity' ? byRarity : byType);
      const held = set.filter((s) => mine[s.id]).length;
      const afar = tag === 'afar';
      const extras = tag === 'extras';
      const heroes = tag === 'heroes';
      const era = /^era\d$/.test(tag) ? tag.slice(3) : '';
      const fire = tag === 'fire';
      const title = heroes
        ? t('heroes_title')
        : era
          ? t('era_title', { n: era })
          : fire
            ? t('fire_title')
            : extras
              ? t('extras_title')
              : afar
                ? t('guests_afar_title')
                : t('guests_title', { tag });
      const note = heroes
        ? t('heroes_note')
        : era
          ? t('era_note', { n: era })
          : fire
            ? t('fire_note')
            : extras
              ? t('extras_note')
              : afar
                ? t('guests_afar_note')
                : t('guests_note', { tag, own: d.set.alliance });
      return `<section class="ln-guest${afar ? ' is-afar' : ''}${extras ? ' is-extras' : ''}${heroes ? ' is-heroes' : ''}${era ? ' is-era' : ''}${fire ? ' is-fire' : ''}" data-part="${esc(tag)}" aria-label="${esc(title)}">
        ${foldHead(title, held, set.length)}
        <p class="ln-guest-note">${esc(note)}</p>
        <ul class="ln-grid ln-guest-grid">${set.map(slot).join('')}</ul>
      </section>`;
    })
    .join('');
  drawAchievements();
  for (const [n, page] of [
    [1, pageOne],
    [2, pageTwo],
  ]) {
    const held = page.filter((s) => mine[s.id]).length;
    $(`ln-page-n-${n}`).textContent = t('guests_count', { have: held, all: page.length });
    $(`ln-page-n-${n}`).parentElement.style.setProperty(
      '--have',
      page.length ? held / page.length : 0,
    );
  }
  drawFolds();
  // Nothing at all to show (the spares' own note says so when it's only that)
  const any = pageOne.length || pageTwo.length || tags.length || !$('ln-achieve').hidden;
  $('ln-filter-none').hidden = !narrowed || !!any || !$('ln-dupes-none').hidden;
  watchUnseen();
}

// The album's groups off the set's pages, in order after the guest alliances (as the server's)
const GROUP_LAST = { afar: 1, heroes: 2, era1: 3, era2: 4, fire: 5, extras: 6 };

/**
 * The album's parts in one dropdown, the site's own (owner, 2026-12-26: "a convenient way to
 * show only one category", then "easier than several buttons"): all, the set's own pages,
 * each guest group that has stickers, the eras (both, then each) and the achievements, each
 * with how many are held of how many. Only parts that exist are offered.
 */
function drawCats() {
  const d = state.data;
  const mine = d.me.stickers || {};
  const groups = [...new Set(d.stickers.filter((s) => s.guest).map((s) => s.guest))].sort(
    (a, b) => (GROUP_LAST[a] || 0) - (GROUP_LAST[b] || 0) || a.localeCompare(b),
  );
  const isEra = (g) => /^era\d$/.test(g || '');
  const eras = groups.filter(isEra);
  const name = (g) =>
    g === 'heroes'
      ? t('heroes_title')
      : g === 'extras'
        ? t('extras_title')
        : g === 'fire'
          ? t('fire_title')
          : g === 'afar'
            ? t('guests_afar_title')
            : isEra(g)
              ? t('era_title', { n: g.slice(3) })
              : t('cat_guests', { tag: g });
  const of = (list) =>
    t('cat_count', { have: list.filter((s) => mine[s.id]).length, all: list.length });
  const ach = d.achievements || [];
  const cats = [
    ['', t('cat_all'), of(d.stickers)],
    ['own', t('cat_own', { tag: d.set.alliance }), of(d.stickers.filter((s) => !s.guest))],
    ...groups.flatMap((g) => [
      // Both eras, just before the first of them (when there are two to tell apart)
      ...(g === eras[0] && eras.length > 1
        ? [['eras', t('cat_eras'), of(d.stickers.filter((s) => isEra(s.guest)))]]
        : []),
      [g, name(g), of(d.stickers.filter((s) => s.guest === g))],
    ]),
    ...(ach.length
      ? [
          [
            'achieve',
            t('achieve_title'),
            t('cat_count', { have: ach.filter((a) => a.owned).length, all: ach.length }),
          ],
        ]
      : []),
  ];
  // A part that's gone (or was never there) falls back to the whole album
  if (!cats.some((c) => c[0] === state.cat)) state.cat = '';
  const sel = $('ln-cat');
  const html = cats
    .map(
      ([id, label, hint]) =>
        `<option value="${esc(id)}" data-hint="${esc(hint)}">${esc(label)}</option>`,
    )
    .join('');
  // Redrawn only when something in it changed (it may be open)
  if (sel.dataset.drawn !== html) {
    sel.innerHTML = html;
    sel.dataset.drawn = html;
  }
  if (sel.value !== state.cat) sel.value = state.cat;
}

/**
 * The achievements' leaf (api/_lantern_titles.js achievementList): one for each level title,
 * earned on reaching its level, and the earned titles' while held; never found; named even
 * before (what to aim for), with its level or what it takes ("12/25 relights"). Not spares, so
 * left out while only spares are shown.
 */
function drawAchievements() {
  const box = $('ln-achieve');
  // Never spares; shown with the whole album or as its own part; Owned keeps the held ones
  const all = state.data.achievements || [];
  const list = state.owned ? all.filter((a) => a.owned) : all;
  box.hidden = state.dupes || (state.cat && state.cat !== 'achieve') || !list.length;
  if (box.hidden) {
    box.innerHTML = '';
    return;
  }
  const held = all.filter((a) => a.owned).length;
  const title = t('achieve_title');
  box.innerHTML = `<section class="ln-guest is-achieve" data-part="achieve" aria-label="${esc(title)}">
    ${foldHead(title, held, all.length)}
    <p class="ln-guest-note">${esc(t('achieve_note_titles'))}</p>
    <ul class="ln-grid ln-guest-grid">${list
      .map((a) => {
        const src = `/images/lantern/achievements/${encodeURIComponent(a.id)}.webp`;
        // A Shiny one bought: its animated picture, with the Shiny's glow and star
        const shown =
          a.shiny && !stillMotion()
            ? `/images/lantern/achievements/shiny/${encodeURIComponent(a.id)}-shiny.webp`
            : src;
        const level = a.earned
          ? t(`achieve_need_${a.stat}`, { n: a.owned ? a.need : `${a.have}/${a.need}` })
          : t('achieve_level', { level: a.level });
        const label = `${a.name}, ${level}${a.owned ? '' : `, ${t('achieve_locked')}`}${a.shiny ? `, ${t('shiny_word')}` : ''}`;
        // Held, with a Shiny to buy: a button under it (press twice)
        const buy =
          a.owned && a.shinyFx && !a.shiny
            ? `<button type="button" class="btn ln-ach-shiny" data-ach="${esc(a.id)}" data-cost="${esc(a.cost)}" data-label="${esc(t('achieve_shiny_buy', { cost: a.cost }))}"${state.busy ? ' disabled' : ''}>${coinsBtn(t('achieve_shiny_buy', { cost: a.cost }))}</button>`
            : '';
        // Held: it opens in the viewer, as a sticker does (owner, 2026-12-27); not held, a
        // picture only
        const tag = a.owned
          ? `button type="button" class="ln-slot-btn" data-ach="${esc(a.id)}"`
          : 'div class="ln-slot-btn" role="img"';
        return `<li class="ln-slot${a.owned ? ' is-owned' : ''}${a.shiny ? ' is-shiny' : ''}">
          <${tag} aria-label="${esc(label)}">
            <span class="ln-art">${
              a.owned
                ? `<img src="${shown}" alt="" loading="lazy" decoding="async">${a.shiny ? `<span class="ln-star">${ic('sparkles')}</span>` : ''}`
                : `${outline(src)}`
            }</span>
            <span class="ln-crown-row"></span>
            <span class="ln-name" style="--n:${longestWord(a.name)}">${esc(a.name)}</span>
            <span class="ln-rarity ln-achieve-level">${esc(level)}</span>
          </${a.owned ? 'button' : 'div'}>
          ${buy}
        </li>`;
      })
      .join('')}</ul>
  </section>`;
  drawFolds();
}

/** The player's Discord picture, as the sign-in kept it (Discord's own picture server only). */
function avatar() {
  const url = stored('auth-avatar');
  return /^https:\/\/cdn\.discordapp\.com\//.test(url) ? url : '';
}

/** The profile card: who they are, their title, numbers and place in WLO. */
function drawProfile() {
  const d = state.data;
  const me = d.me;
  const name = me.name || stored('auth-username') || '?';
  $('ln-me-name').textContent = name;
  $('ln-me-rank').textContent = me.titleName || '';
  const img = $('ln-avatar');
  const url = avatar();
  if (url && img.getAttribute('src') !== url) {
    img.onerror = () => {
      img.hidden = true;
      $('ln-initial').hidden = false;
    };
    img.src = url;
  }
  img.hidden = !url;
  $('ln-initial').hidden = Boolean(url);
  $('ln-initial').textContent = [...name][0]?.toUpperCase() || '?';
  const mine = me.stickers || {};
  const have = d.stickers.filter((s) => mine[s.id]).length;
  const shiny = d.stickers.filter((s) => mine[s.id]?.shiny).length;
  $('ln-stat-stokes').textContent = String(me.stokes || 0);
  $('ln-stat-relights').textContent = String(me.relights || 0);
  $('ln-stat-stickers').textContent = t('stat_of', { n: have, all: d.stickers.length });
  $('ln-stat-shiny').textContent = String(shiny);
  $('ln-purse-text').textContent = tn('coins', me.coins || 0);
  const boost = me.boost;
  $('ln-purse-boost').hidden = !boost;
  if (boost) {
    $('ln-purse-boost').textContent = t('purse_boost', {
      mult: num(boost.mult),
      when: relative(boost.until),
    });
  }
  if (me.place) state.place = me.place;
  const p = state.place;
  $('ln-place').hidden = !p;
  if (p) {
    $('ln-place-text').textContent = p.place
      ? t('place', { place: p.place, of: p.of })
      : t('place_none');
  }
}

// --- The shop (steps S3b, S4a) ---

const num = (n) => new Intl.NumberFormat(lang()).format(n);
const boosterName = (id) => t(`booster_${id}`);
const upgradeName = (id) => t(`hearth_${id}`);
const coinsBtn = (text) => `${ic('coins')}<span>${esc(text)}</span>`;
/** On a button that buys something for good: its price, so its first press asks (asksFirst). */
const forSale = (cost) =>
  ` data-cost="${esc(num(cost))}" data-label="${esc(t('buy', { cost: num(cost) }))}"`;

/**
 * Who's been at the fire lately (owner, 2026-12-23): one of the townsfolk on a scene's floor
 * for each player who stoked or claimed in the last quarter of an hour, their name over them.
 * SPOTS: where they stand (across, down: fractions of the scene), the same in both scenes,
 * taken from each scene's open floor (_art/lantern-scene-masks/); three each side of the
 * brazier, so the left ones make way for an event's thief or trader (77-lantern.css). A player
 * keeps their place while they stay; a newcomer takes a free one.
 */
const SPOTS = [
  [0.8, 0.8],
  [0.2, 0.8],
  [0.91, 0.86],
  [0.09, 0.86],
  [0.71, 0.92],
  [0.29, 0.92],
];
// Each picture's height, of the first eight's tallest at 300 (_scripts/lantern_villagers.py)
// (17 to 20 are the animals: St Bernard, sheepdog, fox, cat; 21 the raven, 22 and 23 the plague doctors,
// 24 the baby dragon, 25 the snowy owl)
const VILLAGER_H = [
  280, 256, 257, 190, 302, 280, 270, 274, 293, 282, 269, 275, 276, 284, 266, 193, 190, 165, 141,
  106, 106, 308, 308, 150, 112,
];
// The named ones, by number (the townsfolk before them have none)
const FIGURE_NAMES = {
  17: 'stbernard',
  18: 'sheepdog',
  19: 'fox',
  20: 'cat',
  21: 'raven',
  22: 'plague_m',
  23: 'plague_f',
  24: 'dragon',
  25: 'owl',
};
const PEOPLE_TOO = [22, 23]; // shown with the townsfolk in the picker, not the animals
// The two outer places (OUTER) are behind the scene's front objects (its crates, sacks and
// gifts): a grown figure shows from the waist up there, but a short one (a child, an animal)
// was mostly hidden, the cat all but its ears (found 2026-12-26). So a short figure takes one
// of the four open places while there is one, changing places with a grown figure if it must.
const SHORT_H = 200;
const OUTER = [2, 3];
const isShort = (fig) => VILLAGER_H[fig - 1] <= SHORT_H;
const CROWD_MS = 15 * 60 * 1000;
const crowdSpots = new Map(); // name → spot
/**
 * Perches (owner, 2026-12-29: "Can it be programmed to sit on top of scene objects?"): the raven
 * and the cat sit on a scene's things while there's room, and stand on the floor with the others
 * when there isn't. `at`: the middle of their feet, on the middle of the thing's top (px of the
 * scene's 1400 × 1050, read off its picture); `size`: as the floor's, bigger the nearer the
 * thing stands (0.91 and 1.02 there), so a cat in front is never smaller than one behind. A raven has
 * first pick, it being for coins: a cat makes way for one. `by`: the floor place
 * (SPOTS) partly behind it, which a newcomer takes last.
 */
const PERCH_W = 1400;
const PERCH_H = 1050;
const PERCHES = {
  courtyard: [
    { at: [314, 958], size: 1.12, by: 5 }, // the front barrel
    { at: [74, 826], size: 1.05, by: 3 }, // the crate
  ],
  christmas: [
    { at: [1314, 860], size: 1.12, by: 2 }, // the crates
    { at: [90, 860], size: 1.12, by: 3 },
  ],
  newyear: [
    { at: [1122, 976], size: 1.12 }, // the crate by the table
    { at: [297, 975], size: 1.12, by: 5 }, // the crate with the bow
  ],
};
// Where the middle of their feet is in their picture (across, down)
const CAT = 20;
const PERCHERS = { [CAT]: [0.5, 0.95], 21: [0.61, 0.925], 24: [0.62, 0.84], 25: [0.58, 0.95] };
const crowdPerches = new Map(); // name → perch
let perchScene = '';
/**
 * The townsfolk's names kept off one another: each starts over its own figure's head, and one
 * that would lie on another's (neighbours stand close, and a child's name starts lower) is
 * raised just clear of it, the lowest names placed first.
 */
function spreadNames() {
  const layer = $('ln-names');
  const H = layer?.clientHeight;
  if (!H) return;
  const labels = [...layer.children].filter((l) => l.offsetWidth);
  const W = layer.clientWidth;
  for (const l of labels) {
    l.style.bottom = `${l.dataset.bottom}%`;
    // (and kept inside the scene: a long name by its edge was cut off)
    const half = l.offsetWidth / 2 + 2;
    const x = (parseFloat(l.dataset.left) / 100) * W;
    l.style.left = `${(Math.min(Math.max(x, half), Math.max(W - half, half)) / W) * 100}%`;
  }
  const box = (l) => ({ x: l.offsetLeft - l.offsetWidth / 2, w: l.offsetWidth, h: l.offsetHeight });
  const placed = [];
  for (const l of labels.sort((p, q) => Number(p.dataset.bottom) - Number(q.dataset.bottom))) {
    const b = { ...box(l), y: (Number(l.dataset.bottom) / 100) * H };
    // (y: its bottom edge, up from the stage's floor; raised past each one it would touch)
    for (let moved = true, n = 0; moved && n < 8; n++) {
      moved = false;
      for (const o of placed) {
        if (
          b.x < o.x + o.w + 2 &&
          o.x < b.x + b.w + 2 &&
          b.y < o.y + o.h + 2 &&
          o.y < b.y + b.h + 2
        ) {
          b.y = o.y + o.h + 2;
          moved = true;
        }
      }
    }
    placed.push(b);
    l.style.bottom = `${(b.y / H) * 100}%`;
  }
}
// Again whenever the scene's size settles or changes: at the first draw the page may still be
// hidden or its font not yet loaded, so the names' sizes were wrong until the next stoke
// (owner, 2026-12-23), and on a resize or a turned phone
if ('ResizeObserver' in window && $('ln-names'))
  new ResizeObserver(spreadNames).observe($('ln-names'));
else window.addEventListener('resize', spreadNames);
document.fonts?.ready.then(spreadNames);
/**
 * Who sits where: a raven, dragon, owl or cat keeps its perch while it stays, and a newcomer takes a free
 * one (the newest first, those bought before cats). Everyone else, and those left over, are for the floor.
 */
function takePerches(here, figOf) {
  const scene = PERCHES[$('ln-app').dataset.lnTheme] ? $('ln-app').dataset.lnTheme : '';
  // (the first draw comes before the scene is known: places given then left one side empty)
  if (scene !== perchScene) {
    crowdPerches.clear();
    crowdSpots.clear();
  }
  perchScene = scene;
  const perches = PERCHES[scene] || [];
  for (const [name, i] of [...crowdPerches]) {
    const c = here.find((x) => x.name === name);
    if (!c || !perches[i] || !PERCHERS[figOf(c)]) crowdPerches.delete(name);
  }
  const waiting = [...here].reverse().filter((c) => PERCHERS[figOf(c)]);
  for (const bought of [true, false]) {
    for (const c of waiting) {
      if ((figOf(c) !== CAT) !== bought || crowdPerches.has(c.name)) continue;
      const on = new Map([...crowdPerches].map(([name, i]) => [i, name]));
      let i = perches.findIndex((_, n) => !on.has(n));
      if (i < 0 && bought) {
        i = perches.findIndex((_, n) => figOf(here.find((x) => x.name === on.get(n))) === CAT);
        if (i >= 0) crowdPerches.delete(on.get(i));
      }
      if (i >= 0) crowdPerches.set(c.name, i);
    }
  }
  return perches;
}
function drawCrowd() {
  const box = $('ln-crowd');
  const perched = $('ln-perched');
  if (!box || !perched) return;
  const b = state.data.beacon;
  const now = serverNow();
  const all = (b.crowd || []).filter((c) => now - c.at < CROWD_MS && VILLAGER_H[c.fig - 1]);
  // (their own: the one they chose shows at once; the live news doesn't say whose: by name)
  const figOf = (c) =>
    ((c.mine || c.name === state.data.me?.name) && state.data.villager?.worn) || c.fig;
  const perches = takePerches(all, figOf);
  // The floor is for the newest of the rest
  const here = all.filter((c) => !crowdPerches.has(c.name)).slice(-SPOTS.length);
  for (const name of [...crowdSpots.keys()])
    if (!here.some((c) => c.name === name)) crowdSpots.delete(name);
  const behind = new Set([...crowdPerches.values()].map((i) => perches[i].by));
  const order = SPOTS.map((_, i) => i).sort((p, q) => behind.has(p) - behind.has(q));
  for (const c of here) {
    if (crowdSpots.has(c.name)) continue;
    const free = order.find((i) => ![...crowdSpots.values()].includes(i));
    if (free !== undefined) crowdSpots.set(c.name, free);
  }
  // A short figure in an outer place: to a free open one, else places changed with a grown
  // figure on open floor (the one on its own side first, so nobody crosses the fire)
  for (const c of here) {
    const at = crowdSpots.get(c.name);
    if (!OUTER.includes(at) || !isShort(figOf(c))) continue;
    const taken = new Map([...crowdSpots].map(([name, i]) => [i, name]));
    const open = SPOTS.map((_, i) => i)
      .filter((i) => !OUTER.includes(i))
      .sort(
        (p, q) =>
          (SPOTS[q][0] < 0.5 === SPOTS[at][0] < 0.5) - (SPOTS[p][0] < 0.5 === SPOTS[at][0] < 0.5),
      );
    const empty = open.find((i) => !taken.has(i));
    const grown = open.find((i) => {
      const other = here.find((o) => o.name === taken.get(i));
      return other && !isShort(figOf(other));
    });
    if (empty !== undefined) crowdSpots.set(c.name, empty);
    else if (grown !== undefined) {
      crowdSpots.set(taken.get(grown), at);
      crowdSpots.set(c.name, grown);
    }
  }
  const want = new Map(
    all.filter((c) => crowdSpots.has(c.name) || crowdPerches.has(c.name)).map((c) => [c.name, c]),
  );
  const drawn = () => [...box.children, ...perched.children];
  for (const el of drawn()) if (!want.has(el.dataset.name)) el.remove();
  for (const [name, c] of want) {
    // (the live news doesn't say whose: by name then)
    const mine = c.mine || name === state.data.me?.name;
    // Their own: the one they chose shows at once (the others see it from their next stoke)
    const fig = figOf(c);
    const perch = perches[crowdPerches.get(name)];
    const spot = perch
      ? `${perchScene}-${crowdPerches.get(name)}` // (a perch's own, so a change of scene moves them)
      : String(crowdSpots.get(name));
    const was = drawn().find((el) => el.dataset.name === name);
    // (whose they are, as the game knows it: for the name's label, sceneName)
    const whose = c.al ? `${c.al}|${c.rk || 0}` : '';
    if (was && Number(was.dataset.fig) === fig && was.dataset.spot === spot) {
      was.dataset.whose = whose;
      continue;
    }
    was?.remove();
    const [x, y] = perch
      ? [perch.at[0] / PERCH_W, perch.at[1] / PERCH_H]
      : SPOTS[crowdSpots.get(name)];
    const left = x < 0.5;
    const el = document.createElement('div');
    el.className = `ln-villager${mine ? ' is-mine' : ''}`;
    el.dataset.name = name;
    el.dataset.whose = whose;
    el.dataset.fig = String(fig);
    el.dataset.spot = spot;
    el.dataset.side = left ? 'l' : 'r';
    el.style.left = `${x * 100}%`;
    el.style.bottom = `${(1 - y) * 100}%`;
    // Nearer ones a little bigger, and in front
    // (the size of an event's thief or trader: owner, 2026-12-23; neighbours overlap a little)
    const size = perch ? perch.size : 0.82 + 0.9 * (y - 0.7);
    el.style.height = `${33 * size * (VILLAGER_H[fig - 1] / 300)}%`;
    el.style.zIndex = String(Math.round(y * 100));
    if (perch) {
      el.classList.add('is-perched');
      // Its feet, not its picture's middle, are on the perch (the picture is turned on the right)
      const [across, down] = PERCHERS[fig];
      el.style.setProperty('--ln-feet-x', `${-(left ? across : 1 - across) * 100}%`);
      el.style.setProperty('--ln-feet-y', `${(1 - down) * 100}%`);
    } else if (y > 0.89) el.classList.add('is-near');
    const img = document.createElement('img');
    img.src = `/images/lantern/villagers/${fig}.webp`;
    img.alt = '';
    img.decoding = 'async';
    // Its shadow: the same picture, laid on the floor away from the fire (77-lantern.css)
    const shade = img.cloneNode();
    shade.className = 'ln-shade';
    el.append(shade, img);
    (perch ? perched : box).append(el);
  }
  // Their names in a layer of their own, over the brazier (the townsfolk stand behind it,
  // and it hid part of a name: owner, 2026-12-23)
  $('ln-names')?.replaceChildren(
    ...drawn().map((el) => {
      const label = document.createElement('span');
      label.className = `ln-villager-name${el.classList.contains('is-mine') ? ' is-mine' : ''}`;
      const shown = sceneName(el.dataset.name, el.dataset.whose);
      const badge = shown.rank === 5 ? 'crown' : shown.rank === 4 ? 'shield' : '';
      if (badge) {
        const mark = document.createElement('i');
        mark.className = `ln-name-rank is-r${shown.rank}`;
        mark.innerHTML = ic(badge);
        label.append(mark);
      }
      label.append(shown.text);
      label.title = el.dataset.name; // (the whole name, tag and rank, for a pointer or a long press)
      if (shown.color) {
        label.classList.add('has-colour');
        label.style.setProperty('--ln-al', shown.color);
      }
      label.dataset.side = el.dataset.side;
      label.dataset.left = String(parseFloat(el.style.left));
      label.style.left = el.style.left;
      label.dataset.bottom = String(parseFloat(el.style.bottom) + parseFloat(el.style.height));
      label.style.bottom = `${label.dataset.bottom}%`;
      return label;
    }),
  );
  spreadNames();
  drawHats();
  drawHeld();
  const more = all.length - want.size;
  box.dataset.more = more > 0 ? `+${more}` : '';
}

/** The Hearth's upgrades with their progress, and the boosters, with what the player can do. */
function drawShop() {
  const d = state.data;
  const shop = d.shop;
  if (!shop) return;
  const coins = d.me.coins || 0;
  for (const el of document.querySelectorAll('.ln-shop-coins')) el.textContent = tn('coins', coins);
  $('ln-hearth').innerHTML = shop.hearth
    .map((u) => {
      const pct = Math.round(u.step * Math.max(1, u.level) * 100);
      const top = !u.need;
      const gifts = top
        ? ''
        : shop.gifts
            .map(
              (n) =>
                `<button type="button" class="btn ln-give" data-upgrade="${esc(u.id)}" data-amount="${n}"${coins > 0 && !state.busy ? '' : ' disabled'}>${coinsBtn(t('give', { n }))}</button>`,
            )
            .join('');
      return `<li class="ln-upgrade" data-upgrade="${esc(u.id)}">
        <div class="ln-upgrade-head"><strong>${esc(upgradeName(u.id))}</strong><span class="ln-upgrade-level">${esc(t('hearth_level', { level: u.level, max: shop.max }))}</span></div>
        <p class="ln-upgrade-effect">${esc(t(`hearth_effect_${u.id}`, { n: pct }))}${u.level ? '' : ` <span class="ln-muted">${esc(t('hearth_from_one'))}</span>`}</p>
        <div class="ln-upgrade-track" role="progressbar" aria-label="${esc(upgradeName(u.id))}" aria-valuemin="0" aria-valuemax="${top ? 1 : u.need}" aria-valuenow="${top ? 1 : u.into}"><div class="ln-upgrade-fill" style="width:${top ? 100 : Math.round((u.into / u.need) * 100)}%"></div></div>
        <div class="ln-upgrade-foot"><span>${esc(top ? t('hearth_top') : t('hearth_next', { into: u.into, need: u.need, next: u.level + 1 }))}</span><span class="ln-gifts">${gifts}</span></div>
      </li>`;
    })
    .join('');
  const boost = d.me.boost;
  $('ln-boost-on').hidden = !boost;
  if (boost) {
    $('ln-boost-on').textContent = t('booster_on', {
      mult: num(boost.mult),
      when: relative(boost.until),
    });
  }
  $('ln-market').innerHTML = shop.boosters
    .map(
      (b) => `<li class="ln-booster">
        <div><strong>${esc(boosterName(b.id))}</strong><span class="ln-booster-line">${esc(t('booster_line', { mult: num(b.mult), time: length(b.hours * 3600 * 1000) }))}</span></div>
        <button type="button" class="btn ln-buy" data-booster="${esc(b.id)}"${!boost && coins >= b.cost && !state.busy ? '' : ' disabled'}>${coinsBtn(t('buy', { cost: b.cost }))}</button>
      </li>`,
    )
    .join('');
  drawTitles();
  drawTrader();
  drawFlames();
  drawLooks();
  drawEmberStyles();
  drawChars();
}

/** The sealed chest's symbols, a dial's settings in order (as Discord's, api/_bot_lantern.js). */
const CHEST_SYMS = ['🌙', '⭐', '🔥', '🗝️'];
let chestPicked = { at: 0, picks: [] };
/** What this player has set on the chest's dials so far (null: not yet), kept for this event. */
function chestPicks(ev) {
  if (chestPicked.at !== ev.at || chestPicked.picks.length !== ev.dials)
    chestPicked = { at: ev.at, picks: Array.from({ length: ev.dials }, () => null) };
  return chestPicked.picks;
}

/** An event's heading: "A gale is blowing!" and so on. */
const eventTitle = (ev) =>
  t(
    ev.rescue
      ? 'rescue_title'
      : {
          caravan: 'caravan_title',
          damp: 'damp_title',
          gale: 'gale_title',
          star: 'star_title',
          mallow: 'mallow_title',
          works: 'works_title',
          imps: 'imps_title',
          dragon: 'dragon_title',
          cat: 'cat_title',
          shadow: 'shadow_title',
          frozen: 'frozen_title',
          cracker: 'cracker_title',
          swap: 'swap_title',
          torches: 'torches_title',
          chest: 'chest_title',
        }[ev.kind] || 'thief_title',
  );

/** The event's box never shrinks while it runs, so nothing under it moves (owner, 2026-12-29). */
function holdBox(box, ev) {
  const high = `${innerWidth} ${ev.at}`;
  // (nor do its words, so its buttons stay where they are)
  const held = [$('ln-event-title'), $('ln-event-text'), box];
  for (const el of box.dataset.high === high ? [] : held) el.style.minHeight = '';
  box.dataset.high = high;
  for (const el of held) el.style.minHeight = `${Math.ceil(el.getBoundingClientRect().height)}px`;
}

/**
 * The event (a gale, an oil thief, a caravan or damp wood) while it runs: what to do. Once it
 * has ended, the box goes and its outcome is told once under the Stoke button (as Discord's
 * 📜 message, owner 2026-12-20), so finished events don't pile up.
 */
function drawEvent() {
  const box = $('ln-event');
  const ev = state.data.beacon.event;
  tellEnded(ev);
  drawEventArt(ev);
  // (the fireworks' stays while they're in the sky, the imps' until their last
  // snowball lands, the cat's until it's out: its outcome takes its place)
  const open = Boolean(
    ev?.on ||
    worksUp(ev) ||
    (ev?.kind === 'imps' && impsBusy(ev)) ||
    catLeaping(ev) ||
    shadeTold(ev) ||
    iceBreaking(ev) ||
    crackBusy(ev) ||
    swapOpening(ev),
  );
  box.hidden = !open;
  if (
    !['imps', 'dragon', 'cat', 'shadow', 'frozen', 'cracker', 'swap'].includes(ev?.kind) ||
    !open
  ) {
    $('ln-event-said').textContent = '';
    for (const el of [$('ln-event-title'), $('ln-event-text'), box]) el.style.minHeight = '';
  }
  if (!open) return void ($('ln-event-acts').innerHTML = '');
  box.dataset.on = 'true';
  box.dataset.kind = ev.kind;
  const acts = $('ln-event-acts');
  const until = relative(ev.until);
  const btn = (ev2, cls, label) =>
    `<button type="button" class="btn ${cls} ln-ev-btn" data-ev="${ev2}">${label}</button>`;
  if (ev.kind === 'caravan') {
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = [
      ev.rescue
        ? t('rescue_text', {
            oil: ev.oil,
            level: ev.level,
            have: ev.have,
            need: ev.need,
            when: until,
          })
        : t('caravan_text2', { oil: ev.oil, have: ev.have, need: ev.need, when: until }),
      ev.mine ? t('caravan_mine', { n: ev.mine }) : '',
    ]
      .filter(Boolean)
      .join(' ');
    acts.innerHTML =
      btn(
        'chip',
        'btn-primary',
        `${icon('pouch', 81, 96)} ${esc(t('caravan_btn', { n: ev.chip }))} (${ev.have}/${ev.need})`,
      ) +
      // Sent away by enough players (each once)
      (!ev.mySkip
        ? btn(
            'skip',
            'btn-secondary',
            `👋 ${esc(t('rescue_skip_btn'))} (${ev.skip}/${ev.skipNeed})`,
          )
        : '');
  } else if (ev.kind === 'damp') {
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = ev.mine
      ? t('damp_mine', { have: ev.have, need: ev.need })
      : t('damp_text', { have: ev.have, need: ev.need, cost: ev.cost, when: until });
    acts.innerHTML =
      (ev.mine
        ? ''
        : btn('dry', 'btn-primary', `🪵 ${esc(t('damp_btn'))} (${ev.have}/${ev.need})`)) +
      btn(
        'kindling',
        'btn-secondary',
        `${icon('kindling', 109, 72)} ${esc(t('kindling_btn', { cost: ev.cost }))}`,
      );
  } else if (ev.kind === 'star') {
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = t(ev.mine ? 'star_mine' : 'star_text', {
      have: ev.have,
      when: until,
    });
    acts.innerHTML = !ev.mine
      ? btn('wish', 'btn-primary', `${icon('star-small', 96, 96)} ${esc(t('star_btn'))}`)
      : '';
  } else if (ev.kind === 'mallow') {
    // What each stage brings, in pictures; how far it's toasted is for the player to see (owner,
    // 2026-12-29: no timer, "relying on visuals and guesswork")
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = ev.mine
      ? t('mallow_mine', { have: ev.have })
      : t('mallow_better');
    acts.innerHTML =
      `<ol class="ln-toasting">${ev.pays
        .map((p, i) => {
          const name = esc(t(MALLOW_NAMES[i]));
          return `<li><img src="${EVENT_ART}mallow-${i}-small.webp" alt="${name}" title="${name}" width="96" height="136"><span>🪙 ${p.coins}${p.sticker ? ' 🎁' : ''}</span></li>`;
        })
        .join('')}</ol>` + (ev.mine ? '' : btn('grab', 'btn-primary', esc(t('mallow_btn'))));
  } else if (ev.kind === 'works') {
    // A button a colour: its rocket, and how many have picked it
    const gone = worksTime(ev) >= 0;
    $('ln-event-title').textContent = gone ? t('works_fly') : eventTitle(ev);
    $('ln-event-text').textContent = gone
      ? ''
      : t(ev.mine ? 'works_mine' : 'works_text', { when: until, coins: ev.bonus });
    const off = Boolean(ev.mine) || gone;
    acts.innerHTML = ev.colours
      .map((id, i) => {
        const label = esc(t('works_picked', { colour: t(`works_${id}`), n: ev.counts[i] }));
        const mine = ev.mine === i + 1 ? ' is-mine' : '';
        return `<button type="button" class="btn ln-ev-btn ln-rocket${mine}" data-ev="rocket" data-spot="${i}" style="--c: rgb(${WORKS_RGB[id]})" aria-label="${label}" title="${esc(t(`works_${id}`))}"${off ? ' disabled' : ''}><img src="${EVENT_ART}rocket-${id}.webp" alt="" width="37" height="96"><b>${ev.counts[i] || ''}</b></button>`;
      })
      .join('');
  } else if (ev.kind === 'imps') {
    // A button an imp: its face, and the hits it still takes when more than one; then this
    // player's snowballs. (The imps themselves can be pressed too: pressImp)
    const gone = impsTime(ev) >= 0;
    $('ln-event-title').textContent = gone ? t('imps_fly') : eventTitle(ev);
    const text = $('ln-event-text');
    if (gone) text.style.minHeight ||= `${text.offsetHeight}px`; // (the buttons stay where they were)
    text.textContent = gone ? '' : t(ev.left ? 'imps_text' : 'imps_mine', { when: until });
    acts.innerHTML =
      ev.need
        .map((n, i) => {
          const colour = t(`works_${ev.colours[i]}`);
          const label = esc(n ? t('imps_need', { colour, n }) : t('imps_gone', { colour }));
          const off = !n || !ev.left || gone;
          return `<button type="button" class="btn ln-ev-btn ln-imp${n ? '' : ' is-gone'}" data-ev="snowball" data-spot="${i}" style="--c: rgb(${IMPS[i].rgb}); --i: ${i}" aria-label="${label}"${off ? ' disabled' : ''}><i></i><b>${n > 1 ? n : n ? '' : '✓'}</b></button>`;
        })
        .join('') +
      `<span class="ln-balls" role="img" aria-label="${esc(t('imps_left', { n: ev.left }))}">${Array.from({ length: ev.balls }, (_, i) => `<i${i < ev.left ? '' : ' class="is-thrown"'}></i>`).join('')}</span>`;
    holdBox(box, ev);
  } else if (ev.kind === 'cat') {
    // A button a place, by its picture (the places themselves can be pressed too: pressCat)
    const over = !ev.on || catTime(ev) >= 0;
    $('ln-event-title').textContent = ev.on ? eventTitle(ev) : t('cat_out');
    $('ln-event-text').textContent = !ev.on
      ? ''
      : t(ev.mine ? 'cat_mine' : 'cat_text', { when: until });
    acts.innerHTML = ev.places
      .map((id, i) => {
        const cls = `${ev.mine === i + 1 ? ' is-mine' : ''}${ev.home === i ? ' is-home' : ''}`;
        const name = esc(t(`cat_${id}`));
        return `<button type="button" class="btn ln-ev-btn ln-hide${cls}" data-ev="cat" data-spot="${i}" aria-label="${name}" title="${name}" aria-pressed="${ev.mine === i + 1}"${ev.mine || over ? ' disabled' : ''}><img src="${EVENT_ART}hide-${i}.webp" alt="" width="300" height="${[390, 350, 303, 333][i]}"></button>`;
      })
      .join('');
    holdBox(box, ev);
  } else if (ev.kind === 'shadow') {
    // A button a name; once it's told, the right one lit
    const name = ev.on ? '' : ev.choices[ev.home];
    const right = ev.mine === ev.home + 1;
    $('ln-event-title').textContent = ev.on ? eventTitle(ev) : t('shadow_was', { name });
    $('ln-event-text').textContent = ev.on
      ? t(ev.mine ? 'shadow_mine' : 'shadow_text', { when: until })
      : ev.mine
        ? t(right ? 'shadow_right' : 'shadow_wrong', { coins: ev.bonus })
        : '';
    acts.innerHTML = ev.choices
      .map((who, i) => {
        const cls = `${ev.mine === i + 1 ? ' is-mine' : ''}${!ev.on && ev.home === i ? ' is-right' : ''}`;
        const off = ev.mine || !ev.on || serverNow() >= ev.until;
        return `<button type="button" class="btn ln-ev-btn ln-who${cls}" data-ev="shadow" data-spot="${i}" aria-pressed="${ev.mine === i + 1}"${off ? ' disabled' : ''}>${esc(who)}</button>`;
      })
      .join('');
    holdBox(box, ev);
  } else if (ev.kind === 'frozen') {
    // No button: stoking melts it. How much of it is gone, in a bar (kept, so that it slides)
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = t(ev.mine ? 'frozen_mine' : 'frozen_text', { when: until });
    if (!acts.querySelector('.ln-melt'))
      acts.innerHTML = '<div class="ln-melt"><i></i><b></b></div>';
    acts.querySelector('.ln-melt i').style.width = `${ev.melt}%`;
    acts.querySelector('.ln-melt b').textContent = t('frozen_pct', { pct: ev.melt });
    holdBox(box, ev);
  } else if (ev.kind === 'cracker') {
    // One button: an end held out, or the other end of whoever's is held out; none once theirs is
    const mine = crackMine(ev);
    const name = ev.holder;
    $('ln-event-title').textContent = ev.on ? eventTitle(ev) : t('cracker_bang');
    $('ln-event-text').textContent = !ev.on
      ? ev.last && !ev.last.names[1]
        ? t('cracker_villager', { name: ev.last.names[0] })
        : ''
      : mine === 1
        ? t('cracker_holding', { when: until })
        : mine
          ? t(name ? 'cracker_done' : 'cracker_done_free', { name })
          : t(name ? 'cracker_waits' : 'cracker_free', { name, when: until });
    acts.innerHTML =
      (mine || !ev.on
        ? ''
        : btn(
            'cracker',
            'btn-primary',
            `🎉 ${esc(name ? t('cracker_pull_btn', { name }) : t('cracker_hold_btn'))}`,
          )) +
      `<span class="ln-crk-count">${ev.pulled ? esc(t('cracker_count', { n: ev.pulled })) : ''}</span>`;
    holdBox(box, ev);
  } else if (ev.kind === 'swap') {
    // A button a wrapping, until this player's gift is in; opened, whose they have and what's in it
    const { got } = ev;
    $('ln-event-title').textContent = ev.on ? eventTitle(ev) : t('swap_open');
    $('ln-event-text').textContent = ev.on
      ? t(ev.mine ? 'swap_mine' : 'swap_text', { cost: ev.cost, when: until })
      : got
        ? got.from
          ? t('swap_from', { name: got.from })
          : t('swap_from_merchant')
        : t('swap_over', { n: ev.have });
    if (!ev.on) $('ln-event-said').textContent = got ? `+${got.coins} 🪙` : '';
    acts.innerHTML =
      (ev.on && !ev.mine
        ? ev.wraps
            .map(
              (id, i) =>
                `<button type="button" class="btn ln-ev-btn ln-swp-btn" data-ev="swap" data-spot="${i}"><i style="${wrapAt(i)}"></i>${esc(t(`swap_${id}`))}</button>`,
            )
            .join('')
        : '') +
      `<span class="ln-crk-count">${ev.on && ev.have ? esc(t('swap_count', { n: ev.have })) : ''}</span>`;
    holdBox(box, ev);
  } else if (ev.kind === 'dragon') {
    // One button: what the next handful brings, or what this player has; Kek's is the ride
    const titles = ['dragon_title', 'dragon_title_1', 'dragon_title_2'];
    $('ln-event-title').textContent = ev.rode
      ? t('dragon_rode', { name: ev.rode.name })
      : t(titles[ev.stage]);
    $('ln-event-text').textContent = t(ev.rode ? 'dragon_rode_text' : 'dragon_text');
    const took = ev.rode ? ev.mySafe && ev.pay : ev.mine;
    acts.innerHTML = ev.ride
      ? btn('hoard', 'btn-primary', esc(t('dragon_ride')))
      : `<button type="button" class="btn btn-primary ln-ev-btn ln-take" data-ev="hoard"${took ? ' disabled' : ''}>${coinsBtn(took ? t('dragon_took', { n: took }) : t('dragon_btn', { n: ev.pay }))}</button>`;
    holdBox(box, ev);
  } else if (ev.kind === 'chest') {
    // The sealed chest: every try and its answer, the three dials, and the button that tries
    // the setting. What's picked is kept here between redraws (chestPicks), per event
    const picks = chestPicks(ev);
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = [
      t(ev.trial ? 'chest_text_trial' : 'chest_text', {
        coins: ev.coins,
        when: until,
      }),
      ev.left > 1
        ? t('chest_left_two')
        : ev.left === 1
          ? t('chest_left_one')
          : t('chest_left_none', { again: ev.again }),
    ].join(' ');
    const tries = ev.tries.length
      ? `<ol class="ln-chest-tries" aria-label="${esc(t('chest_tries'))}">${ev.tries
          .map(
            (x) =>
              `<li><span class="ln-chest-code" aria-hidden="true">${x.guess.map((d) => CHEST_SYMS[d]).join(' ')}</span><span class="ln-chest-said">${esc(x.guess.map((d) => t(`chest_sym_${d}`)).join(', '))}: </span><span class="ln-chest-right">${esc(t('chest_right', { right: x.right, need: ev.dials }))}</span><span class="ln-chest-who">${esc(x.name)}</span></li>`,
          )
          .join('')}</ol>`
      : `<p class="ln-chest-none">${esc(t('chest_no_tries'))}</p>`;
    const dials = ev.left
      ? `<div class="ln-chest-dials">${picks
          .map(
            (cur, i) =>
              `<div class="ln-chest-dial" role="group" data-n="${i + 1}" aria-label="${esc(t('chest_dial', { n: i + 1 }))}">${CHEST_SYMS.map(
                (sym, k) =>
                  `<button type="button" class="ln-dial-btn" data-ev="dial" data-spot="${i}-${k}" aria-pressed="${cur === k ? 'true' : 'false'}" aria-label="${esc(t('chest_dial_opt', { n: i + 1, name: t(`chest_sym_${k}`) }))}">${sym}</button>`,
              ).join('')}</div>`,
          )
          .join(
            '',
          )}</div><button type="button" class="btn btn-primary ln-ev-btn" data-ev="chest"${picks.every((x) => x !== null) ? '' : ' disabled'}>${icon('lock', 84, 96)} ${esc(t('chest_btn'))}</button>`
      : '';
    acts.innerHTML = `<div class="ln-chest">${tries}${dials}</div>`;
  } else if (ev.kind === 'torches') {
    // The signal lanterns hang over the fire (drawSignal): pressed there. Nothing is hidden, so
    // they show even with no press left (off then), and every press redraws them for everyone
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = [
      t(ev.trial ? 'torches_text_trial' : 'torches_text', {
        oil: ev.oil,
        moves: ev.moves,
        when: until,
      }),
      ev.left > 1
        ? t('torches_left_two')
        : ev.left === 1
          ? t('torches_left_one')
          : t('torches_left_none', { again: ev.again }),
      ev.left ? t('torches_tap') : '',
    ]
      .filter(Boolean)
      .join(' ');
    acts.innerHTML = '';
  } else if (ev.kind === 'gale') {
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = ev.mine
      ? t('gale_mine', { have: ev.have, need: ev.need })
      : t('gale_text', { have: ev.have, need: ev.need, when: until });
    acts.innerHTML = !ev.mine
      ? `<button type="button" class="btn btn-primary ln-ev-btn" data-ev="shield">🛡️ ${esc(t('gale_btn'))} (${ev.have}/${ev.need})</button>`
      : '';
  } else {
    $('ln-event-title').textContent = eventTitle(ev);
    $('ln-event-text').textContent = ev.mySearch
      ? t('thief_mine')
      : t('thief_text', { n: ev.perMinute, when: until });
    acts.innerHTML = !ev.mySearch
      ? Array.from(
          { length: ev.spots },
          (_, i) =>
            `<button type="button" class="btn btn-secondary ln-ev-btn" data-ev="search" data-spot="${i}" aria-label="${esc(t('thief_barrel', { n: i + 1 }))}"${ev.searched.includes(i) ? ' disabled' : ''}><img class="ln-barrel" src="${EVENT_ART}barrel.webp" alt="" width="17" height="24"><span>${i + 1}</span></button>`,
        ).join('')
      : '';
  }
}

/** How an ended event went, a line each: the outcome, then the stickers helpers found. */
function eventOutcome(ev) {
  const names = (ev.names || []).join(', ');
  const solved = ev.result === 'solved';
  const line =
    ev.kind === 'caravan'
      ? ev.rescue
        ? solved
          ? t('rescue_bought', { level: ev.level, names })
          : t(ev.skipped ? 'rescue_sent' : 'rescue_left')
        : solved
          ? t('caravan_bought', { oil: ev.oil, names })
          : ev.skipped
            ? t('caravan_sent')
            : t(ev.names.length ? 'caravan_left_xp' : 'caravan_left_none')
      : ev.kind === 'damp'
        ? ev.kindling
          ? t('damp_kindled', { name: ev.kindling })
          : solved
            ? t('damp_dried', { names })
            : t('damp_passed')
        : ev.kind === 'star'
          ? solved
            ? t('star_faded', { have: ev.have })
            : t('star_missed')
          : ev.kind === 'mallow'
            ? mallowOutcome(ev)
            : ev.kind === 'works'
              ? solved
                ? t('works_over', {
                    colours: ev.faves.map((c) => t(`works_${ev.colours[c]}`)).join(', '),
                    coins: ev.bonus,
                    names,
                  })
                : t('works_none')
              : ev.kind === 'imps'
                ? impsOutcome(ev, names)
                : ev.kind === 'dragon'
                  ? dragonOutcome(ev)
                  : ev.kind === 'cat'
                    ? catOutcome(ev, names)
                    : ev.kind === 'shadow'
                      ? shadeOutcome(ev, names)
                      : ev.kind === 'frozen'
                        ? solved
                          ? t('frozen_free', { coins: ev.coins, names })
                          : t('frozen_left')
                        : ev.kind === 'cracker'
                          ? crackOutcome(ev, names)
                          : ev.kind === 'swap'
                            ? swapOutcome(ev)
                            : ev.kind === 'torches'
                              ? solved
                                ? t(ev.trial ? 'torches_lit_trial' : 'torches_lit', {
                                    oil: ev.oil,
                                    names,
                                  })
                                : t('torches_dark')
                              : ev.kind === 'chest'
                                ? chestOutcome(ev, solved, names)
                                : ev.kind === 'gale'
                                  ? solved
                                    ? t('gale_calmed', { names })
                                    : t('gale_passed')
                                  : ev.caught
                                    ? t('thief_caught', {
                                        name: ev.caught.name,
                                        n: ev.caught.stolen,
                                      })
                                    : t('thief_escaped');
  // (a wish's or a grab's own sticker was told with it: again here, it would read as a second one)
  const gifts = (ev.gifts || [])
    .filter((g) => !(g.mine && (OWN_GIFTS.includes(ev.kind) || crackTold(ev))))
    .map((g) => {
      const s = state.data.stickers.find((x) => x.id === g.sticker);
      return t(g.mine ? 'event_gift_mine' : 'event_gift', {
        name: g.name,
        sticker: s?.name || g.sticker,
        rarity: rarityName(g.rarity),
      });
    });
  return [`📜 ${line}`, ...gifts];
}

/**
 * An ended event's outcome is told once on this device (remembered, so a reload doesn't bring a
 * notice back that was already shown or closed; owner, 2026-12-20).
 */
const TOLD_END_KEY = 'ln-told-end';
function toldEnd(at) {
  state.toldEnd = at;
  if (prac.real) return; // (a practice event's isn't remembered)
  try {
    localStorage.setItem(TOLD_END_KEY, String(at));
  } catch {
    // (this page only)
  }
}

// Events whose stickers are found by a player's own press, and told with it
const OWN_GIFTS = ['star', 'mallow', 'dragon'];
/** An ended event is told this long after its end to a page that didn't see it run. */
const ENDED_TELL_MS = 5 * 60 * 1000;

/**
 * An event has ended: its outcome told once under the Stoke button, with the player's own
 * sticker's picture if a helper's gift was theirs. Told if this page saw it run or it ended
 * a moment ago (not an old one on opening the page); a press that ended it tells it itself.
 */
function tellEnded(ev) {
  if (ev?.on) state.evRunning = ev.at;
  // (how the fireworks went is told as the favourite fills the sky, not before)
  if (worksUp(ev) && worksTime(ev) < worksPlan(ev).finale) return;
  // (nor how the snowball fight did before its last snowball has landed)
  if (ev?.kind === 'imps' && !ev.on && impsBusy(ev)) return;
  // (nor where the cat was before it's out)
  if (catLeaping(ev)) return;
  // (the shadow's box tells first whose it was)
  if (shadeTold(ev)) return;
  // (nor who has the sticker before the ice has burst)
  if (iceBreaking(ev)) return;
  // (nor how the crackers went before the last one's bang is over)
  if (crackBusy(ev)) return;
  // (the gift swap's box tells first whose gift they have)
  if (swapOpening(ev)) return;
  if (!ev || ev.on || state.toldEnd === ev.at || stored(TOLD_END_KEY) === String(ev.at)) return;
  toldEnd(ev.at);
  if (state.evRunning !== ev.at && serverNow() - (ev.ended || 0) > ENDED_TELL_MS) return;
  const g =
    OWN_GIFTS.includes(ev.kind) || crackTold(ev) ? null : (ev.gifts || []).find((x) => x.mine);
  if (g && state.toldGift !== ev.at) markNew(g.sticker);
  tell(
    eventOutcome(ev),
    ev.result === 'solved' ? 'ok' : '',
    'ln-toast',
    g ? [{ id: g.sticker }] : [],
    true,
  );
}

const EVENT_ART = '/images/lantern/events/';
/** A small event picture on a button (the barrel, the coin pouch, the kindling). */
const icon = (name, w, h) =>
  `<img class="ln-barrel" src="${EVENT_ART}${name}.webp" alt="" width="${Math.round((w * 24) / h)}" height="24">`;

/** Where the cat was, and who guessed right. */
const catOutcome = (ev, names) =>
  `${t(`cat_was_${ev.places[ev.home]}`)} ${names ? t('cat_right', { names, coins: ev.bonus }) : t('cat_nobody')}`;

/** Whose the shadow was, and who guessed right. */
const shadeOutcome = (ev, names) =>
  `${t('shadow_over', { name: ev.choices[ev.home] })} ${names ? t('cat_right', { names, coins: ev.bonus }) : t('cat_nobody')}`;

/** How the dragon's visit ended, and who has gold from it. */
function dragonOutcome(ev) {
  const names = ev.takers.map((x) => `${x.name} +${x.coins}`).join(', ');
  const how = ev.woke
    ? ev.woke.mine
      ? t('dragon_caught')
      : t('dragon_woke', { name: ev.woke.name })
    : t(ev.rode ? 'dragon_gone' : 'dragon_slept');
  return names ? `${how} ${t('dragon_gold', { names })}` : how;
}

/** How the snowball fight ended: how many were sent off, and what the others cost the fire. */
function impsOutcome(ev, names) {
  const all = ev.colours.length;
  const how = !ev.sent
    ? t('imps_none')
    : ev.sent === all
      ? t('imps_all', { names, coins: ev.coins })
      : t('imps_some', { sent: ev.sent, all, names, coins: ev.coins });
  return ev.oil ? `${how} ${t('imps_oil', { oil: ev.oil })}` : how;
}

/** How the marshmallow ended: it burned, and who had grabbed theirs at each stage. */
function mallowOutcome(ev) {
  if (!ev.have) return t('mallow_none');
  const who = ev.grabs.map((names, i) =>
    names.length ? `${MALLOW_MARKS[i]} ${names.join(', ')}` : '',
  );
  return `${t('mallow_burned')} ${who.filter(Boolean).reverse().join(' · ')}`;
}
// The marshmallow's stages, and the mark each has in the outcome (as Discord's)
const MALLOW_NAMES = ['mallow_pale', 'mallow_golden', 'mallow_brown'];
const MALLOW_MARKS = ['⚪', '🟡', '🟤'];
const MALLOW_BURN_MS = 20 * 1000; // how long the page shows it burning
let mallowHeard = { at: 0, since: 0 }; // when this page heard that a marshmallow (`at`) burned
/**
 * Whether the marshmallow has just caught fire (not at a cold beacon). Counted from when this
 * page hears of it, up to a minute after it happened: counted from the burning itself, most
 * pages heard too late and never showed it (owner, 2026-12-29). The server says for how long
 * it's still news (`burning`).
 */
const mallowBurning = (ev) => {
  if (ev?.kind !== 'mallow' || ev.on || !ev.burning || !(fuelNow() > 0)) return false;
  // (a spark round hides it: its moment waits until the round is over)
  const hidden = Boolean(state.round && !state.round.over);
  if (hidden || mallowHeard.at !== ev.at) mallowHeard = { at: ev.at, since: Date.now() };
  return Date.now() - mallowHeard.since < MALLOW_BURN_MS;
};
/** How far it has gone from one moment to another, 0 to 1, starting and ending gently. */
const eased = (from, to) => {
  const x = Math.min(1, Math.max(0, (serverNow() - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
/**
 * The marshmallow held over the fire, each second: the golden picture fades in over the pale one
 * and the brown over that, each whole when its stage begins (what a grab brings is the server's
 * to say). Once it's over its top catches fire and the black spreads down it, for a moment: always
 * the ordinary flame's shape, in the fire's colour (images/lantern/events/mallow-fire/<look>).
 */
function drawMallow(ev = state.data?.beacon.event) {
  const box = $('ln-mallow');
  const mine = ev?.kind === 'mallow';
  const burning = mallowBurning(ev);
  const shown = mine && (ev.on || burning);
  if (box.hidden !== !shown) box.hidden = !shown;
  if (!shown) return;
  // Its pictures and its flame's, fetched when there's first a marshmallow
  for (const img of box.querySelectorAll('img[data-src]')) {
    img.src = img.dataset.src;
    delete img.dataset.src;
  }
  // (its first moment on this page isn't faded to)
  if (box.dataset.at !== String(ev.at)) {
    box.dataset.at = ev.at;
    box.classList.add('is-new');
    setTimeout(() => box.classList.remove('is-new'), 100);
  }
  // (caught while watched, it catches fire; otherwise it's already alight)
  if (burning !== box.classList.contains('is-burnt')) {
    box.classList.toggle('is-catching', burning && !box.classList.contains('is-new'));
    box.classList.toggle('is-burnt', burning);
  }
  const look = $('ln-app').dataset.lnFlame || '';
  const flame = $('ln-mallow-fire');
  const fire = `${EVENT_ART}mallow-fire/${look || 'fire'}.webp`;
  if (flame.getAttribute('src') !== fire) flame.src = fire;
  const [golden, brown] = [eased(ev.warm, ev.turns[1]), eased(ev.turns[1], ev.turns[2])];
  const [, gold, dark] = box.querySelectorAll('img');
  gold.style.opacity = golden.toFixed(3);
  dark.style.opacity = brown.toFixed(3);
}

// The fireworks (api/_lantern_events.js, 'works'; js/lantern-fireworks.js): the rockets drawn, each with when it
// was first seen, and what has been done for the event begun `at`
const works = {
  at: 0,
  raf: 0,
  seen: [],
  key: '',
  plan: null,
  up: false,
  told: false,
  asked: false,
};
const DROP_IN_MS = 250; // a new rocket is set down in the snow
/** Seconds since they went up (before: below 0). */
const worksTime = (ev) => (serverNow() - ev.until) / 1000;
/** The show of the rockets standing now: the favourites as counted here until the server says. */
function worksPlan(ev) {
  const most = Math.max(...ev.counts);
  const faves = ev.faves.length
    ? ev.faves
    : ev.counts.flatMap((n, c) => (n && n === most ? [c] : []));
  const key = `${ev.at}:${ev.rockets.join('')}:${faves.join('')}`;
  if (works.key !== key) Object.assign(works, { key, plan: worksShow(ev.rockets, faves) });
  return works.plan;
}
/** Whether they're in the sky now. */
const worksUp = (ev) => {
  if (ev?.kind !== 'works' || !ev.have) return false;
  const s = worksTime(ev);
  return s >= 0 && s < worksPlan(ev).end;
};

/**
 * The fireworks on the scene: a rocket in the snow for each colour picked, then, at the moment
 * the event ends, all of them up and the favourite colour filling the sky. Drawn once when a
 * rocket comes, and every frame only while something moves. With less motion asked for, the
 * favourite's bursts are shown still.
 */
function drawWorks(ev = state.data?.beacon.event) {
  const box = $('ln-works');
  const up = worksUp(ev);
  const shown = ev?.kind === 'works' && (up || (ev.on && worksTime(ev) < 0));
  $('ln-app').classList.toggle('has-works', shown);
  if (box.hidden !== !shown) box.hidden = !shown;
  if (ev?.kind === 'works' && works.at !== ev.at) {
    // (those already there when the page opened stand there)
    Object.assign(works, { at: ev.at, up: false, told: false, asked: false });
    works.seen = ev.rockets.map(() => 0);
  }
  if (!shown) return;
  while (works.seen.length < ev.rockets.length) works.seen.push(Date.now());
  if (up && !works.up) {
    works.up = true;
    drawEvent(); // (its words change, its buttons go off)
  }
  if (!works.raf) works.raf = requestAnimationFrame(worksFrame);
}

function worksFrame() {
  works.raf = 0;
  const ev = state.data?.beacon.event;
  const box = $('ln-works');
  if (box.hidden || ev?.kind !== 'works') return;
  const s = worksTime(ev);
  paintWorks(box, ev, s);
  if (s >= 0 && worksUp(ev)) {
    // How it went, from the server (it may not have said yet), told as the finale begins
    if (s > 1.5 && ev.on && !works.asked) {
      works.asked = true;
      check();
    }
    if (!ev.on && !works.told && s >= worksPlan(ev).finale) {
      works.told = true;
      tellEnded(ev);
    }
  } else if (s >= 0) return void drawEvent(); // over: the box and the canvas go
  const moving = s > -1.2 || works.seen.some((at) => Date.now() - at < DROP_IN_MS + 50);
  if (moving && !document.hidden) works.raf = requestAnimationFrame(worksFrame);
}

const rocketArt = {};
/** A colour's rocket picture, fetched when first needed (the scene drawn again once it's here). */
function rocketPic(id) {
  if (!rocketArt[id]) {
    rocketArt[id] = new Image();
    rocketArt[id].onload = () => drawWorks();
    rocketArt[id].src = `${EVENT_ART}rocket-${id}.webp`;
  }
  return rocketArt[id].naturalWidth ? rocketArt[id] : null;
}

function paintWorks(box, ev, s) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(box.clientWidth * dpr);
  const h = Math.round(box.clientHeight * dpr);
  if (!w) return;
  if (box.width !== w || box.height !== h) Object.assign(box, { width: w, height: h });
  const g = box.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.scale(w / SCENE_W, h / SCENE_H);
  const still = calm();
  const plan = worksPlan(ev);
  const rockets = s < -0.6 ? standing(ev.rockets) : still && s >= 0 ? [] : plan.rockets;
  const order = rockets.map((r, i) => ({ ...r, i })).sort((a, b) => a.y - b.y);
  for (const r of order) {
    const p = r.go === undefined ? { ...r, turn: 0, size: 1, up: 0 } : rocketAt(r, s);
    const pic = p && rocketPic(ev.colours[r.c]);
    if (!pic) continue;
    const inn = still ? 1 : Math.min(1, (Date.now() - (works.seen[r.i] || 0)) / DROP_IN_MS);
    const part = p.up ? 1 : ROCKET_SHOWN;
    const high = (p.up ? ROCKET_H / ROCKET_SHOWN : ROCKET_H) * p.size;
    const wide = ((high / part) * pic.naturalWidth) / pic.naturalHeight;
    g.save();
    g.globalAlpha = inn;
    if (!p.up) {
      // Its shadow, and the snow heaped at its foot
      g.fillStyle = 'rgba(8, 12, 26, 0.32)';
      oval(g, p.x + 6, p.y + 2, 26, 7);
    }
    // (it trembles as its fuse burns)
    const shake = !still && !p.up && s > r.go - 0.5 ? Math.sin(s * 60) * 1.6 : 0;
    g.translate(p.x + shake, p.y - (1 - inn) * 70);
    g.rotate((p.turn * Math.PI) / 180);
    g.drawImage(
      pic,
      0,
      0,
      pic.naturalWidth,
      pic.naturalHeight * part,
      -wide / 2,
      -high,
      wide,
      high,
    );
    g.restore();
    if (!p.up) {
      g.globalAlpha = inn;
      g.fillStyle = 'rgb(188, 200, 222)';
      oval(g, p.x, p.y + 1, 10, 4.5);
      g.fillStyle = 'rgb(226, 233, 246)';
      oval(g, p.x, p.y - 0.5, 7, 3.2);
      g.globalAlpha = 1;
    }
  }
  if (s < -0.6) return;
  g.globalCompositeOperation = 'lighter';
  g.lineCap = 'round';
  if (!still) for (const r of plan.rockets) paintTrail(g, trailAt(r, s));
  // (with less motion: the favourite's bursts, open)
  for (const b of plan.bursts) {
    if (!still) paintBurst(g, burstAt(b, s));
    else if (s >= 0 && b.at >= plan.finale) paintBurst(g, burstAt(b, b.at + 0.75));
  }
  g.globalCompositeOperation = 'source-over';
}

const oval = (g, x, y, rx, ry) => {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, 7);
  g.fill();
};

function paintTrail(g, trail) {
  if (!trail) return;
  for (const d of trail.dots) {
    g.fillStyle = `rgba(255, 190, 90, ${(d.a * 0.8).toFixed(2)})`;
    oval(g, d.x, d.y, d.r, d.r);
  }
  g.strokeStyle = `rgba(255, 215, 130, ${trail.a.toFixed(2)})`;
  g.lineWidth = 2;
  g.beginPath();
  for (const [x1, y1, x2, y2] of trail.rays) {
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
  }
  g.stroke();
}

function paintBurst(g, b) {
  if (!b) return;
  const rgb = b.rgb.join(', ');
  // Its light on the sky round it
  const glow = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 2.6);
  glow.addColorStop(0, `rgba(${rgb}, ${(0.34 * b.light).toFixed(3)})`);
  glow.addColorStop(0.4, `rgba(${rgb}, ${(0.13 * b.light).toFixed(3)})`);
  glow.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = glow;
  g.fillRect(b.x - b.r * 2.6, b.y - b.r * 2.6, b.r * 5.2, b.r * 5.2);
  for (const l of b.lines) {
    g.beginPath();
    for (const [x1, y1, x2, y2] of l.d) {
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
    }
    // (a wide faint stroke under the thin one: its glow)
    g.strokeStyle = `rgba(${rgb}, ${(l.a * 0.2).toFixed(2)})`;
    g.lineWidth = l.w * 4;
    g.stroke();
    g.strokeStyle = `rgba(${rgb}, ${l.a.toFixed(2)})`;
    g.lineWidth = l.w;
    g.stroke();
  }
  const bright = b.rgb.map((v) => Math.round(v * 0.6 + 255 * 0.4)).join(', ');
  for (const l of b.heads) {
    g.fillStyle = `rgba(${bright}, ${l.a.toFixed(2)})`;
    g.beginPath();
    for (const [x, y] of l.d) {
      g.moveTo(x + l.r, y);
      g.arc(x, y, l.r, 0, 7);
    }
    g.fill();
  }
  if (b.flash) {
    g.fillStyle = 'rgb(255, 250, 235)';
    oval(g, b.x, b.y, b.flash, b.flash);
  }
}

// The snowball fight (api/_lantern_events.js, 'imps'; js/lantern-snow.js): what's drawn of the event
// begun `at`: the hits counted so far, and each snowball in the air (`fx`: { i, from, off (it
// sends the imp off), mine })
const snow = { at: 0, raf: 0, drew: 0, hits: [], gone: [], fx: [], asked: false, up: false };
/** Seconds since the imps left threw at the fire (before: below 0). */
const impsTime = (ev) => (serverNow() - (ev.on ? ev.until : ev.ended)) / 1000;
const impsLeft = (ev) => ev.need.flatMap((n, i) => (n ? [i] : []));
/** Whether the leftovers are throwing, or running off after it. */
const impsThrowing = (ev) => {
  if (ev?.kind !== 'imps' || calm()) return false;
  const s = impsTime(ev);
  return s >= 0 && s < lastThrows(impsLeft(ev)).end;
};
const fxAge = (f) => (Date.now() - f.from) / 1000;
/** Whether a snowball is still to land (the outcome waits for it). */
const impsBusy = (ev) =>
  snow.fx.some((f) => fxAge(f) < FLIGHT + 0.3) ||
  (impsThrowing(ev) && impsTime(ev) < lastThrows(impsLeft(ev)).throws.at(-1).hit);

/**
 * The frost imps on the scene, hopping about; a snowball for every hit, whoever threw it; at the
 * end each one left throws at the fire and runs. With less motion asked for they stand still,
 * and those sent off are just gone.
 */
function drawImps(ev = state.data?.beacon.event) {
  const box = $('ln-snow');
  const imps = ev?.kind === 'imps';
  if (imps && snow.at !== ev.at) {
    const gone = ev.need.map((n) => !n);
    Object.assign(snow, { at: ev.at, hits: ev.hits, gone, fx: [], asked: false, up: false });
  } else if (imps) {
    ev.hits.forEach((n, i) => {
      const more = Math.min(3, n - snow.hits[i]);
      for (let k = 0; k < more && !calm(); k++) {
        const off = k === more - 1 && !ev.need[i] && !snow.gone[i];
        snow.fx.push({ i, from: Date.now() + k * 120, off, mine: k === 0 && snow.mine === i });
      }
      if (more > 0 && snow.mine === i) snow.mine = -1;
    });
    snow.hits = ev.hits;
    snow.gone = ev.need.map((n) => !n);
  }
  snow.fx = snow.fx.filter((f) => fxAge(f) < FLIGHT + REEL + LEAVE);
  const shown = imps && ((ev.on && impsTime(ev) < 0) || impsThrowing(ev) || snow.fx.length > 0);
  $('ln-app').classList.toggle('has-snow', shown);
  if (box.hidden !== !shown) box.hidden = !shown;
  if (shown && !snow.raf) snow.raf = requestAnimationFrame(snowFrame);
}

function snowFrame(time) {
  snow.raf = 0;
  const ev = state.data?.beacon.event;
  const box = $('ln-snow');
  if (box.hidden || ev?.kind !== 'imps') return;
  const s = impsTime(ev);
  if (s >= 0 && !snow.up) {
    snow.up = true;
    if (impsLeft(ev).length) drawEvent(); // (its words change, its buttons go off)
  }
  // How it went, from the server: asked once, as the first snowball lands
  if (s > 0.8 && ev.on && !snow.asked) {
    snow.asked = true;
    check();
  }
  // (only hopping: half the frames will do)
  const busy = snow.fx.length > 0 || s >= 0;
  if (busy || time - snow.drew > 30) {
    snow.drew = time;
    paintImps(box, ev, s);
  }
  const was = snow.fx.length;
  snow.fx = snow.fx.filter((f) => fxAge(f) < FLIGHT + REEL + LEAVE);
  // (told by drawEvent, which closes the box as its outcome comes)
  if (!ev.on && !impsBusy(ev) && !$('ln-event').hidden) drawEvent();
  if (s >= 0 && !impsThrowing(ev) && !snow.fx.length) return void drawEvent(); // over: all goes
  if (was && !snow.fx.length && !ev.on) return void drawEvent();
  // (still: drawn again only when something changes)
  if (!snow.raf && !document.hidden && !(calm() && s < 0))
    snow.raf = requestAnimationFrame(snowFrame);
}

const snowArt = {};
/** A picture the fight needs, fetched when first needed (drawn again once it's here). */
function snowPic(src, then = drawImps) {
  if (!snowArt[src]) {
    snowArt[src] = new Image();
    snowArt[src].onload = () => then();
    snowArt[src].src = src;
  }
  return snowArt[src].naturalWidth ? snowArt[src] : null;
}

/** What an imp is doing: { pose, dx, dy, turn }, or null when it isn't there. */
function impNow(ev, i, s, plan) {
  const imp = IMPS[i];
  const landed = snow.fx.filter((f) => f.i === i).map((f) => ({ ...f, t: fxAge(f) - FLIGHT }));
  const off = landed.find((f) => f.off);
  if (off && off.t >= REEL) return leaveAt(imp, off.t - REEL);
  const hit = landed.findLast((f) => f.t >= 0 && f.t < REEL);
  if (hit) return { turn: 0, ...reelAt(imp, hit.t) };
  if (!ev.need[i] && !off) return null;
  const last = s >= 0 && plan.throws.find((x) => x.i === i);
  if (last && s >= last.run) return leaveAt(imp, s - last.run);
  if (last && s >= last.at) return { pose: READY, dx: 0, dy: 0, turn: leanAt(imp, s - last.at) };
  if (s >= 0 && !last && !off) return null;
  return { pose: READY, dx: 0, dy: calm() ? 0 : hopAt(i, (Date.now() % 3600000) / 1000), turn: 0 };
}

function paintImps(box, ev, s) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(box.clientWidth * dpr);
  const h = Math.round(box.clientHeight * dpr);
  const sheet = snowPic(`${EVENT_ART}imps.webp`);
  if (!w || !sheet) return;
  if (box.width !== w || box.height !== h) Object.assign(box, { width: w, height: h });
  const g = box.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.scale(w / SCENE_W, h / SCENE_H);
  const plan = lastThrows(impsLeft(ev));
  for (const i of DEEP) {
    const p = impNow(ev, i, s, plan);
    if (!p) continue;
    const imp = IMPS[i];
    const b = boxOf(imp);
    g.fillStyle = 'rgba(8, 12, 26, 0.34)';
    oval(g, imp.x + p.dx, imp.y - 4, imp.w * 0.34, imp.w * 0.06);
    g.save();
    g.translate(imp.x + p.dx, imp.y + p.dy);
    g.rotate((p.turn * Math.PI) / 180);
    if (imp.side > 0) g.scale(-1, 1);
    const at = [i * IMP_W, p.pose * IMP_H, IMP_W, IMP_H];
    g.drawImage(sheet, ...at, -b.w / 2, b.y - imp.y, b.w, b.h);
    g.restore();
  }
  // The scene's nearest objects stand before them (the pictures under this canvas show there)
  const theme = $('ln-app').dataset.lnTheme;
  const front = theme !== 'classic' && snowPic(`/images/lantern/${theme}/scene-front.webp`);
  if (front) {
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(front, 0, 0, SCENE_W, SCENE_H);
    g.globalCompositeOperation = 'source-over';
  }
  for (const f of snow.fx) {
    const t = fxAge(f);
    const to = headOf(IMPS[f.i]);
    // (this player's comes from where they stand; the others' from further along)
    const from = { x: f.mine ? 700 : 700 - IMPS[f.i].side * 420, y: 1120 };
    const u = t / FLIGHT;
    if (u >= 0 && u < 1) {
      const p = ballAt(from, to, u);
      paintBall(g, p.x, p.y, (f.mine ? 52 : 40) * (1 - u) + 15 * u);
    }
    paintPuff(g, to.x, to.y, (t - FLIGHT) / 0.7, f.i);
  }
  if (s < 0 || !plan.throws.length) return;
  for (const x of plan.throws) {
    const u = (s - x.go) / FLIGHT;
    const from = headOf(IMPS[x.i]);
    if (u >= 0 && u < 1) {
      const p = ballAt(from, FLAME, u, 110);
      paintBall(g, p.x, p.y, 18);
    }
    paintSteam(g, (s - x.hit) / 1.5, x.i);
  }
}

function paintBall(g, x, y, r) {
  g.fillStyle = 'rgb(120, 140, 175)';
  oval(g, x, y, r + 2, r + 2);
  g.fillStyle = 'rgb(222, 234, 248)';
  oval(g, x, y, r, r);
  g.fillStyle = 'rgb(250, 253, 255)';
  oval(g, x - r * 0.15, y - r * 0.2, r * 0.68, r * 0.62);
}
/** Snow flying from where a snowball landed, `u` 0–1 through. */
function paintPuff(g, x, y, u, seed) {
  if (u < 0 || u > 1) return;
  g.fillStyle = 'rgb(240, 247, 255)';
  const out = 1 - (1 - u) ** 2;
  for (let j = 0; j < 18; j++) {
    const a = j * 2.4 + seed;
    const far = (0.35 + ((j * 37 + seed * 11) % 65) / 100) * 95 * out;
    const r = (4 + ((j * 13) % 7)) * (1 - u);
    oval(g, x + Math.cos(a) * far, y + Math.sin(a) * far + 80 * u * u, r, r);
  }
}
/** Steam off the fire where a snowball fell in it, `u` 0–1 through. */
function paintSteam(g, u, seed) {
  if (u < 0 || u > 1) return;
  for (let j = 0; j < 9; j++) {
    const x = FLAME.x + (((j * 53 + seed * 29) % 120) - 60) * (1 + u);
    const y = FLAME.y - (30 + ((j * 71) % 190)) * u;
    const r = (28 + ((j * 17) % 24)) * (0.6 + u);
    const c = g.createRadialGradient(x, y, 0, x, y, r);
    c.addColorStop(0, `rgba(228, 234, 242, ${(0.42 * (1 - u)).toFixed(3)})`);
    c.addColorStop(1, 'rgba(228, 234, 242, 0)');
    g.fillStyle = c;
    oval(g, x, y, r, r);
  }
}

/** A press on the scene: on an imp still there, it's a snowball at it, as its button's. */
function pressImp(e) {
  const box = $('ln-snow');
  const ev = state.data?.beacon.event;
  if (box.hidden || ev?.kind !== 'imps' || !ev.on) return;
  // (not through another button: a waiting sticker, or what's under the scene)
  if (e.target.closest('button, a, input')?.matches(':not(.ln-brazier)')) return;
  const at = box.getBoundingClientRect();
  const x = ((e.clientX - at.left) / at.width) * SCENE_W;
  const y = ((e.clientY - at.top) / at.height) * SCENE_H;
  const i = [...DEEP].reverse().find((n) => {
    const b = boxOf(IMPS[n]);
    return ev.need[n] && Math.abs(x - IMPS[n].x) < b.w * 0.36 && y > b.y && y < b.y + b.h;
  });
  if (i === undefined) return;
  e.preventDefault();
  e.stopPropagation();
  const btn = $('ln-event-acts').querySelector(`[data-ev="snowball"][data-spot="${i}"]`);
  if (btn && !btn.disabled) helpEvent(btn);
}

// The sleeping dragon (api/_lantern_events.js 'dragon'; js/lantern-dragon.js): what's drawn of the event begun
// `at`: how awake it is and since when, the handfuls counted so far, each handful on its way to a
// pocket (`fx`: { from, n, seed }), and when this page saw it wake or be ridden off
const den = { at: 0, raf: 0, drew: 0, stage: 0, since: 0, took: 0, fx: [], woke: 0, rode: 0 };
const since = (ms) => (Date.now() - ms) / 1000;
const POCKET_MS = (POCKET + 0.6) * 1000;

/** The dragon on the scene, as awake as it is, or the gold it left. */
function drawDragon(ev = state.data?.beacon.event) {
  const box = $('ln-dragon');
  const mine = ev?.kind === 'dragon';
  if (mine) {
    const stage = ev.awake ? 3 : ev.stage;
    const took = ev.have + ev.safe;
    // (seen from its start: an old ride, or one it woke from before this page came, isn't replayed)
    if (den.at !== ev.at) {
      Object.assign(den, { at: ev.at, stage, since: 0, took, fx: [], woke: 0 });
      den.rode = 0;
      den.gone = Boolean(ev.rode) && serverNow() - ev.rode.at > 5000;
    }
    if (stage !== den.stage) Object.assign(den, { stage, since: Date.now() });
    if (stage === 3 && den.since && !den.woke) den.woke = Date.now();
    if (ev.rode && !den.rode && !den.gone) den.rode = calm() ? 1 : Date.now();
    if (took > den.took && !calm()) {
      const pay = ev.rode ? ev.pay : 0;
      den.fx.push({ from: Date.now(), n: pay || 6, seed: took });
    }
    den.took = took;
  }
  const awake = den.at === ev?.at && den.woke && since(den.woke) < AWAKE;
  const shown = mine && Boolean(ev.on || awake);
  $('ln-app').classList.toggle('has-dragon', shown);
  if (box.hidden !== !shown) box.hidden = !shown;
  if (shown && !den.raf) den.raf = requestAnimationFrame(dragonFrame);
}

function dragonFrame(time) {
  den.raf = 0;
  const ev = state.data?.beacon.event;
  const box = $('ln-dragon');
  if (box.hidden || ev?.kind !== 'dragon') return;
  if (!ev.on && !(den.woke && since(den.woke) < AWAKE)) return drawDragon();
  den.fx = den.fx.filter((f) => Date.now() - f.from < POCKET_MS);
  const busy =
    den.fx.length || since(den.since) < 2.5 || (den.rode && since(den.rode) < RIDE + RIDE_AFTER);
  // (only breathing: half the frames will do)
  if (busy || time - den.drew > 30) {
    den.drew = time;
    paintDragon(box, ev);
  }
  if (!den.raf && !document.hidden && !calm()) den.raf = requestAnimationFrame(dragonFrame);
}

function paintDragon(box, ev) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(box.clientWidth * dpr);
  const h = Math.round(box.clientHeight * dpr);
  // (every picture is fetched from the start, so no moment waits for its own)
  const pics = [0, 1, 2, 3].map((i) => snowPic(`${EVENT_ART}dragon-${i}.webp`, drawDragon));
  const gold = snowPic(`${EVENT_ART}hoard.webp`, drawDragon);
  const kek = snowPic(`${EVENT_ART}dragon-ride.webp`, drawDragon);
  if (!w || !pics[den.stage]) return;
  if (box.width !== w || box.height !== h) Object.assign(box, { width: w, height: h });
  const g = box.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.scale(w / SCENE_W, h / SCENE_H);
  const x = $('ln-app').classList.contains('has-scene') ? DRAGON.x : DRAGON_NEAR;
  const y = DRAGON.y - DRAGON.h;
  g.fillStyle = 'rgba(8, 6, 10, 0.4)';
  oval(g, x + DRAGON.w / 2, 1022, DRAGON.w * 0.49, 26);
  const t = (Date.now() % 3600000) / 1000;
  const ride = den.rode ? since(den.rode) : Infinity;
  if (ev.rode) {
    // Ridden off: it takes flight from its gold, and what's left shines
    if (gold) g.drawImage(gold, x, y, DRAGON.w, DRAGON.h);
    if (ride < 0.18 && pics[3]) {
      g.globalAlpha = 1 - ride / 0.18;
      g.drawImage(pics[3], x, y, DRAGON.w, DRAGON.h);
      g.globalAlpha = 1;
    }
    if (!calm()) paintShine(g, x, y, t);
    if (kek && ride < RIDE + RIDE_AFTER) paintRide(g, kek, ride, x - DRAGON.x);
  } else {
    const at = den.since ? since(den.since) : 9;
    const dx = calm() ? 0 : startleAt(den.stage === 3, at);
    const turn = calm() ? 1 : smooth(0, 0.22, at);
    if (turn < 1 && den.stage && pics[den.stage - 1])
      breathing(g, pics[den.stage - 1], x + dx, y, calm() ? 0 : breathAt(den.stage - 1, t));
    g.globalAlpha = turn;
    breathing(g, pics[den.stage], x + dx, y, calm() ? 0 : breathAt(den.stage, t));
    g.globalAlpha = 1;
    if (!den.stage) paintZeds(g, x, y, t);
    if (den.stage === 3 && at < 2) paintRoar(g, x + DRAGON.w * 0.62, y + DRAGON.h * 0.27, at);
  }
  for (const f of den.fx) paintHandful(g, x, y, f);
}
/** The dragon with its back rising and falling, its gold still. */
function breathing(g, pic, x, y, by) {
  const cut = 0.7;
  const [pw, ph] = [pic.naturalWidth, pic.naturalHeight];
  const top = DRAGON.h * cut;
  g.drawImage(pic, 0, ph * cut, pw, ph * (1 - cut), x, y + top, DRAGON.w, DRAGON.h - top);
  g.drawImage(pic, 0, 0, pw, ph * cut + 1, x, y - top * by, DRAGON.w, top * (1 + by) + 1);
}
function paintZeds(g, x, y, t) {
  g.lineWidth = 5;
  g.textAlign = 'center';
  for (let j = 0; j < 3; j++) {
    const u = calm() ? 0.3 + j * 0.25 : (t * 0.42 + j / 3) % 1;
    g.font = `700 ${Math.round(22 + u * 26)}px Georgia, serif`;
    g.globalAlpha = Math.sin(u * Math.PI) * 0.9;
    const at = [x + DRAGON.w * 0.8 + u * 45 + Math.sin(u * 7) * 8, y + DRAGON.h * 0.34 - u * 120];
    g.strokeStyle = 'rgb(20, 14, 24)';
    g.fillStyle = 'rgb(205, 220, 255)';
    g.strokeText('z', ...at);
    g.fillText('z', ...at);
  }
  g.globalAlpha = 1;
}
/** Its cross little roar: rings from its mouth. */
function paintRoar(g, x, y, t) {
  if (calm()) return;
  g.lineWidth = 8;
  for (let j = 0; j < 3; j++) {
    const v = t * 1.5 - 0.3 - j * 0.25;
    if (v <= 0 || v >= 1) continue;
    g.strokeStyle = `rgba(255, 215, 140, ${(0.7 * (1 - v)).toFixed(3)})`;
    g.beginPath();
    g.arc(x, y, v * 190, -Math.PI / 3, Math.PI / 4.5);
    g.stroke();
  }
}
function paintCoin(g, x, y, r, turn) {
  const wide = Math.max(2, r * Math.abs(Math.cos(turn)));
  g.fillStyle = 'rgb(120, 70, 14)';
  oval(g, x, y, wide + 1.5, r + 1.5);
  g.fillStyle = 'rgb(246, 190, 52)';
  oval(g, x, y, wide, r);
  g.fillStyle = 'rgb(255, 226, 130)';
  oval(g, x - wide * 0.15, y - r * 0.15, wide * 0.55, r * 0.55);
}
/** A handful leaving the pile for a pocket. */
function paintHandful(g, x, y, f) {
  const from = { x: x + DRAGON.w * (0.45 + ((f.seed * 37) % 25) / 100), y: y + DRAGON.h * 0.8 };
  const to = { x: 700 + (((f.seed * 53) % 100) - 50) * 3, y: 1080 };
  for (let j = 0; j < Math.min(12, f.n); j++) {
    const u = (since(f.from) - j * 0.045) / POCKET;
    if (u < 0 || u > 1) continue;
    const p = ballAt(from, { x: to.x + ((j * 29) % 60) - 30, y: to.y }, u, 170 + ((j * 23) % 70));
    paintCoin(g, p.x, p.y, 12, u * 7 + j);
  }
}
/** Kek riding it away, `t` seconds in; it starts `aside` further right where the dragon lay so. */
function paintRide(g, sheet, t, aside) {
  const shift = (at) => aside * (1 - smooth(0.4, 2.2, at));
  const r = rideAt(t);
  if (r) {
    r.x += shift(t);
    // Its shadow on the ground, fainter the higher it is
    const high = Math.min(1, Math.max(0, (900 - r.y) / 650));
    g.fillStyle = `rgba(8, 6, 10, ${(r.show * (0.38 - 0.24 * high)).toFixed(3)})`;
    oval(g, r.x, 1000, 165 * r.size * (1 + 0.25 * high), 20 * r.size);
  }
  if (t < 0.9) paintDust(g, 350 + aside, t);
  for (let j = 0; j < DROPS; j++) {
    const c = dropAt(j, t);
    if (!c) continue;
    g.globalAlpha = c.show;
    paintCoin(g, c.x + shift(t), c.y, 11, c.turn);
  }
  g.globalAlpha = 1;
  if (r) paintRider(g, sheet, r);
}
/** Dust its first beats blow off the ground. */
function paintDust(g, x, t) {
  for (let j = 0; j < 12; j++) {
    const u = Math.min(1, Math.max(0, (t - 0.12 - (j % 3) * 0.08) / 0.6));
    if (!u || u === 1) continue;
    const side = j % 2 ? 1 : -1;
    g.fillStyle = `rgba(190, 172, 150, ${(0.22 * (1 - u)).toFixed(3)})`;
    const r = 16 + 34 * u + (j % 4) * 5;
    oval(
      g,
      x + side * (90 + (j % 5) * 22 + 170 * u),
      1010 - (j % 4) * 9 - 30 * u,
      r * 1.3,
      r * 0.7,
    );
  }
}
/** The gold with nobody watching it: glints here and there. */
function paintShine(g, x, y, t) {
  g.strokeStyle = 'rgb(255, 244, 205)';
  g.lineWidth = 3;
  for (let j = 0; j < 14; j++) {
    const z = Math.max(0, Math.sin(t * 3.2 + j * 1.9)) ** 4 * 16;
    if (z < 2) continue;
    const at = [
      x + DRAGON.w * (0.12 + ((j * 47) % 76) / 100),
      y + DRAGON.h * (0.64 + ((j * 31) % 28) / 100),
    ];
    g.beginPath();
    g.moveTo(at[0] - z, at[1]);
    g.lineTo(at[0] + z, at[1]);
    g.moveTo(at[0], at[1] - z);
    g.lineTo(at[0], at[1] + z);
    g.stroke();
  }
}
/** A press on the dragon or its gold is a press on the event's button. */
function pressDragon(e) {
  const box = $('ln-dragon');
  const ev = state.data?.beacon.event;
  if (box.hidden || ev?.kind !== 'dragon' || !ev.on) return;
  if (e.target.closest('button, a, input')?.matches(':not(.ln-brazier)')) return;
  const at = box.getBoundingClientRect();
  const x = ((e.clientX - at.left) / at.width) * SCENE_W;
  const y = ((e.clientY - at.top) / at.height) * SCENE_H;
  const left = $('ln-app').classList.contains('has-scene') ? DRAGON.x : DRAGON_NEAR;
  // (its picture's top quarter is empty while it lies down)
  if (x < left || x > left + DRAGON.w || y < DRAGON.y - DRAGON.h * 0.75 || y > DRAGON.y) return;
  e.preventDefault();
  e.stopPropagation();
  const btn = $('ln-event-acts').querySelector('[data-ev="hoard"]');
  if (btn && !btn.disabled) helpEvent(btn);
}

// The hiding cat (api/_lantern_events.js 'cat'; js/lantern-cat.js): what's drawn of the event begun `at`;
// `out`: when this page saw it come out (0: not yet)
const cat = { at: 0, raf: 0, drew: 0, out: 0, asked: false, told: false };
const catPlaces = () => ($('ln-app').classList.contains('has-scene') ? PLACES : PLACES_NEAR);
/** Seconds since its time was up (before: below 0). */
const catTime = (ev) => (serverNow() - ev.until) / 1000;
/** Whether it's on its way out: how it went is told once it's there. */
const catLeaping = (ev) =>
  ev?.kind === 'cat' &&
  !ev.on &&
  cat.at === ev.at &&
  (cat.out ? since(cat.out) < LEAP + 0.5 : !cat.told);

/** The four places on the scene, the cat's tail behind one now and then, and at the end the cat. */
function drawCat(ev = state.data?.beacon.event) {
  const box = $('ln-hiding');
  const mine = ev?.kind === 'cat';
  if (mine && cat.at !== ev.at)
    // (out a while ago, before this page came: not shown again)
    Object.assign(cat, { at: ev.at, out: 0, asked: false, told: !ev.on });
  if (mine && !ev.on && !cat.out && !cat.told) {
    cat.out = Date.now();
    drawEvent(); // (its words change, and its box stays till the cat is out)
  }
  const shown = mine && Boolean(ev.on || (cat.out && since(cat.out) < OUT));
  $('ln-app').classList.toggle('has-cat', shown);
  if (box.hidden !== !shown) box.hidden = !shown;
  if (shown && !cat.raf) cat.raf = requestAnimationFrame(catFrame);
}

function catFrame(time) {
  cat.raf = 0;
  const ev = state.data?.beacon.event;
  const box = $('ln-hiding');
  if (box.hidden || ev?.kind !== 'cat') return;
  const s = catTime(ev);
  // Where it was, from the server: asked once its time is up
  if (ev.on && s > 0.3 && !cat.asked) {
    cat.asked = true;
    drawEvent(); // (its buttons go off)
    check();
  }
  if (!ev.on && !cat.told && !catLeaping(ev)) {
    cat.told = true;
    drawEvent();
  }
  if (!ev.on && !(cat.out && since(cat.out) < OUT)) return drawCat();
  if (time - cat.drew > (ev.on ? 30 : 14)) {
    cat.drew = time;
    paintHiding(box, ev);
  }
  // (with less motion asked for the tail still shows and goes, so this goes on, more slowly)
  if (!cat.raf && !document.hidden) cat.raf = requestAnimationFrame(catFrame);
}

function paintHiding(box, ev) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(box.clientWidth * dpr);
  const h = Math.round(box.clientHeight * dpr);
  // (every picture is fetched from the start, so no moment waits for its own)
  const spots = catPlaces();
  const places = spots.map((_, i) => snowPic(`${EVENT_ART}hide-${i}.webp`, drawCat));
  const tail = snowPic(`${EVENT_ART}cat-tail.webp`, drawCat);
  const whole = snowPic(`${EVENT_ART}cat.webp`, drawCat);
  if (!w || !places.every(Boolean)) return;
  if (box.width !== w || box.height !== h) Object.assign(box, { width: w, height: h });
  const g = box.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.scale(w / SCENE_W, h / SCENE_H);
  g.fillStyle = 'rgba(8, 6, 10, 0.45)';
  for (const p of spots) oval(g, p.x, p.y - 6, p.w * 0.55, 13);
  const t = (Date.now() % 3600000) / 1000;
  const peek = ev.on && catTime(ev) < 0 ? peekAt(serverNow() - ev.at) : null;
  const at = peek && ev.peeks[peek.n] !== undefined ? Number(ev.peeks[peek.n]) : -1;
  const out = cat.out ? since(cat.out) : -1;
  if (tail && at >= 0 && peek.up > 0)
    paintTail(g, tail, spots[at], calm() ? 1 : peek.up, calm() ? null : t);
  if (whole && out >= 0) {
    const up = calm() ? 1 : outAt(out);
    if (up > 0) paintCat(g, whole, spots[ev.home], up, calm() ? null : t);
  }
  spots.forEach((p, i) => {
    // It shakes as the tail comes up and goes down behind it, and as the cat jumps out
    const stir =
      i === at
        ? rustleAt(peek.t) + rustleAt(peek.t - PEEK_FOR / 1000 + 0.2)
        : i === ev.home && out >= 0
          ? rustleAt(out) * 1.6
          : 0;
    g.save();
    g.translate(p.x, p.y);
    if (stir && !calm()) g.rotate((stir * Math.PI) / 180);
    g.drawImage(places[i], -p.w / 2, -p.h, p.w, p.h);
    g.restore();
  });
  if (out > LEAP && !calm()) paintHearts(g, spots[ev.home], out - LEAP);
}
/** Little hearts rising from the cat, `t` seconds after it sat down. */
function paintHearts(g, p, t) {
  for (let j = 0; j < 9; j++) {
    const u = (t - 0.2 - j * 0.55) / 1.7;
    if (u <= 0 || u >= 1) continue;
    const x = p.x + [-70, 62, -18, 88, -96, 30, -50, 74, 4][j] + Math.sin(u * 7 + j) * 9;
    const y = p.y - p.h * 0.72 - 190 - 105 * u;
    const r = 13 * Math.min(1, u * 6);
    g.globalAlpha = 1 - smooth(0.55, 1, u);
    g.beginPath();
    g.moveTo(x, y + r);
    g.bezierCurveTo(x - r * 1.9, y - r * 0.3, x - r * 0.9, y - r * 1.5, x, y - r * 0.5);
    g.bezierCurveTo(x + r * 0.9, y - r * 1.5, x + r * 1.9, y - r * 0.3, x, y + r);
    g.fillStyle = 'rgb(255, 105, 125)';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = 'rgb(120, 20, 40)';
    g.stroke();
  }
  g.globalAlpha = 1;
}
/** A press on a place is a press on its button. */
function pressCat(e) {
  const box = $('ln-hiding');
  const ev = state.data?.beacon.event;
  if (box.hidden || ev?.kind !== 'cat' || !ev.on) return;
  if (e.target.closest('button, a, input')?.matches(':not(.ln-brazier)')) return;
  const at = box.getBoundingClientRect();
  const x = ((e.clientX - at.left) / at.width) * SCENE_W;
  const y = ((e.clientY - at.top) / at.height) * SCENE_H;
  const i = catPlaces().findIndex(
    (p) => Math.abs(x - p.x) < p.w / 2 && y < p.y + 6 && y > p.y - p.h - 90,
  );
  if (i < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const btn = $('ln-event-acts').querySelector(`[data-ev="cat"][data-spot="${i}"]`);
  if (btn && !btn.disabled) helpEvent(btn);
}

// Whose shadow? (api/_lantern_events.js 'shadow'; api/_lantern_shade.js): the event this page saw
// running, and the next look at the clock (its time up; its answer told; the sticker gone again)
const shade = { ran: 0, timer: 0 };
const SHADE_TELL_MS = 6000; // the box shows whose it was, before the outcome's card
const SHADE_OUT_MS = 14000; // the sticker stands there lit
const shadeAge = (ev) => serverNow() - ev.ended;
const shadeTold = (ev) =>
  ev?.kind === 'shadow' && !ev.on && shade.ran === ev.at && shadeAge(ev) < SHADE_TELL_MS;

/** The shadow by the fire (its address tells nothing), then the sticker it was. */
function drawShade(ev) {
  const box = $('ln-whose');
  const mine = ev?.kind === 'shadow';
  if (mine && ev.on) shade.ran = ev.at;
  const lit = mine && !ev.on && shadeAge(ev) < SHADE_OUT_MS;
  box.hidden = !(lit || (mine && ev.on && ev.code));
  clearTimeout(shade.timer);
  if (box.hidden && !(mine && ev.on)) return;
  box.classList.toggle('is-lit', lit);
  const [dark, whole] = box.querySelectorAll('img');
  const show = (img, src) => img.getAttribute('src') !== src && (img.src = src);
  if (ev.code) show(dark, `/lantern-pic/shade.${ev.code}.webp`);
  if (lit) show(whole, `/images/lantern/stickers/${encodeURIComponent(ev.sticker)}.webp`);
  else whole.removeAttribute('src');
  // Its time up: the server says whose it was
  const next = ev.on
    ? ev.until + 300 - serverNow()
    : (shadeTold(ev) ? SHADE_TELL_MS : SHADE_OUT_MS) - shadeAge(ev) + 50;
  if (next > 0)
    shade.timer = setTimeout(() => {
      drawEvent();
      if (ev.on) check();
    }, next);
}

// The frozen sticker (api/_lantern_events.js 'frozen'; js/lantern-ice.js): the event this page
// saw, how much is melted (`to`, and `melt` on its way there), and when it last cracked and burst
const iced = { at: 0, ran: 0, to: 0, melt: 0, hit: 0, burst: 0, raf: 0, drew: 0, timer: 0 };
const ICE_OUT_MS = 14000; // the sticker stands there free
const iceBreaking = (ev) =>
  ev?.kind === 'frozen' &&
  !ev.on &&
  ev.result === 'solved' &&
  iced.ran === ev.at &&
  (!iced.burst || since(iced.burst) < BURST);
/** The ice is gone, and the sticker still stands there. */
const iceOut = (ev) => ev.result === 'solved' && serverNow() - ev.ended < ICE_OUT_MS;

/** The block of ice by the fire with its sticker, and the sticker once it's free. */
function drawIce(ev) {
  const box = $('ln-ice');
  const mine = ev?.kind === 'frozen';
  if (mine && iced.at !== ev.at)
    Object.assign(iced, { at: ev.at, to: ev.melt, melt: ev.melt, hit: 0, burst: 0 });
  if (mine && ev.melt > iced.to) Object.assign(iced, { to: ev.melt, hit: Date.now() });
  if (mine && ev.on) iced.ran = ev.at;
  const free = mine && !ev.on && iceOut(ev);
  clearTimeout(iced.timer);
  if (free && !iced.burst) iced.burst = iced.ran === ev.at ? Date.now() : ev.ended;
  box.hidden = !(free || (mine && ev.on));
  if (box.hidden) return;
  box.classList.toggle('is-free', free);
  const src = `/images/lantern/stickers/${encodeURIComponent(ev.sticker)}.webp`;
  const pic = box.querySelector('img');
  if (pic.getAttribute('src') !== src) {
    pic.onload = () => drawEvent(); // (its height says how far up it hangs: iceLift)
    pic.src = src;
  }
  // Burst: who has it is told; later the sticker goes
  if (free) {
    const left = iceBreaking(ev)
      ? BURST * 1000 - (Date.now() - iced.burst)
      : ICE_OUT_MS - (serverNow() - ev.ended);
    iced.timer = setTimeout(drawEvent, left + 50);
  }
  if (!iced.raf) iced.raf = requestAnimationFrame(iceFrameOn);
}

function iceFrameOn(time) {
  iced.raf = 0;
  const box = $('ln-ice');
  if (box.hidden) return;
  const still = calm();
  const gap = Math.min(0.1, (time - iced.drew) / 1000);
  if (still || gap > 0.028) {
    iced.drew = time;
    // (slower at the end of its way, as a thaw is)
    iced.melt = still ? iced.to : iced.melt + (iced.to - iced.melt) * Math.min(1, gap * 2.6);
    if (iced.to - iced.melt < 0.05) iced.melt = iced.to;
    paintIced(box, still);
  }
  // (still, it's drawn once for each change: drawIce)
  if (!still && !document.hidden) iced.raf = requestAnimationFrame(iceFrameOn);
}

function paintIced(box, still) {
  const strip = snowPic(`${EVENT_ART}ice.webp`, drawEvent);
  const pic = box.querySelector('img');
  const wide = box.clientWidth;
  const free = box.classList.contains('is-free');
  pic.style.filter = free
    ? ''
    : `blur(${(wide * iceBlur(iced.melt)).toFixed(2)}px) saturate(${iceColour(iced.melt).toFixed(2)})`;
  // (its own height in its place there: `object-fit: contain`)
  const tall = box.clientHeight;
  const fit = Math.min(pic.clientWidth / pic.naturalWidth, pic.clientHeight / pic.naturalHeight);
  pic.style.bottom = tall
    ? `${(100 * (INSIDE.bottom + (free ? 0 : iceLift(iced.melt, (fit * pic.naturalHeight) / tall || 1)))).toFixed(2)}%`
    : '';
  if (!strip || !wide) return;
  const canvas = box.querySelector('canvas');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const scale = (wide * dpr) / ICE.w;
  const room = ICE.w * ICE_ROOM;
  const w = Math.round((ICE.w + 2 * room) * scale);
  const h = Math.round((ICE.h + 2 * room) * scale);
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const g = canvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  g.setTransform(scale, 0, 0, scale, room * scale, room * scale);
  const hit = iced.hit && since(iced.hit) < CRACK ? since(iced.hit) : null;
  paintIce(g, strip, {
    melt: iced.melt,
    t: still ? null : (Date.now() % 3600000) / 1000,
    hit,
    burst: !free ? null : still ? BURST : since(iced.burst),
  });
}

// The crackers (api/_lantern_events.js 'cracker'): the event this page watches, how many it has seen
// pulled, this player's part (0 to 2: eventView's `mine`), and when the last one went bang
const crack = { at: 0, seen: 0, mine: 0, bang: 0, raf: 0, timer: 0, hats: 0 };
const BANG_MS = 3000; // the two halves apart, with whose was the bigger
const HAT_MS = 700; // (from the bang until its crown is on)
const HATS_OUT_MS = 12000; // the crowns stay on this long after the end
const HAT_COLOURS = 6; // (cracker-crowns.webp: each one's back over its front)
/** This player's part: by name too, as an end taken in Discord comes as everyone's news. */
const crackMine = (ev) => ev.mine || (ev.holder && ev.holder === state.data.me?.name ? 1 : 0);
/** Whether a cracker's bang is still to come or not over yet (its outcome waits for it). */
const crackBusy = (ev) =>
  ev?.kind === 'cracker' &&
  crack.at === ev.at &&
  (ev.pulled > crack.seen || Date.now() - crack.bang < BANG_MS);
/** Whether this player's own sticker from their cracker has been told already. */
const crackTold = (ev) => ev?.kind === 'cracker' && state.toldGift === ev.at;

/** The cracker before the fire: whole, whose end it is, and the bang when it's pulled. */
function drawCrackers(ev) {
  const box = $('ln-crk');
  const on = ev?.kind === 'cracker';
  if (on && crack.at !== ev.at)
    Object.assign(crack, { at: ev.at, seen: ev.pulled, mine: crackMine(ev), bang: 0 });
  if (on && ev.pulled > crack.seen) {
    Object.assign(crack, { seen: ev.pulled, bang: Date.now() });
    if (crack.mine === 1 && ev.got) tellPulled(ev);
    if (!calm() && !document.hidden && !crack.raf) crack.raf = requestAnimationFrame(crackFrame);
  }
  if (on) crack.mine = crackMine(ev);
  const bang = crackBusy(ev);
  const shown = on && (ev.on || bang);
  clearTimeout(crack.timer);
  drawHats(ev);
  if (box.hidden !== !shown) box.hidden = !shown;
  if (!shown) return;
  const img = box.querySelector('img');
  if (!img.getAttribute('src')) {
    img.src = `${EVENT_ART}cracker.webp`;
    // (the halves are ready before the first bang)
    new Image().src = `${EVENT_ART}cracker-halves.webp`;
    new Image().src = `${EVENT_ART}cracker-crowns.webp`;
  }
  box.classList.toggle('is-bang', bang);
  box.classList.toggle('is-held', !bang && Boolean(ev.holder));
  box.classList.toggle('is-open', !bang && !crackMine(ev));
  const [left, right] = box.querySelectorAll('b');
  const names = bang ? ev.last.names : [ev.holder, ''];
  [left, right].forEach((el, i) => {
    const name = names[i] ?? '';
    el.textContent = bang && name && ev.last.big === i ? `👑 ${name}` : name;
    el.hidden = !name;
  });
  // The bang over: the next one; its time up: the server says how it ended
  const next = bang ? BANG_MS - (Date.now() - crack.bang) + 30 : ev.until + 300 - serverNow();
  if (next > 0)
    crack.timer = setTimeout(() => {
      drawEvent();
      if (!bang && ev.on) check();
    }, next);
}

/** The cracker this player held out was pulled by someone else: what they got from it. */
function tellPulled(ev) {
  const { got } = ev;
  eventSaid({ result: 'pulled', ...got });
  if (!got.sticker || got.villager) return; // (the end's own outcome tells that one)
  state.toldGift = ev.at;
  const s = state.data.stickers.find((x) => x.id === got.sticker);
  const words = { sticker: s?.name || got.sticker, rarity: rarityName(s?.rarity) };
  tell([t('event_gift_mine', words)], 'ok', 'ln-toast', [{ id: got.sticker }]);
  markNew(got.sticker);
}

/** How the crackers went, and this player's own if a villager pulled it at the end. */
function crackOutcome(ev, names) {
  if (!ev.pulled) return t('cracker_nobody');
  const own = ev.got?.villager;
  return [
    t('cracker_over', { n: ev.pulled }),
    names && t('cracker_bigs', { names, coins: ev.coins }),
    own && t(ev.got.big ? 'cracker_yours_big' : 'cracker_yours_small', { coins: ev.got.coins }),
  ]
    .filter(Boolean)
    .join(' ');
}

// Where a crown sits on each figure (images/lantern/villagers/<n>.webp): its middle across the picture,
// its foot down it, and its width (of the picture's height)
const HATS = [
  [0.57, 0.06, 0.165],
  [0.5, 0.07, 0.18],
  [0.49, 0.08, 0.2],
  [0.48, 0.11, 0.29],
  [0.5, 0.12, 0.16],
  [0.42, 0.075, 0.157],
  [0.475, 0.075, 0.18],
  [0.42, 0.06, 0.162],
  [0.515, 0.115, 0.19],
  [0.545, 0.08, 0.19],
  [0.51, 0.085, 0.19],
  [0.54, 0.055, 0.162],
  [0.545, 0.06, 0.157],
  [0.455, 0.05, 0.157],
  [0.5, 0.075, 0.168],
  [0.53, 0.125, 0.28],
  [0.255, 0.07, 0.3],
  [0.26, 0.08, 0.29],
  [0.235, 0.145, 0.224],
  [0.265, 0.14, 0.224],
  [0.71, 0.09, 0.224],
  [0.55, 0.07, 0.157],
  [0.62, 0.07, 0.157],
  [0.66, 0.145, 0.19],
  [0.69, 0.09, 0.29],
];
const HAT_SHAPE = 48 / 80; // (its height for its width)
/** The paper crowns on the characters of those who got a bigger half, a colour each in turn. */
function drawHats(ev = state.data?.beacon.event) {
  clearTimeout(crack.hats);
  const mine = ev?.kind === 'cracker';
  const left = mine && !ev.on ? ev.ended + HATS_OUT_MS - serverNow() : 0;
  const on = mine && (ev.on || crackBusy(ev) || left > 0);
  // (the newest goes on just after its bang)
  const wait = on && crack.bang ? HAT_MS - (Date.now() - crack.bang) : 0;
  const crowns = !on ? [] : wait > 0 ? ev.crowns.slice(0, -1) : ev.crowns;
  if (wait > 0 || left > 0)
    crack.hats = setTimeout(drawHats, Math.max(wait, wait > 0 ? 0 : left) + 30);
  for (const el of [...$('ln-crowd').children, ...$('ln-perched').children]) {
    const n = crowns.indexOf(el.dataset.name);
    const was = el.querySelector('.ln-crk-hat');
    if ((was ? Number(was.dataset.n) : -1) === n) continue;
    for (const x of el.querySelectorAll('.ln-crk-hat')) x.remove();
    const at = HATS[Number(el.dataset.fig) - 1];
    if (n < 0 || !at) continue;
    const x = el.dataset.side === 'l' ? at[0] : 1 - at[0]; // (turned on the right, to face the fire)
    // Its back goes behind the head, its front before it
    for (const back of [true, false]) {
      const hat = document.createElement('i');
      hat.className = `ln-crk-hat${back ? ' is-back' : ''}`;
      hat.dataset.n = String(n);
      hat.style.cssText = `left:${x * 100}%;bottom:${(1 - at[1]) * 100}%;height:${at[2] * HAT_SHAPE * 100}%;background-position:${((n % HAT_COLOURS) / (HAT_COLOURS - 1)) * 100}% ${back ? 0 : 100}%`;
      el.append(hat);
    }
  }
}

// The confetti: where each piece flies, worked out once (its way out, size, colour and spin)
const CONFETTI = Array.from({ length: 80 }, (_, i) => {
  const a = -Math.PI / 2 + (((i * 0.618) % 1) - 0.5) * 4.4;
  const far = 0.16 + ((i * 0.377) % 1) * 0.36;
  const colour = ['#ffd75e', '#e0483c', '#3f9b57', '#4d8fd6', '#fff3d0', '#b069d8'][i % 6];
  return { x: Math.cos(a) * far, y: Math.sin(a) * far, w: 5 + (i % 4), h: 3 + (i % 3), colour, i };
});
function crackFrame() {
  crack.raf = 0;
  const canvas = $('ln-crk').querySelector('canvas');
  const s = (Date.now() - crack.bang) / 1000;
  const wide = canvas.clientWidth;
  if (!wide || s > BANG_MS / 1000 || document.hidden) {
    canvas.width = canvas.height = 0;
    return;
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const [w, h] = [Math.round(wide * dpr), Math.round(canvas.clientHeight * dpr)];
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  const g = canvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  // Out fast, then down slowly, turning over
  const out = 1 - Math.exp(-s * 5.5);
  g.globalAlpha = Math.max(0, Math.min(1, (BANG_MS / 1000 - s) / 0.9));
  const k = w / 420;
  for (const p of CONFETTI) {
    const sway = Math.sin(s * 3 + p.i) * 0.012 * Math.min(1, s * 2);
    const x = (0.5 + p.x * out + sway) * w;
    const y = 0.62 * h + (p.y * out + 0.13 * Math.max(0, s - 0.25) ** 1.3) * w;
    g.setTransform(k, 0, 0, k, x, y);
    g.rotate(p.i + s * (2 + (p.i % 5)));
    g.scale(1, Math.cos(s * (5 + (p.i % 4)) + p.i));
    g.fillStyle = p.colour;
    g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
  }
  crack.raf = requestAnimationFrame(crackFrame);
}
/** A press on the cracker is a press on its button. */
function pressCracker(e) {
  const box = $('ln-crk');
  if (box.hidden || state.data?.beacon.event?.kind !== 'cracker') return;
  if (e.target.closest('button, a, input')?.matches(':not(.ln-brazier)')) return;
  const at = box.getBoundingClientRect();
  if (e.clientX < at.left - 8 || e.clientX > at.right + 8) return;
  if (e.clientY < at.top - 6 || e.clientY > at.bottom + 6) return;
  const btn = $('ln-event-acts').querySelector('[data-ev="cracker"]');
  if (!btn || btn.disabled) return;
  e.preventDefault();
  e.stopPropagation();
  helpEvent(btn);
}

// The gift swap (api/_lantern_events.js 'swap'): the event this page saw running, when it saw the gifts
// opened, how many it has drawn in the pile, and the next look at the clock
const swaps = { at: 0, ran: 0, open: 0, drawn: 0, timer: 0 };
const SWAP_SHOW_MS = 7000; // this player's gift, opened, before the outcome's card
const SWAP_HELD_MS = 14000; // the characters have theirs beside them
const WRAPS = 4; // (gifts.webp and gifts-open.webp: one of each, side by side)
const wrapAt = (w) => `background-position:${(w / (WRAPS - 1)) * 100}% 0`;
// Where each gift stands in the pile: across from its middle (in gifts), and its row. As PILE_AT
// in api/_lantern_eventpic.js
const PILE = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [-0.5, 1],
  [0.5, 1],
  [0, 2],
  [-2, 0],
  [2, 0],
  [-1.5, 1],
  [1.5, 1],
];
const swapOpening = (ev) =>
  ev?.kind === 'swap' &&
  !ev.on &&
  ev.have > 0 &&
  swaps.ran === ev.at &&
  (!swaps.open || Date.now() - swaps.open < SWAP_SHOW_MS);

/** The pile before the fire, a gift dropped on it as each comes; then this player's own, opened. */
function drawSwap(ev) {
  const box = $('ln-swp');
  const on = ev?.kind === 'swap';
  if (on && swaps.at !== ev.at) Object.assign(swaps, { at: ev.at, open: 0, drawn: -1 });
  if (on && ev.on) swaps.ran = ev.at;
  if (on && !ev.on && !swaps.open) swaps.open = swaps.ran === ev.at ? Date.now() : ev.ended;
  const opening = swapOpening(ev);
  clearTimeout(swaps.timer);
  drawHeld(ev);
  const mine = box.querySelector('.ln-swp-mine');
  const pile = box.querySelector('.ln-swp-pile');
  box.hidden = !(on && (ev.on || (opening && ev.got)));
  if (!on) return;
  pile.hidden = !ev.on;
  if (ev.on) {
    // (kept as they are: only the new ones drop)
    const n = Math.min(ev.pile.length, PILE.length);
    if (swaps.drawn < 0) pile.innerHTML = '';
    for (let i = pile.children.length; i < n; i++) {
      const [x, row] = PILE[i];
      const gift = document.createElement('i');
      gift.className = `ln-swp-gift${swaps.drawn < 0 ? '' : ' is-new'}`;
      gift.style.cssText = `--x:${x};--row:${row};z-index:${row * 4 + 3 - Math.round(Math.abs(x))};${wrapAt(ev.pile[i])}`;
      pile.append(gift);
    }
    swaps.drawn = n;
    new Image().src = `${EVENT_ART}gifts-open.webp`; // (ready before they're opened)
  }
  if (mine.hidden !== !(opening && ev.got)) mine.hidden = !(opening && ev.got);
  if (!mine.hidden) {
    mine.querySelector('.ln-swp-shut').style.cssText = wrapAt(ev.got.w);
    mine.querySelector('.ln-swp-open').style.cssText = wrapAt(ev.got.w);
    mine.querySelector('b').textContent = ev.got.from
      ? t('swap_tag', { name: ev.got.from })
      : t('swap_tag_merchant');
  }
  // Its time up: the server says who has whose
  const age = Date.now() - swaps.open;
  const next = ev.on
    ? ev.until + 300 - serverNow()
    : (opening ? SWAP_SHOW_MS : SWAP_HELD_MS) - age + 30;
  if (next > 0)
    swaps.timer = setTimeout(() => {
      drawEvent();
      if (ev.on) check();
    }, next);
}

/** The gift each one got, beside their character for a while. */
function drawHeld(ev = state.data?.beacon.event) {
  const on = ev?.kind === 'swap' && !ev.on && swaps.open && Date.now() - swaps.open < SWAP_HELD_MS;
  for (const el of [...$('ln-crowd').children, ...$('ln-perched').children]) {
    const got = on && ev.opened.find((x) => x.name === el.dataset.name);
    const was = el.querySelector('.ln-swp-held');
    if (!got) was?.remove();
    if (!got || was) continue;
    const gift = document.createElement('i');
    gift.className = 'ln-swp-held';
    gift.style.cssText = wrapAt(got.w);
    el.append(gift);
  }
}

/** How the gift swap went, with whose gift this player has. */
function swapOutcome(ev) {
  if (!ev.have) return t('swap_nobody');
  const { got } = ev;
  const yours =
    got && t(got.from ? 'swap_yours' : 'swap_yours_merchant', { name: got.from, coins: got.coins });
  return [t('swap_over', { n: ev.have }), yours].filter(Boolean).join(' ');
}

/** How the sealed chest ended: opened (by whom, what each got) or still sealed; its code told. */
function chestOutcome(ev, solved, names) {
  const code = (ev.code || []).map((d) => CHEST_SYMS[d]).join(' ');
  if (!solved) return t('chest_sealed', { code });
  return t(ev.trial ? 'chest_opened_trial' : 'chest_opened', {
    code,
    coins: ev.coins,
    name: ev.tries.at(-1)?.name || '',
    names,
  });
}

/**
 * The signal lanterns over the fire (api/_lantern_events.js, 'torches'): five buttons, each the
 * painted lantern burning or dark (images/lantern/events/lantern-*.webp, as Discord's picture).
 * Made once and changed in place, so the keyboard's place among them is kept.
 */
function drawSignal(ev) {
  const box = $('ln-signal');
  const on = Boolean(ev?.on && ev.kind === 'torches');
  box.hidden = !on;
  if (!on) return;
  if (box.children.length !== ev.lit.length) {
    box.innerHTML = ev.lit
      .map(
        (_, i) =>
          `<button type="button" class="ln-ev-btn ln-sig" data-ev="torch" data-spot="${i}"><img class="ln-sig-lit" src="${EVENT_ART}lantern-lit.webp" alt="" width="160" height="329" draggable="false"><img class="ln-sig-dark" src="${EVENT_ART}lantern-dark.webp" alt="" width="160" height="329" draggable="false"><span class="ln-sig-n" aria-hidden="true">${i + 1}</span></button>`,
      )
      .join('');
  }
  [...box.children].forEach((btn, i) => {
    btn.classList.toggle('is-lit', ev.lit[i]);
    btn.setAttribute('aria-label', t(ev.lit[i] ? 'torch_lit' : 'torch_dark', { n: i + 1 }));
    // (not `disabled`: a button that goes off under the keyboard loses its place)
    btn.setAttribute('aria-disabled', ev.left ? 'false' : 'true');
  });
}

/**
 * The event's pictures on the stage: the gale's wind sweeping over the brazier while it blows;
 * the oil thief peeking out from behind a barrel while he drinks, caught with his paws up after.
 */
function drawEventArt(ev) {
  drawSignal(ev);
  $('ln-gale').hidden = !(ev?.on && ev.kind === 'gale');
  $('ln-damp').hidden = !(ev?.on && ev.kind === 'damp');
  // The shooting star crossing over the fire (its picture fetched with the first one)
  const star = $('ln-comet');
  star.hidden = !(ev?.on && ev.kind === 'star');
  if (!star.hidden && !star.firstChild.getAttribute('src'))
    star.firstChild.src = `${EVENT_ART}star.webp`;
  drawMallow(ev);
  drawWorks(ev);
  drawImps(ev);
  drawDragon(ev);
  drawCat(ev);
  drawShade(ev);
  drawIce(ev);
  drawCrackers(ev);
  drawSwap(ev);
  // The caravan's merchant: waiting with the barrel, then rolling it over once it's paid
  const caravan = $('ln-caravan');
  const stop =
    ev?.kind === 'caravan' ? (ev.on ? 'wait' : ev.result === 'solved' ? 'paid' : '') : '';
  caravan.hidden = !stop;
  if (stop && caravan.dataset.pose !== stop) {
    caravan.dataset.pose = stop;
    caravan.src = `${EVENT_ART}caravan-${stop}.webp`;
    caravan.height = stop === 'wait' ? 447 : 431;
  }
  // The sealed chest on the floor; thrown open once the code is found
  const box = $('ln-strongbox');
  const lid = ev?.kind === 'chest' ? (ev.on ? 'sealed' : ev.result === 'solved' ? 'open' : '') : '';
  box.hidden = !lid;
  if (lid && box.dataset.pose !== lid) {
    box.dataset.pose = lid;
    box.src = `${EVENT_ART}chest-${lid}.webp`;
    box.width = lid === 'sealed' ? 420 : 469;
    box.height = lid === 'sealed' ? 352 : 413;
  }
  const thief = $('ln-thief');
  const pose = ev?.kind === 'thief' ? (ev.on ? 'peek' : ev.caught ? 'caught' : '') : '';
  thief.hidden = !pose;
  if (!pose || thief.dataset.pose === pose) return;
  thief.dataset.pose = pose;
  thief.src = `${EVENT_ART}thief-${pose}.webp`;
  thief.height = pose === 'peek' ? 327 : 382;
}

/**
 * What a snowball did (the snowballs left are drawn above it), or a hand in the dragon's gold;
 * or why it didn't count.
 */
function eventSaid(r, lines) {
  if (r.result === 'pulled')
    return void ($('ln-event-said').textContent = [
      t(r.big ? 'cracker_big' : 'cracker_small'),
      `+${r.coins} 🪙`,
      `+${r.xp} XP`,
    ].join(' · '));
  // (that they hold one out, the event's own words say)
  if (r.result === 'held') return void ($('ln-event-said').textContent = '');
  if (r.result === 'wrapped')
    return void ($('ln-event-said').textContent = `-${r.cost} 🪙 · +${r.xp} XP`);
  if (r.result === 'guessed') return void ($('ln-event-said').textContent = `+${r.xp} XP`);
  const did = { snowed: 'imps_hit', routed: 'imps_sent', took: 'dragon_ok' }[r.result];
  const got = [r.coins ? `+${r.coins} 🪙` : '', r.xp ? `+${r.xp} XP` : ''];
  // (the ride is told by the box's own words, for everyone)
  $('ln-event-said').textContent =
    did || r.result === 'handful'
      ? [did && t(did), ...got].filter(Boolean).join(' · ')
      : r.result === 'rode'
        ? ''
        : lines?.[0] || '';
}

/** A shield against the gale, a barrel searched, coins for the caravan, the damp wood dried. */
async function helpEvent(btn) {
  if (state.busy || btn.getAttribute('aria-disabled') === 'true') return;
  state.busy = true;
  // (a lantern stays: made once, and a button that goes off loses the keyboard's place)
  const kept = btn.classList.contains('ln-sig');
  if (!kept) btn.disabled = true;
  let done = false;
  try {
    const kind = btn.dataset.ev;
    if (kind === 'snowball') snow.mine = Number(btn.dataset.spot);
    const send = prac.real ? practisePress : api;
    const { ok, json, left } = await send(
      'POST',
      ['search', 'torch', 'rocket', 'snowball', 'cat', 'shadow', 'swap'].includes(kind)
        ? { action: `lantern-${kind}`, spot: Number(btn.dataset.spot) }
        : kind === 'chest'
          ? { action: 'lantern-chest', guess: chestPicked.picks.join('') }
          : { action: `lantern-${kind}` },
    );
    if (left) return;
    if (!ok || !json.beacon) return say([json.error || t('failed')], 'bad');
    take(json);
    done = true;
    const r = json.result || {};
    // The words are the server's, the same as Discord's private answer (api/_lantern_notice.js)
    if (['calmed', 'caught', 'dried', 'bought', 'opened', 'cleared'].includes(r.result)) flare();
    const good = [
      'shielded',
      'calmed',
      'caught',
      'chipped',
      'bought',
      'dried',
      'wished',
      'grabbed',
      'planted',
      'snowed',
      'routed',
      'cleared',
      'took',
      'rode',
      'handful',
      'held',
      'pulled',
      'wrapped',
      'guessed',
      'skipped',
      'opened',
    ].includes(r.result);
    // (a try made: the dials are cleared for the next; one tried already keeps them)
    if (kind === 'chest' && r.result !== 'tried') {
      chestPicked = { at: 0, picks: [] };
      drawEvent();
    }
    // A snowball's or a handful's result goes in the event's own line: as a card it came and went
    // between one line and two, and the page moved with it (owner, 2026-12-29). A sticker keeps its card
    if (
      ['snowball', 'hoard', 'cat', 'shadow', 'cracker', 'swap'].includes(kind) &&
      state.data.beacon.event?.on &&
      !r.gift?.mine
    )
      return eventSaid(r, json.notice);
    if (r.gift?.mine) state.toldGift = state.data.beacon.event?.at;
    if (!state.data.beacon.event?.on) toldEnd(state.data.beacon.event?.at);
    // (as the outcome itself when this press ended it: it takes the outcome's place, not a
    // place beside it)
    tell(
      json.notice,
      ['poor', 'woke'].includes(r.result) ? 'bad' : good ? 'ok' : '',
      'ln-toast',
      [r.gift?.mine && { id: r.gift.sticker }],
      !state.data.beacon.event?.on,
    );
    if (r.gift?.mine) markNew(r.gift.sticker);
  } catch {
    // (the connection dropped: said, not left silent)
    say([t('failed')], 'bad');
  } finally {
    state.busy = false;
    // Nothing came of it: the button is given back (it stayed greyed until the next redraw)
    if (!done && state.data) drawEvent();
    tick();
    freeButtons();
  }
}

/** The Hearth's Lucky Embers: added to a drop's Shiny chance. */
function luckyNow() {
  const u = state.data?.shop?.hearth?.find((x) => x.id === 'lucky');
  return u ? u.step * (u.level || 0) : 0;
}

/** When the beacon reaches its next level (an hour kept lit each), or the top, or cold. */
function drawNext(b, fuel) {
  $('ln-next').textContent =
    fuel <= 0 ? '—' : b.levelUpAt ? relative(b.levelUpAt) : t('fact_next_top');
}

function favourNow() {
  const g = state.data?.shop?.trader?.goal;
  return g?.favourUntil > serverNow() ? g.favour : 0;
}

/** The fire shape of the week, burning as it does when roaring, and its one button. */
function drawTraderShape(x, coins) {
  const box = $('ln-trader-shape');
  box.hidden = !x;
  if (!x) return;
  // (the picture stays as it is between checks, so it isn't started again)
  if (box.dataset.shape !== x.id) {
    box.dataset.shape = x.id;
    const src = reach(shapeSrc(`${x.id}/${x.own || 'gold'}`, 'classic', 'roaring'));
    box.innerHTML = `${src ? `<img src="${src}" alt="" width="330" height="391" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : ''}<div><span class="ln-shape-week">${esc(t('trader_shape'))}</span><strong>${esc(t(`shape_${x.id}`))}</strong><span class="ln-title-how">${esc(t(`shape_${x.id}_about`))}</span><span id="ln-trader-shape-act"></span></div>`;
  }
  $('ln-trader-shape-act').innerHTML = x.owned
    ? `<span class="ln-title-worn">${esc(t('trader_owned'))}</span>`
    : `<button type="button" class="btn ln-flame-btn ln-shape-btn" data-shape="${esc(x.id)}"${forSale(x.cost)}${coins >= x.cost && !state.busy ? '' : ' disabled'}>${coinsBtn(t('buy', { cost: num(x.cost) }))}</button>`;
}

/** The shape's own frame and album book, in the player's colours, sold beside it. */
function drawTraderLooks(looks, coins) {
  const box = $('ln-trader-looks');
  const html = looks
    .map((x) => {
      const src = shapeLookSrc(x.kind, x.id, wornMix(x.id));
      if (!src) return '';
      const act = x.owned
        ? `<span class="ln-title-worn">${esc(t('trader_owned'))}</span>`
        : `<button type="button" class="btn ln-flame-btn ln-look-btn" data-kind="${x.kind}" data-look="${esc(x.id)}"${forSale(x.cost)}${coins >= x.cost && !state.busy ? '' : ' disabled'}>${coinsBtn(t('buy', { cost: x.cost }))}</button>`;
      return `<div class="ln-trader-look"><img src="${src}" alt="" width="120" height="78" loading="lazy" decoding="async" referrerpolicy="no-referrer"><strong>${esc(t(`look_${x.kind}_${x.id}`))}</strong><span class="ln-title-how">${esc(t(`trader_${x.kind}_note`))}</span>${act}</div>`;
    })
    .join('');
  box.hidden = !html;
  // (drawn again only when something in it changes, so its pictures don't start over)
  if (drawTraderLooks.html !== html) box.innerHTML = drawTraderLooks.html = html;
}

/** The Wandering Trader: the fire shape and title of the week and the alliance's weekly goal. */
function drawTrader() {
  const d = state.data;
  const tr = d.shop?.trader;
  $('ln-trader').hidden = !tr;
  if (!tr) return;
  const coins = d.me.coins || 0;
  const g = tr.goal;
  const pct = Math.round(g.favour * 100);
  $('ln-trader-ends').textContent = t('trader_ends', { when: relative(g.ends) });
  drawTraderShape(tr.shape, coins);
  drawTraderLooks(tr.looks || [], coins);
  const title = tr.title;
  $('ln-trader-title').innerHTML =
    `<div><strong>${esc(title.name)}</strong><span class="ln-booster-line">${esc(t('trader_title_note'))}</span></div>${
      title.owned
        ? `<span class="ln-title-worn">${esc(t('trader_owned'))}</span>`
        : `<button type="button" class="btn ln-wear" data-title="${esc(title.id)}"${forSale(title.cost)}${coins >= title.cost && !state.busy ? '' : ' disabled'}>${coinsBtn(t('buy', { cost: title.cost }))}</button>`
    }`;
  const gifts = g.done
    ? ''
    : d.shop.gifts
        .map(
          (n) =>
            `<button type="button" class="btn ln-goal-give" data-amount="${n}"${coins > 0 && !state.busy ? '' : ' disabled'}>${coinsBtn(t('give', { n }))}</button>`,
        )
        .join('');
  const status =
    g.favourUntil > serverNow()
      ? t('favour_on', { pct, when: relative(g.favourUntil) })
      : g.done
        ? t('trader_goal_done')
        : t('trader_goal_next', { pct, hours: g.hours });
  $('ln-trader-goal').innerHTML = `
    <div class="ln-upgrade-head"><strong>${esc(t('trader_goal_title'))}</strong><span class="ln-upgrade-level">${esc(`${num(g.given)}/${num(g.need)}`)}</span></div>
    <p class="ln-upgrade-effect">${esc(status)}</p>
    <div class="ln-upgrade-track" role="progressbar" aria-label="${esc(t('trader_goal_title'))}" aria-valuemin="0" aria-valuemax="${g.need}" aria-valuenow="${g.given}"><div class="ln-upgrade-fill" style="width:${Math.round((g.given / g.need) * 100)}%"></div></div>
    <div class="ln-upgrade-foot"><span>${esc(t('trader_goal_note'))}</span><span class="ln-gifts">${gifts}</span></div>`;
}

/**
 * The Style tab's rows (owner, 2026-12-23: less space on a phone): a row of small swatches,
 * and under it one line for the swatch that's picked (its picture, name and its one button).
 * Picking only looks: nothing is bought or worn until the line's button is pressed.
 */
const picked = {
  shape: null,
  flame: null,
  dark: null,
  star: null,
  look: null,
  flameLook: '',
  ember: null,
};
// The ember styles for coins (api/_lantern_embers.js; '' is the fire's own sparks)
const EMBER_IDS = ['petals', 'stars', 'snow', 'fireflies', 'runes'];
const swatch = (row, key, { worn, pick, owned, cost, lock = '', cls = '' }, inner) =>
  `<li class="ln-flame${cls}${worn ? ' is-worn' : ''}${pick ? ' is-picked' : ''}">
    <button type="button" class="ln-swatch" data-pick="${row}" data-key="${esc(key)}" aria-pressed="${pick ? 'true' : 'false'}">${inner}${
      worn
        ? `<span class="ln-swatch-mark">${ic('check')}</span>`
        : owned
          ? ''
          : lock
            ? `<span class="ln-swatch-cost ln-swatch-lock">${esc(lock)}</span>`
            : `<span class="ln-swatch-cost">${num(cost)}</span>`
    }</button>
  </li>`;
const pickLine = (art, name, note, action) =>
  `${art}<span class="ln-pick-text"><strong>${esc(name)}</strong>${note ? `<span class="ln-title-how">${esc(note)}</span>` : ''}</span>${action}`;

/** The flame colours: a swatch each (Black and Starfire too, which burn over the colour worn). */
function drawFlames() {
  const d = state.data;
  const fl = d.flames;
  $('ln-flames-part').hidden = !fl;
  if (!fl) return;
  const coins = d.me.coins || 0;
  const dark = fl.dark;
  // Black isn't a colour: its swatch is a switch beside the row's pick, so any colour can be
  // seen with it or without before either is bought (owner, 2026-12-23)
  // The shapes they own, and the colours for the one picked: its own first, where it has one
  const shapes = fl.shapes;
  if (!shapes.list.some((s) => s.id === picked.shape)) picked.shape = shapes.worn;
  const own = shapes.list.find((s) => s.id === picked.shape).own;
  const worn = own && shapes.own ? own : fl.worn;
  const colours = [...(own ? [{ id: own, owned: true, cost: 0 }] : []), ...fl.list];
  if (!colours.some((f) => f.id === picked.flame)) picked.flame = worn;
  if (!dark) picked.dark = false;
  else if (picked.dark === null) picked.dark = dark.on;
  // Starfire, likewise (2026-12-27; absent while it is held back from this player)
  const star = fl.star;
  if (!star) picked.star = false;
  else if (picked.star === null) picked.star = star.on;
  const dot = (id) => {
    const [hot, warm, dim] = EMBERS[id] || EMBERS[''];
    return `<span class="ln-flame-dot${isRainbow(id) ? ' is-rainbow' : ''}" style="--hot:${hot};--warm:${warm};--dim:${dim}"></span>`;
  };
  const shapeLook = (shape, look = '') =>
    shape && reach(shapeSrc(`${shape}/${look || 'gold'}`, 'classic', 'steady'));
  $('ln-shapes-part').hidden = shapes.list.length < 2;
  // (drawn again only when something in it changes, so its pictures don't start over)
  const row = shapes.list
    .map((s) =>
      swatch(
        'shape',
        s.id,
        { worn: s.id === shapes.worn, pick: s.id === picked.shape, owned: true },
        `<img class="ln-shape-mark" src="${shapeLook(s.id, s.own) || brazierSrc('classic', 'steady')}" alt="" loading="lazy" referrerpolicy="no-referrer"><span>${esc(t(`shape_${s.id || 'plain'}`))}</span>`,
      ),
    )
    .join('');
  if (drawFlames.row !== row) $('ln-shapes').innerHTML = drawFlames.row = row;
  $('ln-flames').innerHTML =
    colours
      .map((f) =>
        swatch(
          'flame',
          f.id,
          {
            worn: f.id === worn,
            pick: f.id === picked.flame,
            owned: f.owned,
            cost: f.cost,
            // (unlocked, not bought: how many colours are bought of those it takes)
            lock: f.unlock ? `${Math.min(f.have, f.unlock)}/${f.unlock}` : '',
          },
          `${dot(f.id)}<span>${esc(t(own && f.id === own ? `shape_${own}` : `flame_${f.id || 'gold'}`))}</span>`,
        ),
      )
      .join('') +
    (dark
      ? swatch(
          'dark',
          'black',
          {
            worn: dark.on,
            pick: picked.dark,
            owned: dark.owned,
            cost: dark.cost,
            cls: ' ln-flame-dark',
          },
          `${dot('black')}<span>${esc(t('flame_black'))}</span>`,
        )
      : '') +
    (star
      ? swatch(
          'star',
          'starfire',
          {
            worn: star.on,
            pick: picked.star,
            owned: star.owned,
            cost: star.cost,
            cls: ' ln-flame-dark ln-flame-star',
          },
          `${dot('starfire')}<span>${esc(t('flame_starfire'))}</span>`,
        )
      : '');
  // The line: the brazier burning in the picked colour, under Black if that's switched in.
  // Lazy: not fetched while the Style tab is closed
  const id = picked.flame;
  // (Starfire takes the picked colour when its switch is on and that colour's pictures are made)
  const canMatch = !!star && star.matched.includes(id || 'gold');
  const look = lookOf(id, {
    dark: picked.dark,
    star: picked.star,
    match: canMatch && star.match,
  });
  // (the frames and covers have no indigo: in the player's own colour)
  picked.flameLook = id === own && own ? fl.look : look || '';
  // (over a shape Starfire always takes the colour)
  const mix = `${id || 'gold'}${picked.star ? '-starfire' : ''}${picked.dark ? '-black' : ''}`;
  const pic = shapeLook(picked.shape, mix) || reach(brazierSrc('classic', 'steady', look));
  const art = `<img class="ln-pick-art" src="${pic}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
  const f = colours.find((x) => x.id === id);
  const acts = [];
  if (picked.shape !== shapes.worn)
    acts.push(
      `<button type="button" class="btn ln-flame-btn ln-shape-btn" data-shape="${esc(picked.shape)}"${state.busy ? ' disabled' : ''}>${esc(t('shape_use'))}</button>`,
    );
  const locked = f.unlock && !f.owned; // (not for coins: no button until it is theirs)
  if (id !== worn && !locked)
    acts.push(
      f.owned
        ? `<button type="button" class="btn ln-flame-btn" data-flame="${esc(id)}"${state.busy ? ' disabled' : ''}>${esc(t('flame_use'))}</button>`
        : `<button type="button" class="btn ln-flame-btn" data-flame="${esc(id)}"${forSale(f.cost)}${coins >= f.cost && !state.busy ? '' : ' disabled'}>${coinsBtn(t('buy', { cost: f.cost }))}</button>`,
    );
  // Black's own button, when the line differs from what's worn: on (bought first), or off
  if (dark && picked.dark !== dark.on) {
    const label = dark.on
      ? esc(t('flame_dark_off'))
      : dark.owned
        ? esc(t('flame_dark_on'))
        : `${dot('black')}${coinsBtn(t('buy', { cost: dark.cost }))}`;
    const ok = (dark.owned || coins >= dark.cost) && !state.busy;
    acts.push(
      `<button type="button" class="btn ln-flame-btn" data-flame="black"${dark.owned ? '' : forSale(dark.cost)} aria-pressed="${dark.on ? 'true' : 'false'}"${ok ? '' : ' disabled'}>${label}</button>`,
    );
  }
  // Starfire's own button, the same way
  if (star && picked.star !== star.on) {
    const label = star.on
      ? esc(t('flame_star_off'))
      : star.owned
        ? esc(t('flame_star_on'))
        : `${dot('starfire')}${coinsBtn(t('buy', { cost: star.cost }))}`;
    const ok = (star.owned || coins >= star.cost) && !state.busy;
    acts.push(
      `<button type="button" class="btn ln-flame-btn" data-flame="starfire"${star.owned ? '' : forSale(star.cost)} aria-pressed="${star.on ? 'true' : 'false'}"${ok ? '' : ' disabled'}>${label}</button>`,
    );
  }
  // (one still locked isn't "your flame": its line says what unlocks it, and has no button)
  if (!acts.length && !locked)
    acts.push(`<span class="ln-title-worn">${esc(t('flame_in_use'))}</span>`);
  const name = t(own && id === own ? `shape_${own}` : `flame_${id || 'gold'}`);
  $('ln-flame-pick').innerHTML = pickLine(
    art,
    [
      picked.shape ? t(`shape_${picked.shape}`) : '',
      name,
      picked.star ? t('flame_starfire') : '',
      picked.dark ? t('flame_black') : '',
    ]
      .filter(Boolean)
      .join(' + '),
    picked.star
      ? `${t(picked.shape ? 'shape_star_note' : 'flame_star_note')}${star.steward ? ` ${t('flame_star_steward')}` : ''}`
      : picked.dark
        ? t('flame_dark_note')
        : f.unlock
          ? t(f.owned ? 'flame_unlocked_note' : 'flame_unlock_note', {
              need: f.unlock,
              have: Math.min(f.have, f.unlock),
            })
          : f.steward
            ? t('flame_steward_note')
            : id
              ? own && id === own
                ? t('shape_own_note')
                : ''
              : t('flame_gold_note'),
    `<span class="ln-pick-acts">${acts.join('')}</span>`,
  );
  // "Match my flame colour" for Starfire: there once any colour's matched pictures are made,
  // while Starfire is on or being looked at; said plainly when the picked colour has none yet
  const sw = $('ln-star-match');
  sw.hidden = !(!picked.shape && star && star.matched.length && (star.on || picked.star));
  if (!sw.hidden) {
    sw.setAttribute('aria-checked', star.match ? 'true' : 'false');
    sw.disabled = state.busy;
    $('ln-star-match-note').textContent = t(
      !canMatch ? 'star_match_none' : star.match ? 'star_match_on' : 'star_match_off',
    );
  }
}

/** Starfire's "match my flame colour", on or off. */
async function toggleStarMatch() {
  const on = !state.data.flames?.star?.match;
  const out = await shopAction({ action: 'lantern-starmatch', on });
  if (!out) return;
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  say([t(on ? 'star_match_now_on' : 'star_match_now_off')], 'ok', 'ln-shop-toast');
}

/**
 * A fire shape's frame or book in the picture store (as shapeLookPicture, api/_lantern_looks.js),
 * `file` one of its other pictures; '' for any other look, or without a store.
 */
const SHAPE_LOOKS = ['phoenix', 'frostfire', 'storm'];
const shapeLookSrc = (kind, id, mix, file = kind === 'frame' ? 'frame' : 'book-small') =>
  SHAPE_LOOKS.includes(id) && storeBase()
    ? `${storeBase()}/lantern/looks/${id}/v1/${mix}/${file}.webp`
    : '';
const mixOf = (colour, star, dark) =>
  `${colour || 'gold'}${star ? '-starfire' : ''}${dark ? '-black' : ''}`;
/** The colours a fire shape's frame and book have for this player: its own (the storm's indigo)
 * only while they stoke in that. */
function wornMix(id, fl = state.data.flames) {
  if (!fl) return 'gold';
  const own = fl.shapes.worn === id && fl.shapes.own && FIRE_SHAPES[id]?.own;
  return mixOf(own || fl.worn, fl.star?.on, fl.dark?.on);
}
/** The same for the flame picked in the Style tab, worn or not. */
function pickedMix(id) {
  const fl = state.data.flames;
  if (!fl) return 'gold';
  const own = FIRE_SHAPES[picked.shape]?.own;
  const theirs = own && picked.flame === own && picked.shape !== id ? fl.worn : picked.flame;
  return mixOf(theirs, picked.star, picked.dark);
}
/**
 * A look the page can wear: a fire shape's comes from the store, so it is put on once its first
 * picture is here (its others follow), and the plain one stays if it can't be had.
 */
const lookReady = new Map(); // address -> true, false (failed), or who to tell (on its way)
function wearable(kind, id, flames, again) {
  const src = shapeLookSrc(kind, id, wornMix(id, flames), kind === 'frame' ? 'frame' : 'top');
  if (!src) return SHAPE_LOOKS.includes(id) ? '' : id;
  if (lookReady.get(src) === undefined || lookReady.get(src) instanceof Set) {
    // (asked for by the page and by an album at once: both are told)
    const waiting = lookReady.get(src);
    if (waiting) {
      waiting.add(again);
      return '';
    }
    const told = new Set([again]);
    lookReady.set(src, told);
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = img.onerror = (e) => {
      lookReady.set(src, e.type === 'load');
      if (state.data) for (const f of told) f();
    };
    img.src = src;
  }
  return lookReady.get(src) === true ? id : '';
}

// (black over any colour but white: a black ring and book edged in it; over white the black ones)
const lookFlame = (look) =>
  !isDark(look) ? look : look !== 'white-black' && isFlame(look) ? look : 'black';
/**
 * A player's frame and album cover, in their own flame, put on `app`: the page (this player's),
 * or another player's album (openAlbum). `again` is called when a shape's picture has come.
 */
function wearLooks(app, looks, flames, again) {
  app.dataset.lnFrame = wearable('frame', looks?.frame?.worn || '', flames, again);
  app.dataset.lnCover = wearable('cover', looks?.cover?.worn || '', flames, again);
  // (the fire shapes' pictures, for their rules in _css/portal/77-lantern.css)
  const put = (name, kind, file) => {
    const id = looks?.[kind]?.worn;
    const src = shapeLookSrc(kind, id, SHAPE_LOOKS.includes(id) ? wornMix(id, flames) : '', file);
    if (src) app.style.setProperty(`--ln-look-${name}`, `url('${src}')`);
    else app.style.removeProperty(`--ln-look-${name}`);
  };
  put('frame', 'frame', 'frame');
  for (const part of ['top', 'mid', 'bot', 'page-top', 'page-mid', 'page-bot'])
    put(part, 'cover', part);
  // In the player's own flame (not the brazier's, data-ln-flame: the last stoker's)
  app.dataset.lnLookFlame = lookFlame(flames?.look || '');
}

/**
 * The frames and album covers: a picture of each (the plain ones too, to go back), and the
 * picked one's line. The page wears the player's own (data-ln-frame, data-ln-cover).
 */
function drawLooks() {
  const d = state.data;
  const looks = d.looks;
  wearLooks($('ln-app'), looks, d.flames, drawLooks);
  // The shop's pictures follow the flame picked above (worn or not), so a colour and a book
  // can be seen together before either is bought (owner, 2026-12-23)
  const flame = lookFlame(d.flames ? picked.flameLook : '');
  $('ln-looks-part').hidden = !looks;
  if (!looks) return;
  const coins = d.me.coins || 0;
  const all = ['frame', 'cover'].flatMap((kind) =>
    looks[kind].list.map((x) => ({
      ...x,
      kind,
      key: `${kind}:${x.id}`,
      worn: x.id === looks[kind].worn,
    })),
  );
  if (!all.some((x) => x.key === picked.look)) picked.look = all.find((x) => x.worn)?.key;
  const pic = (x, cls = 'ln-look-pic') =>
    x.id
      ? `<img class="${cls}" src="${SHAPE_LOOKS.includes(x.id) ? shapeLookSrc(x.kind, x.id, pickedMix(x.id)) : `/images/lantern/looks/${flame ? `${esc(flame)}/` : ''}${x.kind}-${esc(x.id)}.webp`}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : `<span class="${cls} ln-look-plain is-${x.kind}"></span>`;
  const name = (x) => t(`look_${x.kind}_${x.id || 'none'}`);
  $('ln-looks').innerHTML = all
    .map((x) =>
      swatch(
        'look',
        x.key,
        {
          worn: x.worn,
          pick: x.key === picked.look,
          owned: x.owned,
          cost: x.cost,
          cls: ' ln-look',
        },
        `${pic(x)}<span>${esc(name(x))}</span>`,
      ),
    )
    .join('');
  const x = all.find((y) => y.key === picked.look);
  if (!x) return void ($('ln-look-pick').innerHTML = '');
  const btn = (label, ok) =>
    `<button type="button" class="btn ln-flame-btn ln-look-btn" data-kind="${x.kind}" data-look="${esc(x.id)}"${x.owned ? '' : forSale(x.cost)}${ok && !state.busy ? '' : ' disabled'}>${label}</button>`;
  const action = x.worn
    ? `<span class="ln-title-worn">${esc(t('look_in_use'))}</span>`
    : x.owned
      ? btn(esc(t('look_use')), true)
      : btn(coinsBtn(t('buy', { cost: x.cost })), coins >= x.cost);
  $('ln-look-pick').innerHTML = pickLine(pic(x, 'ln-look-pic ln-pick-art'), name(x), '', action);
}

/**
 * The ember styles (owner, 2026-12-26): a swatch each, the picked one's line with its button,
 * and under them the "match my flame" switch, always in view. What's drawn above the fire is
 * the last stoker's (drawTheme), so a style shows from the player's next stoke.
 */
function drawEmberStyles() {
  const d = state.data;
  const em = d.embers;
  $('ln-embers-part').hidden = !em;
  if (!em) return;
  const coins = d.me.coins || 0;
  if (!em.list.some((x) => x.id === picked.ember)) picked.ember = em.worn;
  const name = (id) => t(`ember_${id || 'sparks'}`);
  // A style's swatch: the first square of its painted strip (images/lantern/embers/<id>.webp)
  const mark = (id, cls = '') =>
    EMBER_IDS.includes(id)
      ? `<span class="ln-ember-mark is-sprite${cls}" style="background-image:url(/images/lantern/embers/${id}.webp)" aria-hidden="true"></span>`
      : `<span class="ln-ember-mark${cls}" aria-hidden="true">✨</span>`;
  $('ln-ember-styles').innerHTML = em.list
    .map((x) =>
      swatch(
        'ember',
        x.id,
        { worn: x.id === em.worn, pick: x.id === picked.ember, owned: x.owned, cost: x.cost },
        `${mark(x.id)}<span>${esc(name(x.id))}</span>`,
      ),
    )
    .join('');
  const x = em.list.find((y) => y.id === picked.ember);
  const btn = (label, ok) =>
    `<button type="button" class="btn ln-flame-btn ln-ember-btn" data-ember="${esc(x.id)}"${x.owned ? '' : forSale(x.cost)}${ok && !state.busy ? '' : ' disabled'}>${label}</button>`;
  $('ln-ember-pick').innerHTML = x
    ? pickLine(
        mark(x.id, ' ln-pick-art'),
        name(x.id),
        x.id ? '' : t('ember_sparks_note'),
        x.id === em.worn
          ? `<span class="ln-title-worn">${esc(t('ember_in_use'))}</span>`
          : x.owned
            ? btn(esc(t('ember_use')), true)
            : btn(coinsBtn(t('buy', { cost: x.cost })), coins >= x.cost),
      )
    : '';
  const sw = $('ln-ember-match');
  sw.setAttribute('aria-checked', em.match ? 'true' : 'false');
  sw.disabled = state.busy;
  $('ln-ember-match-note').textContent = t(em.match ? 'ember_match_on' : 'ember_match_off');
}

/** An ember style: used from now on, bought first if it's new to the player. */
async function useEmber(btn) {
  if (asksFirst(btn)) return;
  const id = btn.dataset.ember || '';
  const name = t(`ember_${id || 'sparks'}`);
  const out = await shopAction({ action: 'lantern-ember', ember: id });
  if (!out) return;
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-shop-toast');
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  say([t(out.bought ? 'ember_bought' : 'ember_now', { name })], 'ok', 'ln-shop-toast');
}

/** "Match my flame", on or off. */
async function toggleEmberMatch() {
  const on = !state.data.embers?.match;
  const out = await shopAction({ action: 'lantern-embermatch', on });
  if (!out) return;
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  say([t(on ? 'ember_match_now_on' : 'ember_match_now_off')], 'ok', 'ln-shop-toast');
}

/** A frame or cover: shown from now on, bought first if it's new to the player. */
async function useLook(btn) {
  if (asksFirst(btn)) return;
  const { kind, look } = btn.dataset;
  const name = t(`look_${kind}_${look || 'none'}`);
  const out = await shopAction({ action: 'lantern-look', kind, look });
  if (!out) return;
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-shop-toast');
  if (out.result === 'away') return say([t('shape_away', { name })], 'bad', 'ln-shop-toast');
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  say([t(out.bought ? 'look_bought' : 'look_now', { name })], 'ok', 'ln-shop-toast');
}

/**
 * The player's character at the fire (owner, 2026-12-23): a line with the one that stands for
 * them, opening a grid of the townsfolk's faces, four across (so sixteen stay four short rows
 * on a phone). A press chooses at once: it's free, but for those for coins, whose price
 * is on them until they're theirs and whose first press asks. "Surprise me" leaves it to the game.
 */
function drawChars() {
  const v = state.data.villager;
  const line = $('ln-char-pick');
  if (!v || !line) return;
  const worn = v.worn || 0;
  const mine = (state.data.beacon.crowd || []).find((c) => c.mine);
  // Chosen for them: the one they're standing as now, if they're at the fire
  const fig = worn || mine?.fig || 0;
  line.innerHTML = `<span class="ln-pick-art ln-char-art">${
    fig
      ? `<img src="/images/lantern/villagers/${fig}.webp" alt="" loading="lazy" decoding="async" />`
      : '<span class="ln-char-any" aria-hidden="true">?</span>'
  }</span><span class="ln-pick-text"><strong>${esc(t(worn ? 'char_yours' : 'char_auto_on'))}</strong><span>${esc(t('char_change'))}</span></span>`;
  const people = Math.min(v.people || v.count, v.count);
  const nameOf = (n) =>
    !n ? t('char_auto') : FIGURE_NAMES[n] ? t(`char_${FIGURE_NAMES[n]}`) : t('char_n', { n });
  const paid = (n) =>
    `<li><button type="button" class="ln-char is-paid" data-villager="${n}" data-cost="${esc(num(v.paid[n].cost))}" data-label="${esc(num(v.paid[n].cost))}"${state.busy ? ' disabled' : ''}><img src="/images/lantern/villagers/face-${n}.webp" alt="${esc(nameOf(n))}" width="96" height="96" loading="lazy" decoding="async" /><b class="ln-char-price">${coinsBtn(num(v.paid[n].cost))}</b></button></li>`;
  const tile = (n) => (v.paid?.[n] && !v.paid[n].owned ? paid(n) : free(n));
  const free = (n) =>
    `<li><button type="button" class="ln-char${n === worn ? ' is-worn' : ''}" data-villager="${n}" aria-pressed="${n === worn}"${state.busy ? ' disabled' : ''} aria-label="${esc(nameOf(n))}">${
      n
        ? `<img src="/images/lantern/villagers/face-${n}.webp" alt="" width="96" height="96" loading="lazy" decoding="async" />`
        : `<span class="ln-char-any" aria-hidden="true">?</span><span class="ln-char-auto">${esc(t('char_auto'))}</span>`
    }</button></li>`;
  // The townsfolk, then the animals under a heading of their own (owner, 2026-12-26)
  const all = Array.from({ length: Math.min(v.count, VILLAGER_H.length) }, (_, i) => i + 1);
  const person = (n) => n <= people || PEOPLE_TOO.includes(n);
  $('ln-char-grid').innerHTML =
    [0, ...all.filter(person)].map(tile).join('') +
    (all.some((n) => !person(n))
      ? `<li class="ln-char-head">${esc(t('char_animals'))}</li>${all
          .filter((n) => !person(n))
          .map(tile)
          .join('')}`
      : '');
}
async function useVillager(btn) {
  // (one for coins, too dear for them: said at once, rather than asked and then refused)
  const cost = state.data.villager?.paid?.[btn.dataset.villager]?.cost;
  const coins = state.data.me.coins || 0;
  if (btn.dataset.cost && coins < cost)
    return say([t('too_poor', { cost, coins })], 'bad', 'ln-shop-toast');
  if (asksFirst(btn)) return;
  const out = await shopAction({
    action: 'lantern-villager',
    villager: Number(btn.dataset.villager),
  });
  if (!out) return;
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-shop-toast');
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  say(
    [t(out.bought ? 'char_bought' : out.villager ? 'char_now' : 'char_auto_now')],
    'ok',
    'ln-shop-toast',
  );
}

/** A fire shape ('' : the brazier's own fire): stoked in from now on, or bought from the trader. */
async function useShape(btn) {
  if (asksFirst(btn)) return;
  const id = btn.dataset.shape;
  const name = t(`shape_${id || 'plain'}`);
  const out = await shopAction({ action: 'lantern-shape', shape: id });
  if (!out) return;
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-shop-toast');
  if (out.result === 'away') return say([t('shape_away', { name })], 'bad', 'ln-shop-toast');
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  // The Style tab shows it as it is worn
  picked.shape = id;
  if (out.bought) picked.flame = null;
  drawFlames();
  drawLooks();
  const said = out.bought ? 'shape_bought' : id ? 'shape_now' : 'shape_plain_now';
  say([t(said, { name })], 'ok', 'ln-shop-toast');
}

/** A flame colour: stoked in from now on, bought first if it's new to the player. */
async function useFlame(btn) {
  if (asksFirst(btn)) return;
  const id = btn.dataset.flame;
  const own = FIRE_SHAPES[picked.shape]?.own;
  const name = t(own && id === own ? `shape_${own}` : `flame_${id || 'gold'}`);
  const out = await shopAction({ action: 'lantern-flame', flame: id, shape: picked.shape || '' });
  if (!out) return;
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-shop-toast');
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  if (out.dark !== undefined)
    return say(
      [t(out.bought ? 'flame_dark_bought' : out.dark ? 'flame_dark_now' : 'flame_dark_gone')],
      'ok',
      'ln-shop-toast',
    );
  if (out.star !== undefined)
    return say(
      [t(out.bought ? 'flame_star_bought' : out.star ? 'flame_star_now' : 'flame_star_gone')],
      'ok',
      'ln-shop-toast',
    );
  say([t(out.bought ? 'flame_bought' : 'flame_now', { name })], 'ok', 'ln-shop-toast');
}

/** 🌟 An achievement's Shiny bought: the first press asks, the second buys it. */
async function buyAchShiny(btn) {
  if (!pressedTwice(btn, t('achieve_shiny_sure', { cost: btn.dataset.cost }))) return;
  const id = btn.dataset.ach;
  const name = (state.data.achievements || []).find((a) => a.id === id)?.name || id;
  const out = await shopAction({ action: 'lantern-achshiny', achievement: id }, 'ln-toast');
  if (!out) return;
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-toast');
  if (out.result !== 'ok' && out.result !== 'have') return say([t('failed')], 'bad', 'ln-toast');
  say([t('achieve_shiny_done', { name, coins: out.coins ?? '' })], 'ok', 'ln-toast');
}

/** Coins to the trader's weekly goal. */
async function giveGoal(btn) {
  const out = await shopAction({ action: 'lantern-goal', amount: Number(btn.dataset.amount) });
  if (!out) return;
  if (out.result === 'done') return say([t('trader_goal_done')], '', 'ln-shop-toast');
  if (out.result === 'poor') return say([t('no_coins')], 'bad', 'ln-shop-toast');
  const g = state.data.shop?.trader?.goal;
  if (!g) return;
  say(
    [
      t('trader_gave', { n: out.given }),
      out.reached ? t('trader_reached', { pct: Math.round(g.favour * 100) }) : '',
    ],
    'ok',
    'ln-shop-toast',
  );
  if (out.reached) flare();
}

/** A title's name: the server's (in the player's language). */
const titleName = (x) => x?.name || x?.id || '';

/** The shop's Titles: level, earned and bought, with what each takes and a button to wear. */
/**
 * A name as the scene's label shows it (owner, 2027-01-01: the labels ran into each other and
 * were cut, so the tag and the rank are shown, not spelt out). "[PHNX] Seventy - R4" reads
 * "Seventy" in PHNX's colour with a shield; R5 has a crown, lower ranks nothing. The colours
 * are the site's own for the NAP alliances (_data/alliances.yml), this fire's alliance too.
 * A guest from afar (a tag the site doesn't know) keeps the tag and has a colour of their own.
 * Only here: the leaderboards, messages and bubbles keep the whole name.
 */
const FAR_COLOR = '#b9a7e6';
const plainTag = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
function sceneName(name, whose = '') {
  const whole = String(name || '').trim();
  const own = plainTag(state.data?.set?.alliance);
  let s = whole;
  let color = '';
  let far = false;
  const tag = /^\[([^\]]{1,8})\]\s*/.exec(s);
  if (tag) {
    const letters = plainTag(tag[1]);
    // (letter case tells RâvN from RÂVN, so only this fire's own tag may be typed in any case)
    const known =
      Object.keys(ALLIANCE_COLORS).find((k) => plainTag(k) === letters) ||
      (own && letters.toLowerCase() === own.toLowerCase()
        ? Object.keys(ALLIANCE_COLORS).find((k) => plainTag(k) === own)
        : '');
    if (known) color = ALLIANCE_COLORS[known];
    else if (own && letters.toLowerCase() === own.toLowerCase()) color = '';
    else far = true;
    if (!far) s = s.slice(tag[0].length);
  }
  const rank = /\s*[-–|]\s*R([1-5])$/i.exec(s);
  if (rank) s = s.slice(0, rank.index);
  if (!s) return { text: whole, color: '', rank: 0, far: false };
  // The game itself knows best (their sign-in's alliance and rank, "PHNX|4": api/_lantern.js
  // whoNote): that, whatever the name says; a tag in the name is only dropped
  const [al, rk] = String(whose || '').split('|');
  if (al) {
    const k =
      Object.keys(ALLIANCE_COLORS).find((x) => plainTag(x) === plainTag(al)) ||
      Object.keys(ALLIANCE_COLORS).find(
        (x) => plainTag(x).toLowerCase() === plainTag(al).toLowerCase(),
      );
    if (k && far) s = s.slice(tag[0].length).replace(/\s*[-–|]\s*R[1-5]$/i, '') || s;
    return {
      text: s,
      color: k ? ALLIANCE_COLORS[k] : FAR_COLOR,
      rank: Number(rk) === 5 ? 5 : Number(rk) === 4 ? 4 : 0,
      far: !k,
    };
  }
  // What the name doesn't say, the album may: a player with a sticker of that name has an
  // alliance and a rank there (the name's own tag and rank come first)
  const known = stickerPlayers().get(s.toLowerCase());
  if (known && !tag) {
    far = known.far;
    color = known.color;
  }
  return {
    text: s,
    color: far ? FAR_COLOR : color,
    rank: rank ? Number(rank[1]) : known?.rank || 0,
    far,
  };
}
// The album's players by name: { color, far, rank } (made again only when the album changes)
let stickerPlayersOf = null;
let stickerPlayersMap = new Map();
function stickerPlayers() {
  const list = state.data?.stickers;
  if (list === stickerPlayersOf) return stickerPlayersMap;
  stickerPlayersOf = list;
  stickerPlayersMap = new Map();
  const colorOf = (al) => {
    const k = Object.keys(ALLIANCE_COLORS).find((x) => plainTag(x) === plainTag(al));
    return k ? ALLIANCE_COLORS[k] : '';
  };
  const twice = new Set();
  for (const s of list || []) {
    const rank = /^R([1-5])$/.exec(String(s.rank || ''));
    if (!rank) continue; // (not a player: a hero, a fire, odds and ends)
    const al = s.guest || state.data?.set?.alliance || '';
    const color = al === 'afar' ? '' : colorOf(al);
    const key = String(s.name || '')
      .trim()
      .toLowerCase();
    // (two players of one name in different alliances: the album can't say which this is)
    const was = stickerPlayersMap.get(key);
    if (was && (was.color !== color || was.rank !== Number(rank[1]))) twice.add(key);
    stickerPlayersMap.set(key, { color, far: !color, rank: Number(rank[1]) });
  }
  for (const key of twice) stickerPlayersMap.delete(key);
  return stickerPlayersMap;
}

// The Style tab's parts fold up (owner, 2027-01-01): the tab was six screens long on a phone.
// One part is open at a time; each heading says what is on now ("Ember styles · Stars"); this
// device remembers the open one ('none' = all shut; the flame colours the first time).
const STYLE_OPEN_KEY = 'lantern-style-open';
const styleParts = () => [...document.querySelectorAll('#ln-panel-style .ln-shop-part')];
const stylePartId = (part) =>
  [...part.classList].find((c) => c !== 'ln-shop-part' && /^ln-.+-part$/.test(c)) || '';
function setupStyleFolds() {
  for (const part of styleParts()) {
    const h = part.querySelector(':scope > h3');
    if (!h || h.querySelector('.ln-style-fold')) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ln-style-fold';
    btn.append(...h.childNodes);
    const now = document.createElement('span');
    now.className = 'ln-style-now';
    btn.append(now);
    btn.insertAdjacentHTML('beforeend', ic('chevron'));
    h.append(btn);
    btn.addEventListener('click', () => {
      const id = stylePartId(part);
      state.styleOpen = state.styleOpen === id ? '' : id;
      try {
        localStorage.setItem(STYLE_OPEN_KEY, state.styleOpen || 'none');
      } catch {
        // (private windows: the choice lasts this visit)
      }
      holdTabs(drawStyleFolds);
    });
  }
  const kept = stored(STYLE_OPEN_KEY);
  state.styleOpen = kept === 'none' ? '' : kept || 'ln-flames-part';
  // What is on now follows the part's own drawing
  new MutationObserver(drawStyleFolds).observe($('ln-panel-style'), {
    childList: true,
    subtree: true,
    characterData: true,
  });
  drawStyleFolds();
}
function drawStyleFolds() {
  const parts = styleParts();
  // The one remembered isn't there (not on offer to this player): the first that is
  const open =
    state.styleOpen && !parts.some((p) => !p.hidden && stylePartId(p) === state.styleOpen)
      ? stylePartId(parts.find((p) => !p.hidden) || parts[0])
      : state.styleOpen;
  for (const part of parts) {
    const btn = part.querySelector('.ln-style-fold');
    if (!btn) continue;
    const shut = stylePartId(part) !== open;
    if (part.classList.contains('is-shut') !== shut) part.classList.toggle('is-shut', shut);
    if (btn.getAttribute('aria-expanded') !== String(!shut))
      btn.setAttribute('aria-expanded', String(!shut));
    const on =
      part.querySelector('.ln-tt-row.is-worn strong') ||
      part.querySelector('.ln-pick .ln-pick-text strong');
    const text = on ? on.textContent.trim() : '';
    const now = btn.querySelector('.ln-style-now');
    if (now.textContent !== text) now.textContent = text;
  }
}

function drawTitles() {
  const d = state.data;
  const titles = d.titles;
  $('ln-titles').closest('.ln-titles-part').hidden = !titles;
  if (!titles) return;
  const coins = d.me.coins || 0;
  const worn = d.me.title;
  const how = (x) => {
    if (x.kind === 'level') return t('titles_from_level', { level: x.from });
    if (x.kind === 'trader') return t('titles_from_trader');
    if (x.kind === 'earned') {
      return t('titles_progress', {
        have: num(x.have),
        need: num(x.need),
        what: t(`titles_stat_${x.stat}`),
      });
    }
    return '';
  };
  const button = (x) => {
    if (x.id === worn) return `<span class="ln-title-worn">${esc(t('titles_worn'))}</span>`;
    const off = state.busy ? ' disabled' : '';
    if (x.owned) {
      return `<button type="button" class="btn ln-wear" data-title="${esc(x.id)}"${off}>${esc(t('titles_wear'))}</button>`;
    }
    if (x.kind === 'bought') {
      return `<button type="button" class="btn ln-wear" data-title="${esc(x.id)}"${forSale(x.cost)}${coins >= x.cost && !state.busy ? '' : ' disabled'}>${coinsBtn(t('buy', { cost: x.cost }))}</button>`;
    }
    return '';
  };
  const groups = ['level', 'earned', 'bought'].map((kind) => {
    const rows = titles.list
      .filter((x) => x.kind === kind || (kind === 'bought' && x.kind === 'trader' && x.owned))
      .map(
        (
          x,
        ) => `<li class="ln-tt-row${x.owned ? '' : ' is-locked'}${x.id === worn ? ' is-worn' : ''}">
          <div><strong>${esc(titleName(x))}</strong>${how(x) ? `<span class="ln-title-how">${esc(how(x))}</span>` : ''}</div>
          ${button(x)}
        </li>`,
      )
      .join('');
    const back =
      kind === 'level' && titles.chosen
        ? `<button type="button" class="btn ln-wear ln-title-back" data-title=""${state.busy ? ' disabled' : ''}>${esc(t('titles_level_back'))}</button>`
        : '';
    return `<li class="ln-title-group"><h4>${esc(t(`titles_${kind}_group`))}</h4><ul>${rows}</ul>${back}</li>`;
  });
  $('ln-titles').innerHTML = groups.join('');
}

/** Wearing a title, buying it first if it's for sale ('' = their level's). */
async function wear(btn) {
  if (asksFirst(btn)) return;
  const id = btn.dataset.title;
  const x = state.data.titles?.list.find((y) => y.id === id);
  const out = await shopAction({ action: 'lantern-title', title: id });
  if (!out) return;
  const name = titleName(x);
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-shop-toast');
  if (out.result === 'locked') return say([t('titles_locked', { name })], 'bad', 'ln-shop-toast');
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  const now = state.data.me.titleName || titleName({ id: state.data.me.title });
  say(
    [out.bought ? t('titles_bought', { name }) : t('titles_now', { name: now })],
    'ok',
    'ln-shop-toast',
  );
}

/** Coins to a Hearth upgrade. */
async function give(btn) {
  const upgrade = btn.dataset.upgrade;
  const out = await shopAction({
    action: 'lantern-give',
    upgrade,
    amount: Number(btn.dataset.amount),
  });
  if (!out) return;
  const name = upgradeName(upgrade);
  if (out.result === 'maxed') return say([t('hearth_maxed', { name })], '', 'ln-shop-toast');
  if (out.result === 'poor') return say([t('no_coins')], 'bad', 'ln-shop-toast');
  say(
    [
      t('gave', { n: out.given, name }),
      out.levelUp ? t('hearth_up', { name, level: out.levelUp }) : '',
    ],
    'ok',
    'ln-shop-toast',
  );
  if (out.levelUp) flare();
}

/** An Ember Market booster. */
async function buy(btn) {
  const id = btn.dataset.booster;
  const out = await shopAction({ action: 'lantern-buy', booster: id });
  if (!out) return;
  if (out.result === 'active') return say([t('boost_active')], '', 'ln-shop-toast');
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-shop-toast');
  if (out.result !== 'ok') return say([t('failed')], 'bad', 'ln-shop-toast');
  const b = state.data.shop.boosters.find((x) => x.id === id);
  say(
    [t('bought', { name: boosterName(id), mult: num(b?.mult || 1), when: relative(out.until) })],
    'ok',
    'ln-shop-toast',
  );
}

/**
 * The buttons drawn greyed while a request was on its way, given back (2026-12-24: an answer's
 * full redraw came while the page was still busy, so after an event press the Shop and Style
 * buttons, and after any press the achievements' Shiny button, stayed greyed until the next
 * check, up to five minutes).
 */
function freeButtons() {
  if (!state.data) return;
  drawShop();
  drawAchievements();
}

/**
 * The Fire tab's streak milestones (owner, 2026-12-30; the rules are the server's,
 * api/_lantern_miles.js): four of them, the way to the next one, and the player's own stokes, or
 * the button for the reward that waits.
 */
const milePrize = (m) =>
  [t('mile_coins', { n: m.coins }), m.sticker && t(m.shiny ? 'mile_shiny' : 'mile_sticker')]
    .filter(Boolean)
    .join(' ');
function drawMiles() {
  const m = state.data.miles;
  $('ln-miles').hidden = !m;
  if (!m) return;
  const days = (n) =>
    new Intl.NumberFormat(lang(), { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(n);
  const past = m.ladder.filter((x) => x.day <= m.day).length;
  const span = m.next ? m.next.at - m.from : 0;
  const way = span ? Math.min(1, Math.max(0, (serverNow() - m.from) / span)) : 0;
  // (from one milestone's middle to the next one's; the way to the first has no line of its own)
  const line = past ? Math.min(1, (past - 1 + way) / (m.ladder.length - 1)) : 0;
  const steps = $('ln-miles-steps');
  steps.style.setProperty('--way', line.toFixed(3));
  const html = m.ladder
    .map(
      (x) =>
        `<li class="${x.day <= m.day ? 'is-done' : x.day === m.next?.day ? 'is-next' : ''}"><i aria-hidden="true">${x.day <= m.day ? '✓' : ''}</i><b>${esc(days(x.day))}</b><span>${esc(milePrize(x))}</span></li>`,
    )
    .join('');
  if (steps.dataset.html !== html) {
    steps.dataset.html = html;
    steps.innerHTML = html;
  }
  $('ln-miles-when').textContent = m.next
    ? t('mile_when', { when: relative(m.next.at) })
    : t('mile_cold');
  // A dot on the tab too, so it's found from the others (owner, 2026-12-31)
  const tab = $('ln-tab-me');
  if (tab.classList.toggle('has-dot', Boolean(m.ready)))
    tab.setAttribute('aria-label', t('mile_dot', { tab: t('tab_me') }));
  else tab.removeAttribute('aria-label');
  const btn = $('ln-miles-claim');
  btn.hidden = !m.ready;
  btn.disabled = Boolean(state.busy);
  if (m.ready) btn.textContent = t('mile_claim', { prize: milePrize(m.ready) });
  const mine = $('ln-miles-mine');
  mine.hidden = Boolean(m.ready);
  mine.textContent = !m.next
    ? ''
    : m.stokes >= m.need
      ? t('mile_enough')
      : t('mile_need', { n: m.stokes, need: m.need });
  // A milestone reached, or a fire lit by someone else (the live news has only the beacon):
  // asked for again, once, not by every open page in the same second
  const due = m.next && serverNow() > m.next.at;
  const other = 'mileAt' in state.data.beacon && state.data.beacon.mileAt !== (m.next?.at || null);
  const why = due || other ? `${m.next?.at}>${due ? 'due' : state.data.beacon.mileAt}` : '';
  if (why && state.mileAsked !== why) {
    state.mileAsked = why;
    setTimeout(check, 1000 + Math.random() * 5000);
  }
}

// (told under the tabs, near its button: the game's own line is often out of view from here)
async function claimMile() {
  const id = state.data?.miles?.ready?.id;
  if (!id || state.busy) return;
  state.busy = true;
  drawMiles();
  try {
    const { ok, json } = await api('POST', { action: 'lantern-mile', mile: id });
    if (!ok || !json.beacon) return say([json.error || t('failed')], 'bad', 'ln-shop-toast');
    take(json);
    const r = json.result || {};
    const won = r.result === 'ok';
    tell(
      json.notice,
      won ? 'ok' : '',
      'ln-shop-toast',
      r.sticker ? [{ id: r.sticker, shiny: r.shiny }] : [],
    );
    if (r.sticker) markNew(r.sticker);
  } catch {
    say([t('failed')], 'bad', 'ln-shop-toast');
  } finally {
    state.busy = false;
    tick();
    freeButtons();
  }
}

/** A shop request: the answer's result, the page brought up to date (null on failure). */
async function shopAction(body, where = 'ln-shop-toast') {
  if (state.busy) return null;
  state.busy = true;
  drawShop();
  try {
    const { ok, json } = await api('POST', body);
    if (!ok || !json.beacon) {
      say([json.error || t('failed')], 'bad', where);
      return null;
    }
    take(json);
    return json.result || {};
  } catch {
    say([t('failed')], 'bad', where);
    return null;
  } finally {
    state.busy = false;
    freeButtons();
  }
}

/**
 * A spare copy, from the sticker's view: rerolled (a spare plain copy, or a spare Shiny one), or
 * burned for coins (owner, 2026-12-18; press twice).
 */
function drawReroll(s, got) {
  const box = $('ln-reroll');
  const shop = state.data.shop;
  const cost = shop?.rerollCost?.[s.rarity];
  const value = shop?.burnValue?.[s.rarity] || 0;
  const others = state.data.stickers.some((x) => x.id !== s.id && x.rarity === s.rarity);
  box.hidden = !(got.n > 1 && (cost || value));
  if (box.hidden) return;
  const coins = state.data.me.coins || 0;
  // Only a spare of its kind (owner, 2026-12-17): two plain copies to trade a plain one, two
  // Shiny to trade a Shiny, so the last of each kind is kept
  const shinies = got.shiny || 0;
  const plain = got.n - shinies >= 2;
  const shinySpare = shinies >= 2;
  if (!plain && !shinySpare) {
    box.innerHTML = `<p class="ln-reroll-note">${esc(t(shop?.rerollCost ? 'spare_keep_last' : 'spare_keep_last_burn'))}</p>`;
    return;
  }
  const btn = (shiny, label) =>
    `<button type="button" class="btn ln-reroll-btn${shiny ? ' is-shiny' : ''}" data-id="${esc(s.id)}" data-shiny="${shiny ? 1 : ''}" data-alt="${altNeeds(s, got, shiny)}" data-label="${esc(label)}"${coins >= cost && others ? '' : ' disabled'}>${coinsBtn(label)}</button>`;
  const burnBtn = (shiny) => {
    const gain = value * (shiny ? 2 : 1);
    const label = t(shiny ? 'burn_shiny_btn' : 'burn_btn', { coins: gain });
    return `<button type="button" class="btn ln-burn-btn${shiny ? ' is-shiny' : ''}" data-id="${esc(s.id)}" data-shiny="${shiny ? 1 : ''}" data-alt="${altNeeds(s, got, shiny)}" data-coins="${gain}" data-label="${esc(label)}">${ic('flame')}<span>${esc(label)}</span></button>`;
  };
  const reroll = cost
    ? `<p class="ln-reroll-note">${esc(others ? t('reroll_note', { rarity: rarityName(s.rarity) }) : t('reroll_lone'))}</p>
    <div class="ln-reroll-row">${plain ? btn(false, t('reroll_btn', { cost })) : ''}${shinySpare ? btn(true, t('reroll_shiny_btn', { cost })) : ''}</div>
    ${coins < cost && others ? `<p class="ln-reroll-note">${esc(t('too_poor', { cost, coins }))}</p>` : ''}`
    : '';
  const burning = value
    ? `<div class="ln-reroll-row">${plain ? burnBtn(false) : ''}${shinySpare ? burnBtn(true) : ''}</div>`
    : '';
  const merging = (plain ? mergeRow(s, false) : '') + (shinySpare ? mergeRow(s, true) : '');
  // Copies kept for its alt art: said, as burning or trading one would use it
  const held = altHeld(s, got);
  const kept =
    held.plain + held.shiny
      ? `<p class="ln-reroll-note ln-alt-kept">${ic('palette')}${esc(t(shop?.rerollCost ? 'alt_kept_note' : 'alt_kept_note_burn', { n: held.plain + held.shiny, copies: state.data.shop?.altCost?.copies ?? 2 }))}</p>`
      : '';
  box.innerHTML = kept + reroll + burning + merging;
}

/**
 * ⚗️ Merging (owner, 2026-12-19): the rarity's spare copies of a kind (this sticker's first)
 * into a random sticker of the next rarity up, Shiny from Shiny ones, once there are enough;
 * press twice.
 */
/** A player's spare copies of a sticker, of one kind (the last of each kind kept). */
const spareCopies = (got, shiny) =>
  Math.max(0, (shiny ? got?.shiny || 0 : (got?.n || 0) - (got?.shiny || 0)) - 1);
/**
 * The spare copies kept for a sticker's alt art until it's unlocked ({ plain, shiny }; regular
 * ones first), as the server's (altHeld, api/_lantern.js): a merge never takes them, and
 * burning or trading one is warned of (owner, 2026-12-27).
 */
function altHeld(s, got) {
  if (!s?.alt || !got || got.alt) return { plain: 0, shiny: 0 };
  const need = state.data.shop?.altCost?.copies ?? 2;
  const plain = Math.min(spareCopies(got, false), need);
  return { plain, shiny: Math.min(spareCopies(got, true), need - plain) };
}
/**
 * What giving up one spare of that kind would cost the alt art, as the server's (altNeeds):
 * '' nothing, 'kept' it couldn't be unlocked any more, 'shiny' it still could, with a Shiny
 * copy in the regular one's place.
 */
const altNeeds = (s, got, shiny) => {
  const held = altHeld(s, got);
  const mine = held[shiny ? 'shiny' : 'plain'];
  if (!mine || spareCopies(got, shiny) > mine) return '';
  const need = state.data.shop?.altCost?.copies ?? 2;
  return spareCopies(got, false) + spareCopies(got, true) - 1 >= need ? 'shiny' : 'kept';
};

function mergeRow(s, shiny) {
  const m = state.data.shop?.merge;
  const up = m?.up?.[s.rarity];
  if (!up) return '';
  const need = m.need[shiny ? 'shiny' : 'plain'];
  const mine = state.data.me.stickers || {};
  // (the copies kept for alt art not yet unlocked are never merged: altHeld)
  const spareOf = (x) =>
    spareCopies(mine[x.id], shiny) - altHeld(x, mine[x.id])[shiny ? 'shiny' : 'plain'];
  const have = state.data.stickers
    .filter((x) => x.rarity === s.rarity)
    .reduce((n, x) => n + spareOf(x), 0);
  const v = { need, rarity: rarityName(s.rarity), up: rarityName(up), have };
  const label = t(shiny ? 'merge_shiny_btn' : 'merge_btn', v);
  const note = `merge_${shiny ? 'shiny_' : ''}${have >= need ? 'note' : 'short'}`;
  return `<p class="ln-reroll-note">${esc(t(note, v))}</p>
    <div class="ln-reroll-row"><button type="button" class="btn ln-merge-btn${shiny ? ' is-shiny' : ''}" data-id="${esc(s.id)}" data-rarity="${esc(s.rarity)}" data-shiny="${shiny ? 1 : ''}" data-need="${need}" data-label="${esc(label)}"${have >= need ? '' : ' disabled'}>${ic('sparkles')}<span>${esc(label)}</span></button></div>`;
}

/**
 * What the viewer shows now (a sticker's id, or `ach:` and an achievement's), and whether it
 * still shows this one. A burn, merge or trade answers after a wait (and an animation): by then
 * the player may have closed the viewer or opened another sticker, and the answer redrew the
 * first one over it, or reopened a viewer they'd closed (2026-12-27). So the viewer is redrawn
 * only if it still shows that sticker; the answer is told on the page if not.
 */
let viewing = '';
const viewingIt = (id) => $('ln-inspect').open && viewing === id;
const toastFor = (id) => (viewingIt(id) ? 'ln-inspect-toast' : 'ln-toast');

/** ⚗️ A merge: the first press asks, the second merges; the new sticker shown with its picture. */
async function doMerge(btn) {
  if (!btn.classList.contains('is-sure')) preloadMerge(btn);
  if (!pressedTwice(btn, t('merge_sure', { need: btn.dataset.need }))) return;
  const id = btn.dataset.id;
  const shiny = Boolean(btn.dataset.shiny);
  const out = await shopAction(
    { action: 'lantern-merge', rarity: btn.dataset.rarity, shiny, first: id },
    'ln-inspect-toast',
  );
  if (!out) return;
  if (out.result !== 'ok') {
    if (viewingIt(id)) inspect(id); // the copies as they are now
    return say([t('merge_gone')], 'bad', toastFor(id));
  }
  if (viewingIt(id)) await mergeFx(out);
  if (viewingIt(id)) inspect(id);
  const s = state.data.stickers.find((x) => x.id === out.sticker);
  const key = `merged${out.shiny ? '_shiny' : ''}${out.duplicate ? '_dupe' : ''}`;
  tell(
    [
      t(key, { name: s?.name || out.sticker, rarity: rarityName(out.rarity), xp: out.xp }),
      ...achievedLines(out),
    ],
    'ok',
    toastFor(id),
    [{ id: out.sticker, shiny: out.shiny }],
  );
  markNew(out.sticker);
}

/**
 * The merge (owner, 2026-12-21: "they are stickers"; "rebuild it around the video, recoloured
 * per rarity"): a vortex opens in the sticker's view (a Gemini video, cut by
 * _scripts/merge_fx.py into a strip of frames, one for each rarity a merge makes and one for
 * Shiny ones), the copies used (their own pictures, as many as went in) spiral into it, it
 * collapses and bursts, and the new sticker comes out of the burst. Still motion: the new
 * sticker fades in. Resolves when done; the view then shows the sticker it was opened on.
 */
const MERGE_MS = 3900;
const MERGE_GLOW = {
  uncommon: '#e8a35a',
  rare: '#5aa0ff',
  epic: '#ac64fa',
  relic: '#f0483c',
  shiny: '#fac828',
};
const mergeTone = (rarity, shiny) => (shiny ? 'shiny' : MERGE_GLOW[rarity] ? rarity : 'epic');
const mergeSheet = (tone) => `/images/lantern/fx/merge-${tone}.webp`;
/** The vortex's frames, fetched as the merge button is first pressed (so they're there in time). */
function preloadMerge(btn) {
  const up = state.data.shop?.merge?.up?.[btn.dataset.rarity];
  if (up && !stillMotion()) new Image().src = mergeSheet(mergeTone(up, Boolean(btn.dataset.shiny)));
}
/**
 * A sticker's picture for an animation (its Shiny layer for a Shiny copy, its alt art if shown).
 * `others`: another player's copy, so never this player's alt art, and a still picture for a
 * Shiny (an animated one can be a megabyte).
 */
function fxPic(id, shiny, others = false) {
  const s = state.data.stickers.find((x) => x.id === id);
  if (!s?.image) return '';
  if (others) {
    const src = shinyStill(s, shiny)
      ? shinySrc(s)
      : `/images/lantern/stickers/${encodeURIComponent(id)}.webp`;
    return `<img src="${src}" alt="">`;
  }
  const got = state.data.me?.stickers?.[id];
  const src = altShown(s, got)
    ? altSrc(s)
    : shiny && s.shinyFx && !stillMotion()
      ? `/images/lantern/stickers/shiny/${encodeURIComponent(id)}-shiny.webp`
      : shinyStill(s, shiny)
        ? shinySrc(s)
        : `/images/lantern/stickers/${encodeURIComponent(id)}.webp`;
  return `<img src="${src}" alt="">`;
}
/** The merge's moving parts (`others`: another player's, played small in the scene). */
function mergeParts(out, others = false) {
  const still = stillMotion();
  const tone = mergeTone(out.rarity, out.shiny);
  const fx = document.createElement('div');
  fx.className = `ln-merge-fx${still ? ' is-still' : ''}`;
  fx.setAttribute('aria-hidden', 'true');
  fx.style.setProperty('--merge-glow', MERGE_GLOW[tone]);
  if (!still) {
    const vortex = document.createElement('div');
    vortex.className = 'ln-merge-vortex';
    vortex.style.backgroundImage = `url("${mergeSheet(tone)}")`;
    fx.append(vortex);
    const copies = (out.used || []).flatMap((u) => Array(u.n).fill(u.sticker));
    copies.forEach((id, i) => {
      const orbit = document.createElement('div');
      orbit.className = 'ln-merge-orbit';
      orbit.style.cssText = `--a:${Math.round((i / copies.length) * 360)}deg;--delay:${i * 60}ms`;
      orbit.innerHTML = `<div class="ln-merge-copy">${fxPic(id, out.shiny, others) || '<span class="ln-merge-blank"></span>'}</div>`;
      fx.append(orbit);
    });
  }
  const made = document.createElement('div');
  made.className = 'ln-merge-new';
  made.innerHTML = fxPic(out.sticker, out.shiny, others);
  fx.append(made);
  return fx;
}
function mergeFx(out) {
  const art = $('ln-inspect-art');
  const fx = mergeParts(out);
  $('ln-reroll')
    .querySelectorAll('button')
    .forEach((b) => (b.disabled = true));
  art.classList.add('is-burning');
  art.append(fx);
  return new Promise((done) =>
    setTimeout(
      () => {
        art.classList.remove('is-burning');
        fx.remove();
        done();
      },
      stillMotion() ? 1200 : MERGE_MS,
    ),
  );
}

/**
 * A button that costs something can't be undone: the first press asks ("Press again…", in
 * orange, for 4 seconds), the second goes ahead. True when it's the second press.
 */
let armedTimer = null;
/** A button's words (Black's and Starfire's have a dot of their colour before them). */
const wordsOf = (btn) => btn.querySelector('span:not(.ln-flame-dot)');
function pressedTwice(btn, asking) {
  if (btn.classList.contains('is-sure')) {
    clearTimeout(armedTimer);
    // (no longer armed: a second press that failed left it on "Press again…" with no time
    // limit, and one tap minutes later then burned or bought at once)
    disarm(btn);
    return true;
  }
  document.querySelectorAll('.is-sure').forEach((b) => disarm(b));
  btn.classList.add('is-sure');
  wordsOf(btn).textContent = asking;
  clearTimeout(armedTimer);
  armedTimer = setTimeout(() => disarm(btn), 4000);
  return false;
}
/**
 * Something bought for good (a shape, frame, book, colour, ember style or title: 100 coins and
 * up) asks before it takes the coins (owner, 2026-12-29). True when this press only asked.
 */
const asksFirst = (btn) =>
  Boolean(btn.dataset.cost) &&
  !pressedTwice(btn, t('achieve_shiny_sure', { cost: btn.dataset.cost }));

/** 🔥 A spare copy burned: the first press asks, the second burns it. */
async function doBurn(btn) {
  const sure = { kept: 'burn_sure_alt', shiny: 'burn_sure_alt_shiny' }[btn.dataset.alt];
  const asking = t(sure || 'burn_sure', { coins: btn.dataset.coins });
  if (!pressedTwice(btn, asking)) return;
  const id = btn.dataset.id;
  const old = state.data.stickers.find((x) => x.id === id);
  const out = await shopAction(
    { action: 'lantern-burn', sticker: id, shiny: Boolean(btn.dataset.shiny) },
    'ln-inspect-toast',
  );
  if (!out) return;
  if (out.result !== 'ok') {
    if (viewingIt(id)) inspect(id); // the copies as they are now
    return say([t('reroll_gone', { name: old?.name || id })], 'bad', toastFor(id));
  }
  if (viewingIt(id)) await burnFx(out.gained);
  if (viewingIt(id)) {
    inspect(id);
    const art = $('ln-inspect-art');
    art.classList.add('is-back');
    setTimeout(() => art.classList.remove('is-back'), 700);
  }
  const name = `${old?.name || id}${out.shiny ? ` (${t('shiny_word')})` : ''}`;
  say([t('burned', { name, coins: out.gained })], 'ok', toastFor(id));
}

/**
 * The burn (owner, 2026-12-18: "the burn animation"): the sticker chars and burns away from the
 * bottom up behind a ragged, glowing edge, embers rise and the coins pop up; then the sticker
 * comes back (one copy fewer). Drawn from the sticker's own picture, so every sticker, Shiny
 * and alt art burns without art of its own. Still motion: a short fade. Resolves when done.
 */
const BURN_MS = 2300;
const burnMask = (stops) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 300' preserveAspectRatio='none'><defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'>${stops
      .map(([at, a]) => `<stop offset='${at}' stop-opacity='${a}'/>`)
      .join(
        '',
      )}</linearGradient><filter id='f' filterUnits='userSpaceOnUse' x='-20' y='-20' width='140' height='340'><feTurbulence type='fractalNoise' baseFrequency='0.045' numOctaves='3' seed='7'/><feDisplacementMap in='SourceGraphic' scale='34' xChannelSelector='R' yChannelSelector='G'/></filter></defs><rect x='-20' y='-20' width='140' height='340' fill='url(#g)' filter='url(#f)'/></svg>`,
  )}")`;
// What's left above the edge, and the glowing edge itself (the same edge: the masks move together)
const BURN_KEEP = burnMask([
  [0.493, 1],
  [0.503, 0],
]);
// Scorched just above the flames
const BURN_CHAR = burnMask([
  [0.44, 0],
  [0.478, 0.85],
  [0.492, 0.85],
  [0.497, 0],
]);
const BURN_EDGE = burnMask([
  [0.47, 0],
  [0.488, 1],
  [0.503, 1],
  [0.512, 0],
]);
/** The burn's moving parts, for a picture (its HTML) and what pops up after it. */
function burnParts(picture, pop) {
  const still = stillMotion();
  const fx = document.createElement('div');
  fx.className = `ln-burn-fx${still ? ' is-still' : ''}`;
  fx.setAttribute('aria-hidden', 'true');
  fx.style.setProperty('--burn-keep', BURN_KEEP);
  fx.style.setProperty('--burn-edge', BURN_EDGE);
  fx.style.setProperty('--burn-char', BURN_CHAR);
  const layer = (name) => {
    const el = document.createElement('div');
    el.className = name;
    el.innerHTML = picture;
    return el;
  };
  fx.append(layer('ln-burn-copy'));
  if (!still) {
    // The edge: fire colours cut to the sticker's shape (its picture as a second mask)
    const pic = fx.querySelector('img')?.getAttribute('src');
    const glow = document.createElement('div');
    glow.className = 'ln-burn-glow';
    const edge = document.createElement('div');
    edge.className = 'ln-burn-edge';
    const char = document.createElement('div');
    char.className = 'ln-burn-edge is-char';
    if (pic) fx.style.setProperty('--burn-pic', `url("${pic}")`);
    glow.append(edge);
    fx.append(char, glow);
    // Embers leave the edge as it climbs: the later, the higher they start
    for (let i = 0; i < 22; i++) {
      const e = document.createElement('i');
      e.className = 'ln-burn-ember';
      const when = 0.1 + Math.random() * 0.8;
      e.style.cssText = `--x:${8 + Math.random() * 84}%;--at:${Math.round(when * 90)}%;--delay:${Math.round(150 + when * 1600)}ms;--drift:${Math.round(Math.random() * 50 - 25)}px;--rise:${Math.round(50 + Math.random() * 70)}px;--size:${(2 + Math.random() * 3).toFixed(1)}px`;
      fx.append(e);
    }
  }
  if (pop) {
    const el = document.createElement('span');
    el.className = 'ln-burn-coins';
    el.innerHTML = pop;
    fx.append(el);
  }
  return fx;
}
const coinsPop = (coins) => `${ic('coins')}<span>+${esc(String(coins))}</span>`;
function burnFx(coins) {
  const art = $('ln-inspect-art');
  const fx = burnParts(art.innerHTML, coinsPop(coins));
  $('ln-reroll')
    .querySelectorAll('button')
    .forEach((b) => (b.disabled = true));
  art.classList.add('is-burning');
  art.append(fx);
  return new Promise((done) =>
    setTimeout(
      () => {
        art.classList.remove('is-burning');
        fx.remove();
        done();
      },
      stillMotion() ? 700 : BURN_MS,
    ),
  );
}

/**
 * Alt art in the sticker's view (owner, 2026-12-18): a look at it and the price while it's
 * locked (spare copies and coins, press twice), or which picture the album shows once it's
 * unlocked.
 */
function drawAlt(s, got) {
  const box = $('ln-alt');
  box.hidden = !(s.alt && got?.n > 0);
  if (box.hidden) return (box.innerHTML = '');
  if (got.alt) {
    const shown = got.alt === 'shown';
    box.innerHTML = `<p class="ln-reroll-note">${esc(t(shown ? 'alt_on_note' : 'alt_off_note'))}</p>
      <div class="ln-reroll-row"><button type="button" class="btn ln-alt-show" data-id="${esc(s.id)}" data-shown="${shown ? '' : 1}">${ic('image')}<span>${esc(t(shown ? 'alt_show_original' : 'alt_show_alt'))}</span></button></div>`;
    return;
  }
  const cost = state.data.shop?.altCost || { copies: 2, coins: 200 };
  const coins = state.data.me.coins || 0;
  const n = got.n || 0;
  const shinies = got.shiny || 0;
  const spare = Math.max(0, n - shinies - 1) + Math.max(0, shinies - 1);
  const why =
    spare < cost.copies
      ? t('alt_need_copies', { copies: cost.copies, have: spare })
      : coins < cost.coins
        ? t('too_poor', { cost: cost.coins, coins })
        : '';
  const label = t('alt_unlock_btn', { copies: cost.copies, coins: cost.coins });
  box.innerHTML = `<div class="ln-alt-look"><img src="${altSrc(s)}" alt="${esc(t('alt_preview', { name: s.name }))}" loading="lazy"><p class="ln-reroll-note">${esc(t('alt_note', { copies: cost.copies, coins: cost.coins }))}</p></div>
    <div class="ln-reroll-row"><button type="button" class="btn ln-alt-btn" data-id="${esc(s.id)}" data-label="${esc(label)}"${why ? ' disabled' : ''}>${ic('coins')}<span>${esc(label)}</span></button></div>
    ${why ? `<p class="ln-reroll-note">${esc(why)}</p>` : ''}`;
}

async function doUnlockAlt(btn) {
  if (!pressedTwice(btn, t('alt_sure'))) return;
  const id = btn.dataset.id;
  const s = state.data.stickers.find((x) => x.id === id);
  const out = await shopAction({ action: 'lantern-alt', sticker: id }, 'ln-inspect-toast');
  if (!out) return;
  if (viewingIt(id)) inspect(id);
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', toastFor(id));
  if (out.result !== 'ok') return say([t('failed')], 'bad', toastFor(id));
  say([t('alt_unlocked', { name: s?.name || id })], 'ok', toastFor(id));
}

async function doShowAlt(btn) {
  const id = btn.dataset.id;
  const out = await shopAction(
    { action: 'lantern-altshow', sticker: id, shown: Boolean(btn.dataset.shown) },
    'ln-inspect-toast',
  );
  if (!out) return;
  if (viewingIt(id)) inspect(id);
  if (out.result !== 'ok') say([t('failed')], 'bad', toastFor(id));
}

function disarm(btn) {
  btn.classList.remove('is-sure');
  const span = wordsOf(btn);
  if (span) span.textContent = btn.dataset.label;
}

async function doReroll(btn) {
  // (a copy kept for alt art: asked first; any other trades at once, as before)
  const sure = { kept: 'reroll_sure_alt', shiny: 'reroll_sure_alt_shiny' }[btn.dataset.alt];
  if (sure && !pressedTwice(btn, t(sure))) return;
  const id = btn.dataset.id;
  const before = state.data.me;
  const out = await shopAction(
    { action: 'lantern-reroll', sticker: id, shiny: Boolean(btn.dataset.shiny) },
    'ln-inspect-toast',
  );
  if (!out) return;
  const old = state.data.stickers.find((x) => x.id === id);
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', toastFor(id));
  if (out.result !== 'ok') {
    if (viewingIt(id)) inspect(id); // the copies as they are now
    return say([t('reroll_gone', { name: old?.name || id })], 'bad', toastFor(id));
  }
  const s = state.data.stickers.find((x) => x.id === out.sticker);
  const rarity = `${rarityName(out.rarity)}${out.shiny ? `, ${t('shiny_word')}` : ''}`;
  say(
    [
      t('rerolled', { old: old?.name || id, name: s?.name || out.sticker, rarity, xp: out.xp }),
      out.duplicate ? t('reroll_was_dupe') : '',
      out.boost ? t('boosted', { mult: num(out.boost.mult) }) : '',
      levelUp(before, state.data.me),
      ...achievedLines(out),
    ],
    'ok',
    toastFor(id),
  );
  // The new sticker, in the same view (if it still shows the one traded)
  if (viewingIt(id)) inspect(out.sticker, { fresh: true });
  document
    .querySelector(`.ln-slot-btn[data-id="${CSS.escape(out.sticker)}"]`)
    ?.closest('.ln-slot')
    ?.classList.add('is-new');
}

/**
 * The theme: the brazier's pictures and the scene. A change of theme drops the pictures
 * already loaded, so each is fetched again only when the beacon reaches that state.
 */
function drawTheme() {
  const theme = state.data.theme || { id: 'classic', mode: 'auto' };
  const id = THEMES.includes(theme.id) ? theme.id : 'classic';
  const app = $('ln-app');
  const flame = isFlame(state.data.beacon?.last?.flame) ? state.data.beacon.last.flame : '';
  // The last stoker's ember style and whether it takes their flame's colours (the embers'
  // loop draws by these two; '' : the fire's own sparks)
  const last = state.data.beacon?.last;
  app.dataset.lnEmbers = EMBER_IDS.includes(last?.ember) ? last.ember : '';
  app.dataset.lnEmbersMatch = app.dataset.lnEmbers && last?.emberMatch ? '1' : '';
  const shown = app.dataset.lnTheme === id;
  // (a Steward's preview of a fire shape gives its own light: the scene's, the glow, the embers)
  const light = shapeOn.light ?? flame;
  if (!shown || (app.dataset.lnFlame || '') !== light) {
    app.dataset.lnTheme = id;
    app.classList.toggle('has-scene', id !== 'classic');
    if (!shown) drawCrowd(); // (each scene has perches of its own)
    app.dataset.lnFlame = light;
    // The scene's light layer, tinted to the flame (_css/portal/77-lantern.css)
    if (id === 'classic') app.style.removeProperty('--ln-light');
    else
      app.style.setProperty(
        '--ln-light',
        `url('/images/lantern/${light ? `flames/${light}/` : ''}${id}/scene-light.webp')`,
      );
  }
  document.querySelectorAll('.ln-layer').forEach((img) => {
    const src = brazierSrc(id, img.dataset.state, flame, state.data.beacon?.last?.shape);
    if (img.dataset.src === src) return;
    img.dataset.src = src;
    // The picture on show changes in place (the old one stays until the new one is ready);
    // the others are fetched when the beacon first reaches them
    if (shown && img.classList.contains('is-on')) loadLayer(img);
    else img.removeAttribute('src');
  });
  // The preview stands in the theme's own brazier
  if (!shown && shapeOn.light !== null) drawShape();
  else if (!shown) drawLook();
  $('ln-theme-row').hidden = !theme.canSet;
  $('ln-far-row').hidden = !theme.canSet || !storeBase();
  drawRider();
  drawWip();
  if (theme.canSet && document.activeElement !== $('ln-theme')) $('ln-theme').value = theme.mode;
  drawStewards();
}

/**
 * Where the pictures kept outside the site are (picture_host, _config.yml), or '' when there's
 * no such store. The Discord Activity may only load from its own address, so there it's the
 * /pictures URL mapping (docs/HOWTO.md, "Set up the picture store").
 */
function storeBase() {
  const host = $('ln-far-row').dataset.host;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return '';
  return /\.discordsays\.com$/.test(location.hostname) ? '/pictures' : `https://${host}`;
}

// Fire shapes (as SHAPES, api/_lantern_flames.js): the trader's, one a week (owner,
// 2026-12-28), and any not out yet. Stewards may look at every one in the testing box
// ("picking any unreleased fire shape with any colours + mixes", 2026-12-27), but stoke for free
// only in one the trader hasn't had yet (`theme.tries`, from the server). `own`: a colour that
// comes with the shape. Each one's pictures are in the picture store, under
// lantern/<dir>/<look>/[<theme>/]brazier-<state>.webp, for every colour here, plain, under black, under Starfire and under both. Browsers keep them for a year, so changed
// pictures go in a new folder (storm/v2), before the page asks for them. A new shape: its
// pictures there, a line here, an option in portal/lantern.html (#ln-shape).
const FIRE_SHAPES = {
  // (indigo is the storm's own colour, not one of the game's)
  storm: {
    dir: 'storm/v1',
    colours: ['indigo', 'gold', ...COLOUR_IDS],
    own: 'indigo',
  },
  phoenix: { dir: 'phoenix/v1', colours: ['gold', ...COLOUR_IDS] },
  frostfire: { dir: 'frostfire/v1', colours: ['gold', ...COLOUR_IDS] },
  lava: { dir: 'lava/v1', colours: ['gold', ...COLOUR_IDS] },
  crystal: { dir: 'crystal/v1', colours: ['gold', ...COLOUR_IDS] },
};
/** '<shape>/<look>' ('storm/indigo-black') as its picture's address; '' if there's no such one. */
function shapeSrc(picked, theme, st) {
  const [shape, look = ''] = String(picked || '').split('/');
  // (a sign over an unfinished one, 'sign/<id>': the server says so, api/_lantern_flames.js SIGNS)
  if (shape === 'sign' && /^[a-z-]+$/.test(look) && storeBase())
    return `${storeBase()}/lantern/signs/v1/${look}/${PLAIN_BRAZIER.includes(theme) ? '' : `${theme}/`}brazier-${st}.webp`;
  const known = Object.hasOwn(FIRE_SHAPES, shape) && FIRE_SHAPES[shape];
  const colour = look.replace(/-black$/, '').replace(/-starfire$/, '');
  if (!known || !known.colours.includes(colour) || !storeBase()) return '';
  return `${storeBase()}/lantern/${known.dir}/${look}/${PLAIN_BRAZIER.includes(theme) ? '' : `${theme}/`}brazier-${st}.webp`;
}
/** The game's own look nearest to a shape's (its light, embers and stand-in; as trialOf,
 * api/_lantern_flames.js): indigo isn't one of the game's, and Starfire's blue-violet is near. */
function shapeLight(look) {
  const dark = look.endsWith('-black');
  const star = /-starfire(-black)?$/.test(look);
  const colour = look.replace(/-black$/, '').replace(/-starfire$/, '');
  if (colour === 'indigo') return lookOf('', { star: true, dark });
  return lookOf(colour === 'gold' ? '' : colour, { star, dark, match: true });
}
const SHAPE_WAIT_MS = 30 * 1000;
// What is on this screen: the light it gives (a look the page knows), or null for the real fire
const shapeOn = { light: null, asked: 0 };

/** The choices in the testing box: { id ('storm/indigo-black'), light }, or null. The fire itself,
 * even with a sign over it: the sign is a surprise for whoever stokes in it (owner, 2026-12-31). */
function shapePicked() {
  const shape = $('ln-shape').value;
  if (!FIRE_SHAPES[shape]) return null;
  const colour = $('ln-shape-colour').value;
  const dark = $('ln-shape-dark').checked;
  const star = $('ln-shape-star').checked;
  const look = `${colour}${star ? '-starfire' : ''}${dark ? '-black' : ''}`;
  return { id: `${shape}/${look}`, light: shapeLight(look) };
}

/** The small copy of the fire picked, in the testing box (on a phone the fire is out of view). */
function drawLook() {
  const pick = shapePicked();
  const src = pick && shapeSrc(pick.id, $('ln-app').dataset.lnTheme, $('ln-shape-state').value);
  if (src) $('ln-shape-look').src = src;
}

/** The preview taken off this screen: the real fire again. */
function shapeOff() {
  shapeOn.asked++; // (one still loading isn't drawn)
  shapeOn.light = null;
  $('ln-brazier').classList.remove('is-far');
  $('ln-far').removeAttribute('src');
  shapeNote();
  if (state.data) drawTheme();
}

/** Who sees the shape picked: this screen alone, or everyone from this Steward's next stoke. */
const shapeNote = () =>
  ($('ln-shape-note').textContent = t($('ln-shape-live').checked ? 'shape_live_on' : 'shape_here'));

// The Steward's real stokes in the shape picked (the "My real stokes" switch): kept by the
// server (`trial`, api/_lantern_flames.js), one save at a time, the last choice winning
const trial = { saving: false, again: false, read: false };
async function saveTrial() {
  if (trial.saving) return void (trial.again = true);
  trial.saving = true;
  let failed = false;
  do {
    trial.again = false;
    const value = ($('ln-shape-live').checked && shapePicked()?.id) || '';
    try {
      const { ok, json } = await api('POST', { action: 'lantern-trial', value });
      failed = !ok || json.result?.result !== 'ok';
      if (ok && json.beacon) take(json);
    } catch {
      failed = true;
    }
  } while (trial.again);
  trial.saving = false;
  if (!failed) return;
  // Not saved: the switch as the server has it
  $('ln-shape-live').checked = !!state.data?.me?.trial;
  shapeNote();
  say([t('failed')], 'bad');
}

/** The page's first answer: the shape this Steward's stokes already burn in, in the menus. The
 * fire on show stays the real one until something is picked. */
function readTrial() {
  if (trial.read) return;
  trial.read = true;
  const [shape, look = ''] = String(state.data.me.trial || '').split('/');
  if (!Object.hasOwn(FIRE_SHAPES, shape) || !state.data.theme?.canSet) return;
  $('ln-shape').value = shape;
  fillColours();
  $('ln-shape-colour').value = look.replace(/-black$/, '').replace(/-starfire$/, '');
  $('ln-shape-dark').checked = look.endsWith('-black');
  $('ln-shape-star').checked = /-starfire(-black)?$/.test(look);
  $('ln-shape-live').checked = true;
  $('ln-shape-live-row').hidden = false; // (the server keeps a trial only while it's allowed)
  $('ln-shape-mix').hidden = false;
  shapeOff();
}

/**
 * The fire shape picked, over the fire on this screen only. What's on show stays until the new
 * picture is here, so one that can't be reached changes nothing.
 */
async function drawShape() {
  const pick = shapePicked();
  const asked = ++shapeOn.asked;
  const img = $('ln-far');
  const note = $('ln-shape-note');
  $('ln-shape-mix').hidden = !pick;
  if (!pick) return shapeOff();
  const theme = $('ln-app').dataset.lnTheme;
  const st = $('ln-shape-state').value;
  const src = shapeSrc(pick.id, theme, st);
  note.textContent = t('shape_loading');
  const next = new Image();
  next.referrerPolicy = 'no-referrer';
  const loaded = await new Promise((done) => {
    next.onload = () => done(true);
    next.onerror = () => done(false);
    setTimeout(() => done(false), SHAPE_WAIT_MS);
    next.src = src;
  });
  // (another choice since, or the page left: that one is drawn)
  if (asked !== shapeOn.asked || !img.isConnected) return;
  if (!loaded) {
    note.textContent = t('shape_bad');
    return;
  }
  shapeOn.light = pick.light;
  img.src = src;
  $('ln-shape-look').src = src;
  $('ln-brazier').classList.add('is-far');
  shapeNote();
  if (state.data) drawTheme();
}

/** The colours the shape picked comes in (the one chosen stays, if it has it). */
function fillColours() {
  const colours = FIRE_SHAPES[$('ln-shape').value]?.colours;
  if (colours) {
    const sel = $('ln-shape-colour');
    const was = sel.value;
    sel.innerHTML = colours
      .map(
        (c) =>
          `<option value="${c}">${esc(t(c === 'indigo' ? 'shape_indigo' : `flame_${c}`))}</option>`,
      )
      .join('');
    if (colours.includes(was)) sel.value = was;
  }
}

/** Something changed in the testing box: on this screen, and in the real stokes if those are on. */
function pickShape() {
  fillColours();
  const live = $('ln-shape-live');
  const was = live.checked;
  // (one the trader has had isn't stoked in for free)
  const free = !!state.data?.theme?.tries?.includes($('ln-shape').value);
  $('ln-shape-live-row').hidden = !free;
  if (!free) live.checked = false;
  if (!$('ln-shape').value) live.checked = false; // (back to the real fire: their stokes too)
  drawShape();
  if (was) saveTrial();
}

// The WIP board (owner, 2026-12-31: "Can this be built as reusable tooling?"): a Steward hangs a
// sign over a look that isn't finished, and everyone sees the sign wherever that fire would show.
// Only the shapes that aren't out yet are offered, as the server allows no others.
const wip = { sign: '', sig: '' };
const MIXES = ['', '-black', '-starfire', '-starfire-black'];
const mixName = (mix) =>
  mix
    ? [mix.includes('black') && t('flame_black'), mix.includes('starfire') && t('flame_starfire')]
        .filter(Boolean)
        .join(' + ')
    : t('wip_plain');
/** A shape's colour by name (Indigo is the storm's own, not one of the game's). */
const colourName = (c) => t(c === 'indigo' ? 'shape_indigo' : `flame_${c}`);
/** 'lava/white-black' in parts: { base: 'lava/white', name: 'Lava, White', mix: '-black' }. */
function lookParts(look) {
  const mix = look.match(/(-starfire)?(-black)?$/)[0];
  const base = look.slice(0, look.length - mix.length);
  const [shape, colour] = base.split('/');
  return { base, mix, name: `${t(`shape_${shape}`)}, ${colourName(colour)}` };
}

function drawWip() {
  const { board: b, tries = [] } = state.data.theme;
  const shapes = tries.filter((id) => Object.hasOwn(FIRE_SHAPES, id));
  $('ln-wip').hidden = !b || !shapes.length || !storeBase();
  if ($('ln-wip').hidden) return;
  // (drawn anew only when something changed, so a menu in use isn't taken away)
  const sig = JSON.stringify([b, shapes, $('ln-app').dataset.lnTheme]);
  if (wip.sig === sig) return;
  wip.sig = sig;
  if (!b.signs.some((s) => s.id === wip.sign)) wip.sign = b.signs[0]?.id || '';
  // The signs up, one row for each colour
  const rows = new Map();
  for (const s of b.up) {
    const { base, mix, name } = lookParts(s.look);
    const key = `${base} ${s.sign}`;
    if (!rows.has(key)) rows.set(key, { name, sign: s.sign, looks: [], mixes: [] });
    rows.get(key).looks.push(s.look);
    rows.get(key).mixes.push(mix);
  }
  $('ln-wip-up').innerHTML = rows.size
    ? [...rows.values()]
        .map(
          (r) =>
            `<li><img src="${esc(signSrc(r.sign))}" alt="" width="330" height="391" referrerpolicy="no-referrer"><div><b>${esc(r.name)}</b><small>${esc(
              MIXES.filter((m) => r.mixes.includes(m))
                .map(mixName)
                .join(', '),
            )}</small></div><button type="button" class="btn" data-down="${esc(r.looks.join(' '))}" data-name="${esc(r.name)}">${esc(t('wip_down'))}</button></li>`,
        )
        .join('')
    : `<li class="is-none">${esc(t('wip_none'))}</li>`;
  const sel = $('ln-wip-shape');
  const was = sel.value;
  sel.innerHTML = shapes
    .map((id) => `<option value="${esc(id)}">${esc(t(`shape_${id}`))}</option>`)
    .join('');
  if (shapes.includes(was)) sel.value = was;
  $('ln-wip-signs').innerHTML = b.signs
    .map(
      (s) =>
        `<button type="button" class="ln-wip-sign" data-sign="${esc(s.id)}" aria-label="${esc(s.name)}" aria-pressed="${s.id === wip.sign}"><img src="${esc(signSrc(s.id))}" alt="" width="330" height="391" referrerpolicy="no-referrer"></button>`,
    )
    .join('');
  pickWip();
}
const signSrc = (id) => reach(shapeSrc(`sign/${id}`, $('ln-app').dataset.lnTheme, 'steady'));

/** The look chosen on the board, as it is and with the sign. */
function pickWip() {
  const colours = FIRE_SHAPES[$('ln-wip-shape').value]?.colours || [];
  const sel = $('ln-wip-colour');
  const was = sel.value;
  const options = colours
    .map((c) => `<option value="${c}">${esc(colourName(c))}</option>`)
    .join('');
  if (sel.dataset.shape !== $('ln-wip-shape').value) {
    sel.dataset.shape = $('ln-wip-shape').value;
    sel.innerHTML = options;
    if (colours.includes(was)) sel.value = was;
  }
  const looks = wipLooks();
  const theme = $('ln-app').dataset.lnTheme;
  $('ln-wip-now').src = reach(
    shapeSrc(looks[0] || `${$('ln-wip-shape').value}/${sel.value}`, theme, 'roaring'),
  );
  $('ln-wip-then').src = signSrc(wip.sign);
  $('ln-wip-hang').disabled = !looks.length || !wip.sign;
}
const wipLooks = () =>
  [...$('ln-wip-mixes').querySelectorAll('input:checked')].map(
    (x) => `${$('ln-wip-shape').value}/${$('ln-wip-colour').value}${x.value}`,
  );

/** A sign hung over these looks, or theirs taken down (`sign` ''). */
async function setSign(btn, looks, sign, name) {
  btn.disabled = true;
  try {
    const { ok, json } = await api('POST', { action: 'lantern-sign', looks, sign });
    if (!ok || !json.beacon) return say([json.error || t('failed')], 'bad');
    take(json);
    say([t(sign ? 'wip_hung' : 'wip_gone', { name })], 'ok');
  } catch {
    say([t('failed')], 'bad');
  } finally {
    btn.disabled = false;
  }
}

/** A Steward picks the theme for everyone. */
async function pickTheme(select) {
  select.disabled = true;
  try {
    const { ok, json } = await api('POST', { action: 'lantern-theme', value: select.value });
    if (!ok || !json.beacon) return say([json.error || t('failed')], 'bad');
    take(json);
    say([t('theme_saved', { theme: select.selectedOptions[0]?.textContent.trim() })], 'ok');
  } catch {
    say([t('failed')], 'bad');
  } finally {
    select.disabled = false;
  }
}

/**
 * Who rides the dragon (api/_lantern_rider.js): every player's name, asked for once, when a
 * Steward has the card open.
 */
let riderAsked = false;
async function drawRider() {
  const row = $('ln-rider-row');
  row.hidden = !state.data?.theme.canSet;
  if (row.hidden || riderAsked || !$('ln-steward').open) return;
  riderAsked = true;
  const { ok, json } = await api('GET', null, { what: 'rider' }).catch(() => ({}));
  if (!ok || !json?.riders) return void (riderAsked = false);
  const { players, rider } = json.riders;
  const twice = new Set(players.filter((x) => x.n > 1).map((x) => x.name));
  const option = (value, text, on) => {
    const o = new Option(text, value, on, on);
    return o;
  };
  $('ln-rider').replaceChildren(
    option('', t('rider_none'), !rider),
    ...players.map((x) =>
      option(
        JSON.stringify([x.name, x.n]),
        twice.has(x.name) ? `${x.name} (${num(x.xp)} XP)` : x.name,
        rider?.name === x.name && rider.n === x.n,
      ),
    ),
  );
}
async function setRider(select) {
  select.disabled = true;
  try {
    const [name, n] = JSON.parse(select.value || '["",1]');
    const { ok, json } = await api('POST', { action: 'lantern-rider', name, n });
    $('ln-rider-note').textContent = ok ? t('rider_saved') : json.error || t('failed');
    if (ok) check();
  } catch {
    $('ln-rider-note').textContent = t('failed');
  } finally {
    select.disabled = false;
  }
}

/** Only the stickers with a spare copy, or all of them. */
function setDupes(on) {
  state.dupes = on;
  if (state.data) drawAlbum();
}

/** The tabs: one shown at a time; a tab with nothing in it (no trader this week) is left out. */
function drawTabs() {
  const empty = {
    style: $('ln-flames-part').hidden && document.querySelector('.ln-titles-part').hidden,
  };
  for (const id of TABS) $(`ln-tab-${id}`).hidden = !!empty[id];
  // (not before the game has loaded: Style's parts start hidden, so the tab a player left on
  // Style was never come back to)
  if (empty[state.tab] && state.data) state.tab = 'album';
  for (const id of TABS) {
    const on = id === state.tab;
    const tab = $(`ln-tab-${id}`);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(`ln-panel-${id}`).hidden = !on;
  }
  // The Shop's two sides; no trader this week: the Shop alone, without the switch
  const noTrader = $('ln-trader').hidden;
  drawBookSide();
  $('ln-sides').hidden = noTrader;
  const side = noTrader ? 'shop' : state.shop;
  for (const btn of $('ln-sides').querySelectorAll('[data-side]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.side === side));
  }
  $('ln-side-shop').hidden = side !== 'shop';
  $('ln-side-trader').hidden = side !== 'trader';
}

const BOARD_MS = 60 * 1000; // a leaderboard is asked for again after this long
const boards = new Map(); // `<stat>:<range>` -> { at, rows, mine }

/** The chosen leaderboard, fetched when it's opened (each kept a minute). */
async function loadBoard() {
  const { stat, range } = state.board;
  const key = `${stat}:${range}`;
  const kept = boards.get(key);
  drawBoard(kept);
  if (kept && Date.now() - kept.at < BOARD_MS) return;
  let board = null;
  try {
    const { ok, json } = await api('GET', null, {
      what: `board&stat=${stat}&range=${range}`,
    });
    if (ok && json.board) board = { ...json.board, at: Date.now() };
  } catch {
    // (offline: said below)
  }
  if (board) boards.set(key, board);
  // (another one chosen meanwhile: that one is drawn)
  if (key !== `${state.board.stat}:${state.board.range}`) return;
  drawBoard(board || kept, !board && !kept);
}

/** "21 – 27 December" in the player's language (the days are UTC's). */
function weekSpan({ from, to }) {
  const lang = document.documentElement.lang || 'en';
  const days = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  return days.formatRange(new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`));
}

/** A leaderboard: the ten rows, then the player's own place when it's further down. */
function drawBoard(board, failed = false) {
  const { stat, range } = state.board;
  for (const b of document.querySelectorAll('#ln-board-stats [data-stat]'))
    b.setAttribute('aria-pressed', String(b.dataset.stat === stat));
  for (const b of document.querySelectorAll('#ln-board-ranges [data-range]'))
    b.setAttribute('aria-pressed', String(b.dataset.range === range));
  $('ln-board-note').textContent =
    t(`board_about_${stat}`) + (range === 'all' ? '' : ` ${t('board_utc')}`);
  // Last week: its dates, and what everyone did together
  const week = range === 'last' && board?.week;
  $('ln-board-week').hidden = !week || !board.rows.length;
  if (week)
    $('ln-board-week').innerHTML =
      `<strong>${esc(weekSpan(week))}</strong><span>${esc(t(`board_total_${stat}`, { n: num(week.total) }))}</span>`;
  const box = $('ln-board');
  // Being fetched: the last one stays, dimmed, so the page doesn't jump
  box.classList.toggle('is-loading', !board && !failed);
  if (!board && !failed) return;
  if (failed || !board.rows.length) {
    box.innerHTML = `<p class="ln-board-none">${esc(t(failed ? 'board_failed' : 'board_empty'))}</p>`;
    return;
  }
  const best = board.rows[0].n;
  const row = (r) =>
    `<li class="ln-board-row is-p${r.place}${r.me ? ' is-me' : ''}${r.me || r.key ? ' is-open' : ''}" value="${r.place}" style="--share:${Math.round((r.n / best) * 100)}%">
      <span class="ln-board-place">${r.place}</span>
      ${boardWho(r)}
      <span class="ln-board-n">${esc(num(r.n))}</span>
      ${r.me || r.key ? ic('chevron') : ''}
    </li>`;
  box.innerHTML =
    `<ol class="ln-board-list">${board.rows.map(row).join('')}</ol>` +
    (board.mine
      ? `<p class="ln-board-gap" aria-hidden="true">•••</p><ol class="ln-board-list">${row(board.mine)}</ol>`
      : '');
}

/** A player on a list: their name opens their album (openAlbum); one's own, the Album tab. */
function boardWho(r) {
  const name =
    r.me || r.key
      ? `<button type="button" class="ln-board-open" data-key="${esc(r.key || '')}" aria-label="${esc(r.me ? `${r.name}: ${t('tab_album')}` : t('board_see_album', { name: r.name }))}">${esc(r.name)}</button>`
      : esc(r.name);
  return `<span class="ln-board-who"><strong>${name}</strong>${r.me ? `<span class="ln-board-you">${esc(t('board_you'))}</span>` : ''}<span class="ln-board-rank">${esc(r.title)}</span></span>`;
}

// --- Finding a player by name (owner, 2026-12-31): everyone, not only a leaderboard's ten ---

const FIND_MOST = 10;
const FIND_MS = 5 * 60 * 1000; // everyone's names are asked for again after this long
const find = { at: 0, players: null, asked: null };

/** A name as it's compared: no capitals, accents or fancy letters (most use a phone's keys). */
const plainName = (s) =>
  String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase().trim();

/** Everyone's names, fetched when the box is first used. */
function loadPlayers() {
  if (find.asked || (find.players && Date.now() - find.at < FIND_MS)) return;
  find.asked = api('GET', null, { what: 'players' })
    .then(({ ok, json }) => {
      if (!ok || !json.players) return;
      find.players = json.players.map((p) => ({ ...p, plain: plainName(p.name) }));
      find.at = Date.now();
    })
    .catch(() => {}) // (offline: said below)
    .finally(() => {
      find.asked = null;
      drawFound();
    });
}

/** The players whose name has what was typed, those starting with it first. */
function drawFound() {
  const typed = plainName($('ln-find').value);
  const box = $('ln-found');
  box.hidden = !typed;
  $('ln-boards').hidden = Boolean(typed);
  if (!typed) return;
  if (!find.players) {
    box.innerHTML = find.asked ? '' : `<p class="ln-board-none">${esc(t('find_failed'))}</p>`;
    return;
  }
  const hits = find.players.filter((p) => p.plain.includes(typed));
  const first = (p) => (p.plain === typed ? 0 : p.plain.startsWith(typed) ? 1 : 2);
  hits.sort((a, b) => first(a) - first(b)); // (else by name, as sent)
  if (!hits.length) {
    box.innerHTML = `<p class="ln-board-none">${esc(t('find_none'))}</p>`;
    return;
  }
  const row = (r) =>
    `<li class="ln-board-row is-open${r.me ? ' is-me' : ''}" style="--share:0%">${boardWho(r)}${ic('chevron')}</li>`;
  const more = hits.length - FIND_MOST;
  box.innerHTML =
    `<ul class="ln-board-list">${hits.slice(0, FIND_MOST).map(row).join('')}</ul>` +
    (more > 0 ? `<p class="ln-shop-note">${esc(t('find_more', { n: num(more) }))}</p>` : '');
}

// --- Another player's album (owner, 2026-12-31), from the leaderboards or the search ---

const albums = new Map(); // key -> { at, album }, kept as long as a leaderboard
const other = { key: '', album: null, fresh: false };

async function openAlbum(key, { found = false } = {}) {
  const { stat, range } = state.board;
  const box = $(found ? 'ln-found' : 'ln-board');
  other.key = key; // (another pressed meanwhile: that one opens)
  let kept = albums.get(key);
  if (!kept || Date.now() - kept.at >= BOARD_MS) {
    box.setAttribute('aria-busy', 'true');
    kept = null;
    try {
      const { ok, json } = await api('GET', null, {
        what: `album${found ? '' : `&stat=${stat}&range=${range}`}&who=${encodeURIComponent(key)}`,
      });
      if (ok && json.album) kept = { at: Date.now(), album: json.album };
    } catch {
      // (offline: said below)
    }
    if (other.key !== key) return;
    box.removeAttribute('aria-busy');
    if (!kept) {
      // (they may have left it: asked for afresh next time)
      if (found) find.at = 0;
      else boards.delete(`${stat}:${range}`);
      return say([t('other_failed')], 'bad', 'ln-shop-toast');
    }
    albums.set(key, kept);
  }
  // (gone to another tab while it was on its way)
  if (state.tab !== 'ranking') return;
  Object.assign(other, { album: kept.album, fresh: false });
  drawOther();
  const dlg = $('ln-other');
  if (!dlg.open) dlg.showModal();
  $('ln-other-scroll').scrollTop = 0;
}

/** Their card and their book: only the stickers they hold, rarest first, half on each page. */
function drawOther() {
  const a = other.album;
  const d = state.data;
  if (!a || !d) return;
  wearLooks($('ln-other'), a.looks, a.flames, drawOther);
  const face = $('ln-other-face');
  if (face.dataset.of !== a.key) {
    face.dataset.of = a.key;
    const letter = document.createElement('span');
    letter.textContent = [...a.name][0]?.toUpperCase() || '?';
    face.replaceChildren(letter);
    if (/^https:\/\/cdn\.discordapp\.com\//.test(a.avatar)) {
      const img = new Image();
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.onload = () => face.dataset.of === a.key && face.replaceChildren(img);
      img.src = a.avatar;
    }
  }
  $('ln-other-name').textContent = a.name;
  $('ln-other-rank').textContent = t('other_level', { n: num(a.level), title: a.titleName });
  const held = d.stickers
    .filter((s) => a.stickers[s.id])
    .sort((x, y) => RANK_ORDER[x.rarity] - RANK_ORDER[y.rarity] || x.name.localeCompare(y.name));
  const mine = d.me.stickers || {};
  const fresh = held.filter((s) => !mine[s.id]);
  $('ln-other-stokes').textContent = num(a.stokes);
  $('ln-other-relights').textContent = num(a.relights);
  $('ln-other-stickers').textContent = t('stat_of', { n: held.length, all: d.stickers.length });
  $('ln-other-shiny').textContent = num(held.filter((s) => a.stickers[s.id].shiny).length);
  const [all, news] = $('ln-other-pick').children;
  all.textContent = t('other_all', { n: num(held.length) });
  news.textContent = t('other_fresh', { n: num(fresh.length) });
  all.setAttribute('aria-pressed', String(!other.fresh));
  news.setAttribute('aria-pressed', String(other.fresh));
  const list = other.fresh ? fresh : held;
  $('ln-other-none').hidden = list.length > 0;
  $('ln-other-none').textContent = t(held.length ? 'other_none_fresh' : 'other_none');
  $('ln-other-book').hidden = !list.length;
  const slot = (s) => {
    const got = a.stickers[s.id];
    const src = altShown(s, got)
      ? altSrc(s)
      : shinyStill(s, got.shiny)
        ? shinySrc(s)
        : `/images/lantern/stickers/${encodeURIComponent(s.id)}.webp`;
    return `<li class="ln-slot is-owned${got.shiny ? ' is-shiny' : ''}"><div class="ln-slot-btn">
        <span class="ln-art">${s.image ? `<img src="${src}" alt="" loading="lazy" decoding="async">` : shield}${got.n > 1 ? `<span class="ln-count">${esc(t('owned_count', { n: got.n }))}</span>` : ''}${got.shiny ? `<span class="ln-star">${ic('sparkles')}<span class="ln-sr">${esc(t('shiny_word'))}</span></span>` : ''}${mine[s.id] ? '' : `<span class="ln-new">${esc(t('new_word'))}</span>`}</span>
        <span class="ln-crown-row">${s.rank === 'R5' ? crown : ''}</span>
        <span class="ln-name" style="--n:${longestWord(s.name)}">${esc(s.name)}</span>
        <span class="ln-rarity ln-r-${esc(s.rarity)}">${esc(rarityName(s.rarity))}</span>
      </div></li>`;
  };
  const half = Math.ceil(list.length / 2);
  [...$('ln-other-book').querySelectorAll('.ln-page')].forEach((page, i) => {
    const part = i ? list.slice(half) : list.slice(0, half);
    page.hidden = !part.length;
    const [name, n] = page.querySelector('.ln-page-meta').children;
    name.textContent = t('page_rarity', { n: i ? 'II' : 'I', rarities: rarityRange(part) });
    n.textContent = num(part.length);
    page.querySelector('.ln-grid').innerHTML = part.map(slot).join('');
  });
}

// --- The stamp book (owner, 2026-12-31): a stamp for a stoke on its day, never given again. The
// server says which there are and which are held (api/_lantern_stamps.js); what day it is, is the
// player's own clock's. ---

/** The date where the player is, 'YYYY-MM-DD' (sent with a stoke: a stamp's day must agree). */
function today() {
  const d = new Date(serverNow());
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
const stampList = () => (realData()?.stamps || []).flatMap((y) => y.stamps);
const stampName = (s) => t('stamp_name', { name: s.name, year: s.date.slice(0, 4) });
/** Its picture: the postmark ends at the stamp's own edge (owner, 2027-01-01). */
const stampSrc = (s) => `/images/lantern/stamps/${encodeURIComponent(s.id)}-cut.webp`;
/** A stamp's date, in words ("1 January", with its year if `year`). */
const stampDate = (s, year = false) =>
  new Intl.DateTimeFormat(lang() === 'en' ? 'en-GB' : lang(), {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    ...(year ? { year: 'numeric' } : {}),
  }).format(Date.parse(`${s.date}T00:00:00Z`));

/** The earned stamps not yet looked at on this device. */
function newStamps() {
  let seen = [];
  try {
    const kept = JSON.parse(stored(STAMPS_KEY) || 'null');
    if (kept?.who === stored('auth-username') && Array.isArray(kept.ids)) seen = kept.ids;
  } catch {
    // (begun again)
  }
  return stampList().filter((s) => s.at && !seen.includes(s.id));
}
function seeStamps() {
  if (!newStamps().length) return;
  const ids = stampList()
    .filter((s) => s.at)
    .map((s) => s.id);
  try {
    localStorage.setItem(STAMPS_KEY, JSON.stringify({ who: stored('auth-username'), ids }));
  } catch {
    // (private windows: the dot comes back)
  }
}

/**
 * A stamp they were given while away (for an earlier stoke, or one in Discord): told as a stoke's,
 * once, here or in Discord, whichever comes first (owner, 2026-12-31). Not in the background or
 * over the practice fire: then at a later check.
 */
const stampsTold = new Set();
function tellStamps() {
  if (document.hidden || state.busy || prac.real) return;
  const due = stampList().filter((s) => s.fresh && s.at && !stampsTold.has(s.id));
  if (!due.length) return;
  for (const s of due) stampsTold.add(s.id);
  api('POST', { action: 'lantern-stamps', stamps: due.map((s) => s.id) }).catch(() => {});
  // (looked at in the album already: nothing new to them)
  const unseen = newStamps().map((s) => s.id);
  const show = due.filter((s) => unseen.includes(s.id));
  if (!show.length) return;
  tell(
    show.map((s) => {
      const [head, ...rest] = t('stamp_new', { name: stampName(s) }).split(' · ');
      return [head, t('stamp_for', { date: stampDate(s, true) }), ...rest].join(' · ');
    }),
    'ok',
    'ln-toast',
    show.map((s) => ({ stamp: s.id })),
  );
}

/** The Album tab's two sides, with a dot on the tab and on Stamps for a stamp not yet seen. */
function drawBookSide() {
  const stamps = state.book === 'stamps';
  if (stamps && state.tab === 'album' && !document.hidden) seeStamps();
  for (const btn of $('ln-book-sides').children)
    btn.setAttribute('aria-pressed', String((btn.dataset.book === 'stamps') === stamps));
  $('ln-journal').hidden = stamps;
  $('ln-stamps-side').hidden = !stamps;
  const fresh = Boolean(state.data) && newStamps().length > 0;
  for (const [btn, name] of [
    [$('ln-side-stamps'), 'side_stamps'],
    [$('ln-tab-album'), 'tab_album'],
  ]) {
    if (btn.classList.toggle('has-dot', fresh))
      btn.setAttribute('aria-label', t('stamps_dot', { name: t(name) }));
    else btn.removeAttribute('aria-label');
  }
}

/** Stickers or stamps: for this visit (the album opens on the stickers). */
function setBook(side) {
  state.book = side;
  holdTabs(drawTabs);
}

/** "Show": all the years or one, once there are two to choose from (owner, 2027-01-01). */
function drawStampYears() {
  const years = state.data.stamps || [];
  if (!years.some((y) => String(y.year) === state.stampYear)) state.stampYear = '';
  const sel = $('ln-stamp-year');
  sel.closest('label').hidden = years.length < 2;
  const options = [
    `<option value="">${esc(t('stamps_all'))}</option>`,
    ...years.map(({ year, stamps }) => {
      const n = { have: stamps.filter((s) => s.at).length, all: stamps.length };
      return `<option value="${year}">${year} · ${esc(t('guests_count', n))}</option>`;
    }),
  ].join('');
  if (sel.dataset.options !== options) {
    sel.dataset.options = options;
    sel.innerHTML = options;
  }
  if (sel.value !== state.stampYear) sel.value = state.stampYear;
}

/** The stamp book: a page a year, a stamp or its empty space for each of the year's days. */
function drawStamps() {
  const day = today();
  const days = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' });
  const slot = (s) => {
    const name = stampName(s);
    const under = `<b>${esc(s.name)}</b><span>${esc(stampDate(s))}</span>`;
    if (s.at)
      return `<li class="ln-stamp is-held"><button type="button" class="ln-stamp-art" data-stamp="${esc(s.id)}" aria-label="${esc(name)}">${
        s.pic
          ? `<img src="${stampSrc(s)}" alt="" width="880" height="868" loading="lazy" decoding="async">`
          : `<i></i><em>${esc(name)}</em>`
      }</button>${under}</li>`;
    const away = Math.round((Date.parse(s.date) - Date.parse(day)) / 86400000);
    const word =
      away < 0
        ? t('stamp_missed')
        : !away
          ? t('stamp_today')
          : away <= 30
            ? days.format(away, 'day')
            : '';
    const kind = away < 0 ? 'is-missed' : away ? 'is-ahead' : 'is-today';
    return `<li class="ln-stamp ${kind}"><div class="ln-stamp-art"><i></i><em>${word ? esc(word) : `<span class="ln-sr">${esc(t('stamp_ahead'))}</span>`}</em></div>${under}</li>`;
  };
  drawStampYears();
  $('ln-stamps').innerHTML =
    `<p class="ln-guest-note">${esc(t('stamps_note'))}</p>` +
    (state.data.stamps || [])
      .filter(({ year }) => !state.stampYear || String(year) === state.stampYear)
      .map(({ year, stamps }) => {
        const have = stamps.filter((s) => s.at).length;
        return `<div class="ln-page-meta" role="heading" aria-level="3"><span>${year}</span><span class="ln-fold-n">${esc(t('guests_count', { have, all: stamps.length }))}</span></div><ul class="ln-stamp-grid">${stamps.map(slot).join('')}</ul>`;
      })
      .join('');
  $('ln-book-sides').hidden = !(state.data.stamps || []).length;
}

/** An earned stamp in the viewer, as a sticker: what it was for, how many have it, and to keep. */
function inspectStamp(id) {
  const s = stampList().find((x) => x.id === id);
  if (!s?.at) return;
  viewing = `stamp:${id}`;
  const dlg = $('ln-inspect');
  const name = stampName(s);
  dlg.classList.remove('is-shiny');
  $('ln-inspect-art').innerHTML = s.pic
    ? `<img src="${stampSrc(s)}" alt="">`
    : `<div class="ln-stamp is-held"><div class="ln-stamp-art"><i></i></div></div>`;
  $('ln-inspect-name').textContent = name;
  const n = state.stampCounts?.[id];
  $('ln-inspect-meta').textContent = [
    `${t('stamp_for', { date: stampDate(s, true) })}.`,
    t('stamp_never'),
    n ? tn('stamp_players', n) : '',
  ]
    .filter(Boolean)
    .join(' ');
  for (const part of ['ln-reroll', 'ln-alt']) {
    $(part).hidden = true;
    $(part).innerHTML = '';
  }
  const box = $('ln-dl');
  box.hidden = !s.pic;
  const inDiscord = document.documentElement.classList.contains('in-discord');
  box.innerHTML = s.pic
    ? `<a class="btn ln-dl-btn" href="${inDiscord ? 'https://la-s78.app' : ''}${stampSrc(s)}" download="${esc(name)}.webp"${inDiscord ? ' target="_blank" rel="noopener"' : ''}>${ic('download')}${esc(t('download'))}</a>`
    : '';
  say([], '', 'ln-inspect-toast');
  if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
}

/** 📮 the stamps a stoke earned, named. */
const stampLines = (ids) =>
  (ids || []).map((id) => {
    const s = stampList().find((x) => x.id === id);
    return s ? t('stamp_new', { name: stampName(s) }) : '';
  });

/** The Shop or the Trader: the choice is kept on this device. */
function setSide(side) {
  state.shop = side === 'trader' ? 'trader' : 'shop';
  try {
    localStorage.setItem(SHOP_KEY, state.shop);
  } catch {
    // (private windows: the choice lasts this visit)
  }
  holdTabs(drawTabs);
}

/**
 * Draws a change of tab with the tabs' bar kept where it is on the screen. A short part under it
 * would end the page sooner and pull the bar down, so the space it lacks is left under it.
 */
function holdTabs(draw) {
  const panels = $('ln-panels');
  const top = () => document.querySelector('.ln-tabs').getBoundingClientRect().top;
  const was = top();
  // (what scrolls: the site's <main>, or the whole page)
  let box = panels.parentElement;
  while (box && !(box.scrollTop > 0)) box = box.parentElement;
  const at = box?.scrollTop;
  panels.style.minHeight = '';
  draw();
  const moved = top() - was;
  if (!box || moved < 1) return;
  panels.style.minHeight = `${Math.ceil(panels.offsetHeight + moved) + 1}px`;
  box.scrollTop = at;
}

/** A tab chosen: kept on this device. */
function setTab(id, { focus = false } = {}) {
  if (!TABS.includes(id)) return;
  state.tab = id;
  try {
    localStorage.setItem(TAB_KEY, id);
  } catch {
    // (private windows: the choice lasts this visit)
  }
  holdTabs(drawTabs);
  if (id === 'ranking') loadBoard();
  if (focus) $(`ln-tab-${state.tab}`).focus();
}

/** The phone's Filter button: says what is switched on, so a narrowed album is no surprise. */
function drawFilterBtn() {
  const btn = $('ln-filter-btn');
  const sel = $('ln-cat');
  const on = [
    state.dupes ? t('dupes_toggle') : '',
    state.owned ? t('owned_toggle') : '',
    state.cat ? sel.selectedOptions?.[0]?.textContent || '' : '',
  ].filter(Boolean);
  // (how many are on: their names don't fit beside the sort buttons on a phone)
  $('ln-filter-now').textContent = on.length ? String(on.length) : t('filter_all');
  // (the word itself is hidden on the narrowest phones: the whole of it for screen readers)
  btn.setAttribute('aria-label', `${t('filter_btn')}: ${on.join(', ') || t('filter_all')}`);
  btn.classList.toggle('is-on', on.length > 0);
  btn.setAttribute('aria-expanded', String(Boolean(state.filterOpen)));
  $('ln-filter-more').classList.toggle('is-open', Boolean(state.filterOpen));
}

/** By rank or by rarity: the choice is kept on this device. */
function setSort(sort) {
  state.sort = sort === 'rarity' ? 'rarity' : 'type';
  try {
    localStorage.setItem(SORT_KEY, state.sort);
  } catch {
    // (private windows: the choice lasts this visit)
  }
  if (state.data) drawAlbum();
}

const stillMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * The sticker view's picture. A Shiny copy of a sticker with animated effects shows them
 * moving (the sticker without its effects, the animated effects on top); the still picture
 * otherwise, and always when the device asks for less motion.
 */
const altSrc = (s) => `/images/lantern/stickers/alt/${encodeURIComponent(s.id)}.webp`;
/** Whether the player's album shows a sticker's alt art (unlocked, and chosen). */
const altShown = (s, got) => Boolean(s.alt && got?.alt === 'shown');
// A Shiny's own still picture (owner, 2026-12-25: a "Shiny base" with a scene of its own, sent
// from the Sticker editor): shown for a Shiny copy until that Shiny is animated (`shinyFx`)
const shinyStill = (s, shiny) => Boolean(s.shinyBase && !s.shinyFx && shiny);
const shinySrc = (s) =>
  `/images/lantern/stickers/shiny/${encodeURIComponent(s.id)}-base.webp?v=${s.shinyBase}`;

function stickerArt(s, got) {
  const id = encodeURIComponent(s.id);
  // Alt art: a still picture (no Shiny effects of its own)
  if (altShown(s, got)) return `<img src="${altSrc(s)}" alt="">`;
  if (s.shinyFx && got.shiny && !stillMotion()) {
    return `<span class="ln-fx"><img src="/images/lantern/stickers/shiny/${id}-base.webp" alt=""><img class="ln-fx-top" src="/images/lantern/stickers/shiny/${id}-fx.webp" alt=""></span>`;
  }
  if (shinyStill(s, got.shiny)) return `<img src="${shinySrc(s)}" alt="">`;
  return `<img src="/images/lantern/stickers/${id}.webp" alt="">`;
}

/**
 * Download links for a sticker the player owns (never drawn for one they don't): the picture,
 * and the moving Shiny for a Shiny copy of a sticker with animated effects. In Discord's
 * Activity the frame can't save files, so the links open the picture on the site in the
 * player's browser (js/activity-frame.js sends links to other sites there).
 */
function drawDownload(s, got) {
  const box = $('ln-dl');
  box.hidden = !(s.image && got?.n > 0);
  if (box.hidden) return (box.innerHTML = '');
  const inDiscord = document.documentElement.classList.contains('in-discord');
  const at = (path) => (inDiscord ? `https://la-s78.app${path}` : path);
  const id = encodeURIComponent(s.id);
  const file = s.name.replace(/[\\/:*?"<>|]+/g, '').trim() || s.id;
  const link = (path, name, label) =>
    `<a class="btn ln-dl-btn" href="${at(path)}" download="${esc(name)}"${inDiscord ? ' target="_blank" rel="noopener"' : ''}>${ic('download')}${esc(label)}</a>`;
  box.innerHTML =
    link(`/images/lantern/stickers/${id}.webp`, `${file}.webp`, t('download')) +
    (s.alt && got.alt
      ? link(`/images/lantern/stickers/alt/${id}.webp`, `${file} alt.webp`, t('download_alt'))
      : '') +
    (s.shinyFx && got.shiny
      ? link(
          `/images/lantern/stickers/shiny/${id}-shiny.webp`,
          `${file} Shiny.webp`,
          t('download_shiny'),
        )
      : shinyStill(s, got.shiny)
        ? link(shinySrc(s), `${file} Shiny.webp`, t('download_shiny_still'))
        : '');
}

/**
 * A held achievement in the viewer, as a sticker (owner, 2026-12-27: "some people seem unable
 * to download achievement stickers": its tile opened nothing, so only a browser's own "save
 * image" could keep one). Its picture large, what earned it, and its pictures to keep; nothing
 * to reroll or merge. In Discord's Activity the links open on the site (as drawDownload's).
 */
function inspectAch(id) {
  const a = (state.data.achievements || []).find((x) => x.id === id);
  if (!a?.owned) return;
  viewing = `ach:${a.id}`;
  const dlg = $('ln-inspect');
  const aid = encodeURIComponent(a.id);
  const src = `/images/lantern/achievements/${aid}.webp`;
  const moving = `/images/lantern/achievements/shiny/${aid}-shiny.webp`;
  dlg.classList.toggle('is-shiny', Boolean(a.shiny));
  $('ln-inspect-art').innerHTML = `<img src="${a.shiny && !stillMotion() ? moving : src}" alt="">`;
  $('ln-inspect-name').textContent = a.name;
  const how = a.earned
    ? t(`achieve_need_${a.stat}`, { n: a.need })
    : t('achieve_level', { level: a.level });
  $('ln-inspect-meta').textContent = [
    t('achieve_title'),
    how,
    ...(a.shiny ? [t('shiny_word')] : []),
  ].join(' · ');
  for (const part of ['ln-reroll', 'ln-alt']) {
    $(part).hidden = true;
    $(part).innerHTML = '';
  }
  const inDiscord = document.documentElement.classList.contains('in-discord');
  const file = a.name.replace(/[\\/:*?"<>|]+/g, '').trim() || a.id;
  const link = (path, name, label) =>
    `<a class="btn ln-dl-btn" href="${inDiscord ? `https://la-s78.app${path}` : path}" download="${esc(name)}"${inDiscord ? ' target="_blank" rel="noopener"' : ''}>${ic('download')}${esc(label)}</a>`;
  const box = $('ln-dl');
  box.hidden = false;
  box.innerHTML =
    link(src, `${file}.webp`, t('download')) +
    (a.shiny ? link(moving, `${file} Shiny.webp`, t('download_shiny')) : '');
  say([], '', 'ln-inspect-toast');
  if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
}

function inspect(id, { fresh = false } = {}) {
  const d = state.data;
  const s = d.stickers.find((x) => x.id === id);
  const got = d.me.stickers?.[id];
  if (!s || !got) return;
  viewing = id;
  markSeen(id, true);
  const dlg = $('ln-inspect');
  dlg.classList.toggle('is-shiny', Boolean(got.shiny));
  $('ln-inspect-art').innerHTML = s.image ? stickerArt(s, got) : shield;
  $('ln-inspect-name').textContent = s.name;
  const parts = [
    ...(s.guest
      ? [
          s.guest === 'heroes'
            ? t('heroes_title')
            : /^era\d$/.test(s.guest)
              ? t('era_title', { n: s.guest.slice(3) })
              : s.guest === 'fire'
                ? t('fire_title')
                : s.guest === 'extras'
                  ? t('extras_title')
                  : s.guest === 'afar'
                    ? t('guest_afar')
                    : t('guest_of', { tag: s.guest }),
        ]
      : []),
    ...(s.rank ? [s.rank === 'R5' ? t('rank_r5') : s.rank] : []), // (Odds & ends have none)
    rarityName(s.rarity),
    tn('inspect_have', got.n),
  ];
  if (got.shiny) parts.push(t('shiny_count', { n: got.shiny }));
  $('ln-inspect-meta').textContent = (fresh ? `${t('reroll_new')} · ` : '') + parts.join(' · ');
  drawReroll(s, got);
  drawAlt(s, got);
  drawDownload(s, got);
  if (!fresh) say([], '', 'ln-inspect-toast');
  if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
}

// --- Stoke and claim ---

/** A short message of the page's own: one card, its sentences together. */
function say(lines, tone = '', where = 'ln-toast') {
  if (where === 'ln-toast') state.toast = null; // (replaced: nothing joins what's gone)
  notice($(where), [lines.filter(Boolean).join(' ')], tone);
}

/**
 * The server's notice (api/_lantern_notice.js: what Discord's private answer says), a line
 * each, with Discord's **bold** shown bold.
 */
function tell(lines, tone = '', where = 'ln-toast', pics = [], ended = false) {
  // An ended event's outcome and the answer to the press that came with it are shown
  // together (2026-12-24: whichever came second replaced the other, and the outcome, told
  // only once, was never seen)
  if (where === 'ln-toast' && lines) {
    const prev = state.toast;
    if (prev && Date.now() - prev.at < 3000 && prev.ended !== ended && prev.ended !== 'both') {
      lines = [...prev.lines, ...lines];
      pics = [...prev.pics, ...pics];
      // (one tone only when both have it: an 'ok' press and a lost event aren't 'ok')
      tone = tone === prev.tone ? tone : '';
      ended = 'both';
    }
    state.toast = { lines, pics, tone, ended, at: Date.now() };
  }
  if (where === 'ln-toast' && !lines) state.toast = null;
  notice($(where), lines || [t('failed')], tone, pics);
}

const bold = (x) => esc(x).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

/**
 * A notice as one small card (owner, 2026-12-27; a card a line until then), a row a line with a
 * thin rule between them (owner, 2026-12-20: "clear separation between different insights"):
 * each row's first part the headline and the parts after " · " small chips beside it (the dots
 * kept in the text, hidden, so it still reads as one line). The stickers' pictures go in the
 * rows that name a sticker (bold, not an achievement), in order; those rows and achievements
 * stand out (is-find). One button closes the card.
 */
function notice(toast, lines, tone = '', pics = []) {
  const list = lines
    .filter(Boolean)
    .flatMap((l) => String(l).split('\n'))
    .filter(Boolean);
  toast.dataset.tone = tone;
  toast.classList.remove('has-pic');
  if (!list.length) return void (toast.textContent = '');
  const imgs = pics
    .filter((p) => !p?.stamp)
    .map(toastPic)
    .filter(Boolean);
  const free = list.map((l) => /\*\*/.test(l) && !/^(🏆|📮)/u.test(l));
  const picFor = list.map(() => []);
  // A stamp's picture goes in the row that names it
  const stampRows = list.map((l, i) => (l.startsWith('📮') ? i : -1)).filter((i) => i >= 0);
  pics
    .filter((p) => p?.stamp)
    .forEach(({ stamp }, n) => {
      const s = stampList().find((x) => x.id === stamp);
      if (s?.pic && stampRows[n] != null)
        picFor[stampRows[n]].push(
          `<img class="ln-toast-pic is-stamp" src="${stampSrc(s)}" alt="" width="80" height="79">`,
        );
    });
  for (const img of imgs) {
    const at = free.indexOf(true);
    if (at >= 0) free[at] = false;
    picFor[Math.max(at, 0)].push(img);
  }
  const close = `<button type="button" class="ln-dismiss" aria-label="${esc(t('notice_close'))}" title="${esc(t('notice_close'))}"></button>`;
  const rows = list.map((l, i) => {
    const [head, ...rest] = l.split(' · ');
    const chips = rest
      .map((x) => `<span class="ln-sep"> · </span><span class="ln-chip">${bold(x)}</span>`)
      .join('');
    const pic = picFor[i].length ? `<span class="ln-card-pics">${picFor[i].join('')}</span>` : '';
    const find = pic || /^(🏆|📮)/u.test(l) ? ' is-find' : '';
    return `<div class="ln-card-row${find}" data-line="${esc(l)}">${pic}<div class="ln-card-body"><span class="ln-card-head">${bold(head)}</span>${chips}</div></div>`;
  });
  toast.innerHTML = `<div class="ln-card"><div class="ln-card-rows">${rows.join('')}</div>${close}</div>`;
}

/** The lines a notice shows now (for adding to it). */
const noticeLines = (toast) =>
  [...toast.querySelectorAll('.ln-card-row')].map((x) => x.dataset.line);

/**
 * A sticker's picture in a notice ({ id, shiny }): the player's alt art if they show it, a Shiny
 * with effects moving (its `-shiny.webp`, still when the device asks for less motion), else the
 * still picture. Nothing for a sticker without a picture.
 */
function toastPic(p) {
  const s = p && state.data?.stickers.find((x) => x.id === p.id);
  if (!s?.image) return '';
  const id = encodeURIComponent(s.id);
  const got = state.data.me?.stickers?.[s.id];
  const src = altShown(s, got)
    ? altSrc(s)
    : p.shiny && s.shinyFx && !stillMotion()
      ? `/images/lantern/stickers/shiny/${id}-shiny.webp`
      : shinyStill(s, p.shiny)
        ? shinySrc(s)
        : `/images/lantern/stickers/${id}.webp`;
  return `<img class="ln-toast-pic${p.shiny ? ' is-shiny' : ''}" src="${src}" alt="" width="64" height="78">`;
}

/** A sticker just added to the album: its slot marked new. */
function markNew(id) {
  if (prac.real) return; // (nothing found in a practice is in the album)
  const slot = document.querySelector(`.ln-slot-btn[data-id="${CSS.escape(id)}"]`);
  slot?.closest('.ln-slot')?.classList.add('is-new');
}
function announce(text) {
  $('ln-announce').textContent = '';
  setTimeout(() => ($('ln-announce').textContent = text), 50);
}

/** 🏆 the earned-title achievements an answer brought (`achieved`: ids), named. */
const achievedLines = (out) =>
  (out?.achieved || []).map((id) =>
    t('achieve_new', {
      name: (state.data.achievements || []).find((a) => a.id === id)?.name || id,
    }),
  );

const levelUp = (before, after) => {
  if (!(after && before && after.level > before.level)) return '';
  // And an achievement reached on the way (the album's Achievements)
  const got = (state.data.achievements || []).filter(
    (a) => !a.earned && a.level > before.level && a.level <= after.level,
  );
  return [
    t('level_up', { level: after.level }),
    ...got.map((a) => t('achieve_new', { name: a.name })),
  ].join(' ');
};

/**
 * A Stoke or Claim pressed: the button says so at once (its look, `is-sent`, and its words) and
 * until the answer is here, which takes 0.3 s and the way there and back, as the earliest press
 * is found first (RACE_MS, api/_lantern.js). It says only that it was pressed, never that it won.
 */
function showSent(action) {
  state.sent = action;
  $('ln-stoke').classList.toggle('is-sent', action === 'stoke');
  for (const sub of document.querySelectorAll('.ln-drop-sub')) {
    sub.textContent = t(action === 'claim' ? 'press_sent' : 'drop_claim');
    sub.parentElement.classList.toggle('is-sent', action === 'claim');
  }
}

async function act(action, more = {}) {
  if (state.busy || (prac.real && action === 'stoke' && !practiceMelts())) return;
  state.busy = true;
  showSent(action);
  tick();
  try {
    const send = prac.real ? practisePress : api;
    if (action === 'stoke') more = { ...more, day: today() };
    const { ok, json, left } = await send('POST', { action: `lantern-${action}`, ...more });
    if (left) return;
    if (!ok || !json.beacon) {
      say([json.error || t('failed')], 'bad');
      return;
    }
    take(json);
    const r = json.result || {};
    // The words are the server's, the same as Discord's private answer (api/_lantern_notice.js)
    if (action === 'stoke' && !r.wait) {
      // (stoked in the shape being tried: the real fire shows it now)
      if ($('ln-shape-live').checked) shapeOff();
      flare();
      // A stoke can start a spark round (after the answer): Ably says so; else asked soon
      if (!push.on && !prac.real)
        [2500, 5000].forEach((ms) => setTimeout(() => pollRound(true), ms));
    }
    // A claim's sticker, or the daily bonus's (the first rewarded stoke of the day)
    const found =
      action === 'claim' && !r.gone
        ? { id: r.sticker, shiny: r.shiny }
        : r.daily
          ? { id: r.daily.sticker, shiny: r.daily.shiny }
          : null;
    // (a press before the sticker shows, or straight after a miss, says nothing: the server
    // sends no words for it, and "Something went wrong" was shown in their place)
    const stamps = stampLines(r.stamps).filter(Boolean);
    const lines = stamps.length ? [...(json.notice || []), ...stamps] : json.notice;
    const pics = [...(found ? [found] : []), ...(r.stamps || []).map((stamp) => ({ stamp }))];
    if (!r.early) tell(lines, r.wait || r.gone ? '' : 'ok', 'ln-toast', pics);
    if (found) markNew(found.id);
  } catch {
    say([t('failed')], 'bad');
  } finally {
    state.busy = false;
    showSent('');
    tick();
    freeButtons(); // they wait while a stoke or claim is on its way
  }
}

/** The test panel (and, on the live site, its real events and wipes): a change, then the beacon now. */
async function test(btn) {
  const what = btn.dataset.test;
  const words = state.data.test === 'live' ? 'live' : 'test';
  if (
    what === 'wipe' &&
    !(await window.siteDialog.confirm(t(`${words}_wipe_${btn.dataset.value}_confirm`), {
      ok: btn.textContent.trim(),
      danger: true,
    }))
  )
    return;
  btn.disabled = true;
  try {
    const { ok, json } = await api('POST', {
      action: 'lantern-test',
      what,
      value: btn.dataset.value,
    });
    if (!ok || !json.beacon) return say([json.error || t('failed')], 'bad');
    take(json);
    const r = json.result || {};
    if (what === 'rarity') {
      const n = Object.keys(r.rarity?.might || {}).length;
      const unlinked = r.rarity?.unlinked || [];
      say(
        r.rarity
          ? [
              t('test_rarity_done', { n }),
              ...(unlinked.length
                ? [t('test_rarity_unlinked', { names: unlinked.join(', ') })]
                : []),
            ]
          : [t('test_rarity_none')],
        r.rarity ? 'ok' : 'bad',
      );
    } else if (what === 'sparks') {
      say([t(r.started ? 'test_sparks_started' : 'test_sparks_busy')], r.started ? 'ok' : 'bad');
      if (r.started && !push.on) setTimeout(() => pollRound(true), 600);
    } else if (what === 'end' && json.beacon.event && !json.beacon.event.on) {
      // (the ending's own notice says how it went)
    } else say([t(`${words}_done`)], 'ok');
  } catch {
    say([t('failed')], 'bad');
  } finally {
    btn.disabled = false;
  }
}

// --- The practice fire (owner, 2026-12-31: "Discord's practice fire, on the website"): any event,
// a fallen sticker or a spark round, for this player alone with pretend players. The scene, the
// event's box and the buttons are the game's own, drawn from a made-up fire: the server works out
// each step from the note this page keeps (practiceOnPage, api/_lantern_practice.js), and nothing
// is stored there or remembered here. The real fire's last answer waits in `prac.real` meanwhile,
// kept up to date, and what starts there is told of in a bar. ---

const prac = {
  real: null, // the real fire's last answer (null: not practising)
  got: 0, // and when it came
  round: null, // a spark round at the real fire
  told: '', // what the bar last said of the real fire
  note: null, // the practice, as the server left it
  asked: 0, // (one more with each question: an answer overtaken by a newer one is dropped)
  tries: 0,
  timer: 0,
  before: {}, // what the page knew of the real event's ending
};
/** The real fire's data, practising or not. */
const realData = () => prac.real || state.data;
/** The frozen sticker melts with the Stoke button, as in the game. */
const practiceMelts = () => {
  const ev = state.data?.beacon.event;
  return ev?.kind === 'frozen' && ev.on;
};

/** A question to the practice fire; `left`: its answer is no longer wanted. */
async function askPractice(what, more = {}) {
  const asked = (prac.asked += 1);
  const body = { action: 'lantern-practice', what, ...more };
  if (prac.note) body.note = prac.note;
  const out = await api('POST', body);
  return { ...out, left: !prac.real || asked !== prac.asked };
}
/** A press on one of the game's buttons while practising, in place of the real one. */
const practisePress = (_method, { action, spot }) =>
  action === 'lantern-claim'
    ? askPractice('claim')
    : askPractice('press', { press: action === 'lantern-stoke' ? 'melt' : action.slice(8), spot });

/** The link beside Info: into the practice fire. */
async function practise() {
  const btn = $('ln-practise');
  if (prac.real || state.busy || !state.data || btn.disabled) return;
  // (not in the middle of a real round)
  if (state.round && !state.round.over) return;
  btn.disabled = true;
  try {
    const { ok, json } = await api('POST', { action: 'lantern-practice', what: 'open' });
    if (!ok || !json.practice) return say([json.error || t('failed')], 'bad');
    if (state.busy || (state.round && !state.round.over)) return;
    dropRound();
    Object.assign(prac, { real: state.data, got: state.got, round: null, told: '', note: null });
    prac.before = { evRunning: state.evRunning, toldEnd: state.toldEnd };
    $('ln-prac-grid').innerHTML = json.practice.list
      .map(
        (x) =>
          `<button type="button" class="btn btn-secondary" data-prac="${esc(x.id)}" aria-pressed="false"><span aria-hidden="true">${esc(x.icon)}</span>${esc(x.name)}</button>`,
      )
      .join('');
    $('ln-prac-pick').textContent = t('practice_choose');
    $('ln-app').classList.add('is-practice');
    for (const id of ['ln-prac-bar', 'ln-prac-box']) $(id).hidden = false;
    say([]);
    takePractice(json);
    $('ln-prac-leave').focus({ preventScroll: true });
    showScene();
    announce(`${t('practice_title')}. ${t('practice_note')}`);
  } catch {
    say([t('failed')], 'bad');
  } finally {
    btn.disabled = false;
  }
}

/** The scene brought back into view (the list is under it, off a phone's screen). */
function showScene() {
  const bar = $('ln-prac-bar');
  if (bar.getBoundingClientRect().top < 0 || bar.getBoundingClientRect().top > innerHeight / 2)
    bar.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
}

async function startPractice(kind) {
  if (!prac.real || state.busy) return;
  state.busy = true;
  clearTimeout(prac.timer);
  dropRound();
  prac.note = null;
  say([]);
  try {
    const { ok, json, left } = await askPractice('start', { kind });
    if (left) return;
    if (!ok || !json.practice) return say([json.error || t('failed')], 'bad');
    for (const b of $('ln-prac-grid').children)
      b.setAttribute('aria-pressed', String(b.dataset.prac === kind));
    $('ln-prac-pick').textContent = t('practice_another');
    takePractice(json);
    if (kind === 'sticker') say([t('practice_wait')]);
    else if (kind === 'sparks') runPracticeRound(json.practice);
    else announce(`${$('ln-event-title').textContent} ${$('ln-event-text').textContent}`);
    showScene();
  } catch {
    say([t('failed')], 'bad');
  } finally {
    state.busy = false;
    if (state.data) tick();
  }
}

/** The practice as the server has worked it out: drawn as the game is, on the real page's facts. */
function takePractice(json) {
  if (!prac.real) return;
  const { note, scene, next } = json.practice;
  prac.note = note;
  prac.tries = 0;
  state.data = { ...prac.real, now: json.now, beacon: json.beacon, theme: { id: scene } };
  state.got = Date.now();
  state.skew = json.now - state.got;
  $('ln-app').classList.toggle('is-melting', practiceMelts());
  drawFire();
  clearTimeout(prac.timer);
  if (next) prac.timer = setTimeout(() => goOnPractice(next.what), next.ms);
}

/** What happens there by itself: the pretend players' turn, a sticker's fall, a time that's up. */
async function goOnPractice(what) {
  if (!prac.real) return;
  // (a press is on its way: its answer says what comes next)
  if (state.busy) return void (prac.timer = setTimeout(() => goOnPractice(what), 400));
  const again = () => {
    prac.tries += 1;
    if (prac.tries < 4) prac.timer = setTimeout(() => goOnPractice(what), 2000 * prac.tries);
  };
  try {
    const { ok, json, left } = await askPractice(what);
    if (left) return;
    if (!ok || !json.practice) return again();
    takePractice(json);
    if (what === 'fall') say([]);
    if (json.notice) tell(json.notice);
  } catch {
    if (prac.real) again();
  }
}

/** Something at the real fire that the player would want to go back for, in a bar of its own. */
function drawReal() {
  if (!prac.real) return;
  const b = prac.real.beacon;
  const ev = b.event;
  const rd = prac.round;
  const [id, said] =
    rd && !rd.over && serverNow() < roundEnd(rd)
      ? [`rd:${rd.id}`, t('practice_real_round')]
      : b.drop
        ? ['drop', t('practice_real_drop')]
        : ev?.on && serverNow() < ev.until
          ? [`ev:${ev.at}`, t('practice_real_event', { event: t(`pool_${ev.kind}`) })]
          : ['', ''];
  if (prac.told === id) return;
  prac.told = id;
  $('ln-prac-real').hidden = !id;
  $('ln-prac-real-text').textContent = said;
  if (said) announce(said);
}

/** Back to the real fire, as it is now. */
function leavePractice() {
  if (!prac.real) return;
  clearTimeout(prac.timer);
  dropRound();
  const { real, got, round, before } = prac;
  Object.assign(prac, { real: null, round: null, note: null, told: '' });
  Object.assign(state, before, { data: real, got, skew: state.skew });
  $('ln-app').classList.remove('is-practice', 'is-melting');
  for (const id of ['ln-prac-bar', 'ln-prac-box', 'ln-prac-real']) $(id).hidden = true;
  say([]);
  draw();
  if (round) showRound(round);
  check();
  $('ln-practise').focus({ preventScroll: true });
  $('ln-title').scrollIntoView({ block: 'nearest' });
}

/** A round on show, or its summary, taken away at once. */
function dropRound() {
  if (state.round) state.round.over = true;
  clearTimeout(state.roundTimer);
  clearInterval(prac.sparks);
  state.round = null;
  $('ln-app').classList.remove('is-round');
  for (const id of ['ln-round', 'ln-round-info']) $(id).hidden = true;
  say([], '', 'ln-round-toast');
}

/** A practice spark round, all in the page: the pretend players take some of what's left. */
function runPracticeRound({ round, pays, chance, names }) {
  showRound({ ...round, practice: { pays, scores: {} } });
  const rd = state.round;
  if (!rd) return;
  const seen = new Set();
  clearInterval(prac.sparks);
  prac.sparks = setInterval(() => {
    if (state.round !== rd || rd.over) return clearInterval(prac.sparks);
    const step = Math.floor((serverNow() - rd.start) / STEP_MS);
    // (each spark once, as its time at the lanterns runs out: the player's go comes first)
    rd.list.forEach((x, i) => {
      if (seen.has(i) || step < x.born + ROWS + 1) return;
      seen.add(i);
      if (!rd.caught.has(i) && Math.random() < chance)
        practiceCaught(rd, i, names[Math.floor(Math.random() * names.length)]);
    });
  }, 250);
}
function practiceCaught(rd, i, name) {
  const { scores } = rd.practice;
  scores[name] = (scores[name] || 0) + 1;
  showRound({
    id: rd.id,
    practice: rd.practice,
    caught: [i],
    scores: Object.entries(scores)
      .map(([who, n]) => ({ name: who, n }))
      .sort((a, b) => b.n - a.n),
  });
}
/** A lantern pressed in it: the game's reach (sparkInReach, api/_lantern_sparks.js) and rests. */
function practiceCatch(rd, col) {
  const step = Math.floor((serverNow() - rd.start) / STEP_MS);
  const at = (s) => rd.list.findIndex((x) => x.col === col && s - x.born === ROWS - 1);
  const i = [step, step - 1].map(at).find((x) => x >= 0) ?? -1;
  if (i < 0) return restLanterns(rd);
  if (rd.caught.has(i)) return say([t('round_taken')], '', 'ln-round-toast');
  const { xp, coins } = rd.practice.pays;
  rd.mine.n += 1;
  rd.mine.xp += xp;
  rd.mine.coins += coins;
  tell([t('round_caught', { xp, coins })], 'ok', 'ln-round-toast');
  practiceCaught(rd, i, state.data.me.name);
}
function practiceRoundOver(rd) {
  clearInterval(prac.sparks);
  setTimeout(() => {
    if (state.round === rd) $('ln-round-info').hidden = true;
  }, 20000);
}

// --- Checking the beacon ---

function take(json) {
  if (json.stampCounts) state.stampCounts = json.stampCounts;
  if (json.practice) return takePractice(json);
  if (prac.real) {
    // Practising: the real fire's news is kept, and told of over the practice
    prac.real = json;
    prac.got = Date.now();
    state.failed = 0;
    $('ln-status').hidden = true;
    if (json.round) showRound(json.round);
    return drawReal();
  }
  state.data = json;
  state.got = Date.now();
  state.skew = json.now - state.got;
  state.failed = 0;
  $('ln-status').hidden = true;
  draw();
  tellStamps();
  if (json.round) showRound(json.round);
  if (json.push) startPush();
  if (!device.synced && 'devicePush' in json) syncDevice();
}

/**
 * The beacon as Ably tells it (a stoke, a sticker falling or a claim, here or in Discord), so a
 * waiting sticker shows at once, not at the next check (owner, 2026-12-17). Older news than
 * the page's last answer is skipped. The news is everyone's, so whether the last stoke was
 * this player's is kept from the page's own answer when it's the same stoke.
 */
function takeBeacon(d) {
  if (!state.data || !d || typeof d !== 'object' || !d.beacon || typeof d.now !== 'number') return;
  const data = realData();
  if (d.now < data.now) return;
  const was = data.beacon?.event;
  const ev = d.beacon.event;
  if (ev?.on && (!was?.on || was.at !== ev.at)) alertAway(`ev:${ev.at}`, eventTitle(ev));
  const old = data.beacon?.last;
  const last = d.beacon.last
    ? { ...d.beacon.last, mine: Boolean(old?.mine && old.at === d.beacon.last.at) }
    : null;
  const { event, ask } = ownEvent(was, ev);
  // A sticker told ahead of its moment (`show`): kept back until then, as on every other page
  const early = d.beacon.drop && d.show ? d.show - (Date.now() + clock.off) : 0;
  const drop = early > 0 && !data.beacon?.drop ? null : d.beacon.drop;
  if (d.beacon.drop && !drop) showLater(d.beacon, Math.min(early, SHOW_WAIT_MAX_MS));
  const news = { ...data, now: d.now, beacon: { ...d.beacon, last, event, drop } };
  if (prac.real) {
    prac.real = news;
    prac.got = Date.now();
    drawReal();
    if (ask) check();
    return;
  }
  state.data = news;
  state.got = Date.now();
  state.skew = d.now - state.got;
  drawFire();
  if (d.act && typeof d.act === 'object') feed(d.act);
  if (ask) check();
}

/**
 * How a Claim was pressed, sent with it for the Stewards' press timing card (owner, 2026-12-31;
 * api/_lantern_timing.js): how long the button had been on this screen, the times between the
 * presses anywhere on the page in the PRESSES_MS before (this one last), and what pressed it.
 */
const PRESSES_MS = 2000;
const presses = { shown: 0, at: [] };
function notePointer(e) {
  presses.at = presses.at.filter((x) => e.timeStamp - x < PRESSES_MS + 1000).slice(-59);
  presses.at.push(e.timeStamp);
}
function howPressed(e) {
  const list = presses.at.filter((x) => e.timeStamp - x <= PRESSES_MS);
  // (a pointer's click comes with the press that made it; a key's or a script's has none)
  const by = !e.isTrusted ? 'script' : e.detail === 0 ? 'key' : list.length ? 'pointer' : 'none';
  const gaps = by === 'pointer' ? list.slice(1).map((x, i) => x - list[i]) : [];
  return {
    seen: Math.round(e.timeStamp - presses.shown),
    gaps: gaps.map((ms) => Math.round(ms * 10) / 10),
    by,
  };
}

/** A sticker shown in `ms`, unless it has been claimed (or shown) by then. */
const SHOW_WAIT_MAX_MS = 400; // (a clock that's wrong can't keep a sticker back for long)
function showLater({ drop, lastClaim }, ms) {
  setTimeout(() => {
    const b = realData()?.beacon;
    if (!b || b.drop || b.away || (b.lastClaim?.at || 0) !== (lastClaim?.at || 0)) return;
    b.drop = drop;
    if (prac.real) drawReal();
    else drawFire();
  }, ms);
}

/**
 * The live news' event with this player's own part put back. The news is the same for
 * everyone, so it can't say who helped or whose a gift is (2026-12-23: another player's press
 * gave a helper their button back, and an ending by someone else lost them their gift's
 * picture). The same event: what this page knew is kept; and where the news can't tell (it
 * ended, or a new gift was found, and this player took part) the page keeps what it had and
 * asks for its own answer (`ask`).
 */
function ownEvent(was, ev) {
  // Back after a relight (none is told while the fire is out): this page saw it run, but no
  // longer knows this player's part
  if (ev?.on && !was && state.evRunning === ev.at) return { event: ev, ask: true };
  if (!ev || !was || was.at !== ev.at) return { event: ev, ask: false };
  const part = Boolean(was.mine || was.mySearch);
  const gifts = (ev.gifts || []).map((g) => ({
    ...g,
    mine: (was.gifts || []).some((x) => x.mine && x.sticker === g.sticker && x.name === g.name),
  }));
  // (and the cracker this player held out: which half is theirs)
  const pulled = ev.kind === 'cracker' && crackMine(was) === 1 && ev.pulled > was.pulled;
  const unsure =
    pulled || (part && ((was.on && !ev.on) || (ev.gifts || []).length > (was.gifts || []).length));
  if (unsure) return { event: was, ask: true };
  const own = {};
  if ('mine' in was) own.mine = was.mine;
  if ('got' in was) own.got = was.got;
  if ('mySearch' in was) own.mySearch = was.mySearch;
  // How many presses or tries this player has left (the lanterns, the chest): the news says
  // none, as it's nobody's, which took everyone's buttons until a reload (owner, 2026-12-27).
  // Kept; and asked afresh when enough players have joined for everyone's second go
  let again = false;
  if ('left' in was && 'left' in ev) {
    own.left = was.left;
    const n = (e) => (e.names || []).length;
    again = Boolean(ev.again) && n(was) < ev.again && n(ev) >= ev.again;
  }
  return { event: { ...ev, ...own, gifts }, ask: again };
}

// --- The live feed (owner, 2026-12-20: '"X stoked" with a profile picture shown as a
// notification on the left of the image, rising and fading') ---

const FEED_KINDS = [
  'stoke',
  'relight',
  'claim',
  'shield',
  'calmed',
  'search',
  'caught',
  'torch',
  'torchlit',
  'chest',
  'chestopen',
  'dry',
  'dried',
  'kindling',
  'wish',
  'grab',
  'rocket',
  'snowball',
  'hoard',
  'woke',
  'rode',
  'handful',
  'guess',
  'shadow',
  'cracker',
  'cracked',
  'swap',
  'chip',
  'bought',
  'burn',
  'merge',
  'mile',
];
const FEED_MS = 4500; // how long a bubble rises and fades (the CSS animation's length)
const FEED_GAP_MS = 700; // between bubbles arriving together
const FEED_MAX = 4;
// This tab, as the live feed knows it: a random word, new with each page load
const FEED_TAB = Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) =>
  x.toString(16).padStart(2, '0'),
).join('');
const feedQueue = [];
let feedAt = 0; // (performance.now(): a clock set back held every bubble)

/** Someone else's stoke, claim or help: a bubble over the image's left, queued if several. */
function feed(act) {
  if (!FEED_KINDS.includes(act.kind) || typeof act.name !== 'string' || !act.name) return;
  // This tab's own (its notice says it); the player's own from Discord or another tab show
  if (act.tab && act.tab === FEED_TAB) return;
  if (document.hidden) return;
  if (act.kind === 'burn' || act.kind === 'merge') return gather(act);
  queueFeed(act);
}

/**
 * Spares are burned and merged several in a row (owner, 2026-12-31: "How does this handle
 * multiple sticker burns, both in cases of a few, and cases of a lot"): a player's first shows at
 * once; those after it are gathered and shown together, once they've stopped for RUN_QUIET_MS,
 * then every RUN_MS while they go on.
 */
const RUN_MS = 15000;
const RUN_QUIET_MS = 6000;
const runs = new Map(); // kind and name → { at: last shown, shown: how often, acts, timer }
function gather(act) {
  const key = `${act.kind} ${act.name}`;
  let run = runs.get(key);
  if (!run) {
    run = { at: performance.now(), shown: 1, acts: [], timer: null };
    runs.set(key, run);
    showAct(groupOf([act]));
  } else run.acts.push(act);
  const left = run.at + RUN_MS - performance.now();
  const wait = run.acts.length && run.shown === 1 ? Math.min(left, RUN_QUIET_MS) : left;
  clearTimeout(run.timer);
  run.timer = setTimeout(() => flush(key), Math.max(0, wait));
}
function flush(key) {
  const run = runs.get(key);
  if (!run?.acts.length || document.hidden) return void runs.delete(key);
  showAct(groupOf(run.acts));
  Object.assign(run, { at: performance.now(), shown: run.shown + 1, acts: [] });
  run.timer = setTimeout(() => flush(key), RUN_MS);
}
/** Acts of one kind by one player as one: the last burn, or the best sticker merged. */
function groupOf(acts) {
  const worth = (a) => (a.shiny ? 10 : 0) - (RANK_ORDER[a.rarity] ?? 5);
  const main = acts.reduce((best, a) => (a.kind === 'merge' && worth(a) < worth(best) ? best : a));
  const coins = acts.reduce((sum, a) => sum + (Number(a.coins) || 0), 0);
  return { ...main, acts, n: acts.length, coins };
}

/**
 * Another player's burn or merge, played small at the scene's right beside its bubble (owner,
 * 2026-12-31: "Would it make more sense to animate it, as much work went into animating
 * burning/merging"): the same moving parts as the player's own (burnParts, mergeParts). One at a
 * time, each with its bubble and one place in the queue a player; past OTHERS_MAX waiting, the
 * oldest is only a bubble. Only a bubble too for still motion, with the scene out of sight, or while a sticker, an event or a spark
 * round is there to press.
 */
const OTHERS_MAX = 3;
const OTHERS_LOAD_MS = 4000; // the pictures' wait, then only the bubble
const othersQueue = [];
let othersOn = false;
function sceneFree() {
  if (stillMotion() || document.hidden) return false;
  if (state.data?.beacon?.event?.on || !$('ln-drop').hidden || !$('ln-round').hidden) return false;
  const at = $('ln-others').getBoundingClientRect();
  return at.width > 0 && at.bottom > 0 && at.top < innerHeight;
}
function showAct(act) {
  const at = othersQueue.findIndex((o) => o.name === act.name);
  const was = othersQueue[at];
  if (was?.kind === act.kind) othersQueue[at] = groupOf([...was.acts, ...act.acts]);
  else {
    if (was) queueFeed(othersQueue.splice(at, 1)[0]);
    othersQueue.push(act);
  }
  if (othersQueue.length > OTHERS_MAX) queueFeed(othersQueue.shift());
  if (!othersOn) nextOther();
}
async function nextOther() {
  othersOn = true;
  while (othersQueue.length) {
    // (one that goes wrong never stops those after it)
    await playOther(othersQueue.shift()).catch((err) => console.warn('Lantern:', err.message));
    $('ln-others').replaceChildren();
  }
  othersOn = false;
}
async function playOther(act) {
  const fx = sceneFree() ? await otherParts(act).catch(() => null) : null;
  queueFeed(act);
  // (looked at again: the pictures took a moment to come)
  if (!fx || !sceneFree()) return;
  $('ln-others').replaceChildren(fx);
  // Not by the clock, which a phone may set back meanwhile
  const until = performance.now() + (act.kind === 'merge' ? MERGE_MS : BURN_MS);
  // Something to press came meanwhile: out of its way at once
  while (performance.now() < until && sceneFree()) await new Promise((r) => setTimeout(r, 200));
}
/** An act's moving parts with their pictures here, or null (no picture, or too slow). */
async function otherParts(act) {
  const late = new Promise((r) => setTimeout(r, OTHERS_LOAD_MS, null));
  return Promise.race([act.kind === 'merge' ? otherMerge(act) : otherBurn(act), late]);
}
const srcOf = (html) => /src="([^"]+)"/.exec(html)?.[1];
async function loaded(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}
async function otherMerge(act) {
  if (!fxPic(act.sticker, act.shiny, true)) return null;
  const used = (Array.isArray(act.used) ? act.used : []).slice(0, 5);
  const fx = mergeParts({ ...act, used }, true);
  const need = [...fx.querySelectorAll('img')].map((i) => i.getAttribute('src'));
  need.push(mergeSheet(mergeTone(act.rarity, act.shiny)));
  await Promise.all([...new Set(need)].map(loaded));
  return fx;
}
/** A burn; several burn together as a fan of up to FAN_MAX of them, with "×N" past that. */
const FAN_MAX = 5;
async function otherBurn(act) {
  // Each different sticker once before any comes twice
  const kinds = new Set();
  const drawn = act.acts.filter((a) => fxPic(a.sticker, a.shiny, true)).reverse();
  const first = drawn.filter((a) => {
    const kind = `${a.sticker} ${Boolean(a.shiny)}`;
    return !kinds.has(kind) && kinds.add(kind);
  });
  const fan = [...first, ...drawn.filter((a) => !first.includes(a))].slice(0, FAN_MAX);
  if (!fan.length) return null;
  const pics = await Promise.all(fan.map((a) => loaded(srcOf(fxPic(a.sticker, a.shiny, true)))));
  const picture = `<img src="${fanPicture(pics, fan)}" alt="">`;
  const fx = burnParts(picture, act.coins > 0 ? coinsPop(act.coins) : '');
  await loaded(srcOf(picture));
  if (act.n > FAN_MAX) {
    const count = document.createElement('b');
    count.className = 'ln-others-count';
    count.textContent = `×${act.n}`;
    fx.append(count);
  }
  return fx;
}
/** Stickers side by side like a hand of cards, as ONE picture: it burns at the cost of one. */
function fanPicture(pics, fan) {
  const side = 440; // twice the view's 220 px
  const c = document.createElement('canvas');
  c.width = c.height = side;
  const g = c.getContext('2d');
  const n = pics.length;
  const size = side * [0.92, 0.66, 0.6, 0.54, 0.5][n - 1];
  pics.forEach((img, i) => {
    const off = n > 1 ? i / (n - 1) - 0.5 : 0; // -0.5 … 0.5 across
    const fit = size / Math.max(img.naturalWidth, img.naturalHeight);
    const [w, h] = [img.naturalWidth * fit, img.naturalHeight * fit];
    g.save();
    g.translate(side / 2 + off * (side - size * 1.08), side / 2 + off * off * side * 0.3);
    g.rotate(off * 0.5);
    g.shadowColor = fan[i].shiny ? 'rgba(251, 191, 36, 0.9)' : 'rgba(0, 0, 0, 0.5)';
    g.shadowBlur = fan[i].shiny ? 20 : 8;
    g.drawImage(img, -w / 2, -h / 2, w, h);
    g.restore();
  });
  return c.toDataURL('image/webp', 0.9);
}

function queueFeed(act) {
  feedQueue.push(act);
  if (feedQueue.length > FEED_MAX) feedQueue.shift();
  if (feedQueue.length === 1)
    setTimeout(nextFeed, Math.max(0, feedAt + FEED_GAP_MS - performance.now()));
}

function nextFeed() {
  const act = feedQueue[0];
  if (!act) return;
  feedAt = performance.now();
  const box = $('ln-feed');
  const s = act.sticker && state.data?.stickers.find((x) => x.id === act.sticker);
  const key = `feed_${act.kind}${act.shiny && ['claim', 'merge'].includes(act.kind) ? '_shiny' : ''}`;
  // Who on the first line (only the name shortened if it's long), what they did on the second,
  // never cut (owner, 2026-12-20: a long name hid what happened). The alliance tag is left out
  // here: nearly everyone on the page is in it.
  const who = act.name.replace(/^\[[^\]]{1,8}\]\s*/, '') || act.name;
  const MARK = '\u0001';
  const named = { name: MARK, sticker: s?.name || act.sticker || '' };
  const said =
    act.n > 1
      ? tn(key.replace(`feed_${act.kind}`, `feed_${act.kind}s`), act.n, named)
      : t(key, named);
  const item = document.createElement('div');
  item.className = `ln-feed-item is-${act.kind}`;
  const face = document.createElement('span');
  face.className = 'ln-feed-face';
  face.textContent = [...act.name][0]?.toUpperCase() || '?';
  if (/^https:\/\/cdn\.discordapp\.com\//.test(act.avatar || '')) {
    const img = document.createElement('img');
    img.alt = '';
    img.width = 28;
    img.height = 28;
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.addEventListener('error', () => img.remove());
    img.src = act.avatar;
    face.append(img);
  }
  const words = document.createElement('span');
  words.className = 'ln-feed-text';
  const did = document.createElement('span');
  did.className = 'ln-feed-did';
  if (said.startsWith(MARK)) {
    // "{name} stoked": the name above, the rest under it
    const name = document.createElement('span');
    name.className = 'ln-feed-who';
    name.textContent = who;
    did.textContent = said.slice(MARK.length).trim();
    words.append(name, did);
  } else {
    // A language that puts the name later: one text, up to two lines
    did.textContent = said.replace(MARK, who);
    words.append(did);
  }
  words.title = said.replace(MARK, act.name);
  item.append(face, words);
  box.append(item);
  while (box.children.length > FEED_MAX) box.firstElementChild.remove();
  setTimeout(() => item.remove(), FEED_MS);
  feedQueue.shift();
  if (feedQueue.length) setTimeout(nextFeed, FEED_GAP_MS);
}

async function check() {
  clearTimeout(state.timer);
  if (document.hidden) return;
  try {
    // The place in WLO only on the first look (then after the player's own stokes and claims)
    const { ok, status, json } = await api('GET', null, { place: !state.place });
    if (status === 401) return gate('signed-out');
    if (status === 403) {
      // May no longer play: this device's alerts stop too (2026-12-23: they went on for up
      // to 30 days, with no way left to turn them off but the browser's own settings). Only
      // once it has lasted: a "no" can be Discord not answering for a few minutes.
      state.refusedAt ||= Date.now();
      if (Date.now() - state.refusedAt >= REFUSED_MS) dropDevice();
      state.timer = setTimeout(check, REFUSED_MS / 2);
      return gate('not-wlo');
    }
    if (!ok || !json.beacon) throw new Error(json.error || String(status));
    state.refusedAt = 0;
    gate('');
    // (An answer older than what the page already shows, overtaken by a press's own answer
    // or the live news while it was on its way, isn't put back)
    if (!state.data || !(json.now < realData().now)) take(json);
    // A sticker fell a moment ago and isn't shown yet (the server holds it until Discord has
    // it): look again when it is, in case this page missed the news
    if (json.beacon.recheck > 0) {
      state.timer = setTimeout(check, Math.min(5000, json.beacon.recheck) + 150);
      return;
    }
  } catch (err) {
    state.failed += 1;
    const msg = $('ln-status');
    msg.textContent = t('load_failed');
    msg.hidden = false;
    console.warn('Lantern:', err.message || err);
  }
  schedule();
}

/** The next check: sooner without the live news, none while the player is away. */
function schedule() {
  clearTimeout(state.timer);
  state.paused = Date.now() - state.input > IDLE_MS;
  if (state.paused) return;
  const every = push.on ? CHECK_LIVE_MS : CHECK_MS;
  state.timer = setTimeout(check, every * Math.min(4, 1 + state.failed));
}

/** The player is here: a paused page looks again at once. */
function present() {
  state.input = Date.now();
  if (!state.paused || document.hidden) return;
  state.paused = false;
  check();
}

function gate(which) {
  $('ln-signed-out').hidden = which !== 'signed-out';
  $('ln-not-wlo').hidden = which !== 'not-wlo';
  $('ln-body').hidden = which !== '';
  // ("Loading…" isn't left above "Sign in to play")
  if (which) $('ln-status').hidden = true;
}

// --- The spark round (step S4b) ---

// Stained glass, as Discord's picture (api/_lantern_sparkpic.js): 🔴 🟠 🟡 🟢 🔵
const LANTERN_COLORS = ['#c62828', '#ef6c00', '#fbc02d', '#2e7d32', '#1565c0'];

/**
 * A hanging lantern: the painted one Discord's picture uses (images/lantern/lamps/, from
 * Gemini's layers by _scripts/lantern_lamps.py, its glass in the lantern's colour).
 */
const lanternImg = (col) =>
  `<img class="ln-lamp" src="/images/lantern/lamps/lamp-${col}.webp" width="240" height="493" alt="" draggable="false">`;
const ROUND_POLL_MS = 2000;
const roundEnd = (rd) => rd.start + rd.steps * STEP_MS;

/** A round as the server tells it (from a check, a press or Ably): shown, or brought up to date. */
function showRound(feed) {
  if (!feed?.id) return;
  if (prac.real && !feed.practice) {
    // (the real fire's: told of, and joined on the way back)
    if (prac.round?.id !== feed.id && !feed.over && serverNow() < roundEnd(feed))
      alertAway(`rd:${feed.id}`, t('round_title'));
    prac.round = feed;
    return drawReal();
  }
  let rd = state.round;
  if (!rd || rd.id !== feed.id) {
    if (rd && !rd.over) endRound();
    if (feed.over || serverNow() >= roundEnd(feed)) return;
    rd = state.round = {
      id: feed.id,
      seed: feed.seed,
      start: feed.start,
      steps: feed.steps,
      list: roundSparks(feed.seed, feed.steps),
      caught: new Set(),
      scores: [],
      mine: { n: 0, xp: 0, coins: 0, shiny: [] },
      blockedUntil: 0,
      bursts: [],
      over: false,
      ...(feed.practice ? { practice: feed.practice } : {}),
    };
    $('ln-app').classList.add('is-round');
    $('ln-round').hidden = false;
    $('ln-round-info').hidden = false;
    say([], '', 'ln-round-toast');
    announce(t('round_started'));
    if (!rd.practice) alertAway(`rd:${feed.id}`, t('round_title'));
    runRound();
    if (!rd.practice) pollRound();
  }
  for (const i of feed.caught || []) {
    if (!rd.caught.has(i)) {
      rd.caught.add(i);
      rd.bursts.push({ col: rd.list[i]?.col ?? 0, at: performance.now() });
    }
  }
  rd.scores = feed.scores || rd.scores;
  $('ln-round-scores').textContent = rd.scores.length
    ? `🏮 ${rd.scores.map((x) => `${x.name} ${x.n}`).join(' · ')}`
    : '';
  if (feed.over) endRound();
  if (feed.prizes) showPrizes(rd, feed.prizes, feed.shiny || []);
}

/**
 * The stickers found at the round's end, and others' Shiny ones caught during it (the player's
 * own are in the summary already), under its summary (once).
 */
function showPrizes(rd, prizes, shiny = []) {
  if (rd.prized || state.round !== rd) return;
  rd.prized = true;
  const me = state.data?.me?.name;
  const others = shiny
    .filter((f) => f.name !== me)
    .map((f) => {
      const s = state.data?.stickers.find((x) => x.id === f.sticker);
      return t('round_shiny_other', {
        name: f.name,
        sticker: s?.name || f.sticker,
        rarity: rarityName(f.rarity),
      });
    });
  if (!prizes.length && !others.length) return;
  const lines = others.concat(
    prizes.map((p) => {
      const s = state.data?.stickers.find((x) => x.id === p.sticker);
      return t('event_gift', {
        name: p.name,
        sticker: s?.name || p.sticker,
        rarity: rarityName(p.rarity),
      });
    }),
  );
  // Their own (by name: the round's news has no IDs) with its picture, as Discord's summary
  const mine = prizes.find((p) => p.name === me);
  const toast = $('ln-round-toast');
  tell(
    [...noticeLines(toast), ...lines],
    toast.dataset.tone || '',
    'ln-round-toast',
    mine ? [{ id: mine.sticker }] : [],
  );
  $('ln-round-info').hidden = false;
  announce(lines.join(' '));
  check();
}

/** Without Ably: the round asked for every 2 s while one runs (`look`: once, to find one). */
async function pollRound(look = false) {
  clearTimeout(state.roundTimer);
  const rd = state.round;
  if (prac.real || push.on || document.hidden || (!rd && !look) || rd?.over) return;
  try {
    const { ok, json } = await api('GET', null, { what: 'round' });
    if (ok) {
      state.skew = json.now - Date.now();
      if (json.round) showRound(json.round);
      else if (state.round && serverNow() >= roundEnd(state.round) - STEP_MS) endRound();
    }
  } catch {
    // the next one tries again
  }
  if (state.round && !state.round.over) state.roundTimer = setTimeout(pollRound, ROUND_POLL_MS);
}

/** The round is over: the lanterns go, and the player is told what they caught. */
function endRound() {
  const rd = state.round;
  if (!rd || rd.over) return;
  rd.over = true;
  clearTimeout(state.roundTimer);
  $('ln-app').classList.remove('is-round');
  $('ln-round').hidden = true;
  const m = rd.mine;
  const lines = [
    m.n ? tn('round_over_some', m.n, { xp: m.xp, coins: m.coins }) : t('round_over_none'),
  ];
  for (const f of m.shiny) {
    const s = state.data?.stickers.find((x) => x.id === f.sticker);
    lines.push(
      t('round_shiny', { name: s?.name || f.sticker, rarity: rarityName(f.rarity), xp: f.xp }),
    );
  }
  say(lines, '', 'ln-round-toast');
  $('ln-round-scores').textContent = rd.scores.length
    ? `🏮 ${rd.scores.map((x) => `${x.name} ${x.n}`).join(' · ')}`
    : '';
  announce(lines.join(' '));
  if (rd.practice) return practiceRoundOver(rd);
  // The player's numbers (XP, coins, album) brought up to date; the summary stays a while
  setTimeout(() => {
    if (state.round === rd) $('ln-round-info').hidden = true;
  }, 20000);
  if (m.n) check();
  // The sticker it hid is back a moment later: without the live news, looked for
  if (!push.on) setTimeout(check, 3000);
  // The stickers found at the end: with Ably in the round's last word, else asked for
  setTimeout(async () => {
    if (rd.prized || state.round !== rd) return;
    try {
      const { ok, json } = await api('GET', null, { what: 'round' });
      if (ok && json.last?.id === rd.id) showPrizes(rd, json.last.prizes || []);
    } catch {
      // none shown
    }
  }, 6000);
}

/** A press with no spark there: every lantern rests a moment. */
function restLanterns(rd) {
  rd.blockedUntil = Date.now() + 1500;
  const all = document.querySelector('.ln-lanterns');
  all.classList.add('is-resting');
  setTimeout(() => all.classList.remove('is-resting'), 1500);
  say([t('round_none')], 'bad', 'ln-round-toast');
}

/** A lantern pressed: the spark there now (or a moment ago), if nobody was quicker. */
async function catchAt(col) {
  const rd = state.round;
  if (!rd || rd.over || Date.now() < rd.blockedUntil) return;
  const btn = document.querySelector(`.ln-lantern[data-col="${col}"]`);
  btn?.classList.remove('is-pressed');
  void btn?.offsetWidth;
  btn?.classList.add('is-pressed');
  if (rd.practice) return practiceCatch(rd, col);
  btn?.classList.add('is-sent');
  try {
    const { ok, json } = await api('POST', { action: 'lantern-catch', round: rd.id, col });
    if (!ok) return say([json.error || t('failed')], 'bad', 'ln-round-toast');
    const r = json.result || {};
    if (r.result === 'caught') {
      rd.mine.n += 1;
      rd.mine.xp += r.xp || 0;
      rd.mine.coins += r.coins || 0;
      if (r.shiny) rd.mine.shiny.push(r.shiny);
      const lines = [t('round_caught', { xp: r.xp, coins: r.coins })];
      if (r.shiny) {
        const s = state.data?.stickers.find((x) => x.id === r.shiny.sticker);
        lines.push(
          t('round_shiny', {
            name: s?.name || r.shiny.sticker,
            rarity: rarityName(r.shiny.rarity),
            xp: r.shiny.xp,
          }),
        );
      }
      tell(
        lines,
        'ok',
        'ln-round-toast',
        r.shiny ? [{ id: r.shiny.sticker.id || r.shiny.sticker, shiny: true }] : [],
      );
    } else if (r.result === 'taken') {
      say([t('round_taken')], '', 'ln-round-toast');
    } else if (r.result === 'none' || r.result === 'quick') {
      // Pressing every lantern doesn't pay: a miss rests them all a moment (as the server)
      restLanterns(rd);
    }
    if (json.round) showRound(json.round);
    else if (r.result === 'over') endRound();
  } catch {
    say([t('failed')], 'bad', 'ln-round-toast');
  } finally {
    btn?.classList.remove('is-sent');
  }
}

/**
 * Where a spark is drawn: p is how far through its flight it is, in steps since it was born
 * (the server's rows: 3 just above the fire at 0, the lanterns' row 0 from 3 to 5, when it can
 * be caught). Sparks fan out from the flames towards their lantern's column.
 */
function sparkPlace(col, p, box) {
  const still = calm();
  const q = still ? Math.floor(p) : p;
  const row = q < 0 ? ROWS - 1 + Math.min(0.9, -q * 1.5) : Math.max(0, ROWS - 1 - q);
  const spread = 1 - (row / (ROWS - 1)) * 0.76;
  const colX = (box.w / COLS) * (col + 0.5);
  const topY = box.lanternY + box.h * 0.12;
  return {
    x: box.fireX + (colX - box.fireX) * Math.max(0, Math.min(1, spread)),
    y: topY + ((box.fireY - topY) * row) / (ROWS - 1 + 0.9),
  };
}

/** The round's sparks, every frame (every step with less motion), until it ends. */
function runRound() {
  const canvas = $('ln-round-sparks');
  const ctx = canvas.getContext('2d');
  const frame = () => {
    const rd = state.round;
    if (!rd || rd.over) return;
    if (serverNow() >= roundEnd(rd)) {
      // The last sparks have flown; the server's word ends it (or the poll / a moment later)
      const wait = rd.practice ? 500 : push.on ? 4000 : 2500;
      setTimeout(() => state.round === rd && endRound(), wait);
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    requestAnimationFrame(frame);
    const step = (serverNow() - rd.start) / STEP_MS;
    $('ln-round-time-fill').style.width = `${Math.max(0, 100 - (step / rd.steps) * 100)}%`;
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(canvas.clientWidth * dpr);
    const ch = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    ctx.clearRect(0, 0, cw, ch);
    const stage = $('ln-round').getBoundingClientRect();
    const fire = $('ln-brazier').getBoundingClientRect();
    // The picture, not its button (the whole column)
    const lantern = document.querySelector('.ln-lantern .ln-lamp').getBoundingClientRect();
    const k = cw / Math.max(1, stage.width);
    const box = {
      w: cw,
      h: ch,
      fireX: (fire.left + fire.width / 2 - stage.left) * k,
      fireY: (fire.top + fire.height * 0.36 - stage.top) * k,
      // The glass's middle (66% down the picture)
      lanternY: (lantern.top + lantern.height * 0.66 - stage.top) * k,
    };
    const ready = new Set();
    const r = Math.max(5, cw / 34);
    rd.list.forEach((sp, i) => {
      if (rd.caught.has(i)) return;
      const p = step - sp.born;
      if (p < -0.6 || p >= 5) return;
      if (p >= 3) ready.add(sp.col);
      const { x, y } = sparkPlace(sp.col, p, box);
      const fade = p >= 4 ? 1 - (p - 4) : p < 0 ? 1 + p / 0.6 : 1;
      const pulse = p >= 3 && !calm() ? 1 + 0.18 * Math.sin(step * Math.PI * 4) : 1;
      ctx.globalAlpha = Math.max(0, fade);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2 * pulse);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.25, '#fff3b0');
      g.addColorStop(0.6, 'rgba(255, 190, 70, 0.55)');
      g.addColorStop(1, 'rgba(255, 140, 30, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 2.2 * pulse, 0, Math.PI * 2);
      ctx.fill();
      if (!calm() && p > 0 && p < 3) {
        ctx.globalAlpha = Math.max(0, fade) * 0.45;
        ctx.fillStyle = '#ffcf5a';
        ctx.beginPath();
        ctx.ellipse(x, y + r * 1.6, r * 0.35, r * 1.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    // Catches: a short burst of the lantern's colour
    const nowMs = performance.now();
    rd.bursts = rd.bursts.filter((b) => nowMs - b.at < 600);
    for (const b of rd.bursts) {
      const a = (nowMs - b.at) / 600;
      const x = (cw / COLS) * (b.col + 0.5);
      ctx.globalAlpha = 1 - a;
      ctx.strokeStyle = LANTERN_COLORS[b.col];
      ctx.lineWidth = r * 0.5;
      ctx.beginPath();
      ctx.arc(x, box.lanternY, r * (1.5 + a * 3), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    document.querySelectorAll('.ln-lantern').forEach((btn) => {
      btn.classList.toggle('is-ready', ready.has(Number(btn.dataset.col)));
    });
  };
  requestAnimationFrame(frame);
}

// Live news of rounds and of the beacon through Ably (as the planning board's,
// js/map-session.js): connected while the page is in view; if it can't connect, the page asks
// instead, and tries again later, waiting longer each time (5 s, 10 s, … up to 5 minutes).
// It used to give up for good after three failures (2026-12-20: phones and the installed app
// lose connections often, and were left on the 30-second checks). Only a site with no Ably
// key (no_push) stops trying.
const push = {
  on: false,
  realtime: null,
  failed: 0,
  starting: false,
  retry: null,
  away: 0,
  why: '', // why the last try failed (Ably's code and words, or the step), shown under Info
};

/** Under Info: whether the live updates are on, and if not, why (owner, 2026-12-20). */
function drawLive() {
  const el = $('ln-live');
  if (!el) return;
  el.textContent = push.on
    ? t('live_on')
    : push.starting || (push.realtime && !push.why)
      ? t('live_connecting')
      : push.why
        ? t('live_off', { why: push.why })
        : t('live_off_plain');
}
const PUSH_RETRY_MAX_MS = 5 * 60 * 1000;
function retryPush() {
  clearTimeout(push.retry);
  if (push.failed >= 99) return;
  const wait = Math.min(PUSH_RETRY_MAX_MS, 5000 * 2 ** Math.max(0, push.failed - 1));
  push.retry = setTimeout(startPush, wait);
}
async function startPush() {
  if (push.realtime || push.starting || push.failed >= 99 || document.hidden) return;
  clearTimeout(push.retry);
  push.starting = true;
  try {
    const first = await api('GET', null, { what: 'push' });
    if (!first.ok || !first.json.token) {
      if (first.json?.code === 'no_push') push.failed = 99;
      throw new Error(first.json?.code || `token ${first.status}`);
    }
    const inDiscord = document.documentElement.classList.contains('in-discord');
    if (inDiscord) await (await import('/js/activity-frame.js')).connect();
    const { createClient, WebSocketTransport, FetchRequest } = await import('/js/ably.js');
    let token = first.json.token;
    const realtime = createClient({
      plugins: { WebSocketTransport, FetchRequest },
      clientId: first.json.clientId,
      authCallback: (_params, done) => {
        if (token) {
          done(null, token);
          token = '';
          return;
        }
        api('GET', null, { what: 'push' }).then(
          (r) => done(null, r.json?.token || null),
          (err) => done(err?.message || 'token', null),
        );
      },
      echoMessages: false,
      ...(inDiscord ? { fallbackHosts: [] } : {}),
    });
    push.realtime = realtime;
    realtime.connection.on((change) => {
      const r = change.reason;
      // (80017: closed by this page, after the channel's refusal or while hidden: that reason
      // stays)
      if (r && (r.code || r.message) && r.code !== 80017)
        push.why = [r.code, String(r.message || '').slice(0, 80)].filter(Boolean).join(' ');
      else if (change.current === 'connected') push.why = '';
      drawLive();
      // Ably gave up on this connection (it retries 'disconnected' and 'suspended' itself):
      // a new one later
      if (['failed', 'closed'].includes(change.current) && push.realtime === realtime) {
        push.realtime = null;
        push.failed += 1;
        retryPush();
      }
      const on = change.current === 'connected';
      if (on === push.on) return;
      const again = on && push.was;
      push.on = on;
      drawLive();
      if (on) {
        push.was = true;
        push.failed = 0;
      }
      if (!on && !state.paused) schedule(); // back to the 30-second checks
      // Lost: back to asking (and a round under way is asked for at once)
      if (!on && state.round && !state.round.over) pollRound();
      // Connected again: one look at once for whatever was missed meanwhile (also on a page
      // left untouched, whose checks have stopped: it would otherwise stay out of date)
      if (again) check();
      if (on && state.round && !state.round.over) pollRound(true);
    });
    const channel = realtime.channels.get(first.json.channel);
    channel
      .subscribe('round', (msg) => {
        const d = msg.data;
        if (!d || typeof d !== 'object') return;
        if (typeof d.now === 'number') state.skew = d.now - Date.now();
        showRound(d);
      })
      ?.catch?.(() => {});
    channel.subscribe('beacon', (msg) => takeBeacon(msg.data))?.catch?.(() => {});
    // (what others do away from the fire: burns, merges, streak rewards)
    channel
      .subscribe('act', (msg) => {
        if (state.data && msg.data?.act && typeof msg.data.act === 'object') feed(msg.data.act);
      })
      ?.catch?.(() => {});
    // Connected but the channel refused (a channel rule or the token's rights): no news would
    // come while the page believed it was live, so it's closed and tried again later, the page
    // asking every 30 seconds meanwhile, and the reason shown under Info
    channel.on?.((c) => {
      if (!['failed', 'suspended'].includes(c.current) || push.realtime !== realtime) return;
      const r = c.reason;
      push.why = `${t('live_channel')}: ${
        r ? [r.code, String(r.message || '').slice(0, 80)].filter(Boolean).join(' ') : c.current
      }`;
      console.warn('Lantern live updates: channel', c.current, r);
      try {
        realtime.close();
      } catch {
        // already closed
      }
    });
  } catch (err) {
    push.why = String(err?.message || err || 'error').slice(0, 80);
    push.failed += 1;
    retryPush();
  } finally {
    push.starting = false;
    drawLive();
  }
}
function stopPush() {
  try {
    push.realtime?.close();
  } catch {
    // already closed
  }
  clearTimeout(push.retry);
  push.realtime = null;
  push.on = false;
  push.was = false;
  drawLive();
}

// --- Alerts while the page is in the background (owner, 2026-12-20: an event ended in
// Discord before it showed on the website, whose live news stopped as soon as the tab was
// hidden). For 10 minutes after the tab is hidden the live news stays on: an event or a spark
// round starting flashes the tab's title, and, for players who turned "Alert me" on, the
// browser shows a notification. After that, or once the page is closed, nothing is told.

const AWAY_PUSH_MS = 10 * 60 * 1000;
const ALERTS_KEY = 'ln-alerts';
const alerts = { title: '', flash: 0, told: new Set(), notes: [] };

/** Notifications can be asked for here (not inside Discord, and only on a secure page). */
const canNotify = () =>
  'Notification' in window &&
  window.isSecureContext &&
  !document.documentElement.classList.contains('in-discord');
const alertsOn = () =>
  canNotify() && Notification.permission === 'granted' && stored(ALERTS_KEY) === '1';

/** Something to come back for, told once while the tab is hidden. */
function alertAway(key, text) {
  if (!document.hidden || alerts.told.has(key)) return;
  alerts.told.add(key);
  if (!alerts.title) alerts.title = document.title;
  clearInterval(alerts.flash);
  let on = true;
  document.title = text;
  alerts.flash = setInterval(() => {
    on = !on;
    document.title = on ? text : alerts.title;
  }, 1000);
  // (not when this device gets phone alerts: the same news comes that way, and a desktop
  // with the tab in the background was told twice)
  if (alertsOn() && !device.on && !quietNow()) notify(text);
}

/** A notification; tapping it brings the page back. Phones need the site's worker for it. */
async function notify(text) {
  const opts = {
    body: text,
    tag: 'ln-alert',
    icon: '/images/favicon.png',
    data: { url: location.href },
  };
  try {
    const n = new Notification(t('page_title'), opts);
    n.onclick = () => {
      window.focus();
      n.close();
    };
    alerts.notes.push(n);
  } catch {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.showNotification(t('page_title'), opts);
    } catch {
      // (not on this browser: the title still flashes)
    }
  }
}

/** Back on the page: the title as it was, and its notifications gone. */
function calmAlerts() {
  clearInterval(alerts.flash);
  if (alerts.title) document.title = alerts.title;
  alerts.title = '';
  for (const n of alerts.notes.splice(0)) n.close();
  navigator.serviceWorker
    ?.getRegistration()
    .then((reg) => reg?.getNotifications())
    // (the page's own "ln-alert", and a phone alert's "ln-<kind>": sw.js 5c)
    .then((list) => list?.forEach((n) => /^ln-/.test(n.tag || '') && n.close()))
    .catch(() => {});
}

// Quiet hours (owner, 2026-12-27): no alerts on this device between two hours of the player's
// own day. Kept here and sent with the device, as the server sends the phone's alerts.
const QUIET_KEY = 'ln-quiet'; // "23-7", or "off:23-7" (the hours kept for next time)
const QUIET_USUAL = { on: false, from: 23, to: 7 };
function quietHours() {
  const m = /^(off:)?(\d{1,2})-(\d{1,2})$/.exec(stored(QUIET_KEY) || '');
  return m && m[2] < 24 && m[3] < 24 ? { on: !m[1], from: +m[2], to: +m[3] } : QUIET_USUAL;
}
function quietNow() {
  const { on, from, to } = quietHours();
  const h = new Date().getHours();
  return on && from !== to && (from < to ? h >= from && h < to : h >= from || h < to);
}
/** The quiet hours as the server keeps them, or null. */
const quietSent = () => {
  const { on, from, to } = quietHours();
  return on ? { from, to, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } : null;
};

function drawQuiet() {
  const { on, from, to } = quietHours();
  $('ln-quiet-box').checked = on;
  $('ln-quiet-times').hidden = $('ln-quiet').hidden || !on;
  for (const [id, hour, other] of [
    ['ln-quiet-from', from, to],
    ['ln-quiet-to', to, from],
  ]) {
    const sel = $(id);
    if (!sel.options.length) {
      const lang = document.documentElement.lang || 'en';
      sel.innerHTML = Array.from({ length: 24 }, (_, h) => {
        const at = new Date(2026, 0, 1, h);
        const said = at.toLocaleTimeString(lang === 'en' ? 'en-GB' : lang, {
          hour: '2-digit',
          minute: '2-digit',
        });
        return `<option value="${h}">${esc(said)}</option>`;
      }).join('');
    }
    // (the same hour twice would be no hours at all, or all of them)
    for (const o of sel.options) o.disabled = Number(o.value) === other;
    sel.value = String(hour);
  }
}

function changeQuiet() {
  const on = $('ln-quiet-box').checked;
  try {
    localStorage.setItem(
      QUIET_KEY,
      `${on ? '' : 'off:'}${$('ln-quiet-from').value}-${$('ln-quiet-to').value}`,
    );
  } catch {
    // (not remembered)
  }
  drawQuiet();
  syncDevice();
}

/** The Alerts menu under the Stoke button: its button, and this device's switches. */
function drawAlerts() {
  const btn = $('ln-alerts');
  btn.hidden = !canNotify();
  const on = !btn.hidden && alertsOn();
  $('ln-alerts-menu').hidden = btn.hidden || btn.getAttribute('aria-expanded') !== 'true';
  $('ln-alerts-box').checked = on;
  $('ln-quiet').hidden = !on;
  drawQuiet();
  $('ln-alert-drops').hidden = !(on && device.on);
  $('ln-alert-drops-box').checked = stored(DROPS_KEY) === '1';
  // iPhone and iPad: Web Push only from the Home Screen
  const hint = $('ln-alerts-device');
  hint.hidden = !(on && !device.on && isApple() && !standalone());
  hint.textContent = hint.hidden ? '' : t('alerts_ios');
  if (btn.hidden) return;
  btn.classList.toggle('is-on', on);
  $('ln-alerts-text').textContent = t(on ? 'alerts_on' : 'alerts_off');
}

// --- Phone alerts (owner, 2026-12-20): Web Push (api/_lantern_alerts.js), so this device is
// told with the page closed: a spark round or an event starting, the fire nearly out, and
// stickers if the player asks. On with "Alert me" where the browser can (not in Discord; on
// iPhone and iPad only from the Home Screen); the device is saved again on every visit.

const DROPS_KEY = 'ln-alert-drops';
const device = { synced: false, on: false };
const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const canPush = () =>
  canNotify() &&
  'PushManager' in window &&
  'serviceWorker' in navigator &&
  Boolean(state.data?.devicePush);
const b64u = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64u = (s) =>
  Uint8Array.from(
    atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)),
    (c) => c.charCodeAt(0),
  );

/** This device's subscription (made, or made again for a new key, when `make`). */
/** This device's alerts off, for someone who may no longer play. Quietly; once a visit. */
const REFUSED_MS = 30 * 60 * 1000;
let dropped = false;
async function dropDevice() {
  if (dropped || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
  dropped = true;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await api('POST', { action: 'lantern-device', off: true, sub: { endpoint: sub.endpoint } });
    await sub.unsubscribe();
  } catch {
    // (tried again on the next visit)
  }
}

async function deviceSub(make) {
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, no) => setTimeout(() => no(new Error('no worker')), 5000)),
  ]);
  let sub = await reg.pushManager.getSubscription();
  const key = state.data.devicePush;
  const had = sub?.options?.applicationServerKey;
  if (sub && make && had && b64u(new Uint8Array(had)) !== key) {
    // (the server's key changed: the old address is forgotten there too, or it's tried on
    // every alert until it ages out)
    await api('POST', {
      action: 'lantern-device',
      off: true,
      sub: { endpoint: sub.endpoint },
    }).catch(() => {});
    await sub.unsubscribe();
    sub = null;
  }
  if (!sub && make) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: fromB64u(key),
    });
  }
  return sub;
}

/** Saves this device for alerts (or forgets it, alerts off). `told`: say so once it works. */
async function syncDevice(told = false) {
  device.synced = true;
  if (!canPush()) {
    device.on = false;
    drawAlerts();
    return;
  }
  try {
    if (!alertsOn()) {
      const sub = await deviceSub(false);
      if (sub) {
        await api('POST', { action: 'lantern-device', off: true, sub: { endpoint: sub.endpoint } });
        await sub.unsubscribe();
      }
      device.on = false;
    } else {
      const sub = await deviceSub(true);
      const { ok } = await api('POST', {
        action: 'lantern-device',
        sub: sub.toJSON(),
        drops: stored(DROPS_KEY) === '1',
        quiet: quietSent(),
        lang: (document.documentElement.lang || 'en').slice(0, 2),
        path: location.pathname,
      });
      device.on = ok;
      if (ok && told) say([t('alerts_device_said')], 'ok');
    }
  } catch {
    device.on = false;
  }
  drawAlerts();
}

function toggleDrops(e) {
  try {
    localStorage.setItem(DROPS_KEY, e.target.checked ? '1' : '0');
  } catch {
    // (not remembered)
  }
  syncDevice();
}

async function toggleAlerts() {
  const keep = (v) => {
    try {
      localStorage.setItem(ALERTS_KEY, v);
    } catch {
      // (not remembered)
    }
  };
  if (alertsOn()) keep('0');
  else {
    const got =
      Notification.permission === 'default'
        ? await Notification.requestPermission()
        : Notification.permission;
    if (got === 'granted') {
      keep('1');
      say([t('alerts_said')], 'ok');
    } else say([t('alerts_blocked')], 'bad');
  }
  drawAlerts();
  await syncDevice(true);
}

// --- Embers over the brazier ---

const embers = { level: 0, parts: [], raf: 0 };

// Ember styles (owner, 2026-12-26): beside the plain sparks, what rises from the brazier can be
// petals, stars, snow, fireflies or runes: small painted graphics (images/lantern/embers/, cut
// from Gemini's sheets by _scripts/lantern_embers.py), each style moving its own way. Nothing
// follows the fire's sway (owner: that "waving" made them look unnatural): each one has a path
// of its own, and they travel wider than sparks do (a larger canvas: 77-lantern.css).
// The style is the app's data-ln-embers ('' : sparks); with data-ln-embers-match="1" the
// graphics take the flame's colours, else their own. Who owns and wears a style is not here.
// A style: how many at once, how often one is born, how long it lives (frames), how large it is
// drawn, how many graphics its sheet has; born(E) and move(p, E), E = { w, h, scale, t, top }
// (`top`: how much taller than the sparks' canvas this one is, in pixels); alpha(p).
const EMBER_SHEET = 96;
// A soft breeze, the same for every ember, that changes slowly
const breeze = (t, y) => 0.35 * Math.sin(t * 0.011 + y * 0.004) + 0.22 * Math.sin(t * 0.027 + 1.7);
const rnd = Math.random;
const EMBER_STYLES = {
  // Thrown up by the heat, then they stall and float away sideways, rocking like a falling leaf
  petals: {
    max: 18,
    rate: 0.14,
    life: 230,
    size: 3.6,
    count: 8,
    spin: 1,
    flutter: true,
    born: (E) => ({
      x: E.w * (0.36 + rnd() * 0.28),
      y: E.h * 0.5,
      vx: (rnd() - 0.5) * 1.6 * E.scale,
      vy: -(1.1 + rnd() * 0.9) * E.scale,
      f: 0.035 + rnd() * 0.03,
      ph: rnd() * 6.28,
      amp: (0.5 + rnd() * 0.9) * E.scale,
    }),
    move: (p, E) => {
      p.vy = p.vy * 0.988 + 0.006 * E.scale;
      p.vx += breeze(E.t, p.y) * 0.012 * E.scale;
      p.x += p.vx * 0.6 + Math.cos(p.age * p.f + p.ph) * p.amp;
      p.y += p.vy + Math.abs(Math.sin(p.age * p.f + p.ph)) * 0.25 * E.scale;
    },
    alpha: (p) => Math.min(1, p.age / 12, p.life * 2.2),
  },
  // Burst out of the fire in a wide fan and coast to a stop, twinkling
  stars: {
    max: 26,
    rate: 0.2,
    life: 150,
    size: 3.2,
    count: 8,
    spin: 0.3,
    twinkle: true,
    born: (E) => {
      const a = (rnd() - 0.5) * 2;
      const v = (1.6 + rnd() * 2.2) * E.scale;
      return {
        x: E.w * (0.42 + rnd() * 0.16),
        y: E.h * 0.48,
        vx: Math.sin(a) * v,
        vy: -Math.cos(a) * v,
      };
    },
    move: (p, E) => {
      p.vx *= 0.975;
      p.vy = p.vy * 0.975 - 0.004 * E.scale;
      p.x += p.vx;
      p.y += p.vy;
    },
    alpha: (p) => Math.min(1, p.age / 6, p.life * 2),
  },
  // Lifted a little, then it drifts on the breeze and settles, each flake rocking at its own pace
  snow: {
    max: 26,
    rate: 0.16,
    life: 260,
    size: 3.2,
    count: 8,
    spin: 0.5,
    born: (E) => ({
      x: E.w * (0.2 + rnd() * 0.6),
      y: E.h * (0.18 + rnd() * 0.3),
      vx: (rnd() - 0.5) * 0.9 * E.scale,
      vy: -(0.15 + rnd() * 0.5) * E.scale,
      f: 0.02 + rnd() * 0.035,
      ph: rnd() * 6.28,
      amp: (0.25 + rnd() * 0.5) * E.scale,
    }),
    move: (p, E) => {
      p.vy = Math.min(0.45 * E.scale, p.vy + 0.004 * E.scale);
      p.x += p.vx * 0.5 + breeze(E.t, p.y) * 0.5 * E.scale + Math.sin(p.age * p.f + p.ph) * p.amp;
      p.y += p.vy;
    },
    alpha: (p) => Math.min(1, p.age / 25, p.life * 3),
  },
  // They don't rise: each wanders round the brazier on a path of its own, blinking
  fireflies: {
    max: 12,
    rate: 0.05,
    life: 420,
    size: 3,
    count: 8,
    spin: 0,
    twinkle: true,
    face: true,
    born: (E) => ({
      x: E.w * (0.08 + rnd() * 0.84),
      y: E.h * (0.12 + rnd() * 0.5),
      dir: rnd() * 6.28,
      turn: 0,
      sp: (0.35 + rnd() * 0.45) * E.scale,
    }),
    move: (p, E) => {
      p.turn = p.turn * 0.94 + (rnd() - 0.5) * 0.06;
      p.dir += p.turn;
      // (turned back from the canvas's edges, and from the brazier's foot)
      p.dir += (p.x < E.w * 0.1 ? 0.05 : p.x > E.w * 0.9 ? -0.05 : 0) * Math.cos(p.dir);
      p.dir += (p.y > E.full * 0.62 ? -0.06 : p.y < E.full * 0.08 ? 0.06 : 0) * Math.cos(p.dir);
      p.vx = Math.cos(p.dir) * p.sp;
      p.vy = Math.sin(p.dir) * p.sp * 0.7;
      p.x += p.vx;
      p.y += p.vy;
    },
    alpha: (p) => Math.min(1, p.age / 40, p.life * 4),
  },
  // They rise straight and steady out of the fire, like something being cast, and fade.
  // (Which runes are on the sheet matters: _scripts/lantern_embers.py.)
  runes: {
    max: 9,
    rate: 0.045,
    life: 210,
    size: 3.8,
    count: 13,
    spin: 0,
    born: (E) => ({
      x: E.w * (0.3 + rnd() * 0.4),
      y: E.h * (0.36 + rnd() * 0.16),
      vx: 0,
      vy: -(0.32 + rnd() * 0.22) * E.scale,
    }),
    move: (p) => {
      p.y += p.vy;
    },
    alpha: (p) => Math.min(1, p.age / 22, p.life * 2.5),
  },
};
/** The ember style worn ('' : sparks), once its pictures are in (till then, sparks). */
const emberSheets = {};
const emberTints = {};
function emberStyle() {
  const style = $('ln-app').dataset.lnEmbers || '';
  if (!EMBER_STYLES[style]) return '';
  if (!emberSheets[style]) {
    const load = (k) => {
      const im = new Image();
      im.src = `/images/lantern/embers/${style}${k}.webp`;
      return im;
    };
    emberSheets[style] = { own: load(''), tint: load('-tint') };
  }
  const { own, tint } = emberSheets[style];
  return own.complete && own.naturalWidth && tint.complete && tint.naturalWidth ? style : '';
}
/** A style's white sheet in a colour (made once a colour and kept). */
function emberTint(style, colour) {
  const key = `${style} ${colour}`;
  if (!emberTints[key]) {
    const c = document.createElement('canvas');
    const im = emberSheets[style].tint;
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    const x = c.getContext('2d');
    x.drawImage(im, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = colour;
    x.fillRect(0, 0, c.width, c.height);
    emberTints[key] = c;
  }
  return emberTints[key];
}
/**
 * Where things are on the ember canvas: with a style on it is larger than the sparks' (172% by
 * 122% of the brazier, for 120% by 106%), so `scale` and the sparks' place are worked out as if
 * it weren't: { w, h (the sparks' canvas's height), full, top, scale, left, wide }.
 */
function emberField(canvas, styled) {
  const w = canvas.width;
  const full = canvas.height;
  if (!styled) return { w, h: full, full, top: 0, scale: w / 300, left: 0, wide: w };
  const wide = (w / 1.72) * 1.2;
  const top = (full * 16) / 122;
  return { w, h: full - top, full, top, scale: wide / 300, left: (w - wide) / 2, wide };
}
/** One painted ember. */
function drawEmber(ctx, style, p, look, match) {
  const st = EMBER_STYLES[style];
  const n = Math.floor(p.seed * 997) % st.count;
  const turn = p.seed * 6.28 + (1 - p.life) * (3 + p.seed * 4);
  let r = p.r * st.size;
  if (st.twinkle) r *= 0.75 + 0.25 * Math.sin(turn * 4);
  let src = emberSheets[style].own;
  if (match) {
    const [hot, warm] = embersOf(look);
    // (the rainbow: twelve colours round the wheel, so only twelve tinted sheets are kept)
    src = emberTint(
      style,
      isRainbow(look) ? `hsl(${Math.round(p.hue / 30) * 30} 95% 72%)` : p.life > 0.45 ? hot : warm,
    );
  }
  ctx.save();
  ctx.translate(p.x, p.y);
  if (st.face) ctx.rotate(Math.atan2(p.vy, p.vx || 0.001) + Math.PI / 2);
  else ctx.rotate(turn * st.spin);
  if (st.flutter) ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(turn * 1.6)));
  ctx.drawImage(src, n * EMBER_SHEET, 0, EMBER_SHEET, EMBER_SHEET, -r, -r, r * 2, r * 2);
  ctx.restore();
}
/** A new ember of a style. */
function bornEmber(style, E) {
  const p = EMBER_STYLES[style].born(E);
  p.y += E.top;
  return {
    ...p,
    style,
    life: 1,
    age: 0,
    r: (0.8 + rnd() * 1.8) * E.scale,
    hue: Math.floor(rnd() * 360),
    seed: rnd(),
  };
}

function runEmbers() {
  const canvas = $('ln-embers');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  let t = 0;
  const frame = () => {
    embers.raf = 0;
    if (document.hidden || calm() || (!embers.level && !embers.parts.length)) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const style = emberStyle();
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(canvas.clientWidth * dpr);
    const ch = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const app = $('ln-app');
    // (the canvas is the larger one whenever data-ln-embers is set, as the stylesheet has it: a
    // style whose pictures aren't in yet, or a name this script doesn't know, burns sparks on it)
    const E = { ...emberField(canvas, Boolean(app.dataset.lnEmbers)), t: t++ };
    const { w, scale } = E;
    const black = isDark(app.dataset.lnFlame);
    const match = app.dataset.lnEmbersMatch === '1';
    // A black flame (owner, 2026-12-18): mostly dark smoke, slow and wide, with sparks in
    // its colour (white over gold and white). Under a style: the smoke, and the style's embers
    const smoke = black && rnd() < 0.6;
    if ((smoke || !style) && rnd() < embers.level * 0.45 && embers.parts.length < 60) {
      embers.parts.push({
        x: E.left + E.wide * (0.38 + rnd() * 0.24),
        y: E.top + E.h * 0.5,
        vx: (rnd() - 0.5) * 0.5 * scale,
        vy: -(0.6 + rnd() * 1.1) * scale * (smoke ? 0.55 : 1),
        life: 1,
        r: (0.8 + rnd() * 1.8) * scale * (smoke ? 3 : 1),
        smoke,
        hue: Math.floor(rnd() * 360),
      });
    }
    if (style) {
      const st = EMBER_STYLES[style];
      const mine = embers.parts.filter((p) => p.style === style).length;
      // (fewer over a lower fire, as the sparks are)
      if (rnd() < st.rate * (0.35 + 0.65 * embers.level) && mine < st.max)
        embers.parts.push(bornEmber(style, E));
    }
    ctx.clearRect(0, 0, w, E.full);
    embers.parts = embers.parts.filter((p) => p.life > 0 && p.y < E.full);
    for (const p of embers.parts) {
      if (p.style) {
        const st = EMBER_STYLES[p.style];
        // (a style taken off, or its pictures not in: its embers go)
        if (!emberSheets[p.style]?.own.naturalWidth) {
          p.life = 0;
          continue;
        }
        st.move(p, E);
        p.age++;
        p.life -= 1 / st.life;
        ctx.globalAlpha = Math.max(0, st.alpha(p));
        drawEmber(ctx, p.style, p, app.dataset.lnFlame, match);
        continue;
      }
      p.x += p.vx + Math.sin(p.life * 9) * 0.3 * scale;
      p.y += p.vy;
      p.life -= 0.012;
      ctx.globalAlpha = Math.max(0, p.life) * (p.smoke ? 0.4 : 1);
      const [hot, warm, dim] = embersOf(app.dataset.lnFlame);
      ctx.fillStyle = p.smoke
        ? dim
        : isRainbow(app.dataset.lnFlame)
          ? // Each ember its own colour, paler while it is hot (dimmer over black)
            `hsl(${p.hue} 95% ${(p.life > 0.6 ? 80 : p.life > 0.3 ? 64 : 46) - (black ? 14 : 0)}%)`
          : p.life > 0.6
            ? hot
            : p.life > 0.3
              ? warm
              : dim;
      ctx.beginPath();
      // Smoke spreads as it rises
      ctx.arc(p.x, p.y, p.smoke ? p.r * (1.8 - p.life) : p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    embers.raf = requestAnimationFrame(frame);
  };
  embers.start = () => {
    if (!embers.raf && !calm() && !document.hidden && (embers.level || embers.parts.length))
      embers.raf = requestAnimationFrame(frame);
  };
  embers.start();
}

/** A short flare after a stoke: brighter flames and a burst of embers. */
function flare() {
  const stage = $('ln-brazier');
  stage.classList.remove('is-flare');
  void stage.offsetWidth;
  stage.classList.add('is-flare');
  setTimeout(() => stage.classList.remove('is-flare'), 700);
  if (calm()) return;
  const canvas = $('ln-embers');
  if (!canvas.width) {
    canvas.width = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1));
    canvas.height = Math.round(canvas.clientHeight * (window.devicePixelRatio || 1));
  }
  const style = emberStyle();
  const E = { ...emberField(canvas, Boolean($('ln-app').dataset.lnEmbers)), t: 0 };
  if (style) {
    // A burst of the style's own embers (a third of its most at once)
    for (let i = 0; i < Math.ceil(EMBER_STYLES[style].max / 3); i++)
      embers.parts.push(bornEmber(style, E));
  } else {
    for (let i = 0; i < 24; i++) {
      embers.parts.push({
        x: E.left + E.wide * (0.4 + rnd() * 0.2),
        y: E.top + E.h * 0.5,
        vx: (rnd() - 0.5) * 2.4 * E.scale,
        vy: -(1.2 + rnd() * 2.2) * E.scale,
        life: 1,
        r: (1 + rnd() * 2) * E.scale,
      });
    }
  }
  embers.start?.();
}

// --- Start ---

function start() {
  document.querySelectorAll('.ln-lantern').forEach((btn) => {
    btn.innerHTML = lanternImg(Number(btn.dataset.col));
  });
  if (!stored('auth-session')) {
    gate('signed-out');
  } else {
    $('ln-status').textContent = t('loading');
    $('ln-status').hidden = false;
    check();
  }
  $('ln-sign-in').addEventListener('click', () => window.triggerDiscordLogin?.());
  // A notice's close button (owner, 2026-12-20: notices dismissable)
  $('ln-app').addEventListener('click', (e) => {
    const x = e.target.closest('.ln-dismiss');
    if (!x) return;
    const toast = x.closest('[role="status"]');
    // (what's closed isn't brought back by the next notice joining it)
    if (toast.id === 'ln-toast') state.toast = null;
    notice(toast, []);
  });
  // The game's rules and odds behind "Info ›" (remembered on this device)
  const info = $('ln-info');
  const showInfo = (open) => {
    info.setAttribute('aria-expanded', String(open));
    $('ln-hint').hidden = !open;
    $('ln-live').hidden = !open;
  };
  try {
    showInfo(localStorage.getItem('ln-info') === '1');
  } catch {
    // (no storage: closed)
  }
  info.addEventListener('click', () => {
    const open = info.getAttribute('aria-expanded') !== 'true';
    showInfo(open);
    try {
      localStorage.setItem('ln-info', open ? '1' : '0');
    } catch {
      // (not remembered)
    }
  });
  drawLive();
  drawAlerts();
  $('ln-alerts').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    btn.setAttribute('aria-expanded', String(btn.getAttribute('aria-expanded') !== 'true'));
    drawAlerts();
  });
  $('ln-alerts-box').addEventListener('change', toggleAlerts);
  for (const id of ['ln-quiet-box', 'ln-quiet-from', 'ln-quiet-to'])
    $(id).addEventListener('change', changeQuiet);
  $('ln-alert-drops-box').addEventListener('change', toggleDrops);
  $('ln-stoke').addEventListener('click', () => act('stoke'));
  // Its streams and the oil's stand still while they're off the screen
  if ('IntersectionObserver' in window)
    new IntersectionObserver(([seen]) =>
      $('ln-app').classList.toggle('is-fx-off', !seen.isIntersecting),
    ).observe($('ln-stoke'));
  // (a picture's error doesn't bubble: caught on the way down)
  $('ln-app').addEventListener(
    'error',
    (e) => e.target.tagName === 'IMG' && fromSite(e.target),
    true,
  );
  $('ln-brazier').addEventListener('click', () => act('stoke'));
  $('ln-drop').addEventListener('click', (e) => act('claim', { press: howPressed(e) }));
  document.addEventListener('pointerdown', notePointer, { capture: true, passive: true });
  $('ln-miles-claim').addEventListener('click', claimMile);
  // (before the brazier's own press: an imp may stand in front of it; the whole frame, as on
  // Classic they stand beside the stage)
  document.querySelector('.ln-frame').addEventListener('click', pressImp, true);
  document.querySelector('.ln-frame').addEventListener('click', pressDragon, true);
  document.querySelector('.ln-frame').addEventListener('click', pressCat, true);
  document.querySelector('.ln-frame').addEventListener('click', pressCracker, true);
  $('ln-signal').addEventListener('click', (e) => {
    const btn = e.target.closest('.ln-ev-btn');
    if (btn) helpEvent(btn);
  });
  $('ln-event-acts').addEventListener('click', (e) => {
    // A chest's dial set: marked in place (no redraw, so the keyboard stays where it is)
    const dial = e.target.closest('.ln-dial-btn');
    if (dial) {
      const [i, k] = dial.dataset.spot.split('-').map(Number);
      chestPicked.picks[i] = k;
      for (const x of dial.parentElement.children)
        x.setAttribute('aria-pressed', x === dial ? 'true' : 'false');
      const go = $('ln-event-acts').querySelector('[data-ev="chest"]');
      if (go) go.disabled = !chestPicked.picks.every((x) => x !== null && x !== undefined);
      return;
    }
    const btn = e.target.closest('.ln-ev-btn');
    if (btn && !btn.disabled) helpEvent(btn);
  });
  document.querySelectorAll('[data-test="oil"]').forEach((btn) => {
    btn.textContent = t('test_oil', { n: btn.dataset.value });
  });
  $('ln-test').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-test]');
    if (btn) test(btn);
  });
  state.sort = stored(SORT_KEY) === 'rarity' ? 'rarity' : 'type';
  // (a device left on the Trader while it had a tab of its own opens on it still)
  const onTrader = stored(TAB_KEY) === 'trader';
  // (a device that last had the Fire tab open: its things are on Profile now)
  const lastTab = stored(TAB_KEY) === 'fire' ? 'me' : stored(TAB_KEY);
  state.tab = onTrader ? 'shop' : TABS.includes(lastTab) ? lastTab : 'album';
  state.shop = (stored(SHOP_KEY) || (onTrader && 'trader')) === 'trader' ? 'trader' : 'shop';
  drawTabs();
  const tabs = document.querySelector('.ln-tabs');
  tabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.ln-tab');
    if (tab) setTab(tab.dataset.tab);
  });
  for (const id of ['ln-board-stats', 'ln-board-ranges'])
    $(id).addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      Object.assign(state.board, btn.dataset);
      loadBoard();
    });
  for (const id of ['ln-board', 'ln-found'])
    $(id).addEventListener('click', (e) => {
      const btn = e.target.closest('.ln-board-open');
      if (!btn) return;
      if (btn.dataset.key) openAlbum(btn.dataset.key, { found: id === 'ln-found' });
      else setTab('album', { focus: true });
    });
  $('ln-find').addEventListener('focus', loadPlayers);
  $('ln-find').addEventListener('input', () => {
    loadPlayers();
    drawFound();
  });
  $('ln-other-pick').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    other.fresh = Boolean(btn.dataset.fresh);
    drawOther();
  });
  // A press beside it closes it, as the sticker's view
  $('ln-other').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });
  $('ln-sides').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-side]');
    if (btn) setSide(btn.dataset.side);
  });
  // The arrow keys, Home and End move between the tabs (the tabs pattern)
  tabs.addEventListener('keydown', (e) => {
    const shownTabs = TABS.filter((id) => !$(`ln-tab-${id}`).hidden);
    const at = shownTabs.indexOf(state.tab);
    const to = {
      ArrowRight: shownTabs[(at + 1) % shownTabs.length],
      ArrowLeft: shownTabs[(at - 1 + shownTabs.length) % shownTabs.length],
      Home: shownTabs[0],
      End: shownTabs[shownTabs.length - 1],
    }[e.key];
    if (!to) return;
    e.preventDefault();
    setTab(to, { focus: true });
  });
  $('ln-book-sides').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-book]');
    if (btn) setBook(btn.dataset.book);
  });
  $('ln-stamps').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-stamp]');
    if (btn) inspectStamp(btn.dataset.stamp);
  });
  // Phones: Duplicates, Owned and the part menu open from one Filter button (owner,
  // 2027-01-01); on wider screens they are in the row as before (77-lantern.css)
  $('ln-filter-btn').addEventListener('click', () => {
    state.filterOpen = !state.filterOpen;
    holdTabs(drawFilterBtn);
  });
  setupStyleFolds();
  $('ln-dupes').addEventListener('click', () => setDupes(!state.dupes));
  $('ln-owned').addEventListener('click', () => {
    state.owned = !state.owned;
    if (state.data) drawAlbum();
  });
  $('ln-stamp-year').addEventListener('change', (e) => {
    state.stampYear = e.target.value;
    drawStamps();
  });
  $('ln-cat').addEventListener('change', (e) => {
    state.cat = e.target.value;
    if (state.data) drawAlbum();
  });
  $('ln-achieve').addEventListener('click', (e) => {
    const btn = e.target.closest('.ln-ach-shiny');
    if (btn && !btn.disabled) buyAchShiny(btn);
  });
  $('ln-theme').addEventListener('change', (e) => pickTheme(e.target));
  $('ln-rider').addEventListener('change', (e) => setRider(e.target));
  $('ln-wip').addEventListener('change', pickWip);
  $('ln-wip').addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.sign) {
      wip.sign = btn.dataset.sign;
      for (const x of $('ln-wip-signs').children) x.setAttribute('aria-pressed', String(x === btn));
      pickWip();
    } else if (btn.dataset.down) setSign(btn, btn.dataset.down.split(' '), '', btn.dataset.name);
    else if (btn.id === 'ln-wip-hang') {
      const looks = wipLooks();
      setSign(btn, looks, wip.sign, lookParts(looks[0]).name);
    }
  });
  $('ln-pool').addEventListener('change', (e) => e.target.dataset.pool && setPool(e.target));
  // The Stewards' card: as this device left it
  $('ln-steward').open = stored(STEWARD_KEY) === '1';
  $('ln-steward').addEventListener('toggle', () => {
    drawRider();
    try {
      localStorage.setItem(STEWARD_KEY, $('ln-steward').open ? '1' : '0');
    } catch {
      // (not remembered)
    }
  });
  $('ln-shape').addEventListener('change', pickShape);
  for (const id of ['ln-shape-colour', 'ln-shape-dark', 'ln-shape-star'])
    $(id).addEventListener('change', pickShape);
  // (the strength is the preview's: a real stoke's follows the oil)
  $('ln-shape-state').addEventListener('change', drawShape);
  $('ln-shape-live').addEventListener('change', () => {
    drawShape();
    saveTrial();
  });
  // (a page the browser brought back may have kept its choices; the switch is the server's)
  $('ln-shape-live').checked = false;
  pickShape();
  document.querySelector('.ln-sort').addEventListener('click', (e) => {
    const btn = e.target.closest('.ln-sort-btn');
    if (btn) setSort(btn.dataset.sort);
  });
  try {
    const open = JSON.parse(stored(FOLD_KEY) || 'null');
    if (Array.isArray(open)) state.open = new Set(open);
  } catch {
    // (not a list: as on a first visit)
  }
  stacked.addEventListener('change', () => state.data && drawFolds());
  document.querySelector('.ln-journal').addEventListener('click', (e) => {
    const fold = e.target.closest('.ln-fold');
    if (fold) return toggleFold(fold.closest('[data-part]').dataset.part);
    const btn = e.target.closest('.ln-slot-btn');
    if (btn && !btn.disabled && btn.dataset.id) inspect(btn.dataset.id);
    else if (btn?.dataset.ach) inspectAch(btn.dataset.ach);
  });
  $('ln-inspect').addEventListener('close', () => (viewing = ''));
  $('ln-inspect').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) return e.currentTarget.close();
    const btn = e.target.closest('.ln-reroll-btn');
    if (btn && !btn.disabled) doReroll(btn);
    const burnBtn = e.target.closest('.ln-burn-btn');
    if (burnBtn && !burnBtn.disabled) doBurn(burnBtn);
    const mergeBtn = e.target.closest('.ln-merge-btn');
    if (mergeBtn && !mergeBtn.disabled) doMerge(mergeBtn);
    const altBtn = e.target.closest('.ln-alt-btn');
    if (altBtn && !altBtn.disabled) doUnlockAlt(altBtn);
    const showBtn = e.target.closest('.ln-alt-show');
    if (showBtn && !showBtn.disabled) doShowAlt(showBtn);
  });
  $('ln-panels').addEventListener('click', (e) => {
    const g = e.target.closest('.ln-give');
    if (g && !g.disabled) return give(g);
    const sw = e.target.closest('.ln-swatch');
    if (sw) {
      if (sw.dataset.pick === 'ember') {
        picked.ember = sw.dataset.key;
        return drawEmberStyles();
      }
      // (another shape: in the colour it burns in for them)
      if (sw.dataset.pick === 'shape') picked.flame = null;
      if (sw.dataset.pick === 'dark') picked.dark = !picked.dark;
      else if (sw.dataset.pick === 'star') picked.star = !picked.star;
      else picked[sw.dataset.pick] = sw.dataset.key;
      if (sw.dataset.pick !== 'look') drawFlames();
      return drawLooks();
    }
    const ch = e.target.closest('.ln-char');
    if (ch && !ch.disabled) return useVillager(ch);
    const eb = e.target.closest('.ln-ember-btn');
    if (eb && !eb.disabled) return useEmber(eb);
    const sm = e.target.closest('.ln-star-match');
    if (sm) return sm.disabled ? undefined : toggleStarMatch();
    const em = e.target.closest('.ln-ember-match');
    if (em && !em.disabled) return toggleEmberMatch();
    const lb = e.target.closest('.ln-look-btn');
    if (lb && !lb.disabled) return useLook(lb);
    const sb = e.target.closest('.ln-shape-btn');
    if (sb && !sb.disabled) return useShape(sb);
    const fb = e.target.closest('.ln-flame-btn');
    if (fb && !fb.disabled) return useFlame(fb);
    const gg = e.target.closest('.ln-goal-give');
    if (gg && !gg.disabled) return giveGoal(gg);
    const w = e.target.closest('.ln-wear');
    if (w && !w.disabled) return wear(w);
    const b = e.target.closest('.ln-buy');
    if (b && !b.disabled) buy(b);
  });
  $('ln-practise').addEventListener('click', practise);
  $('ln-prac-leave').addEventListener('click', () => leavePractice());
  $('ln-prac-back').addEventListener('click', () => leavePractice());
  $('ln-prac-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-prac]');
    if (btn) startPractice(btn.dataset.prac);
  });
  $('ln-round').addEventListener('click', (e) => {
    const btn = e.target.closest('.ln-lantern');
    if (btn) catchAt(Number(btn.dataset.col));
  });
  // 1–5 press the lanterns while a round runs (not while typing or in a dialog)
  document.addEventListener('keydown', (e) => {
    const rd = state.round;
    if (!rd || rd.over || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest?.('input, select, textarea, dialog')) return;
    const col = Number(e.key) - 1;
    if (Number.isInteger(col) && col >= 0 && col < COLS) {
      e.preventDefault();
      catchAt(col);
    }
  });
  document.addEventListener('visibilitychange', retryStore);
  window.addEventListener('online', retryStore);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(state.roundTimer);
      // Still told of events and rounds for a while (the tab's title flashes), then let go
      clearTimeout(push.away);
      push.away = setTimeout(stopPush, AWAY_PUSH_MS);
      return clearTimeout(state.timer);
    }
    clearTimeout(push.away);
    calmAlerts();
    watchUnseen();
    state.input = Date.now();
    check();
    // A round under way is asked for again (without Ably: its 2-second asking stopped while
    // the tab was hidden, and the check above doesn't start it for a round already shown)
    if (state.round && !state.round.over) pollRound();
    embers.start?.();
  });
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'])
    document.addEventListener(type, present, { passive: true });
  setInterval(() => !document.hidden && tick(), 1000);
  runEmbers();
  // Discord's small window and pop-up: only the fire, the oil and Stoke (js/lantern-small.js)
  if (document.documentElement.classList.contains('in-discord'))
    import('/js/lantern-small.js')
      .then((small) => small.start())
      .catch((err) => console.warn('Small view:', err));
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
