"""Builds _css/style/87-seasonal-fills.css: the fills and colourings that only the switches'
"Seasonal" choice offers (js/theme-init.js SEASONS `fills` / `colours`).

Each fill is a small tile of white shapes, used as a mask (the colouring shows through it),
repeated and moved one whole tile per loop so the loop is seamless. Edit the shapes or the
lists below and run:

    python3 tools/seasonal-fills/build.py
"""
import math
from pathlib import Path
from urllib.parse import quote

OUT = Path(__file__).resolve().parents[2] / '_css/style/87-seasonal-fills.css'


def n(v):
    return f'{v:.2f}'.rstrip('0').rstrip('.')


def star(cx, cy, r, o=1, points=5, inner=0.45):
    pts = []
    for i in range(points * 2):
        a = -math.pi / 2 + i * math.pi / points
        rr = r if i % 2 == 0 else r * inner
        pts.append(f'{n(cx + rr * math.cos(a))},{n(cy + rr * math.sin(a))}')
    return f"<polygon points='{' '.join(pts)}' fill='white' fill-opacity='{o}'/>"


def present(x, y, w, h, o=1):
    # Box in four parts with a ribbon-shaped gap, and a bow on top
    g, hw, hh = 1.3, w / 2, h / 2
    parts = ''.join(
        f"<rect x='{n(x + dx)}' y='{n(y + dy)}' width='{n(hw - g / 2)}' height='{n(hh - g / 2)}' rx='.6' fill='white' fill-opacity='{o}'/>"
        for dx in (0, hw + g / 2) for dy in (0, hh + g / 2))
    bx = x + hw
    bow = (f"<ellipse cx='{n(bx - 1.6)}' cy='{n(y - 1.2)}' rx='1.6' ry='1.1' fill='none' stroke='white' stroke-width='.8' stroke-opacity='{o}'/>"
           f"<ellipse cx='{n(bx + 1.6)}' cy='{n(y - 1.2)}' rx='1.6' ry='1.1' fill='none' stroke='white' stroke-width='.8' stroke-opacity='{o}'/>")
    return parts + bow


def burst(cx, cy, r, o=1, rays=10):
    out = ''
    for i in range(rays):
        a = i * 2 * math.pi / rays
        x1, y1 = cx + r * 0.35 * math.cos(a), cy + r * 0.35 * math.sin(a)
        x2, y2 = cx + r * 0.85 * math.cos(a), cy + r * 0.85 * math.sin(a)
        out += f"<line x1='{n(x1)}' y1='{n(y1)}' x2='{n(x2)}' y2='{n(y2)}' stroke='white' stroke-width='.7' stroke-linecap='round' stroke-opacity='{o}'/>"
        out += f"<circle cx='{n(cx + r * math.cos(a))}' cy='{n(cy + r * math.sin(a))}' r='.6' fill='white' fill-opacity='{o}'/>"
    return out


def bat(cx, cy, s, o=1):
    p = [(-6, -1), (-4.4, -2.6), (-3.2, -1.2), (-1.6, -2.2), (-.8, -.9), (0, -1.9), (.8, -.9), (1.6, -2.2), (3.2, -1.2), (4.4, -2.6),
         (6, -1), (4.6, .2), (3.4, -.2), (2.4, 1), (1.2, .4), (0, 1.8), (-1.2, .4), (-2.4, 1), (-3.4, -.2), (-4.6, .2)]
    pts = ' '.join(f'{n(cx + x * s)},{n(cy + y * s)}' for x, y in p)
    return f"<polygon points='{pts}' fill='white' fill-opacity='{o}'/>"


def pumpkin(cx, cy, s, o=1):
    out = ''
    for dx, rx, op in ((-2.2, 2.4, .8), (2.2, 2.4, .8), (0, 2.3, 1)):
        out += f"<ellipse cx='{n(cx + dx * s)}' cy='{n(cy)}' rx='{n(rx * s)}' ry='{n(3 * s)}' fill='white' fill-opacity='{n(o * op)}'/>"
    out += f"<rect x='{n(cx - .5 * s)}' y='{n(cy - 4.3 * s)}' width='{n(1 * s)}' height='{n(1.8 * s)}' rx='.3' fill='white' fill-opacity='{o}'/>"
    return out


