"""
Lantern: the townsfolk who stand at the fire for the players lately there (owner, 2026-12-23).

Gemini painted sixteen on flat green, four to a picture (_art/lantern-villagers/villagers-N.jpg).
This cuts each out (the green keyed away, its spill taken off the edges) and writes
images/lantern/villagers/<n>.webp (1 to 16) and a face crop each (face-<n>.webp), all HEIGHT tall at the tallest, feet on the
bottom edge, so the page can stand any of them on the scene's floor at one scale.

Four animals too (owner, 2026-12-26: a St Bernard, a sheepdog, a fox and a cat, for players to
choose; _art/lantern-villagers/animals.jpg): numbers 17 to 20, cut the same way, sized among
themselves as Gemini drew them with the St Bernard ANIMAL tall (the larger of two sizes the
owner was shown: about chest-high on an adult, so the cat still reads on a phone).

The raven (owner, 2026-12-29; _art/lantern-villagers/raven.jpg): number 21, bought with coins. As
tall as the cat beside the others (RAVEN), its file twice that so it stays sharp on a wide screen,
and a little lighter than painted: at night, on a phone, its own blue-black was lost.

The plague doctors, a man and a woman (owner, 2026-12-29; plague-1.jpg and plague-2.jpg): numbers
22 and 23, bought together with coins. DOCTOR tall, a little lighter than painted too.

The baby dragon and the snowy owl (owner, 2026-12-29; baby-dragon.jpg, snowy-owl.jpg): numbers 24
and 25, for coins, their files twice their size like the raven's.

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
ANIMAL = 190  # the largest animal's height, on the same scale
RAVEN = 106  # the raven's, likewise
DOCTOR = 306  # the plague doctors', hat and all
DRAGON = 150  # the baby dragon's, its tail hanging below its feet
OWL = 112  # the snowy owl's


def cut(path, teal=False):
    """The picture's figures, left to right: [(RGBA array, height in the source)].

    teal: the figure has blue-green things of its own (the plague doctors' flasks), so only
    the background's much stronger green is cut, and only the edges lose their green tinge.
    """
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # How green: 0 on the figure, 1 on the background
    lead = g - np.maximum(r, b)
    green = np.clip((lead - 70) / 110.0, 0, 1) if teal else np.clip(lead / 90.0, 0, 1)
    edge = ndimage.binary_dilation(green > 0.5, iterations=5) if teal else np.ones(green.shape, bool)
    alpha = 1 - green
    solid = ndimage.binary_opening(alpha > 0.5, iterations=2)
    labels, _ = ndimage.label(solid)
    boxes = [
        (bx, n + 1)
        for n, bx in enumerate(ndimage.find_objects(labels))
        if (bx[0].stop - bx[0].start) > rgb.shape[0] * 0.3
    ]
    # A figure's loose parts (a spear held apart) join the body they're nearest: by column
    boxes.sort(key=lambda b: b[0][1].start)
    figs = []
    for bx, label in boxes:
        pad = 6
        ys = slice(max(0, bx[0].start - pad), min(rgb.shape[0], bx[0].stop + pad))
        xs = slice(max(0, bx[1].start - pad), min(rgb.shape[1], bx[1].stop + pad))
        # Only this figure's own pixels (a neighbour's edge can reach into the box)
        own = ndimage.binary_dilation(labels[ys, xs] == label, iterations=8)
        a = alpha[ys, xs] * own
        part = rgb[ys, xs].copy()
        # Spill: where green still leads on a soft edge, bring it down to the other two
        lim = np.maximum(part[..., 0], part[..., 2])
        part[..., 1] = np.where(edge[ys, xs], np.minimum(part[..., 1], lim + 8), part[..., 1])
        a = np.asarray(Image.fromarray((a * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.8))) / 255.0
        a = np.clip((a - 0.35) / 0.5, 0, 1)
        figs.append((np.dstack([part, a * 255]).astype('uint8'), bx[0].stop - bx[0].start))
    return figs


def main():
    os.makedirs(OUT, exist_ok=True)
    figs = []
    for n in (1, 2, 3, 4):
        figs += cut(os.path.join(SRC, f'villagers-{n}.jpg'))
    assert len(figs) == 16, len(figs)
    animals = cut(os.path.join(SRC, 'animals.jpg'))
    assert len(animals) == 4, len(animals)
    figs += animals
    raven = cut(os.path.join(SRC, 'raven.jpg'))
    assert len(raven) == 1, len(raven)
    lit = raven[0][0].astype(np.float32)
    lit[..., :3] = np.clip(lit[..., :3] * 1.22 + 6, 0, 255)
    figs += [(lit.astype('uint8'), raven[0][1])]
    for n in (1, 2):
        doctor = cut(os.path.join(SRC, f'plague-{n}.jpg'), teal=True)
        assert len(doctor) == 1, len(doctor)
        lit = doctor[0][0].astype(np.float32)
        lit[..., :3] = np.clip(lit[..., :3] * 1.12 + 4, 0, 255)
        figs += [(lit.astype('uint8'), doctor[0][1])]
    for name in ('baby-dragon', 'snowy-owl'):
        one = cut(os.path.join(SRC, f'{name}.jpg'))
        assert len(one) == 1, len(one)
        if name == 'snowy-owl':  # (its white outshone everything else at night)
            one[0][0][..., :3] = (one[0][0][..., :3] * np.array([0.86, 0.84, 0.82])).astype('uint8')
        figs += one
    big = max(h for _, h in animals)
    # One scale for all: the first eight's tallest is HEIGHT (so later pictures don't resize them)
    tallest = max(h for _, h in figs[:8])
    heights = []
    for i, (arr, _) in enumerate(figs, start=1):
        img = Image.fromarray(arr, 'RGBA')
        animal = i > 16 and i not in (22, 23)
        scale = ANIMAL / big if animal else HEIGHT / tallest
        if i == 21:
            scale = 2 * RAVEN / raven[0][1]
        if i in (22, 23):
            scale = DOCTOR / figs[i - 1][1]
        if i in (24, 25):
            scale = 2 * (DRAGON if i == 24 else OWL) / figs[i - 1][1]
        if i == 20:  # (the cat's file twice its size too: it sits nearer than the rest stand)
            scale *= 2
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
        box = img.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
        img = img.crop(box)
        dest = os.path.join(OUT, f'{i}.webp')
        img.save(dest, 'WEBP', quality=84, method=6)
        # The face, for the Style tab's picker: a square about the head, on the figure's middle
        # at head height (so a spear or a raised hand doesn't pull it aside)
        # at head height: found from the legs' middle, so a spear, a bow or a raised hand
        # beside or above the head doesn't pull it aside
        al = np.asarray(img.getchannel('A')) > 60
        legs = np.where(al[round(img.height * 0.6) : round(img.height * 0.85)].any(axis=0))[0]
        mid = int(np.median(legs))
        band = al[:, max(0, mid - img.width // 12) : mid + img.width // 12].any(axis=1)
        top = int(np.argmax(band))
        # (an animal's head is more of it)
        side = round((img.height - top) * (0.56 if animal else 0.36))
        head = np.where(al[top : top + side // 2, max(0, mid - side // 2) : mid + side // 2].any(axis=0))[0]
        mid = max(0, mid - side // 2) + int(np.median(head))
        left = max(0, min(img.width - side, mid - side // 2))
        top = max(0, top - side // 12)
        if i == 21:  # (a bird's head is forward of its legs)
            side = round(img.width * 0.62)
            left, top = img.width - side, 0
        if i in (24, 25):  # (likewise, and big heads)
            side = round(img.width * 0.72)
            left, top = img.width - side, 0
        face = Image.new('RGBA', (side, side), (0, 0, 0, 0))
        face.paste(img.crop((left, top, min(img.width, left + side), top + side)), (0, 0))
        face = face.resize((FACE, FACE), Image.LANCZOS)
        fdest = os.path.join(OUT, f'face-{i}.webp')
        face.save(fdest, 'WEBP', quality=82, method=6)
        print(i, img.size, os.path.getsize(dest), os.path.getsize(fdest))
        heights.append(round(img.height / 2) if i in (20, 21, 24, 25) else img.height)
    print('VILLAGER_H =', heights)


if __name__ == '__main__':
    main()
