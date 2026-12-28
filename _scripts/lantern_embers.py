#!/usr/bin/env python3
# Keep the Lantern Lit: the ember styles' graphics (owner, 2026-12-26). Beside the plain sparks,
# what rises from the brazier on the page can be petals, stars, snow, fireflies or runes: small
# painted graphics from Gemini's sheets (_art/lantern-embers/<sheet>.jpg: eight to a sheet, four
# across and two down, on black), which the page scatters, turns and fades (js/lantern.js).
#
# Each graphic is cut out by its brightness (on black, how bright it is is how solid it is), fitted
# to a 96-pixel square, and the style's graphics laid side by side in one strip:
#     images/lantern/embers/<style>.webp        in its own colours
#     images/lantern/embers/<style>-tint.webp   white, its shading kept in how solid it is, for the
#                                               page to colour like the flame ("embers match my flame")
#
# RUNES: which are used matters. `norse` is a sheet of real letters of the old Norse alphabet.
# Algiz (ᛉ) and Tiwaz (ᛏ), the sixth and seventh on it, are NOT used: both are in the
# Anti-Defamation League's hate symbol database (as the "Life rune" and the "Tyr rune"), as are
# Othala, Jera and the doubled Sowilo, none of which is on the sheet (a first sheet that had
# Othala on it was not kept). The six used (Fehu, Uruz, Ansuz, Raidho, Gebo, Dagaz) were searched
# for in that database and in wider lists (2026-12-26) and not found. `marks` is eight signs of
# our own drawing (curves, rings and dots, so none is a letter of that alphabet) that Gemini
# repainted; the eighth, which came out as the sign for Venus, is not used. Check a new rune the
# same way before adding it. docs/DECISIONS.md has this too.
#
# Run by hand after changing a sheet (from the root; Pillow and numpy):  python3 -I _scripts/lantern_embers.py
import os
import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ART = ROOT + '/_art/lantern-embers/'
OUT = ROOT + '/images/lantern/embers/'
SIZE = 96
# Each style: the sheets it is cut from, and which of a sheet's eight graphics are used
STYLES = {
    'petals': [('petals', range(8))],
    'stars': [('stars', range(8))],
    'snow': [('snow', range(8))],
    'fireflies': [('fireflies', range(8))],
    'runes': [('norse', [0, 1, 2, 3, 4, 7]), ('marks', range(7))],
}


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, parts in STYLES.items():
        cells = []
        for sheet, pick in parts:
            a = np.asarray(Image.open(f'{ART}{sheet}.jpg').convert('RGB')).astype(np.float32) / 255
            ch, cw = a.shape[0] // 2, a.shape[1] // 4
            cells += [a[(i // 4) * ch:(i // 4 + 1) * ch, (i % 4) * cw:(i % 4 + 1) * cw] for i in pick]
        own = Image.new('RGBA', (SIZE * len(cells), SIZE), (0, 0, 0, 0))
        tint = Image.new('RGBA', (SIZE * len(cells), SIZE), (0, 0, 0, 0))
        for i, c in enumerate(cells):
            mx = c.max(-1)
            al = np.clip((mx - 0.04) / 0.5, 0, 1)
            ys, xs = np.where(al > 0.08)
            side = max(ys.max() - ys.min(), xs.max() - xs.min()) + 17
            y0 = max(0, (ys.min() + ys.max()) // 2 - side // 2)
            x0 = max(0, (xs.min() + xs.max()) // 2 - side // 2)
            c, al = c[y0:y0 + side, x0:x0 + side], al[y0:y0 + side, x0:x0 + side]
            mx = c.max(-1)
            rgb = np.clip(c / np.maximum(mx, 1e-3)[..., None] * np.maximum(mx, al)[..., None], 0, 1)
            im = Image.fromarray((np.dstack([rgb, al]) * 255).astype(np.uint8), 'RGBA')
            own.paste(im.resize((SIZE, SIZE), Image.LANCZOS), (i * SIZE, 0))
            white = np.dstack([np.ones_like(rgb), al * (0.45 + 0.55 * mx / max(1e-3, mx.max()))])
            im = Image.fromarray((white * 255).astype(np.uint8), 'RGBA')
            tint.paste(im.resize((SIZE, SIZE), Image.LANCZOS), (i * SIZE, 0))
        own.save(f'{OUT}{name}.webp', quality=90, method=6)
        tint.save(f'{OUT}{name}-tint.webp', quality=90, method=6)
        print(name, len(cells))


if __name__ == '__main__':
    main()
