#!/usr/bin/env python3
# Keep the Lantern Lit: the Starfire flame's braziers (owner, 2026-12-26). Not a hue like the
# other colours, and not a painted fire like the rainbow's: the gold fire's own moving shape is
# a WINDOW onto a night sky (Gemini's painting, _art/lantern-starfire/sky.jpg). The sky and its
# stars stay where they are (the stars only twinkle, the sky shimmers a little); the flame's
# outline moves over them. The looks `starfire` and `starfire-black`.
#
# What a brazier is, from the gold fire's picture of it (images/lantern/[<theme>/]brazier-*.webp):
#   - above the rim, wherever the gold fire is, the sky shows (`window`), down to the front of the
#     rim, with a pale heart where the fire is hottest, a thin bright edge and a violet glow;
#   - the openings in the bowl's sides are a second window, onto the sky's foot, darker, with a
#     few small stars of their own;
#   - the fire's light on coals, metal and stone is turned the colours at the sky's foot, and on
#     the stone it swells and fades (the smaller fires have a fainter share of the roaring one's);
#   - the front metal keeps mostly its average light over the loop (the gold fire's flicker on it
#     is sharp once it is blue).
# The gold fire's outline jumps from frame to frame, which a window shows up. So: a wisp that
# breaks away fades in and out where it is, and a large one that drifts clear of the fire is
# taken out (`loose`); small holes in the window are filled; the steady fire's outline is run
# together with the three frames either side (`calm_window`); and the low fire is the steady
# fire's flame made small, over the unlit brazier (its own is a few tongues lost in smoke).
#
# Black over Starfire (owner: "eclipse", its edge "wider, more colourful", "the glowing outlines
# only at the extremities" with the openings' edges lit too): the window is black with only the
# stars in it, and the sky's brightest colours in a band where it meets the open air, in an even
# band along the front of the rim, and round each opening in the bowl's sides.
#
# Christmas and New Year (owner, 2026-12-26: built first from each theme's own gold fire, "the
# flames look different, with the middle flame level looking like the highest, and the bowl
# window effects seem to be missing entirely"): the same flame as Classic's, not the theme's
# own. The themes' braziers are Classic's with decorations, so Classic's window is set into
# them as it is (behind the theme's front: Gemini's mask of it), over the theme's unlit brazier;
# what the fire lights below the rim is still the theme's own gold picture. Classic's windows are
# kept in a file between the runs (CACHE), so Classic is made first.
#
# Drawn at twice the size and written at the other colours' (330 x 391, 18 frames).
# Writes images/lantern/flames/<look>/[<theme>/]brazier-<state>.webp. Then run
#     node _scripts/lantern_flames.mjs starfire starfire-black
# for their scene lights and Discord pictures.
#
# Run by hand (from the root; Pillow, numpy and scipy). One theme takes about ten minutes; with
# no theme named, Classic is made and then the other two side by side (a theme named alone needs
# Classic to have been made since the machine started):
#     python3 -I _scripts/lantern_starfire.py [classic|christmas|newyear] [own|all|<colour> …] [<strength> …]
# (`own`, or no colour named: the sky as painted; a colour: Starfire over it; `all`: every one)
import colorsys, os, shutil, subprocess, sys, tempfile
import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lantern_rainbow as lr           # its helpers, Gemini's masks of our braziers, the bowl's openings

