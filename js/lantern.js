// js/lantern.js
// Keep the Lantern Lit (portal/lantern.html; docs/LANTERN-PLAN.md, step L2): WLO's beacon and
// sticker album, in the Discord Activity and on the website. The game is the one in Discord
// (api/_lantern_page.js through /api/dashboard): the same beacon, and the player's own
// XP and album (the cooldown is shared by everyone).
//
// - The beacon is checked every 30 seconds while the page is in view (not while it's hidden),
//   and after every stoke or claim. Between checks the oil burns down here, from the server's
//   numbers, so the bar moves without asking.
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
//   spare copy can be rerolled from the sticker's own view.

const API = '/api/dashboard';
const CHECK_MS = 30 * 1000;
const t = (key, vars) => window.t(`lantern.${key}`, vars);
const tn = (key, n, vars) => window.tn(`lantern.${key}`, n, vars);
const $ = (id) => document.getElementById(id);
const esc = (s) => window.escapeHtml?.(s) ?? String(s ?? '');
const ic = (name) => (window.uiIcon ? window.uiIcon(name) : '');
const RANK_ORDER = { relic: 0, epic: 1, rare: 2, uncommon: 3, common: 4 };
const TYPE_ORDER = { R5: 0, R4: 1, R3: 2, R2: 3, R1: 4 };
const SORT_KEY = 'lantern-sort';
// Themes (owner, 2026-12-15): each has its own four brazier pictures and, but for Classic, a
// scene behind the brazier (_css/portal/77-lantern.css). The server says which is on.
const THEMES = ['classic', 'christmas', 'newyear'];
const brazierSrc = (theme, st) =>
  `/images/lantern/${theme !== 'classic' ? `${theme}/` : ''}brazier-${st}.webp`;
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const state = {
  data: null, // the last answer: { now, set, stickers, beacon, me }
  skew: 0, // the server's clock minus this one's
  got: 0, // when (here) the last answer came
  busy: false,
  timer: 0,
  failed: 0,
  place: null, // the player's place in WLO ({ place, of }), from the last answer that had it
  sort: 'type',
};

function stored(key) {
  try {
    const v = localStorage.getItem(key);
    return v && v !== 'undefined' && v !== 'null' ? v : '';
  } catch {
    return '';
  }
}

async function api(method, body, { place = false } = {}) {
  const init = {
    method,
    headers: { Authorization: `Bearer ${stored('auth-session')}` },
    cache: 'no-store',
  };
  let url = `${API}?lantern=1${place ? '&place=1' : ''}`;
  if (method === 'POST') {
    url = API;
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, json };
}

// --- Time in words ---

const lang = () => document.documentElement.lang || 'en';
const serverNow = () => Date.now() + state.skew;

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
function length(ms) {
  const unit = (n, u) =>
    new Intl.NumberFormat(lang(), { style: 'unit', unit: u, unitDisplay: 'long' }).format(n);
  const min = Math.max(1, Math.round(ms / 60000));
  if (min < 90) return unit(min, 'minute');
  const h = Math.round(min / 60);
  if (h < 48) return unit(h, 'hour');
  return unit(Math.round(h / 24), 'day');
}

// --- The beacon ---

const fuelNow = () => {
  const b = state.data?.beacon;
  if (!b) return 0;
  return Math.max(0, b.fuel - (Date.now() - state.got) * b.burn);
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
    if (on && !img.getAttribute('src')) img.src = img.dataset.src;
    img.classList.toggle('is-on', on);
  });
  $('ln-state').textContent = t(`state_${now}`);
  $('ln-bonus').hidden = now !== 'roaring';
  $('ln-oil').textContent = t('oil', { n });
  const fill = $('ln-fill');
  fill.style.width = `${Math.min(100, fuel)}%`;
  fill.classList.toggle('is-low', fuel > 0 && fuel < 25);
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
  const until = lit && b.next > serverNow() ? b.next : 0;
  const twice = lit && Boolean(b.last?.mine);
  const wait = Boolean(until) || twice;
  const stokeBtn = $('ln-stoke');
  stokeBtn.disabled = Boolean(wait) || state.busy;
  $('ln-brazier').disabled = Boolean(wait) || state.busy;
  $('ln-stoke-text').textContent = until
    ? t('stoke_wait', { when: relative(until) })
    : twice
      ? t('stoke_others')
      : lit
        ? t('stoke_now', { n: b.stokeFuel })
        : t('relight_now', { n: b.relightFuel });
  if (b.last)
    $('ln-last').textContent = t('fact_last_value', {
      name: b.last.name,
      when: relative(b.last.at),
    });
  embers.level = now === 'roaring' ? 1 : now === 'steady' ? 0.55 : now === 'smoldering' ? 0.18 : 0;
  embers.start?.();
}

