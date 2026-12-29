#!/usr/bin/env python3
# Keep the Lantern Lit: the rainbow flame's braziers (owner, 2026-12-24/25). Not a hue like the
# other colours: a vortex of rainbow fire, from Gemini's videos of our brazier burning one (on
# black; _art/lantern-rainbow-flame/). The looks `rainbow` and `rainbow-black`.
#
# How a brazier is put together, back to front:
#   1. a glow round the fire;
#   2. what stands still behind the fire (the back spikes and rim, the bowl's inside and wood), as
#      the video's fire lights it (Classic; a theme's own, warmed);
#   3. the fire, cut from the video (what is brighter than its unlit brazier and differs from 2),
#      solid where it is bright, swaying a little more than the video does (`warp`), with sparks;
#   4. our own brazier's front (its rim, front spike, horns and all below), from the gold fire's
#      pictures, over the fire.
# Front and back come from Gemini's masks of our braziers (mask-*.jpg: the front painted flat
# magenta, the back flat green, over our own unlit pictures). The coals seen through the bowl's
# sides are Gemini's painted ones (coals.jpg), each glowing to its own beat, and their colours
# fall on the stone where the gold fire's light does (on a theme's brazier too, as far as its
# decorations leave the bowl's sides and the stone to be seen: owner, 2026-12-25).
#
# The three strengths (owner: each from its own video, not the roaring one made smaller):
#   roaring     roaring/: a 27-frame loop of the video's steady roar, its end melted into the
#               frames before its start (the first 6 pictures);
#   smoldering  low/: the same, from a video that holds a low fire;
#   steady      steady/: a second of medium fire (29 frames at the video's own 24 a second), looped
#               by two copies half a turn apart fading over each other (always forward, no jump).
# The videos' frames are kept as JPEGs (their fire's brightest stretch only). The brazier is
# drawn at twice the other colours' size (owner: "just for the rainbow fire ... the larger file
# size is worth it"), 27 frames for their 18.
#
# Black over rainbow (owner, 2026-12-29: "it was always intended to have a black core like the
# others"; he picked the rainbow's own twist over the other mixes' painted flame): the same fire
# with its ribbons grown together and black, its own colours in a bright edge round it, in thin
# streaks inside it (more at its foot) and in the glow. Its brazier is the other black mixes'
# (lantern_black.py: charred logs, their cracks glowing), in the rainbow's colours from violet
# on the left to red on the right, as the coals lie.
#
# Writes images/lantern/flames/<look>/[<theme>/]brazier-<state>.webp. Then run
#     node _scripts/lantern_flames.mjs rainbow rainbow-black
# for their scene lights and Discord pictures.
#
# Run by hand (from the root; Pillow, numpy and scipy):
#     python3 -I _scripts/lantern_rainbow.py [look …] [classic|christmas|newyear …]
import colorsys, glob, os, shutil, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))     # (-I leaves it out)
import lantern_black as black

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = ROOT + '/_art/lantern-rainbow-flame/'
LN = ROOT + '/images/lantern/'
K = 2                                  # how many times the other colours' brazier this one is
W, H = 330 * K, 391 * K
CX, CY, A, B = 166 * K, 196 * K, 84 * K, 20 * K     # the bowl's rim (an ellipse) in our brazier
BASE_Y = CY + 6 * K                    # where the fire stands on the wood
L, X, DELAY = 27, 6, 83                # frames in a loop, frames melted at its join, a frame's time
THEMES = ['', 'christmas/', 'newyear/']
LOOKS = ['rainbow', 'rainbow-black']
# Each strength: its frames, where our brazier is in them (scale, x, y: found by laying our unlit
# brazier over a frame), the brazier unlit in that framing, how it loops, how much it sways, its
# sparks, and how brightly it lights what is behind it
STATES = {
    'smoldering': dict(dir='low', at=(0.42, 106, -63), unlit='low-unlit.jpg', loop='melt', sway=0.7, sparks=8, light=0.8),
    'steady': dict(dir='steady', at=(0.42, 106, -63), unlit='low-unlit.jpg', loop='pair', sway=0.7, sparks=16, light=0.9),
    'roaring': dict(dir='roaring', at=(0.54, 186, -1), unlit='roaring-unlit.jpg', loop='melt', sway=1.0, sparks=26, light=1.0),
}
PAINTING = (0.196, 32, 1)              # where our brazier is in Gemini's painting (coals.jpg)
INK = np.array([6, 6, 9], np.float32) / 255

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def gf(a, s):
    return ndimage.gaussian_filter(a, s * K)


