"""
The Courtyard scene (owner, 2026-12-25: "a Last Asylum style scene", the everyday one): its two
paintings, from Gemini's pictures in _art/lantern-scene-masks/.

  courtyard.jpg        the courtyard at night, every lamp out (the moon, the fog through the
                       gate and the crystals' glow are painted in: they are not the fire's)
  courtyard-unlit.jpg  the same without the fog and glows, which Gemini lit the lamps on
  courtyard-lit.jpg    that one with the six lamps lit (two wall torches, two hanging lanterns,
                       the tavern window, the trader's lantern), each in its own holder

Gemini's first lights, drawn alone on black, did not match the unlit lamps (a different torch
holder, a larger lantern), so they ghosted when laid over them (owner: "the wall lights look
odd"). So the light is worked out here instead: what, screened over the unlit courtyard, gives
the lit one, kept only round the lamps, then made a third brighter with a wider glow (owner:
the lamps "look very dim").

Writes images/lantern/courtyard/scene-base.webp and scene-light.webp. Then run
_scripts/lantern_scene_props.py (the front objects) and _scripts/lantern_flames.mjs (each
flame colour's light and the Discord pictures).

    python3 _scripts/lantern_courtyard.py
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = os.path.join(ROOT, '_art', 'lantern-scene-masks')
OUT = os.path.join(ROOT, 'images', 'lantern', 'courtyard')
SIZE = (1400, 1050)


def load(name):
    return np.asarray(Image.open(os.path.join(ART, name)).convert('RGB').resize(SIZE, Image.LANCZOS)).astype(float)


def main():
    os.makedirs(OUT, exist_ok=True)
    base, unlit, lit = load('courtyard.jpg'), load('courtyard-unlit.jpg'), load('courtyard-lit.jpg')
    Image.fromarray(base.astype('uint8')).save(os.path.join(OUT, 'scene-base.webp'), 'WEBP', quality=86, method=6)
    # Where the lit picture is lighter, broadly: the lamps and the glow they throw. Only near a
    # lamp (a patch that is much lighter), so Gemini's small repaints elsewhere are left out.
    gain = (lit - unlit).max(-1)
    spread = ndimage.gaussian_filter(np.clip(gain, 0, None), 18)
    seed = ndimage.binary_opening(gain > 40, iterations=1)
    labels, _ = ndimage.label(ndimage.binary_dilation(seed, iterations=6))
    lamps = np.zeros_like(seed)
    for i, box in enumerate(ndimage.find_objects(labels), start=1):
        part = labels[box] == i
        if part.sum() > 1500:
            lamps[box] |= part
            print(f'lamp: {part.sum()} px at x {box[1].start}-{box[1].stop}, y {box[0].start}-{box[0].stop}')
    near = ndimage.gaussian_filter(ndimage.binary_dilation(lamps, iterations=70).astype(float), 30)
    keep = (np.clip((spread - 2) / 6, 0, 1) * near)[..., None]
    light = np.clip(255 * (1 - (255 - lit) / np.maximum(255 - unlit, 1)), 0, 255) * keep
    lum = light.max(-1, keepdims=True)
    light *= np.clip((lum - 8) / 20, 0, 1)
    # Brighter, with a wider glow
    core = np.clip(light * 1.35, 0, 255)
    halo = np.clip(ndimage.gaussian_filter(light, (28, 28, 0)) * 1.6 + ndimage.gaussian_filter(light, (70, 70, 0)) * 1.2, 0, 255)
    out = 255 - (255 - core) * (255 - halo) / 255
    dest = os.path.join(OUT, 'scene-light.webp')
    Image.fromarray(np.clip(out, 0, 255).astype('uint8')).save(dest, 'WEBP', quality=86, method=6)
    print(dest, os.path.getsize(dest), 'bytes')


if __name__ == '__main__':
    main()
