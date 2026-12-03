(function () {
  // Seasonal Frost Blue greeting: switches visitors to 'frost' once per Christmas period
  // (Dec 1 – Jan 5) before first paint, while letting them freely switch back afterwards.
  try {
    const now = new Date();
    const m = now.getMonth(); // 11 = Dec, 0 = Jan
    const d = now.getDate();
    if (m === 11 || (m === 0 && d <= 5)) {
      const seasonYear = m === 0 ? now.getFullYear() - 1 : now.getFullYear();
      const promoKey = `site-theme-frost-xmas-${seasonYear}`;
      if (!localStorage.getItem(promoKey)) {
        localStorage.setItem('site-theme', 'frost');
        localStorage.setItem(promoKey, '1');
      }
    }
  } catch (e) {}

  const savedTheme = localStorage.getItem('site-theme') || 'default';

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
  const resolveChoice = (raw, fallback, pool, rollKey, rootAttr) => {
    const val = raw || fallback;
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
      const check = () => window.refreshSiteAppearanceDefault();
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
        rawFx === 'random' ||
        rawPaint === 'random' ||
        SLOTS.some((s) => {
          const defSlot = (siteDef.slots && siteDef.slots[s]) || {};
          return (
            (localStorage.getItem(`switch-fx-${s}`) || defSlot.fx) === 'random' ||
            (localStorage.getItem(`switch-paint-${s}`) || defSlot.paint) === 'random'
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
