# Builds the spark-round lanterns from Gemini's layers: the iron frame (green screen), the
# white glass (on black); the glass tinted in each lantern's colour, the candle kept warm white.
import sys
from pathlib import Path
from PIL import Image, ImageFilter
import numpy as np
ROOT = Path(__file__).resolve().parent.parent
src, out = ROOT / "_art/lantern-lamp", ROOT / "images/lantern/lamps"
COLORS = ['#c62828', '#ef6c00', '#fbc02d', '#2e7d32', '#1565c0']
F = np.asarray(Image.open(f'{src}/frame.jpg').convert('RGB')).astype(float) / 255
G = np.asarray(Image.open(f'{src}/glass.jpg').convert('RGB')).astype(float) / 255
# The frame: alpha from how green a pixel is; green spill taken out of the edges
green = F[..., 1] - np.maximum(F[..., 0], F[..., 2])
fa = np.clip(1 - (green - 0.12) / 0.25, 0, 1)
fr = F.copy(); fr[..., 1] = np.minimum(F[..., 1], np.maximum(F[..., 0], F[..., 2]) + 0.03)
# The glass: its brightness (black is nothing)
gl = G.mean(-1)
ga = np.clip((gl - 0.06) / 0.12, 0, 1)
ga = np.asarray(Image.fromarray((ga * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(1.5))).astype(float) / 255
# The candle and its flame: kept untinted (an ellipse round them, soft-edged)
h, w = gl.shape
yy, xx = np.mgrid[0:h, 0:w]
cx, cy = w * 0.5, h * 0.66
cand = np.asarray(Image.new('L', (w, h)))
# find the candle: the brightest blob in the lower middle of the glass
# (Gemini's picture: the candle and flame in the middle pane, 45–55% across, 60–80% down)
ccx, ccy, rx, ry = w * 0.5, h * 0.695, w * 0.062, h * 0.115
cm = np.clip(1.8 - np.sqrt(((xx - ccx) / rx) ** 2 + ((yy - ccy) / ry) ** 2) * 1.6, 0, 1)
def hexrgb(c): return np.array([int(c[i:i + 2], 16) for i in (1, 3, 5)]) / 255
ys, xs = np.where(fa > 0.5)
box = (xs.min() - 8, ys.min() - 8, xs.max() + 9, ys.max() + 9)
for i, c in enumerate(COLORS):
    col = hexrgb(c)
    v = gl[..., None]
    # Stained glass lit from inside: the colour, brighter towards the light, a warm white core
    tint = col * (0.30 + 0.85 * v) + np.clip(v - 0.82, 0, 1) * 2.2
    tint = np.clip(tint, 0, 1)
    warm = np.clip(G * np.array([1.0, 0.95, 0.80]) * 1.05, 0, 1)
    glass = tint * (1 - cm[..., None]) + warm * cm[..., None]
    a = ga
    rgb = glass * (1 - fa[..., None]) + fr * fa[..., None]
    alpha = np.clip(a * (1 - fa) + fa, 0, 1)
    im = Image.fromarray((np.dstack([rgb, alpha[..., None]]) * 255).astype(np.uint8), 'RGBA').crop(box)
    im.resize((240, round(240 * im.height / im.width)), Image.LANCZOS).save(f'{out}/lamp-{i}.webp', quality=90, method=6)
