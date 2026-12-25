/**
 * js/support.js
 * The tip jar: the lantern on the Support page (support.html), filled from /api/proposal?tip_jar=1 (api/_tip_jar.js).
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

  // Drawn on one canvas (2026-12-23). It was a stack of page layers at first, the browser
  // masking and blending them; a phone's browser, redrawing them piece by piece while the page
  // scrolled, could leave a mask or a layer out (the smoke as a plain rectangle, the flame and
  // the lantern's top missing). One canvas is one picture: drawn whole or not at all.
  // The canvas reaches past the picture (480 × 1000), for the smoke round it.
  const LW = 480;
  const LH = 1000;
  const PAD_X = 72;
  const PAD_TOP = 40;
  const U = LW / 210; // the layers' sizes were set for a picture 210 pixels wide
  const FILES = [
    'inside',
    'flame',
    'front',
    'glass',
    'light',
    'smoke',
    'oil-surface',
    'oil-inside',
  ];
  let artLoad = null;
  function loadArt() {
    if (!artLoad) {
      artLoad = Promise.all(
        FILES.map(
          (name) =>
            new Promise((ok, no) => {
              const im = new Image();
              im.onload = () => ok(im);
              im.onerror = no;
              im.src = `${ART}${name}.webp`;
            }),
        ),
      ).then((list) => Object.fromEntries(FILES.map((name, i) => [name, list[i]])));
      artLoad.catch(() => {
        artLoad = null;
      });
    }
    return artLoad;
  }

  /** The oil's colour (the theme's accent) as [r, g, b], read from the page. */
  function oilColour(paint) {
    const c = getComputedStyle(paint.querySelector('.jar-probe')).color;
    const n = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    if (n.length < 3) return [59, 154, 217];
    return c.startsWith('color(') ? n.map((v) => Math.round(v * 255)) : n;
  }
  const mixed = (a, b, share) => a.map((v, i) => Math.round(v * share + b[i] * (1 - share)));
  const css = (c, alpha = 1) => `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
  const WHITE = [255, 255, 255];
  const BLACK = [0, 0, 0];

  /** A picture's shape (its see-through) filled with one colour. */
  function tinted(img, colour) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = css(colour);
    x.fillRect(0, 0, c.width, c.height);
    return c;
  }

  // The flame's flicker: [share of its 2.4 s, wider, taller, turn in degrees]
  const FLICK = [
    [0, 1, 1, -1],
    [0.4, 1.06, 0.96, 2],
    [0.7, 0.95, 1.05, -2],
    [1, 1, 1, -1],
  ];
  function flick(now) {
    const p = (now / 2400) % 1;
    let i = 1;
    while (FLICK[i][0] < p) i++;
    const [p0, ...a] = FLICK[i - 1];
    const [p1, ...b] = FLICK[i];
    let k = (p - p0) / (p1 - p0);
    k = k * k * (3 - 2 * k);
    return a.map((v, j) => v + (b[j] - v) * k);
  }

  /**
   * Draws the painted lantern on its canvas and keeps it moving while it is on screen: oil in
   * the theme's colour behind the glass (Gemini's painted oil: a surface strip over an inside
   * tile, drifting opposite ways, swaying a little, a few bubbles rising), risen from empty to
   * `pct` on arrival. Once lit, the flame burns inside the glass (behind its wires and grime),
   * takes the oil's colour below the oil's top and glows through it; the light on the metal
   * and the smoke take the oil's colour too.
   */
  function runLantern(paint, art, pct, lit, rise) {
    const canvas = paint.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const layer = () => document.createElement('canvas');
    const oilC = layer();
    const maskC = layer();
    const spare = layer();
    const began = performance.now();
    const from = rise && pct > 0 && !calm ? 0 : pct;
    let colour = null;
    let smoke = null;
    let light = null;
    let k = 0; // canvas pixels to one of the picture's
    let seen = true;
    let raf = 0;
    let last = 0;

    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(paint.clientWidth * 1.3 * dpr));
      if (canvas.width !== w) {
        const h = Math.round((w * (LH + PAD_TOP)) / (LW + 2 * PAD_X));
        for (const c of [canvas, oilC, maskC, spare]) {
          c.width = w;
          c.height = h;
        }
      }
      k = canvas.width / (LW + 2 * PAD_X);
    }
    const wipe = (x) => {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
      x.clearRect(0, 0, canvas.width, canvas.height);
      x.setTransform(k, 0, 0, k, PAD_X * k, PAD_TOP * k);
    };
    // Another layer laid over a context, whole
    const lay = (x, c, mode = 'source-over', alpha = 1) => {
      x.save();
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = mode;
      x.globalAlpha = alpha;
      x.drawImage(c, 0, 0);
      x.restore();
    };

    function draw(a, now) {
      size();
      const c = oilColour(paint);
      if (!colour || c.join() !== colour.join()) {
        colour = c;
        smoke = tinted(a.smoke, mixed(c, WHITE, 0.7));
        light = tinted(a.light, mixed(c, WHITE, 0.75));
      }
      const t = calm ? 0 : now;
      const r = Math.min(1, (now - began) / 2200);
      const level = from + (pct - from) * (1 - (1 - r) ** 3);
      const on = lit ? 1 : 0;
      const top = LH * (GLASS_Y[1] - (GLASS_Y[1] - GLASS_Y[0]) * level) - 6 * U;
      const drift = (t / 24000) % 1;

      // The oil: its colours, then cut to its shape (the surface's swell, solid under it) and
      // to the glass. Wider than the glass, so its sway never shows an edge.
      const x0 = -LW * 0.65;
      const wide = LW * 1.3;
      const deep = LH * 1.1 - top;
      const sw = 200 * U;
      const sh = 25 * U;
      const tile = 170 * U;
      const place = (x) => {
        wipe(x);
        x.translate(LW / 2, top);
        x.rotate((Math.sin((t / 11000) * 2 * Math.PI) * 0.8 * Math.PI) / 180);
      };
      const strips = (x) => {
        for (let px = x0 + (drift - 1) * sw; px < x0 + wide; px += sw)
          x.drawImage(a['oil-surface'], px, 0, sw, sh);
      };
      const o = oilC.getContext('2d');
      place(o);
      const g = o.createLinearGradient(0, 0, 0, deep);
      g.addColorStop(0, css(colour));
      g.addColorStop(1, css(mixed(colour, BLACK, 0.45)));
      o.fillStyle = g;
      o.fillRect(x0, 0, wide, deep);
      o.globalCompositeOperation = 'soft-light';
      for (let px = x0 - drift * tile; px < x0 + wide; px += tile)
        for (let py = 0; py < deep; py += tile) o.drawImage(a['oil-inside'], px, py, tile, tile);
      o.globalCompositeOperation = 'hard-light';
      strips(o);
      // Small bubbles rising slowly through the thick oil
      o.globalCompositeOperation = 'source-over';
      o.globalAlpha = on ? 0.55 : 0.35;
      o.fillStyle = css(mixed(colour, WHITE, 0.3));
      const rise14 = (t / 14000) % 1;
      for (const [share, gap, at, rad] of [
        [0.42, 90 * U, 0.5, 1.8 * U],
        [0.58, 130 * U, 0.2, 1.4 * U],
      ])
        for (let py = 10 * U + (at - rise14) * gap; py < deep; py += gap) {
          if (py < 10 * U) continue;
          o.beginPath();
          o.arc(x0 + wide * share, py, rad, 0, 2 * Math.PI);
          o.fill();
        }
      const m = maskC.getContext('2d');
      place(m);
      strips(m);
      m.fillRect(x0, 8 * U, wide, deep);
      lay(o, maskC, 'destination-in');
      o.setTransform(k, 0, 0, k, PAD_X * k, PAD_TOP * k);
      o.globalAlpha = 1;
      o.globalCompositeOperation = 'destination-in';
      o.drawImage(a.glass, 0, 0, LW, LH);

      wipe(ctx);
      // Smoke and glow behind the lantern
      if (on) {
        ctx.globalAlpha = 0.3 + 0.6 * pct;
        ctx.drawImage(smoke, -PAD_X, LH * 0.75 - wide * 1.25, wide, wide * 1.25);
        ctx.globalAlpha = 1;
      }
      ctx.drawImage(a.inside, 0, 0, LW, LH);
      lay(ctx, oilC, 'source-over', 0.97);
      if (on) {
        // The flame, inside the glass
        const [fx, fy, turn] = flick(t);
        const fw = LW * 0.117;
        const fh = (fw * a.flame.naturalHeight) / a.flame.naturalWidth;
        ctx.save();
        ctx.translate(LW * 0.444 + fw / 2, LH * 0.563 + fh * 0.87);
        ctx.rotate((turn * Math.PI) / 180);
        ctx.scale(fx, fy);
        ctx.drawImage(a.flame, -fw / 2, -fh * 0.87, fw, fh);
        ctx.restore();
        // Below the oil's top it takes the oil's colour (seen through it)
        const s = spare.getContext('2d');
        wipe(s);
        lay(s, oilC);
        s.setTransform(1, 0, 0, 1, 0, 0);
        s.globalCompositeOperation = 'source-in';
        s.fillStyle = css(colour);
        s.fillRect(0, 0, spare.width, spare.height);
        lay(ctx, spare, 'color', 0.75);
        // Its light through the oil, in the oil's colour
        wipe(s);
        s.save();
        s.translate(LW * 0.5, LH * 0.63);
        s.scale(LW * 0.3, LH * 0.15);
        const glow = s.createRadialGradient(0, 0, 0, 0, 0, 1);
        glow.addColorStop(0, css(mixed(colour, WHITE, 0.45)));
        glow.addColorStop(0.45, css(colour, 0.7));
        glow.addColorStop(1, css(colour, 0));
        s.fillStyle = glow;
        s.fillRect(-1, -1, 2, 2);
        s.restore();
        s.globalCompositeOperation = 'destination-in';
        s.drawImage(a.glass, 0, 0, LW, LH);
        const pulse = 1 + 0.15 * Math.max(0, Math.sin((t / 2400) * 2 * Math.PI));
        lay(ctx, spare, 'screen', Math.min(1, (0.8 + 0.2 * pct) * pulse));
      }
      ctx.drawImage(a.front, 0, 0, LW, LH);
      if (on) {
        // The metal catching the light
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.5 + 0.5 * pct;
        ctx.drawImage(light, 0, 0, LW, LH);
      }
      return r < 1;
    }

    loadArt().then(
      (a) => {
        if (!canvas.isConnected) return;
        const frame = (now) => {
          raf = 0;
          if (!canvas.isConnected) return;
          // About 30 pictures a second is plenty for slow oil
          if (now - last >= 30) {
            last = now;
            const rising = draw(a, now);
            if (calm && !rising) return;
          }
          if (seen && !document.hidden) raf = requestAnimationFrame(frame);
        };
        const go = () => {
          if (!raf && canvas.isConnected) raf = requestAnimationFrame(frame);
        };
        draw(a, performance.now());
        go();
        // Still while off screen or in a hidden tab
        if ('IntersectionObserver' in window)
          new IntersectionObserver(([e]) => {
            seen = e.isIntersecting;
            if (seen) go();
          }).observe(canvas);
        const woke = () => {
          if (!canvas.isConnected) return document.removeEventListener('visibilitychange', woke);
          if (!document.hidden) go();
        };
        document.addEventListener('visibilitychange', woke);
      },
      () => {
        // A picture couldn't load: the drawn lantern
        if (paint.isConnected) art.innerHTML = paint.dataset.plain;
      },
    );
  }

  /** The painted lantern (its canvas and the marks beside it), or the drawn one if a picture can't load. */
  function drawLantern(art, pct, ticks, lit, rise = true) {
    const at = (f) => (100 * (GLASS_Y[1] - (GLASS_Y[1] - GLASS_Y[0]) * f)).toFixed(2);
    const marks = ticks
      .map(([f, label]) => `<span class="jar-mark" style="top:${at(f)}%">${esc(label)}</span>`)
      .join('');
    art.innerHTML = `<div class="jar-paint${lit ? ' is-lit' : ''}" role="img" aria-label="${esc(
      t('aria', { pct: Math.round(pct * 100) }),
    )}"><canvas></canvas><i class="jar-probe"></i>${marks}</div>`;
    const paint = art.querySelector('.jar-paint');
    paint.dataset.plain = lantern(pct, ticks, lit);
    runLantern(paint, art, pct, lit, rise);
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
    <small>${esc(t(`${name}_for`))}</small>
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
    if (!box || box.dataset.jarStarted) return;
    box.dataset.jarStarted = '1';
    let jar = null;
    try {
      const res = await fetch('/api/proposal?tip_jar=1');
      if (res.ok) jar = await res.json();
    } catch (e) {
      jar = null;
    }
    const ok = jar && Array.isArray(jar.tiers) && jar.goal > 0;
    {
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
    if (ok) stewardPreview(box, jar);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  document.addEventListener('turbo:load', start);
})();
