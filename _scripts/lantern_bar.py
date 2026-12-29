#!/usr/bin/env python3
# Keep the Lantern Lit: the Stoke button's and the oil bar's pictures on the game's page
# (owner, 2026-12-29). Writes images/lantern/bar/ :
#   streams-0, streams-1   thin soft streams, white on nothing: the page's masks, in any colour;
#   stars-0, stars-1       two fields of the game's painted stars, which twinkle in turn;
#   sky-<colour>           Starfire's night sky (_art/lantern-starfire/sky.jpg) in each colour;
#   tip-<look>             the ordinary flame turned to burn at the end of the oil: made from
#                          events/mallow-fire/<look>.webp ('fire' is gold), its foot squeezed to
#                          the bar's height so it grows out of the oil.
#   coal-0, coal-1         cracks between plates of coal for Black, lit in different patches (masks);
#   grain                  a fine noise that hides the bands of a slow fade.
# The streams and skies meet themselves side to side, so they drift without a join.
# Needs numpy, scipy and Pillow. Run: python3 _scripts/lantern_bar.py [tips' looks, or none for all]
import glob
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = f"{ROOT}/images/lantern"
OUT = f"{ART}/bar"
W, H = 1000, 104
YY, XX = np.mgrid[0:H, 0:W].astype(float)


def ease(a, b, x):
    k = np.clip((x - a) / (b - a), 0, 1)
    return k * k * (3 - 2 * k)


def noise(cx, cy, seed):
    """Smooth noise that repeats side to side."""
    grid = np.random.default_rng(seed).random((cy + 3, cx))
    return nd.map_coordinates(grid, [YY / H * cy + 1, XX / W * cx], order=3, mode="grid-wrap")


def streams(seed, count, width):
    """Crests with a veil hanging from each."""
    out = np.zeros((H, W))
    rng = np.random.default_rng(seed)
    thick = noise(9, 2, seed + 50)
    turn = 2 * np.pi * XX / W
    for k in range(count):
        p = rng.random(6) * 2 * np.pi
        y = H * (0.12 + 0.76 * (k + 0.5) / count)
        y = y + H * (0.20 * np.sin(turn + p[0]) + 0.13 * np.sin(2 * turn + p[1]) + 0.06 * np.sin(5 * turn + p[2]))
        w = width * (0.35 + 1.3 * (0.5 + 0.5 * np.sin(2 * turn + p[3])) * (0.5 + 0.5 * np.sin(3 * turn + p[4])))
        d = YY - y
        core = np.exp(-((d / (w * 0.35 + 1.2)) ** 2))
        veil = np.where(d > 0, np.exp(-np.maximum(d, 0) / (w * 2.6 + 2)), np.exp(-((d / (w * 0.5 + 1)) ** 2)))
        one = (0.55 * core + 0.5 * veil) * (0.35 + 0.9 * ease(0.3, 0.7, thick))
        out = 1 - (1 - out) * (1 - np.clip(one, 0, 1))
    px = np.full((H, W, 4), 255, "uint8")
    px[..., 3] = (np.clip(out, 0, 1) * 255).astype("uint8")
    return Image.fromarray(px)