def hsv(rgb):
    """RGB (…, 3; 0–1) to hue (0–1), saturation, value."""
    mx = rgb.max(-1); d = mx - rgb.min(-1); r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    dd = np.maximum(d, 1e-6)
    h = np.where(mx == r, ((g - b) / dd) % 6, np.where(mx == g, (b - r) / dd + 2, (r - g) / dd + 4)) / 6
    return np.where(d > 0, h % 1, 0), np.where(mx > 0, d / np.maximum(mx, 1e-6), 0), mx


def rgb(h, s, v):
    h = np.broadcast_to(h, v.shape) % 1; s = np.broadcast_to(s, v.shape)
    i = np.floor(h * 6); f = h * 6 - i; p = v * (1 - s); q = v * (1 - f * s); t = v * (1 - (1 - f) * s)
    i = i.astype(int) % 6
    return np.dstack([np.choose(i, [v, q, p, p, t, v]), np.choose(i, [t, v, v, q, p, p]), np.choose(i, [p, p, t, v, v, q])])


def load(path, n=0):
    """One frame of one of our own pictures, at this brazier's size."""
    im = Image.open(path)
    im.seek(n % getattr(im, 'n_frames', 1))
    return np.asarray(im.convert('RGBA').resize((W, H), Image.LANCZOS)).astype(np.float32) / 255


def read(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32) / 255


def place(f, at):
    """A picture of Gemini's (its brazier at `at`) at our brazier's size and place."""
    s, ox, oy = at[0] * K, at[1] * K, at[2] * K
    im = Image.fromarray((np.clip(f, 0, 1) * 255).astype(np.uint8))
    a = np.asarray(im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)).astype(np.float32) / 255
    out = np.zeros((H, W, 3), np.float32)
    x0, y0 = max(0, -ox), max(0, -oy); sx, sy = max(0, ox), max(0, oy)
    w = min(W - x0, a.shape[1] - sx); h = min(H - y0, a.shape[0] - sy)
    out[y0:y0 + h, x0:x0 + w] = a[sy:sy + h, sx:sx + w]
    return out


