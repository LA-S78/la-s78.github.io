"""Builds _css/style/87-seasonal-fills.css: the fills and colourings that only the switches'
"Seasonal" choice offers (js/theme-init.js SEASONS `fills` / `colours`).

Each fill is a small tile of white shapes, used as a mask (the colouring shows through it),
repeated and moved one whole tile per loop so the loop is seamless. Edit the shapes or the
lists below and run:

    python3 tools/seasonal-fills/build.py
"""
import math
import re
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


def present(x, y, w, h, o=1, part='all'):
    # Box in four parts with the ribbon in the gap (fainter, so it still reads in one colour),
    # and a two-loop bow on top
    g, hw, hh = 1.3, w / 2, h / 2
    parts = ''.join(
        f"<rect x='{n(x + dx)}' y='{n(y + dy)}' width='{n(hw - g / 2)}' height='{n(hh - g / 2)}' rx='.6' fill='white' fill-opacity='{o}'/>"
        for dx in (0, hw + g / 2) for dy in (0, hh + g / 2))
    rib = (f"<rect x='{n(x + hw - .5)}' y='{n(y)}' width='1' height='{n(h)}' fill='white' fill-opacity='{n(o * .6)}'/>"
           f"<rect x='{n(x)}' y='{n(y + hh - .5)}' width='{n(w)}' height='1' fill='white' fill-opacity='{n(o * .6)}'/>")
    bx = x + hw
    bow = ''.join(f"<ellipse cx='{n(bx + d)}' cy='{n(y - 1.3)}' rx='1.9' ry='1.3' fill='white' fill-opacity='{o}'/>" for d in (-1.8, 1.8))
    return {'all': parts + rib + bow, 'box': parts + rib, 'bow': bow}[part]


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


PRESENTS = [(5, 9, 12, 10, 1), (30, 23, 10, 9, .85), (41, 5, 8, 7, .7)]
# x, y, radius, opacity, the tone it takes in a colour map
STARS = [(8, 8, 3.4, 1, 'hi'), (28, 6, 2.2, .7, 'trim'), (22, 21, 3, 1, 'base'), (4, 24, 1.8, .6, 'trim'), (36, 25, 1.6, .8, 'hi')]
CANDY = "<polygon points='0,0 6,0 18,12 18,18 12,18 0,6' fill='white' fill-opacity='.9'/><polygon points='12,0 18,0 18,6' fill='white' fill-opacity='.9'/><polygon points='0,12 6,18 0,18' fill='white' fill-opacity='.9'/>"


# ---- Fills with more than one moving part ----------------------------------------------------
# Their mask has several layers, each with its own path; the keyframes are sampled at `times`
# (fractions of the loop) and are straight lines in between.
def hop(t, hops=6):
    # bows: a small hop and a settle, `hops` times a loop
    ph = (t * hops) % 1
    pts = [(0, 0), (.07, -1.4), (.14, 0), (.18, -.45), (.22, 0), (1, 0)]
    for (a, ya), (b, yb) in zip(pts, pts[1:]):
        if a <= ph <= b:
            return ya + (yb - ya) * (ph - a) / (b - a)
    return 0


HOP_TIMES = sorted({round((i + f) / 6, 5) for i in range(6) for f in (0, .07, .14, .18, .22)} | {1})

# stars: three groups, each drawn bright and again dim one tile along (a tile twice as wide);
# a group twinkles by jumping one tile for a moment, so bright and dim swap
STAR_GROUPS = [[0, 3], [1, 4], [2]]
# The stars drift a whole tile (two star widths) a loop, so the loop is twice the old 14 s and each
# group twinkles six times in it; drifting half a tile made every star swap bright and dim at the loop end.
TWINKLES = [[(e + h) / 2 for h in (0, 1) for e in es] for es in ([.08, .41, .74], [.2, .53, .86], [.3, .63, .92])]
TW, EPS = .015, .00025


def twinkling(g, t):
    return any(e < t <= e + TW for e in TWINKLES[g])


STAR_TIMES = sorted({0, 1} | {round(v, 5) for es in TWINKLES for e in es for v in (e, e + EPS, e + TW, e + TW + EPS)})


def sweep(t, a=.7, b=.9):
    # candy's gloss: parked off to the left, crosses once, then waits off to the right
    return 100 if t < a else 0 if t > b else 100 - 100 * (t - a) / (b - a)


SK = 1.35
# name: (mask layers [(image, size, repeat, position at t)], loop seconds, keyframe times)
PLAIN = {
    'presents': ([(svg(52, 36, ''.join(present(*p, part='box') for p in PRESENTS)), '52px 36px', 'repeat', lambda t: f'0 {n(36 * t)}px'),
                  (svg(52, 36, ''.join(present(*p, part='bow') for p in PRESENTS)), '52px 36px', 'repeat', lambda t: f'0 {n(36 * t + hop(t))}px')],
                 9, HOP_TIMES),
    'stars': ([(svg(108, 40, ''.join(star(STARS[i][0], STARS[i][1], STARS[i][2], STARS[i][3]) + star(STARS[i][0] + 40, STARS[i][1], STARS[i][2] * .7, STARS[i][3] * .5)
                                     for i in grp), SK), '108px 40px', 'repeat', (lambda g: lambda t: f'{n(108 * t + (54 if twinkling(g, t) else 0))}px 0')(g))
               for g, grp in enumerate(STAR_GROUPS)], 28, STAR_TIMES),
    # four tiles a loop (two of the colour map's), with a gloss crossing once
    'candy': ([(svg(18, 18, CANDY), '18px 18px', 'repeat', lambda t: f'{n(72 * t)}px 0'),
               ('linear-gradient(110deg, transparent 42%, rgba(255,255,255,.45) 50%, transparent 58%)', '300% 100%', 'no-repeat', lambda t: f'{n(sweep(t))}% 0')],
              9.6, [0, .7, .9, 1]),
}


# ---- Fairy lights, snowdrift and baubles (owner, 2026-12-03) ----------------------------------
# Fairy lights: drooping strings of bulbs; the bulbs stay put and, with a colour map, the colours
# step along them (a chase). Without one, the lights only breathe.
LW, LH, SAG = 48, 30, 7
LBULBS = [6, 18, 30, 42]


def wire_y(x):
    return 7 + SAG * math.sin(math.pi * x / LW)


