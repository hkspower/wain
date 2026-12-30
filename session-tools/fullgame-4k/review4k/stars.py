import sys, numpy as np
from PIL import Image
sys.path.insert(0, '.')
from blobs import comps
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
def load(p): return np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
A = load("../4k-first/game-rear.png"); P = load("../prev12/game-rear.png")
D = A.reshape(540, 4, 960, 4, 3).mean(axis=(1, 3))          # the 4K frame box-shrunk to preview size
def bg_of(L, k):
    # local background: median over k x k blocks, repeated back out
    h, w = L.shape; hh, ww = h // k * k, w // k * k
    b = np.median(L[:hh, :ww].reshape(hh // k, k, ww // k, k).transpose(0, 2, 1, 3).reshape(hh // k, ww // k, k * k), axis=2)
    return np.repeat(np.repeat(b, k, axis=0), k, axis=1), hh, ww
def stars(img, box, k, label, s):
    x0, x1, y0, y1 = [int(v / s) for v in box]
    reg = img[y0:y1, x0:x1]; L = reg @ LW
    bg, hh, ww = bg_of(L, k); L = L[:hh, :ww]; reg = reg[:hh, :ww]
    ex = L - bg
    m = ex > 6
    cs = comps(m)
    peaks = np.array([L[c[:, 0], c[:, 1]].max() for c in cs]); tops = np.array([reg[c[:, 0], c[:, 1]].max() for c in cs])
    area = np.array([len(c) for c in cs]); flux = np.array([ex[c[:, 0], c[:, 1]].sum() for c in cs])
    # full width at half maximum, as sqrt(area above half peak)
    fw = np.array([np.sqrt(((ex[c[:, 0], c[:, 1]]) >= 0.5 * ex[c[:, 0], c[:, 1]].max()).sum()) for c in cs])
    n = hh * ww
    print(f"{label:<28} sky bg median {np.median(bg):5.1f}  stars {len(cs):4d} ({len(cs) / (n * s * s) * 1e6:5.1f} per Mpx4k)  peak luma p50 {np.percentile(peaks,50):5.1f} p90 {np.percentile(peaks,90):5.1f} max {peaks.max():5.1f}  top-channel max {tops.max():3.0f}  "
          f"stars>=200: {int((peaks>=200).sum()):3d}  >=235: {int((tops>=235).sum()):3d}  >=250: {int((tops>=250).sum()):3d}  width(px own) p50 {np.percentile(fw,50):.1f} p90 {np.percentile(fw,90):.1f}  area px own p50 {np.median(area):.0f} max {area.max()}  "
          f"lit share of sky {100*m.sum()/n:.3f}%  mean excess over sky {ex[m].sum()/n:.3f} levels")
    return peaks
box = (0, 1150, 0, 560)     # 4K px: open sky, top left, clear of palms, cars and the lamp
print("STARS in the open sky x 0-1150, y 0-560 (4K px)")
pa = stars(A, box, 40, "4K native", 1)
pd = stars(D, box, 10, "4K shrunk to 960 (box)", 4)
pp = stars(P, box, 10, "preview 960 (final script)", 4)
box2 = (2500, 3760, 0, 420)
print("STARS x 2500-3760, y 0-420 (4K px)")
stars(A, box2, 40, "4K native", 1); stars(D, box2, 10, "4K shrunk to 960 (box)", 4); stars(P, box2, 10, "preview 960 (final script)", 4)

print("\nGRAIN / NOISE: std of the high-pass residual (pixel minus mean of its 4 neighbours), in levels")
def hp(L):
    return L[1:-1, 1:-1] - 0.25 * (L[:-2, 1:-1] + L[2:, 1:-1] + L[1:-1, :-2] + L[1:-1, 2:])
def grain(img, box, s, label):
    x0, x1, y0, y1 = [int(v / s) for v in box]
    L = img[y0:y1, x0:x1] @ LW
    r = hp(L); keep = np.abs(r) < 4          # leave stars and edges out
    print(f"  {label:<28} mean luma {L.mean():6.1f}  residual std {r[keep].std():.3f}  = {100*r[keep].std()/L.mean():.2f}% of level   p99|res| {np.percentile(np.abs(r[keep]),99):.2f}")
for name, bx in (("sky top-left", (60, 1100, 40, 520)), ("sky near horizon left", (60, 900, 640, 780)), ("road foreground mid", (1500, 2100, 1740, 2000)), ("road right far", (3050, 3700, 1250, 1450))):
    print(name, bx)
    grain(A, bx, 1, "4K native"); grain(D, bx, 4, "4K shrunk to 960"); grain(P, bx, 4, "preview 960")