def mask(name, colour):
    """One of Gemini's masks: where it painted flat magenta ('front') or green ('back')."""
    a = np.asarray(Image.open(f'{ART}mask-{name}.jpg').convert('RGB').resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
    if colour == 'front':
        return np.clip((np.minimum(a[..., 0], a[..., 2]) - a[..., 1] - 0.25) / 0.3, 0, 1)
    return np.clip((a[..., 1] - np.maximum(a[..., 0], a[..., 2]) - 0.25) / 0.3, 0, 1)


def over(dst, src):
    a = src[..., 3:]; oa = a + dst[..., 3:] * (1 - a)
    return np.dstack([(src[..., :3] * a + dst[..., :3] * dst[..., 3:] * (1 - a)) / np.maximum(oa, 1e-4), oa])


# Above the rim, and the bowl's opening: where fire can be
REGION = gf(((((xx - CX) / A) ** 2 + ((yy - CY) / B) ** 2 < 1) | (yy < CY)).astype(np.float32), 0.7)
OPEN = gf((((xx - CX) / (A - 3 * K)) ** 2 + ((yy - CY) / (B - 2 * K)) ** 2 < 1).astype(np.float32), 1.0)
FRONT, BACK = mask('front', 'front'), mask('back', 'back')        # Classic's, which the videos' brazier is
PMASK = np.clip(np.maximum(gf(BACK, 0.5), OPEN), 0, 1)            # what stands still behind the fire
# The videos' own front spike and its thick outline hide the fire's foot: filled from the fire beside it
_hole = ndimage.binary_dilation(FRONT > 0.5, iterations=4 * K) & (yy < BASE_Y) & (np.abs(xx - CX) < 40 * K)
_, (_iy, _ix) = ndimage.distance_transform_edt(_hole, return_indices=True)


def fill(a):
    return a[_iy, _ix]


def cut(p, plate, unlit):
    """The fire in a frame: brighter than the unlit brazier; over the still parts behind it, only
    what differs from them, or is bright and strongly coloured (or white-hot): that fire is
    solid, and hides what is behind it."""
    mx = p.max(-1); sat = (mx - p.min(-1)) / np.maximum(mx, 1e-3)
    key = sm(0.04, 0.32, (p - unlit).max(-1)) * sm(0.05, 0.45, mx)
    solid = sm(0.5, 0.78, mx) * np.maximum(sm(0.3, 0.55, sat), sm(0.9, 0.98, mx)) * key
    alpha = key * (1 - PMASK) + PMASK * np.maximum(sm(0.05, 0.2, np.abs(p - plate).max(-1)), solid)
    col = np.clip(p / np.maximum(mx, 1e-3)[..., None] * np.maximum(mx, alpha)[..., None], 0, 1)
    return np.dstack([col, alpha * REGION])


def tip(f):
    ys = np.where((f[..., 3] > 0.35).sum(1) > 2 * K)[0]
    return int(ys.min()) if len(ys) else BASE_Y - 10 * K


def fire(st):
    """A strength's fire: its 27 frames (colour and see-through), the still parts behind it as it
    lights them, and how high it reaches."""
    c = STATES[st]
    unlit = fill(place(read(ART + c['unlit']), c['at']))
    raw = [fill(place(read(f), c['at'])) for f in sorted(glob.glob(f"{ART}{c['dir']}/*.jpg"))]
    med = np.median(raw[X:] if c['loop'] == 'melt' else raw, 0)
    # Where the fire always covers a back part, the video still shows that part's outline faintly
    # through it: smoothed away along those parts' edges (the tongues of flame keep their detail)
    mx = med.max(-1); sat = (mx - med.min(-1)) / np.maximum(mx, 1e-3); gb = BACK > 0.5
    edge = ndimage.binary_dilation(gb, iterations=2 * K) & ~ndimage.binary_erosion(gb, iterations=2 * K)
    soft = (gf(edge.astype(np.float32), 0.8) * sm(0.55, 0.75, gf(mx, 2)) * np.maximum(sm(0.3, 0.5, gf(sat, 2)), sm(0.9, 0.97, gf(mx, 2))))[..., None]
    raw = [p * (1 - soft) + np.dstack([ndimage.median_filter(p[..., j], size=7 * K + 1) for j in range(3)]) * soft for p in raw]
    plate = np.median(raw[X:] if c['loop'] == 'melt' else raw, 0)
    lay = [cut(p, plate, unlit) for p in raw]
    if c['loop'] == 'melt':
        seq = lay[X:X + L]
        for n in range(X):
            k = (n + 1) / (X + 1)
            seq[L - X + n] = seq[L - X + n] * (1 - k) + lay[n] * k
    else:
        m = len(lay)

        def at(u):
            x = u * (m - 1); i = min(m - 2, int(x)); w = x - i
            return lay[i] * (1 - w) + lay[i + 1] * w

        seq = []
        for n in range(L):
            t = n / L; w1 = 1 - abs(2 * t - 1)
            seq.append(at(t) * w1 + at((t + 0.5) % 1) * (1 - w1))
    return seq, plate, min(tip(f) for f in seq)


WAVE = sm(CY + 4 * K, CY - 90 * K, yy)      # the whole fire sways, from the wood up


def warp(f, t, k, top):
    """More life than the video has: a wave climbing the fire (it sways more the higher it is),
    its ribbons' width breathing as if they turned, its tips licking."""
    rise = np.clip((CY - yy) / max(1.0, CY - top), 0, 1.3)
    ph = 2 * np.pi * (t - rise * 1.1)
    amp = (0.8 + 8.0 * rise ** 1.2) * k * K * WAVE
    dx = amp * 0.6 * np.sin(ph) + 0.3 * amp * np.sin(2 * ph + 1.3) + 0.15 * amp * np.sin(3 * ph + 4.0)
    squeeze = 1 + WAVE * (0.12 + 0.2 * k * rise * np.sin(ph + np.pi / 2))
    sx = CX + (xx - CX - dx) / squeeze
    sy = np.where(yy < CY, CY - (CY - yy) / (1 + 0.06 * k * np.sin(2 * np.pi * t + 1) * rise * WAVE), yy)
    out = np.dstack([ndimage.map_coordinates(f[..., j], [sy, sx], order=1, mode='constant') for j in range(4)])
    lick = 0.5 + 0.5 * np.sin(2 * np.pi * (2 * t - rise * 3.0) + xx / (9.0 * K))
    out[..., 3] *= 1 - 0.4 * k * sm(0.5, 1.0, rise) * lick
    out[..., :3] = np.clip(out[..., :3] * (1 + 0.08 * k * np.sin(2 * np.pi * (2 * t + 0.2))), 0, 1)
    return out


def sparks(t, n, top):
    """Rainbow sparks rising and fading (each to its own time, all in step with the loop)."""
    lay = np.zeros((H, W, 4), np.float32); r = np.random.default_rng(11)
    for _ in range(n):
        p0, x0, hue, sp, wob = r.random(), r.normal(0, 0.5), r.random(), r.integers(1, 3), r.random()
        life = (t * sp + p0) % 1
        y = CY - 10 * K - life * (CY - top + 25 * K)
        x = CX + K * (x0 * (30 + 40 * life) + 6 * np.sin(2 * np.pi * (life * 2 + wob)))
        g = np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / (1.6 * K * K)) * np.sin(np.pi * life) ** 0.8
        lay[..., :3] = np.maximum(lay[..., :3], np.array(colorsys.hsv_to_rgb(hue, 0.75, 1))[None, None] * (g > 0.01)[..., None])
        lay[..., 3] = np.maximum(lay[..., 3], g)
    return lay


