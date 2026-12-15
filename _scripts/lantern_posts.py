#!/usr/bin/env python3
"""Keep the Lantern Lit: the Discord message's pictures for the seasonal themes.

Discord shows one picture, so for each theme with a scene this lays the four animated
braziers on the scene, where the page puts them (46% of the scene's width, the base's middle
on the round floor: `--ln-floor` in _css/portal/77-lantern.css), and crops the sides to a
square so the brazier stays large. Writes images/lantern/<theme>/post-<state>.webp.

Run by hand after changing a scene, a brazier or `--ln-floor` (needs Pillow):
    python3 _scripts/lantern_posts.py
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'images' / 'lantern'
FLOOR = {'christmas': 0.098, 'newyear': 0.095}  # as --ln-floor
STATES = ['cold', 'smoldering', 'steady', 'roaring']
SIZE = 540  # the square's side

for theme, floor in FLOOR.items():
    scene = Image.open(ROOT / theme / 'scene.webp').convert('RGBA')
    sh = SIZE                       # the scene at the square's height
    sw = round(scene.width * sh / scene.height)
    scene = scene.resize((sw, sh), Image.LANCZOS)
    left = (sw - SIZE) // 2         # crop the sides evenly
    bg = scene.crop((left, 0, left + SIZE, SIZE))
    bw = round(0.46 * sw)
    for state in STATES:
        src = Image.open(ROOT / theme / f'brazier-{state}.webp')
        bh = round(bw * src.height / src.width)
        x = round((sw - bw) / 2) - left
        y = round(sh - floor * sh - bh)
        frames, times = [], []
        for i in range(src.n_frames):
            src.seek(i)
            frame = bg.copy()
            frame.alpha_composite(src.convert('RGBA').resize((bw, bh), Image.LANCZOS), (x, y))
            frames.append(frame.convert('RGB'))
            times.append(src.info.get('duration', 83))
        out = ROOT / theme / f'post-{state}.webp'
        frames[0].save(out, 'WEBP', save_all=True, append_images=frames[1:], duration=times,
                       loop=0, quality=80, method=6, minimize_size=True)
        print(out.relative_to(ROOT.parent.parent), f'{out.stat().st_size // 1024} KB', len(frames), 'frames')
