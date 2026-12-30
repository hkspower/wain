"""Finished 4K pictures made ready to send: python3.13 finish.py <view> [<view> ...]

For each view: checks that 4k/game-<view>.png is 3840x2160, prints its frame levels, and writes
deliver/night-racer-sharq-<view>-4k.jpg (full size, quality 95, no chroma subsampling).
"""
import os, sys
import numpy as np
from PIL import Image
F = os.path.dirname(os.path.abspath(__file__))
os.makedirs(f"{F}/deliver", exist_ok=True)
bad = 0
for v in sys.argv[1:]:
    p = f"{F}/4k/game-{v}.png"
    if not os.path.exists(p):
        print(f"{v}: no picture yet"); bad = 1; continue
    im = Image.open(p).convert("RGB")
    if im.size != (3840, 2160):
        print(f"{v}: WRONG SIZE {im.size}"); bad = 1; continue
    a = np.asarray(im).astype(np.float32); L = a @ np.array([0.2126, 0.7152, 0.0722], np.float32); top = a.max(axis=2); n = L.size
    out = f"{F}/deliver/night-racer-sharq-{v}-4k.jpg"
    im.save(out, quality=95, subsampling=0, optimize=True)
    print(f"{v}: 3840x2160, true black {100 * (L <= 4).sum() / n:.2f}%, anchor black {100 * ((L > 4) & (L <= 10)).sum() / n:.2f}%, brightest band {100 * (top >= 250).sum() / n:.2f}%, peak {int(top.max())}, {os.path.getsize(out) / 1e6:.1f} MB -> {out}")
sys.exit(bad)