/** Everything else, after each answer from the server. */
function draw() {
  const d = state.data;
  const b = d.beacon;
  $('ln-ribbon').textContent = t('ribbon', {
    tag: d.set.alliance,
    set: d.set.name,
    level: b.level,
  });
  // At the top level (30) there's no next one
  $('ln-next').textContent =
    b.nextAt == null ? t('fact_next_top') : tn('fact_next_value', b.nextAt - b.stokes);
  $('ln-last').textContent = b.last
    ? t('fact_last_value', { name: b.last.name, when: relative(b.last.at) })
    : '—';
  $('ln-hint').textContent = t('hint_shared', {
    every: length(b.cooldown),
    chance: Math.round(b.dropChance * 1000) / 10,
  });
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
    if (!had) announce(t('drop_announce'));
  }
  // The player's level
  const me = d.me;
  $('ln-me-level').textContent = String(me.level);
  $('ln-me-xp').textContent = t('my_xp', { into: me.into, need: me.need, next: me.level + 1 });
  $('ln-xp-fill').style.width = `${Math.round((me.into / me.need) * 100)}%`;
  drawTheme();
  drawProfile();
  drawShop();
  drawAlbum();
  $('ln-test').hidden = !d.test;
  tick();
}

// --- The album ---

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

function drawAlbum() {
  const d = state.data;
  const mine = d.me.stickers || {};
  const byRarity = (a, b) =>
    RANK_ORDER[a.rarity] - RANK_ORDER[b.rarity] ||
    (TYPE_ORDER[a.rank] ?? 9) - (TYPE_ORDER[b.rank] ?? 9) ||
    a.name.localeCompare(b.name);
  const byType = (a, b) =>
    (TYPE_ORDER[a.rank] ?? 9) - (TYPE_ORDER[b.rank] ?? 9) ||
    RANK_ORDER[a.rarity] - RANK_ORDER[b.rarity] ||
    a.name.localeCompare(b.name);
  // Guests (players from other alliances) have their own book below, never on these pages
  const own = d.stickers.filter((s) => !s.guest);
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
  $('ln-tag-1').textContent = `[${d.set.alliance}]`;
  const slot = (s) => {
    const got = mine[s.id];
    const pic = s.image
      ? `<img src="/images/lantern/stickers/${encodeURIComponent(s.id)}.webp" alt="" loading="lazy" decoding="async">`
      : shield;
    const name = got ? esc(s.name) : t('missing');
    const label = got
      ? `${s.name}, ${rarityName(s.rarity)}${got.shiny ? `, ${t('shiny_word')}` : ''}`
      : `${t('missing')}, ${rarityName(s.rarity)}`;
    return `<li class="ln-slot${got ? ' is-owned' : ''}${got?.shiny ? ' is-shiny' : ''}">
      <button type="button" class="ln-slot-btn" data-id="${esc(s.id)}" aria-label="${esc(label)}"${got ? '' : ' disabled'}>
        <span class="ln-art">${pic}${got?.n > 1 ? `<span class="ln-count">${esc(t('owned_count', { n: got.n }))}</span>` : ''}${got?.shiny ? `<span class="ln-star">${ic('sparkles')}</span>` : ''}</span>
        <span class="ln-crown-row">${s.rank === 'R5' ? crown : ''}</span>
        <span class="ln-name${s.name.length > 12 ? ' is-long' : ''}">${name}</span>
        <span class="ln-rarity ln-r-${esc(s.rarity)}">${esc(rarityName(s.rarity))}</span>
      </button>
    </li>`;
  };
  $('ln-grid-1').innerHTML = pageOne.map(slot).join('');
  $('ln-grid-2').innerHTML = pageTwo.map(slot).join('');
  // Each guest alliance: a loose leaf of its own, in the chosen order
  // (guest alliances in tag order, then the guests from other servers)
  const tags = [...new Set(d.stickers.filter((s) => s.guest).map((s) => s.guest))].sort(
    (a, b) => (a === 'afar') - (b === 'afar') || a.localeCompare(b),
  );
  const guests = $('ln-guests');
  guests.hidden = !tags.length;
  guests.innerHTML = tags
    .map((tag) => {
      const set = d.stickers
        .filter((s) => s.guest === tag)
        .sort(state.sort === 'rarity' ? byRarity : byType);
      const held = set.filter((s) => mine[s.id]).length;
      const afar = tag === 'afar';
      const title = afar ? t('guests_afar_title') : t('guests_title', { tag });
      const note = afar ? t('guests_afar_note') : t('guests_note', { tag, own: d.set.alliance });
      return `<section class="ln-guest${afar ? ' is-afar' : ''}" aria-label="${esc(title)}">
        <div class="ln-page-meta"><span>${esc(title)}</span><span>${esc(t('guests_count', { have: held, all: set.length }))}</span></div>
        <p class="ln-guest-note">${esc(note)}</p>
        <ul class="ln-grid ln-guest-grid">${set.map(slot).join('')}</ul>
      </section>`;
    })
    .join('');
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
  $('ln-me-rank').textContent = t(`title_${me.title || 'kindling'}`);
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

/** The Hearth's upgrades with their progress, and the boosters, with what the player can do. */
function drawShop() {
  const d = state.data;
  const shop = d.shop;
  if (!shop) return;
  const coins = d.me.coins || 0;
  $('ln-shop-coins').textContent = tn('coins', coins);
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
    if (state.data) drawShop();
  }
}

