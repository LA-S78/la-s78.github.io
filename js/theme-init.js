(function () {
  // Text size (owner, 2026-12-23; the User Dashboard's Appearance): Large and Larger scale the
  // site's own text (its sizes are in rem), kept on this device. Pinch-zoom stays off (a
  // zoomed-in map or control can leave no way back out), so this is the help for low vision.
  // Set here, before the page draws. _css/style/10-app-shell.css has the sizes.
  window.setTextSize = function (size) {
    const v = size === 'large' || size === 'larger' ? size : '';
    try {
      if (v) localStorage.setItem('text-size', v);
      else localStorage.removeItem('text-size');
    } catch (e) {}
    if (v) document.documentElement.setAttribute('data-text-size', v);
    else document.documentElement.removeAttribute('data-text-size');
    return v;
  };
  try {
    const kept = localStorage.getItem('text-size');
    if (kept === 'large' || kept === 'larger') document.documentElement.setAttribute('data-text-size', kept);
  } catch (e) {
    // no storage: the usual size
  }

  // Inside the Discord Activity (js/activity.js; its pages come through *.discordsays.com):
  // html.in-discord hides what Discord does instead (the bottom bar, the language button), and
  // on phones html.in-discord-mobile keeps a band clear at the top for Discord's own buttons,
  // which float over the page. Set here, before the page draws.
  try {
    if (/\.discordsays\.com$/.test(location.hostname)) {
      const root = document.documentElement;
      root.classList.add('in-discord');
      let platform = new URLSearchParams(location.search).get('platform');
      if (platform) sessionStorage.setItem('activity-platform', platform);
      else platform = sessionStorage.getItem('activity-platform');
      if (platform === 'mobile') root.classList.add('in-discord-mobile');
    }
  } catch (e) {
    // no session storage: the band follows only the launch address
  }

  // Seasons (_css/style/99-seasonal.css). Each season has its dates, its own site themes and,
  // for some, a theme switch. The season's art (html[data-season~="…"]) shows whatever the
  // theme; the season's themes are offered (the theme picker's "Seasonal") only while it runs.
  // Everything is worked out on the device from the date: no network.
  //
  // On a visitor's first visit in a season that switches, their theme choice is put on
  // "Seasonal" (the season's first theme) and what they had is saved. When the season ends it
  // comes back, unless they chose a theme themselves in the meantime (js/main.js and the
  // Appearance page clear the record when a theme is chosen).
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
    // id; theme: set when the season switches visitors' theme on their first visit in it (they
    // are put on "Seasonal", which starts at its first theme); themes: the site themes the
    // theme picker's "Seasonal" choice offers (_css/style/05-base-variables-themes.css); the
    // fills and colourings the switches' "Seasonal" choice offers (the first of each is its
    // default; _css/style/86-switch-fx.css and _css/seasonal-fills/), and its dates:
    // fixed [from, to] as month*100+day (may cross the new year), or range(year) → [start, end]
    { id: 'christmas', theme: 'frost', themes: ['frost', 'holly', 'candy'], fills: ['xmas-crystal', 'xmas-flurry', 'fairy-lights', 'snowdrift', 'baubles', 'presents', 'stars', 'candy'], colours: ['frost-blue', 'season-holly', 'season-candy', 'lantern'], from: md(12, 1), to: md(1, 5) },
    { id: 'newyear', themes: ['champagne', 'midnight', 'silver'], fills: ['fireworks', 'confetti', 'ny-bubbles', 'glitter', 'streamers'], colours: ['season-newyear', 'season-midnight', 'silver'], from: md(12, 31), to: md(1, 1) },
    { id: 'halloween', theme: 'halloween', themes: ['halloween', 'toxic', 'void'], fills: ['smoke-flow', 'bats', 'pumpkins', 'webs', 'ember-swirl'], colours: ['season-halloween', 'toxic', 'void', 'ember'], from: md(10, 24), to: md(11, 1) },
    // Server anniversary: dates to come (owner). Set from/to (e.g. md(6, 14), md(6, 16)) to switch it on.
    { id: 'anniversary', fills: ['sweep', 'fireworks', 'spores', 'stars'], colours: ['lantern', 'season-newyear', 'silver'], from: null, to: null },
    { id: 'lunar', themes: ['lunar', 'jade', 'lantern'], fills: ['lanterns', 'hanging-lanterns', 'firecrackers', 'red-envelopes', 'gold-coins', 'plum-blossom', 'dragon-dance', 'fireworks'], colours: ['season-lunar', 'season-jade', 'lantern'], range: (y) => (LUNAR[y] ? around(new Date(`${y}-${LUNAR[y]}T00:00:00`), 1, 7) : null) },
    { id: 'easter', theme: 'easter', themes: ['easter', 'spring', 'blossom'], fills: ['waves', 'eggs', 'petals', 'bubbles'], colours: ['season-easter', 'season-spring', 'season-blossom'], range: (y) => around(easter(y), 2, 1) }, // Good Friday to Easter Monday
  ];
  // The everyday themes (the theme picker without "Seasonal"; js/main.js has their colours), and
  // every theme that exists only in season
  const EVERYDAY_THEMES = ['default', 'sanctuary', 'miasma', 'frost'];
  const SEASON_THEMES = [...new Set(SEASONS.flatMap((s) => s.themes || []))].filter((t) => !EVERYDAY_THEMES.includes(t));
  window.siteEverydayThemes = EVERYDAY_THEMES;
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
        themes: pv.themes || [],
        seasonThemes: SEASON_THEMES,
        preview: pv.id,
        previewTheme: useTheme ? (pv.themes || [])[0] || null : null,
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
        // the running season's themes (the latest listed with themes, so New Year over Christmas)
        themes: (active.filter((x) => x.s.themes).pop() || { s: {} }).s.themes || [],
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
        if ('mode' in switched) {
          // switched to "Seasonal" (since 2026-12-03): the visitor's own choice comes back
          if (store.getItem('theme-mode') === 'seasonal') {
            if (switched.mode) store.setItem('theme-mode', switched.mode);
            else store.removeItem('theme-mode');
          }
        } else if (season && store.getItem('site-theme') === season.theme) {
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
        const mode = store.getItem('theme-mode') || '';
        if (mode.startsWith('seasonal')) continue; // already seasonal
        if (mode.startsWith('custom')) continue; // their own palette stays (owner, 2026-12-03)
        store.setItem('season-switched', JSON.stringify({ season: s.id, occ, mode }));
        store.setItem('theme-mode', 'seasonal');
        store.removeItem('theme-seasonal'); // starts at the season's first theme
        break; // one season's theme at a time
      }

      // A season-only theme kept as the everyday theme (picked with the lantern before
      // 2026-12-03) whose season isn't running
      const theme = store.getItem('site-theme');
      if (SEASON_THEMES.includes(theme) && !window.siteSeasons.themes.includes(theme)) {
        store.setItem('site-theme', store.getItem('site-theme-everyday') || 'default');
      }
    } catch (e) {
      window.siteSeasons = window.siteSeasons || { active: [], themes: [], seasonThemes: SEASON_THEMES };
    }
  };
  window.applySeasons();

  // The theme (Appearance, Theme): an everyday theme ('site-theme'), or with 'theme-mode' set:
  // 'seasonal' (the running season's theme 'theme-seasonal', else its first; out of season the
  // everyday theme) or 'custom' (one of the visitor's own palettes, 'theme-custom'; with none
  // saved, the everyday theme). Custom and Seasonal don't go together. The Random modes went
  // (owner, 2026-12-04): one saved before reads as the same choice without Random.
  window.themeChoice = function () {
    const get = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
    const mode = get('theme-mode').replace(/^random$/, '').replace(/-random$/, '');
    const modes = ['seasonal', 'custom'];
    return { mode: modes.includes(mode) ? mode : '', plain: get('site-theme') || 'default', seasonal: get('theme-seasonal'), custom: get('theme-custom') };
  };
  // The visitor's own palettes as themes ('custom-c1' ...), their rules written now
  const customThemes = () => (window.SitePalette ? window.SitePalette.customList().map((p) => `custom-${p.id}`) : []);
  window.SitePalette?.applyCustom();
  window.resolveTheme = function () {
    // The palette editor shows the palette being made on the whole page (portal/user.html)
    if (window.themePreview) return window.themePreview;
    const seasons = window.siteSeasons || {};
    if (seasons.previewTheme) return seasons.previewTheme;
    const c = window.themeChoice();
    const list = seasons.themes || [];
    const mine = customThemes();
    if (c.mode === 'custom' && mine.length) return mine.includes(`custom-${c.custom}`) ? `custom-${c.custom}` : mine[0];
    if (c.mode === 'seasonal' && list.length) return list.includes(c.seasonal) ? c.seasonal : list[0];
    return EVERYDAY_THEMES.includes(c.plain) || list.includes(c.plain) ? c.plain : 'default';
  };
  const savedTheme = window.resolveTheme();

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
    'light', 'dark', 'white', 'plague', 'sanctuary', 'miasma',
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
    return { fx: o.fx[0] || 'still', paint: o.paint[0] || 'match' };
  };
  const isRandom = (v) => v === 'random' || v === 'seasonal-random';
  const resolveSeasonal = (val, kind, rollKey, rootAttr) => {
    const list = window.seasonalOptions()[kind];
    if (!list.length) return kind === 'fx' ? 'still' : 'match';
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
    let val = raw || fallback;
    // Gradient became "Match page" (the page theme's own colouring, 2026-12-04)
    if (val === 'grad') val = 'match';
    // The colour lost its Random (owner, 2026-12-04): a Random colour saved before is Match
    // page, the season's or a palette of the visitor's without the roll
    if (pool === RANDOM_PAINTS && /(^|-)random$/.test(val)) val = val === 'seasonal-random' ? 'seasonal' : val === 'custom-random' ? 'custom-first' : 'match';
    // and so did the fill's: a Random fill is Still, a seasonal Random one the season's first
    if (pool === RANDOM_FX && (val === 'random' || val === 'seasonal-random')) val = val === 'random' ? 'still' : 'seasonal';
    // one of the visitor's own palettes as the colouring ('custom-c1'), if it's still saved;
    // 'custom-random' rolls one of them (none saved: Match page)
    const mine = window.SitePalette ? window.SitePalette.customList().map((p) => `custom-${p.id}`) : [];
    if (/^custom-c\d$/.test(val) && !mine.includes(val)) val = fallback === val || !fallback ? 'match' : fallback;
    if (val === 'custom-first') return mine[0] || 'match';
    if (val === 'custom-random') {
      if (!mine.length) return 'match';
      const prev = (rootAttr && document.documentElement.getAttribute(rootAttr)) || sessionStorage.getItem(rollKey);
      const rolled = pickRandom(mine, mine.includes(prev) ? prev : null);
      sessionStorage.setItem(rollKey, rolled);
      return rolled;
    }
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
      paint: 'match',
      slots: {
        toggle: { fx: 'still', paint: 'match' },
        primary: { fx: 'still', paint: 'match' },
        nav: { fx: 'still', paint: 'match' },
        pill: { fx: 'still', paint: 'match' },
      },
    };
    try {
      const raw = localStorage.getItem(SITE_DEF_KEY);
      if (!raw) return fallback;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return fallback;
      const scope = d.scope === 'individual' ? 'individual' : 'linked';
      const fx = typeof d.fx === 'string' && d.fx ? d.fx : 'still';
      const paint = typeof d.paint === 'string' && d.paint ? d.paint : 'match';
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

  // Two parts of the fills' styles are their own files, half the styles' weight between
  // them, and most visitors wear neither (2026-12-23): the seasonal fills
  // (/css/seasonal-fills.css) and the heavy ones (/css/switch-fx-heavy.css). Each page has a
  // <link> for each that isn't a stylesheet until one of its fills is shown: then it's made
  // one, here, before the page draws (a parser-made link in the head holds the first paint).
  // The lists name every fill in each file (_scripts/check_build.rb checks them).
  // prettier-ignore
  const SEASONAL_FILLS = ['presents', 'stars', 'candy', 'fairy-lights', 'snowdrift', 'baubles', 'confetti', 'glitter', 'streamers', 'bats', 'pumpkins', 'webs', 'eggs', 'petals', 'xmas-crystal', 'xmas-flurry', 'ny-bubbles', 'fireworks', 'lanterns', 'hanging-lanterns', 'firecrackers', 'dragon-dance', 'red-envelopes', 'gold-coins', 'plum-blossom'];
  // prettier-ignore
  const HEAVY_FX = ['static', 'radar', 'arc', 'ember-swirl', 'ashfall', 'blizzard', 'spores', 'filament', 'heartbeat'];
  const wanted = {};
  const loadExtraCss = function (name) {
    wanted[name] = true;
    if (document.querySelector(`link[rel~="stylesheet"][href*="/css/${name}.css"]`)) return;
    const link = document.getElementById(`${name}-css`);
    if (link) {
      link.rel = 'stylesheet';
      link.removeAttribute('id'); // a Turbo visit brings the next page's own placeholder
      return;
    }
    const made = document.createElement('link');
    made.rel = 'stylesheet';
    made.href = `/css/${name}.css`;
    document.head.appendChild(made);
  };
  window.loadSeasonalFills = () => loadExtraCss('seasonal-fills');
  window.loadHeavyFills = () => loadExtraCss('switch-fx-heavy');
  const wears = (rolls, list) =>
    list.includes(rolls.fx) || Object.keys(rolls.slots).some((s) => list.includes(rolls.slots[s].fx));
  // A visit to another page (Turbo) brings that page's head: keep the styles if they're in use
  document.addEventListener('turbo:render', () => {
    Object.keys(wanted).forEach(loadExtraCss);
  });

  window.applySwitchPrefs = function () {
    const rolls = readSwitchPrefs();
    if (wears(rolls, HEAVY_FX)) window.loadHeavyFills();
    if (wears(rolls, SEASONAL_FILLS)) window.loadSeasonalFills();
    return rolls;
  };
  const readSwitchPrefs = function () {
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
      const paint = resolveChoice(rawPaint, 'match', RANDOM_PAINTS, 'switch-paint-roll', 'data-switch-paint');
      root.setAttribute('data-switch-scope', scope);
      root.setAttribute('data-switch-fx', fx);
      root.setAttribute('data-switch-paint', paint);
      const rolls = { scope, fx, paint, slots: {} };
      for (const s of SLOTS) {
        if (scope === 'individual') {
          const defSlot = (siteDef.slots && siteDef.slots[s]) || { fx, paint };
          const rawSFx = localStorage.getItem(`switch-fx-${s}`) || (hasUserFx ? fx : defSlot.fx);
          const sFx = resolveChoice(rawSFx, fx, RANDOM_FX, `switch-fx-${s}-roll`, `data-fx-${s}`);
          // one colour for every element, unlocked too (owner, 2026-12-04): only the fill differs
          const sPaint = paint;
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
      root.setAttribute('data-switch-paint', 'match');
      return { scope: 'linked', fx: 'still', paint: 'match', slots: {} };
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
  const STATUS_KEY = 'status-bar-colour';
  let statusHex = null;
  try {
    const saved = localStorage.getItem(STATUS_KEY);
    if (/^#[0-9a-f]{6}$/i.test(saved || '')) statusHex = saved;
  } catch (e) {
    // storage off: the fixed colour until the page has drawn
  }
  const toHex = (cssColour) => {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.fillStyle = cssColour;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  window.syncThemeColour = function () {
    if (!document.body) return;
    // The header's top edge in this theme (--status-bar, from the palette: _css/style/87-palettes.css)
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:absolute;width:0;height:0;visibility:hidden;background-color:var(--status-bar)';
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    if (!colour || colour === 'rgba(0, 0, 0, 0)') return; // styles not loaded yet
    statusHex = toHex(colour);
    try {
      localStorage.setItem(STATUS_KEY, statusHex);
    } catch (e) {
      // not kept: the next page starts from the fixed colour, as before
    }
    keepStatusColour();
  };
  // Every page's <head> has the fixed colour, and Turbo puts it back on each visit, which
  // showed as a green flash in the status bar until the page had drawn (owner report,
  // 2026-12-08, Android app). So the last colour set is kept (and remembered for the next full
  // load), and put back on the tag the moment it comes back, before anything is drawn.
  function keepStatusColour() {
    if (!statusHex) return;
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
      if (meta.content !== statusHex) meta.content = statusHex;
    }
  }
  keepStatusColour();
  if (window.MutationObserver && document.head) {
    new MutationObserver(keepStatusColour).observe(document.head, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['content'],
    });
  }
  for (const ev of ['DOMContentLoaded', 'load', 'turbo:render', 'turbo:load']) {
    (ev === 'load' ? window : document).addEventListener(ev, window.syncThemeColour);
  }
})();
