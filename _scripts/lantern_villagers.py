"""
Lantern: the townsfolk who stand at the fire for the players lately there (owner, 2026-12-23).

Gemini painted eight on flat green, four to a picture (_art/lantern-villagers/villagers-N.jpg).
This cuts each out (the green keyed away, its spill taken off the edges) and writes
images/lantern/villagers/<n>.webp (1 to 8) and a face crop each (face-<n>.webp), all HEIGHT tall at the tallest, feet on the
bottom edge, so the page can stand any of them on the scene's floor at one scale.

    python3 -I _scripts/lantern_villagers.py
"""
import os
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '_art', 'lantern-villagers')
OUT = os.path.join(ROOT, 'images', 'lantern', 'villagers')
FACE = 96  # the picker's face crops (face-<n>.webp)
HEIGHT = 300  # the tallest figure's height in the files (shown at most ~130 px, twice over)


def cut(path):
    """The picture's figures, left to right: [(RGBA array, height in the source)]."""
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # How green: 0 on the figure, 1 on the background
    green = np.clip((g - np.maximum(r, b)) / 90.0, 0, 1)
    alpha = 1 - green
    solid = ndimage.binary_opening(alpha > 0.5, iterations=2)
    labels, _ = ndimage.label(solid)
    boxes = [bx for bx in ndimage.find_objects(labels) if (bx[0].stop - bx[0].start) > rgb.shape[0] * 0.3]
    # A figure's loose parts (a spear held apart) join the body they're nearest: by column
    boxes.sort(key=lambda bx: bx[1].start)
    figs = []
    for bx in boxes:
        pad = 6
        ys = slice(max(0, bx[0].start - pad), min(rgb.shape[0], bx[0].stop + pad))
        xs = slice(max(0, bx[1].start - pad), min(rgb.shape[1], bx[1].stop + pad))
        a = alpha[ys, xs].copy()
        part = rgb[ys, xs].copy()
        # Spill: where green still leads on a soft edge, bring it down to the other two
        lim = np.maximum(part[..., 0], part[..., 2])
        part[..., 1] = np.minimum(part[..., 1], lim + 8)
        a = np.asarray(Image.fromarray((a * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.8))) / 255.0
        a = np.clip((a - 0.35) / 0.5, 0, 1)
        figs.append((np.dstack([part, a * 255]).astype('uint8'), bx[0].stop - bx[0].start))
    return figs


def main():
    os.makedirs(OUT, exist_ok=True)
    figs = []
    for n in (1, 2):
        figs += cut(os.path.join(SRC, f'villagers-{n}.jpg'))
    assert len(figs) == 8, len(figs)
    tallest = max(h for _, h in figs)
    for i, (arr, _) in enumerate(figs, start=1):
        img = Image.fromarray(arr, 'RGBA')
        scale = HEIGHT / tallest
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
        box = img.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
        img = img.crop(box)
        dest = os.path.join(OUT, f'{i}.webp')
        img.save(dest, 'WEBP', quality=84, method=6)
        # The face, for the Style tab's picker: a square about the head, on the figure's middle
        # at head height (so a spear or a raised hand doesn't pull it aside)
        al = np.asarray(img.getchannel('A')) > 60
        side = round(img.height * 0.34)
        cols = np.where(al[: round(side * 0.55)].any(axis=0))[0]
        mid = int(np.median(cols))
        left = max(0, min(img.width - side, mid - side // 2))
        face = Image.new('RGBA', (side, side), (0, 0, 0, 0))
        face.paste(img.crop((left, 0, min(img.width, left + side), side)), (0, 0))
        face = face.resize((FACE, FACE), Image.LANCZOS)
        fdest = os.path.join(OUT, f'face-{i}.webp')
        face.save(fdest, 'WEBP', quality=82, method=6)
        print(i, img.size, os.path.getsize(dest), os.path.getsize(fdest))


if __name__ == '__main__':
    main()
