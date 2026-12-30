import sys, numpy as np
from PIL import Image
LW = np.array([0.2126, 0.7152, 0.0722], np.float32)
def load(p): return np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
A = load("../4k-first/game-rear.png"); P = load("../prev12/game-rear.png")
print("sizes", A.shape, P.shape)
# ---- bloom reach round the main lamp head (core x 2312-2373, y 147-160 at 4K) ----
def profile(img, s, label):
    L = img @ LW
    cy = int(153 / s)
    # rightwards from the lens end, rows +-(6/s); median over the rows, then running median along x against stars
    rows = L[max(0, cy - int(6 / s)):cy + int(6 / s) + 1]
    line = np.median(rows, axis=0)
    x_end = int(2373 / s)
    bg = np.median(line[int(3300 / s):int(3700 / s)])     # sky at the same height, far right
    out = []
    for d4 in (4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768):
        d = int(round(d4 / s)); w = max(1, int(round(4 / s)))
        seg = line[x_end + d - w: x_end + d + w + 1]
        out.append((d4, float(np.median(seg)) - bg))
    print(f"  {label:<10} sky at that height {bg:5.1f}; excess over sky at distance right of the lens (4K px): " + "  ".join(f"{d}:{e:+.1f}" for d, e in out))
    # upward too
    col = np.median(L[:, int(2330 / s):int(2356 / s) + 1], axis=1)
    y_top = int(147 / s)
    up = []
    for d4 in (4, 8, 16, 24, 32, 48, 64, 96, 128):
        d = int(round(d4 / s))
        if y_top - d >= 0: up.append((d4, float(col[y_top - d]) - bg))
    print(f"  {label:<10} upward: " + "  ".join(f"{d}:{e:+.1f}" for d, e in up))
print("BLOOM round the main lamp head")
profile(A, 1, "4K"); profile(P, 4, "preview")
# second lamp: far head x 3200-3235, y 484-489
def profile2(img, s, label):
    L = img @ LW
    cy = int(486 / s)
    up = []
    col = np.median(L[:, int(3205 / s):int(3230 / s) + 1], axis=1)
    bg = float(np.median(L[int(380 / s):int(420 / s), int(3190 / s):int(3250 / s)]))
    for d4 in (4, 8, 12, 16, 24, 32, 48, 64):
        d = int(round(d4 / s)); up.append((d4, float(col[int(483 / s) - d]) - bg))
    print(f"  {label:<10} far head (x 3200-3235, y 484-489) upward, sky {bg:.1f}: " + "  ".join(f"{d}:{e:+.1f}" for d, e in up))
profile2(A, 1, "4K"); profile2(P, 4, "preview")
# ---- cone of light under the main head: contrast against the sky beside it ----
def cone(img, s, label):
    L = img @ LW
    res = []
    for y4 in (260, 400, 560, 700, 820):
        y = int(y4 / s)
        row = np.median(L[y - max(1, int(6 / s)): y + max(1, int(6 / s)) + 1], axis=0)
        # the cone's axis runs down-right from the head (2342,153); sample at its middle and outside to the right
        inside = np.median(row[int((2342 + (y4 - 153) * 0.12) / s) - int(20 / s): int((2342 + (y4 - 153) * 0.12) / s) + int(20 / s) + 1])
        left = np.median(row[int(1850 / s): int(1900 / s)]); right = np.median(row[int(3050 / s): int(3110 / s)]) if y4 < 450 else np.nan
        res.append(f"y{y4}: in {inside:.1f} / sky-left {left:.1f} / sky-right {right:.1f}")
    print(f"  {label:<10} cone: " + " | ".join(res))
print("LIGHT CONE under the main head")
cone(A, 1, "4K"); cone(P, 4, "preview")
# ---- sky banding: a clean column strip x 150-330 (4K), y 0-900 ----
print("SKY COLUMN x 150-330 (4K): row medians per channel every 40 rows, then band statistics")
S = A[0:900, 150:330]
Ls = S @ LW
med = np.median(Ls, axis=1)
for y in range(0, 900, 60):
    r, g, b = np.median(S[y:y + 4].reshape(-1, 3), axis=0)
    row = Ls[y]; vals, cnt = np.unique(np.round(row), return_counts=True); mode = cnt.max() / cnt.sum()
    print(f"   y {y:4d}  rgb {int(r):3d},{int(g):3d},{int(b):3d}  luma median {med[y]:5.1f}  row std {row[np.abs(row - med[y]) < 6].std():.2f}  share of row at its commonest level {100 * mode:.0f}%")
# per channel 8-bit steps: rows where the channel's row-median changes; distance between changes
for ch, nm in enumerate("RGB"):
    m = np.median(S[..., ch], axis=1)
    steps = np.nonzero(np.diff(m) != 0)[0]
    gaps = np.diff(steps)
    # how sharp is a step: rows over which the share of the upper level goes 25% -> 75%
    print(f"   channel {nm}: {int(m[0])} at top to {int(m[-1])} at y 900; {len(steps)} changes of the row median; longest flat run {int(gaps.max()) if len(gaps) else 0} rows; median run {int(np.median(gaps)) if len(gaps) else 0} rows")
# dither test: within a flat run, is the row a mix of two levels (dithered) or one level (hard band)?
R = np.round(S[..., 2])    # blue channel, the strongest in this sky
mix = [(np.unique(R[y], return_counts=True)[1].max() / R.shape[1]) for y in range(0, 900)]
print(f"   blue channel: share of a row sitting on one single level: median {100*np.median(mix):.0f}%, p95 {100*np.percentile(mix,95):.0f}%, max {100*max(mix):.0f}%  (100% would be a hard band)")
# horizontal smoothed profile differences: largest jump between adjacent 8-row block means (block mean is sub-level precise)
blk = Ls[:896].reshape(112, 8, -1).mean(axis=(1, 2))
d = np.diff(blk)
print(f"   8-row block means: range {blk.min():.2f}..{blk.max():.2f}; largest jump between neighbouring blocks {np.abs(d).max():.2f} levels at y {int(np.abs(d).argmax()*8)}; median step {np.median(np.abs(d)):.3f}")
