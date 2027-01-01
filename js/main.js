/**
 * ----------------------------------------------------
 * LAST ASYLUM COMPENDIUM: MAIN ENGINE (FINAL AUTH VERSION)
 * ----------------------------------------------------
 */
(() => {
  // Escape data before putting it into HTML (see js/escape-html.js).
  const esc = (value) => window.escapeHtml(value);

  // The name after a link's #. A stray % (…/rules.html#%) can't be decoded: it names
  // nothing, and the error it threw stopped the rest of the page's start-up.
  const hashName = (hash) => {
    try {
      return decodeURIComponent(String(hash || '').replace(/^#/, ''));
    } catch {
      return '';
    }
  };

  // initApp runs on both 'turbo:load' and 'turbo:frame-render', often twice for the same
  // page. firstTime(el, key) returns true only the first time it's asked about this
  // element and purpose, so each listener is attached exactly once (see DECISIONS.md).
  const bindings = new WeakMap();
  function firstTime(el, key) {
    let keys = bindings.get(el);
    if (!keys) bindings.set(el, (keys = new Set()));
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  }

  let isNewNavigation = false;
  let isRestoreVisit = false;
  // The section a link to another page names (/en/rules.html#capitol-rewards): links inside
  // the page frame lose the "#…" on the way (Turbo keeps the fetched address), so it's noted
  // on the click and used when the page arrives.
  let pendingSection = '';
  // Whether the page now showing was reached with Back / Forward (a Turbo "restore" visit,
  // or a full page load from the browser's history): pages use it to put the reader back
  // where they were (the calendar's day, js/calendar.js)
  window.__cameBack = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';

  // Inside the LA Hub app on Android (android/), which opens its first page with ?app=android.
  // Kept for the visit only: the app shares its saved settings with the phone's browser.
  // js/identity-pill.js offers the widgets' settings there.
  try {
    const at = new URL(location.href);
    if (at.searchParams.get('app') === 'android') {
      sessionStorage.setItem('android-app', '1');
      // A version that takes the theme by a link too (js/android-app.js)
      if (at.searchParams.get('links')) sessionStorage.setItem('android-links', '1');
      at.searchParams.delete('app');
      at.searchParams.delete('links');
      history.replaceState(history.state, '', at);
    }
    window.inAndroidApp = sessionStorage.getItem('android-app') === '1';
  } catch {
    // no session storage: the site as in a browser
  }
  if (window.inAndroidApp) {
    const app = (use) =>
      import('/js/android-app.js').then(use).catch((err) => console.warn('Android app:', err));
    app((a) => a.watch());
    window.addEventListener('message', (e) => {
      const [port] = e.ports; // the app's, after the first page loads
      if (port) app((a) => a.connect(port));
    });
  }

  // --- AUTHENTICATION CONFIGURATION ---
  const AUTH_CONFIG = {
    clientId: '1524254079235391558',
    redirectUri: window.location.origin + '/en/',
  };

  // --- THE THEME DICTATOR ---
  // The theme is worked out from the visitor's choice in js/theme-init.js (resolveTheme):
  // an everyday theme, Random, or the running season's themes ("Seasonal"). Anything else
  // that sets data-theme is put back.
  const EVERYDAY_THEMES = window.siteEverydayThemes || ['default', 'sanctuary', 'miasma', 'frost'];
  const resolvedTheme = () => (window.resolveTheme ? window.resolveTheme() : 'default');

  function enforceThemeState() {
    // A Steward's season preview shows the season's theme without saving it (js/theme-init.js)
    const savedTheme = resolvedTheme();
    const root = document.documentElement;

    if (root.getAttribute('data-theme') !== savedTheme) {
      root.setAttribute('data-theme', savedTheme);
    }
  }

  const themeDictator = new MutationObserver(() => enforceThemeState());
  themeDictator.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  enforceThemeState();

  // --- AUTHENTICATION GATEKEEPER ---
  async function initAuthentication() {
    const urlParams = new URLSearchParams(window.location.search);
    const oauthCode = urlParams.get('code');

    if (oauthCode) {
      window.history.replaceState({}, document.title, window.location.pathname);
      // Only a sign-in this browser started (2026-12-23): the `state` it sent to Discord must
      // come back. Without the check, a link carrying someone else's code signed the visitor
      // in as that person, unnoticed.
      const sent = localStorage.getItem('auth-state');
      localStorage.removeItem('auth-state');
      if (!sent || urlParams.get('state') !== sent) {
        // (e.g. started in an app's own browser and finished in this one: starting it again
        // here works. Whoever was signed in here stays so.)
        applyAuthUIState(
          localStorage.getItem('auth-role') || 'public',
          localStorage.getItem('auth-username'),
          localStorage.getItem('auth-avatar'),
          localStorage.getItem('auth-alliance'),
        );
        if (!localStorage.getItem('auth-session')) window.renderIdentityPill?.({ error: true });
        returnAfterLogin();
        return;
      }
      await processOAuthCallback(oauthCode);
      return;
    }

    // Discord sends ?error=... instead of a code when the login is cancelled or refused.
    if (urlParams.get('error') && localStorage.getItem('auth-return-path')) {
      window.history.replaceState({}, document.title, window.location.pathname);
      window.renderIdentityPill?.({ error: true });
      returnAfterLogin();
      return;
    }

    // A pass from before 2026-11-22 (no `iat`) is refused by the server (the alliance ID
    // move's tidy-up): shown as signed out at once, not only when something fails
    try {
      const pass = localStorage.getItem('auth-session') || '';
      if (pass) {
        const data = JSON.parse(atob(pass.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')));
        if (!data.iat) clearSignIn();
      }
    } catch {
      clearSignIn();
    }

    const cachedRole = localStorage.getItem('auth-role') || 'public';
    const cachedUser = localStorage.getItem('auth-username');
    const cachedAvatar = localStorage.getItem('auth-avatar');
    const cachedAlliance = localStorage.getItem('auth-alliance');

    applyAuthUIState(cachedRole, cachedUser, cachedAvatar, cachedAlliance);
  }

  async function processOAuthCallback(code) {
    const loginBtn = document.getElementById('discord-login-btn');
    if (loginBtn) loginBtn.textContent = 'Decrypting Intel...';
    window.renderIdentityPill?.({ busy: true });

    try {
      const response = await fetch('/api/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: code,
          redirectUri: AUTH_CONFIG.redirectUri,
        }),
      });

      if (!response.ok) throw new Error('Authentication handshake rejected.');

      const data = await response.json();
      storeSignIn(data);

      applyAuthUIState(data.role, data.username, data.avatar, data.alliance);
      returnAfterLogin();
    } catch (error) {
      // The identity pill says sign-in failed (its error state)
      console.error('Auth Error:', error);
      if (loginBtn) loginBtn.textContent = 'Log In via Discord';
      window.renderIdentityPill?.({ error: true });
    }
  }

  /** Keeps what /api/verify answered (the login pass and what the header shows). Also used by
   *  the Discord Activity's sign-in (js/activity.js). */
  function storeSignIn(data) {
    // Missing values are removed, not stored as the text "undefined".
    const keep = (key, value) =>
      value ? localStorage.setItem(key, value) : localStorage.removeItem(key);
    keep('auth-role', data.role);
    keep('auth-username', data.username);
    keep('auth-avatar', data.avatar);
    keep('auth-alliance', data.alliance);
    // The alliance's permanent ID (plan step 1); the tag above stays for display
    keep('auth-alliance-id', data.alliance_id);
    // Officer role from the alliance's own server (counts as R4; see api/_officer_roles.js).
    keep('auth-officer', data.officer);
    // How the alliance was found (shown to Stewards in the header pill)
    keep('auth-alliance-source', data.alliance_source);
    // A Lantern tester (api/_lantern_access.js): the game's link, whatever their alliance
    keep('auth-lantern-tester', data.lantern_tester ? 'true' : '');
    // Signed login pass for sending proposals (only given to members of the Discord server).
    if (data.session) localStorage.setItem('auth-session', data.session);
    else localStorage.removeItem('auth-session');
    localStorage.setItem('auth-steward', data.steward ? 'true' : 'false');
    // Their Appearance from their account (js/appearance-sync.js)
    if (data.session) window.syncAppearance?.(true);
  }
  window.storeSignIn = storeSignIn;

  /** Goes back to the page the visitor was on before the Discord login. */
  function returnAfterLogin() {
    const returnPath = localStorage.getItem('auth-return-path');
    localStorage.removeItem('auth-return-path');
    if (
      returnPath &&
      returnPath !== '/' &&
      returnPath !== '/index.html' &&
      returnPath !== window.location.pathname &&
      returnPath.startsWith('/') &&
      !returnPath.startsWith('//')
    ) {
      if (window.Turbo) window.Turbo.visit(returnPath, { action: 'replace' });
      else window.location.replace(returnPath);
    }
  }

  function applyAuthUIState(role, username, avatar, alliance) {
    const container = document.body;

    container.classList.remove('role-public', 'role-member', 'role-leadership');

    const isLeadership = role === 'R4' || role === 'R5' || role === 'leadership';
    if (isLeadership) container.classList.add('role-leadership', 'role-member');
    else if (role === 'member') container.classList.add('role-member');
    else container.classList.add('role-public');

    if (isLeadership || role === 'member') {
      const lockedElements = document.querySelectorAll('.content-locked');
      lockedElements.forEach((el) => el.classList.remove('content-locked'));
      const loginBtn = document.getElementById('discord-login-btn');
      if (loginBtn) loginBtn.style.display = 'none';
    }

    const textUsername = document.getElementById('ui-username');
    if (textUsername && username) textUsername.textContent = username;

    const textRank = document.getElementById('ui-rank');
    if (textRank && role) textRank.textContent = role;

    const textAlliance = document.getElementById('ui-alliance');
    if (textAlliance && alliance) textAlliance.textContent = alliance;

    const profileContainer = document.getElementById('ui-profile-card');
    if (profileContainer && username) {
      profileContainer.innerHTML = `
                <div class="user-badge">
                    <img src="${esc(avatar)}" class="user-avatar" alt="Profile">
                    <span class="user-name">${esc(username)}</span>
                    <span class="user-role-tag">${esc(role.toUpperCase())}</span>
                    <button id="discord-logout-btn" class="logout-link">Log Out</button>
                </div>
            `;
    }

    highlightAllianceRow('nap-alliance-table');
    highlightAllianceRow('nap-ranks-table');
    window.renderIdentityPill?.();
    window.MyAlliance?.refresh();
  }

  function highlightAllianceRow(tableId) {
    const table = document.getElementById(tableId);
    const playerAlliance = localStorage.getItem('auth-alliance');

    if (!table || !playerAlliance) return;

    const normalize = (str) =>
      str
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const normalizedPlayerAlliance = normalize(playerAlliance);

    const rows = table.querySelectorAll('tr');
    rows.forEach((row) => {
      if (normalize(row.textContent.trim()) === normalizedPlayerAlliance) {
        row.classList.add('highlight-alliance');
      }
    });
  }

  /**
   * Sends the visitor to Discord to log in, then back to this page.
   * quiet: skip Discord's "Authorize" screen if they already allowed the site (Refresh Access).
   */
  window.triggerDiscordLogin = function ({ quiet = false } = {}) {
    // The whole address, query included (portal links carry their ?token=...).
    localStorage.setItem(
      'auth-return-path',
      window.location.pathname + window.location.search + window.location.hash,
    );
    // (`state`: a random value kept here and checked when Discord sends the visitor back)
    const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    localStorage.setItem('auth-state', state);
    const discordAuthUrl = `https://discord.com/oauth2/authorize?client_id=${AUTH_CONFIG.clientId}&response_type=code&redirect_uri=${encodeURIComponent(AUTH_CONFIG.redirectUri)}&scope=identify&state=${state}${quiet ? '&prompt=none' : ''}`;
    window.location.href = discordAuthUrl;
  };

  window.triggerLogout = async function () {
    // Signing out is also leaving this device (2026-12-23): its phone alerts for the game
    // stop (they went on for up to 30 days), and the private things kept here go: the
    // alliance's plan and draft, and the offline copies of live data. Each within 3 seconds
    // at most, so a slow network never holds the sign-out.
    const pass = localStorage.getItem('auth-session') || '';
    const quick = (work) =>
      Promise.race([work().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]);
    await quick(async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
      const reg = await navigator.serviceWorker.getRegistration();
      const push = await reg?.pushManager?.getSubscription();
      if (!push) return;
      if (pass)
        await fetch('/api/dashboard', {
          method: 'POST',
          headers: { Authorization: `Bearer ${pass}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'lantern-device',
            off: true,
            sub: { endpoint: push.endpoint },
          }),
        }).catch(() => {});
      await push.unsubscribe();
    });
    await quick(async () => {
      if ('caches' in window) await caches.delete('asylum-live-data');
    });
    ['la_map_alliance_base_s2', 'la_map_planner_draft_s2_alliance'].forEach((k) =>
      localStorage.removeItem(k),
    );
    // The calendar's copies with an alliance's events (js/live-data-notice.js)
    Object.keys(localStorage)
      .filter((k) => k.startsWith('la_live_/api/calendar?'))
      .forEach((k) => localStorage.removeItem(k));
    clearSignIn();
    window.location.reload();
  };

  /** Forgets the sign-in in this browser (sign-out, or a pass the server no longer accepts). */
  function clearSignIn() {
    localStorage.removeItem('auth-role');
    localStorage.removeItem('auth-username');
    localStorage.removeItem('auth-avatar');
    localStorage.removeItem('auth-alliance');
    localStorage.removeItem('auth-session');
    localStorage.removeItem('auth-steward');
    localStorage.removeItem('auth-officer');
    localStorage.removeItem('auth-alliance-source');
    localStorage.removeItem('auth-alliance-id');
    localStorage.removeItem('auth-lantern-tester');
    // Saved copies of private alliance dashboards (portal/dashboard.html): not left behind
    Object.keys(localStorage)
      .filter((k) => k.startsWith('la_dash_'))
      .forEach((k) => localStorage.removeItem(k));
  }

  window.closeDialogGracefully = (dialog) => {
    if (!dialog) return;
    dialog.classList.add('is-closing');
    dialog.addEventListener(
      'animationend',
      () => {
        dialog.classList.remove('is-closing');
        dialog.close();
      },
      { once: true },
    );
  };

  // The picture viewer (owner request, 2026-11-17): tap a picture in a guide or the rules
  // (img.blueprint-img in a content pane) to see it full size, with Close and Download. One
  // shared window for every picture, so a guide needs no window of its own per picture.
  // Esc, Close or a tap outside the picture closes it.
  document.addEventListener('click', (e) => {
    const img = e.target.closest('.content-pane img.blueprint-img');
    // Pictures with a window of their own (Sanctuary guides: onclick) keep it
    if (!img || e.defaultPrevented || img.hasAttribute('onclick')) return;
    let viewer = document.getElementById('image-viewer');
    if (!viewer) {
      viewer = document.createElement('dialog');
      viewer.id = 'image-viewer';
      viewer.className = 'image-viewer';
      viewer.innerHTML = `<img alt="">
        <div class="dialog-controls">
          <a class="dialog-btn" data-viewer="download"></a>
          <button type="button" data-viewer="close"></button>
        </div>`;
      viewer.addEventListener('click', (ev) => {
        if (ev.target === viewer || ev.target.closest('[data-viewer="close"]')) {
          window.closeDialogGracefully(viewer);
        }
      });
      document.body.appendChild(viewer);
    }
    const text = window.imageViewerText || {};
    const big = viewer.querySelector('img');
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    viewer.setAttribute('aria-label', img.alt || '');
    const link = viewer.querySelector('[data-viewer="download"]');
    link.href = big.src;
    link.download = `LastAsylum-${(big.src.split('/').pop() || 'image').split('?')[0]}`;
    link.textContent = text.download || 'Download';
    viewer.querySelector('[data-viewer="close"]').textContent = text.close || 'Close';
    if (!viewer.open) viewer.showModal();
  });

  function showTheme() {
    document.documentElement.setAttribute('data-theme', resolvedTheme());
    window.syncThemeColour?.(); // the phone's status bar follows the theme (js/theme-init.js)
  }

  // The visitor chooses a theme (the header lantern, Appearance): `mode` '' (an everyday
  // theme), 'seasonal' (one of the season's) or 'custom' (one of their own palettes, by its id:
  // 'c1')
  window.chooseTheme = function (theme, mode) {
    const seasons = window.siteSeasons || {};
    try {
      if (seasons.preview) {
        // In a season preview this leaves the season's theme; the real season records stay
        seasons.previewTheme = null;
        sessionStorage.removeItem('season-preview-theme');
      } else {
        // The visitor chose a theme: a season that switched it no longer puts it back
        localStorage.removeItem('season-switched');
        // (and it is theirs until saved to their account: js/appearance-sync.js)
        localStorage.setItem('theme-picked', '1');
      }
      if (mode) localStorage.setItem('theme-mode', mode);
      else localStorage.removeItem('theme-mode');
      if (mode === 'seasonal') localStorage.setItem('theme-seasonal', theme);
      else if (mode === 'custom') localStorage.setItem('theme-custom', theme);
      else localStorage.setItem('site-theme', theme);
    } catch (e) {}
    showTheme();
    window.dispatchEvent(new CustomEvent('site-theme-changed'));
  };

  function initThemeToggle() {
    showTheme();
    updateSeasonPreviewBadge();
  }

  // A Steward's season preview (portal/user.html, js/theme-init.js): a small badge on every
  // page of the tab says which season is showing, with a button to end it
  function updateSeasonPreviewBadge() {
    const id = window.siteSeasons && window.siteSeasons.preview;
    let badge = document.getElementById('season-preview-badge');
    if (!id) {
      badge?.remove();
      return;
    }
    // The words come from the dashboard that started it, in its language: most pages don't
    // carry the dashboard's strings
    let text = {};
    try {
      text = JSON.parse(sessionStorage.getItem('season-preview-text') || '{}');
    } catch (e) {}
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'season-preview-badge';
      badge.className = 'season-preview-badge';
      badge.setAttribute('role', 'status');
      badge.innerHTML = '<span></span><button type="button"></button>';
      badge.querySelector('button').addEventListener('click', () => window.stopSeasonPreview());
      document.body.appendChild(badge);
    }
    badge.querySelector('span').textContent = text.label || `Season preview: ${id}`;
    badge.querySelector('button').textContent = text.stop || 'Stop';
  }

  // Start (id, with the badge's words { label, stop }) or end (null) a season preview in this tab
  window.setSeasonPreview = function (id, text) {
    try {
      if (id) {
        sessionStorage.setItem('season-preview', id);
        sessionStorage.setItem('season-preview-theme', '1');
        sessionStorage.setItem('season-preview-text', JSON.stringify(text || {}));
      } else {
        sessionStorage.removeItem('season-preview');
        sessionStorage.removeItem('season-preview-theme');
        sessionStorage.removeItem('season-preview-text');
      }
    } catch (e) {}
    window.applySeasons?.();
    window.applySwitchPrefs?.();
    showTheme();
    updateSeasonPreviewBadge();
    window.dispatchEvent(new CustomEvent('season-preview-changed', { detail: id || null }));
  };
  window.stopSeasonPreview = () => window.setSeasonPreview(null);

  function highlightCurrentSurvivalBattle() {
    const table = document.querySelector('.schedule-table');
    if (!table) return;

    const now = new Date();
    // Game Time is UTC-2
    const gameTime = new Date(now.getTime() - 2 * 3600000);
    const hours = gameTime.getUTCHours();
    const block = Math.floor(hours / 4) * 4;
    const formattedBlock = block.toString().padStart(2, '0') + ':00';

    const dayOfWeek = gameTime.getUTCDay();
    const colIndex = dayOfWeek === 0 ? 7 : dayOfWeek;

    const rows = table.querySelectorAll('tbody tr');
    rows.forEach((row) => {
      const cells = row.querySelectorAll('td');
      const timeCell = cells[0];

      // Clear all previous highlights in this row first
      row.classList.remove('active-row');
      cells.forEach((cell) => cell.classList.remove('active-col'));

      if (timeCell && timeCell.textContent.includes(formattedBlock)) {
        row.classList.add('active-row');
        if (cells[colIndex]) {
          cells[colIndex].classList.add('active-col');
        }
      }
    });
  }

  function scrollActiveNavIntoView(activeLink = null) {
    if (!activeLink)
      activeLink =
        document.querySelector('.nav-wrapper .active') ||
        document.querySelector('.anchor-link.active');
    if (!activeLink) return;
    const navWrapper = activeLink.closest('.nav-wrapper');
    if (!navWrapper) return;
    const wrapperCenter = navWrapper.clientWidth / 2;
    const linkCenter = activeLink.offsetLeft + activeLink.clientWidth / 2;
    navWrapper.scrollTo({
      left: linkCenter - wrapperCenter,
      behavior: 'smooth',
    });
  }

  // The section tabs under the header (Server Rules / Rotation / Rewards…) follow the page as
  // it scrolls. The section is the last one whose top has passed a line a third of the way
  // down the visible area; at the very bottom, the last section (a short last section never
  // reaches the line). After a tap on a tab, that tab stays lit while the page glides there,
  // instead of flickering through the sections in between.
  let stopSectionTracking = null;

  function initScrollObserver() {
    if (stopSectionTracking) stopSectionTracking();
    stopSectionTracking = null;
    const mainContainer = document.querySelector('main');
    const sections = [...document.querySelectorAll('.content-pane[id]')];
    const navLinks = [...document.querySelectorAll('.anchor-link')];
    if (!mainContainer || sections.length === 0 || navLinks.length === 0) return;

    const linkFor = (id) => navLinks.find((link) => link.getAttribute('href')?.endsWith(`#${id}`));
    let current = null;
    let heldUntil = 0;
    let frame = 0;

    const setActive = (id) => {
      if (id === current) return;
      current = id;
      const active = linkFor(id);
      navLinks.forEach((link) => link.classList.toggle('active', link === active));
      if (active) scrollActiveNavIntoView(active);
    };

    const pick = () => {
      frame = 0;
      if (Date.now() < heldUntil) return;
      const box = mainContainer.getBoundingClientRect();
      const nav = document.querySelector('.anchor-nav');
      const top = nav ? nav.getBoundingClientRect().bottom : box.top;
      // Inside the Activity a page can show one section only (showActivityPane): the hidden
      // ones measure at the top, so the last of them (Stats) was lit up over the map
      const shown = sections.filter((s) => !s.classList.contains('act-other-pane'));
      if (!shown.length) return;
      const atBottom =
        mainContainer.scrollTop + mainContainer.clientHeight >= mainContainer.scrollHeight - 4;
      if (atBottom) return setActive(shown[shown.length - 1].id);
      const line = top + (box.bottom - top) / 3;
      let found = shown[0];
      for (const section of shown) {
        if (section.getBoundingClientRect().top <= line) found = section;
      }
      setActive(found.id);
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(pick);
    };
    // A tab was tapped: light it now and hold it until the page stops moving
    const onHold = (event) => {
      setActive(event.detail);
      heldUntil = Date.now() + 1500;
    };
    // The glide is over: the tapped tab stays lit (near the bottom, the page may not reach
    // its section's top) until the reader scrolls again
    const onScrollEnd = () => {
      heldUntil = 0;
    };

    mainContainer.addEventListener('scroll', onScroll, { passive: true });
    mainContainer.addEventListener('scrollend', onScrollEnd);
    document.addEventListener('anchor-nav:go', onHold);
    stopSectionTracking = () => {
      mainContainer.removeEventListener('scroll', onScroll);
      mainContainer.removeEventListener('scrollend', onScrollEnd);
      document.removeEventListener('anchor-nav:go', onHold);
      if (frame) cancelAnimationFrame(frame);
    };
    pick();
  }

  /** Scrolls the page so a section starts just under the section tabs (or the header). */
  function scrollToSection(targetElement, behavior = 'smooth') {
    const mainContainer = document.querySelector('main');
    if (!mainContainer) return;
    const anchorNav = document.querySelector('.anchor-nav');
    const offsetBoundary = anchorNav ? anchorNav.getBoundingClientRect().bottom : 90;
    mainContainer.scrollTo({
      top:
        mainContainer.scrollTop + targetElement.getBoundingClientRect().top - offsetBoundary - 15,
      behavior,
    });
  }

  // A section still hidden while its page loads its data (the calendar shows its content
  // once loaded): scrolled to as soon as it's shown, for up to 8 seconds; the page stays at
  // the top meanwhile. Scrolling by hand first cancels it.
  function scrollWhenShown(section) {
    const main = document.querySelector('main');
    if (section.getClientRects().length) return scrollToSection(section, 'auto');
    if (main) main.scrollTop = 0;
    const until = Date.now() + 8000;
    let cancelled = false;
    const cancel = () => (cancelled = true);
    ['wheel', 'touchmove', 'keydown'].forEach((t) =>
      window.addEventListener(t, cancel, { once: true, passive: true }),
    );
    const check = () => {
      if (cancelled || !section.isConnected || Date.now() > until) return;
      if (section.getClientRects().length) return scrollToSection(section, 'auto');
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  }

  // Inside the Discord Activity, a page opened at one of its sections (the menu's Territory
  // and Blacklist: alliance.html#nap-territory) shows that section only (owner, 2026-12-08):
  // Territory opened at the alliance list on a phone when the menu was scrolled to the top,
  // and with nothing above it, the section is always where the page starts. The page's section
  // links, a new #section and the Blacklist's "show on the map" switch to that section.
  const ACT_HOST = /\.discordsays\.com$/;
  function showActivityPane(id) {
    if (!ACT_HOST.test(location.hostname) || !id) return false;
    const panes = [...document.querySelectorAll('main section.content-pane[id]')];
    const pane = panes.find((p) => p.id === id);
    if (!pane) return false;
    panes.forEach((p) => p.classList.toggle('act-other-pane', p !== pane));
    document.documentElement.classList.add('act-one-pane');
    return true;
  }
  if (ACT_HOST.test(location.hostname)) {
    window.addEventListener('hashchange', () => showActivityPane(hashName(location.hash)));
    document.addEventListener('anchor-nav:go', (e) => showActivityPane(e.detail));
    window.addEventListener('map:show-player', () => {
      if (document.documentElement.classList.contains('act-one-pane'))
        showActivityPane('nap-territory');
    });
    document.addEventListener('turbo:before-render', () =>
      document.documentElement.classList.remove('act-one-pane'),
    );
  }

  // The Territory map alone in the Activity on a computer (owner report, 2026-12-14: the map ran
  // off the bottom of Discord's window): the site's header, the section's title, a session's
  // bar and the toolbar always sit above it there, so its usual cap (55% of the window) left
  // the map's bottom and its card below the edge. --act-map-h is the height left for it, from
  // where it starts down to the window's bottom less what's under it in the section (the card).
  // Phones keep the usual cap: the map is as wide as the screen there anyway.
  function fitActivityMap() {
    const root = document.documentElement;
    const main = document.querySelector('main');
    const pane = document.getElementById('nap-territory');
    const svg = pane?.querySelector('#map-container:not(.is-fullscreen) .game-map svg');
    const box = svg?.getBoundingClientRect();
    if (!root.classList.contains('act-one-pane') || innerWidth < 600 || !main || !box?.width) {
      root.style.removeProperty('--act-map-h');
      return;
    }
    const top = box.top - main.getBoundingClientRect().top + main.scrollTop;
    const below = pane.getBoundingClientRect().bottom - box.bottom + 12;
    const h = Math.max(320, Math.floor(main.clientHeight - top - below));
    if (root.style.getPropertyValue('--act-map-h') !== `${h}px`)
      root.style.setProperty('--act-map-h', `${h}px`);
  }
  if (ACT_HOST.test(location.hostname)) {
    let fitQueued = false;
    const queueFit = () => {
      if (fitQueued) return;
      fitQueued = true;
      requestAnimationFrame(() => {
        fitQueued = false;
        fitActivityMap();
      });
    };
    window.addEventListener('resize', queueFit);
    // The session's bar coming and going, the toolbar wrapping, the map being drawn
    const watch = new ResizeObserver(queueFit);
    const watchPane = () => {
      const pane = document.getElementById('nap-territory');
      if (pane && firstTime(pane, 'act-map-fit')) watch.observe(pane);
      queueFit();
    };
    document.addEventListener('turbo:load', watchPane);
    window.addEventListener('hashchange', queueFit);
    if (document.readyState !== 'loading') watchPane();
    else document.addEventListener('DOMContentLoaded', watchPane);
  }

  function initAnchorScrolling() {
    const navLinks = document.querySelectorAll('.anchor-link');
    navLinks.forEach((link) => {
      if (!firstTime(link, 'anchor-scroll')) return;
      link.addEventListener('click', function (e) {
        const href = this.getAttribute('href');
        if (!href || !href.includes('#')) return;
        const targetId = href.split('#')[1];
        const targetElement = document.getElementById(targetId);
        if (targetElement) {
          e.preventDefault();
          document.dispatchEvent(new CustomEvent('anchor-nav:go', { detail: targetId }));
          scrollToSection(targetElement);
        }
      });
    });
  }

  // ---------- Site search ----------
  // The search box on Home and the guides index: it filters that page's cards as you type
  // and, from two letters, lists matching sections from every guide and the Rules and
  // Alliance pages. The list comes from /<lang>/search-index.json (built by
  // _scripts/search_index.rb from the finished pages; the service worker keeps the reader's
  // language for offline use). Every word typed must appear; letter case and accents don't
  // matter. A section whose name or page title matches comes first.
  const searchIndexes = {}; // language -> Promise of the index (fetched once per visit)
  const MAX_RESULTS = 8;
  const fold = (text) => String(text).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

  function loadSearchIndex(lang) {
    if (!searchIndexes[lang]) {
      searchIndexes[lang] = fetch(`/${lang}/search-index.json`)
        .then((r) => {
          if (!r.ok) throw new Error(`search index: HTTP ${r.status}`);
          return r.json();
        })
        .then((entries) =>
          entries.map((e) => ({ ...e, key: fold(`${e.p} ${e.s}`), body: fold(e.x) })),
        )
        .catch((err) => {
          delete searchIndexes[lang]; // try again next time (e.g. back online)
          throw err;
        });
    }
    return searchIndexes[lang];
  }

  function searchSections(index, query) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const scored = [];
    for (const e of index) {
      let score = 0;
      for (const w of words) {
        const inKey = e.key.includes(w);
        const hits = e.body.split(w).length - 1;
        if (!inKey && !hits) {
          score = -1;
          break;
        }
        score += (inKey ? 10 : 0) + Math.min(hits, 5);
      }
      if (score > 0) scored.push({ e, score });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS);
  }

  /** The text folded like fold(), with where each folded character came from in the original
   *  (folding can drop characters: accents, and the variation mark after an emoji like ⚠️). */
  function foldWithMap(text) {
    let folded = '';
    const from = [];
    let i = 0;
    for (const ch of text) {
      const f = fold(ch);
      folded += f;
      for (let k = 0; k < f.length; k++) from.push(i);
      i += ch.length;
    }
    from.push(text.length);
    return { folded, from };
  }

  /** About 150 characters of the section around the first word found, words highlighted. */
  function searchSnippet(text, query) {
    const words = fold(query).split(/\s+/).filter(Boolean);
    const all = foldWithMap(text);
    const found = words.map((w) => all.folded.indexOf(w)).filter((i) => i >= 0);
    const at = found.length ? all.from[Math.min(...found)] : 0; // else only the name matched
    const start = Math.max(0, at - 50);
    let snippet = text.slice(start, start + 150);
    if (start > 0) snippet = '…' + snippet.replace(/^\S*\s/, '');
    if (start + 150 < text.length) snippet = snippet.replace(/\s\S*$/, '') + '…';
    // Highlight: escape everything, wrapping each match (found in the folded text, mapped
    // back to the original characters) in <mark>
    const { folded, from } = foldWithMap(snippet);
    const marks = [];
    for (const w of words) {
      for (let i = folded.indexOf(w); i >= 0; i = folded.indexOf(w, i + w.length)) {
        marks.push([from[i], from[i + w.length]]);
      }
    }
    marks.sort((a, b) => a[0] - b[0]);
    let html = '';
    let pos = 0;
    for (const [a, b] of marks) {
      if (a < pos) continue;
      html += esc(snippet.slice(pos, a)) + '<mark>' + esc(snippet.slice(a, b)) + '</mark>';
      pos = b;
    }
    return html + esc(snippet.slice(pos));
  }

  function initSearchEngine() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput || !firstTime(searchInput, 'search')) return;
    // The home page's box (and the Discord Activity's menu, portal/activity.html) also searches
    // every guide and page; the guides page's box only filters its own guides
    // (data-search-type, _includes/structure/search.html)
    const fullSearch = ['home', 'activity'].includes(searchInput.dataset.searchType);
    const results = fullSearch ? document.getElementById('searchResults') : null;
    const lang = document.documentElement.lang || 'en';
    let latest = 0;

    const show = async (query) => {
      const ticket = ++latest;
      if (!results) return;
      if (query.trim().length < 2) {
        results.hidden = true;
        results.innerHTML = '';
        return;
      }
      let html;
      try {
        const found = searchSections(await loadSearchIndex(lang), query);
        html = found.length
          ? '<ul class="search-result-list">' +
            found
              .map(
                ({ e }) => `<li><a class="search-result" href="${esc(e.u)}" data-turbo-frame="_top">
                  <span class="search-result-where">${esc(e.p)}${e.s && e.s !== e.p ? ` <span aria-hidden="true">›</span> ${esc(e.s)}` : ''}</span>
                  <span class="search-result-text">${searchSnippet(e.x, query)}</span>
                </a></li>`,
              )
              .join('') +
            '</ul>'
          : `<p class="search-result-none">${esc(results.dataset.noResults.replace('{query}', query.trim()))}</p>`;
      } catch (err) {
        console.warn(err.message);
        html = `<p class="search-result-none">${esc(results.dataset.unavailable)}</p>`;
      }
      if (ticket !== latest) return; // a newer search has started
      // No "nothing found" under a tile or card that was found
      const cards = [...document.querySelectorAll('.searchable-item')];
      if (html.includes('search-result-none') && cards.some((c) => c.getClientRects().length)) {
        results.hidden = true;
        results.innerHTML = '';
        return;
      }
      results.innerHTML = html;
      results.hidden = false;
    };

    searchInput.addEventListener('input', function (e) {
      const query = e.target.value.toLowerCase();
      const items = document.querySelectorAll('.searchable-item');
      items.forEach((item) => {
        item.style.display = item.textContent.toLowerCase().includes(query) ? '' : 'none';
      });
      // A box of cards (Pinned Pages, the tiles, a guides category) with none left is
      // hidden rather than left empty under the results
      document.querySelectorAll('.content-pane').forEach((pane) => {
        const cards = [...pane.querySelectorAll('.searchable-item')];
        if (!cards.length) return;
        pane.hidden = Boolean(query) && cards.every((c) => c.style.display === 'none');
      });
      show(e.target.value);
    });
    // Fetch the index when the box is first used, so typing feels instant
    if (fullSearch)
      searchInput.addEventListener('focus', () => loadSearchIndex(lang).catch(() => {}), {
        once: true,
      });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchInput.value) {
        searchInput.value = '';
        searchInput.dispatchEvent(new Event('input'));
      }
    });
  }

  function highlightActiveLanguage() {
    const langLinks = document.querySelectorAll('.dropdown-content a');
    if (langLinks.length === 0) return;
    const currentPath = window.location.pathname;
    const availableLangs = Array.from(langLinks)
      .map((l) => l.getAttribute('data-lang'))
      .filter(Boolean);
    const pathParts = currentPath.split('/').filter(Boolean);
    let currentLang = 'en';
    let langIndex = -1;
    for (let i = 0; i < pathParts.length; i++) {
      if (availableLangs.includes(pathParts[i])) {
        currentLang = pathParts[i];
        langIndex = i;
        break;
      }
    }
    langLinks.forEach((link) => {
      const targetLang = link.getAttribute('data-lang');
      if (!targetLang) return;
      link.classList.remove('lang-active');
      if (targetLang === currentLang) link.classList.add('lang-active');
      let newPathParts = [...pathParts];
      if (langIndex !== -1) newPathParts[langIndex] = targetLang;
      else newPathParts.unshift(targetLang);
      link.href = '/' + newPathParts.join('/') + window.location.search + window.location.hash;
    });
  }

  function highlightActiveFooterNav() {
    const footerLinks = document.querySelectorAll('footer .nav-item');
    if (footerLinks.length === 0) return;
    const currentPath = window.location.pathname;
    const normalize = (path) => path.replace(/\/index\.html$/, '/').replace(/\/$/, '');
    const normalizedCurrent = normalize(currentPath);

    footerLinks.forEach((link) => {
      const href = link.getAttribute('href');
      if (!href) return;
      if (normalize(href) === normalizedCurrent) link.classList.add('active');
      else link.classList.remove('active');
    });
  }

  function syncHeaderSubtitle() {
    const newSubtitle = document.getElementById('secret-subtitle-data');
    const headerSubtitle = document.getElementById('ui-subtitle');
    if (newSubtitle && headerSubtitle) headerSubtitle.textContent = newSubtitle.textContent;
  }

  // Puts the page back at `target` (pixels down). Live sections (standings, rewards, map) grow
  // as their data arrives, so a page can be too short at first: the position is applied again
  // each frame until it holds, for up to 4 seconds. Touching, scrolling or a key stops it at
  // once, so it never fights the reader.
  function restoreScroll(scrollContainer, target) {
    const started = performance.now();
    let stopped = false;
    const stop = () => (stopped = true);
    for (const ev of ['wheel', 'touchstart', 'keydown', 'mousedown']) {
      scrollContainer.addEventListener(ev, stop, { once: true, passive: true });
    }
    const step = () => {
      if (stopped) return;
      scrollContainer.scrollTop = target;
      if (Math.abs(scrollContainer.scrollTop - target) <= 2) return;
      if (performance.now() - started < 4000) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function initScrollMemory() {
    const scrollContainer = document.querySelector('main');
    if (!scrollContainer) return;
    const scrollKey = 'scroll-pos-' + window.location.pathname;
    const saved = () => parseInt(sessionStorage.getItem(scrollKey) || '', 10);
    if (isNewNavigation) {
      // A new visit (a link): the top of the page, or the section its address names
      // (/en/guides/thief.html#coins, e.g. from a search result)
      isNewNavigation = false;
      isRestoreVisit = false;
      const id = hashName(window.location.hash) || pendingSection;
      pendingSection = '';
      const section = id && document.getElementById(id);
      // The address names the section again, as the link did
      if (section && !window.location.hash)
        history.replaceState(
          history.state,
          '',
          `${window.location.pathname}${window.location.search}#${encodeURIComponent(id)}`,
        );
      requestAnimationFrame(() => {
        if (section) scrollWhenShown(section);
        else scrollContainer.scrollTop = 0;
      });
    } else if (isRestoreVisit) {
      // The back or forward button: where the reader was (Turbo redraws the page from its
      // snapshot at the top, so the position has to be put back)
      isRestoreVisit = false;
      if (saved() > 0) restoreScroll(scrollContainer, saved());
    } else {
      const navType = performance.getEntriesByType('navigation')[0]?.type;
      // Opened in full at a section (a link from another site, or the Discord Activity's menu,
      // whose links load pages in full): the page scrolls inside <main>, so the browser's own
      // jump to the section doesn't happen
      const hashed = hashName(window.location.hash);
      const section = navType === 'navigate' && hashed && document.getElementById(hashed);
      if (section) requestAnimationFrame(() => scrollWhenShown(section));
      else if (navType !== 'navigate' && saved() > 0) restoreScroll(scrollContainer, saved());
    }
    if (!firstTime(scrollContainer, 'scroll-memory')) return;
    let scrollTimeout;
    scrollContainer.addEventListener(
      'scroll',
      () => {
        if (scrollTimeout) return;
        // The page this scroll belongs to (by the time the timer runs, a link may have
        // moved the address on to the next page)
        const key = 'scroll-pos-' + window.location.pathname;
        scrollTimeout = setTimeout(() => {
          if (scrollContainer.isConnected) sessionStorage.setItem(key, scrollContainer.scrollTop);
          scrollTimeout = null;
        }, 100);
      },
      { passive: true },
    );
  }

  // --- MAP INITIALIZATION & INTERACTION ---
  function initMapInteraction() {
    const allSvgs = document.querySelectorAll('svg');
    let mapSvg = null;

    allSvgs.forEach((svg) => {
      if (svg.innerHTML.includes('inkscape:label')) mapSvg = svg;
    });

    if (!mapSvg || !firstTime(mapSvg, 'map-init')) return;

    import('./map.js')
      .then(async (MapModule) => {
        setTimeout(async () => {
          // map.js sets the map up itself (initMap: once per visit, controls included). Calling
          // it here too is harmless: whichever runs first does the work, the other does nothing.
          MapModule.initMap();
          MapModule.enableMapHighlighting(mapSvg);

          try {
            const response = await fetch('/api/state?scope=colors');
            if (response.ok) {
              const allianceColors = await response.json();
              if (MapModule.setAllianceColors) {
                MapModule.setAllianceColors(allianceColors, mapSvg);
              }
            }
          } catch (err) {
            console.warn('Could not load public alliance colors:', err);
          }
        }, 50);
      })
      .catch((err) => {
        console.error('Map Module Error: Could not load map.js', err);
      });
  }

  function initApp() {
    initAuthentication();
    highlightCurrentSurvivalBattle();
    highlightAllianceRow('nap-alliance-table');
    highlightAllianceRow('nap-ranks-table');
    initScrollObserver();
    initAnchorScrolling();
    initSearchEngine();
    highlightActiveLanguage();
    highlightActiveFooterNav();
    initThemeToggle();
    syncHeaderSubtitle();
    showActivityPane(hashName(window.location.hash));
    initScrollMemory();
    setTimeout(() => scrollActiveNavIntoView(), 100);
    initMapInteraction();
  }

  // --- EVENTS ---
  document.addEventListener('turbo:load', initApp);
  document.addEventListener('turbo:frame-render', initApp);
  // A link is a new visit (top of the page); the back/forward buttons are a "restore" visit
  // (back to where the reader was). Both used to count as new, so Back always went to the top.
  document.addEventListener(
    'click',
    (e) => {
      const link = e.target.closest?.('a[href*="#"]');
      if (!link || link.target || e.defaultPrevented) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname)
        return;
      pendingSection = hashName(url.hash);
    },
    true,
  );
  document.addEventListener('turbo:visit', (event) => {
    const restore = event.detail?.action === 'restore';
    isNewNavigation = !restore;
    isRestoreVisit = restore;
    window.__cameBack = restore;
  });

  // The language picker (_includes/structure/language-switcher.html): opens and closes on
  // click; the current language, Escape, a click elsewhere or a page change closes it.
  const setLangOpen = (dropdown, open) => {
    dropdown.classList.toggle('is-open', open);
    dropdown.querySelector('.lang-trigger')?.setAttribute('aria-expanded', String(open));
  };
  const closeLangPickers = (except = null) =>
    document.querySelectorAll('.lang-dropdown.is-open').forEach((d) => {
      if (d !== except) setLangOpen(d, false);
    });
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest?.('.lang-trigger');
    const dropdown = e.target.closest?.('.lang-dropdown');
    if (trigger) {
      closeLangPickers(dropdown);
      setLangOpen(dropdown, !dropdown.classList.contains('is-open'));
      return;
    }
    const current = e.target.closest?.('.dropdown-content a.lang-active');
    if (current) e.preventDefault(); // already this language: just close
    if (current || !dropdown) closeLangPickers();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = document.querySelector('.lang-dropdown.is-open');
    if (!open) return;
    setLangOpen(open, false);
    open.querySelector('.lang-trigger')?.focus();
  });
  document.addEventListener('turbo:visit', () => closeLangPickers());

  document.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest('#theme-toggle');
    if (toggleBtn) {
      // The lantern steps through the themes the picker offers: the season's with "Seasonal"
      // on (while a season with themes runs), the visitor's own with "Custom", else the everyday ones
      const list = (window.siteSeasons && window.siteSeasons.themes) || [];
      const mode = window.themeChoice ? window.themeChoice().mode : '';
      const mine = window.SitePalette
        ? window.SitePalette.customList().map((p) => `custom-${p.id}`)
        : [];
      const seasonal = mode.startsWith('seasonal') && list.length > 0;
      const custom = mode.startsWith('custom') && mine.length > 0;
      const pool = seasonal ? list : custom ? mine : EVERYDAY_THEMES;
      const currentTheme = document.documentElement.getAttribute('data-theme') || 'default';
      const next = pool[(pool.indexOf(currentTheme) + 1) % pool.length];
      if (custom) window.chooseTheme(next.slice(7), 'custom');
      else window.chooseTheme(next, seasonal ? 'seasonal' : '');
      return;
    }
    const logoutBtn = e.target.closest('#discord-logout-btn');
    if (logoutBtn) window.triggerLogout();
  });

  window.scrollPinned = function (direction) {
    const container = document.getElementById('pinnedContainer');
    if (!container) return;
    container.scrollBy({
      left: direction === 'left' ? -300 : 300,
      behavior: 'smooth',
    });
  };

  // --- PWA: SERVICE WORKER & "NEW VERSION" TOAST ---
  // When a new version of the site has downloaded in the background, offer to switch to it.
  // Texts come from _data/<lang>/ui.yml (pwa:), via window.pwaTranslations in head.html.
  function showUpdateToast(waitingWorker) {
    if (!waitingWorker || document.getElementById('pwa-update-toast')) return;
    const t = window.pwaTranslations || {
      toastMsg: 'New intel acquired.',
      updateBtn: 'Update',
      updating: 'Decrypting...',
    };

    const toast = document.createElement('div');
    toast.id = 'pwa-update-toast';
    toast.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.textContent = t.toastMsg;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = t.updateBtn;
    toast.append(text, button);
    document.body.appendChild(toast);

    button.addEventListener('click', async () => {
      if (toast.classList.contains('updating')) return;
      toast.classList.add('updating');
      text.textContent = t.updating;
      // The version waiting NOW: after two releases in one visit, the one this toast was made
      // for has been thrown away, and a message to it does nothing (owner, 2026-12-23: the
      // toast sat on "Decrypting..." for good).
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      const worker = (reg && reg.waiting) || waitingWorker;
      // sw.js listens for this and activates the new version; 'controllerchange' then reloads.
      try {
        worker.postMessage({ type: 'SKIP_WAITING' });
      } catch (e) {
        /* gone: the fallback below */
      }
      // Never left waiting: if the new version hasn't taken over in 6 s, as Force Update
      setTimeout(() => window.forceAppUpdate(), 6000);
    });
  }

  function watchForUpdates(registration) {
    // An update downloaded on an earlier visit is already waiting.
    if (registration.waiting && navigator.serviceWorker.controller) {
      showUpdateToast(registration.waiting);
    }
    // An update found during this visit.
    registration.addEventListener('updatefound', () => {
      const newWorker = registration.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateToast(newWorker);
        }
      });
    });
  }

  /**
   * Force Update (identity pill card, and /reset): drops this site's service worker and
   * saved files, then loads the page fresh from the network. The login pass, theme and
   * planner drafts live in localStorage and are kept.
   */
  async function clearAppCache() {
    try {
      const registrations = (await navigator.serviceWorker?.getRegistrations?.()) || [];
      await Promise.all(registrations.map((r) => r.unregister()));
    } catch (e) {
      /* nothing registered, or not allowed: carry on */
    }
    try {
      if (window.caches) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
    } catch (e) {
      /* no saved files */
    }
  }
  window.forceAppUpdate = async function () {
    try {
      sessionStorage.setItem('app-updated', '1'); // "App updated" note after the reload
    } catch (e) {
      /* private mode: no note */
    }
    // Never wait more than 3 s: reload whatever happens.
    await Promise.race([clearAppCache(), new Promise((r) => setTimeout(r, 3000))]);
    window.location.reload();
  };

  /** A short "App updated" note after Force Update or /reset (/?updated=1). */
  function showUpdatedNote() {
    let flagged = false;
    try {
      flagged = sessionStorage.getItem('app-updated') === '1';
      sessionStorage.removeItem('app-updated');
    } catch (e) {
      /* no session storage */
    }
    const url = new URL(window.location.href);
    if (url.searchParams.get('updated') === '1') {
      flagged = true;
      url.searchParams.delete('updated');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
    if (!flagged || document.getElementById('pwa-update-toast')) return;
    const toast = document.createElement('div');
    toast.id = 'pwa-update-toast';
    toast.className = 'is-done';
    toast.setAttribute('role', 'status');
    toast.textContent =
      (window.pwaTranslations && window.pwaTranslations.updatedMsg) ||
      'App updated to the latest version.';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
  }

  // Not inside the Discord Activity (its pages come through Discord's own address, which
  // keeps nothing offline; js/activity.js): no offline copy or update toast there.
  const inDiscordActivity = /\.discordsays\.com$/.test(location.hostname);
  // Inside the Activity, Discord can keep showing an old copy of a page after an update
  // (owner, 2026-12-08). Each page carries a fingerprint of itself (_scripts/asset_stamp.rb)
  // and /version.json, never kept by any cache, lists the current ones. An old page reloads
  // under a new address (?v=), which no cache has seen, at most once per page and version
  // in this tab, so it can never loop. Checked on opening, on each page and on coming back
  // to the Activity, at most once a minute.
  if (inDiscordActivity) {
    let lastCheck = 0;
    const checkPageVersion = async () => {
      const mine = document.querySelector('meta[name="page-version"]')?.content;
      if (!mine || Date.now() - lastCheck < 60000) return;
      lastCheck = Date.now();
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const { pages = {} } = await res.json();
        let path = location.pathname;
        if (path.endsWith('/')) path += 'index.html';
        const latest = pages[path] || pages[`${path}.html`];
        if (!latest || latest === mine) return;
        const key = `page-refreshed:${path}`;
        if (sessionStorage.getItem(key) === latest) return; // tried once: never a loop
        sessionStorage.setItem(key, latest);
        const url = new URL(location.href);
        url.searchParams.set('v', latest);
        location.replace(url.href);
      } catch {
        // Offline, or storage refused (then no reload either): the page stays as it is
      }
    };
    checkPageVersion();
    document.addEventListener('turbo:load', () => {
      lastCheck = 0;
      checkPageVersion();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkPageVersion();
    });
  }
  // A tool opened from the Activity's menu: a way back to it (Discord has no Back button)
  const addActivityBack = () => {
    if (!inDiscordActivity || /\/activity\.html$/.test(location.pathname)) return;
    if (document.querySelector('.act-back')) return;
    const back = document.createElement('a');
    back.className = 'act-back';
    back.href = `/${document.documentElement.lang || 'en'}/activity.html`;
    back.setAttribute('data-turbo', 'false');
    back.innerHTML =
      (window.uiIcon ? window.uiIcon('back') : '') +
      window.escapeHtml(window.activityBackText || 'Portal');
    document.body.append(back);
  };
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', addActivityBack);
  else addActivityBack();
  document.addEventListener('turbo:load', addActivityBack);
  // The Appearance saved to the person's account (js/appearance-sync.js): loaded once a visit
  // and after signing in, changes saved as they're made. Guests (no pass): the device only.
  window.syncAppearance = (afterSignIn = false) =>
    import('/js/appearance-sync.js')
      .then((sync) => sync.start({ afterSignIn }))
      .catch((err) => console.warn('Appearance sync:', err));
  if (localStorage.getItem('auth-session')) window.syncAppearance();
  // A tool page inside the Activity: pictures from other sites through Discord's proxy, links
  // to other sites through Discord (js/activity-frame.js); Sign in goes back to the menu,
  // which signs in through Discord (the website's login page can't open inside Discord)
  if (inDiscordActivity && !/\/activity\.html$/.test(location.pathname)) {
    import('/js/activity-frame.js')
      .then((frame) => frame.connect())
      .catch((err) => console.warn('Activity:', err));
    window.triggerDiscordLogin = () =>
      window.location.assign(`/${document.documentElement.lang || 'en'}/activity.html`);
  }
  if ('serviceWorker' in navigator && !inDiscordActivity) {
    // A new version (sw.js) asks open pages whether they can show the update toast. Pages
    // too old to answer are updated automatically after 2 s; this one answers, and shows
    // the toast when the new version is ready (watchForUpdates).
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'SW_UPDATE_AVAILABLE' && event.source) {
        event.source.postMessage({ type: 'SW_TOAST_SHOWN' });
      }
    });
    window.addEventListener('load', showUpdatedNote);

    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then(watchForUpdates)
        .catch((err) => console.warn('Service worker registration failed:', err));

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    });

    // Turbo replaces the page body on navigation, which removes the toast; show it again.
    document.addEventListener('turbo:load', () => {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg?.waiting && navigator.serviceWorker.controller) showUpdateToast(reg.waiting);
      });
    });
  }

  // ---------- The bottom navigation and the phone keyboard (owner, 2026-11-23) ----------
  // While the on-screen keyboard is up, html gets .kb-open and the navigation hides
  // (_css/style/20-header-footer-nav.css). "Up" is read from the visible area: a text box
  // has focus and the visible height is well under the tallest seen (the keyboard takes a
  // third of the screen or more). Closing the keyboard with the phone's back button keeps the
  // box selected, so focus alone can't tell; the height can.
  (function keyboardWatch() {
    const vv = window.visualViewport;
    if (!vv || !window.matchMedia('(pointer: coarse)').matches) return;
    let tallest = vv.height;
    let width = window.innerWidth;
    const typing = () => {
      const el = document.activeElement;
      // A box taken off the page (an editor closed while typing) no longer counts
      if (!el || !el.isConnected) return false;
      if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
      return (
        el.tagName === 'INPUT' &&
        !['checkbox', 'radio', 'button', 'submit', 'range', 'file', 'color'].includes(el.type)
      );
    };
    const update = () => {
      // The tallest seen; a new width (a turned phone, a resized window) starts again
      // (Gemini's review, 2026-11-23)
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        tallest = vv.height;
      }
      tallest = Math.max(tallest, vv.height);
      const open = typing() && vv.height < tallest - 150;
      document.documentElement.classList.toggle('kb-open', open);
    };
    vv.addEventListener('resize', update);
    document.addEventListener('focusin', () => setTimeout(update, 300));
    document.addEventListener('focusout', () => setTimeout(update, 50));
    // Leaving the page (Turbo) while typing: the box is gone, so the navigation comes back
    document.addEventListener('turbo:before-render', () =>
      document.documentElement.classList.remove('kb-open'),
    );
    window.addEventListener('orientationchange', () =>
      setTimeout(() => ((tallest = vv.height), update()), 400),
    );
  })();
})();