def blacken(f):
    """Black over rainbow: one black body, the fire's own colours at its edge, in thin streaks
    inside and in the glow round it (see the top of the file)."""
    a, c = f[..., 3], f[..., :3]
    mx = c.max(-1); lum = c @ np.array([0.3, 0.59, 0.11], np.float32)
    body = sm(0.35, 0.65, gf(a * sm(0.25, 0.6, mx), 1.0))
    body = np.maximum(body, sm(0.62, 0.8, gf(body, 3)))         # the slits between ribbons closed
    body = sm(0.3, 0.7, gf(body, 1.3))
    w = a * (0.05 + mx - c.min(-1))

    def nearby(s):
        """The fire's colour run outwards past its edge, strong and bright."""
        x = np.dstack([gf(c[..., j] * w, s) for j in range(3)]) / (gf(w, s) + 1e-4)[..., None]
        x = x - 0.75 * x.min(-1, keepdims=True)
        return x / np.maximum(x.max(-1, keepdims=True), 0.05)

    near, far = nearby(2.5), nearby(7)
    grown = sm(0.12, 0.4, gf(body, 1.9))                        # the body and its edge
    core = sm(0.55, 0.85, gf(body, 1.1))                        # the body inside that edge
    low = sm(CY - 75 * K, CY - 8 * K, yy)
    streak = sm(0.015 - 0.01 * low, 0.075 - 0.03 * low, gf(lum, 0.7) - gf(lum, 2.8))
    streak = np.clip(gf(streak, 0.5) * 1.15, 0, 1) * core * (0.72 + 0.28 * low)
    light = np.clip(grown * (1 - core) + streak, 0, 1)[..., None]
    col = INK * (1 - light) + (near * 0.88 + 0.12) * light
    halo = np.clip(gf(body, 5) * 0.9 + gf(body, 13) * 0.7, 0, 1) * 0.75
    wisp = (a * (1 - grown))[..., None]                         # loose tongues keep their colour
    g = grown[..., None]
    out = col * g + (far * (1 - wisp) + near * wisp) * (1 - g)
    return np.dstack([np.clip(out, 0, 1), grown + (1 - grown) * np.maximum(halo, wisp[..., 0])])


