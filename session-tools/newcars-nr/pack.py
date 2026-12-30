"""Finished 4K cars made ready to send: pack.py <id> [...]: checks the size, writes deliver/night-racer-<id>-4k.jpg."""
import os, sys
from PIL import Image
N = os.path.dirname(os.path.abspath(__file__))
for c in sys.argv[1:]:
    im = Image.open(f"{N}/final/{c}-hero.png").convert("RGB"); assert im.size == (3840, 2160), im.size
    out = f"{N}/deliver/night-racer-{c}-4k.jpg"; im.save(out, quality=95, subsampling=0, optimize=True); print(out, im.size, round(os.path.getsize(out) / 1e6, 1), "MB")
