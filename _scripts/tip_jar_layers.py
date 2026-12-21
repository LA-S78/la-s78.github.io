# The tip jar's painted lantern (support.html, js/support.js painted()) cut into layers from
# Gemini's pictures (owner, 2026-12-21; the brief asked for edits of one picture, so they line
# up exactly). Run by hand (needs Pillow and numpy), with the five pictures in one folder:
#   1-lantern.jpg (empty, on magenta)  2-mask.jpg (the same, glass filled white)
#   3-lit.jpg (the same, lit)          4-flame.jpg and 5-fx.jpg (light on black)
#   python3 -I _scripts/tip_jar_layers.py <that folder> images/support
# Writes inside/front/light/glass/flame/smoke.webp. If the size or the glass moves, update
# GLASS_Y in js/support.js and the aspect-ratio in _css/style/66-tip-jar.css from what it prints.
import sys, numpy as np
from PIL import Image, ImageFilter, ImageDraw
src, out = sys.argv[1], sys.argv[2]
L = lambda n: np.asarray(Image.open(f'{src}/{n}').convert('RGB')).astype(float)
base, wm, lit, fl, fx = L('1-lantern.jpg'), L('2-mask.jpg'), L('3-lit.jpg'), L('4-flame.jpg'), L('5-fx.jpg')
H, W = base.shape[:2]

def key(img):
    r, g, b = img[...,0], img[...,1], img[...,2]
    mg = np.minimum(r, b) - g            # magenta-ness: ~255 on the background
    a = np.clip((190 - mg) / 110, 0, 1)  # 1 = lantern, 0 = background
    # shrink the edge by a pixel, where the magenta bleeds in
    a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))) / 255
    rgb = img.copy()
    ex = np.clip(np.minimum(r, b) - g, 0, None)
    rgb[...,0] -= ex; rgb[...,2] -= ex   # despill the magenta fringe
    return np.clip(rgb, 0, 255), a

rgb, alpha = key(base)
lrgb, lalpha = key(lit)

# The glass: white in picture 2, joined across the wires, holes filled
white = (wm.min(axis=2) > 215)
m = Image.fromarray((white * 255).astype(np.uint8))
m = m.filter(ImageFilter.MaxFilter(17)).filter(ImageFilter.MinFilter(17))
mm = np.asarray(m) > 127
cy = int(np.median(np.where(white)[0]))
cand = [(abs(x - W // 2) + abs(y - cy), x, y) for y in range(cy - 200, cy + 200, 5) for x in range(W // 2 - 200, W // 2 + 200, 5) if mm[y, x]]
seed = min(cand)[1:]
ImageDraw.floodfill(m, seed, 128)
g = (np.array(m) == 128)
# fill holes: the globe is convex, so fill each row between its ends
for y in np.where(g.any(axis=1))[0]:
    xs_ = np.where(g[y])[0]; g[y, xs_.min():xs_.max() + 1] = True
glass = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))) / 255
w = np.clip((wm.min(axis=2) - 150) / 80, 0, 1) * glass   # see-through parts of the glass (not the wires)

GLASS_OP = 0.24
INSIDE_DIM = 0.62  # the empty glass a little darker, so the flame's glow shows
front_a = alpha * (1 - w * (1 - GLASS_OP))
lit_a = alpha * (1 - w)

ys, xs = np.where(alpha > 0.05)
pad = 12
x0, x1, y0, y1 = xs.min() - pad, xs.max() + pad, ys.min() - pad, ys.max() + pad
cw, ch = x1 - x0, y1 - y0
OW = 480; OH = round(ch * OW / cw)

def save(rgbarr, a, name, q=82, lossless=False):
    im = Image.fromarray(np.dstack([rgbarr, a * 255]).clip(0, 255).astype(np.uint8), 'RGBA')
    im = im.crop((x0, y0, x1, y1)).resize((OW, OH), Image.LANCZOS)
    im.save(f'{out}/{name}', 'WEBP', quality=q, lossless=lossless, method=6)

save(rgb * INSIDE_DIM, glass * alpha, 'inside.webp')
save(rgb, front_a, 'front.webp')
# Where the flame lights the metal (picture 3 brighter than picture 1), as a mask: the page
# colours it with the oil's colour
lum = lambda x: x @ np.array([0.299, 0.587, 0.114])
gain = np.clip(lum(lrgb) - lum(rgb), 0, None) * lit_a
gain = np.clip(gain / max(np.percentile(gain[gain > 0], 99), 1), 0, 1) ** 0.8
save(np.full_like(rgb, 255), gain, 'light.webp')
# a soft mask: half size is plenty
im = Image.open(f'{out}/light.webp')
im.resize((OW // 2, OH // 2), Image.LANCZOS).save(f'{out}/light.webp', 'WEBP', quality=70, method=6)
save(np.full_like(rgb, 255), glass, 'glass.webp', lossless=True)

gy, gx = np.where(glass > 0.5)
# wick tip: the burner's top inside the glass (darkest-to-light column near the bottom centre)
geo = {
  'w': OW, 'h': OH,
  'glass': [round((gx.min() - x0) / cw, 4), round((gy.min() - y0) / ch, 4), round((gx.max() - x0) / cw, 4), round((gy.max() - y0) / ch, 4)],
}

# The flame: light on black -> colour with alpha
def light(img, name, crop, width, fade=False):
    a = img.max(axis=2) / 255
    a = np.clip((a - 0.04) / 0.96, 0, 1)
    if fade:  # soft edges all round, so no box shows
        hh, ww = a.shape
        yy, xx = np.mgrid[0:hh, 0:ww]
        d = np.sqrt(((xx - ww / 2) / (ww / 2)) ** 2 + ((yy - hh * 0.5) / (hh * 0.5)) ** 2)
        a = a * np.clip((1 - d) / 0.45, 0, 1) ** 1.5
    rgbx = np.where(a[..., None] > 0.003, img / np.maximum(a[..., None], 1e-3), 0)
    rgbx = np.clip(rgbx, 0, 255)
    im = Image.fromarray(np.dstack([np.clip(rgbx, 0, 255), a * 255]).astype(np.uint8), 'RGBA').crop(crop)
    h = round(width * (crop[3] - crop[1]) / (crop[2] - crop[0]))
    im.resize((width, h), Image.LANCZOS).save(f'{out}/{name}', 'WEBP', quality=82, method=6)
    return h
light(fl, 'flame.webp', (690, 560, 1130, 1500), 160)
light(fx, 'smoke.webp', (0, 0, W, H), 400, fade=True)
print(geo, (x0, y0, x1, y1))
