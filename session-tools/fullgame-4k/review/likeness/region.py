"""region.py <src> <label> <x0> <y0> <x1> <y1> [...more label x0 y0 x1 y1]  -> mean RGB, luma stats of each region"""
import sys
import numpy as np
from PIL import Image
src = sys.argv[1]
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
h, w, _ = im.shape
a = sys.argv[2:]
print(src.split("/")[-2] + "/" + src.split("/")[-1], f"{w}x{h}")
for i in range(0, len(a), 5):
    label = a[i]; x0, y0, x1, y1 = map(float, a[i + 1:i + 5])
    r = im[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)]
    luma = 0.2126 * r[..., 0] + 0.7152 * r[..., 1] + 0.0722 * r[..., 2]
    m = r.reshape(-1, 3).mean(axis=0)
    med = np.median(r.reshape(-1, 3), axis=0)
    print(f"  {label:28s} x {x0:.2f}-{x1:.2f} y {y0:.2f}-{y1:.2f}  mean RGB {m[0]:6.1f} {m[1]:6.1f} {m[2]:6.1f}  median RGB {med[0]:5.0f} {med[1]:5.0f} {med[2]:5.0f}  luma p10 {np.percentile(luma,10):5.1f} p50 {np.percentile(luma,50):5.1f} p90 {np.percentile(luma,90):5.1f} max {luma.max():5.1f}  B/R {m[2]/max(m[0],1e-3):.2f}")
