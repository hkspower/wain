"""Measure a street render in the places that matter: python3.13 check.py <picture.png> [regions.json]

Frame: the share of true black (0-4), anchor black (5-10), and of pixels at 235+ and 250+.
Each car (boxes from the renderer's regions file): how much of the car is at 4 or below and at
10 or below; the paint's upper levels; the glass; each tyre's middle; the plate; the tarmac
under the car. Levels are 0-255 on the brightest channel for the top end, luma for the dark end.
"""
import json, sys
import numpy as np
from PIL import Image


def luma(a):
    return a @ np.array([0.2126, 0.7152, 0.0722])


def cut(a, box, shrink=0.0):
    h, w = a.shape[:2]
    x0, x1, y0, y1 = box
    dx, dy = (x1 - x0) * shrink / 2, (y1 - y0) * shrink / 2
    x0, x1, y0, y1 = max(0.0, x0 + dx), min(1.0, x1 - dx), max(0.0, y0 + dy), min(1.0, y1 - dy)
    return a[int(round(y0 * h)):max(int(round(y1 * h)), int(round(y0 * h)) + 1), int(round(x0 * w)):max(int(round(x1 * w)), int(round(x0 * w)) + 1)]


def line(label, a):
    L = luma(a.reshape(-1, 3)); top = a.reshape(-1, 3).max(axis=1)
    if not L.size:
        return f"  {label:<26} (outside the frame)"
    return (f"  {label:<26} median {np.median(L):5.1f}  p5 {np.percentile(L, 5):5.1f}  p95 {np.percentile(L, 95):5.1f}   "
            f"<=4 {100 * (L <= 4).mean():5.1f}%  <=10 {100 * (L <= 10).mean():5.1f}%   235+ {100 * (top >= 235).mean():5.2f}%  250+ {100 * (top >= 250).mean():5.2f}%  "
            f"rgb {np.median(a.reshape(-1, 3), axis=0).round(0).astype(int).tolist()}")


def main(pic, regions=None):
    a = np.asarray(Image.open(pic).convert("RGB")).astype(np.float32)
    L = luma(a); top = a.max(axis=2); n = L.size
    print(f"{pic.split('/')[-1]}  {a.shape[1]}x{a.shape[0]}")
    print(f"  frame: true black {100 * (L <= 4).sum() / n:.2f}%  anchor 5-10 {100 * ((L > 4) & (L <= 10)).sum() / n:.2f}%  "
          f"235+ {100 * (top >= 235).sum() / n:.2f}%  250+ {100 * (top >= 250).sum() / n:.2f}%  max {int(top.max())}  p50 {np.median(L):.0f}")
    if not regions:
        return
    R = json.load(open(regions))["cars"]
    for cid, r in R.items():
        print(f" {cid}")
        if r.get("car"):
            print(line("whole car (box)", cut(a, r["car"])))
        if r.get("paint"):
            print(line("paint (box)", cut(a, r["paint"], 0.2)))
        if r.get("glass"):
            print(line("glass (box middle)", cut(a, r["glass"], 0.4)))
        for i, t in enumerate(r.get("tyres") or []):
            if t and (t[1] - t[0]) * a.shape[1] >= 6:
                print(line(f"tyre {i} middle {t[0]:.2f},{t[2]:.2f}", cut(a, t, 0.5)))
        if r.get("plate"):
            print(line("plate", cut(a, r["plate"], 0.2)))
        if r.get("footprint"):
            f = r["footprint"]
            print(line("tarmac under the car", cut(a, [f[0], f[1], f[2], f[3]], 0.1)))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None)