def web(cx, cy, r, o=1):
    out = ''
    spokes = 8
    for i in range(spokes):
        a = i * 2 * math.pi / spokes
        out += f"<line x1='{n(cx)}' y1='{n(cy)}' x2='{n(cx + r * math.cos(a))}' y2='{n(cy + r * math.sin(a))}' stroke='white' stroke-width='.45' stroke-opacity='{o}'/>"
    for k in (0.35, 0.65, 0.95):
        pts = ' '.join(f'{n(cx + r * k * math.cos(i * 2 * math.pi / spokes))},{n(cy + r * k * math.sin(i * 2 * math.pi / spokes))}' for i in range(spokes))
        out += f"<polygon points='{pts}' fill='none' stroke='white' stroke-width='.45' stroke-opacity='{o}'/>"
    return out


def lantern(cx, cy, s, o=1):
    return (f"<rect x='{n(cx - 2 * s)}' y='{n(cy - 4.2 * s)}' width='{n(4 * s)}' height='{n(1 * s)}' rx='.3' fill='white' fill-opacity='{o}'/>"
            f"<ellipse cx='{n(cx)}' cy='{n(cy)}' rx='{n(4 * s)}' ry='{n(3.4 * s)}' fill='white' fill-opacity='{n(o * .9)}'/>"
            f"<rect x='{n(cx - 2 * s)}' y='{n(cy + 3.2 * s)}' width='{n(4 * s)}' height='{n(1 * s)}' rx='.3' fill='white' fill-opacity='{o}'/>"
            f"<line x1='{n(cx)}' y1='{n(cy + 4.2 * s)}' x2='{n(cx)}' y2='{n(cy + 6.5 * s)}' stroke='white' stroke-width='.6' stroke-opacity='{o}'/>")


def egg(cx, cy, s, o=1):
    # An egg with a band (a gap) around its middle
    d = (f"M{n(cx)} {n(cy - 4 * s)} C{n(cx + 3 * s)} {n(cy - 4 * s)} {n(cx + 3.3 * s)} {n(cy + 1 * s)} {n(cx + 3.1 * s)} {n(cy + 1.6 * s)} "
         f"C{n(cx + 2.7 * s)} {n(cy + 4 * s)} {n(cx - 2.7 * s)} {n(cy + 4 * s)} {n(cx - 3.1 * s)} {n(cy + 1.6 * s)} "
         f"C{n(cx - 3.3 * s)} {n(cy + 1 * s)} {n(cx - 3 * s)} {n(cy - 4 * s)} {n(cx)} {n(cy - 4 * s)}Z")
    band = f"<rect x='{n(cx - 4 * s)}' y='{n(cy - .2 * s)}' width='{n(8 * s)}' height='{n(.9 * s)}' fill='white' fill-opacity='{n(o * .35)}'/>"
    return f"<path d='{d}' fill='white' fill-opacity='{n(o * .9)}'/>" + band


def blossom(cx, cy, s, o=1, turn=0):
    out = ''
    for i in range(5):
        a = turn + i * 2 * math.pi / 5 - math.pi / 2
        out += f"<ellipse cx='{n(cx + 1.6 * s * math.cos(a))}' cy='{n(cy + 1.6 * s * math.sin(a))}' rx='{n(1.3 * s)}' ry='{n(1.3 * s)}' fill='white' fill-opacity='{n(o * .85)}'/>"
    return out + f"<circle cx='{n(cx)}' cy='{n(cy)}' r='{n(.7 * s)}' fill='white' fill-opacity='{o}'/>"


def svg(w, h, body, k=1):
    if k != 1:
        body = f"<g transform='scale({k})'>{body}</g>"
    return "url(\"data:image/svg+xml," + quote(f"<svg xmlns='http://www.w3.org/2000/svg' width='{w}' height='{h}'>{body}</svg>", safe="/:=',. ") + "\")"


