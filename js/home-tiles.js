// The home page's tiles (_includes/home_tiles.html, _data/home_tiles.yml; owner, 2026-12-27):
// shows the tools the signed-in person can use. Only links are hidden: every page and its
// server calls check access themselves. Who is signed in, and what the account card shows,
// come from js/identity-pill.js.
(() => {
  function render() {
    const box = document.getElementById('home-tiles');
    if (!box || !window.siteIdentity) return;
    const id = window.siteIdentity();
    const live = id.tier !== 'signed-out' && id.tier !== 'expired';
    const member = live && id.tier !== 'guest';
    const can = {
      'signed-in': live,
      alliance: member && Boolean(id.alliance || id.steward),
      officer: member && (id.steward || id.tier === 'R4' || id.tier === 'R5'),
      steward: member && Boolean(id.steward),
      lantern: window.canSeeLantern(id),
    };
    box.querySelectorAll('[data-for]').forEach((tile) => {
      const show = Boolean(can[tile.dataset.for]);
      tile.hidden = !show;
      // The search box only counts tiles the person can see
      tile.classList.toggle('searchable-item', show);
    });
    box.querySelector('[data-tiles="yours"]').hidden = !live;
    document.getElementById('home-tiles-quick').hidden = live;
    document.getElementById('home-tiles-server').hidden = !live;
    box.querySelectorAll('[data-sign-in]').forEach((b) => {
      b.hidden = b.dataset.signIn !== id.tier;
    });

    // Beside "Your tools": the alliance and rank, in the account card's words
    let words = {};
    try {
      words = JSON.parse(document.querySelector('#identity-pill .id-strings').textContent) || {};
    } catch {
      // no words: the alliance alone
    }
    const rank = id.steward ? words.role_steward : words[`role_${id.tier.toLowerCase()}`];
    document.getElementById('home-tiles-who').textContent = live
      ? [member && id.alliance && `[${id.alliance}]`, rank].filter(Boolean).join(' ')
      : '';
    // The "Now" card (js/home-now.js): the signed-in alliance's events too
    import('/js/home-now.js').then((m) => m.start()).catch(() => {});
  }

  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.home-tiles-sign-in')) window.triggerDiscordLogin?.();
  });

  function boot() {
    // The account pill is redrawn at every sign-in, refresh and sign-out (another tab's too)
    const pill = document.getElementById('identity-pill');
    if (pill && !pill.dataset.tilesWatch) {
      pill.dataset.tilesWatch = '1';
      new MutationObserver(render).observe(pill, { attributeFilter: ['data-tier'] });
    }
    render();
  }
  boot();
  document.addEventListener('turbo:load', boot);
  document.addEventListener('turbo:frame-render', boot);
})();