ROOT, LN = lr.ROOT, lr.LN
ART = ROOT + '/_art/lantern-starfire/'
K, W, H, CX, CY, A, B = lr.K, lr.W, lr.H, lr.CX, lr.CY, lr.A, lr.B
sm, gf, hsv, rgb, over, yy, xx = lr.sm, lr.gf, lr.hsv, lr.rgb, lr.over, lr.yy, lr.xx
N = 18                                 # frames in the gold fire's loop
STATES = ('smoldering', 'steady', 'roaring')
# Starfire over a colour (owner, 2026-12-27: "make starfire a modifier for other colours ... all
# colours with black"): the sky turned toward the colour, keeping under half of its own play of
# hues, and the rim, glow, heart, openings and stone with it; the stars stay gold. The looks
# `<colour>-starfire` and `<colour>-starfire-black` (`starfire` and `starfire-black` are the sky
# as painted). Each colour: its hue and strength (as in api/_lantern_flames.js), and where it
# needs them: `vpow`, `vmul` a darker sky (a pale colour washes the clouds out; gold's stars are
# gold on gold), `smin` at least this much colour in it, `edge` how much colour black's edge has
# at the least (white's is silver: with the others' 0.62 it came out blue), `lit` how much colour
# its light on metal, coals and stone keeps (white's rim came out blue: owner, "a bit blue-ish in
# places, mainly on the metal rim"), `wheel` the rainbow
# (red at the fire's foot to violet at its tip).
OVER = {
    'gold': dict(hue=38, sat=1, vpow=1.25),
    'red': dict(hue=355, sat=1),
    'blue': dict(hue=205, sat=1),
    'green': dict(hue=120, sat=0.9),
    'violet': dict(hue=280, sat=0.9),
    'pink': dict(hue=325, sat=0.95),
    'teal': dict(hue=168, sat=0.95),
    'copper': dict(hue=14, sat=1),
    'ice': dict(hue=192, sat=0.45, vpow=1.5, vmul=0.95, smin=0.3, edge=0.3),
    'rainbow': dict(hue=290, sat=0.85, wheel=True),
    'white': dict(hue=215, sat=0.12, vpow=1.8, vmul=0.95, smin=0.06, edge=0.0, lit=0.1),
}
THEMES = {'classic': '', 'christmas': 'christmas/', 'newyear': 'newyear/'}
NAME = next((a for a in sys.argv[1:] if a in THEMES), 'classic')
THEME = THEMES[NAME]
FRONT = lr.FRONT if not THEME else lr.mask(f'{NAME}-front', 'front')
BACK = lr.BACK if not THEME else lr.mask(f'{NAME}-back', 'back')
FRONT_S, BACK_S = gf(FRONT, 0.6), gf(BACK, 0.6)
SEVEN = (0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06)   # a frame run together with the three either side
SMALL = (0.66, 0.55)                   # the low fire: the steady one's width and height, times these
REACH = {'smoldering': 0.35, 'steady': 0.6, 'roaring': 1.0}   # each fire's share of the light on the stone
VOID = np.array([0.012, 0.012, 0.03])  # the black fire's black
EDGE = 17.0                            # how wide its coloured edge is (small-picture pixels)
r = np.random.default_rng(12)
CACHE = os.path.join(tempfile.gettempdir(), 'lantern-starfire-classic.npz')   # Classic's windows, for the themes


