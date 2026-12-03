(function () {
  // Seasons (_css/style/99-seasonal.css). Each season has its dates and, if it has one, the
  // theme it switches visitors to. The season's art (html[data-season~="…"]) shows whatever the
  // theme; a theme marked `onlyInSeason` is offered in the theme switcher only while its season
  // runs. Everything is worked out on the device from the date: no network.
  //
  // On a visitor's first visit in a season, the theme they had is saved and the season's theme
  // switched on. When the season ends it is put back, unless they chose a theme themselves in
  // the meantime (js/main.js clears the record when the theme switcher is used). A visitor
  // still on a season-only theme after its season (picked by hand) goes back to the last
  // everyday theme they used, or the default.
  // Opt-out: Appearance, "Seasonal themes" (localStorage 'seasonal-off'): no art, no switch,
  // and a theme switched by a season is put back straight away.
  const md = (m, d) => m * 100 + d; // month (1-12) and day as one comparable number
  // Lunar New Year (the first day; the season runs from the day before to a week after)
  const LUNAR = { 2027: '02-06', 2028: '01-26', 2029: '02-13', 2030: '02-03', 2031: '01-23', 2032: '02-11', 2033: '01-31', 2034: '02-19', 2035: '02-08' };
  // Western Easter Sunday (anonymous Gregorian algorithm)
  const easter = (y) => {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  };
  const around = (centre, before, after) => [new Date(+centre - before * 864e5), new Date(+centre + after * 864e5)];
  const SEASONS = [
    // id, theme it switches to, whether that theme exists only in season, the fills and
    // colourings the switches' "Seasonal" choice offers (the first of each is its default;
    // _css/style/86-switch-fx.css and 87-seasonal-fills.css), and its dates:
    // fixed [from, to] as month*100+day (may cross the new year), or range(year) → [start, end]
    { id: 'christmas', theme: 'frost', fills: ['xmas-crystal', 'xmas-flurry', 'fairy-lights', 'snowdrift', 'baubles', 'presents', 'stars', 'candy'], colours: ['frost-blue', 'season-holly', 'season-candy', 'lantern'], from: md(12, 1), to: md(1, 5) },
    { id: 'newyear', fills: ['fireworks', 'confetti', 'ny-bubbles', 'glitter', 'streamers'], colours: ['season-newyear', 'season-midnight', 'silver'], from: md(12, 31), to: md(1, 1) },
    { id: 'halloween', theme: 'halloween', onlyInSeason: true, fills: ['smoke-flow', 'bats', 'pumpkins', 'webs', 'ember-swirl'], colours: ['season-halloween', 'toxic', 'void', 'ember'], from: md(10, 24), to: md(11, 1) },
    // Server anniversary: dates to come (owner). Set from/to (e.g. md(6, 14), md(6, 16)) to switch it on.
    { id: 'anniversary', fills: ['sweep', 'fireworks', 'spores', 'stars'], colours: ['lantern', 'season-newyear', 'silver'], from: null, to: null },
    { id: 'lunar', fills: ['lanterns', 'hanging-lanterns', 'firecrackers', 'red-envelopes', 'gold-coins', 'plum-blossom', 'dragon-dance', 'fireworks'], colours: ['season-lunar', 'season-jade', 'lantern'], range: (y) => (LUNAR[y] ? around(new Date(`${y}-${LUNAR[y]}T00:00:00`), 1, 7) : null) },
    { id: 'easter', theme: 'easter', onlyInSeason: true, fills: ['waves', 'eggs', 'petals', 'bubbles'], colours: ['season-easter', 'season-spring', 'season-blossom'], range: (y) => around(easter(y), 2, 1) }, // Good Friday to Easter Monday
  ];
  const SEASON_THEMES = SEASONS.filter((s) => s.onlyInSeason).map((s) => s.theme);
  // Which occurrence of a season `now` falls in ('2026' for Christmas 2026-27), or null
  const occurrence = (s, now) => {
    const y = now.getFullYear();
    if (s.range) {
      const r = s.range(y);
      if (!r) return null;
      const day = new Date(y, now.getMonth(), now.getDate());
      return day >= new Date(r[0].getFullYear(), r[0].getMonth(), r[0].getDate()) &&
        day <= new Date(r[1].getFullYear(), r[1].getMonth(), r[1].getDate()) ? String(y) : null;
    }
    if (s.from == null) return null;
    const today = md(now.getMonth() + 1, now.getDate());
    if (s.from <= s.to) return today >= s.from && today <= s.to ? String(y) : null;
    if (today >= s.from) return String(y); // crosses the new year: December part
    return today <= s.to ? String(y - 1) : null; // January part belongs to last year's season
  };
  // Steward preview (Appearance, Stewards only): sessionStorage 'season-preview' holds a season
  // id. This tab then shows that season's art, and its theme until the lantern is used
  // ('season-preview-theme'), whatever the date and the opt-out, and nothing is saved, switched
  // or put back: the visitor records above are left alone. It ends with the tab or with Stop.
  const previewing = () => {
    try {
      const id = sessionStorage.getItem('season-preview');
      return SEASONS.find((s) => s.id === id) || null;
    } catch (e) {
      return null;
    }
  };
  window.siteSeasonList = SEASONS.map((s) => s.id);

  // Run before the page draws, and again when the visitor flips "Seasonal themes" (Appearance)
  window.applySeasons = function () {
    const pv = previewing();
    if (pv) {
      let useTheme = false;
      try {
        useTheme = sessionStorage.getItem('season-preview-theme') === '1';
      } catch (e) {}
      window.siteSeasons = {
        active: [pv.id],
        themes: pv.onlyInSeason ? [pv.theme] : [],
        seasonThemes: SEASON_THEMES,
        preview: pv.id,
        previewTheme: useTheme ? pv.theme || null : null,
      };
      document.documentElement.setAttribute('data-season', pv.id);
      return;
    }
    try {
      const store = localStorage;
      const now = new Date();
      const off = store.getItem('seasonal-off') === '1';
      const active = off ? [] : SEASONS.map((s) => ({ s, occ: occurrence(s, now) })).filter((x) => x.occ);
      window.siteSeasons = {
        active: active.map((x) => x.s.id),
        themes: active.filter((x) => x.s.onlyInSeason).map((x) => x.s.theme), // offered in the switcher now
        seasonThemes: SEASON_THEMES, // every theme that exists only in season
      };
      if (active.length) document.documentElement.setAttribute('data-season', window.siteSeasons.active.join(' '));
      else document.documentElement.removeAttribute('data-season');

      // Visitors switched to Frost by the earlier Christmas greeting (before 2026-12-04) had their
      // theme overwritten with nothing saved: treat them as switched from the default.
      const oldPromo = Object.keys(store).find((k) => /^site-theme-frost-xmas-\d{4}$/.test(k));
      if (oldPromo) {
        const yr = oldPromo.slice(-4);
        store.setItem(`season-seen-christmas-${yr}`, '1');
        if (store.getItem('site-theme') === 'frost' && !store.getItem('season-switched')) {
          store.setItem('season-switched', JSON.stringify({ season: 'christmas', occ: yr, from: 'default' }));
        }
        store.removeItem(oldPromo);
      }

      // A season that switched the theme has ended (or seasons were turned off): put it back
      const switched = JSON.parse(store.getItem('season-switched') || 'null');
      if (switched && !active.some((x) => x.s.id === switched.season && x.occ === switched.occ)) {
        const season = SEASONS.find((s) => s.id === switched.season);
        if (season && store.getItem('site-theme') === season.theme) {
          const back = switched.from && !SEASON_THEMES.includes(switched.from) ? switched.from : 'default';
          store.setItem('site-theme', back);
        }
        store.removeItem('season-switched');
      }

      // First visit in a season with a theme: save the visitor's theme and switch
      for (const { s, occ } of active) {
        const seen = `season-seen-${s.id}-${occ}`;
        if (!s.theme || store.getItem(seen)) continue;
        store.setItem(seen, '1');
        const current = store.getItem('site-theme') || 'default';
        if (current === s.theme) continue;
        store.setItem('season-switched', JSON.stringify({ season: s.id, occ, from: current }));
        store.setItem('site-theme', s.theme);
        break; // one season's theme at a time
      }

      // A season-only theme whose season isn't running (picked by hand, or seasons turned off)
      const theme = store.getItem('site-theme');
      if (SEASON_THEMES.includes(theme) && !window.siteSeasons.themes.includes(theme)) {
        store.setItem('site-theme', store.getItem('site-theme-everyday') || 'default');
      }
    } catch (e) {
      window.siteSeasons = window.siteSeasons || { active: [], themes: [], seasonThemes: SEASON_THEMES };
    }
  };
  window.applySeasons();

  const savedTheme = window.siteSeasons.previewTheme || localStorage.getItem('site-theme') || 'default';

  // Keeps the CSS theme state snappy
  if (savedTheme !== 'default') {
    document.documentElement.setAttribute('data-theme', savedTheme);
  }

  // The switches' fill (_css/style/86-switch-fx.css), chosen on the User Dashboard:
  // set before the page draws, so a switch doesn't change look after it appears. Default:
  // still with the gradient colouring. Supports 'linked' or 'individual' element scopes,
  // and 'random' rolling on each load and Turbo navigation.
  const RANDOM_FX = [
    'bubbles', 'settle', 'waves', 'tide', 'calm', 'ripple', 'deep', 'caustic', 'sweep',
    'heartbeat', 'filament', 'arc',
    'flame-flow', 'smoke-flow', 'ember-swirl',
    'flurry', 'blizzard', 'crystal', 'drift',
    'radar', 'spores', 'static', 'molten', 'ashfall'
  ];
  const RANDOM_PAINTS = [
    'grad', 'light', 'dark', 'white',
    'blue', 'blood', 'ember', 'smoke', 'frost-blue', 'silver',
    'toxic', 'lantern', 'phosphor', 'void'
  ];
  const SLOTS = ['toggle', 'primary', 'nav', 'pill'];
  const pickRandom = (pool, prev) => {
    const list = pool.length > 1 && prev ? pool.filter((x) => x !== prev) : pool;
    return list[Math.floor(Math.random() * list.length)];
  };
  // "Seasonal" (Appearance), for the fill and the colouring separately. The season is the one
  // running (the latest listed when two overlap, so New Year's Eve over Christmas), or a
  // Steward's preview. Values: 'seasonal' (the season's first option), 'seasonal:<option>'
  // (that option while its season runs, else the season's first), 'seasonal-random' (one of
  // the season's options, rolled like Random). Out of season, or with seasons turned off, it
  // is the plain look: still, with the theme's own gradient.
  const currentSeason = () => {
    const active = (window.siteSeasons && window.siteSeasons.active) || [];
    return SEASONS.find((s) => s.id === active[active.length - 1] && s.fills) || null;
  };
  window.seasonalOptions = function () {
    const season = currentSeason();
    return season ? { season: season.id, fx: season.fills, paint: season.colours } : { season: null, fx: [], paint: [] };
  };
  window.seasonalLook = function () {
    const o = window.seasonalOptions();
    return { fx: o.fx[0] || 'still', paint: o.paint[0] || 'grad' };
  };
  const isRandom = (v) => v === 'random' || v === 'seasonal-random';
  const resolveSeasonal = (val, kind, rollKey, rootAttr) => {
    const list = window.seasonalOptions()[kind];
    if (!list.length) return kind === 'fx' ? 'still' : 'grad';
    if (val === 'seasonal-random') {
      const prev = (rootAttr && document.documentElement.getAttribute(rootAttr)) || sessionStorage.getItem(rollKey);
      const rolled = pickRandom(list, list.includes(prev) ? prev : null);
      sessionStorage.setItem(rollKey, rolled);
      return rolled;
    }
    const pick = val.startsWith('seasonal:') ? val.slice(9) : '';
    return list.includes(pick) ? pick : list[0];
  };
  const resolveChoice = (raw, fallback, pool, rollKey, rootAttr) => {
    const val = raw || fallback;
    if (/^seasonal($|:|-random$)/.test(val)) return resolveSeasonal(val, pool === RANDOM_FX ? 'fx' : 'paint', rollKey, rootAttr);
    if (val !== 'random') return val;
    const prev = (rootAttr && document.documentElement.getAttribute(rootAttr)) || sessionStorage.getItem(rollKey);
    const rolled = pickRandom(pool, prev);
    sessionStorage.setItem(rollKey, rolled);
    return rolled;
  };
  const SITE_DEF_KEY = 'site-appearance-default';
  window.getSiteAppearanceDefault = function () {
    const fallback = {
      scope: 'linked',
      fx: 'still',
      paint: 'grad',
      slots: {
        toggle: { fx: 'still', paint: 'grad' },
        primary: { fx: 'still', paint: 'grad' },
        nav: { fx: 'still', paint: 'grad' },
        pill: { fx: 'still', paint: 'grad' },
      },
    };
    try {
      const raw = localStorage.getItem(SITE_DEF_KEY);
      if (!raw) return fallback;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return fallback;
      const scope = d.scope === 'individual' ? 'individual' : 'linked';
      const fx = typeof d.fx === 'string' && d.fx ? d.fx : 'still';
      const paint = typeof d.paint === 'string' && d.paint ? d.paint : 'grad';
      const slots = {};
      for (const s of SLOTS) {
        const sp = d.slots && d.slots[s] ? d.slots[s] : {};
        slots[s] = {
          fx: typeof sp.fx === 'string' && sp.fx ? sp.fx : fx,
          paint: typeof sp.paint === 'string' && sp.paint ? sp.paint : paint,
        };
      }
      return { scope, fx, paint, slots };
    } catch (e) {
      return fallback;
    }
  };

  window.applySwitchPrefs = function () {
    const root = document.documentElement;
    try {
      const siteDef = window.getSiteAppearanceDefault();
      const hasUserScope = localStorage.getItem('switch-scope') !== null;
      const hasUserFx = localStorage.getItem('switch-fx') !== null;
      const hasUserPaint = localStorage.getItem('switch-paint') !== null;
      const rawScope = hasUserScope ? localStorage.getItem('switch-scope') : siteDef.scope;
      const scope = rawScope === 'individual' ? 'individual' : 'linked';
      const rawFx = hasUserFx ? localStorage.getItem('switch-fx') : siteDef.fx;
      const rawPaint = hasUserPaint ? localStorage.getItem('switch-paint') : siteDef.paint;
      const fx = resolveChoice(rawFx, 'still', RANDOM_FX, 'switch-fx-roll', 'data-switch-fx');
      const paint = resolveChoice(rawPaint, 'grad', RANDOM_PAINTS, 'switch-paint-roll', 'data-switch-paint');
      root.setAttribute('data-switch-scope', scope);
      root.setAttribute('data-switch-fx', fx);
      root.setAttribute('data-switch-paint', paint);
      const rolls = { scope, fx, paint, slots: {} };
      for (const s of SLOTS) {
        if (scope === 'individual') {
          const defSlot = (siteDef.slots && siteDef.slots[s]) || { fx, paint };
          const rawSFx = localStorage.getItem(`switch-fx-${s}`) || (hasUserFx ? fx : defSlot.fx);
          const rawSPaint = localStorage.getItem(`switch-paint-${s}`) || (hasUserPaint ? paint : defSlot.paint);
          const sFx = resolveChoice(rawSFx, fx, RANDOM_FX, `switch-fx-${s}-roll`, `data-fx-${s}`);
          const sPaint = resolveChoice(rawSPaint, paint, RANDOM_PAINTS, `switch-paint-${s}-roll`, `data-paint-${s}`);
          root.setAttribute(`data-fx-${s}`, sFx);
          root.setAttribute(`data-paint-${s}`, sPaint);
          rolls.slots[s] = { fx: sFx, paint: sPaint };
        } else {
          root.removeAttribute(`data-fx-${s}`);
          root.removeAttribute(`data-paint-${s}`);
          rolls.slots[s] = { fx, paint };
        }
      }
      return rolls;
    } catch (e) {
      root.setAttribute('data-switch-scope', 'linked');
      root.setAttribute('data-switch-fx', 'still');
      root.setAttribute('data-switch-paint', 'grad');
      return { scope: 'linked', fx: 'still', paint: 'grad', slots: {} };
    }
  };
  window.applySwitchPrefs();

  // The Steward-set site default (/api/state?scope=appearance). The copy kept on this device
  // is used straight away, so nothing waits on the network; it's checked for a newer one at
  // most once per browser session, after the page has loaded, and not at all when this
  // visitor has chosen their own fill and colouring (the default can't change their look).
  // The answer comes from the CDN (5-minute cache), so visitors never read the Gist directly.
  // An older copy never replaces a newer one: a Steward who has just saved keeps theirs
  // even if the CDN still has the previous default for a few minutes.
  const CHECKED_KEY = 'site-appearance-checked';
  window.refreshSiteAppearanceDefault = function () {
    try {
      sessionStorage.setItem(CHECKED_KEY, '1');
    } catch (e) {}
    return fetch('/api/state?scope=appearance')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const next = data && data.appearance;
        if (!next) return null;
        let kept = null;
        try {
          kept = JSON.parse(localStorage.getItem(SITE_DEF_KEY) || 'null');
        } catch (e) {}
        if (kept && Number(kept.updatedAt) > Number(next.updatedAt)) return kept;
        const changed = JSON.stringify(kept) !== JSON.stringify(next);
        if (changed) {
          try {
            localStorage.setItem(SITE_DEF_KEY, JSON.stringify(next));
          } catch (e) {}
          window.applySwitchPrefs();
          window.dispatchEvent(new CustomEvent('site-appearance-default-updated', { detail: next }));
        }
        return next;
      })
      .catch(() => null);
  };
  try {
    const ownLook = localStorage.getItem('switch-fx') !== null && localStorage.getItem('switch-paint') !== null;
    if (!ownLook && !sessionStorage.getItem(CHECKED_KEY)) {
      // Not when a page (the User Dashboard) has checked in the meantime
      const check = () => !sessionStorage.getItem(CHECKED_KEY) && window.refreshSiteAppearanceDefault();
      const later = () => (window.requestIdleCallback ? requestIdleCallback(check, { timeout: 5000 }) : setTimeout(check, 1500));
      if (document.readyState === 'complete') later();
      else window.addEventListener('load', later, { once: true });
    }
  } catch (e) {}

  document.addEventListener('turbo:before-render', () => {
    try {
      const siteDef = window.getSiteAppearanceDefault();
      const rawFx = localStorage.getItem('switch-fx') || siteDef.fx;
      const rawPaint = localStorage.getItem('switch-paint') || siteDef.paint;
      const hasRandom =
        isRandom(rawFx) ||
        isRandom(rawPaint) ||
        SLOTS.some((s) => {
          const defSlot = (siteDef.slots && siteDef.slots[s]) || {};
          return (
            isRandom(localStorage.getItem(`switch-fx-${s}`) || defSlot.fx) ||
            isRandom(localStorage.getItem(`switch-paint-${s}`) || defSlot.paint)
          );
        });
      if (hasRandom) window.applySwitchPrefs();
    } catch (e) {}
  });

  // The warm-up as a switch turns on and the ember trail as it turns off
  // (_css/style/86-switch-fx.css): the switch is marked for 0.6s when it's flipped. Every
  // switch on every page, including ones added later.
  document.addEventListener('change', (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.getAttribute('role') !== 'switch') return;
    // A page that redraws its switches on a change (the chart editor's options) has already
    // replaced this one: mark its replacement, found by its id, instead
    const now = input.isConnected ? input : input.id && document.getElementById(input.id);
    const sw = now && now.closest('.site-switch');
    if (!sw) return;
    sw.classList.remove('fx-on', 'fx-off');
    void sw.offsetWidth; // so it plays again if flipped twice quickly
    sw.classList.add(input.checked ? 'fx-on' : 'fx-off');
    clearTimeout(sw._fxTimer);
    sw._fxTimer = setTimeout(() => sw.classList.remove('fx-on', 'fx-off'), 600);
  });

  // The phone's status bar (Android: the installed app's top bar; also the browser bar) takes
  // its colour from <meta name="theme-color">. (The navigation bar at the bottom does not: on
  // the owner's Android phone it keeps the installed app's manifest theme_color, whatever the
  // page sets, so a page can't change it while it runs. site.webmanifest has #1a1513 for
  // theme_color and background_color, the average of the three themes' footers as drawn
  // (#12160e, #221911, #1b1019): neutral between them, owner decision 2026-11-16. theme_color
  // was #22301c, Lantern's header green, which showed as a green bar in every theme.) It used to be a fixed dark brown whatever the
  // theme; now it is the colour of the header's top edge in the active theme. Turbo swaps the
  // page's <head> on every visit (bringing back the fixed colour), so it is set again after
  // each visit as well as on a theme change (js/main.js, applyTheme).
  const toHex = (cssColour) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = cssColour;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  window.syncThemeColour = function () {
    if (!document.body) return;
    // The header's top edge in this theme (--status-bar, measured: _css/style/05-…themes.css)
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:absolute;width:0;height:0;visibility:hidden;background-color:var(--status-bar)';
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    if (!colour || colour === 'rgba(0, 0, 0, 0)') return; // styles not loaded yet
    const hex = toHex(colour);
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      if (meta.content !== hex) meta.content = hex;
    }
  };
  for (const ev of ['DOMContentLoaded', 'load', 'turbo:render', 'turbo:load']) {
    (ev === 'load' ? window : document).addEventListener(ev, window.syncThemeColour);
  }
})();