LIGHT_BULBS = ''.join(f"<rect x='{n(x - .8)}' y='{n(wire_y(x) - .2)}' width='1.6' height='1.4' fill='white'/>"
                      f"<ellipse cx='{x}' cy='{n(wire_y(x) + 3.4)}' rx='1.7' ry='2.4' fill='white'/>" for x in LBULBS)
LIGHT_HALOS = ''.join(f"<circle cx='{x}' cy='{n(wire_y(x) + 3.6)}' r='5' fill='white' fill-opacity='.16'/>" for x in LBULBS)
LIGHT_WIRE = f"<path d='M0 7 Q{LW / 2} {7 + 2 * SAG} {LW} 7' fill='none' stroke='white' stroke-opacity='.45' stroke-width='.7'/>"
STILL = lambda t: '0 0'
CHASE_TIMES = sorted({0, 1} | {round(k / 3 + d, 5) for k in (1, 2, 3) for d in (-EPS, 0)} - {1 + EPS})


def chase(t):
    return f'{12 * min(3, int(t * 3 + 1e-4))}px 0'


# Snowdrift: scattered flakes in two layers at their own speeds, and a drift along the bottom that
# builds up and melts back. The drift is a share of the element's height, so it builds the same
# on a switch as on a wide button; its paler back ridge stands above the front one.
_rnd = __import__('random').Random(7)


def scatter(w, h, k, r0, r1):
    # kept off the tile's edges, so no flake has to be drawn twice for the tile to wrap
    return [(round(_rnd.uniform(3, w - 3), 1), round(_rnd.uniform(3, h - 3), 1), round(_rnd.uniform(r0, r1), 2)) for _ in range(k)]


SNOW1, SNOW2 = scatter(60, 76, 12, .9, 1.4), scatter(44, 52, 10, .6, .9)


def snow_dots(pts, w, h, o):
    return ''.join(f"<circle cx='{n(x)}' cy='{n(y)}' r='{r}' fill='white' fill-opacity='{o}'/>" for x, y, r in pts)


def snow_spots(pts, w, h, tone, grow):
    return [spot(x, y, r + grow, tone) for x, y, r in pts]


def ridge(x, a, b, c, ph=0):
    return a - b * math.sin(2 * math.pi * x / 160 + ph) - c * math.sin(2 * math.pi * 3 * x / 160 + 1 + ph)


_front = ' '.join(f'{x},{n(ridge(x, 19, 3, 2))}' for x in range(0, 161, 4))
_back = ' '.join(f'{x},{n(ridge(x, 10, 2.5, 1.5, 2))}' for x in range(0, 161, 4))
MOUND = ("url(\"data:image/svg+xml," + quote("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='40' viewBox='0 0 160 40' preserveAspectRatio='none'>"
         f"<polygon points='0,40 {_back} 160,40' fill='white' fill-opacity='.45'/><polygon points='0,40 {_front} 160,40' fill='white' fill-opacity='.9'/></svg>",
         safe="/:=',. ") + "\")")


def drift_h(t):
    # the drift's height, as a share of the element: low, builds, holds, melts back
    pts = [(0, 30), (.08, 30), (.55, 65), (.7, 65), (1, 30)]
    for (a, ya), (b, yb) in zip(pts, pts[1:]):
        if a <= t <= b:
            u = (t - a) / (b - a)
            return ya + (yb - ya) * u * u * (3 - 2 * u)
    return 30


DRIFT_TIMES = [0, .08, .2, .32, .44, .55, .7, .8, .9, 1]
# A drift's growth is its own animation (sizes only), so the flakes' keyframes stay two stops
GROW = {'snowdrift': (DRIFT_TIMES, ['60px 76px', '44px 52px', lambda t: f'160px {n(drift_h(t))}%'])}
snow1 = lambda t: f'{n(60 * t)}px {n(228 * t)}px'
snow2 = lambda t: f'{n(-44 * t)}px {n(156 * t)}px'

# Baubles: on strings at different heights, in two groups swaying out of step, a glint on each
BAUBLES = [(9, 9, 4.6, 'hi', 0), (24, 17, 3.8, 'base', 1), (37, 7, 3.2, 'hi', 1)]
BW, BH = 44, 42


def bauble(x, length, r):
    return (f"<line x1='{x}' y1='0' x2='{x}' y2='{length}' stroke='white' stroke-opacity='.5' stroke-width='.5'/>"
            f"<rect x='{n(x - 1.2)}' y='{length}' width='2.4' height='1.6' rx='.3' fill='white'/><circle cx='{x}' cy='{n(length + 1.6 + r)}' r='{r}' fill='white'/>")


def sway(g, t):
    return (1 if g == 0 else -1) * 1.6 * math.sin(2 * math.pi * t)


SWAY_TIMES = [round(i / 16, 5) for i in range(17)]

PLAIN.update({
    'fairy-lights': ([(svg(LW, LH, LIGHT_BULBS), f'{LW}px {LH}px', 'repeat', STILL), (svg(LW, LH, LIGHT_HALOS), f'{LW}px {LH}px', 'repeat', STILL),
                      (svg(LW, LH, LIGHT_WIRE), f'{LW}px {LH}px', 'repeat', STILL)], 2.4, CHASE_TIMES),
    'snowdrift': ([(svg(60, 76, snow_dots(SNOW1, 60, 76, .95)), '60px 76px', 'repeat', snow1), (svg(44, 52, snow_dots(SNOW2, 44, 52, .7)), '44px 52px', 'repeat', snow2),
                   (MOUND, '160px 30%', 'repeat-x', lambda t: '0 100%')], 12, [0, 1]),
    'baubles': ([(svg(BW, BH, ''.join(bauble(x, l, r) for x, l, r, _, g in BAUBLES if g == k)), f'{BW}px {BH}px', 'repeat',
                  (lambda k: lambda t: f'{n(sway(k, t))}px 0')(k)) for k in (0, 1)], 6.4, SWAY_TIMES),
})

