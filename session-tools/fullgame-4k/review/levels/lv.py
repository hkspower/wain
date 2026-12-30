"""Helpers for the levels review: load, luma, region stats, crops."""
import os, sys
import numpy as np
from PIL import Image

BASE = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/fullgame-4k"
OUT = os.path.join(BASE, "review", "levels")
SPOTS = ("sharq", "salmiya")
VIEWS = ("front", "rear", "side", "wide", "wide-back", "hero")

def path(spot, view):
    return os.path.join(BASE, "prev6", spot, f"game-{view}.png")

def load(spot, view):
    return np.asarray(Image.open(path(spot, view)).convert("RGB")).astype(np.float32)

def luma(im):
    return 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]

def box(im, x0, x1, y0, y1):
    h, w = im.shape[:2]
    return im[int(round(y0 * h)):int(round(y1 * h)), int(round(x0 * w)):int(round(x1 * w))]

def stats(im, x0, x1, y0, y1, label=""):
    r = box(im, x0, x1, y0, y1)
    l = luma(r)
    top = r.max(axis=2)
    n = l.size
    sh = lambda m: 100.0 * float(m.sum()) / n
    return {
        "label": label, "box": (x0, x1, y0, y1), "n": n,
        "rgb": [round(float(v), 1) for v in r.reshape(-1, 3).mean(axis=0)],
        "mean": round(float(l.mean()), 1), "p5": round(float(np.percentile(l, 5)), 1), "p50": round(float(np.percentile(l, 50)), 1),
        "p95": round(float(np.percentile(l, 95)), 1), "min": round(float(l.min()), 1), "max": round(float(l.max()), 1), "topmax": int(top.max()),
        "B0": round(sh(l <= 4), 1), "B1": round(sh((l > 4) & (l <= 10)), 1), "B2": round(sh((l > 10) & (l <= 25)), 1), "B3": round(sh((l > 25) & (l <= 45)), 1),
        "B4": round(sh((l > 45) & (l <= 70)), 1), "ge235": round(sh(top >= 235), 2), "ge250": round(sh(top >= 250), 2),
    }

def show(s):
    print("%-34s box x %.2f-%.2f y %.2f-%.2f  rgb %s  luma mean %5.1f p5 %5.1f p50 %5.1f p95 %5.1f min %5.1f max %5.1f topmax %3d | B0 %4.1f B1 %4.1f B2 %4.1f B3 %4.1f B4 %4.1f | >=235 %5.2f >=250 %5.2f" % (
        s["label"][:34], *s["box"], s["rgb"], s["mean"], s["p5"], s["p50"], s["p95"], s["min"], s["max"], s["topmax"], s["B0"], s["B1"], s["B2"], s["B3"], s["B4"], s["ge235"], s["ge250"]))

def crop(spot, view, x0, x1, y0, y1, scale=3, name=None, resample=Image.LANCZOS):
    im = Image.open(path(spot, view)).convert("RGB")
    w, h = im.size
    c = im.crop((int(round(x0 * w)), int(round(y0 * h)), int(round(x1 * w)), int(round(y1 * h))))
    c = c.resize((c.size[0] * scale, c.size[1] * scale), resample)
    name = name or f"crop-{spot}-{view}-{int(x0*100)}-{int(x1*100)}-{int(y0*100)}-{int(y1*100)}.png"
    p = os.path.join(OUT, name)
    c.save(p)
    return p
