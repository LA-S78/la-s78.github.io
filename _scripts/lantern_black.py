#!/usr/bin/env python3
# Keep the Lantern Lit: the black flame's braziers (owner, 2026-12-21/22). Black is worn over a
# colour (api/_lantern_flames.js): its light is that colour, gold over gold,
# over red, blue, green or violet its light is that colour, over white a bright white.
#
# The flame is Gemini's painting (_art/lantern-black-flame/<state>.jpg: our brazier burning
# black, on green, three strengths), drawn the "inky" way the owner chose from the previews:
# one black shape (the gaps between its tongues closed), the tongues' brightest edges showing
# inside in the colour (mostly low down, where it is hottest), a rim of light on its edge, a
# glow round it, sparks, and the colour's light on the brazier, whose own logs and coals show
# in the bowl (Gemini's pool of black there is left out: no_pool) (where the gold fire brightens
# the cold one). It goes behind the bowl's front rim and post, sways over 18 frames, and is laid
# on each theme's cold brazier.
#
# Writes images/lantern/flames/<look>/[<theme>/]brazier-<state>.webp for the looks gold-black,
# red-black, blue-black, green-black, violet-black and white-black. Then run
#     node _scripts/lantern_flames.mjs gold-black red-black blue-black green-black violet-black white-black
# for their scene lights and Discord pictures.
#
# Run by hand (from the root; Pillow and numpy):  python3 -I _scripts/lantern_black.py [look …]
import colorsys, os, shutil, sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = ROOT + '/_art/lantern-black-flame/'
LN = ROOT + '/images/lantern/'
W, H = 330, 391
CX, CY, A, B = 166, 196, 84, 20      # the bowl's rim (an ellipse) in our brazier
POST = (154, 178, 186)               # the front post: x from, x to, its tip's y
HORNS = (95, 238)                    # the side horns are outside these x
FRAMES, DELAY = 18, 67
STATES = ['smoldering', 'steady', 'roaring']
THEMES = ['', 'christmas/', 'newyear/']
# Each look's light: hue, saturation, and how strongly it lights the brazier
LOOKS = {
    'gold-black': (38, 1.0, 2.3),   # (a faint silver until 2026-12-23: too like white's)
    'red-black': (352, 1.0, 2.3),
    'blue-black': (205, 1.0, 2.3),
    'green-black': (120, 0.9, 2.3),
    'violet-black': (280, 0.9, 2.3),
    # White's: as the colours', bright and all but colourless (owner, 2026-12-23: "remade to
    # match the other black flames"; it was the first black flame, lantern_flames.mjs's)
    'white-black': (30, 0.05, 2.0),
}
INNER = 0.6                          # how much of the tongues' edges shows inside (0: none)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, r):
    img = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255


def key(path):
    """Gemini's picture with the green taken out, in greys: straight RGBA floats, full size."""
    a = np.asarray(Image.open(path).convert('RGB')).astype(np.float32) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    spill = np.clip(g - np.maximum(r, b), 0, 1)
    alpha = np.clip(1 - spill / 0.75, 0, 1)
    alpha[spill < 0.06] = 1
    green = np.array([0, 1, 0], np.float32)
    rgb = np.clip((a - (1 - alpha)[..., None] * green) / np.maximum(alpha, 1e-3)[..., None], 0, 1)
    grey = np.clip((rgb[..., 0] + rgb[..., 2]) / 2, 0, 1)   # no tinge left from the green
    return np.dstack([grey, grey, grey, alpha])


def shrink(rgba):
    """To the brazier's size, premultiplied so edges don't darken."""
    pm = np.dstack([rgba[..., :3] * rgba[..., 3:], rgba[..., 3]])
    img = Image.fromarray((pm * 255).round().astype(np.uint8), 'RGBA')
    small = np.asarray(img.resize((W, H), Image.LANCZOS)).astype(np.float32) / 255
    a = small[..., 3:]
    return np.dstack([small[..., :3] / np.maximum(a, 1e-3), a])


