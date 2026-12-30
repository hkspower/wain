"""palm.py <src> <x0> <y0> <x1> <y1> <sky r g b> -> stats of the non-sky (frond) pixels in the box"""
import sys
import numpy as np
from PIL import Image
src = sys.argv[1]; x0, y0, x1, y1 = map(float, sys.argv[2:6]); sky = np.array(list(map(float, sys.argv[6:9])))
im = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
h, w, _ = im.shape
r = im[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w)].reshape(-1, 3)
d = np.abs(r - sky).max(axis=1)
fr = r[d > 14]
luma = 0.2126 * fr[:, 0] + 0.7152 * fr[:, 1] + 0.0722 * fr[:, 2]
m = fr.mean(axis=0)
print(f"{src.split('/')[-2]}/{src.split('/')[-1]} box x {x0}-{x1} y {y0}-{y1}: frond share {100*len(fr)/len(r):.0f}%  mean RGB ({m[0]:.0f} {m[1]:.0f} {m[2]:.0f})  luma p10 {np.percentile(luma,10):.0f} p50 {np.percentile(luma,50):.0f} p90 {np.percentile(luma,90):.0f}  G-B {m[1]-m[2]:+.0f}  R-B {m[0]-m[2]:+.0f}")