# The rainbow's colours across the black mix's brazier: violet on the left to red on the right
STOPS = np.array([(255, 40, 50), (255, 120, 20), (255, 205, 30), (70, 225, 70), (20, 215, 215),
                  (50, 120, 255), (150, 70, 255), (255, 60, 200)], np.float32) / 255


def across():
    x = np.arange(black.W, dtype=np.float32)
    u = np.clip((black.CX + black.A - x) / (2 * black.A), 0, 1) * (len(STOPS) - 1)
    row = np.stack([np.interp(u, np.arange(len(STOPS)), STOPS[:, j]) for j in range(3)], -1)
    return np.broadcast_to(row[None], (black.H, black.W, 3)).astype(np.float32)


def charred_brazier(theme, st, front, back):
    """The brazier under the black fire, without the fire: a function of the time in the loop."""
    cold = black.load(f'{LN}{theme}brazier-cold.webp')
    holes = black.gaps(cold, black.load(f'{LN}{theme}brazier-roaring.webp'))
    pile, heat = black.HEAT[st]
    piece, colours, opening = black.logs(f'{black.ART}logs-{pile}.jpg'), across(), black.in_front_mask()
    base = black.lit(cold, black.load(f'{LN}{theme}brazier-{st}.webp'), colours, 1.0, 2.3, holes, piece, heat)
    # The unlit brazier's painted smoke is left out: above the bowl's middle only its own metal
    solid = np.maximum(np.maximum(gf(back, 0.5), gf(front, 0.5)), ((yy > CY - 6 * K) | (np.abs(xx - CX) > 70 * K)).astype(np.float32))

    def at(t):
        bed = black.heap(piece, colours, 1.0, heat * (1 + 0.1 * np.sin(2 * np.pi * (t + 0.15))))
        im = Image.fromarray((np.clip(black.over(base, bed, opening), 0, 1) * 255).round().astype(np.uint8), 'RGBA')
        o = np.asarray(im.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
        return np.dstack([o[..., :3], o[..., 3] * solid])

    return at


def jewel_coals(theme=''):
    """Gemini's coals for a brazier's bowl: its painting at our brazier's place, the openings in
    the bowl's sides (where that brazier's gold fire shows through them: fewer on a theme's,
    behind its decorations), and the coals one by one. The painting is of Classic's bowl; a
    theme's bars are its own, and the coals are only seen between them."""
    n = round(2000 * PAINTING[0] * K)
    p = np.asarray(Image.open(ART + 'coals.jpg').convert('RGB').resize((n, n), Image.LANCZOS)).astype(np.float32) / 255
    paint = p[PAINTING[2] * K:PAINTING[2] * K + H, PAINTING[1] * K:PAINTING[1] * K + W]
    cold = load(f'{LN}{theme}brazier-cold.webp')
    ks = []
    for i in range(18):
        g = load(f'{LN}{theme}brazier-roaring.webp', i)
        ks.append(lit_by_gold(g, cold))
    lit = (np.mean(ks, 0) > 0.35) & (yy > CY + 16 * K) & (yy < CY + 62 * K)
    gaps = gf(lit.astype(np.float32), 0.8)
    # The coals apart: the painting's bright lumps, each grown out to the dark lines between them
    v = gf(paint.max(-1), 1.2)
    peaks = (v == ndimage.maximum_filter(v, size=7 * K)) & lit
    marks, count = ndimage.label(peaks)
    pieces = ndimage.watershed_ift((255 - np.clip(v * 255, 0, 255)).astype(np.uint8), marks.astype(np.int32))
    pieces[~lit] = 0
    if theme:
        paint = spread(paint, lit)
    return paint, gaps, pieces, count


def spread(paint, lit):
    """A theme's decorations hide most of the bowl's sides, and what is left showed little but the
    painting's violet end (owner, 2026-12-25: "more of the jewelled coals in view, instead of
    just purple"). The whole rainbow is shared out across the openings still seen: the coals'
    colour is turned, column by column, so that it runs from violet to red by how much of the
    openings lies to the left (as painted, across Classic's whole bowl). Each coal keeps its own
    shade beside its neighbours', its painted shape and its shine."""
    h, s, v = hsv(paint); w = s * v * lit + 1e-6
    # the painting's colour over each column (a mean of hues, as angles), run together sideways
    sx = ndimage.gaussian_filter1d((np.sin(h * 2 * np.pi) * w).sum(0), 6 * K)
    cx = ndimage.gaussian_filter1d((np.cos(h * 2 * np.pi) * w).sum(0), 6 * K)
    own = (np.arctan2(sx, cx) / (2 * np.pi)) % 1
    area = np.cumsum(lit.sum(0)) / max(1, lit.sum())
    goal = (285 - 300 * area) / 360
    return rgb(h + (goal - own)[None, :], np.clip(s * 1.1, 0, 1), v)


def lit_by_gold(g, cold):
    """How much of a pixel of a gold-fire picture is the fire's light (0–1): flame-coloured, and
    unlike the unlit brazier."""
    h, s, v = hsv(g[..., :3]); h = h * 360
    fl = np.maximum(((h <= 62) | (h >= 350)) * sm(.35, .6, s) * sm(.45, .75, v), ((h >= 4) & (h <= 40)) * sm(.55, .8, s) * sm(.22, .45, v))
    d = np.sqrt(((g[..., :3] - cold[..., :3]) ** 2).sum(-1))
    return np.clip(gf(fl, 1.2) * 1.3 * sm(.1, .3, d), 0, 1)


def jewelled(g, cold, coals, t):
    """A brazier under the rainbow fire: Gemini's coals through the bowl's sides, each
    swelling and fading in its own time (its bright heart more than its dark edges), and their
    colours on the stone below them (where the gold fire's light falls), glowing with them."""
    paint, gaps, pieces, count = coals
    r = np.random.default_rng(21)
    phase, turns = r.random(count + 1), r.integers(1, 3, count + 1)
    w = np.sin(2 * np.pi * (turns * t + phase)); w = np.sign(w) * np.abs(w) ** 0.7
    beat = 1 + 0.3 * (gf(w[pieces].astype(np.float32), 0.8) * (0.45 + 0.75 * sm(0.25, 0.8, paint.max(-1))) + 0.25 * np.sin(2 * np.pi * (2 * t + 0.1)))
    now = np.clip(paint * np.clip(beat, 0.35, 1.8)[..., None] + np.clip(beat - 1.15, 0, 1)[..., None] * 0.35 * paint, 0, 1)
    out = g.copy(); mm = (gaps * (g[..., 3] > 0.5))
    out[..., :3] = g[..., :3] * (1 - mm[..., None]) + now * mm[..., None]
    # On the stone: each spot the colour of the coals above it, run together
    k = lit_by_gold(g, cold); _, s, v = hsv(g[..., :3])
    ws = ndimage.gaussian_filter1d(mm.sum(0), 7 * K) + 1e-3
    col = np.stack([ndimage.gaussian_filter1d((now[..., j] * mm).sum(0), 7 * K) / ws for j in range(3)], -1)
    ch, cs, cv = hsv(col)
    have = np.clip(ws / ws.max() * 4, 0, 1)[None, :]
    lvl = ndimage.gaussian_filter1d((beat * mm).sum(0), 4 * K) / (ndimage.gaussian_filter1d(mm.sum(0), 4 * K) + 1e-3)
    swing = 1 + 2.0 * (lvl[None, :] - 1)
    floor = np.clip(k * sm(CY + 58 * K, CY + 74 * K, yy) * have * 0.8 * (0.5 + 0.5 * swing), 0, 1)
    tint = rgb(ch[None, :], np.clip(np.maximum(s * 0.5, cs[None, :] * 0.85), 0, 1), np.clip(v * (0.75 + 0.5 * cv[None, :] / max(1e-3, cv.max())) * swing, 0, 1))
    out[..., :3] = out[..., :3] * (1 - floor[..., None]) + tint * floor[..., None]
    return out


def strength(job):
    """One strength's braziers, for every look and theme asked for."""
    st, want, themes = job
    c = STATES[st]
    seq, plate, top = fire(st)
    for theme in themes:
        name = theme.strip('/')
        cold = load(f'{LN}{theme}brazier-cold.webp')
        front = FRONT if not name else mask(f'{name}-front', 'front')
        back = BACK if not name else mask(f'{name}-back', 'back')
        keep = np.clip(1 - REGION * (1 - gf(front, 0.4)), 0, 1)     # our brazier over the fire
        for look in want:
            frames = []
            if look.endswith('-black'):
                brazier = charred_brazier(theme, st, front, back)
                foot = (1 - keep) * (1 - sm(CY + 2 * K, CY + 14 * K, yy))      # it stands on the logs
                for n in range(L):
                    t = n / L
                    f = blacken(warp(seq[n], t, c['sway'], top))
                    f[..., 3] *= foot
                    frames.append(over(over(brazier(t), f), sparks(t, c['sparks'], top)))
            else:
                coals = jewel_coals(theme)
                behind = np.clip(np.maximum(gf(back, 0.5), OPEN), 0, 1)
                # A theme's own back parts and wood, warmed as a fire would light them (the videos are of Classic)
                warm = np.clip(cold[..., :3] * np.array([1.9, 1.3, 0.85]) + np.array([0.10, 0.04, 0.0]), 0, 1)
                still = plate if not name else warm * c['light']
                for n in range(L):
                    t = n / L
                    f = warp(seq[n], t, c['sway'], top)
                    # (the gold fire's 18 frames, spread over this one's 27)
                    g = load(f'{LN}{theme}brazier-{st}.webp', round(n * 18 / L))
                    fr = jewelled(g, cold, coals, t)
                    fr[..., 3] *= keep
                    glow = np.dstack([gf(f[..., j] * f[..., 3], 9) for j in range(3)] + [gf(f[..., 3], 9) * 0.5])
                    glow[..., :3] = np.clip(glow[..., :3] / np.maximum(glow[..., 3:] / 0.5, 1e-3), 0, 1)
                    frames.append(over(over(over(over(glow, np.dstack([still, behind])), f), sparks(t, c['sparks'], top)), fr))
            ims = [Image.fromarray((np.clip(o, 0, 1) * 255).round().astype(np.uint8), 'RGBA') for o in frames]
            out = f'{LN}flames/{look}/{theme}'
            os.makedirs(out, exist_ok=True)
            # A cold brazier has no flame: the painted one as it is
            shutil.copyfile(f'{LN}{theme}brazier-cold.webp', f'{out}brazier-cold.webp')
            ims[0].save(f'{out}brazier-{st}.webp', save_all=True, append_images=ims[1:],
                        duration=DELAY, loop=0, quality=82, method=6)
            print(look, name or 'classic', st, flush=True)
    return len(themes) * len(want)


def main():
    want = [a for a in sys.argv[1:] if a in LOOKS] or LOOKS
    only = [a for a in sys.argv[1:] if a in ('classic', 'christmas', 'newyear')]
    themes = [t for t in THEMES if not only or (t.strip('/') or 'classic') in only]
    with Pool(len(STATES)) as pool:
        made = sum(pool.map(strength, [(st, want, themes) for st in STATES], chunksize=1))
    print(made, 'braziers written')


if __name__ == '__main__':
    main()
