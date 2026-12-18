# The ring of fire cut out: flames' brightness as their alpha (they were painted on black),
# the middle (the light-blue disc) see-through, a faint dark halo behind the flames.
# Keep the Lantern Lit (api/_lantern_looks.js). Run by hand on the painted 1024 px ring (needs
# Pillow): python3 _scripts/lantern_frame.py ring.jpg images/lantern/looks/frame-fire.webp
import sys, math
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
W = im.width; C = 512; HOLE = 356
px = im.load()
o = Image.new('RGBA', im.size); op = o.load()
for y in range(W):
    for x in range(W):
        d = math.hypot(x - C, y - C)
        if d < HOLE - 2:
            op[x, y] = (0, 0, 0, 0); continue
        r, g, b = px[x, y]
        m = max(r, g, b) / 255
        a = min(1, max(0, (m - 0.09) / 0.55))  # the black (about 0.08) clear
        # the halo: dark, strongest just outside the hole, gone by 470
        t = max(0, min(1, (470 - d) / 110)) if d >= HOLE - 2 else 0
        halo = 0.55 * t * t
        if d < HOLE + 4:  # the disc's blue edge
            a = 0; 
        A = a + halo * (1 - a)
        if A <= 0.003:
            op[x, y] = (0, 0, 0, 0); continue
        col = [c / max(a, 1e-3) if a > 0 else 0 for c in (r, g, b)]
        col = [min(255, c) * a / A for c in col]  # over the dark halo (black)
        # Faded out well before the picture's edge, so no glow is cut off square
        A *= max(0.0, min(1.0, (505 - d) / 50)) ** 1.5
        op[x, y] = (round(col[0]), round(col[1]), round(col[2]), round(A * 255))
o.resize((512, 512), Image.LANCZOS).save(out, 'WEBP', quality=86, method=6)
