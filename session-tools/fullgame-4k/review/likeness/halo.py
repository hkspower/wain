"""halo.py <src> <x> <y> <search>  -> radial profile of brightness round the brightest point near (x, y) (fractions); radii in % of frame height"""
import sys
import numpy as np
from PIL import Image
src, fx, fy, fs = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4])
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
h, w, _ = im.shape
top = im.max(axis=2)
x0, x1 = int((fx - fs) * w), int((fx + fs) * w); y0, y1 = int(max(0, fy - fs * w / h) * h), int((fy + fs * w / h) * h)
sub = top[y0:y1, x0:x1]
iy, ix = np.unravel_index(sub.argmax(), sub.shape)
# centre of the saturated blob
blob = sub >= max(250, sub.max() - 3)
ys, xs = np.nonzero(blob)
cy, cx = ys.mean() + y0, xs.mean() + x0
core_w = (xs.max() - xs.min() + 1) / w * 100; core_h = (ys.max() - ys.min() + 1) / h * 100
print(f"{src.split('/')[-2]}/{src.split('/')[-1]} lamp at x {cx/w:.3f} y {cy/h:.3f}  max {sub.max():.0f}  core (>=250) {blob.sum()} px = {100*blob.sum()/(w*h):.4f}% of frame, {core_w:.2f}% of width x {core_h:.2f}% of height")
yy, xx = np.mgrid[0:h, 0:w]
r = np.hypot(xx - cx, yy - cy) / h * 100
luma = 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]
# only the upper half-plane and sideways (sky side), to keep the column and the road out: angle between -160 and -20 deg is 'above'
ang = np.degrees(np.arctan2(yy - cy, xx - cx))
above = (ang < -15) & (ang > -165)
below = (ang > 60) & (ang < 120)
out = []
for a, b in ((0.3, 0.6), (0.6, 1.0), (1.0, 1.5), (1.5, 2.5), (2.5, 4.0), (4.0, 6.0), (6.0, 9.0), (9.0, 14.0)):
    m = (r >= a) & (r < b)
    up = luma[m & above]; dn = luma[m & below]
    out.append(f"r {a:4.1f}-{b:4.1f}%: above {np.median(up) if up.size else float('nan'):6.1f}  below {np.median(dn) if dn.size else float('nan'):6.1f}")
print("   " + "\n   ".join(out))