# name: (tile w, h, shapes, loop seconds, move (dx, dy) in tiles, boost, comment, scale)
# The tile is drawn at its size, then scaled by `scale` (the shapes and the tile grow together)
FILLS = {
    'presents': (52, 36, present(5, 9, 12, 10) + present(30, 23, 10, 9, .85) + present(41, 5, 8, 7, .7), 9, (0, 1), 1.15, 'presents drift down', 1),
    'stars': (40, 30, star(8, 8, 3.4) + star(28, 6, 2.2, .7) + star(22, 21, 3) + star(4, 24, 1.8, .6) + star(36, 25, 1.6, .8), 14, (1, 0), 1.2, 'stars drift slowly across and twinkle', 1.35),
    'candy': (18, 18, "<polygon points='0,0 6,0 18,12 18,18 12,18 0,6' fill='white' fill-opacity='.9'/><polygon points='12,0 18,0 18,6' fill='white' fill-opacity='.9'/><polygon points='0,12 6,18 0,18' fill='white' fill-opacity='.9'/>", 2.4, (1, 0), 1, 'candy-cane stripes slide along', 1),
    'fireworks': (52, 40, burst(13, 12, 7) + burst(38, 28, 6, .8, 8) + burst(42, 7, 3.5, .6, 8), 7, (0, -1), 1.3, 'bursts rise slowly', 1.3),
    'bats': (56, 36, bat(13, 10, 1.4) + bat(38, 25, 1.1, .85) + bat(47, 8, .8, .65), 6, (-1, 0), 1.2, 'bats flit across', 1),
    'pumpkins': (56, 36, pumpkin(10, 13, 1.3) + pumpkin(31, 25, 1.1, .85) + pumpkin(47, 12, .9, .7), 8, (1, 0), 1.1, 'pumpkins roll along', 1),
    'webs': (46, 34, web(10, 10, 9) + web(35, 26, 7, .7), 16, (0, 1), 1.25, 'cobwebs drift down slowly', 1.25),
    'lanterns': (44, 40, lantern(10, 11, 1.3) + lantern(31, 25, 1.1, .8), 9, (0, -1), 1.1, 'lanterns float up', 1),
    'eggs': (48, 34, egg(9, 11, 1.4) + egg(27, 23, 1.2, .85) + egg(41, 9, 1, .7), 8, (1, 0), 1.1, 'eggs roll along', 1),
    'petals': (44, 34, blossom(9, 9, 1.6) + blossom(28, 22, 1.3, .85, .5) + blossom(37, 7, 1, .7, .9) + blossom(10, 27, .9, .6, .3), 10, (1, 1), 1.15, 'blossom drifts down and across', 1),
}

# name: (gradient, strength, track, ember, text, border)
COLOURS = {
    'season-holly': ('linear-gradient(180deg, #fef9c3 0%, #ef4444 30%, #b91c1c 52%, #15803d 80%, #052e16 100%)', '0.92', '#140a0a', '#ef4444', '#fff7ed', 'color-mix(in srgb, #dc2626 65%, #14532d)'),
    'season-candy': ('linear-gradient(180deg, #ffffff 0%, #fecaca 25%, #ef4444 55%, #b91c1c 80%, #7f1d1d 100%)', '0.92', '#1c0a0a', '#fca5a5', '#fff1f2', 'color-mix(in srgb, #f87171 75%, #450a0a)'),
    'season-newyear': ('linear-gradient(180deg, #ffffff 0%, #fde68a 28%, #eab308 52%, #cbd5e1 78%, #475569 100%)', '0.92', '#12131a', '#fde68a', '#fffbeb', 'color-mix(in srgb, #eab308 65%, #334155)'),
    'season-midnight': ('linear-gradient(180deg, #f8fafc 0%, #c7d2fe 30%, #6366f1 60%, #1e1b4b 100%)', '0.92', '#0b0b1f', '#a5b4fc', '#eef2ff', 'color-mix(in srgb, #818cf8 70%, #1e1b4b)'),
    'season-halloween': ('linear-gradient(180deg, #ffedd5 0%, #fb923c 36%, #e86a16 60%, #7e22ce 88%, #3b0764 100%)', '0.92', '#1a0f22', '#fb923c', '#fff7ed', 'color-mix(in srgb, #e86a16 72%, #2e1065)'),
    'season-lunar': ('linear-gradient(180deg, #fef3c7 0%, #fbbf24 28%, #ef4444 60%, #b91c1c 82%, #450a0a 100%)', '0.92', '#1f0707', '#fbbf24', '#fff7ed', 'color-mix(in srgb, #ef4444 72%, #450a0a)'),
    'season-jade': ('linear-gradient(180deg, #fef3c7 0%, #6ee7b7 35%, #059669 68%, #064e3b 100%)', '0.92', '#04140f', '#34d399', '#ecfdf5', 'color-mix(in srgb, #10b981 70%, #064e3b)'),
    'season-easter': ('linear-gradient(180deg, #fdf2f8 0%, #f2c6d1 34%, #e5a9b8 58%, #6cc4ab 86%, #1f5c4f 100%)', '0.90', '#0f1f1c', '#f2c6d1', '#fdf2f8', 'color-mix(in srgb, #e5a9b8 70%, #134e4a)'),
    'season-spring': ('linear-gradient(180deg, #fefce8 0%, #fde68a 32%, #c4b5fd 66%, #6d28d9 100%)', '0.90', '#14101f', '#fde68a', '#fefce8', 'color-mix(in srgb, #c4b5fd 70%, #3b0764)'),
    'season-blossom': ('linear-gradient(180deg, #ffffff 0%, #fbcfe8 35%, #f472b6 68%, #9d174d 100%)', '0.90', '#1f0a14', '#f9a8d4', '#fdf2f8', 'color-mix(in srgb, #f472b6 70%, #500724)'),
}