def in_front_mask():
    """1 where the flame shows over our brazier: the bowl's opening and above the rim; 0 for
    the front rim, the front post and the horns."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    inside = ((x - CX) / A) ** 2 + ((y - CY) / B) ** 2 < 1
    above = y < CY
    post = (x >= POST[0]) & (x <= POST[1]) & (y >= POST[2] + np.abs(x - (POST[0] + POST[1]) / 2) * 0.5)
    horns = (x < HORNS[0]) | (x > HORNS[1])
    m = ((inside | above) & ~post).astype(np.float32)
    k = Image.fromarray((m * 255).astype(np.uint8)).resize((W * 2, H * 2)).resize((W, H), Image.BILINEAR)
    m = np.asarray(k).astype(np.float32) / 255
    # The horns stand in front: the flame and its glow fade out towards them (a soft edge; a
    # hard one cut the glow off in a straight line)
    side = sm(HORNS[0] - 4, HORNS[0] + 10, x) * (1 - sm(HORNS[1] - 10, HORNS[1] + 4, x))
    return m * np.maximum(side, 1 - sm(CY - 44, CY - 26, y))


def over(dst, src, mask=None):
    a = src[..., 3:] * (1 if mask is None else mask[..., None])
    out_a = a + dst[..., 3:] * (1 - a)
    rgb = (src[..., :3] * a + dst[..., :3] * dst[..., 3:] * (1 - a)) / np.maximum(out_a, 1e-4)
    return np.dstack([rgb, out_a])


def warp(flame, t):
    """The flame swaying: rows shifted sideways, more higher up, a wave rising through it."""
    out = np.zeros_like(flame)
    for yy in range(H):
        rise = max(0.0, (CY - yy) / 160)
        amp = 0.4 + 3.2 * rise ** 1.3
        dx = amp * np.sin(2 * np.pi * (t + yy / 55)) + 0.6 * amp * np.sin(2 * np.pi * (2 * t - yy / 31))
        xs = np.arange(W) - dx
        x0 = np.clip(np.floor(xs).astype(int), 0, W - 1)
        x1 = np.clip(x0 + 1, 0, W - 1)
        f = (xs - np.floor(xs))[:, None]
        sy = int(round(CY - (CY - yy) * (1 + 0.025 * np.sin(2 * np.pi * t)))) if yy < CY else yy
        row = flame[min(max(sy, 0), H - 1)]
        out[yy] = row[x0] * (1 - f) + row[x1] * f
    # its light breathes a little
    out[..., :3] = np.clip(out[..., :3] * (1 + 0.06 * np.sin(2 * np.pi * (t * 2 + 0.3))), 0, 1)
    return out


def load(path):
    im = Image.open(path)
    im.seek(0)
    return np.asarray(im.convert('RGBA')).astype(np.float32) / 255


def flame_only(flame, cold):
    """Where Gemini's picture is fire, not its brazier: off our brazier, in the bowl's opening,
    or (over the back rim's spikes) unlike our brazier."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    inbowl = (((xx - CX) / (A - 3)) ** 2 + ((yy - CY) / (B - 2)) ** 2 < 1).astype(np.float32)
    lum = 0.3 * cold[..., 0] + 0.59 * cold[..., 1] + 0.11 * cold[..., 2]
    unlike = sm(0.10, 0.22, np.abs(flame[..., 0] - lum))
    return np.maximum(np.maximum(1 - cold[..., 3], inbowl), unlike * cold[..., 3])


def inky(flame, cold, hue, sat):
    """The black flame in a colour's light (see the top of the file)."""
    v, a = flame[..., 0], flame[..., 3]
    fire = flame_only(flame, cold)
    body = sm(0.55, 0.9, a) * fire                       # the flame's shape (not its soft halo)
    body = sm(0.3, 0.7, blur(body, 1.2))
    closed = sm(0.6, 0.8, blur(sm(0.2, 0.4, blur(body, 5)), 5))   # gaps between tongues filled
    body = np.maximum(body, closed)
    col = np.array(colorsys.hsv_to_rgb(hue / 360, sat, 1.0), np.float32)
    pale = np.array(colorsys.hsv_to_rgb(hue / 360, sat * 0.35, 1.0), np.float32)
    ink = (0.03 + 0.20 * v[..., None] ** 2.2) * (0.6 + 0.4 * col)
    edge = np.clip(body - sm(0.3, 0.7, blur(body, 3.0)), 0, 1) * 1.6
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    base = blur(sm(CY - 26, CY - 2, yy) * sm(0.7, 0.98, v) * body, 1.5) * 0.45
    tongues = sm(0.55, 0.95, v) * body * INNER
    light = np.clip(edge * 0.9 + base + tongues, 0, 1)[..., None]
    rgb = ink * (1 - light) + (col * 0.75 + pale * 0.25) * light
    spark = sm(0.25, 0.7, a) * (1 - body) * sm(0.5, 0.85, v) * fire
    halo = np.clip(blur(body, 9) * 1.25 + blur(body, 22) * 0.6, 0, 1) * (1 - body)
    inbowl = (((xx - CX) / A) ** 2 + ((yy - CY) / B) ** 2 < 1).astype(np.float32)
    # (a little less just above the rim, where it lies on the back spikes: not cut off, which
    # clipped a low flame's glow)
    halo = halo * np.maximum(blur(inbowl, 2), 1 - 0.35 * sm(CY - 62, CY - 26, yy))
    out_a = np.clip(body + (1 - body) * np.maximum(halo * 0.85, spark), 0, 1)
    glow = col * (1 - spark[..., None]) + pale * spark[..., None]
    return np.dstack([rgb * body[..., None] + glow * (1 - body[..., None]), out_a])


def no_pool(flame):
    """Gemini's flame without its pool of black in the bowl (owner, 2026-12-23: the pool at the
    top and the bright gaps in the bowl's sides didn't agree): only the flame is kept. Above
    the bowl's back rim all of it is flame; inside the bowl, only under where the flame stands
    just above that rim, fading out towards the bowl's middle, so it rises from the logs and
    coals the brazier's own picture shows there (lit in the colour: `lit`)."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    top = CY - B                                             # the back rim's far edge
    a = flame[..., 3]
    stands = a[int(top) - 22:int(top) + 2].max(axis=0)        # per column: flame just above the rim
    stands = np.asarray(Image.fromarray((np.clip(stands, 0, 1) * 255).astype(np.uint8)[None, :])
                        .filter(ImageFilter.BoxBlur(4))).astype(np.float32)[0] / 255
    wide = np.asarray(Image.fromarray((np.clip(stands, 0, 1) * 255).astype(np.uint8)[None, :])
                      .filter(ImageFilter.BoxBlur(14))).astype(np.float32)[0] / 255
    stands = sm(0.35, 0.75, stands)[None, :]
    wide = sm(0.08, 0.4, wide)[None, :]
    # (just above the rim, the pool's own glow goes too: it ended in a straight line)
    above = np.maximum(wide, 1 - sm(top - 30, top - 4, yy))
    keep = np.where(yy < top, above, stands * (1 - sm(CY - 8, CY + 9, yy)))
    out = flame.copy()
    out[..., 3] = a * keep
    return out


def lit(cold, gold, hue, sat, gain):
    """The colour's light on the brazier: where the gold fire brightens the cold one."""
    lum = lambda p: 0.3 * p[..., 0] + 0.59 * p[..., 1] + 0.11 * p[..., 2]
    light = np.clip(lum(gold) - lum(cold), 0, 1) * (cold[..., 3] > 0.5) * (gold[..., 3] > 0.5)
    k = Image.fromarray((light * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR)
    light = np.asarray(k).astype(np.float32) / 255 * gain
    # The logs and coals in the bowl's opening a little brighter (they show now: no_pool), to
    # go with the gaps in its sides
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    light = light * (1 + 0.7 * blur((((xx - CX) / (A - 2)) ** 2 + ((yy - CY) / (B - 1)) ** 2 < 1).astype(np.float32), 2))
    col = np.array(colorsys.hsv_to_rgb(hue / 360, sat * 0.85, 1.0), np.float32)
    out = cold.copy()
    out[..., :3] = 1 - (1 - cold[..., :3]) * (1 - light[..., None] * col)   # screen
    return out


def main():
    want = sys.argv[1:] or list(LOOKS)
    flames = {st: shrink(key(f'{ART}{st}.jpg')) for st in STATES}
    mask = in_front_mask()
    classic = load(f'{LN}brazier-cold.webp')
    made = 0
    for look in want:
        hue, sat, gain = LOOKS[look]
        for theme in THEMES:
            out = f'{LN}flames/{look}/{theme}'
            os.makedirs(out, exist_ok=True)
            # A cold brazier has no flame: the painted one as it is
            shutil.copyfile(f'{LN}{theme}brazier-cold.webp', f'{out}brazier-cold.webp')
            cold = load(f'{LN}{theme}brazier-cold.webp')
            for st in STATES:
                flame = inky(flames[st], classic, hue, max(sat, 0.0))
                flame = no_pool(flame)
                base = lit(cold, load(f'{LN}{theme}brazier-{st}.webp'), hue, max(sat, 0.06), gain)
                frames = [over(base, warp(flame, n / FRAMES), mask) for n in range(FRAMES)]
                ims = [Image.fromarray((np.clip(f, 0, 1) * 255).round().astype(np.uint8), 'RGBA') for f in frames]
                ims[0].save(f'{out}brazier-{st}.webp', save_all=True, append_images=ims[1:],
                            duration=DELAY, loop=0, quality=82, method=6)
                made += 1
            print(look, theme or 'classic', flush=True)
    print(made, 'braziers written')


if __name__ == '__main__':
    main()
