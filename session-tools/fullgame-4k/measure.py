"""Black and light levels of rendered stills, on the render-games ladder (0-255 sRGB, Rec.709 luma).

    python3 measure.py <png> [<png> ...]

B0 0-4 true black, B1 5-10 anchor, B2 10-25 deep shadow, B3 25-45 dark tone, B4 45-70 lifted dark,
L1 150-200 lit, L2 200-235 bright, L3 235-250 glow, L4 250-255 light core. Shares are % of the frame.
"""
import sys, json
import numpy as np
from PIL import Image

def measure(path):
    im = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    luma = 0.2126 * im[..., 0] + 0.7152 * im[..., 1] + 0.0722 * im[..., 2]
    top = im.max(axis=2)          # coloured lights are read by their brightest channel
    n = luma.size
    share = lambda m: round(100.0 * float(m.sum()) / n, 2)
    pct = lambda q: round(float(np.percentile(luma, q)), 1)
    h, w = luma.shape
    third = luma[2 * h // 3:, :]  # the foreground road
    dark = im[luma < 25]
    return {
        "file": path.split("/")[-1], "size": f"{w}x{h}",
        "B0": share(luma <= 4), "B1": share((luma > 4) & (luma <= 10)), "B2": share((luma > 10) & (luma <= 25)),
        "B3": share((luma > 25) & (luma <= 45)), "B4": share((luma > 45) & (luma <= 70)), "mid": share((luma > 70) & (top < 150)),
        "L1": share((top >= 150) & (top < 200)), "L2": share((top >= 200) & (top < 235)), "L3": share((top >= 235) & (top < 250)), "L4": share(top >= 250),
        "p1": pct(1), "p50": pct(50), "p99": pct(99), "max": int(top.max()),
        "road_p50": round(float(np.percentile(third, 50)), 1), "road_p90": round(float(np.percentile(third, 90)), 1),
        "shadow_rgb": [round(float(v), 1) for v in dark.mean(axis=0)] if len(dark) else None,
    }

rows = [measure(p) for p in sys.argv[1:]]
keys = ["B0", "B1", "B2", "B3", "B4", "mid", "L1", "L2", "L3", "L4", "p1", "p50", "p99", "max", "road_p50", "road_p90"]
print("%-26s %s" % ("file", " ".join("%6s" % k for k in keys)))
for r in rows:
    print("%-26s %s  shadow %s" % (r["file"][:26], " ".join("%6s" % r[k] for k in keys), r["shadow_rgb"]))
verdicts = []
for r in rows:
    v = []
    if r["B0"] > 3: v.append(f"B0 {r['B0']}% over 3% (crushed)")
    if r["B0"] + r["B1"] > 15: v.append(f"B0+B1 {round(r['B0'] + r['B1'], 1)}% over 15%")
    if not (2 <= r["B1"] <= 8): v.append(f"anchor B1 {r['B1']}% outside 2-8%")
    if r["max"] < 250: v.append(f"no light core: max {r['max']}")
    if r["L4"] > 1.0: v.append(f"L4 {r['L4']}% over 1%")
    if r["L3"] > 3.0: v.append(f"L3 {r['L3']}% over 3%")
    verdicts.append((r["file"], v))
print()
for f, v in verdicts:
    print("%-26s %s" % (f[:26], "; ".join(v) if v else "inside the ladder"))
