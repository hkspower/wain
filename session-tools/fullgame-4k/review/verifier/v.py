"""Verifier helpers: load a preview, crop by frame fractions, enlarge, and print region statistics."""
import sys, os, json
import numpy as np
from PIL import Image
ROOT = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
OUT = ROOT + "/review/verifier"
def path(spot, view, rnd="prev6"):
    if rnd == "prev6":
        return f"{ROOT}/prev6/{spot}/game-{view}.png"
    return f"{ROOT}/{rnd}/game-{view}.png"
def load(spot, view, rnd="prev6"):
    return np.asarray(Image.open(path(spot, view, rnd)).convert("RGB")).astype(np.float32)
def luma(im):
    return 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]
def box(im, x0, x1, y0, y1):
    h, w = im.shape[:2]
    return im[int(round(y0 * h)):int(round(y1 * h)), int(round(x0 * w)):int(round(x1 * w))]
def stats(im, x0, x1, y0, y1, label=""):
    b = box(im, x0, x1, y0, y1); L = luma(b); top = b.max(axis=2)
    n = L.size
    q = lambda p: float(np.percentile(L, p))
    r = dict(n=n, mean_rgb=[round(float(v), 1) for v in b.reshape(-1, 3).mean(axis=0)], med=round(q(50), 1), p5=round(q(5), 1), p25=round(q(25), 1), p75=round(q(75), 1), p90=round(q(90), 1), p95=round(q(95), 1), mx=int(top.max()), mn=round(float(L.min()), 1),
             le4=round(100 * float((L <= 4).sum()) / n, 2), b1=round(100 * float(((L > 4) & (L <= 10)).sum()) / n, 2), le10=round(100 * float((L <= 10).sum()) / n, 2), ge235=round(100 * float((top >= 235).sum()) / n, 2), ge250=round(100 * float((top >= 250).sum()) / n, 2))
    if label:
        print(label, r)
    return r
def crop(spot, view, x0, x1, y0, y1, name, scale=None, rnd="prev6", maxw=1400):
    im = Image.open(path(spot, view, rnd)).convert("RGB")
    w, h = im.size
    c = im.crop((int(round(x0 * w)), int(round(y0 * h)), int(round(x1 * w)), int(round(y1 * h))))
    if scale is None:
        scale = max(1, min(12, maxw // max(1, c.size[0])))
    c = c.resize((c.size[0] * scale, c.size[1] * scale), Image.NEAREST if scale >= 4 else Image.LANCZOS)
    p = f"{OUT}/{name}.png"
    c.save(p)
    return p
def label(mask):
    """4-connected components of a boolean mask. Returns (labels, sizes list) with labels 1..n."""
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    sizes = []
    cur = 0
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys, xs):
        if lab[y0, x0]:
            continue
        cur += 1
        stack = [(y0, x0)]
        lab[y0, x0] = cur
        n = 0
        while stack:
            y, x = stack.pop()
            n += 1
            for yy, xx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= yy < h and 0 <= xx < w and mask[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = cur
                    stack.append((yy, xx))
        sizes.append(n)
    return lab, sizes
