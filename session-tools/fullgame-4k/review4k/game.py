import sys, colorsys, json, numpy as np
from PIL import Image
sys.path.insert(0, '.')
from blobs import comps
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
def load(p): return np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
A = load("../4k-first/game-rear.png"); P = load("../prev12/game-rear.png")
G = load("/home/user/wain/press/ik/4k/brake.jpg")
print("game still size", G.shape)
Image.fromarray(G.astype(np.uint8)).resize((1600, int(1600 * G.shape[0] / G.shape[1])), Image.LANCZOS).save("brake-1600.jpg", quality=88)
# stars in the game's still: find the open sky automatically (top 25% rows), report peaks
def bg_of(L, k):
    h, w = L.shape; hh, ww = h // k * k, w // k * k
    b = np.median(L[:hh, :ww].reshape(hh // k, k, ww // k, k).transpose(0, 2, 1, 3).reshape(hh // k, ww // k, k * k), axis=2)
    return np.repeat(np.repeat(b, k, axis=0), k, axis=1), hh, ww
def stars(img, box, k, label):
    x0, x1, y0, y1 = box
    reg = img[y0:y1, x0:x1]; L = reg @ LW
    bg, hh, ww = bg_of(L, k); L = L[:hh, :ww]; reg = reg[:hh, :ww]
    ex = L - bg; m = ex > 6
    cs = [c for c in comps(m) if len(c) <= 200]
    if not cs: print(label, "no stars found; sky median", np.median(bg)); return
    peaks = np.array([L[c[:, 0], c[:, 1]].max() for c in cs]); area = np.array([len(c) for c in cs])
    fw = np.array([np.sqrt(((ex[c[:, 0], c[:, 1]]) >= 0.5 * ex[c[:, 0], c[:, 1]].max()).sum()) for c in cs])
    n = hh * ww
    print(f"{label:<34} sky {np.median(bg):5.1f}  stars {len(cs):4d} ({len(cs)/n*1e6:5.1f} per Mpx)  peak luma p10 {np.percentile(peaks,10):5.1f} p50 {np.percentile(peaks,50):5.1f} p90 {np.percentile(peaks,90):5.1f} max {peaks.max():5.1f}  width p50 {np.percentile(fw,50):.1f} p90 {np.percentile(fw,90):.1f} px  area p50 {np.median(area):.0f}  mean excess {ex[m].sum()/n:.3f}")
gh, gw = G.shape[:2]
for bx in ((0, gw // 3, 0, gh // 5), (gw // 3, 2 * gw // 3, 0, gh // 6), (0, gw // 4, gh // 5, gh // 3)):
    stars(G, bx, 40, f"GAME still {bx}")
stars(A, (0, 1150, 0, 560), 40, "RENDER 4K (0,1150,0,560)")
# levels of the game still on the same ladder
def ladder(img, label):
    L = img @ LW; top = img.max(axis=2); n = L.size; h = L.shape[0]
    sh = lambda m: 100.0 * m.sum() / n
    third = L[2 * h // 3:]
    print(f"{label:<12} B0 {sh(L<=4):5.2f} B1 {sh((L>4)&(L<=10)):5.2f} B2 {sh((L>10)&(L<=25)):5.2f} B3 {sh((L>25)&(L<=45)):5.2f} B4 {sh((L>45)&(L<=70)):5.2f} mid {sh((L>70)&(top<150)):5.2f} L1 {sh((top>=150)&(top<200)):5.2f} L2 {sh((top>=200)&(top<235)):5.2f} L3 {sh((top>=235)&(top<250)):5.2f} L4 {sh(top>=250):5.2f}  p50 {np.percentile(L,50):.1f}  road(lower third) p50 {np.percentile(third,50):.1f} p10 {np.percentile(third,10):.1f} p90 {np.percentile(third,90):.1f}")
ladder(G, "GAME still"); ladder(A, "RENDER 4K"); ladder(P, "PREVIEW")
# palette: hue families weighted by chroma, pixels with chroma >= 24
def palette(img, label):
    r = img.reshape(-1, 3) / 255.0
    mx = r.max(axis=1); mn = r.min(axis=1); c = mx - mn
    keep = c >= 24 / 255.0
    rr = r[keep]; cc = c[keep]; mxk = mx[keep]
    hue = np.zeros(len(rr))
    i0 = (mxk == rr[:, 0]); i1 = (mxk == rr[:, 1]) & ~i0; i2 = ~i0 & ~i1
    hue[i0] = ((rr[i0, 1] - rr[i0, 2]) / cc[i0]) % 6; hue[i1] = (rr[i1, 2] - rr[i1, 0]) / cc[i1] + 2; hue[i2] = (rr[i2, 0] - rr[i2, 1]) / cc[i2] + 4
    hue *= 60
    fam = {"red 345-15": (345, 15), "orange 15-40": (15, 40), "yellow/amber 40-70": (40, 70), "green 70-165": (70, 165), "cyan 165-200": (165, 200), "blue 200-250": (200, 250), "violet 250-290": (250, 290), "magenta/pink 290-345": (290, 345)}
    n = len(r); out = []
    for name, (a, b) in fam.items():
        m = (hue >= a) | (hue < b) if a > b else (hue >= a) & (hue < b)
        out.append(f"{name} {100*m.sum()/n:.2f}%")
    print(f"{label:<12} coloured px (chroma>=24) {100*keep.sum()/n:.1f}% of frame: " + "; ".join(out))
    return hue, keep
hA, kA = palette(A, "RENDER 4K"); palette(P, "PREVIEW"); palette(G, "GAME still")
# where the green and cyan are in the render
h, w = A.shape[:2]
full = np.full(h * w, -1.0); full[kA] = hA; full = full.reshape(h, w)
for name, (a, b) in {"green 70-165": (70, 165), "cyan 165-200": (165, 200), "yellow/amber 40-70": (40, 70)}.items():
    m = (full >= a) & (full < b)
    ys, xs = np.nonzero(m)
    # coarse location: 8x6 grid counts
    grid = [[int(m[j * h // 6:(j + 1) * h // 6, i * w // 8:(i + 1) * w // 8].sum()) for i in range(8)] for j in range(6)]
    print(f"  {name}: {int(m.sum())} px; counts on an 8x6 grid (rows top to bottom): {grid}")
# true black: where it sits
R = json.load(open("../regions/game-rear.regions.json"))["cars"]
L = A @ LW; tb = L <= 4; an = (L > 4) & (L <= 10)
def boxpx(b): return int(b[0] * w), int(b[1] * w), int(b[2] * h), int(b[3] * h)
tot_tb, tot_an = tb.sum(), an.sum()
print(f"TRUE BLACK {100*tot_tb/(h*w):.2f}% of frame, ANCHOR {100*tot_an/(h*w):.2f}%")
mask_c = np.zeros_like(tb)
for cid, r in R.items():
    x0, x1, y0, y1 = boxpx(r["car"]); fx0, fx1, fy0, fy1 = boxpx(r["footprint"])
    u = np.zeros_like(tb); u[y0:y1, x0:x1] = True; u[fy0:fy1, fx0:fx1] = True
    mask_c |= u
    print(f"  {cid}: in the car box + footprint: true black {100*(tb&u).sum()/tot_tb:.1f}% of all true black, anchor {100*(an&u).sum()/tot_an:.1f}% of all anchor")
    for i, t in enumerate(r["tyres"]):
        tx0, tx1, ty0, ty1 = boxpx(t)
        print(f"      tyre {i} box x {tx0}-{tx1} y {ty0}-{ty1}: true black {int(tb[ty0:ty1, tx0:tx1].sum())} px ({100*tb[ty0:ty1, tx0:tx1].sum()/(h*w):.2f}% of frame), anchor {int(an[ty0:ty1, tx0:tx1].sum())} px")
rest = tb & ~mask_c
grid = [[round(100 * rest[j * h // 6:(j + 1) * h // 6, i * w // 8:(i + 1) * w // 8].sum() / (h * w), 2) for i in range(8)] for j in range(6)]
print(f"  outside the cars: true black {100*rest.sum()/(h*w):.2f}% of frame; 8x6 grid (% of frame): {grid}")
rest = an & ~mask_c
grid = [[round(100 * rest[j * h // 6:(j + 1) * h // 6, i * w // 8:(i + 1) * w // 8].sum() / (h * w), 2) for i in range(8)] for j in range(6)]
print(f"  outside the cars: anchor {100*rest.sum()/(h*w):.2f}% of frame; 8x6 grid: {grid}")
