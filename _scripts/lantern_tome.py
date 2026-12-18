#!/usr/bin/env python3
"""Keep the Lantern Lit: the Burning Tome for the website's album, in three pieces.

The website's album is as tall as its stickers, so the book is drawn from a top, a middle
repeated as often as it takes, and a bottom (owner, 2026-12-18; painted by Gemini, all
2576 px wide). The paintings don't join by themselves, so this blends them:
  - the middle loses the brass corners at its top, and its first rows fade from the rows
    after its end, so it follows itself without a line;
  - the top's last rows fade into the middle's last rows (what comes before its first), and
    the bottom's first rows fade from the middle's first rows (what comes after its last), so
    the joins don't show however many middles there are, none included.
Also a one-page book for phones, where the pages stack: the left page, with its own burning
outer edge mirrored for the right side.

Writes images/lantern/looks/cover-fire-{top,mid,bot}.webp and cover-fire-page-{…}.webp.
Run by hand (needs Pillow and numpy):
    python3 _scripts/lantern_tome.py top.jpg middle.jpg bottom.jpg
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'images' / 'lantern' / 'looks'
CORNERS = 60  # rows of brass corners at the middle's top
K = 110  # rows blended at each join
PAGE_END = 1080  # the left page's parchment, before the spine (of 2576)
EDGE = 300  # the book's left edge and border, mirrored for a single page's right side
PLAIN = (420, 980)  # a stretch of the left page that is parchment only, top to bottom
WIDE, NARROW = 1600, 800  # the pictures' widths: two pages, one page


def load(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32)


def fade(a, b, rising=True):
    """Rows of a turning into rows of b (the same size), top to bottom."""
    n = a.shape[0]
    w = (np.arange(n, dtype=np.float32) + (1 if rising else 0)) / n
    return a * (1 - w)[:, None, None] + b * w[:, None, None]


def pieces(top, mid, bot):
    mid = mid[CORNERS:]
    h = mid.shape[0]
    tile = mid[: h - K].copy()
    tile[:K] = fade(mid[h - K :], mid[:K], rising=False)
    th = tile.shape[0]
    top = top.copy()
    top[-K:] = fade(top[-K:], tile[th - K :])
    bot = bot.copy()
    bot[:K] = fade(tile[:K], bot[:K], rising=False)
    return top, tile, bot


def widen(a, x0, x1, times):
    """Columns x0 to x1 (plain parchment) stretched across, so a phone's page has more room
    between its borders."""
    part = Image.fromarray(a[:, x0:x1].clip(0, 255).astype(np.uint8))
    part = part.resize((round((x1 - x0) * times), a.shape[0]), Image.LANCZOS)
    return np.concatenate([a[:, :x0], np.asarray(part).astype(np.float32), a[:, x1:]], axis=1)


def one_page(a):
    """The left page and its border, with the border mirrored on the right, its parchment
    twice as wide (else the borders take almost half a phone's width)."""
    left = widen(a[:, :PAGE_END], *PLAIN, 2)
    right = a[:, : EDGE + K][:, ::-1]
    # The parchment at the join blended across K columns
    w = (np.arange(K, dtype=np.float32) / K)[None, :, None]
    seam = left[:, -K:] * (1 - w) + right[:, :K] * w
    return np.concatenate([left[:, :-K], seam, right[:, K:]], axis=1)


def save(a, name, width):
    im = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(OUT / f'{name}.webp', 'WEBP', quality=82, method=6)
    print(name, im.size, f'{(OUT / f"{name}.webp").stat().st_size // 1024} KB')


if __name__ == '__main__':
    top, mid, bot = pieces(*(load(p) for p in sys.argv[1:4]))
    for part, a in (('top', top), ('mid', mid), ('bot', bot)):
        save(a, f'cover-fire-{part}', WIDE)
        save(one_page(a), f'cover-fire-page-{part}', NARROW)
