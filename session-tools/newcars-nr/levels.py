"""Levels of hero stills: levels.py <png> [...]: shares of true black, of 235+ and 250+, and how neutral the 235+ is."""
import sys, numpy as np
from PIL import Image
for p in sys.argv[1:]:
    a = np.asarray(Image.open(p).convert("RGB")).astype(np.float32); L = a @ np.array([.2126, .7152, .0722], np.float32); t = a.max(2); n = t.size
    car = L[int(.25 * a.shape[0]):int(.80 * a.shape[0]), int(.08 * a.shape[1]):int(.92 * a.shape[1])]
    hot = a[t >= 235]; sat = float(np.mean((hot.max(1) - hot.min(1)) / hot.max(1))) if len(hot) else 0
    print(f"{p.split('/')[-1]:<26} {a.shape[1]}x{a.shape[0]}  black 0-4 {100*(L<=4).mean():5.1f}%  235+ {100*(t>=235).mean():.2f}%  250+ {100*(t>=250).mean():.2f}%  peak {int(t.max())}  car region p50 {np.median(car):.0f} p95 {np.percentile(car,95):.0f}  hot saturation {sat:.2f}")