# name: (tile w, h, shapes, loop seconds, move (dx, dy) in tiles, boost, comment, scale)
# The tile is drawn at its size, then scaled by `scale` (the shapes and the tile grow together)
FILLS = {
    'presents': (52, 36, '', 9, (0, 1), 1.15, 'presents drift down, their bows hopping', 1),
    'stars': (40, 30, '', 28, (1, 0), 1.2, 'stars drift slowly across, twinkling out of step', 1.35),
    'candy': (18, 18, '', 9.6, (4, 0), 1, 'candy-cane stripes slide along, a gloss now and then', 1),
    'fairy-lights': (48, 30, '', 2.4, (0, 0), 1.25, 'strings of lights; with a colour map the colours chase along them', 1),
    'snowdrift': (60, 76, '', 12, (0, 0), 1.2, 'snow in two layers, and a drift that builds up and melts back', 1),
    'baubles': (44, 42, '', 6.4, (0, 0), 1.2, 'baubles sway on their strings, out of step, each with a glint', 1),
    'confetti': (61, 73, '', 24, (0, 0), 1.25, 'confetti in four layers, each falling and fluttering at its own pace', 1),
    'glitter': (50, 36, '', 3.2, (0, 0), 1.3, 'a still field of sparkles; with a colour map a band of light sweeps across', 1),
    'streamers': (60, 36, '', 9, (0, 0), 1.15, 'wavy ribbons drift down and across', 1),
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


# ---- Colour maps ---------------------------------------------------------------------------
# A toned colouring gives three tones (base, highlight, trim), and a mapped fill paints each of
# its parts in one of them (Holly presents: green boxes, gold ribbons, red bows). The map is the
# fill's background, tiled and moved with the mask so the parts stay coloured as they drift.
# Tones are set where the colouring is: --fx-tone-* on the page or a preview, --el-tone-* on an
# element chosen separately. --*-tone-on is empty when a colouring has tones and undefined when
# it hasn't; every map value starts with it, so with an untoned colouring the map is invalid and
# the fill falls back to the colouring's gradient, moving as it always has.
TONES = {
    'season-holly': ('#16a34a', '#ef4444', '#facc15'),
    'season-candy': ('#f8fafc', '#ef4444', '#f9a8d4'),
    'season-newyear': ('#eab308', '#ffffff', '#fde68a'),
    'season-midnight': ('#6366f1', '#f8fafc', '#fbbf24'),
    'silver': ('#94a3b8', '#ffffff', '#e2e8f0'),
    'frost-blue': ('#7dd3fc', '#ffffff', '#bae6fd'),
    'lantern': ('#f59e0b', '#fde047', '#fef3c7'),
}


def spot(x, y, r, tone):
    return f'radial-gradient(circle at {n(x)}px {n(y)}px, {{{tone}}} 0 {n(r)}px, transparent {n(r + .2)}px)'


BASE = 'linear-gradient({base}, {base})'
SW = Path(__file__).resolve().parents[2] / '_css/style/86-switch-fx.css'


def switch_block(name):
    """The everyday switch rule for a fill (86-switch-fx.css), to copy for its Christmas twin"""
    text = SW.read_text()
    head, start = f'[data-switch-fx="{name}"] {{\n', 0
    while True:  # the rule that draws the switch: the one with its own --fx-img
        start = text.index(head, start)
        block = text[start:text.index('\n}', start)]
        if '--fx-img:' in block:
            return block.split('{\n', 1)[1]
        start += 1


def alternate(points, w, h, tones=('hi', 'trim')):
    # A shape that wraps across the tile's edge is drawn twice; both copies take one tone
    keys = sorted({(round(x % w, 1), round(y % h, 1)) for x, y, r in points})
    tone = {k: tones[i % len(tones)] for i, k in enumerate(keys)}
    return [spot(x, y, r, tone[(round(x % w, 1), round(y % h, 1))]) for x, y, r in points]


def tiled(layers, size, frm, to):
    return [(img, size, frm, to) for img in layers]


def everyday_circles(name):
    # the circles of an everyday fill's first wide layer (86-switch-fx.css), for its seasonal twin's map
    text = SW.read_text()
    i = text.index(f'--fill-{name}-img:')
    first = __import__('urllib.parse', fromlist=['unquote']).unquote(text[i:text.index('), url(', i)])
    return [(float(x), float(y), float(r)) for x, y, r in re.findall(r"<circle cx='([-\d.]+)' cy='([-\d.]+)' r='([-\d.]+)'", first)]


BUBBLES = everyday_circles('bubbles')
CRYSTAL = [(20.0, 23.4, 3.3), (79.1, 14.0, 2.69), (36.4, -0.4, 2.45), (36.4, 58.6, 2.45), (60.1, 47.3, 2.89), (59.2, 23.0, 3.05),
           (91.7, 34.1, 3.24), (9.3, 3.6, 2.24), (9.3, 62.6, 2.24), (36.8, 37.7, 2.5), (82.3, 52.6, 2.74)]
FLURRY = [(2.8, -1.7, 1.31), (2.8, 51.3, 1.31), (91.8, -1.7, 1.31), (91.8, 51.3, 1.31), (17.3, -0.3, 1.56), (17.3, 52.7, 1.56), (84.3, 13.7, 1.48),
          (45.9, 21.1, .96), (36.5, 41.9, 1.47), (48.4, 36.4, 1.07), (52.9, 6.4, 1.27), (30.1, 8.3, 1.24), (62.5, 43.8, 1.0), (-.8, 38.8, 1.04),
          (88.2, 38.8, 1.04), (80.0, 26.1, 1.22), (24.1, 29.3, .97), (14.8, 38.0, 1.12), (6.4, 22.8, 1.19), (71.5, 2.3, 1.45), (71.5, 55.3, 1.45), (66.7, 24.7, 1.52)]


def presents_map():
    bows, ribbons = [], []
    for x, y, w, h, o in PRESENTS:
        bx, by = x + w / 2, y + h / 2
        bows.append((f'radial-gradient(4.2px 1.9px at {n(bx)}px {n(y - 1.3)}px, {{hi}} 96%, transparent 100%)', '52px 36px',
                     lambda t: f'0 {n(36 * t + hop(t))}px', None))
        ribbons.append(f'linear-gradient(90deg, transparent {n(bx - .6)}px, {{trim}} {n(bx - .6)}px {n(bx + .6)}px, transparent {n(bx + .6)}px)')
        ribbons.append(f'linear-gradient(180deg, transparent {n(by - .6)}px, {{trim}} {n(by - .6)}px {n(by + .6)}px, transparent {n(by + .6)}px)')
    return bows + tiled(ribbons + [BASE], '52px 36px', '0 0', '0 36px')



def lerp(a, b):
    # '0 0' -> '72px 0' as a position at t
    pa, pb = a.split(), b.split()

    def at(t):
        out = []
        for x, y in zip(pa, pb):
            unit = re.sub(r'[-\d.]', '', y) or re.sub(r'[-\d.]', '', x)
            out.append(n(float(re.sub(r'[^-\d.]', '', x)) * (1 - t) + float(re.sub(r'[^-\d.]', '', y)) * t) + unit)
        return ' '.join(out)
    return at


# ---- New Year (owner, 2026-12-03): confetti, glitter and streamers -------------------------------
# Confetti: four sparse layers, each with its own tile, fall speed and two-rhythm flutter, so no two
# pieces move in step. With a colour map they fall through a still pattern of the three tones, so
# they flash between them as they tumble.
_crnd = __import__('random').Random(3)


def confetti_bits(w, h, k):
    out = ''
    for _ in range(k):
        x, y, a = _crnd.uniform(4, w - 4), _crnd.uniform(4, h - 4), _crnd.uniform(0, 180)
        kind = _crnd.random()
        rot = f"transform='rotate({n(a)} {n(x)} {n(y)})'"
        if kind < .6:
            ln, th = _crnd.uniform(2.4, 3.8), _crnd.uniform(1, 1.5)
            out += f"<rect x='{n(x - ln / 2)}' y='{n(y - th / 2)}' width='{n(ln)}' height='{n(th)}' rx='.3' {rot} fill='white'/>"
        elif kind < .85:
            q = _crnd.uniform(1.6, 2.2)
            out += f"<rect x='{n(x - q / 2)}' y='{n(y - q / 2)}' width='{n(q)}' height='{n(q)}' {rot} fill='white'/>"
        else:
            out += f"<path d='M{n(x - 2)} {n(y)} q1 -1.6 2 0 t2 0' fill='none' stroke='white' stroke-width='.9' stroke-linecap='round' {rot}/>"
    return out


# (tile w, h, pieces, tiles fallen a loop, flutter cycles a loop, flutter px, phase)
CONFETTI = [(61, 73, 5, 6, 7, 2.6, 0), (47, 59, 4, 5, 9, 2.0, 1.3), (83, 67, 5, 7, 5, 3.4, 2.1), (53, 89, 4, 3, 8, 2.2, 4.0)]


def flutter(w, h, k, fall, f, amp, ph):
    return lambda t: f'{n(amp * math.sin(2 * math.pi * f * t + ph) + .6 * amp * math.sin(2 * math.pi * (2 * f + 1) * t + 2 * ph))}px {n(h * fall * t)}px'


# Glitter: a still field of tiny four-point sparkles; with a colour map a band of light sweeps across
# and they flash as it passes (without one, they breathe)
def sparkle(x, y, s):
    return (f"<path d='M{n(x)} {n(y - 2 * s)}L{n(x + .5 * s)} {n(y - .5 * s)}L{n(x + 2 * s)} {n(y)}L{n(x + .5 * s)} {n(y + .5 * s)}"
            f"L{n(x)} {n(y + 2 * s)}L{n(x - .5 * s)} {n(y + .5 * s)}L{n(x - 2 * s)} {n(y)}L{n(x - .5 * s)} {n(y - .5 * s)}Z' fill='white'/>")


GLITTER = ''.join(sparkle(_crnd.uniform(3, 47), _crnd.uniform(3, 33), _crnd.uniform(.6, 1.4)) for _ in range(16))
GLINT_TIMES = [0, .2, .3, .4, .5, .6, .7, 1]


def glint(t):
    # parked off to the right, crosses (eased), then waits off to the left
    u = min(1, max(0, (t - .2) / .5))
    return f'{n(100 - 100 * u * u * (3 - 2 * u))}% 0'


# Streamers: wavy ribbons drifting down and across, each in its own tone
def streamer(y, amp, ph, sw):
    pts = ' '.join(f'{x},{n(y + amp * math.sin(2 * math.pi * x / 60 + ph))}' for x in range(0, 61, 3))
    return f"<polyline points='{pts}' fill='none' stroke='white' stroke-width='{sw}' stroke-linecap='round'/>"


STREAMERS = streamer(6, 2.6, 0, 1.6) + streamer(18, 2.2, 2, 1.3) + streamer(30, 2.8, 4, 1.5)

PLAIN.update({
    'confetti': ([(svg(w, h, confetti_bits(w, h, k)), f'{w}px {h}px', 'repeat', flutter(w, h, k, fall, f, amp, ph))
                  for w, h, k, fall, f, amp, ph in CONFETTI], 24, [round(i / 48, 5) for i in range(49)]),
    'glitter': ([(svg(50, 36, GLITTER), '50px 36px', 'repeat', STILL)], 3.2, [0, 1]),
    'streamers': ([(svg(60, 36, STREAMERS), '60px 36px', 'repeat', lerp('0 0', '-120px 36px'))], 9, [0, 1]),
})


# name: {'wide': ..., 'sw': ... (the switch's own tile, if it has one)}, each:
#   (map layers [(image, size, from, to)], mask from, mask to, seconds, plain animation)
# A layer's `from` can instead be its position at t (`to` None). Mask None: the fill's PLAIN layers.
MAPS = {
    'presents': {'wide': (presents_map(), None, None, 9, None)},
    'stars': {'wide': (tiled([spot(x * SK, y * SK, r * SK + 1, t) for x, y, r, o, t in STARS] + [BASE], '54px 40px', '0 0', '108px 0'), None, None, 28, None)},
    # two stripes to a repeat (twice the mask's tile), under a gloss in the trim tone
    'candy': {'wide': ([('linear-gradient(110deg, transparent 44%, {trim} 50%, transparent 56%)', '300% 100%', lambda t: f'{n(sweep(t))}% 0', None),
                        ('repeating-linear-gradient(45deg, {hi} 0 12.728px, {base} 12.728px 25.456px)', '36px 36px', '0 0', '72px 0')],
                       None, None, 9.6, None)},
    # the bulbs take the three tones in turn, and the tones step one bulb along at a time
    'fairy-lights': {'wide': ([('repeating-linear-gradient(90deg, {hi} 0 12px, {trim} 12px 24px, {base} 24px 36px)', '36px 100%', chase, None)],
                              None, None, 2.4, None)},
    # the drift in the base tone (rising with it), the near flakes highlight, the far ones trim
    'snowdrift': {'wide': ([('linear-gradient({base}, {base}) no-repeat', '100% 27%', '0 100%', '0 100%')]
                           + [(img, '60px 76px', snow1, None) for img in snow_spots(SNOW1, 60, 76, 'hi', 1.1)]
                           + [(img, '44px 52px', snow2, None) for img in snow_spots(SNOW2, 44, 52, 'trim', 1)]
                           + [(BASE.replace('base', 'trim'), 'auto', '0 0', '0 0')], None, None, 12, None)},
    # a glint and a ball for each bauble (moving with its group), strings and caps in the trim tone
    'baubles': {'wide': ([("radial-gradient(circle at " + f"{n(x - r * .35)}px {n(l + 1.6 + r - r * .4)}px, rgba(255,255,255,.95) 0 {n(r * .32)}px, transparent {n(r * .45)}px)",
                           f'{BW}px {BH}px', (lambda g: lambda t: f'{n(sway(g, t) + 1.4 * math.sin(2 * math.pi * t + 1))}px 0')(g), None) for x, l, r, _, g in BAUBLES]
                         + [(spot(x, l + 1.6 + r, r + .3, tone), f'{BW}px {BH}px', (lambda g: lambda t: f'{n(sway(g, t))}px 0')(g), None) for x, l, r, tone, g in BAUBLES]
                         + [(BASE.replace('base', 'trim'), 'auto', '0 0', '0 0')], None, None, 6.4, None)},
    # the pieces tumble through a still pattern of the three tones (the map doesn't move)
    'confetti': {'wide': ([('repeating-linear-gradient(62deg, {hi} 0 7px, {trim} 7px 14px, {base} 14px 21px)', 'auto', '0 0', '0 0')], None, None, 24, None)},
    'glitter': {'wide': ([('linear-gradient(115deg, transparent 38%, {hi} 47% 53%, transparent 62%) no-repeat', '300% 100%', glint, None), (BASE, 'auto', '0 0', '0 0')],
                         None, None, 3.2, None)},
    'streamers': {'wide': ([('linear-gradient({hi} 0 12px, {trim} 12px 24px, {base} 24px 36px)', '60px 36px', '0 0', '-120px 36px')], None, None, 9, None)},
    'ny-bubbles': {
        'sw': ([('radial-gradient(circle, {hi} 0 2.2px, transparent 2.4px)', '11px 14px', '3px 0', '3px -28px'),
                ('radial-gradient(circle, {trim} 0 1.9px, transparent 2.1px)', '13px 11px', '8px 5px', '8px -17px'), (BASE, 'auto', '0 0', '0 0')],
               '3px 0, 8px 5px, 1px 3px', '3px -28px, 8px -17px, 1px -24px', 2.8, 'fx-bubbles 2.8s linear infinite'),
        'wide': (tiled(alternate([(x, y, r + 1.2) for x, y, r in BUBBLES], 83, 59), '83px 59px', '0 0', '0 -59px') + [(BASE, 'auto', '0 0', '0 0')],
                 '0px 0px, 0px 0px', '0px -59px, 0px -94px', 3.8, 'fx-wide-bubbles 3.8s linear infinite')},
    'xmas-crystal': {
        'sw': (tiled([spot(7, 6.5, 3.7, 'hi'), spot(19, 11.5, 3.1, 'trim'), BASE], '26px 18px', '0 0', '26px 36px'),
               '0px 0px, 0 0', '26px 36px, 0 0', 4.6, 'fx-crystal 4.6s linear infinite'),
        'wide': (tiled(alternate([(x, y, r + 1.1) for x, y, r in CRYSTAL], 97, 59) + [BASE], '97px 59px', '0 0', '97px 118px'),
                 '0px 0px, 0 0', '97px 118px, 0 0', 7.2, 'fx-wide-crystal 7.2s linear infinite')},
    'xmas-flurry': {
        'sw': ([('radial-gradient(circle, {hi} 0 2.3px, transparent 2.5px)', '13px 18px', '2px 0px', '15px 36px'),
                ('radial-gradient(circle, {trim} 0 2px, transparent 2.2px)', '11px 15px', '7px 4px', '-4px 34px'), (BASE, 'auto', '0 0', '0 0')],
               '2px 0px, 7px 4px, 4px 9px', '15px 36px, -4px 34px, 13px 35px', 3.4, 'fx-flurry 3.4s linear infinite'),
        'wide': (tiled(alternate([(x, y, r + 1.2) for x, y, r in FLURRY], 89, 53), '89px 53px', '0 0', '89px 159px') + [(BASE, 'auto', '0 0', '0 0')],
                 '0px 0px, 0px 0px', '89px 159px, -71px 129px', 6.4, 'fx-wide-flurry 6.4s linear infinite')},
}
BREATHE = {'glitter': 'fx-breathe 2.2s ease-in-out infinite alternate', 'fairy-lights': 'fx-breathe 2.4s ease-in-out infinite alternate', 'xmas-crystal': 'fx-breathe 2.8s ease-in-out infinite alternate'}


def map_spec(name, ctx):
    return MAPS[name].get(ctx) or MAPS[name]['wide']


def map_vars(c, tp, name, ctx, plain):
    """--<c>-map / -msize / -anim for a mapped fill, its tones read from --<tp>-tone-*"""
    layers, _, _, secs, _ = map_spec(name, ctx)
    on = f'var(--{tp}-tone-on)'
    tones = {t: f'var(--{tp}-tone-{t})' for t in ('base', 'hi', 'trim')}
    kf = f'fx-map-{name}' + ('-sw' if ctx == 'sw' and 'sw' in MAPS[name] else '')
    extra = (f', {BREATHE[name]}' if name in BREATHE else '') + grow_anim(name, f'fx-map-{name}-grow')
    if name in STATIC_MAPS:
        return [f'  --{c}-map: {", ".join(img.format(**tones) for img, *_ in layers)};',
                f'  --{c}-msize: {on}{", ".join(at(sz, 0) for _, sz, _, _ in layers)};']
    return [f'  --{c}-map: {", ".join(img.format(**tones) for img, *_ in layers)};',
            f'  --{c}-msize: {on}{", ".join(at(sz, 0) for _, sz, _, _ in layers)};',
            f'  --{c}-mapanim: {on}{kf} {secs}s linear infinite{extra};',
            f'  --{c}-anim: var(--{c}-mapanim, {plain});']


def at(v, t):
    return v(t) if callable(v) else v


def keyframes(kf, times, mask, bg=None, msize=None, bsize=None):
    # mask, bg: lists of position-at-t functions, one per layer; msize, bsize: sizes (string or
    # size at t), written only when one of them changes
    out = [f'@keyframes {kf} {{']
    for t in times:
        m = ', '.join(f(t) for f in mask)
        line = f'  {n(t * 100) if 0 < t < 1 else (0 if t == 0 else 100)}% {{ -webkit-mask-position: {m}; mask-position: {m};'
        if msize and any(callable(v) for v in msize):
            ms = ', '.join(at(v, t) for v in msize)
            line += f' -webkit-mask-size: {ms}; mask-size: {ms};'
        if bg:
            line += f' background-position: {", ".join(f(t) for f in bg)};'
        if bsize and any(callable(v) for v in bsize):
            line += f' background-size: {", ".join(at(v, t) for v in bsize)};'
        out.append(line + ' }')
    return out + ['}']


def grow_keyframes(kf, name, bg_layers=None):
    times, msize = GROW[name]
    out = [f'@keyframes {kf} {{']
    for t in times:
        ms = ', '.join(at(v, t) for v in msize)
        line = f'  {n(t * 100) if 0 < t < 1 else (0 if t == 0 else 100)}% {{ -webkit-mask-size: {ms}; mask-size: {ms};'
        if bg_layers:
            # the drift's base layer grows with it; the rest keep their size
            sizes = [f'100% {n(drift_h(t) * .9)}%'] + [at(l[1], t) for l in bg_layers[1:]]
            line += f' background-size: {", ".join(sizes)};'
        out.append(line + ' }')
    return out + ['}']


def grow_anim(name, kf):
    return f', {kf} {PLAIN[name][1]}s linear infinite' if name in GROW else ''



STATIC_MAPS = {'confetti'}  # maps that don't move: the fill's own animation is enough
MAP_TIMES = {'glitter': GLINT_TIMES}


def map_keyframes(name):
    out = []
    if name in STATIC_MAPS:
        return out
    if name in GROW:
        out += grow_keyframes(f'fx-map-{name}-grow', name, MAPS[name]['wide'][0])
    for ctx in MAPS[name]:
        layers, mfrom, mto, _, _ = MAPS[name][ctx]
        kf = f'fx-map-{name}' + ('-sw' if ctx == 'sw' else '')
        bg = [f if callable(f) else lerp(f, t) for _, _, f, t in layers]
        msize = None
        if mfrom is None:
            mask, times, msize = [f for *_, f in PLAIN[name][0]], PLAIN[name][2], [l[1] for l in PLAIN[name][0]]
        else:
            mask, times = [lerp(mfrom, mto)], [0, 1]
        times = sorted(set(times) | {0, 1} | set(MAP_TIMES.get(name, [])))
        out += keyframes(kf, times, mask, bg, msize, [l[1] for l in layers])
    return out


HOSTS = ', '.join(h for _, h in SLOTS)


def slot_selector(kind, name):
    return ',\n'.join(f'[data-switch-scope="individual"][data-{kind}-{s}="{name}"] {h}' for s, h in SLOTS)


css = ['/* Generated by tools/seasonal-fills/build.py: edit that, not this. */',
       '/* The fills and colourings only the switches\' "Seasonal" choice offers (js/theme-init.js',
       '   SEASONS `fills` / `colours`). Each fill is defined once (--fill-<name>-*) and used by the',
       '   switch (--fx-*), wide elements (--wfx-*) and each element chosen separately (--el-*). */', '',
       '/* Colour maps (see build.py): a fill or colouring with none clears what it would inherit */',
       '[data-switch-fx] { --fx-map: initial; --fx-msize: initial; --wfx-map: initial; --wfx-msize: initial; }',
       '[data-switch-paint] { --fx-tone-on: initial; --fx-tone-base: initial; --fx-tone-hi: initial; --fx-tone-trim: initial; }',
       f'[data-switch-scope="individual"] :is({HOSTS}):not([data-switch-fx]) {{ --wfx-map: initial; --wfx-msize: initial; }}', '']
for name, (w0, h0, body, secs, (mx, my), boost, note, k) in FILLS.items():
    w, h = round(w0 * k), round(h0 * k)
    anim = f'fx-season-{name} {secs}s linear infinite'
    if name in ('fairy-lights', 'glitter'):
        anim += ', fx-breathe 1.9s ease-in-out infinite alternate'
    if name in PLAIN:
        layers, _, times = PLAIN[name]
        img, size, repeat = (', '.join(at(l[i], 0) for l in layers) for i in range(3))
        pos = ', '.join(l[3](0) for l in layers)
        plain_kf = keyframes(f'fx-season-{name}', times, [l[3] for l in layers], msize=[l[1] for l in layers])
        if name in GROW:
            plain_kf += grow_keyframes(f'fx-season-{name}-grow', name)
            anim += grow_anim(name, f'fx-season-{name}-grow')
    else:
        img, size, repeat, pos = svg(w, h, body, k), f'{w}px {h}px', 'repeat', '0 0'
        plain_kf = [f'@keyframes fx-season-{name} {{',
                    f'  from {{ -webkit-mask-position: 0 0; mask-position: 0 0; }}',
                    f'  to {{ -webkit-mask-position: {mx * w}px {my * h}px; mask-position: {mx * w}px {my * h}px; }}', '}']
    css += [f'/* {name}: {note} */', ':root {',
            f'  --fill-{name}-img: {img};', f'  --fill-{name}-size: {size};',
            f'  --fill-{name}-repeat: {repeat};', f'  --fill-{name}-pos: {pos};', f'  --fill-{name}-anim: {anim};',
            f'  --fill-{name}-comp: add;', f'  --fill-{name}-wcomp: source-over;', f'  --fill-{name}-filter: none;',
            f'  --fill-{name}-boost: {boost};', f'  --fill-{name}-oscale: 1;', '}',
            *plain_kf,
            *(map_keyframes(name) if name in MAPS else []),
            f'[data-switch-fx="{name}"] {{', '  --fx-display: block;']
    for v in ('img', 'size', 'repeat', 'pos', 'anim', 'boost'):
        css.append(f'  --fx-{v}: var(--fill-{name}-{v});')
    for v in ('img', 'size', 'repeat', 'pos', 'anim', 'comp', 'wcomp', 'boost'):
        css.append(f'  --wfx-{v}: var(--fill-{name}-{v});')
    if name in MAPS:
        css += map_vars('fx', 'fx', name, 'sw', anim) + map_vars('wfx', 'fx', name, 'wide', anim)
    css += ['}', slot_selector('fx', name) + ' {', '  --el-display: block;', '  --el-op: initial;']
    for v in ('img', 'size', 'repeat', 'pos', 'anim', 'comp', 'wcomp', 'filter', 'boost', 'oscale'):
        css.append(f'  --el-{v}: var(--fill-{name}-{v});')
    if name in MAPS:
        css += map_vars('el', 'el', name, 'wide', anim)
    css += ['}', '']
for name, (grad, st, tr, em, fg, bd) in COLOURS.items():
    css += [f'[data-switch-paint="{name}"] {{', f'  --fx-paint: {grad};', f'  --fx-strength: {st}; --fx-track: {tr}; --fx-ember: {em};',
            f'  --fx-fg: {fg};', f'  --fx-border: {bd};', '}', ':root {', f'  --paint-{name}: {grad};', f'  --paint-{name}-strength: {st};',
            f'  --paint-{name}-track: {tr};', f'  --paint-{name}-fg: {fg};', f'  --paint-{name}-border: {bd};', '}',
            slot_selector('paint', name) + ' {', f'  --el-paint: var(--paint-{name});', f'  --el-strength: var(--paint-{name}-strength, 0.78);',
            f'  --el-track: var(--paint-{name}-track, initial);', f'  --el-fg: var(--paint-{name}-fg);', f'  --el-border: var(--paint-{name}-border);', '}', '']
# Seasonal twins of everyday fills: the same shapes, with a colour map (Christmas, New Year)
for name, base in (('xmas-crystal', 'crystal'), ('xmas-flurry', 'flurry'), ('ny-bubbles', 'bubbles')):
    plain_sw, plain_w = MAPS[name]['sw'][4], MAPS[name]['wide'][4]
    if name in BREATHE:
        plain_sw += ', ' + BREATHE[name]
        plain_w += ', ' + BREATHE[name]
    sw = '\n'.join(l for l in switch_block(base).split('\n') if not l.strip().startswith('--fx-anim'))
    css += [f'/* {name}: {base} with a colour map */', f'[data-switch-fx="{name}"] {{', sw.rstrip()]
    css += map_vars('fx', 'fx', name, 'sw', plain_sw)
    for v in ('img', 'size', 'repeat', 'pos', 'comp', 'wcomp', 'boost'):
        css.append(f'  --wfx-{v}: var(--fill-{base}-{v});')
    css += map_vars('wfx', 'fx', name, 'wide', plain_w)
    css += ['}', slot_selector('fx', name) + ' {', '  --el-display: block;', '  --el-op: initial;']
    for v in ('img', 'size', 'repeat', 'pos', 'comp', 'wcomp', 'filter', 'boost', 'oscale'):
        css.append(f'  --el-{v}: var(--fill-{base}-{v});')
    css += map_vars('el', 'el', name, 'wide', plain_w) + ['}', *map_keyframes(name), '']
# ---- Fireworks (owner, 2026-12-03): frame by frame ----------------------------------------------
# A rocket climbs, the shell bursts, and the sparks fly out at the same size, slow, fall under
# gravity and fade. Each burst is a strip of frames stacked far apart (more than any element is
# tall), so only the frame in use is ever over the element; the strip is stepped one frame at a
# time. All bursts start on a shared grid of frame times, so one set of keyframes with steps()
# moves every running burst together, evenly. With a colour map each burst is white-hot at the
# core and takes the colouring's tones further out.
def p1(v):
    return f'{v:.1f}'.rstrip('0').rstrip('.')


def burst_frames(s, rmax, dot, drop, seed, nb=22):
    rr = __import__('random').Random(seed)
    rays = [(i * 2 * math.pi / 24 + rr.uniform(-.12, .12), rr.uniform(.5, 1)) for i in range(24)]
    frames, c = [], s / 2
    for k in range(3):  # the rocket, climbing to the centre
        y = s - (s / 2) * (k + 1) / 3
        frames.append(f"<path d='M{p1(c)} {p1(y + s * .14)}V{p1(y)}' stroke='white' stroke-opacity='.45' stroke-width='{p1(dot * .9)}' stroke-linecap='round'/>"
                      f"<path d='M{p1(c)} {p1(y)}h0' stroke='white' stroke-width='{p1(dot * 1.9)}' stroke-linecap='round'/>")
    for k in range(nb):
        u = k / (nb - 1)
        dots = streaks = ''
        for i, (a, sp) in enumerate(rays):
            if k > nb * .6 and (i + k // 2) % 3 == 0:  # a few sparks go out early: a twinkle as they fade
                continue
            r, dy = rmax * sp * (1 - (1 - u) ** 2.4), drop * u * u
            x, y = c + r * math.cos(a), c + r * math.sin(a) + dy
            dots += f'M{p1(x)} {p1(y)}h0'
            if k < nb // 2:  # a short streak behind each spark while it's fast
                r2 = r * .78
                streaks += f'M{p1(c + r2 * math.cos(a))} {p1(c + r2 * math.sin(a) + dy * .8)}L{p1(x)} {p1(y)}'
        out = f"<g opacity='{n(min(1, 1.15 * (1 - u) ** .75))}' stroke='white' stroke-linecap='round'>"
        if k == 0:
            out += f"<path d='M{p1(c)} {p1(c)}h0' stroke-width='{p1(dot * 6)}' stroke-opacity='.8'/>"
        if streaks:
            out += f"<path d='{streaks}' stroke-opacity='.45' stroke-width='{p1(dot * .8)}'/>"
        frames.append(out + f"<path d='{dots}' stroke-width='{p1(dot * 2)}'/></g>")
    return frames


FW_SP, FW_TICK, FW_TICKS = 170, .044, 75           # frame spacing; a frame's time; frames a loop (3.3s)
FW_BURSTS = [(.14, .4, 0), (.72, .32, 16), (.44, .62, 33), (.9, .7, 48), (.3, .22, 61)]  # x, y, start (frames)
FW_SIZES = {'wide': (84, 34, 1.4, 10), 'sw': (28, 11, .7, 3.5)}  # frame size, burst radius, spark, drop


def fw_strip(ctx):
    s, rmax, dot, drop = FW_SIZES[ctx]
    frames = burst_frames(s, rmax, dot, drop, 11)
    body = ''.join(f"<g transform='translate(0 {i * FW_SP})'>{f}</g>" for i, f in enumerate(frames))
    return svg(s, (len(frames) + 1) * FW_SP, body), len(frames)


def fw_css(ctx):
    s, rmax, dot, drop = FW_SIZES[ctx]
    img, nf = fw_strip(ctx)
    h = (nf + 1) * FW_SP

    def pos(px, py, k):  # frame k of the strip, centred at (px, py) of the element; k = nf is the empty slot
        return f'calc({n(px * 100)}% + {n(px * s - s / 2)}px) calc({n(py * 100)}% + {n(py * h - k * FW_SP - s / 2)}px)'

    def frame(start, tick):
        d = (tick - start) % FW_TICKS
        return d if d < nf else nf

    def stop(tick, frames, steps=None):
        pct = n(tick / FW_TICKS * 100)
        m = ', '.join(pos(px, py, k) for (px, py, _), k in zip(FW_BURSTS, frames))
        tf = f' animation-timing-function: steps({steps}, end);' if steps else ''
        return f'  {pct}% {{ -webkit-mask-position: {m}; mask-position: {m};{tf} }}'

    starts = sorted({st % FW_TICKS for _, _, st in FW_BURSTS})
    bounds = sorted({0, FW_TICKS} | set(starts) | {(st + nf) % FW_TICKS for st in starts})
    kf = f'fx-season-fireworks{"-sw" if ctx == "sw" else ""}'
    out = [f'@keyframes {kf} {{']
    for a, b in zip(bounds, bounds[1:]):
        out.append(stop(a, [frame(st, a) for _, _, st in FW_BURSTS], b - a))
        # just before a burst starts it is still empty, and the others have stepped to their frame at b
        if any(st % FW_TICKS == b % FW_TICKS for _, _, st in FW_BURSTS):
            pre = [nf if st % FW_TICKS == b % FW_TICKS else frame(st, b) for _, _, st in FW_BURSTS]
            out.append(stop(b - .01, pre).replace(f'{n((b - .01) / FW_TICKS * 100)}%', f'{n(b / FW_TICKS * 100 - .01)}%'))
    out.append(stop(FW_TICKS, [frame(st, FW_TICKS) for _, _, st in FW_BURSTS]))
    out.append('}')
    idle = ', '.join(pos(px, py, frame(st, 0)) for px, py, st in FW_BURSTS)
    bpos = [f'calc({n(px * 100)}% + {n(px * s - s / 2)}px) calc({n(py * 100)}% + {n(py * s - s / 2 + drop * .4)}px)' for px, py, _ in FW_BURSTS]
    return img, f'{s}px {h}px', idle, f'{kf} {round(FW_TICKS * FW_TICK, 2)}s linear infinite', out, bpos, s


def fw_map(tp, bpos, s):
    on = f'var(--{tp}-tone-on)'
    t = {k: f'var(--{tp}-tone-{k})' for k in ('base', 'hi', 'trim')}
    layers = [f"radial-gradient(closest-side, {t['hi']} 0 30%, {t['trim']} 62%, {t['base']} 100%) {p} no-repeat" for p in bpos]
    return [f'  --{tp if tp == "el" else "X"}-map: {", ".join(layers + [f"linear-gradient({t["base"]}, {t["base"]})"])};',
            f'  --{tp if tp == "el" else "X"}-msize: {on}{", ".join([f"{s}px {s}px"] * len(bpos) + ["auto"])};']


fw_w, fw_s = fw_css('wide'), fw_css('sw')
nb = len(FW_BURSTS)
css += ['/* fireworks: rockets climb and burst, the sparks spread, fall and fade (frame by frame) */', ':root {',
        f'  --fw-strip: {fw_w[0]};', f'  --fw-strip-sw: {fw_s[0]};',
        f'  --fill-fireworks-img: {", ".join(["var(--fw-strip)"] * nb)};', f'  --fill-fireworks-size: {fw_w[1]};',
        '  --fill-fireworks-repeat: no-repeat;', f'  --fill-fireworks-pos: {fw_w[2]};', f'  --fill-fireworks-anim: {fw_w[3]};',
        '  --fill-fireworks-comp: add;', '  --fill-fireworks-wcomp: source-over;', '  --fill-fireworks-filter: none;',
        '  --fill-fireworks-boost: 1.35;', '  --fill-fireworks-oscale: 1;', '}', *fw_w[4], *fw_s[4],
        '[data-switch-fx="fireworks"] {', '  --fx-display: block;',
        f'  --fx-img: {", ".join(["var(--fw-strip-sw)"] * nb)};', f'  --fx-size: {fw_s[1]};', '  --fx-repeat: no-repeat;',
        f'  --fx-pos: {fw_s[2]};', f'  --fx-anim: {fw_s[3]};', '  --fx-boost: 1.35;']
css += [l.replace('--X-', '--fx-') for l in fw_map('fx', fw_s[5], fw_s[6])]
for v in ('img', 'size', 'repeat', 'pos', 'anim', 'comp', 'wcomp', 'boost'):
    css.append(f'  --wfx-{v}: var(--fill-fireworks-{v});')
css += [l.replace('--X-', '--wfx-') for l in fw_map('fx', fw_w[5], fw_w[6])]
css += ['}', slot_selector('fx', 'fireworks') + ' {', '  --el-display: block;', '  --el-op: initial;']
for v in ('img', 'size', 'repeat', 'pos', 'anim', 'comp', 'wcomp', 'filter', 'boost', 'oscale'):
    css.append(f'  --el-{v}: var(--fill-fireworks-{v});')
css += fw_map('el', fw_w[5], fw_w[6]) + ['}', '']
for name, (b, hi, trim) in TONES.items():
    vals = lambda p: [f'  --{p}-tone-on: ;', f'  --{p}-tone-base: {b}; --{p}-tone-hi: {hi}; --{p}-tone-trim: {trim};']
    css += [f'/* {name}: tones for colour maps */', f'[data-switch-paint="{name}"] {{', *vals('fx'), '}',
            slot_selector('paint', name) + ' {', *vals('el'), '}', '']
OUT.write_text('\n'.join(css))
print(f'{OUT.name}: {len(FILLS)} fills, {len(COLOURS)} colourings, {len(MAPS)} colour maps, {OUT.stat().st_size} bytes')