SLOTS = [('toggle', ':is(.toggle-btn, .draft-btn)'), ('primary', '.btn-primary'), ('nav', 'footer .nav-item'), ('pill', '.id-pill')]


def slot_selector(kind, name):
    return ',\n'.join(f'[data-switch-scope="individual"][data-{kind}-{s}="{name}"] {h}' for s, h in SLOTS)


css = ['/* Generated by tools/seasonal-fills/build.py: edit that, not this. */',
       '/* The fills and colourings only the switches\' "Seasonal" choice offers (js/theme-init.js',
       '   SEASONS `fills` / `colours`). Each fill is defined once (--fill-<name>-*) and used by the',
       '   switch (--fx-*), wide elements (--wfx-*) and each element chosen separately (--el-*). */', '']
for name, (w0, h0, body, secs, (mx, my), boost, note, k) in FILLS.items():
    w, h = round(w0 * k), round(h0 * k)
    anim = f'fx-season-{name} {secs}s linear infinite'
    if name in ('stars', 'fireworks'):
        anim += ', fx-breathe 1.9s ease-in-out infinite alternate'
    css += [f'/* {name}: {note} */', ':root {',
            f'  --fill-{name}-img: {svg(w, h, body, k)};', f'  --fill-{name}-size: {w}px {h}px;',
            f'  --fill-{name}-repeat: repeat;', f'  --fill-{name}-pos: 0 0;', f'  --fill-{name}-anim: {anim};',
            f'  --fill-{name}-comp: add;', f'  --fill-{name}-wcomp: source-over;', f'  --fill-{name}-filter: none;',
            f'  --fill-{name}-boost: {boost};', f'  --fill-{name}-oscale: 1;', '}',
            f'@keyframes fx-season-{name} {{',
            f'  from {{ -webkit-mask-position: 0 0; mask-position: 0 0; }}',
            f'  to {{ -webkit-mask-position: {mx * w}px {my * h}px; mask-position: {mx * w}px {my * h}px; }}', '}',
            f'[data-switch-fx="{name}"] {{', '  --fx-display: block;']
    for v in ('img', 'size', 'repeat', 'pos', 'anim', 'boost'):
        css.append(f'  --fx-{v}: var(--fill-{name}-{v});')
    for v in ('img', 'size', 'repeat', 'pos', 'anim', 'comp', 'wcomp', 'boost'):
        css.append(f'  --wfx-{v}: var(--fill-{name}-{v});')
    css += ['}', slot_selector('fx', name) + ' {', '  --el-display: block;', '  --el-op: initial;']
    for v in ('img', 'size', 'repeat', 'pos', 'anim', 'comp', 'wcomp', 'filter', 'boost', 'oscale'):
        css.append(f'  --el-{v}: var(--fill-{name}-{v});')
    css += ['}', '']
for name, (grad, st, tr, em, fg, bd) in COLOURS.items():
    css += [f'[data-switch-paint="{name}"] {{', f'  --fx-paint: {grad};', f'  --fx-strength: {st}; --fx-track: {tr}; --fx-ember: {em};',
            f'  --fx-fg: {fg};', f'  --fx-border: {bd};', '}', ':root {', f'  --paint-{name}: {grad};', f'  --paint-{name}-strength: {st};',
            f'  --paint-{name}-track: {tr};', f'  --paint-{name}-fg: {fg};', f'  --paint-{name}-border: {bd};', '}',
            slot_selector('paint', name) + ' {', f'  --el-paint: var(--paint-{name});', f'  --el-strength: var(--paint-{name}-strength, 0.78);',
            f'  --el-track: var(--paint-{name}-track, initial);', f'  --el-fg: var(--paint-{name}-fg);', f'  --el-border: var(--paint-{name}-border);', '}', '']
OUT.write_text('\n'.join(css))
print(f'{OUT.name}: {len(FILLS)} fills, {len(COLOURS)} colourings, {OUT.stat().st_size} bytes')