/** Rerolling from the sticker's view: a plain copy, or the Shiny one (for a Shiny). */
function drawReroll(s, got) {
  const box = $('ln-reroll');
  const shop = state.data.shop;
  const cost = shop?.rerollCost?.[s.rarity];
  const others = state.data.stickers.some((x) => x.id !== s.id && x.rarity === s.rarity);
  box.hidden = !(got.n > 1 && cost);
  if (box.hidden) return;
  const coins = state.data.me.coins || 0;
  const plain = got.n - (got.shiny || 0);
  const btn = (shiny, label) =>
    `<button type="button" class="btn ln-reroll-btn${shiny ? ' is-shiny' : ''}" data-id="${esc(s.id)}" data-shiny="${shiny ? 1 : ''}"${coins >= cost && others ? '' : ' disabled'}>${coinsBtn(label)}</button>`;
  box.innerHTML = `<p class="ln-reroll-note">${esc(others ? t('reroll_note', { rarity: rarityName(s.rarity) }) : t('reroll_lone'))}</p>
    <div class="ln-reroll-row">${plain > 0 ? btn(false, t('reroll_btn', { cost })) : ''}${got.shiny ? btn(true, t('reroll_shiny_btn', { cost })) : ''}</div>
    ${coins < cost && others ? `<p class="ln-reroll-note">${esc(t('too_poor', { cost, coins }))}</p>` : ''}`;
}

