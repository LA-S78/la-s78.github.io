#!/usr/bin/env python3
"""The merge effect's sprite sheet (owner, 2026-12-21: a vortex that bursts, from a Gemini video).

    python3 -I _scripts/merge_fx.py <the video .mp4> images/lantern/fx

Needs ffmpeg, Pillow and numpy. The video (1280x720, a vortex growing on a dark grey
background, collapsing to a point at ~4.25 s and bursting into a sphere that drifts away)
isn't kept in the repo. Writes merge-<tone>.webp, one for each rarity a merge makes and one
for Shiny merges (TONES): its frames, SIDE px each, side by side in one row, at FPS, see-through
(the background taken out by brightness) and coloured through the tone's gradient (dark, middle,
light) by brightness. The vortex is played 2.5x faster, the burst 1.6x, so the whole is about
3.6 s, the burst at BURST_AT s. The page (js/lantern.js mergeFx) plays it frame by frame.
"""
import subprocess, sys, tempfile, glob, os
import numpy as np
from PIL import Image

SIDE, FPS = 180, 12
TONES = {
    'uncommon': [(120, 60, 10), (232, 150, 60), (255, 236, 196)],
    'rare': [(20, 60, 140), (90, 160, 255), (226, 240, 255)],
    'epic': [(70, 20, 130), (172, 100, 250), (242, 226, 255)],
    'relic': [(120, 10, 10), (240, 72, 60), (255, 222, 204)],
    'shiny': [(130, 90, 0), (250, 202, 40), (255, 250, 214)],
}
BG = np.array([43, 47, 51], float)  # the video's background
COLLAPSE = 4.25  # the vortex's last moment, in the video
VORTEX = (0.3, 2.5)  # from, speed
BURST = (4.3, 1.6, 7.5)  # from, speed, until
BURST_AT = (COLLAPSE - VORTEX[0]) / VORTEX[1]


def source_time(t):
    if t < BURST_AT:
        return VORTEX[0] + t * VORTEX[1]
    return BURST[0] + (t - BURST_AT) * BURST[1]


def key(rgb):
    """See-through by brightness above the background; a round fade at the square's edge."""
    d = np.clip(rgb - BG, 0, None)
    alpha = np.clip(d.max(axis=2) / 140.0, 0, 1)
    h, w = alpha.shape
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.hypot(xx - w / 2 + 0.5, yy - h / 2 + 0.5) / (w / 2)
    alpha *= np.clip((1.0 - r) / 0.3, 0, 1)
    colour = np.clip(BG + d / np.maximum(alpha[..., None], 0.02), 0, 255)
    return np.dstack([colour * (alpha[..., None] > 0.004), alpha * 255]).astype(np.uint8)


def tint(rgba, stops):
    """The frame coloured through a gradient (dark, middle, light) by its brightness."""
    rgb = rgba[..., :3].astype(float) / 255
    lum = np.clip((rgb * [0.3, 0.55, 0.15]).sum(axis=2) * 1.25, 0, 1)[..., None]
    a, b, c = (np.array(x, float) for x in stops)
    lo = a + (b - a) * np.clip(lum / 0.55, 0, 1)
    out = np.where(lum < 0.55, lo, b + (c - b) * np.clip((lum - 0.55) / 0.45, 0, 1))
    return np.dstack([out, rgba[..., 3]]).astype(np.uint8)


def main(video, out_dir):
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-i', video, '-vf',
             f'fps=24,crop=720:720:280:0,scale={SIDE}:{SIDE}:flags=lanczos', f'{tmp}/%04d.png'],
            check=True)
        src = sorted(glob.glob(f'{tmp}/*.png'))
        frames = []
        t = 0.0
        while source_time(t) <= BURST[2]:
            i = min(len(src) - 1, round(source_time(t) * 24))
            frames.append(key(np.asarray(Image.open(src[i]).convert('RGB'), float)))
            t += 1 / FPS
    os.makedirs(out_dir, exist_ok=True)
    for tone, stops in TONES.items():
        sheet = Image.new('RGBA', (SIDE * len(frames), SIDE), (0, 0, 0, 0))
        for n, f in enumerate(frames):
            sheet.paste(Image.fromarray(tint(f, stops), 'RGBA'), (n * SIDE, 0))
        path = os.path.join(out_dir, f'merge-{tone}.webp')
        sheet.save(path, quality=65, alpha_quality=70, method=6)
        print(f'{path}: {len(frames)} frames, {len(frames) / FPS:.2f} s, '
              f'burst at {BURST_AT:.2f} s, {os.path.getsize(path) // 1024} KB')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