def stars():
    sheet = Image.open(f"{ART}/embers/stars.webp").convert("RGBA")
    rng = np.random.default_rng(5)
    for j in (0, 1):
        im = Image.new("RGBA", (720, H))
        for _ in range(26):
            x, y = int(rng.integers(14, 706)), int(rng.integers(10, H - 10))
            middle = 216 < x < 504  # smaller behind the button's words
            if 185 < x < 245:  # none on its flame
                continue
            z = int(rng.integers(8, 12) if middle else rng.integers(11, 27))
            i = int(rng.integers(0, 8)) * 96
            star = sheet.crop((i, 0, i + 96, 96)).resize((z, z), Image.LANCZOS)
            im.alpha_composite(star, (max(0, x - z // 2), max(0, y - z // 2)))
        px = np.asarray(im).copy()
        for _ in range(70):
            x, y = int(rng.integers(2, 718)), int(rng.integers(2, H - 2))
            px[y : y + 2, x : x + 2] = (235, 235, 255, int(rng.integers(90, 220)))
        Image.fromarray(px).save(f"{OUT}/stars-{j}.webp", quality=80)


# Each colour's hue and strength; Starfire's own is the painting's, the rainbow's runs through them
SKIES = {
    "starfire": None, "rainbow": "run", "gold": (38, 1), "red": (355, 1), "blue": (205, 1),
    "green": (120, 0.9), "violet": (280, 0.9), "pink": (328, 0.95), "teal": (172, 0.95),
    "copper": (14, 1), "ice": (190, 0.5), "white": (220, 0.12),
}


def coal():
    wide = 720
    y, x = np.mgrid[0:H, 0:wide].astype(float)

    def rough(cx, cy, seed):
        grid = np.random.default_rng(seed).random((cy, cx))
        return nd.map_coordinates(grid, [y / H * cy, x / wide * cx], order=3, mode="grid-wrap")

    rng = np.random.default_rng(12)
    plates = [
        ((gx + 0.5 + 0.85 * (rng.random() - 0.5)) * wide / 15, (gy + 0.5 + 0.85 * (rng.random() - 0.5)) * H / 2.6)
        for gx in range(15) for gy in range(-1, 4)
    ]
    wx = x + 13 * (rough(22, 4, 1) - 0.5) + 4 * (rough(60, 9, 2) - 0.5)
    wy = y + 13 * (rough(22, 4, 3) - 0.5) + 4 * (rough(60, 9, 4) - 0.5)
    far = np.stack([np.hypot((wx - px + wide / 2) % wide - wide / 2, wy - py) for px, py in plates])
    far.sort(0)
    gap = far[1] - far[0]  # nothing on a crack: as near to two plates
    crack = np.exp(-((gap / 1.5) ** 2)) + 0.30 * np.exp(-gap / 6.5)
    heat = rough(9, 3, 5)
    for j, lit in enumerate((heat, 1 - heat)):
        px = np.full((H, wide, 4), 255, "uint8")
        px[..., 3] = (np.clip(crack * ease(0.56, 0.86, lit), 0, 1) * 255).astype("uint8")
        Image.fromarray(px).save(f"{OUT}/coal-{j}.webp", quality=70, alpha_quality=95, method=6)


def grain():
    rng = np.random.default_rng(2)
    n = rng.random((128, 128)) - rng.random((128, 128))
    px = np.zeros((128, 128, 4), "uint8")
    px[..., :3] = np.where(n > 0, 255, 0)[..., None]
    px[..., 3] = np.round(abs(n) * 6)
    Image.fromarray(px).save(f"{OUT}/grain.webp", lossless=True, exact=True, method=6)


def skies():
    im = Image.open(f"{ROOT}/_art/lantern-starfire/sky.jpg").convert("RGB")
    im = im.crop((100, 1130, 1950, 1950)).resize((900, H + 20), Image.LANCZOS)
    h, s, v = [np.asarray(im.convert("HSV")).astype(float)[..., c] / 255 for c in range(3)]
    v = np.clip(v**0.8 * 1.5, 0, 1)
    w = s * v
    mean = np.arctan2((np.sin(h * 2 * np.pi) * w).sum(), (np.cos(h * 2 * np.pi) * w).sum()) / (2 * np.pi) % 1
    off = ((h - mean + 0.5) % 1) - 0.5
    for name, own in SKIES.items():
        hue, sat = h, s * 1.08
        if own == "run":
            hue, sat = (np.linspace(48, 240, 900)[None] / 360 + off * 0.18) % 1, sat * 0.95
        elif own:
            hue, sat = (own[0] / 360 + off * 0.45) % 1, sat * own[1] * 1.1
        px = np.dstack([hue, np.clip(sat, 0, 1), v]) * 255
        px = np.asarray(Image.fromarray(px.astype("uint8"), "HSV").convert("RGB")).astype(float)
        # its first part melts into its last, so it repeats without a join
        n = 180
        g = ease(0, n, np.arange(n))[None, :, None]
        sky = px[:, :-n].copy()
        sky[:, :n] = px[:, :n] * g + px[:, -n:] * (1 - g)
        Image.fromarray(sky.astype("uint8")).save(f"{OUT}/sky-{name}.webp", quality=90, method=6)


def tip(look):
    im = Image.open(f"{ART}/events/mallow-fire/{look}.webp")
    tw, th, ss = 112, 72, 3
    frames, at = [], None
    for k in range(im.n_frames):
        im.seek(k)
        # on its side, its tip to the right (the turn's last 3 degrees level it)
        f = im.convert("RGBA").rotate(-93, resample=Image.BICUBIC, center=(138, 150))
        px = np.asarray(f).astype(float)
        if at is None:  # where it stands, from the first frame: the rest move about it
            a = px[..., 3] / 255
            xs = np.nonzero(a > 0.35)[1]
            x0, x1 = np.percentile(xs, 3), np.percentile(xs, 99.6)
            row = np.arange(a.shape[0])
            foot = a[:, int(x0 + 12) : int(x0 + 45)].sum(1)
            end = a[:, int(x1 - 30) : int(x1)].sum(1)
            mid = 0.65 * (foot * row).sum() / foot.sum() + 0.35 * (end * row).sum() / end.sum()
            at = (x0 + 0.085 * (x1 - x0), x1 + 4, mid, (x1 - x0) * th / tw / 2 * 1.12)
        left, right, mid, half = at
        al = px[..., 3:] / 255
        px = np.concatenate([px[..., :3] * al, px[..., 3:]], 2)
        x = (np.arange(tw * ss) + 0.5) / ss
        y = (np.arange(th * ss) + 0.5) / ss - th / 2
        squeeze = 0.40 + 0.60 * ease(2, 40, x)
        sx = np.broadcast_to(left + x / tw * (right - left), (th * ss, tw * ss))
        sy = mid + y[:, None] / squeeze[None] * 2 * half / th
        out = np.stack([nd.map_coordinates(px[..., c], [sy, sx], order=1) for c in range(4)], 2)
        out = out.reshape(th, ss, tw, ss, 4).mean((1, 3))
        a = np.maximum(out[..., 3:], 1e-3) / 255
        out = np.concatenate([np.clip(out[..., :3] / a, 0, 255), out[..., 3:]], 2)
        edge = abs(np.arange(th) - th / 2 + 0.5)
        out[..., 3] *= ease(0, 16, np.arange(tw))[None] * (1 - ease(th / 2 - 6, th / 2, edge))[:, None]
        frames.append(Image.fromarray(out.astype("uint8")))
    frames[0].save(f"{OUT}/tip-{look}.webp", save_all=True, append_images=frames[1:], duration=80,
                   loop=0, quality=60, alpha_quality=75, method=5)


os.makedirs(OUT, exist_ok=True)
looks = sys.argv[1:]
if not looks:
    streams(3, 3, 9).save(f"{OUT}/streams-0.webp", quality=60, alpha_quality=95, method=6)
    streams(8, 2, 14).save(f"{OUT}/streams-1.webp", quality=60, alpha_quality=95, method=6)
    stars()
    skies()
    grain()
    coal()
    looks = [os.path.basename(p)[:-5] for p in sorted(glob.glob(f"{ART}/events/mallow-fire/*.webp"))]
for one in looks:
    tip(one)
