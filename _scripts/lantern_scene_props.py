"""
Lantern scenes: which painted objects stand in front of a figure (owner, 2026-12-23: "event
characters often appear in odd places in the image, such as on top of boxes").

Gemini marked each scene twice (_art/lantern-scene-masks/): `<theme>-objects.jpg`, the scene
with every free-standing object painted flat magenta, and `<theme>-ground.jpg`, with the open
floor painted flat green. Only where the paint is is taken from them; the pixels stay ours.

Writes, for each scene:
  images/lantern/<theme>/scene-front.webp   white, see-through except over the objects that
      stand nearest (their foot below FRONT of the picture's height). The page and the Discord
      picture draw the scene again through it, over an event's figure, so the figure stands
      behind those objects.
  _art/lantern-scene-masks/<theme>-floor.png   the open floor (white on black), kept for
      placing figures.

    python3 _scripts/lantern_scene_props.py
"""
import os
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, '_art', 'lantern-scene-masks')
THEMES = ['christmas', 'newyear', 'courtyard']
SIZE = (1400, 1050)
FRONT = 0.85  # an object whose foot is below this stands in front of a figure
SPECK = 600  # painted patches smaller than this (pixels) are stray paint
JOIN = 6  # painted patches this near (pixels, about) are one object


def painted(path, colour):
    g = np.asarray(Image.open(path).convert('RGB').resize(SIZE, Image.LANCZOS)).astype(int)
    r, gr, b = g[..., 0], g[..., 1], g[..., 2]
    if colour == 'magenta':
        return (r > 190) & (gr < 100) & (b > 190)
    return (gr > 190) & (r < 130) & (b < 130)


def main():
    for theme in THEMES:
        objects = painted(os.path.join(ART, f'{theme}-objects.jpg'), 'magenta')
        objects = ndimage.binary_closing(objects, iterations=2)
        objects = ndimage.binary_fill_holes(objects)
        # An object is its paint and whatever paint is a few pixels off: Gemini leaves the
        # drawing's outlines unpainted, and a line right across (the cord round a sack's neck)
        # cut the top off as a patch of its own, too small or too high to count (owner,
        # 2026-12-26: a figure's cloak showed over the Courtyard's sacks). JOIN bridges them.
        # (padded, so the closing doesn't nibble the picture's own edges)
        pad = JOIN + 2
        labels, n = ndimage.label(ndimage.binary_closing(np.pad(objects, pad, mode='edge'), iterations=JOIN)[pad:-pad, pad:-pad])
        front = np.zeros_like(objects)
        h = objects.shape[0]
        for i, box in enumerate(ndimage.find_objects(labels), start=1):
            part = (labels[box] == i) & objects[box]
            if part.sum() < SPECK:
                continue
            foot = box[0].stop / h
            if foot >= FRONT:
                front[box] |= part
            print(f'{theme}: object {i}, {part.sum()} px, foot at {foot:.2f}', 'FRONT' if foot >= FRONT else '')
        # (and the outlines between the joined patches are the object's too)
        front = ndimage.binary_closing(np.pad(front, 8, mode='edge'), iterations=2)[8:-8, 8:-8] | front
        alpha = Image.fromarray((front * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2))
        out = Image.new('RGBA', SIZE, (255, 255, 255, 0))
        out.putalpha(alpha)
        dest = os.path.join(ROOT, 'images', 'lantern', theme, 'scene-front.webp')
        out.save(dest, 'WEBP', lossless=True)
        floor = painted(os.path.join(ART, f'{theme}-ground.jpg'), 'green')
        floor = ndimage.binary_opening(floor, iterations=2)
        Image.fromarray((floor * 255).astype('uint8')).save(os.path.join(ART, f'{theme}-floor.png'), optimize=True)
        print(f'{theme}: {dest} {os.path.getsize(dest)} bytes')


if __name__ == '__main__':
    main()