def noise(cell, seed):
    q = np.random.default_rng(seed).random((H // cell + 3, W // cell + 3))
    return ndimage.zoom(q, cell, order=3)[:H, :W]


def gold(st, n):
    return lr.load(f'{LN}{THEME}brazier-{st}.webp', n % N)


# --- The sky -------------------------------------------------------------------------------
# Gemini's painting, its bright foot at the fire's foot, the fire's width across its middle,
# brightened (it is a dark night, and the page behind the fire is dark too)
_side = 250 * K
_p = np.asarray(Image.open(ART + 'sky.jpg').convert('RGB').resize((_side, _side), Image.LANCZOS)).astype(np.float32) / 255
SKY = np.zeros((H, W, 3), np.float32)
_x0, _y0 = CX - _side // 2, CY + 22 * K - _side
_ys, _xs = max(0, _y0), max(0, _x0)
SKY[_ys:_y0 + _side, _xs:_x0 + _side] = _p[_ys - _y0:, _xs - _x0:_xs - _x0 + (W - _xs)][:H - _ys, :min(W, _x0 + _side) - _xs]
_h, _s, _v = hsv(SKY)
SKY = rgb(_h, np.clip(_s * 1.08, 0, 1), np.clip(_v ** 0.8 * 1.5, 0, 1))
_ph, _px, _py = noise(60, 7), noise(90, 8), noise(90, 9)


def shimmer(n):
    """The sky at frame n (owner: "the still painting with the gentle shimmer"): bands of light
    climbing it, each part to its own beat, and its clouds stirring by a pixel or two."""
    t = n / N
    dx = 2.2 * K * np.sin(2 * np.pi * (t + _px * 2))
    dy = 2.2 * K * np.sin(2 * np.pi * (t + _py * 2))
    moved = np.dstack([ndimage.map_coordinates(SKY[..., c], [yy + dy, xx + dx], order=1, mode='nearest') for c in range(3)])
    band = np.sin(2 * np.pi * (t + yy / (150.0 * K) + _ph * 1.5))
    h0, s0, v0 = hsv(moved)
    return rgb(h0 + 0.012 * band, np.clip(s0 * (1 - 0.06 * band), 0, 1), np.clip(v0 * (1 + 0.22 * band), 0, 1))


# The painting as it is, and each part's hue from its middle one (weighted by how colourful and
# bright the part is): what is kept of it when the sky is turned toward a colour
SKY0 = SKY
_h0, _s0, _v0 = hsv(SKY0)
_w = _s0 * _v0
_mid = (np.arctan2((np.sin(_h0 * 2 * np.pi) * _w).sum(), (np.cos(_h0 * 2 * np.pi) * _w).sum()) / (2 * np.pi)) % 1
_off = ((_h0 - _mid + 0.5) % 1) - 0.5


def colour(c=''):
    """Set the sky and its accents for Starfire over a colour ('' : the sky as painted)."""
    global SKY, FOOT_H, FOOT_S, RIM_C, GLOW_C, HEART_C, EDGE_PULL, EDGE_SAT, LIT_SAT
    o = OVER.get(c, {})
    wheel = bool(o.get('wheel'))
    # the edge of black: how far its hue is drawn to the sky's foot below it (the rainbow's keeps
    # the hue of where it is), and the least colour it has
    EDGE_PULL, EDGE_SAT = (0.0 if wheel else 0.6), o.get('edge', 0.62)
    # how much of the gold light's own strength of colour what the fire lights keeps (white: little)
    LIT_SAT = o.get('lit', 1.0)
    RIM_C, GLOW_C, HEART_C = np.array([0.45, 0.5, 1.0]), np.array([0.35, 0.3, 0.95]), np.array([0.86, 0.88, 1.0])
    if not o:
        SKY = SKY0
    else:
        sat, smin = o['sat'], o.get('smin', 0.0)
        base = np.clip((CY + 10 * K - yy) / (215.0 * K), 0, 1) * 285 / 360 if wheel else o['hue'] / 360
        SKY = rgb(base + _off * 0.45 * (0.4 if wheel else 1), np.clip(np.maximum(_s0 * sat * (1.1 if sat > 0.5 else 1), smin * (_s0 > 0.02)), 0, 1),
                  np.clip(_v0 ** o.get('vpow', 1.0) * o.get('vmul', 1.0), 0, 1))
        if not wheel:
            tone = lambda s_, v_: np.array(colorsys.hsv_to_rgb(o['hue'] / 360, min(1, s_ * max(sat, smin)), v_))
            RIM_C, GLOW_C, HEART_C = tone(0.55, 1.0), tone(0.7, 0.95), tone(0.14, 1.0)
    # The colours at the sky's foot, across the bowl, run together (as painted: pink and violet in
    # the middle, bluer and a little teal outward). What the fire lights below the rim takes them
    foot = SKY[CY - 30 * K:CY + 18 * K].mean(0)
    foot = np.stack([ndimage.gaussian_filter1d(foot[:, j], 10 * K) for j in range(3)], -1)
    FOOT_H, FOOT_S, _ = hsv(foot)


colour()

# The stars: Gemini's painted ones (the stars ember sheet), set once, and specks between them
SHEET = Image.open(LN + 'embers/stars.webp').convert('RGBA')
STARS = [(int(CX + r.normal(0, 62) * K), int(CY - 8 * K - r.random() ** 0.85 * 185 * K), int(r.integers(0, 8)),
          (5 + r.random() ** 2 * 13) * K, r.random(), int(r.integers(1, 3))) for _ in range(85)]
DUST = [(int(CX + r.normal(0, 70) * K), int(CY - r.random() * 195 * K), r.random(), int(r.integers(1, 4))) for _ in range(260)]


def starfield(t, stars, dust):
    """The stars (RGBA) and the specks (0-1) at a point of the loop: each twinkles to its own beat."""
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    for (x, y, i, s, ph, c) in stars:
        tw = 0.55 + 0.45 * np.sin(2 * np.pi * (c * t + ph))
        s2 = max(3, int(s * (0.7 + 0.3 * tw)))
        g = SHEET.crop((i * 96, 0, i * 96 + 96, 96)).resize((s2, s2), Image.LANCZOS)
        g.putalpha(g.split()[3].point(lambda v: int(v * tw)))
        im.alpha_composite(g, (x - s2 // 2, y - s2 // 2))
    d = np.zeros((H, W), np.float32)
    for (x, y, ph, c) in dust:
        if 0 <= x < W and 0 <= y < H:
            d[y, x] = 0.5 + 0.5 * np.sin(2 * np.pi * (c * t + ph))
    return np.asarray(im).astype(np.float32) / 255, np.clip(gf(d, 0.45) * 5, 0, 1)


# --- This theme's brazier ------------------------------------------------------------------
COLD = lr.load(f'{LN}{THEME}brazier-cold.webp')
# The openings in the bowl's sides (where the gold fire's coals show; not the bars across them,
# which it lights too), and their sparkles: as many for their size as the fire above has (about
# 1.6 stars and 5 specks to every 1000 square pixels of the small picture), well inside them
GAPS = lr.jewel_coals(THEME)[1] * (1 - gf(lr.FRONT, 0.6))
if THEME:
    # A theme's bars are Classic's (so Classic's mask of them, above: the theme's own paints its
    # whole front, openings and all), and its decorations hide some of the openings: only where
    # its own gold fire glows brightly through, and nothing outside Classic's openings (New
    # Year's fairy lights)
    _v = np.mean([gold('roaring', i)[..., :3].max(-1) for i in range(N)], 0)
    _classic = ndimage.binary_dilation(lr.jewel_coals('')[1] * (1 - gf(lr.FRONT, 0.6)) > 0.5, iterations=3 * K)
    GAPS = GAPS * sm(0.54, 0.7, gf(_v, 1.0)) * _classic
DROP = 62 * K                          # how far down the sky's foot is set for them
_gy, _gx = np.nonzero(ndimage.binary_erosion(GAPS > 0.6, iterations=2 * K))
_area = (GAPS > 0.6).sum() / K / K
_ns, _nd = round(_area * 1.6 / 1000), round(_area * 5.2 / 1000)
_pick = r.choice(len(_gy), _ns + _nd, replace=False) if len(_gy) >= _ns + _nd else np.arange(0)
STARS2 = [(int(_gx[i]), int(_gy[i]), int(r.integers(0, 8)), (4 + r.random() ** 2 * 5) * K, r.random(), int(r.integers(1, 3))) for i in _pick[:_ns]]
DUST2 = [(int(_gx[i]), int(_gy[i]), r.random(), int(r.integers(1, 4))) for i in _pick[_ns:]]
_fn = noise(40, 31)[CY]                # the stone's light: each part to its own beat
# Where the fire's light falls on the stone, and how bright the stone is there: from the gold
# roaring fire, the only one whose light reaches it
_rg = [gold('roaring', i) for i in range(N)]
FLOORK = np.mean([lr.lit_by_gold(q, COLD) for q in _rg], 0) * sm(CY + 58 * K, CY + 74 * K, yy)
FLOORV = np.mean([q[..., :3].max(-1) for q in _rg], 0)
del _rg
# The window ends along the front of the rim (the near half of its ellipse; owner: "following
# the contours of the bowl"), and never covers the front metal
LIP = CY + B * np.sqrt(1 - np.clip((xx - CX) / float(A), -1, 1) ** 2)
TOP = 1 - sm(-2 * K, 3 * K, yy - LIP)
RIM_TOP = LIP - 7 * K                  # the front rim's top edge, as seen
MOUTH = 1 - sm(0.8, 1.1, ((xx - CX) / float(A)) ** 2 + ((yy - CY) / float(B + 4 * K)) ** 2)
ABOVE = gf((yy < CY - 2 * K).astype(np.float32), 1.0) * (1 - BACK_S) * (1 - FRONT_S)   # above the bowl, but for its metal
OPEN_AIR = (COLD[..., 3] < 0.19) & (yy < CY - 2 * K)
METALFREE = ~ndimage.binary_dilation((FRONT > 0.4) | (BACK > 0.4), iterations=2 * K) & (yy < RIM_TOP)

_cache = {}


def once(key, make):
    if key not in _cache:
        _cache[key] = make()
    return _cache[key]


def warm_air(st, n):
    """Anything warm in the open air above the bowl (where the unlit picture is empty, or its grey
    smoke; smoke is see-through, the metal isn't): a fire's dim outer wisps and its sparks."""
    def make():
        g = gold(st, n)
        h_, s_, _ = hsv(g[..., :3])
        cs = hsv(COLD[..., :3])[1]
        air = ((COLD[..., 3] < 0.19) | ((cs < 0.2) & (COLD[..., 3] < 0.9))) * (yy < CY - 2 * K) * (1 - FRONT_S) * (1 - BACK_S)
        return air * ((h_ < 0.2) | (h_ > 0.92)) * sm(0.08, 0.25, s_) * sm(0.05, 0.3, g[..., 3])
    return once(('air', st, n % N), make)


def raw(st, n):
    """One frame of the gold fire, read: how much of each pixel is its light (`k`), the window
    that makes above the rim (`up`), and its colour (`h`, `s`, `v`)."""
    def make():
        g = gold(st, n)
        # (a nearly clear pixel's colour is the picture file's noise, not fire)
        k = lr.lit_by_gold(g, COLD) * sm(0.1, 0.4, g[..., 3])
        h_, s_, v = hsv(g[..., :3])
        # Above the rim, not only what is flame-coloured: anything the unlit brazier doesn't have
        # (the fire's pale heart, its dim outer wisps), but for the back spikes and rim, which
        # the fire only lights (its bright heart counts even over a back spike)
        d = np.sqrt((((g[..., :3] * g[..., 3:]) - (COLD[..., :3] * COLD[..., 3:])) ** 2).sum(-1))
        warm = ((h_ < 0.2) | (h_ > 0.94)) * sm(0.2, 0.4, s_)
        hot = sm(0.72, 0.9, v) * ((h_ < 0.24) | (h_ > 0.94))
        fire = np.maximum(np.maximum(warm, hot) * (1 - BACK_S), hot)
        k = np.maximum(k, sm(0.07, 0.2, d) * fire * TOP * (1 - FRONT_S))
        a0 = warm_air(st, n)
        if st == 'smoldering':
            # The low fire's dark red wisps are thin and ragged: only their solid parts, run
            # together with the frames either side, count (this only reaches the bowl's mouth
            # now: above it the low fire is the steady one, made small)
            a1 = 0.25 * warm_air(st, n - 1) + 0.5 * a0 + 0.25 * warm_air(st, n + 1)
            ku = np.maximum(k, sm(0.3, 0.55, gf(a1, 2.0 * K)) * np.clip(gf(a1, 1.0) * 1.5, 0, 1))
            k = np.maximum(k, a0 * sm(0.4, 0.6, s_) * sm(0.3, 0.5, v))
        else:
            k = np.maximum(k, a0)
            ku = k
        up = ku * TOP * (1 - FRONT_S)
        # A small hole in the window (the gold fire's brightest streak, missed for a frame or
        # two; a back spike with the fire all round it) is filled: the gold showed through it
        m = up > 0.5
        hole = ndimage.binary_fill_holes(m) & ~m
        if hole.any():
            lab, cnt = ndimage.label(hole)
            ok = np.bincount(lab.ravel(), minlength=cnt + 1) < 500 * K * K
            ok[0] = False
            fill = np.clip(gf(ndimage.binary_dilation(ok[lab], iterations=3 * K).astype(np.float32), 1.0) * 2, 0, 1)
            up = np.maximum(up, fill * (gf(m.astype(np.float32), 2.0 * K) > 0.2) * TOP)
        return dict(g=g, k=k, up=up, a0=a0, h=h_, s=s_, v=v)
    return once(('raw', st, n % N), make)


def loose(st):
    """A fire's pieces that break away above it, over its loop. In the gold fire one is there in
    one frame and gone the next. The sky behind the window doesn't move, so a piece can fade in
    and out where it is. Returns, for each frame: the window of the loose pieces as it is to be
    shown, where that replaces the frame's own (`zone`), and where a piece is well clear of the
    fire (`far`: it gets no pale heart). Small sparks are left as they are."""
    def make():
        ups = np.stack([raw(st, i)['up'] for i in range(N)])
        big, small, zone, far = (np.zeros_like(ups) for _ in range(4))
        pieces, stray = [], []
        for i in range(N):
            lab, cnt = ndimage.label(ups[i] > 0.25)
            if not cnt:
                pieces.append(lab)
                stray.append(set())
                continue
            foot = np.unique(lab[(yy > CY - 14 * K) & (lab > 0)])       # the fire itself: what stands in the bowl
            main = np.isin(lab, foot) & (lab > 0)
            ids = np.arange(cnt + 1)
            off = (ids > 0) & ~np.isin(ids, foot)
            bigid = off & (np.bincount(lab.ravel(), minlength=cnt + 1) >= 10 * K * K)
            bl, bc = ndimage.label(bigid[lab])
            pieces.append(bl)
            dist = ndimage.distance_transform_edt(~main)
            stray.append({j for j in range(1, bc + 1) if dist[bl == j].min() > 14 * K})
            big[i] = ups[i] * ndimage.binary_dilation(bigid[lab], iterations=K)
            small[i] = ups[i] * (off & ~bigid)[lab]
            zone[i] = (~ndimage.binary_dilation(main, iterations=K)) * OPEN_AIR
            far[i] = sm(12 * K, 26 * K, dist)
        # A large piece that drifts well clear of the fire (a tongue that rises off the roaring
        # fire's tip and hangs alone above it: a scrap of sky in mid-air) is taken out, for its
        # whole life: the same piece in the frames before and after, found by where it is
        for _ in range(N):
            for i in range(N):
                for j in ((i - 1) % N, (i + 1) % N):
                    if stray[j]:
                        gone = ndimage.binary_dilation(np.isin(pieces[j], list(stray[j])), iterations=8 * K)
                        stray[i] |= {int(q) for q in np.unique(pieces[i][gone]) if q > 0}
        for i in range(N):
            if stray[i]:
                big[i] = big[i] * ~ndimage.binary_dilation(np.isin(pieces[i], list(stray[i])), iterations=2 * K)
        # Each piece keeps its own shape in each frame (run together, they leave ghosts where it
        # has moved on); it is only fainter in its first and last frames: as much as any of the
        # fire was near it in the two frames before, and will be in the two after. (Any of the
        # fire: a wisp that was part of the flame a frame ago and has just come away is not new.)
        near = np.stack([gf(ndimage.binary_dilation(q > 0.25, iterations=7 * K).astype(np.float32), 2 * K) for q in ups])
        env = np.minimum((np.roll(near, 2, 0) + np.roll(near, 1, 0) + near) / 3, (near + np.roll(near, -1, 0) + np.roll(near, -2, 0)) / 3)
        return np.maximum(big * sm(0.2, 0.95, env), small), zone, zone * far
    return once(('loose', st), make)


def held(st):
    """Over a fire's loop: the window held in the bowl's mouth (there a small fire's flames come
    and go at the sides, sky one frame and coals the next: the most it is at any point of the
    loop, but for one frame's stray spark), the fire's average brightness, and everywhere its
    window ever is."""
    def make():
        ups = np.stack([raw(st, i)['up'] for i in range(N)])
        lift = np.mean([sm(0.3, 0.8, raw(st, i)['v']) for i in range(N)], 0)
        return gf(np.sort(ups, 0)[-3], 1.0) * MOUTH, lift, gf(ups.max(0), 1.5)
    return once(('held', st), make)


def own(st, n):
    """A fire's own window at frame n, its loose pieces faded and its mouth held; with it the
    frame's light (`k`), how hot each part is, and its brightness."""
    def make():
        q = raw(st, n)
        soft, zone, far = (a[n % N] for a in loose(st))
        hu, hl, _ = held(st)
        up = np.maximum(q['up'] * (1 - zone) + soft * zone, hu)
        lift = sm(0.3, 0.8, q['v']) * (1 - MOUTH * 0.85) + hl * MOUTH * 0.85
        return dict(up=up, k=np.maximum(q['k'], up), zone=zone, far=far, heat=q['v'] * (1 - 0.35 * q['s']), lift=lift)
    return once(('own', st, n % N), make)


def calm_window(st, n):
    """The window's outline run together with the three frames either side: where the flame has
    moved, its edge is half there for a frame, not there and then gone."""
    return sum(w * own(st, n + j - 3)['up'] for j, w in enumerate(SEVEN))


def small_steady(n):
    """The steady fire's window and heat, made small and set in the bowl: the low fire's."""
    def make():
        sx, sy = SMALL
        ax, ay = CX, CY + 2 * K
        f = lambda q: ndimage.affine_transform(q, [1 / sy, 1 / sx], offset=[ay - ay / sy, ax - ax / sx], order=1)
        return f(calm_window('steady', n)), f(own('steady', n)['heat'])
    return once(('small', n % N), make)


def classic(st):
    """Classic's windows over a fire's loop, and what goes with them, for a theme's brazier."""
    def make():
        if not os.path.exists(CACHE):
            sys.exit('Make Classic first: python3 -I _scripts/lantern_starfire.py classic')
        z = np.load(CACHE)
        return {key: z[f'{st}-{key}'].astype(np.float32) for key in ('up', 'far', 'heat', 'lift')}
    return once(('classic', st), make)


def ever(st):
    """Everywhere a fire's window is at some point of its loop."""
    return gf(classic(st)['up'].max(0), 1.5) if THEME else held(st)[2]


def window(st, n):
    """The window as it is shown at frame n, and what goes with it (see `own`); `under`: how much
    of the picture below it is kept where the loose pieces' window replaces the frame's own."""
    def make():
        if THEME:
            # Classic's flame, behind this theme's front; above the bowl, over its unlit brazier
            # (its smoke, fainter, under the low fire; nothing under the others)
            c = classic(st)
            up = c['up'][n % N] * TOP * (1 - FRONT_S)
            return dict(up=up, k=np.maximum(raw(st, n)['k'], up), zone=ABOVE, far=c['far'][n % N], heat=c['heat'][n % N],
                        lift=c['lift'][n % N], under=0.6 if st == 'smoldering' else 0.0)
        q, o = raw(st, n), dict(own(st, n))
        o['under'] = 1 - q['k']
        if st == 'steady':             # (the roaring fire is big enough not to need it)
            o['up'] = calm_window(st, n)
            o['k'] = np.maximum(o['k'], o['up'])
        if st == 'smoldering':
            # The steady fire's flame, small, over the unlit brazier's air and smoke (fainter):
            # of the gold low fire, only the steady part of its window in the bowl's mouth is
            # kept (round the back spikes it came and went with that fire's flames)
            su, sh = small_steady(n)
            o['up'] = np.maximum(held(st)[0], su * TOP * (1 - FRONT_S))
            o['k'] = np.maximum(o['k'], o['up'])
            o['zone'], o['far'], o['under'] = ABOVE, 0 * ABOVE, 0.6
            o['heat'] = o['heat'] * (1 - ABOVE) + sh * ABOVE
            o['lift'] = o['lift'] * (1 - ABOVE) + sm(0.3, 0.8, sh) * ABOVE
        return o
    return once(('window', st, n % N), make)


def edge(st, n):
    """The black fire's coloured edge at frame n (0-1): as far in as EDGE from where the window
    meets the open air (anything above the rim that is not the brazier's metal: its painted smoke
    is air too), so not round the spikes or the bars; and one even band along the front of the
    rim, following its curve behind the spike."""
    def make():
        air = METALFREE & ~(gf(window(st, n)['up'], 1.0) > 0.5)
        lab, _ = ndimage.label(air)
        rim = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
        outside = np.isin(lab, rim[rim > 0])                            # (not a pocket shut in by the fire)
        band = np.where(np.abs(xx - CX) < A, np.clip((RIM_TOP - yy) / K, 0, 99) * (EDGE / 9.0), 99)
        depth = np.minimum(ndimage.distance_transform_edt(~outside) / K, band)
        return ((1 - sm(1.0, EDGE, depth)) ** 1.2).astype(np.float32)
    return once(('edge', st, n % N), make)


def frame(st, n, black):
    """One frame of a brazier (RGBA, 0-1), before its front metal is calmed (`brazier`)."""
    q, o = raw(st, n), window(st, n)
    g, h_, s_, v = q['g'], q['h'], q['s'], q['v']
    up, k, zone = o['up'], o['k'], o['zone']
    t = n / N
    sky = shimmer(n)
    stars, dust = starfield(t, STARS, DUST)
    body = sky * (0.75 + 0.4 * o['lift'])[..., None]                    # a little brighter where the fire is
    if black:
        # Black, with the sky's brightest colours at its edge wherever that is on the flame (the
        # painting is dark blue at the top, where most of the edge is): each part of the edge the
        # colour at the sky's foot below it, drifting a little up the flame. The line between
        # black and edge is run together over the frames either side, as the steady outline is
        # (a wisp joining or leaving the fire moves it a long way at once)
        hb, sb, vb = hsv(np.clip(body, 0, 1))
        w = sum(wi * edge(st, n + j - 3) for j, wi in enumerate(SEVEN))
        hc = FOOT_H[None, :] + 0.07 * np.sin(yy / (38.0 * K) + xx / (70.0 * K))
        col = rgb(hb + (((hc - hb + 0.5) % 1) - 0.5) * EDGE_PULL, np.clip(np.maximum(sb * 1.2, EDGE_SAT), 0, 1), np.clip(np.maximum(vb * 1.35, 0.8), 0, 1))
        body = VOID * (1 - w[..., None]) + col * w[..., None]
    body = body + dust[..., None] * np.array([0.9, 0.9, 1.0]) * (1.5 if black else 0.9)
    body = body * (1 - stars[..., 3:]) + stars[..., :3] * stars[..., 3:]
    if not black:
        # a pale blue-white heart (not in a piece that has broken well away)
        core = (sm(0.72, 0.95, o['heat']) * (1 - o['far']))[..., None] * 0.8
        body = body * (1 - core) + HEART_C * core
    rim = np.clip((up > 0.2) * (1 - sm(0.35, 0.8, gf(up, 1.5))), 0, 1)  # a thin bright edge to the window
    body = np.clip(body + rim[..., None] * RIM_C * 0.9, 0, 1)
    if black:
        v = v * 0.45                   # the light on coals, metal and stone: much dimmer
    out = g.copy()
    out[..., 3] = np.maximum(g[..., 3], up)
    # Below the rim (coals, the light on metal and stone): the gold turned to the sky's foot
    low = rgb(FOOT_H[None, :] + (h_ - 0.08) * 0.25, np.clip(np.maximum(s_ * 0.8 * LIT_SAT, FOOT_S[None, :]), 0, 1), np.clip(v * 0.95, 0, 1))
    part = (up / np.maximum(k, 1e-3))[..., None]
    out[..., :3] = g[..., :3] * (1 - k[..., None]) + (low * (1 - part) + body * part) * k[..., None]
    # The bowl's openings: the sky's foot, darker (owner: "deeper night"), the coals' own shapes
    # and flicker faintly in its brightness; under black, black with a coloured edge round each
    lower = np.roll(sky, DROP, axis=0)
    mm = GAPS * (g[..., 3] > 0.5)
    stars2, dust2 = starfield(t, STARS2, DUST2)
    lit = (0.5 + 0.75 * sm(0.25, 0.9, v)) * 0.55 * (0.06 / 0.45 if black else 1)
    h2, s2, v2 = hsv(np.clip(lower * lit[..., None], 0, 1))
    b2 = rgb(h2, np.clip(s2 * 1.15, 0, 1), v2) + dust2[..., None] * np.array([0.9, 0.9, 1.0]) * 1.5
    b2 = b2 * (1 - stars2[..., 3:]) + stars2[..., :3] * stars2[..., 3:]
    if black:
        w2 = ((1 - sm(0.5, 6.0, ndimage.distance_transform_edt(mm > 0.5) / K)) ** 1.2)[..., None]
        c2 = rgb(FOOT_H[None, :] + 0.05 * np.sin(xx / (50.0 * K)) + 0 * yy, np.clip(np.maximum(FOOT_S[None, :] * 1.1, EDGE_SAT), 0, 1) + 0 * yy, 0.8 + 0 * yy)
        b2 = b2 * (1 - w2) + c2 * w2
        b2 = b2 * (1 - stars2[..., 3:]) + stars2[..., :3] * stars2[..., 3:]
    out[..., :3] = out[..., :3] * (1 - mm[..., None]) + np.clip(b2, 0, 1) * mm[..., None]
    # On the stone: each spot the sky's colour in the openings above it (it moves as the sky
    # shimmers), swelling and fading, each part of the floor to its own beat
    ws = ndimage.gaussian_filter1d(mm.sum(0), 7 * K) + 1e-3
    col = np.stack([ndimage.gaussian_filter1d((lower[..., j] * mm).sum(0), 7 * K) / ws for j in range(3)], -1)
    ch, cs, cv = hsv(col)
    have = np.clip(ws / ws.max() * 4, 0, 1)[None, :]
    swing = ((1 + 0.45 * np.sin(2 * np.pi * (t + _fn * 3)) + 0.2 * np.sin(2 * np.pi * (2 * t + _fn * 5 + 0.3))) * (0.6 + 0.8 * cv / max(1e-3, cv.max())))[None, :]
    fl = np.clip(FLOORK * have * 0.9 * REACH[st] * (0.45 if black else 1), 0, 1)[..., None]
    tint = rgb(ch[None, :], np.clip(np.maximum(s_ * 0.5 * LIT_SAT, cs[None, :] * 1.15), 0, 1), np.clip(FLOORV * 0.95 * swing, 0, 1))
    out[..., :3] = out[..., :3] * (1 - fl) + tint * fl
    # Where the loose pieces' window replaces the frame's own: the sky, as much as that window
    # says, over what is left under it (a gold frame's smoke; the low fire: the unlit brazier)
    zb = COLD if (THEME or st == 'smoldering') else g
    za = zb[..., 3] * o['under']
    zo = up + za * (1 - up)
    zc = (body * up[..., None] + zb[..., :3] * (za * (1 - up))[..., None]) / np.maximum(zo, 1e-3)[..., None]
    out[..., :3] = out[..., :3] * (1 - zone[..., None]) + zc * zone[..., None]
    out[..., 3] = out[..., 3] * (1 - zone) + zo * zone
    glow = np.dstack([np.broadcast_to(GLOW_C, (H, W, 3)), np.clip(gf(up, 11) * 0.55, 0, 1)]).astype(np.float32)
    return over(glow, out)


def brazier(st, black):
    """A brazier's loop. Its front metal (the near spike, the horns, the rim) is only lit by the
    fire, and the gold fire's light on it jumps from frame to frame: sharp flashes once it is
    blue. It keeps mostly its average over the loop, with a little of each frame's own flicker
    (and so do the back spikes, where no flame ever crosses them)."""
    fs = np.stack([frame(st, n, black) for n in range(N)])
    m = np.maximum(FRONT_S, BACK_S * (1 - np.clip(ever(st) * 2, 0, 1)))[None, ..., None]
    return fs * (1 - m) + (fs.mean(0)[None] * 0.7 + fs * 0.3) * m


def main():
    # which skies: the painted one ('own') unless colours are named ('all': it and every colour)
    named = [a for a in sys.argv[1:] if a in OVER or a in ('own', 'all')]
    skies = ['', *OVER] if 'all' in named else [('' if a == 'own' else a) for a in named] or ['']
    if not any(a in THEMES for a in sys.argv[1:]):
        # Classic, then the other two side by side, each in its own process
        run = lambda name: subprocess.Popen([sys.executable, '-I', os.path.abspath(__file__), name, *named, *[a for a in sys.argv[1:] if a in STATES]])
        if run('classic').wait():
            sys.exit(1)
        sys.exit(max(p.wait() for p in [run(name) for name in THEMES if name != 'classic']))
    if not THEME:
        keep = {}
        for st in STATES:
            ws = [window(st, n) for n in range(N)]
            for key in ('up', 'far', 'heat', 'lift'):
                keep[f'{st}-{key}'] = np.stack([w[key] for w in ws]).astype(np.float16)
        np.savez_compressed(CACHE, **keep)
    for st in [a for a in sys.argv[1:] if a in STATES] or STATES:   # (a strength named: only it)
        for c in skies:
            colour(c)
            for look in (f'{c}-starfire' if c else 'starfire', f'{c}-starfire-black' if c else 'starfire-black'):
                fs = brazier(st, look.endswith('-black'))
                out = f'{LN}flames/{look}/{THEME}'
                os.makedirs(out, exist_ok=True)
                # A cold brazier has no flame: the painted one as it is
                shutil.copyfile(f'{LN}{THEME}brazier-cold.webp', f'{out}brazier-cold.webp')
                ims = [Image.fromarray((np.clip(f, 0, 1) * 255).round().astype(np.uint8), 'RGBA').resize((W // K, H // K), Image.LANCZOS) for f in fs]
                ims[0].save(f'{out}brazier-{st}.webp', save_all=True, append_images=ims[1:], duration=DELAY, loop=0, quality=82, method=6)
                print(look, NAME, st, flush=True)


DELAY = 67                             # a frame's time, as the gold fire's

if __name__ == '__main__':
    main()