async function doReroll(btn) {
  const id = btn.dataset.id;
  const before = state.data.me;
  const out = await shopAction(
    { action: 'lantern-reroll', sticker: id, shiny: Boolean(btn.dataset.shiny) },
    'ln-inspect-toast',
  );
  if (!out) return;
  const old = state.data.stickers.find((x) => x.id === id);
  if (out.result === 'poor')
    return say([t('too_poor', { cost: out.cost, coins: out.coins })], 'bad', 'ln-inspect-toast');
  if (out.result !== 'ok') {
    inspect(id); // the copies as they are now
    return say([t('reroll_gone', { name: old?.name || id })], 'bad', 'ln-inspect-toast');
  }
  const s = state.data.stickers.find((x) => x.id === out.sticker);
  const rarity = `${rarityName(out.rarity)}${out.shiny ? `, ${t('shiny_word')}` : ''}`;
  say(
    [
      t('rerolled', { old: old?.name || id, name: s?.name || out.sticker, rarity, xp: out.xp }),
      out.duplicate ? t('reroll_was_dupe') : '',
      out.boost ? t('boosted', { mult: num(out.boost.mult) }) : '',
      levelUp(before, state.data.me),
    ],
    'ok',
    'ln-inspect-toast',
  );
  // The new sticker, in the same view
  inspect(out.sticker, { fresh: true });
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
  if (app.dataset.lnTheme !== id) {
    app.dataset.lnTheme = id;
    document.querySelectorAll('.ln-layer').forEach((img) => {
      img.dataset.src = brazierSrc(id, img.dataset.state);
      img.removeAttribute('src');
    });
  }
  $('ln-theme-row').hidden = !theme.canSet;
  if (theme.canSet && document.activeElement !== $('ln-theme')) $('ln-theme').value = theme.mode;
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
function stickerArt(s, got) {
  const id = encodeURIComponent(s.id);
  if (s.shinyFx && got.shiny && !stillMotion()) {
    return `<span class="ln-fx"><img src="/images/lantern/stickers/shiny/${id}-base.webp" alt=""><img class="ln-fx-top" src="/images/lantern/stickers/shiny/${id}-fx.webp" alt=""></span>`;
  }
  return `<img src="/images/lantern/stickers/${id}.webp" alt="">`;
}

function inspect(id, { fresh = false } = {}) {
  const d = state.data;
  const s = d.stickers.find((x) => x.id === id);
  const got = d.me.stickers?.[id];
  if (!s || !got) return;
  const dlg = $('ln-inspect');
  dlg.classList.toggle('is-shiny', Boolean(got.shiny));
  $('ln-inspect-art').innerHTML = s.image ? stickerArt(s, got) : shield;
  $('ln-inspect-name').textContent = s.name;
  const parts = [
    ...(s.guest ? [s.guest === 'afar' ? t('guest_afar') : t('guest_of', { tag: s.guest })] : []),
    s.rank === 'R5' ? t('rank_r5') : s.rank,
    rarityName(s.rarity),
    tn('inspect_have', got.n),
  ];
  if (got.shiny) parts.push(t('shiny_count', { n: got.shiny }));
  $('ln-inspect-meta').textContent = (fresh ? `${t('reroll_new')} · ` : '') + parts.join(' · ');
  drawReroll(s, got);
  if (!fresh) say([], '', 'ln-inspect-toast');
  if (typeof dlg.showModal === 'function' && !dlg.open) dlg.showModal();
}

// --- Stoke and claim ---

function say(lines, tone = '', where = 'ln-toast') {
  const toast = $(where);
  toast.textContent = lines.filter(Boolean).join(' ');
  toast.dataset.tone = tone;
}
function announce(text) {
  $('ln-announce').textContent = '';
  setTimeout(() => ($('ln-announce').textContent = text), 50);
}

const levelUp = (before, after) =>
  after && before && after.level > before.level ? t('level_up', { level: after.level }) : '';

async function act(action) {
  if (state.busy) return;
  state.busy = true;
  tick();
  const before = state.data?.me;
  try {
    const { ok, json } = await api('POST', { action: `lantern-${action}` });
    if (!ok || !json.beacon) {
      say([json.error || t('failed')], 'bad');
      return;
    }
    take(json);
    const r = json.result || {};
    if (action === 'stoke') {
      if (r.wait === 'twice') say([t('wait_twice')]);
      else if (r.wait) say([t('wait_cooldown', { when: relative(r.until) })]);
      else {
        flare();
        say(
          [
            r.relit ? t('you_relit', { xp: r.xp }) : t('you_stoked', { n: r.added, xp: r.xp }),
            r.flared ? t('flared') : '',
            r.boost ? t('boosted', { mult: num(r.boost.mult) }) : '',
            r.coins ? tn('coins_gained', r.coins) : '',
            r.levelUp ? t('beacon_up', { level: r.levelUp }) : '',
            r.dropped ? t('you_dropped') : '',
            levelUp(before, json.me),
          ],
          'ok',
        );
      }
    } else if (r.gone) {
      say([r.lastClaim ? t('too_late', { name: r.lastClaim.name }) : t('too_late_nobody')]);
    } else {
      const s = json.stickers.find((x) => x.id === r.sticker);
      const rarity = `${rarityName(r.rarity || s?.rarity || 'common')}${r.shiny ? `, ${t('shiny_word')}` : ''}`;
      say(
        [
          t(r.duplicate ? 'claimed_dupe' : 'claimed_new', {
            name: s?.name || r.sticker,
            rarity,
            xp: r.xp,
          }),
          r.boost ? t('boosted', { mult: num(r.boost.mult) }) : '',
          levelUp(before, json.me),
        ],
        'ok',
      );
      const slot = document.querySelector(`.ln-slot-btn[data-id="${CSS.escape(r.sticker)}"]`);
      slot?.closest('.ln-slot')?.classList.add('is-new');
    }
  } catch {
    say([t('failed')], 'bad');
  } finally {
    state.busy = false;
    tick();
    if (state.data) drawShop(); // its buttons wait while a stoke or claim is on its way
  }
}

/** The test panel (Stewards on the test site): a change, then the beacon as it is now. */
async function test(btn) {
  const what = btn.dataset.test;
  if (
    what === 'wipe' &&
    !(await window.siteDialog.confirm(t(`test_wipe_${btn.dataset.value}_confirm`), {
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
    } else say([t('test_done')], 'ok');
  } catch {
    say([t('failed')], 'bad');
  } finally {
    btn.disabled = false;
  }
}

// --- Checking the beacon ---

function take(json) {
  state.data = json;
  state.got = Date.now();
  state.skew = json.now - state.got;
  state.failed = 0;
  $('ln-status').hidden = true;
  draw();
}

async function check() {
  clearTimeout(state.timer);
  if (document.hidden) return;
  try {
    // The place in WLO only on the first look (then after the player's own stokes and claims)
    const { ok, status, json } = await api('GET', null, { place: !state.place });
    if (status === 401) return gate('signed-out');
    if (status === 403) return gate('not-wlo');
    if (!ok || !json.beacon) throw new Error(json.error || String(status));
    gate('');
    take(json);
  } catch (err) {
    state.failed += 1;
    const msg = $('ln-status');
    msg.textContent = t('load_failed');
    msg.hidden = false;
    console.warn('Lantern:', err.message || err);
  }
  state.timer = setTimeout(check, CHECK_MS * Math.min(4, 1 + state.failed));
}

function gate(which) {
  $('ln-signed-out').hidden = which !== 'signed-out';
  $('ln-not-wlo').hidden = which !== 'not-wlo';
  $('ln-body').hidden = which !== '';
}

// --- Embers over the brazier ---

const embers = { level: 0, parts: [], raf: 0 };
function runEmbers() {
  const canvas = $('ln-embers');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const frame = () => {
    embers.raf = 0;
    if (document.hidden || calm() || (!embers.level && !embers.parts.length)) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(canvas.clientWidth * dpr);
    const ch = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const w = cw;
    const h = ch;
    const scale = w / 300;
    if (Math.random() < embers.level * 0.45 && embers.parts.length < 60) {
      embers.parts.push({
        x: w * (0.38 + Math.random() * 0.24),
        y: h * 0.5,
        vx: (Math.random() - 0.5) * 0.5 * scale,
        vy: -(0.6 + Math.random() * 1.1) * scale,
        life: 1,
        r: (0.8 + Math.random() * 1.8) * scale,
      });
    }
    ctx.clearRect(0, 0, w, h);
    embers.parts = embers.parts.filter((p) => p.life > 0);
    for (const p of embers.parts) {
      p.x += p.vx + Math.sin(p.life * 9) * 0.3 * scale;
      p.y += p.vy;
      p.life -= 0.012;
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.life > 0.6 ? '#fde68a' : p.life > 0.3 ? '#fb923c' : '#b45309';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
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
  const w = canvas.width;
  const h = canvas.height;
  const scale = w / 300;
  for (let i = 0; i < 24; i++) {
    embers.parts.push({
      x: w * (0.4 + Math.random() * 0.2),
      y: h * 0.5,
      vx: (Math.random() - 0.5) * 2.4 * scale,
      vy: -(1.2 + Math.random() * 2.2) * scale,
      life: 1,
      r: (1 + Math.random() * 2) * scale,
    });
  }
  embers.start?.();
}

// --- Start ---

function start() {
  if (!stored('auth-session')) {
    gate('signed-out');
  } else {
    $('ln-status').textContent = t('loading');
    $('ln-status').hidden = false;
    check();
  }
  $('ln-sign-in').addEventListener('click', () => window.triggerDiscordLogin?.());
  $('ln-stoke').addEventListener('click', () => act('stoke'));
  $('ln-brazier').addEventListener('click', () => act('stoke'));
  $('ln-drop').addEventListener('click', () => act('claim'));
  document.querySelectorAll('[data-test="oil"]').forEach((btn) => {
    btn.textContent = t('test_oil', { n: btn.dataset.value });
  });
  $('ln-test').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-test]');
    if (btn) test(btn);
  });
  state.sort = stored(SORT_KEY) === 'rarity' ? 'rarity' : 'type';
  $('ln-theme').addEventListener('change', (e) => pickTheme(e.target));
  document.querySelector('.ln-sort').addEventListener('click', (e) => {
    const btn = e.target.closest('.ln-sort-btn');
    if (btn) setSort(btn.dataset.sort);
  });
  document.querySelector('.ln-journal').addEventListener('click', (e) => {
    const btn = e.target.closest('.ln-slot-btn');
    if (btn && !btn.disabled) inspect(btn.dataset.id);
  });
  $('ln-inspect').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) return e.currentTarget.close();
    const btn = e.target.closest('.ln-reroll-btn');
    if (btn && !btn.disabled) doReroll(btn);
  });
  document.querySelector('.ln-shop').addEventListener('click', (e) => {
    const g = e.target.closest('.ln-give');
    if (g && !g.disabled) return give(g);
    const b = e.target.closest('.ln-buy');
    if (b && !b.disabled) buy(b);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return clearTimeout(state.timer);
    check();
    embers.start?.();
  });
  setInterval(() => !document.hidden && tick(), 1000);
  runEmbers();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
