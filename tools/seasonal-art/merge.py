"""Seasonal art: keep both the transparency and the glow (_css/style/99-seasonal.css).

Gemini paints glowing art (lanterns, bulbs, pumpkins) on black. Its background-removed copy
has a clean outline but loses the glow; keying out the black instead keeps the glow but makes
dark parts (a trunk, a cauldron) see-through and turns dim glows into dark discs. This takes
the best of each:

  - the object, at full strength, where the cut-out says it is (pulled in by a pixel so no
    black fringe survives);
  - underneath, the light from the original on black, as see-through coloured light: its
    alpha comes from its brightness and its colour is un-premultiplied, so a dim orange halo
    becomes faint bright orange rather than solid dark brown.

The two pictures may differ in size (the cut-out is often re-saved smaller): the original is
scaled to the cut-out, and the alignment is checked (an error well under 0.01 means a match).

    python3 tools/seasonal-art/merge.py ORIGINAL.jpg CUTOUT.png OUT.webp --height 360
    python3 tools/seasonal-art/merge.py ORIGINAL.jpg CUTOUT.png OUT.webp --height 140 --tile

--tile makes a strip repeat without a seam (a header garland): its right end is cross-faded
over its left. Needs Pillow and NumPy. Put the result in images/seasonal/.
"""
import argparse

import numpy as np
from PIL import Image, ImageFilter


def merge(original_path, cutout_path):
    cut = Image.open(cutout_path).convert('RGBA')
    orig = Image.open(original_path).convert('RGB').resize(cut.size, Image.LANCZOS)
    O = np.asarray(orig).astype(np.float32) / 255
    C = np.asarray(cut).astype(np.float32) / 255

    # Line them up: compare where the cut-out is solid, at small shifts
    solid = C[..., 3] > 0.98
    err, dy, dx = min(
        (np.abs(np.roll(O, (y, x), (0, 1))[solid] - C[..., :3][solid]).mean(), y, x)
        for y in range(-3, 4) for x in range(-3, 4)
    )
    print(f'alignment error {err:.4f} at shift ({dy}, {dx})')
    O = np.roll(O, (dy, dx), (0, 1))

    # The object: the cut-out's outline, pulled in a pixel and softened
    mask = Image.fromarray((C[..., 3] * 255).astype(np.uint8))
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    a_obj = np.asarray(mask).astype(np.float32)[..., None] / 255

    # The light: brightness on black becomes alpha; the colour is un-premultiplied
    a_glow = np.clip((O.max(axis=2) - 0.02) * 1.35, 0, 1)[..., None]
    glow = np.clip(O / np.maximum(a_glow, 1e-3), 0, 1)

    # Object over light
    a = a_obj + a_glow * (1 - a_obj)
    rgb = (O * a_obj + glow * a_glow * (1 - a_obj)) / np.maximum(a, 1e-4)
    img = Image.fromarray((np.dstack([rgb, a[..., 0]]) * 255).clip(0, 255).astype(np.uint8), 'RGBA')
    return img.crop(img.getchannel('A').point(lambda v: 255 if v > 6 else 0).getbbox())


def make_tileable(img, overlap=0.08):
    a = np.asarray(img).astype(np.float32) / 255
    width = a.shape[1]
    ov = int(width * overlap)
    p = a.copy()
    p[..., :3] *= p[..., 3:4]  # premultiplied, so the cross-fade doesn't darken the edges
    w = np.linspace(0, 1, ov)[None, :, None]
    t = p[:, : width - ov].copy()
    t[:, :ov] = p[:, width - ov:] * (1 - w) + p[:, :ov] * w
    t[..., :3] /= np.maximum(t[..., 3:4], 1e-4)
    return Image.fromarray((t * 255).clip(0, 255).astype(np.uint8), 'RGBA')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('original', help='the art on black (JPEG or PNG)')
    ap.add_argument('cutout', help='the same art with the background removed (PNG with transparency)')
    ap.add_argument('out', help='where to save (.webp)')
    ap.add_argument('--height', type=int, required=True, help='height in pixels (twice the largest size shown)')
    ap.add_argument('--tile', action='store_true', help='make it repeat seamlessly left to right')
    args = ap.parse_args()
    img = merge(args.original, args.cutout)
    if args.tile:
        img = make_tileable(img)
    img = img.resize((round(img.width * args.height / img.height), args.height), Image.LANCZOS)
    img.save(args.out, 'WEBP', quality=88, method=6)
    print(f'{args.out}: {img.width}x{img.height}')
