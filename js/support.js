/**
 * js/support.js
 * The tip jar: the lantern on the Support page (support.html) and the strip on the Home page
 * (_includes/tip_strip.html), filled from /api/proposal?tip_jar=1 (api/_tip_jar.js).
 * Ko-fi is only a link that opens in a new tab: no Ko-fi code runs on this site.
 */
(() => {
  const TIER_TEXT = { bot: 'tier_bot', site: 'tier_site', dev: 'tier_dev' };
  const GLASS = 'M74 112 C40 150 38 236 64 284 L156 284 C182 236 180 150 146 112 Z';
  const TOP = 116;
  const BOTTOM = 284;
  let uid = 0;

  const t = (key, vars) => window.t(`support.${key}`, vars);
  const esc = (v) => window.escapeHtml(v);
  const lang = () => document.documentElement.lang || 'en';

  /** Pence as money in the reader's style: £5, £12.50. */
  function money(pence, currency = 'GBP') {
    const whole = pence % 100 === 0;
    try {
      return new Intl.NumberFormat(lang(), {
        style: 'currency',
        currency,
        minimumFractionDigits: whole ? 0 : 2,
        maximumFractionDigits: whole ? 0 : 2,
      }).format(pence / 100);
    } catch (e) {
      return `£${(pence / 100).toFixed(whole ? 0 : 2)}`;
    }
  }

  function monthName(month) {
    try {
      return new Intl.DateTimeFormat(lang(), {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${month}-01T00:00:00Z`));
    } catch (e) {
      return month;
    }
  }

  /** The lantern: oil (the theme's accent colour) up to pct, a tick at each tier's end. */
  function lantern(pct, ticks, lit) {
    const id = `jar${++uid}`;
    const y = (f) => BOTTOM - (BOTTOM - TOP) * f;
    const oil = y(pct).toFixed(1);
    const tip = 66 - 30 * Math.max(pct, 0.3);
    const marks = ticks
      .map(
        ([f, label]) =>
          `<line x1="168" x2="198" y1="${y(f).toFixed(1)}" y2="${y(f).toFixed(1)}" class="jar-tick"/>` +
          `<text x="204" y="${(y(f) + 4).toFixed(1)}" class="jar-tick-label">${esc(label)}</text>`,
      )
      .join('');
    return `<svg class="jar-svg${lit ? ' is-lit' : ''}" viewBox="0 0 260 320" role="img" aria-label="${esc(t('aria', { pct: Math.round(pct * 100) }))}">
  <defs><clipPath id="${id}-glass"><path d="${GLASS}"/></clipPath>
  <radialGradient id="${id}-glow"><stop offset="0" stop-color="var(--jar-flame)" stop-opacity=".55"/><stop offset="1" stop-color="var(--jar-flame)" stop-opacity="0"/></radialGradient></defs>
  <circle cx="110" cy="56" r="${(22 + 48 * pct).toFixed(0)}" fill="url(#${id}-glow)" class="jar-glow"/>
  <path d="M40 292 L40 150 Q40 96 78 84 M180 292 L180 150 Q180 96 142 84" class="jar-handle"/>
  <path d="M84 30 Q110 4 136 30" class="jar-handle"/>
  <path d="M110 ${tip.toFixed(0)} C${(122 + 6 * pct).toFixed(0)} ${(62 - 8 * pct).toFixed(0)} ${(124 + 4 * pct).toFixed(0)} 76 110 82 C${(96 - 4 * pct).toFixed(0)} 76 ${(98 - 6 * pct).toFixed(0)} ${(62 - 8 * pct).toFixed(0)} 110 ${tip.toFixed(0)} Z" class="jar-flame"/>
  <path d="M82 30 L138 30 L146 44 L74 44 Z" class="jar-cap"/>
  <rect x="104" y="80" width="12" height="12" rx="2" class="jar-wick"/>
  <path d="M78 112 L84 92 L136 92 L142 112 Z" class="jar-cap"/>
  <g clip-path="url(#${id}-glass)">
    <rect x="30" y="100" width="170" height="200" class="jar-empty"/>
    <path class="jar-oil" d="M30 ${oil} q21 -5 42 0 t42 0 t42 0 t42 0 V300 H30 Z"/>
    <path class="jar-oil-shine" d="M30 ${oil} q21 -5 42 0 t42 0 t42 0 t42 0 v5 q-21 5 -42 0 t-42 0 t-42 0 t-42 0 Z"/>
  </g>
  <path d="${GLASS}" class="jar-glass"/>
  <path d="M70 140 Q56 200 70 256" class="jar-gleam"/>
  <path d="M34 284 L186 284 L192 304 L28 304 Z" class="jar-cap"/>
  ${marks}
</svg>`;
  }

  // The painted lantern (Gemini, owner 2026-12-21; cut into layers from one picture, so they
  // line up): images/support/. The glass runs from GLASS_Y[0] to GLASS_Y[1] of the picture's height.
  const ART = '/images/support/';
  const GLASS_Y = [0.4899, 0.7543];

  /**
   * The painted lantern: oil in the theme's colour behind the glass. Once lit, the flame burns
   * inside the glass (behind its wires and grime), takes the oil's colour below the oil's top,
   * and glows through the oil; the light on the metal and the smoke take the oil's colour too.
   */
  function painted(pct, ticks, lit) {
    const at = (f) => (100 * (GLASS_Y[1] - (GLASS_Y[1] - GLASS_Y[0]) * f)).toFixed(2);
    const marks = ticks
      .map(([f, label]) => `<span class="jar-mark" style="top:${at(f)}%">${esc(label)}</span>`)
      .join('');
    return `<div class="jar-paint${lit ? ' is-lit' : ''}" role="img" aria-label="${esc(
      t('aria', { pct: Math.round(pct * 100) }),
    )}" style="--fill:${pct.toFixed(3)};--oil-top:${at(pct)}%;--oil-empty:${at(0)}%">
  <div class="jar-p-smoke"></div>
  <img class="jar-p-inside" src="${ART}inside.webp" alt="">
  <div class="jar-p-oil"><i></i></div>
  <img class="jar-p-flame" src="${ART}flame.webp" alt="">
  <div class="jar-p-oil jar-p-tint"><i></i></div>
  <div class="jar-p-oil jar-p-glow"></div>
  <img class="jar-p-front" src="${ART}front.webp" alt="">
  <div class="jar-p-lit"></div>
  ${marks}
</div>`;
  }

  /** The painted lantern, or the drawn one if a picture can't load. */
  function drawLantern(art, pct, ticks, lit, rise = true) {
    art.innerHTML = painted(pct, ticks, lit);
    // The oil rises from empty to the month's level once the page shows it
    const paint = art.querySelector('.jar-paint');
    if (rise && paint && pct > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      paint.classList.add('is-empty');
      requestAnimationFrame(() => requestAnimationFrame(() => paint.classList.remove('is-empty')));
    }
    let fell = false;
    art.querySelectorAll('img').forEach((img) =>
      img.addEventListener('error', () => {
        if (fell) return;
        fell = true;
        art.innerHTML = lantern(pct, ticks, lit);
      }),
    );
  }

  // The flame lights once the bot and the website are covered (owner, 2026-12-21)
  const LIGHT_AFTER = 'site';
  function lightAt(jar) {
    let sum = 0;
    for (const tier of jar.tiers) {
      sum += tier.pence;
      if (tier.key === LIGHT_AFTER) return sum;
    }
    return 0;
  }

  /**
   * The tiers as one stacked bar, read from the bottom: each tier a section (its height by its
   * amount, never too small to read), in the theme's chart colours, filled as far as its share
   * of the month's tips reaches, with a tick at its top once covered.
   */
  function tierStack(jar) {
    let before = 0;
    const rows = jar.tiers.map((tier, i) => {
      const got = Math.max(0, Math.min(tier.pence, jar.filled - before));
      before += tier.pence;
      const done = got >= tier.pence;
      const name = TIER_TEXT[tier.key] || tier.key;
      return {
        fr: tier.pence,
        html: `<li class="jar-tier jar-c${i % 3}${done ? ' is-done' : ''}">
  <span class="jar-seg"><i style="height:${((100 * got) / tier.pence).toFixed(1)}%"></i><b class="jar-tick-mark" aria-hidden="true">${done ? '✓' : ''}</b></span>
  <div class="jar-tier-text">
    <div class="jar-tier-head"><span>${done ? '✓ ' : ''}${esc(t(name))}</span><span>${esc(
      done ? t('tier_done') : t('tier_progress', { got: money(got), need: money(tier.pence) }),
    )}</span></div>
    <small>${esc(t(`${name}_why`))}</small>
  </div>
</li>`,
      };
    });
    // Top to bottom on screen: the last tier first
    rows.reverse();
    // About 300px in all, shared by amount; a short tier still as tall as its text
    const total = rows.reduce((n, r) => n + r.fr, 0) || 1;
    const sizes = rows
      .map((r) => `minmax(min-content, ${Math.round((300 * r.fr) / total)}px)`)
      .join(' ');
    return `<ol class="jar-stack" style="grid-template-rows:${sizes}">${rows
      .map((r) => r.html)
      .join('')}</ol>`;
  }

  function drawJar(box, jar, rise = true) {
    const kofi = box.dataset.kofi || '';
    const pct = jar.goal ? Math.min(1, jar.filled / jar.goal) : 0;
    let sum = 0;
    const ticks = jar.tiers.map((tier) => {
      sum += tier.pence;
      return [sum / jar.goal, money(sum)];
    });
    drawLantern(
      box.querySelector('.jar-art'),
      pct,
      ticks,
      jar.filled > 0 && jar.filled >= lightAt(jar),
      rise,
    );
    const full = jar.filled >= jar.goal;
    const action = full
      ? `<p class="jar-full">${esc(t('full'))}</p><p class="jar-note">${esc(t('full_note'))}</p>`
      : kofi
        ? `<a class="jar-tip" href="https://ko-fi.com/${encodeURIComponent(kofi)}" target="_blank" rel="noopener noreferrer">${esc(t('tip'))}</a><p class="jar-note">${esc(t('note'))}</p>`
        : `<p class="jar-full">${esc(t('tip_soon'))}</p>`;
    const extras = [
      jar.carried ? t('carried', { amount: money(jar.carried) }) : '',
      jar.surplus ? t('surplus', { amount: money(jar.surplus) }) : '',
    ]
      .filter(Boolean)
      .map((s) => `<p class="jar-sub">${esc(s)}</p>`)
      .join('');
    box.querySelector('.jar-info').innerHTML = `
<p class="jar-total">${esc(money(jar.filled))} <small>${esc(t('of_goal', { goal: money(jar.goal) }))}</small></p>
<p class="jar-sub">${esc(t('month', { month: monthName(jar.month) }))}</p>
${extras}
${jar.tiers.length ? tierStack(jar) : ''}
${action}`;
  }

  function drawStrip(strip, jar) {
    const pct = jar.goal ? Math.min(1, jar.filled / jar.goal) : 0;
    strip.querySelector('.jar-bar i').style.width = `${(pct * 100).toFixed(0)}%`;
    strip.querySelector('.jar-strip-sum').textContent =
      `${money(jar.filled)} ${t('of_goal', { goal: money(jar.goal) })}`;
    strip.hidden = false;
  }

  function isSteward() {
    try {
      return (
        Boolean(localStorage.getItem('auth-session')) &&
        localStorage.getItem('auth-steward') === 'true'
      );
    } catch (e) {
      return false;
    }
  }

  /**
   * Stewards only (owner, 2026-12-21): a folded panel under the jar to see it at any fill level,
   * as everyone else would. Only this page changes, in this browser: nothing is saved or sent.
   */
  function stewardPreview(box, jar) {
    if (!isSteward() || box.parentNode.querySelector('.jar-steward')) return;
    const top = jar.goal + 1000; // a little past full, to see a surplus
    let sum = 0;
    const stops = [[0, t('steward_empty')]].concat(
      jar.tiers.map((tier) => {
        sum += tier.pence;
        return [sum, money(sum)];
      }),
    );
    const panel = document.createElement('details');
    panel.className = 'jar-steward';
    panel.innerHTML = `<summary>${esc(t('steward_title'))}</summary>
<p class="jar-note">${esc(t('steward_note'))}</p>
<label class="jar-steward-row"><span class="jar-steward-amount"></span>
  <input type="range" min="0" max="${top}" step="50" value="${Math.min(top, jar.received ?? jar.filled)}"></label>
<div class="jar-steward-row">${stops
      .map(([p, label]) => `<button type="button" data-p="${p}">${esc(label)}</button>`)
      .join('')}<button type="button" data-p="${top}">${esc(t('steward_surplus'))}</button>
  <button type="button" data-real="1">${esc(t('steward_real'))}</button></div>`;
    box.after(panel);
    const range = panel.querySelector('input');
    const amount = panel.querySelector('.jar-steward-amount');
    const show = (pence, real) => {
      range.value = String(pence);
      amount.textContent = real ? t('steward_now', { amount: money(pence) }) : money(pence);
      drawJar(
        box,
        real
          ? jar
          : {
              ...jar,
              filled: Math.min(jar.goal, pence),
              received: pence,
              surplus: Math.max(0, pence - jar.goal),
              carried: 0,
            },
        false,
      );
    };
    amount.textContent = t('steward_now', { amount: money(jar.received ?? jar.filled) });
    range.addEventListener('input', () => show(Number(range.value)));
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.real) show(jar.received ?? jar.filled, true);
      else show(Number(b.dataset.p));
    });
  }

  async function start() {
    const box = document.getElementById('tip-jar');
    const strip = document.getElementById('tip-strip');
    if ((!box && !strip) || (box || strip).dataset.jarStarted) return;
    (box || strip).dataset.jarStarted = '1';
    let jar = null;
    try {
      const res = await fetch('/api/proposal?tip_jar=1');
      if (res.ok) jar = await res.json();
    } catch (e) {
      jar = null;
    }
    const ok = jar && Array.isArray(jar.tiers) && jar.goal > 0;
    if (box) {
      if (ok) drawJar(box, jar);
      else {
        // The total couldn't be read: still offer the link
        drawJar(box, {
          month: new Date().toISOString().slice(0, 7),
          goal: 1,
          filled: 0,
          tiers: [],
        });
        box.querySelector('.jar-total').remove();
        box.querySelector('.jar-sub').textContent = t('failed');
      }
    }
    if (box && ok) stewardPreview(box, jar);
    if (strip && ok) drawStrip(strip, jar);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  document.addEventListener('turbo:load', start);
})();
