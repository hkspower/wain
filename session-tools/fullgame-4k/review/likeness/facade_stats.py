"""facade_stats.py <src> <label> <x0> <y0> <x1> <y1> ...  -> splits a facade region into lit panes, wall, and dark panes by brightness and reports each"""
import sys
import numpy as np
from PIL import Image
src = sys.argv[1]
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
h, w, _ = im.shape
a = sys.argv[2:]
print(src.split("/")[-2] + "/" + src.split("/")[-1])
for i in range(0, len(a), 5):
    label = a[i]; x0, y0, x1, y1 = map(float, a[i + 1:i + 5])
    r = im[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)].reshape(-1, 3)
    top = r.max(axis=1)
    luma = 0.2126 * r[:, 0] + 0.7152 * r[:, 1] + 0.0722 * r[:, 2]
    lit = top >= 150
    rest = luma[~lit]
    # the unlit part: the darker mode is the dark panes, the lighter mode is the wall
    lo, hi = np.percentile(rest, 15), np.percentile(rest, 85)
    dark = r[~lit][rest <= lo]; wall = r[~lit][rest >= hi]
    litpx = r[lit]
    def fmt(v):
        return "(%5.1f %5.1f %5.1f) luma %5.1f" % (v[:, 0].mean(), v[:, 1].mean(), v[:, 2].mean(), (0.2126 * v[:, 0] + 0.7152 * v[:, 1] + 0.0722 * v[:, 2]).mean()) if len(v) else "none"
    print(f"  {label:26s} lit share {100*lit.mean():5.1f}%  lit {fmt(litpx)} | wall (p85+) {fmt(wall)} | dark panes (p15-) {fmt(dark)} | unlit median luma {np.median(rest):5.1f}")
