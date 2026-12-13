/* Palettes (owner, 2026-12-03, "B + D"): every theme and every switch colouring comes from one
   palette of four colours (Main, Background, Highlight, Trim) and a tone order, worked out by the
   same formulas, so a palette someone makes behaves like the built-in ones.
     main        the theme colour: lantern, active tabs, bright and vivid fills, the accent
     bg          the page background; kept dark (lightness capped), as everything on the site is
                 drawn for a dark page
     card        optional: the cards' background. Left out ("auto") it's the background a step
                 lighter, as it always was; picked, it's kept dark enough for the text (owner,
                 2026-12-04: so the page and its cards can contrast). Not in the tone order,
                 which is about the switches
     hi, trim    the other two colours of the switches' colouring
     order       which colour fills each of the colour maps' three tones (base, highlight, trim),
                 as three letters of m (main), h (hi) and t (trim): 'hmt' = base hi, highlight
                 main, trim trim. The colouring's gradient runs from the highlight tone (top) to
                 the base tone (bottom).
   Used at build time (tools/palettes/build.mjs writes _css/style/87-palettes.css) and, later, by
   the palette editor in the browser. Colours are worked out in OKLCH (lightness 0-1, chroma,
   hue in degrees) so a lighter or darker step keeps its hue. */
(function (root) {
  'use strict';

  // ---- colour maths -----------------------------------------------------------------------
  const hex2rgb = (h) => {
    h = h.replace('#', '');
    if (h.length === 3) h = h.replace(/./g, '$&$&');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  };
  const rgb2hex = (c) =>
    '#' +
    c
      .map((v) =>
        Math.round(Math.max(0, Math.min(255, v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const unlin = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  function rgb2lab(c) {
    const [r, g, b] = c.map(lin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  }
  function lab2lin([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
  }
  const lab2lch = ([L, a, b]) => [
    L,
    Math.hypot(a, b),
    ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
  ];
  const lch2lab = ([L, C, h]) => [
    L,
    C * Math.cos((h * Math.PI) / 180),
    C * Math.sin((h * Math.PI) / 180),
  ];
  const toLch = (hex) => lab2lch(rgb2lab(hex2rgb(hex)));
  // OKLCH -> hex, lowering the chroma (not the hue or lightness) until the colour fits sRGB
  function fromLch([L, C, h]) {
    L = Math.max(0, Math.min(1, L));
    let lo = 0,
      hi = C;
    const fits = (c) => lab2lin(lch2lab([L, c, h])).every((v) => v >= -1e-4 && v <= 1.0001);
    if (!fits(hi)) {
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      C = lo;
    }
    return rgb2hex(lab2lin(lch2lab([L, C, h])).map(unlin));
  }
  // a colour with a new lightness and/or chroma: set(hex, {L, C, Cx (chroma times), dL})
  function set(hex, o) {
    let [L, C, h] = toLch(hex);
    if (o.dL != null) L += o.dL;
    if (o.L != null) L = o.L;
    if (o.Cx != null) C *= o.Cx;
    if (o.C != null) C = o.C;
    if (o.Cmax != null) C = Math.min(C, o.Cmax);
    if (o.Lmax != null) L = Math.min(L, o.Lmax);
    if (o.Lmin != null) L = Math.max(L, o.Lmin);
    return fromLch([L, C, h]);
  }
  // WCAG contrast ratio between two colours
  const lum = (hex) =>
    hex2rgb(hex)
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  // The colour as picked if it reads against `on`, else lifted only as far as it must be
  // (owner, 2026-12-04: a fixed lightness floor turned reds pink)
  function readable(hex, on, ratio) {
    let out = hex;
    for (let L = toLch(hex)[0]; contrast(out, on) < ratio && L < 0.96; L += 0.01)
      out = set(hex, { L });
    return out;
  }
  // sRGB mix, as CSS color-mix(in srgb, a t*100%, b)
  const mix = (a, b, t) => {
    const x = hex2rgb(a),
      y = hex2rgb(b);
    return rgb2hex(x.map((v, i) => v * t + y[i] * (1 - t)));
  };
  const triple = (hex) => hex2rgb(hex).join(', ');
  const hslHue = (hex) => {
    const [r, g, b] = hex2rgb(hex).map((v) => v / 255),
      mx = Math.max(r, g, b),
      mn = Math.min(r, g, b),
      d = mx - mn;
    if (!d) return 0;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };

  // ---- the formulas -----------------------------------------------------------------------
  const BG_L_MAX = 0.26,
    BG_C_MAX = 0.05; // the page stays dark (see the header comment)
  const CARD_L_MAX = 0.34,
    CARD_C_MAX = 0.12; // a picked card colour: only kept dark enough for the text, not greyed
  const HI_C_MIN = 0.085; // a Highlight this colourful (OKLCH chroma) colours the headings

  function tones(p) {
    const pick = { m: p.main, h: p.hi, t: p.trim };
    const o = (p.order || 'mht').split('');
    return { base: pick[o[0]], hi: pick[o[1]], trim: pick[o[2]] };
  }

  // The cards' background: as picked (kept dark), or "auto", the page's a step lighter
  function cardOf(p, bg = set(p.bg, { Lmax: BG_L_MAX, Cmax: BG_C_MAX })) {
    return p.card ? set(p.card, { Lmax: CARD_L_MAX, Cmax: CARD_C_MAX }) : set(bg, { dL: 0.055 });
  }

  // The page theme's variables for a palette (hex colours; --active-theme* as "r, g, b")
  function theme(p) {
    const bg = set(p.bg, { Lmax: BG_L_MAX, Cmax: BG_C_MAX });
    const [bL, bC] = toLch(bg);
    const nav = set(bg, { dL: -0.033 });
    const card = cardOf(p, bg);
    const cC = toLch(card)[1];
    const border = p.card
      ? set(card, { dL: 0.12, C: Math.min(0.075, cC * 2.7) })
      : set(bg, { dL: 0.175, C: Math.min(0.075, bC * 2.7) });
    const text = set(bg, { L: 0.95, C: Math.min(0.022, bC * 0.9) });
    const [mL, mC] = toLch(p.main);
    const accent = readable(p.main, card, 4.5);
    const bright = set(p.main, { L: Math.min(0.86, mL + 0.11) });
    // Highlight and Trim on the page (owner, 2026-12-04): Trim draws the lines and borders; the
    // headings take Highlight when it's a real colour, else stay on Main (a white or pale
    // Highlight, the bright top of a switch gradient, would wash them out: Frost, Candy Cane)
    const heading = toLch(p.hi)[1] >= HI_C_MIN ? readable(p.hi, card, 4.5) : accent;
    const trimLine = set(p.trim, { Lmin: 0.55, Lmax: 0.8 }); // a white Trim reads as a soft line, not a glare
    const hue = hslHue(p.main);
    const sat = Math.max(0.15, Math.min(1.3, mC / 0.13))
      .toFixed(2)
      .replace(/0$/, '');
    return {
      '--active-theme': triple(p.main),
      '--active-theme-bright': triple(bright),
      '--active-theme-vivid': triple(set(p.main, { L: 0.88, Cx: 0.55 })),
      '--active-theme-hex': triple(bright),
      '--lantern-filter': `contrast(1.25) brightness(1.05) saturate(${sat}) hue-rotate(${Math.round((hue - 120 + 360) % 360)}deg)`,
      '--status-bar': nav,
      '--bg-color': bg,
      '--nav-bg': nav,
      '--card-bg-solid': card,
      '--card-bg': `color-mix(in srgb, ${card} 86%, transparent)`,
      '--border-color': mix(border, trimLine, 0.3),
      '--trim-line': trimLine,
      '--trim-soft': mix(border, trimLine, 0.55),
      '--surface-dark': nav,
      '--surface-elevated': bg,
      '--surface-card': mix(card, bg, 0.5),
      // Two levels of surface (owner, 2026-12-04): section panes are raised (the card colour,
      // in full), and what sits inside a pane is inset (the background), so nesting always
      // reads, whatever the palette. Rule for new components: inside a pane, use inset.
      '--surface-raised': card,
      '--surface-inset': bg,
      '--text-main': text,
      '--text-muted': mix(text, bg, 0.69),
      '--accent-color': accent,
      '--accent-text': readable(accent, card, 5.5),
      '--heading-color': heading,
      // the header's second colour: the lantern glow's outer ring and every third mote take the
      // base tone (the main colour, unless the tone order puts another first: Halloween's purple)
      '--glow-second': triple(tones(p).base),
      '--mote-second': readable(tones(p).base, bg, 3),
      // T10 calculator links: steel blue everywhere, a warm silver on blue pages where blue
      // would sink into the background (owner, 2026-12-03)
      ...(isBlue(p) ? { '--line-color': '#8a8170', '--node-border': '#d6c7a1' } : {}),
    };
  }
  function isBlue(p) {
    const [, mC, mh] = toLch(p.main),
      [, bC, bh] = toLch(set(p.bg, { Lmax: BG_L_MAX, Cmax: BG_C_MAX }));
    const blue = (h) => h > 215 && h < 290;
    return (mC > 0.05 && blue(mh)) || (bC > 0.025 && blue(bh));
  }

  // The switches' colouring for a palette
  function paint(p) {
    const t = tones(p);
    const top = set(t.hi, { L: 0.97, Cx: 0.3 });
    const dark = set(t.base, { dL: -0.22, Lmax: 0.42, Cmax: 0.14 });
    return {
      paint: `linear-gradient(180deg, ${top} 0%, ${t.hi} 30%, ${mix(t.hi, t.base, 0.5)} 55%, ${t.base} 80%, ${dark} 100%)`,
      strength: '0.92',
      track: set(t.base, { L: 0.17, Cmax: 0.035 }),
      ember: t.hi,
      fg: set(t.hi, { L: 0.975, Cmax: 0.025 }),
      border: mix(t.hi, dark, 0.7),
      // the palest of the three, for whatever should read as light whatever the order (snow, sparkles)
      tones: [
        t.base,
        t.hi,
        t.trim,
        [t.base, t.hi, t.trim].reduce((a, b) => (toLch(b)[0] > toLch(a)[0] ? b : a)),
      ],
    };
  }

  // ---- the built-in palettes ----------------------------------------------------------------
  // Fitted to the hand-made themes and colourings they replace (owner, 2026-12-03): the main and
  // background colours are the old themes' own; the other two and the tone order were chosen to
  // come closest to the old colourings. theme / paint: the names the page and the switches use
  // (data-theme, data-switch-paint), kept so saved choices still work. switchOnly: a colouring
  // with no page theme.
  const BUILTIN = {
    plague: {
      main: '#23782d',
      bg: '#1b1d14',
      hi: '#5e9649',
      trim: '#b8975a',
      order: 'mht',
      theme: 'default',
      paint: 'plague',
    },
    sanctuary: {
      main: '#e6a050',
      bg: '#2a2017',
      hi: '#e6b261',
      trim: '#b8975a',
      order: 'mht',
      theme: 'sanctuary',
      paint: 'sanctuary',
    },
    miasma: {
      main: '#8c32b4',
      bg: '#23171f',
      hi: '#b26cb5',
      trim: '#b8975a',
      order: 'mht',
      theme: 'miasma',
      paint: 'miasma',
    },
    frost: {
      main: '#2e94c6',
      bg: '#122431',
      hi: '#bae7ff',
      trim: '#d8f0ff',
      order: 'mth',
      theme: 'frost',
      paint: 'frost-blue',
    },
    halloween: {
      main: '#e86a16',
      bg: '#21141b',
      hi: '#f68b27',
      trim: '#993a96',
      order: 'thm',
      theme: 'halloween',
      paint: 'season-halloween',
    },
    easter: {
      main: '#d696a8',
      bg: '#101d1b',
      hi: '#76bcbb',
      trim: '#ffbcc7',
      order: 'htm',
      theme: 'easter',
      paint: 'season-easter',
    },
    holly: {
      main: '#c8282d',
      bg: '#0f1a13',
      hi: '#339646',
      trim: '#facc15',
      order: 'hmt',
      theme: 'holly',
      paint: 'season-holly',
    },
    candy: {
      main: '#dc3246',
      bg: '#1b1316',
      hi: '#f8fafc',
      trim: '#f9a8d4',
      order: 'hmt',
      theme: 'candy',
      paint: 'season-candy',
    },
    champagne: {
      main: '#c8a03c',
      bg: '#15130e',
      hi: '#eab308',
      trim: '#94a3b8',
      order: 'thm',
      theme: 'champagne',
      paint: 'season-newyear',
    },
    midnight: {
      main: '#5a5ad2',
      bg: '#0e1024',
      hi: '#fcbe00',
      trim: '#b8c6ff',
      order: 'mth',
      theme: 'midnight',
      paint: 'season-midnight',
    },
    silver: {
      main: '#8291a5',
      bg: '#121417',
      hi: '#eaedf4',
      trim: '#e2e8f0',
      order: 'mht',
      theme: 'silver',
      paint: 'silver',
    },
    toxic: {
      main: '#64aa1e',
      bg: '#0e140b',
      hi: '#a9e241',
      trim: '#57e182',
      order: 'thm',
      theme: 'toxic',
      paint: 'toxic',
    },
    void: {
      main: '#a032c8',
      bg: '#120b17',
      hi: '#a34fee',
      trim: '#e878f8',
      order: 'htm',
      theme: 'void',
      paint: 'void',
    },
    lunar: {
      main: '#c82828',
      bg: '#1a0e0d',
      hi: '#f9ac37',
      trim: '#fef3c7',
      order: 'mht',
      theme: 'lunar',
      paint: 'season-lunar',
    },
    jade: {
      main: '#148c69',
      bg: '#0b1714',
      hi: '#9dca7a',
      trim: '#d1fae5',
      order: 'mht',
      theme: 'jade',
      paint: 'season-jade',
    },
    lantern: {
      main: '#dc8c14',
      bg: '#19130a',
      hi: '#f8d434',
      trim: '#fef3c7',
      order: 'mht',
      theme: 'lantern',
      paint: 'lantern',
    },
    spring: {
      main: '#8c6edc',
      bg: '#15131f',
      hi: '#e3d4b5',
      trim: '#ae9bff',
      order: 'thm',
      theme: 'spring',
      paint: 'season-spring',
    },
    blossom: {
      main: '#dc5a96',
      bg: '#1c1118',
      hi: '#e8619c',
      trim: '#ff9ac2',
      order: 'htm',
      theme: 'blossom',
      paint: 'season-blossom',
    },
    blue: {
      main: '#62cbfc',
      bg: '#061821',
      hi: '#77ccf8',
      trim: '#e0f2fe',
      order: 'mht',
      paint: 'blue',
      switchOnly: true,
    },
    blood: {
      main: '#c00019',
      bg: '#22100f',
      hi: '#fecaca',
      trim: '#f84447',
      order: 'mth',
      paint: 'blood',
      switchOnly: true,
    },
    ember: {
      main: '#ff9660',
      bg: '#21120a',
      hi: '#fde047',
      trim: '#f8972a',
      order: 'mth',
      paint: 'ember',
      switchOnly: true,
    },
    smoke: {
      main: '#d7e3f3',
      bg: '#0e1721',
      hi: '#bec8d6',
      trim: '#f8fafc',
      order: 'mht',
      paint: 'smoke',
      switchOnly: true,
    },
    phosphor: {
      main: '#55db83',
      bg: '#0b1a0f',
      hi: '#37c86c',
      trim: '#dcfce7',
      order: 'hmt',
      paint: 'phosphor',
      switchOnly: true,
    },
  };

  // ---- CSS -------------------------------------------------------------------------------------
  // A palette's rules: as a page theme (data-theme, and data-theme-card for the Appearance
  // cards) when `themeId` is given, and as a switch colouring (data-switch-paint, and
  // data-paint-<slot> for an element chosen separately) when `paintId` is
  const SLOTS = [
    ['toggle', ':is(.toggle-btn, .draft-btn)'],
    ['primary', '.btn-primary'],
    ['nav', 'footer .nav-item'],
    ['pill', '.id-pill'],
  ];
  function css(p, themeId, paintId) {
    const decls = (o) => Object.entries(o).map(([k, v]) => `  ${k}: ${v};`);
    const toneDecls = (pre, t) => [
      `  --${pre}-tone-on: ;`,
      `  --${pre}-tone-base: ${t[0]}; --${pre}-tone-hi: ${t[1]}; --${pre}-tone-trim: ${t[2]};`,
      `  --${pre}-tone-light: ${t[3]};`,
    ];
    const lines = [];
    if (themeId) {
      const sel = [`html[data-theme="${themeId}"]`, `[data-theme-card="${themeId}"]`];
      if (themeId === 'default') sel.unshift(':root');
      lines.push(sel.join(',\n') + ' {', ...decls(theme(p)), '}');
    }
    if (paintId) {
      const d = paint(p),
        n = paintId;
      // "Match page" ('match'): a palette that is also a theme colours the switches while its
      // theme is on show, in CSS alone, so it follows every change of theme (and the editor)
      const pages = themeId
        ? [
            `html[data-theme="${themeId}"]`,
            ...(themeId === 'default' ? ['html:not([data-theme])'] : []),
          ]
        : [];
      const own = [
        `[data-switch-paint="${n}"]`,
        ...pages.flatMap((h) => [
          `${h}[data-switch-paint="match"]`,
          `${h} [data-switch-paint="match"]`,
        ]),
      ];
      const slotSel = (s, h) =>
        [
          `[data-switch-scope="individual"][data-paint-${s}="${n}"] ${h}`,
          ...pages.map(
            (pg) => `${pg}[data-switch-scope="individual"][data-paint-${s}="match"] ${h}`,
          ),
        ].join(',\n');
      lines.push(
        own.join(',\n') + ' {',
        `  --fx-paint: ${d.paint};`,
        `  --fx-strength: ${d.strength}; --fx-track: ${d.track}; --fx-ember: ${d.ember};`,
        `  --fx-fg: ${d.fg};`,
        `  --fx-border: ${d.border};`,
        ...toneDecls('fx', d.tones),
        '}',
        ':root {',
        `  --paint-${n}: ${d.paint};`,
        `  --paint-${n}-strength: ${d.strength}; --paint-${n}-track: ${d.track};`,
        `  --paint-${n}-fg: ${d.fg}; --paint-${n}-border: ${d.border};`,
        '}',
        SLOTS.map(([s, h]) => slotSel(s, h)).join(',\n') + ' {',
        `  --el-paint: var(--paint-${n});`,
        `  --el-strength: var(--paint-${n}-strength); --el-track: var(--paint-${n}-track);`,
        `  --el-fg: var(--paint-${n}-fg); --el-border: var(--paint-${n}-border);`,
        ...toneDecls('el', d.tones),
        '}',
      );
    }
    return lines.join('\n');
  }

  // ---- custom palettes (Appearance, "Custom") ----------------------------------------------------
  // Up to three, on this device ('site-palettes': [{ id: 'c1', name, main, bg, card?, hi, trim,
  // order }]; no card is "auto").
  // Each is a theme 'custom-<id>' and a colouring of the same name; their rules go in one
  // <style id="site-palettes"> in the head, written before the page draws (js/theme-init.js).
  const MAX_CUSTOM = 3;
  const HEX = /^#[0-9a-f]{6}$/i;
  const ORDERS = ['mht', 'mth', 'hmt', 'htm', 'tmh', 'thm'];
  const valid = (p) =>
    p &&
    /^c[1-9]$/.test(p.id) &&
    ['main', 'bg', 'hi', 'trim'].every((k) => HEX.test(p[k])) &&
    (p.card == null || HEX.test(p.card)) &&
    ORDERS.includes(p.order);
  function customList() {
    try {
      const list = JSON.parse(localStorage.getItem('site-palettes') || '[]');
      return Array.isArray(list) ? list.filter(valid).slice(0, MAX_CUSTOM) : [];
    } catch (e) {
      return [];
    }
  }
  function saveCustom(list) {
    try {
      localStorage.setItem(
        'site-palettes',
        JSON.stringify(list.filter(valid).slice(0, MAX_CUSTOM)),
      );
      return true;
    } catch (e) {
      return false;
    }
  }
  // Write the rules for the saved palettes (and `extra`, a palette being edited, as 'custom-edit')
  function applyCustom(extra) {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('site-palettes');
    if (!el) {
      el = document.createElement('style');
      el.id = 'site-palettes';
      document.head.appendChild(el);
    }
    const rules = customList().map((p) => css(p, `custom-${p.id}`, `custom-${p.id}`));
    if (extra && valid({ ...extra, id: 'c9' }))
      rules.push(css(extra, 'custom-edit', 'custom-edit'));
    el.textContent = rules.join('\n');
  }

  const api = {
    BUILTIN,
    ORDERS,
    MAX_CUSTOM,
    css,
    customList,
    saveCustom,
    applyCustom,
    theme,
    cardOf,
    paint,
    tones,
    set,
    mix,
    toLch,
    fromLch,
    hex2rgb,
    rgb2hex,
    isBlue,
    BG_L_MAX,
  };
  root.SitePalette = api;
})(typeof window !== 'undefined' ? window : globalThis);
